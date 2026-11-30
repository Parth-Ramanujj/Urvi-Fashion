import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { after } from "next/server";
import { ensureIntegrations, matchAutoReply, matchSocialRule, phoneDigits, queueAutomation, queueMessage, renderTemplate, storeUrl } from "./automation-core";
import { safeEqual } from "./crypto";
import { db, mutate } from "./db";
import { rawIntegrations, socialConfigured, whatsappConfigured } from "./integration-settings";
import { sendMetaEvent, type MetaEventInput } from "./meta";
import {
  likeComment, metaErrorText, privateReply, publishPost, replyToComment, sendSocialMessage, sendWhatsAppTemplate, sendWhatsAppText, transientMetaError,
} from "./meta-messaging";
import type { DB, IntegrationMessage, SocialPost } from "./types";

/* ---------------- Outbound delivery ---------------- */
const STALE_CLAIM_MS = 120_000;
const MAX_ATTEMPTS = 3;

async function claimQueued(limit: number): Promise<{ claim: string; messages: IntegrationMessage[] }> {
  const claim = randomBytes(9).toString("base64url");
  const ids = await mutate((d) => {
    const now = Date.now();
    const out: string[] = [];
    const list = d.integrationMessages ?? [];
    for (let i = list.length - 1; i >= 0 && out.length < limit; i--) {
      const m = list[i];
      if (m.channel !== "whatsapp" || m.direction !== "out") continue;
      const stale = m.status === "sending" && now - (m.claimedAt ?? 0) > STALE_CLAIM_MS;
      if (m.status !== "queued" && !stale) continue;
      if (m.sendAfter && m.sendAfter > now) continue;
      if ((m.attempts ?? 0) >= MAX_ATTEMPTS) {
        m.status = "failed";
        m.error ??= `Gave up after ${MAX_ATTEMPTS} attempts`;
        m.claimToken = undefined;
        continue;
      }
      m.status = "sending";
      m.claimedAt = now;
      m.claimToken = claim;
      m.attempts = (m.attempts ?? 0) + 1;
      out.push(m.id);
    }
    return out;
  });
  const d = db();
  return { claim, messages: ids.map((id) => d.integrationMessages?.find((m) => m.id === id)).filter(Boolean) as IntegrationMessage[] };
}

/** Send every claimed WhatsApp message through the Meta Cloud API and update its status. */
export async function deliverQueuedMessages(limit = 20): Promise<{ sent: number; failed: number; pending: number }> {
  const settings = rawIntegrations();
  if (!settings.whatsapp.enabled) return { sent: 0, failed: 0, pending: 0 };
  if (!whatsappConfigured(settings)) return { sent: 0, failed: 0, pending: 0 };
  const { claim, messages: claimed } = await claimQueued(Math.min(50, Math.max(1, limit)));
  const ours = (d: DB, id: string) => {
    const x = d.integrationMessages?.find((y) => y.id === id);
    return x && x.status === "sending" && x.claimToken === claim ? x : undefined;
  };
  let sent = 0, failed = 0;
  for (const m of claimed) {
    // Refresh the claim right before each send so a long batch is not re-claimed by another worker.
    const still = await mutate((d) => {
      const x = ours(d, m.id);
      if (x) x.claimedAt = Date.now();
      return !!x;
    });
    if (!still) continue;
    try {
      const to = String(m.to ?? "").replace(/\D/g, "");
      const res = m.template ? await sendWhatsAppTemplate(to, m.template) : await sendWhatsAppText(to, m.body);
      await mutate((d) => {
        const x = ours(d, m.id);
        if (x) {
          x.status = "sent";
          x.sentAt = Date.now();
          x.providerId = res.id || x.providerId;
          x.error = undefined;
          x.claimToken = undefined;
        }
      });
      sent++;
    } catch (e) {
      const error = metaErrorText(e);
      // Only throttling and outages are retried; Meta rejected everything else for good.
      const transient = transientMetaError(e);
      await mutate((d) => {
        const x = ours(d, m.id);
        if (x) {
          x.status = transient && (x.attempts ?? 0) < MAX_ATTEMPTS ? "queued" : "failed";
          x.error = error.slice(0, 300);
          x.claimToken = undefined;
        }
      });
      failed++;
    }
  }
  return { sent, failed, pending: Math.max(0, claimed.length - sent - failed) };
}

