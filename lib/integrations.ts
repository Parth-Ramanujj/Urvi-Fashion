import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { after } from "next/server";
import { ensureIntegrations, matchAutoReply, phoneDigits, queueAutomation, queueMessage, renderTemplate, storeUrl } from "./automation-core";
import { safeEqual } from "./crypto";
import { db, mutate } from "./db";
import { rawIntegrations, socialConfigured, whatsappConfigured } from "./integration-settings";
import { sendMetaEvent, type MetaEventInput } from "./meta";
import { classifyComment } from "./ig-core";
import { maskPhone } from "./wa-core";
import { ytDaily } from "./yt-api";
import { igUserProfile, metaErrorText, sendWhatsAppTemplate, sendWhatsAppText, transientMetaError } from "./meta-messaging";
import { agentState, audit, commentAgent, dmAgent, notifyAdmin, publishSocial, saveStoryInsights, setPost, syncInstagram } from "./social-agent";
import type { DB, IntegrationMessage, SocialPost } from "./types";
import { gateFor, onTemplateStatus, optOut, purgeOldChats, stopMarketing, syncWaHealth, templateCategories, waAgent } from "./wa-agent";
import { waWantsStop } from "./wa-core";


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
  // Kill switch: nothing leaves; queued messages wait (and expire by the 24-hour rule if it lasts).
  if (agentState().paused) return { sent: 0, failed: 0, pending: 0 };
  const categories = await templateCategories();
  const { claim, messages: claimed } = await claimQueued(Math.min(50, Math.max(1, limit)));
  const ours = (d: DB, id: string) => {
    const x = d.integrationMessages?.find((y) => y.id === id);
    return x && x.status === "sending" && x.claimToken === claim ? x : undefined;
  };
  let sent = 0, failed = 0;
  for (const m of claimed) {
    // Refresh the claim right before each send so a long batch is not re-claimed by another worker.
    // Opt-in, 24-hour window, offer limits, quiet hours, number quality, paused templates.
    const still = await mutate((d) => {
      const x = ours(d, m.id);
      if (!x) return false;
      const gate = gateFor(d, x, categories);
      if (!gate.ok) {
        x.claimToken = undefined;
        if (gate.retryAt) { x.status = "queued"; x.sendAfter = gate.retryAt; x.attempts = Math.max(0, (x.attempts ?? 1) - 1); }
        else { x.status = "failed"; x.error = `Not sent: ${gate.reason}`; }
        audit(d, { actor: "agent", action: "Send WhatsApp", platform: "whatsapp", target: maskPhone(String(x.to ?? "")), detail: x.automation ?? "", mode: "blocked", reason: gate.reason });
        return false;
      }
      x.claimedAt = Date.now();
      return true;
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
  await guardCampaigns(claimed);
  return { sent, failed, pending: Math.max(0, claimed.length - sent - failed) };
}

/** Auto-pause a campaign whose sends keep failing (blocks, bad numbers): protects the number's quality. */
async function guardCampaigns(batch: IntegrationMessage[]) {
  const keys = [...new Set(batch.map((m) => m.automation).filter((a): a is string => !!a?.startsWith("campaign:")))];
  for (const key of keys) {
    const stopped = await mutate((d) => {
      const all = (d.integrationMessages ?? []).filter((m) => m.automation === key && m.direction === "out");
      const done = all.filter((m) => m.status === "sent" || (m.status === "failed" && !m.error?.startsWith("Not sent:")));
      const bad = done.filter((m) => m.status === "failed").length;
      if (done.length < 10 || bad / done.length <= 0.3) return 0;
      let n = 0;
      for (const m of all) if (m.status === "queued") { m.status = "failed"; m.error = "Campaign auto-paused: too many failed sends"; n++; }
      if (n) audit(d, { actor: "agent", action: "Auto-pause campaign", platform: "whatsapp", target: key, detail: `${bad} of ${done.length} failed`, mode: "blocked" });
      return n;
    });
    if (stopped) await notifyAdmin(`⛔ WhatsApp campaign auto-paused: too many failed sends. ${stopped} messages were not sent. Check the number's quality in WhatsApp Manager.`);
  }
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

export async function processMetaWebhook(body: unknown): Promise<WebhookResult> {
  const b = obj(body);
  const result: WebhookResult = { inbound: 0, replies: 0, statuses: 0, comments: 0 };
  await mutate((d) => { ensureIntegrations(d).lastWebhookAt = Date.now(); });
  for (const entry of arr(b.entry)) {
    if (b.object === "whatsapp_business_account") {
      for (const change of arr(entry.changes)) {
        const v = obj(change.value);
        if (change.field === "message_template_status_update") { await onTemplateStatus(v); continue; }
        const names = new Map(arr(v.contacts).map((c) => [txt(c.wa_id), txt(obj(c.profile).name)]));
        for (const m of arr(v.messages)) {
          const r = await handleWhatsAppInbound(m, names.get(txt(m.from)) ?? "", txt(obj(v.metadata).phone_number_id));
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
        if (platform === "instagram" && change.field === "story_insights") {
          await saveStoryInsights(v);
        } else if (platform === "instagram" && change.field === "comments") {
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

async function handleWhatsAppInbound(m: Obj, profileName: string, accountId: string): Promise<{ inbound: boolean; reply: boolean }> {
  const digits = phoneDigits(txt(m.from), rawIntegrations().whatsapp.defaultCountryCode);
  // An empty number would match the first customer without a phone.
  if (!digits) return { inbound: false, reply: false };
  const id = txt(m.id);
  const text = waText(m);
  const i = obj(m.interactive);
  const buttonId = txt(obj(i.button_reply).id) || txt(obj(m.button).payload) || undefined;
  const ref = obj(m.referral);
  const stored = await mutate((d) => {
    const s = ensureIntegrations(d);
    if (id && (d.integrationMessages ?? []).some((x) => x.direction === "in" && x.providerId === id)) return null;
    const isNew = !(d.integrationMessages ?? []).some((x) => x.channel === "whatsapp" && x.direction === "in" && x.from === digits);
    const r = storeInbound(d, s, digits, text, profileName, id);
    // Click-to-WhatsApp ad or link that started the chat, for "where do chats come from".
    if (txt(ref.source_type) || txt(ref.headline)) r.msg.label = `ad: ${txt(ref.headline) || txt(ref.source_type)}`.slice(0, 80);
    return { isNew, ruleReplied: r.reply, name: profileName || r.name };
  });
  if (!stored) return { inbound: false, reply: false };
  if (!rawIntegrations().whatsapp.enabled) return { inbound: true, reply: stored.ruleReplied };
  const reply = await waAgent({ digits, name: stored.name ?? "", text, type: txt(m.type), buttonId, isNew: stored.isNew, ruleReplied: stored.ruleReplied, accountId });
  return { inbound: true, reply: reply || stored.ruleReplied };
}

/** Save the inbound message and answer by keyword rule (STOP always goes to the agent instead). */
function storeInbound(d: DB, s: ReturnType<typeof ensureIntegrations>, digits: string, text: string, profileName: string, id: string) {
  {
    const user = d.users.find((u) => phoneDigits(u.phone, s.whatsapp.defaultCountryCode) === digits);
    if (user) {
      user.crm ??= { whatsappOptIn: true };
      user.crm.lastInboundAt = Date.now();
    }
    const msg = queueMessage(d, { channel: "whatsapp", direction: "in", from: digits, contactName: profileName || user?.name, userId: user?.id, body: text, status: "received", providerId: id || undefined });
    const name = user?.name || profileName;
    if (!s.whatsapp.enabled || !s.whatsapp.autoReply || waWantsStop(text)) return { msg, name, reply: false };
    const rule = matchAutoReply(s.whatsapp.rules, text);
    if (!rule) return { msg, name, reply: false };
    const automation = `auto_reply:${rule.id}`;
    if (rule.oncePerDay) {
      const dayAgo = Date.now() - DAY;
      const already = (d.integrationMessages ?? []).some((x) => x.automation === automation && x.createdAt >= dayAgo && (x.userId ? x.userId === user?.id : x.to === digits));
      if (already) return { msg, name, reply: false };
    }
    const first = (user?.name || profileName).split(" ")[0] ?? "";
    const reply = renderTemplate(rule.reply, { name: user?.name || profileName, first, brand: d.brand?.name ?? "", link: storeUrl("/") });
    // The customer just wrote, so we are inside the 24-hour window: plain text is allowed.
    if (reply) queueMessage(d, { channel: "whatsapp", to: digits, userId: user?.id, automation, body: reply });
    return { msg, name, reply: !!reply };
  }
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
      const code = Number(err.code);
      m.error = (code === 131047
        ? "Customer has not messaged you in 24 hours. Choose an approved WhatsApp template for this message."
        : code === 131050
          ? "Customer stopped marketing messages from you on WhatsApp"
          : txt(obj(err.error_data).details) || txt(err.title) || txt(err.message) || "Meta reported a delivery failure").slice(0, 300);
      if (code === 131050 && m.to) stopMarketing(d, m.to);
    } else if (["sent", "delivered", "read"].includes(status) && m.status !== "failed") {
      m.status = "sent";
      m.sentAt ??= Date.now();
      if (status !== "sent") m.deliveredAt ??= Date.now();
      if (status === "read") m.readAt ??= Date.now();
    }
  });
}

async function handleSocialDm(platform: "instagram" | "facebook", accountId: string, ev: Obj): Promise<{ inbound: boolean; reply: boolean }> {
  const s = rawIntegrations();
  const sender = txt(obj(ev.sender).id);
  const message = obj(ev.message);
  // A story that tags us arrives as a DM with a "story_mention" attachment and no text.
  const mention = platform === "instagram" && arr(message.attachments).some((a) => txt(a.type) === "story_mention");
  const text = txt(message.text) || (mention ? "📣 Mentioned you in their story" : "");
  const mid = txt(message.mid);
  // Echoes are our own outgoing messages; never treat them as customer messages.
  if (!sender || message.is_echo === true || sender === s.social.pageId || sender === s.social.igUserId || !text) return { inbound: false, reply: false };
  const stored = await mutate((d) => {
    if (mid && (d.integrationMessages ?? []).some((x) => x.direction === "in" && x.providerId === mid)) return null;
    const known = (d.integrationMessages ?? []).find((x) => x.channel === platform && x.from === sender && !!x.contactName)?.contactName;
    const msg = queueMessage(d, { channel: platform, direction: "in", from: sender, contactName: known, body: text, status: "received", accountId, threadId: sender, providerId: mid || undefined });
    if (mention) msg.label = "story_mention";
    // One automatic reply per chat per day, otherwise two bots can reply to each other forever.
    const dayAgo = Date.now() - DAY;
    return { repliedRecently: (d.integrationMessages ?? []).some((x) => x.direction === "out" && x.threadId === sender && !!x.automation && x.createdAt >= dayAgo) };
  });
  if (!stored) return { inbound: false, reply: false };
  if (!s.social.enabled || !socialConfigured(s)) return { inbound: true, reply: false };
  if (platform === "instagram") deliverLater(() => refreshIgProfile(sender, mid));
  if (mention) return { inbound: true, reply: false };
  return { inbound: true, reply: await dmAgent(platform, accountId, sender, text, stored.repliedRecently) };
}

/** Ask Instagram who this sender is and whether they follow us; at most once a day per person. */
async function refreshIgProfile(sender: string, mid: string) {
  const checked = (db().integrationMessages ?? []).some((m) => m.channel === "instagram" && m.from === sender && m.igFollows !== undefined && m.createdAt > Date.now() - DAY);
  if (checked) return;
  const p = await igUserProfile(sender);
  const handle = (p.username ?? "").toLowerCase();
  await mutate((d) => {
    for (const m of d.integrationMessages ?? []) {
      if (m.channel !== "instagram" || m.from !== sender) continue;
      if (handle) m.contactName ??= handle;
      if (m.providerId === mid && typeof p.is_user_follow_business === "boolean") m.igFollows = p.is_user_follow_business;
    }
    const u = handle ? d.users.find((x) => x.igHandle === handle) : undefined;
    if (u && typeof p.is_user_follow_business === "boolean") u.igOfficial = { follows: p.is_user_follow_business, at: Date.now() };
  });
}

/** Store a new comment once, then let the comment agent decide (hide, hold, or reply by rule). */
async function handleComment(platform: "instagram" | "facebook", commentId: string, text: string, fromId: string, username: string): Promise<boolean> {
  const s = rawIntegrations();
  if (!commentId || !text || fromId === s.social.pageId || (!!s.social.igUserId && fromId === s.social.igUserId)) return false;
  const fresh = await mutate((d) => {
    if ((d.integrationMessages ?? []).some((x) => x.direction === "in" && x.providerId === commentId)) return false;
    queueMessage(d, { channel: platform, direction: "in", from: fromId, contactName: username, body: text, status: "received", threadId: commentId, providerId: commentId, automation: "comment" }).label = classifyComment(text);
    return true;
  });
  if (fresh && s.social.enabled && socialConfigured(s)) await commentAgent(platform, commentId, text, fromId, username);
  return fresh;
}

/* ---------------- Scheduled posts ---------------- */
/** Publish posts whose schedule time has passed. Claims each post first so two cron runs never double-post. */
export async function publishDuePosts(): Promise<number> {
  if (agentState().paused) return 0; // scheduled posts wait until the agent is resumed
  const due = await mutate((d) => {
    const s = ensureIntegrations(d);
    const now = Date.now();
    // A post stuck in "publishing" is resumed: after a minute while Instagram processes its container, otherwise after 15.
    const stale = (p: SocialPost) => p.status === "publishing" && !p.providerId && now - (p.claimedAt ?? p.scheduledAt ?? 0) > (p.containerId ? 60_000 : 15 * 60_000);
    const list = s.social.posts.filter((p) => (p.status === "scheduled" && (p.scheduledAt ?? 0) <= now) || stale(p));
    for (const p of list) { p.status = "publishing"; p.claimedAt = now; }
    return list.map((p) => ({ ...p }));
  });
  let n = 0;
  for (const p of due) {
    try {
      if ((await publishSocial(p, "agent")) === "published") n++;
    } catch (e) {
      await setPost(p.id, { status: "failed", error: metaErrorText(e).slice(0, 300) });
    }
  }
  return n;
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
  // Every step runs even if an earlier one fails (one Meta/YouTube error used to stop message delivery and posts);
  // failed step names are returned so the cron route can still answer 500 and the scheduler shows a failure.
  const failed: string[] = [];
  const step = <T,>(name: string, fallback: T, fn: () => Promise<T>) =>
    fn().catch((e) => { console.error(`[integration cron] ${name}`, metaErrorText(e)); failed.push(name); return fallback; });
  const abandoned = await step("abandoned carts", 0, queueAbandonedCarts);
  const delivery = await step("message delivery", { sent: 0, failed: 0, pending: 0 }, () => deliverQueuedMessages(50));
  const posts = await step("scheduled posts", 0, publishDuePosts);
  // Instagram insights are best-effort: a Meta error here must not stop message delivery.
  const insights = await syncInstagram().then((r) => r?.media ?? 0).catch((e) => { console.error("[instagram sync]", metaErrorText(e)); return 0; });
  await syncWaHealth().catch((e) => console.error("[whatsapp health]", metaErrorText(e)));
  const purged = await step("chat purge", 0, () => mutate((d) => purgeOldChats(d)));
  await remindStatus().catch(() => {});
  await step("youtube daily", undefined, ytDaily);
  return { abandoned, ...delivery, posts, insights, purged, failedSteps: failed };
}

/** Once a day: tell the owner what to post on WhatsApp Status today (Status has no official posting API). */
async function remindStatus() {
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const plan = rawIntegrations().whatsapp.agent.statusPlan.find((p) => p.date === today && !p.done);
  if (!plan || (db().socialAudit ?? []).some((a) => a.action === "Status reminder" && a.target === today)) return;
  await mutate((d) => audit(d, { actor: "agent", action: "Status reminder", platform: "whatsapp", target: today, detail: plan.text, mode: "live" }));
  await notifyAdmin(`📱 Today's WhatsApp Status:\n${plan.text}`);
}

/** Run best-effort work after the webhook response; a failure is logged, never shown to Meta. */
function deliverLater(fn: () => Promise<unknown>) {
  const safe = () => fn().catch((e) => console.error("[instagram profile]", metaErrorText(e)));
  try {
    after(safe);
  } catch {
    void safe();
  }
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