/** Run delivery after the current response; safe to call from any server action. */
export function deliverInBackground() {
  try {
    after(async () => {
      await deliverQueuedMessages(20).catch((e) => console.error("[integrations] delivery failed", e));
    });
  } catch {
    void deliverQueuedMessages(20).catch((e) => console.error("[integrations] delivery failed", e));
  }
}

/* ---------------- Inbound webhook (Meta) ---------------- */
export interface WebhookResult {
  inbound: number;
  replies: number;
  statuses: number;
  comments: number;
}

/** Meta signs every webhook POST with the app secret (X-Hub-Signature-256). Fails closed without a secret. */
export function verifyMetaSignature(rawBody: string, header: string | null): boolean {
  const secret = rawIntegrations().meta.appSecret;
  if (!secret || !header) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  return safeEqual(header.replace(/^sha256=/i, "").trim(), expected);
}

/** GET handshake Meta sends when the admin saves the Callback URL; returns the challenge or null. */
export function verifyMetaChallenge(url: URL): string | null {
  const token = rawIntegrations().meta.verifyToken;
  if (!token || url.searchParams.get("hub.mode") !== "subscribe") return null;
  return safeEqual(url.searchParams.get("hub.verify_token") ?? "", token) ? url.searchParams.get("hub.challenge") ?? "" : null;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const txt = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const DAY = 86_400_000;

/** Social reply text: {username} plus the usual {{first}} / {{brand}} / {{link}}. */
const socialText = (template: string, username: string) =>
  renderTemplate(template.replace(/\{username\}/g, username), { username, name: username, first: username, brand: db().brand?.name ?? "", link: storeUrl("/") });

export async function processMetaWebhook(body: unknown): Promise<WebhookResult> {
  const b = obj(body);
  const result: WebhookResult = { inbound: 0, replies: 0, statuses: 0, comments: 0 };
  await mutate((d) => { ensureIntegrations(d).lastWebhookAt = Date.now(); });
  for (const entry of arr(b.entry)) {
    if (b.object === "whatsapp_business_account") {
      for (const change of arr(entry.changes)) {
        const v = obj(change.value);
        const names = new Map(arr(v.contacts).map((c) => [txt(c.wa_id), txt(obj(c.profile).name)]));
        for (const m of arr(v.messages)) {
          const r = await handleWhatsAppInbound(m, names.get(txt(m.from)) ?? "");
          if (r.inbound) result.inbound++;
          if (r.reply) result.replies++;
        }
        for (const st of arr(v.statuses)) {
          await handleWhatsAppStatus(st);
          result.statuses++;
        }
      }
    } else if (b.object === "page" || b.object === "instagram") {
      const platform = b.object === "instagram" ? "instagram" : "facebook";
      for (const ev of arr(entry.messaging)) {
        const r = await handleSocialDm(platform, txt(entry.id), ev);
        if (r.inbound) result.inbound++;
        if (r.reply) result.replies++;
      }
      for (const change of arr(entry.changes)) {
        const v = obj(change.value);
        const from = obj(v.from);
        if (platform === "instagram" && change.field === "comments") {
          if (await handleComment("instagram", txt(v.id), txt(v.text), txt(from.id), txt(from.username))) result.comments++;
        } else if (platform === "facebook" && change.field === "feed" && v.item === "comment" && v.verb === "add") {
          if (await handleComment("facebook", txt(v.comment_id), txt(v.message), txt(from.id), txt(from.name))) result.comments++;
        }
      }
    }
  }
  if (result.replies) deliverInBackground();
  return result;
}

function waText(m: Obj): string {
  switch (txt(m.type)) {
    case "text": return txt(obj(m.text).body);
    case "button": return txt(obj(m.button).text);
    case "interactive": {
      const i = obj(m.interactive);
      return txt(obj(i.button_reply).title) || txt(obj(i.list_reply).title);
    }
    default: return txt(obj(m[txt(m.type)]).caption) || `[${txt(m.type) || "message"}]`;
  }
}

async function handleWhatsAppInbound(m: Obj, profileName: string): Promise<{ inbound: boolean; reply: boolean }> {
  const digits = phoneDigits(txt(m.from), rawIntegrations().whatsapp.defaultCountryCode);
  // An empty number would match the first customer without a phone.
  if (!digits) return { inbound: false, reply: false };
  const id = txt(m.id);
  const text = waText(m);
  return mutate((d) => {
    const s = ensureIntegrations(d);
    if (id && (d.integrationMessages ?? []).some((x) => x.direction === "in" && x.providerId === id)) return { inbound: false, reply: false };
    const user = d.users.find((u) => phoneDigits(u.phone, s.whatsapp.defaultCountryCode) === digits);
    if (user) {
      user.crm ??= { whatsappOptIn: true };
      user.crm.lastInboundAt = Date.now();
    }
    queueMessage(d, { channel: "whatsapp", direction: "in", from: digits, contactName: profileName || user?.name, userId: user?.id, body: text, status: "received", providerId: id || undefined });
    if (!s.whatsapp.enabled || !s.whatsapp.autoReply) return { inbound: true, reply: false };
    const rule = matchAutoReply(s.whatsapp.rules, text);
    if (!rule) return { inbound: true, reply: false };
    const automation = `auto_reply:${rule.id}`;
    if (rule.oncePerDay) {
      const dayAgo = Date.now() - DAY;
      const already = (d.integrationMessages ?? []).some((x) => x.automation === automation && x.createdAt >= dayAgo && (x.userId ? x.userId === user?.id : x.to === digits));
      if (already) return { inbound: true, reply: false };
    }
    const first = (user?.name || profileName).split(" ")[0] ?? "";
    const reply = renderTemplate(rule.reply, { name: user?.name || profileName, first, brand: d.brand?.name ?? "", link: storeUrl("/") });
    // The customer just wrote, so we are inside the 24-hour window: plain text is allowed.
    if (reply) queueMessage(d, { channel: "whatsapp", to: digits, userId: user?.id, automation, body: reply });
    return { inbound: true, reply: !!reply };
  });
}

async function handleWhatsAppStatus(st: Obj) {
  const id = txt(st.id);
  const status = txt(st.status);
  if (!id) return;
  await mutate((d) => {
    const m = (d.integrationMessages ?? []).find((x) => x.direction === "out" && x.providerId === id);
    if (!m) return;
    if (status === "failed") {
      const err = arr(st.errors)[0] ?? {};
      m.status = "failed";
      m.error = (Number(err.code) === 131047
        ? "Customer has not messaged you in 24 hours. Choose an approved WhatsApp template for this message."
        : txt(obj(err.error_data).details) || txt(err.title) || txt(err.message) || "Meta reported a delivery failure").slice(0, 300);
    } else if (["sent", "delivered", "read"].includes(status) && m.status !== "failed") {
      m.status = "sent";
      m.sentAt ??= Date.now();
    }
  });
}

async function handleSocialDm(platform: "instagram" | "facebook", accountId: string, ev: Obj): Promise<{ inbound: boolean; reply: boolean }> {
  const s = rawIntegrations();
  const sender = txt(obj(ev.sender).id);
  const message = obj(ev.message);
  const text = txt(message.text);
  const mid = txt(message.mid);
  // Echoes are our own outgoing messages; never treat them as customer messages.
  if (!sender || message.is_echo === true || sender === s.social.pageId || sender === s.social.igUserId || !text) return { inbound: false, reply: false };
  const stored = await mutate((d) => {
    if (mid && (d.integrationMessages ?? []).some((x) => x.direction === "in" && x.providerId === mid)) return null;
    queueMessage(d, { channel: platform, direction: "in", from: sender, body: text, status: "received", accountId, threadId: sender, providerId: mid || undefined });
    // One automatic reply per chat per day, otherwise two bots can reply to each other forever.
    const dayAgo = Date.now() - DAY;
    return { repliedRecently: (d.integrationMessages ?? []).some((x) => x.direction === "out" && x.threadId === sender && !!x.automation && x.createdAt >= dayAgo) };
  });
  if (!stored) return { inbound: false, reply: false };
  if (!s.social.enabled || stored.repliedRecently || !socialConfigured(s)) return { inbound: true, reply: false };
  const rule = matchSocialRule(s.social.rules, platform, "dms", text);
  const template = rule ? rule.replyTemplates[Math.floor(Math.random() * rule.replyTemplates.length)] : s.social.autoReply ? s.social.defaultReply : "";
  const reply = template ? socialText(template, "") : "";
  if (!reply) return { inbound: true, reply: false };
  try {
    const res = await sendSocialMessage(sender, reply);
    await mutate((d) => {
      const out = queueMessage(d, { channel: platform, direction: "out", to: sender, body: reply, status: "sent", accountId, threadId: sender, providerId: res.id, automation: rule ? `social_rule:${rule.id}` : "social_auto_reply" });
      out.sentAt = Date.now();
      if (rule) bumpRule(d, rule.id);
    });
    return { inbound: true, reply: true };
  } catch (e) {
    // Keep the failure visible in the CRM, not only in server logs.
    await mutate((d) => {
      const out = queueMessage(d, { channel: platform, direction: "out", to: sender, body: reply, status: "failed", accountId, threadId: sender, automation: rule ? `social_rule:${rule.id}` : "social_auto_reply" });
      out.error = metaErrorText(e).slice(0, 300);
    });
    return { inbound: true, reply: false };
  }
}

function bumpRule(d: DB, id: string) {
  const r = ensureIntegrations(d).social.rules.find((x) => x.id === id);
  if (r) r.triggerCount = (r.triggerCount ?? 0) + 1;
}

/** Comment → public reply, optional private DM and (Facebook) like, following the first matching rule. */
async function handleComment(platform: "instagram" | "facebook", commentId: string, text: string, fromId: string, username: string): Promise<boolean> {
  const s = rawIntegrations();
  if (!commentId || !text || fromId === s.social.pageId || (!!s.social.igUserId && fromId === s.social.igUserId)) return false;
  const fresh = await mutate((d) => {
    if ((d.integrationMessages ?? []).some((x) => x.direction === "in" && x.providerId === commentId)) return false;
    queueMessage(d, { channel: platform, direction: "in", from: fromId, contactName: username, body: text, status: "received", threadId: commentId, providerId: commentId, automation: "comment" });
    return true;
  });
  if (!fresh || !s.social.enabled || !socialConfigured(s)) return fresh;
  const rule = matchSocialRule(s.social.rules, platform, "comments", text);
  if (!rule) return true;
  const log: { body: string; error?: string; automation: string }[] = [];
  const attempt = async (automation: string, body: string, fn: () => Promise<unknown>) => {
    try {
      await fn();
      log.push({ automation, body });
    } catch (e) {
      log.push({ automation, body, error: metaErrorText(e) });
    }
  };
  const reply = rule.replyTemplates.length ? socialText(rule.replyTemplates[Math.floor(Math.random() * rule.replyTemplates.length)], username) : "";
  if (reply) await attempt(`comment_reply:${rule.id}`, reply, () => replyToComment(platform, commentId, reply));
  const dm = rule.autoDm && rule.autoDmTemplate ? socialText(rule.autoDmTemplate, username) : "";
  if (dm) await attempt(`comment_dm:${rule.id}`, dm, () => privateReply(commentId, dm));
  // Instagram's API cannot like comments, so auto-like only acts on Facebook.
  if (rule.autoLike && platform === "facebook") await attempt(`comment_like:${rule.id}`, "👍 Liked comment", () => likeComment(platform, commentId));
  await mutate((d) => {
    for (const l of log) {
      const m = queueMessage(d, { channel: platform, direction: "out", to: fromId, body: l.body, status: l.error ? "failed" : "sent", threadId: commentId, automation: l.automation });
      if (l.error) m.error = l.error;
      else m.sentAt = Date.now();
    }
    bumpRule(d, rule.id);
  });
  return true;
}

/* ---------------- Scheduled posts ---------------- */
/** Publish posts whose schedule time has passed. Claims each post first so two cron runs never double-post. */
export async function publishDuePosts(): Promise<number> {
  const due = await mutate((d) => {
    const s = ensureIntegrations(d);
    const now = Date.now();
    const list = s.social.posts.filter((p) => (p.status === "scheduled" && (p.scheduledAt ?? 0) <= now) || (p.status === "publishing" && now - (p.scheduledAt ?? 0) > 15 * 60_000 && !p.providerId));
    for (const p of list) p.status = "publishing";
    return list.map((p) => ({ ...p }));
  });
  let n = 0;
  for (const p of due) {
    try {
      const res = await publishPost(p.platform, p.caption, p.mediaUrl);
      await setPost(p.id, { status: "published", publishedAt: Date.now(), providerId: res.id, error: undefined });
      n++;
    } catch (e) {
      await setPost(p.id, { status: "failed", error: metaErrorText(e).slice(0, 300) });
    }
  }
  return n;
}

export async function setPost(id: string, patch: Partial<SocialPost>) {
  await mutate((d) => {
    const p = ensureIntegrations(d).social.posts.find((x) => x.id === id);
    if (p) Object.assign(p, patch);
  });
}

/* ---------------- Scheduled jobs ---------------- */
/** Queue WhatsApp reminders for abandoned bags (respects opt-outs and never duplicates). */
export async function queueAbandonedCarts(): Promise<number> {
  const s = rawIntegrations();
  const a = s.automations.find((x) => x.key === "abandoned_cart");
  if (!a?.enabled || !s.whatsapp.enabled || !whatsappConfigured(s)) return 0;
  return mutate((d) => {
    if (!d.retention.abandonedCart.enabled) return 0;
    const cutoff = Date.now() - d.retention.abandonedCart.afterHours * 3_600_000;
    let n = 0;
    for (const u of d.users) {
      const c = u.cart;
      if (u.blocked || !c?.items.length || c.updatedAt > cutoff) continue;
      if (u.crm?.whatsappOptIn === false) continue;
      if (c.remindedAt && c.remindedAt >= c.updatedAt) continue;
      const already = (d.integrationMessages ?? []).some((m) => m.userId === u.id && m.automation === "abandoned_cart" && m.createdAt >= c.updatedAt);
      if (already) continue;
      const names = c.items.map((i) => i.name);
      const product = `${names.slice(0, 2).join(", ")}${names.length > 2 ? ` +${names.length - 2} more` : ""}`;
      if (queueAutomation(d, "abandoned_cart", u, { product, link: storeUrl("/cart") })) {
        c.remindedAt = Date.now();
        n++;
      }
    }
    return n;
  });
}

/** Protected cron entry point: queue due reminders, then flush the outbox. */
export async function runIntegrationCron() {
  const abandoned = await queueAbandonedCarts();
  const delivery = await deliverQueuedMessages(50);
  const posts = await publishDuePosts();
  return { abandoned, ...delivery, posts };
}

/** Fire a Meta Purchase event without delaying the order response. */
export function trackMetaPurchaseInBackground(input: MetaEventInput) {
  const send = () => sendMetaEvent("Purchase", input).catch((e) => console.error("[meta] purchase event failed", e));
  try {
    after(send);
  } catch {
    void send();
  }
}

/** Convenience used by actions that already know the customer. */
export function whatsappOptedIn(d: DB, userId: string): boolean {
  return d.users.find((u) => u.id === userId)?.crm?.whatsappOptIn !== false;
}
