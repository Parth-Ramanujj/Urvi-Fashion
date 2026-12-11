import "server-only";
import { ensureIntegrations, phoneDigits, renderTemplate, storeUrl } from "./automation-core";
import { db, mutate } from "./db";
import { llmConfigured } from "./llm";
import { rawIntegrations } from "./integration-settings";
import { listTemplates, sendWhatsAppButtons, sendWhatsAppText, waPhoneHealth } from "./meta-messaging";
import { agentState, audit, automated, dmAgent, notifyAdmin, upsertLead } from "./social-agent";
import type { DB, IntegrationMessage, WaConsent } from "./types";
import { inHours, maskPhone, waGate, waKind, waWantsStop, type WaGate } from "./wa-core";

/*
 * WhatsApp agent: consent records, STOP, welcome, working hours and the AI assistant for inbound chats,
 * plus the gate every queued WhatsApp message passes before delivery (opt-in, 24-hour window, caps,
 * quiet hours, number quality, paused templates). Only the official Cloud API is used.
 */

const DAY = 86_400_000;
export const OPT_IN_YES = "WA_OPTIN_YES";
export const OPT_IN_NO = "WA_OPTIN_NO";
/** Shown on the welcome buttons and stored as the consent wording. */
export const CHAT_CONSENT = "Would you like to get new arrivals and offers from us on WhatsApp? You can reply STOP anytime.";

/* ---------------- Consent ---------------- */
export const consentOf = (d: DB, digits: string) => (d.waConsents ?? []).find((c) => c.id === digits);

/** Save (or renew) a consent record. A new opt-in clears an earlier opt-out. */
export function recordConsent(d: DB, c: Omit<WaConsent, "at"> & { at?: number }): WaConsent {
  const list = (d.waConsents ??= []);
  const old = list.find((x) => x.id === c.id);
  const next: WaConsent = { ...old, ...c, at: c.at ?? Date.now(), referral: c.referral ?? old?.referral, optedOutAt: undefined };
  if (old) Object.assign(old, next);
  else list.unshift(next);
  const user = c.userId ? d.users.find((u) => u.id === c.userId) : d.users.find((u) => phoneDigits(u.phone, ensureIntegrations(d).whatsapp.defaultCountryCode) === c.id);
  if (user) {
    user.crm ??= { whatsappOptIn: true };
    user.crm.whatsappOptIn = true;
  }
  audit(d, { actor: c.by, action: c.marketing ? "Record WhatsApp opt-in (offers)" : "Record WhatsApp opt-in (updates only)", platform: "whatsapp", target: maskPhone(c.id), detail: `${c.source}: ${c.wording}`, mode: "live" });
  return old ?? next;
}

/** STOP: no more messages except replies the customer asks for. Kept as a record so it is never undone silently. */
export function optOut(d: DB, digits: string, via: string) {
  const list = (d.waConsents ??= []);
  let c = list.find((x) => x.id === digits);
  if (!c) list.unshift((c = { id: digits, marketing: false, source: "none", wording: "", at: Date.now(), by: "customer" }));
  c.marketing = false;
  c.optedOutAt = Date.now();
  const user = d.users.find((u) => phoneDigits(u.phone, ensureIntegrations(d).whatsapp.defaultCountryCode) === digits);
  if (user) {
    user.crm ??= { whatsappOptIn: false };
    user.crm.whatsappOptIn = false;
  }
  // Anything still waiting for this number is cancelled.
  for (const m of d.integrationMessages ?? []) if (m.channel === "whatsapp" && m.to === digits && m.status === "queued" && waKind(m.automation) !== "reply") { m.status = "failed"; m.error = "Customer opted out"; }
  audit(d, { actor: "customer", action: "WhatsApp opt-out", platform: "whatsapp", target: maskPhone(digits), detail: via, mode: "live" });
}

/** Marketing opt-out only (Meta error 131050: the customer tapped "Stop promotions"). */
export function stopMarketing(d: DB, digits: string) {
  const c = consentOf(d, digits);
  if (c?.marketing) {
    c.marketing = false;
    audit(d, { actor: "customer", action: "Stopped WhatsApp offers (Meta)", platform: "whatsapp", target: maskPhone(digits), mode: "live" });
  }
}

/* ---------------- Delivery gate ---------------- */
const lastInbound = (d: DB, digits: string) =>
  (d.integrationMessages ?? []).reduce((t, m) => (m.channel === "whatsapp" && m.direction === "in" && m.from === digits ? Math.max(t, m.createdAt) : t), 0) || undefined;

/** Apply every WhatsApp rule to a queued message. `categories` maps template name → Meta category. */
export function gateFor(d: DB, m: IntegrationMessage, categories: Map<string, string>): WaGate {
  const w = ensureIntegrations(d).whatsapp;
  const digits = String(m.to ?? "");
  const kind = waKind(m.automation, m.template ? categories.get(m.template.name) : undefined);
  const c = consentOf(d, digits);
  const user = m.userId ? d.users.find((u) => u.id === m.userId) : undefined;
  const marketingSent = (d.integrationMessages ?? [])
    .filter((x) => x.channel === "whatsapp" && x.to === digits && x.status === "sent" && waKind(x.automation, x.template ? categories.get(x.template.name) : undefined) === "marketing")
    .map((x) => x.sentAt ?? x.createdAt);
  const alert = m.template ? w.agent.templateAlerts[m.template.name] : undefined;
  return waGate({
    kind, hasTemplate: !!m.template, now: Date.now(), lastInboundAt: lastInbound(d, digits),
    consent: c ? { marketing: c.marketing, optedOut: !!c.optedOutAt } : undefined,
    customer: !!user && user.crm?.whatsappOptIn !== false && d.orders.some((o) => o.userId === user.id),
    recentMarketing: marketingSent, per2Days: w.agent.per2Days, perMonth: w.agent.perMonth, quietFrom: w.agent.quietFrom, quietTo: w.agent.quietTo,
    quality: w.agent.quality, templatePaused: !!alert && /^(PAUSED|DISABLED|REJECTED|FLAGGED)/.test(alert),
  });
}

/** Template name → category, from the 5-minute template cache. Empty when Meta cannot be reached. */
export async function templateCategories(): Promise<Map<string, string>> {
  const list = await listTemplates().catch(() => []);
  return new Map(list.map((t) => [t.name, t.category ?? ""]));
}

/* ---------------- Inbound ---------------- */
export interface WaInbound { digits: string; name: string; text: string; type: string; buttonId?: string; isNew: boolean; ruleReplied: boolean; accountId: string }

/** Decide the automatic answer to a customer who just wrote (so the 24-hour window is open). */
export async function waAgent(m: WaInbound): Promise<boolean> {
  const w = rawIntegrations().whatsapp;
  const a = agentState();
  const brand = db().brand?.name ?? "";
  const first = m.name.split(" ")[0] ?? "";
  const say = (body: string, automation: string, buttons?: { id: string; title: string }[]) =>
    automated({ platform: "whatsapp", kind: "dm", to: m.digits, threadId: m.digits, accountId: m.accountId, body, automation, send: () => (buttons ? sendWhatsAppButtons(m.digits, body, buttons) : sendWhatsAppText(m.digits, body)) });

  if (waWantsStop(m.text)) {
    await mutate((d) => optOut(d, m.digits, `Customer wrote: ${m.text.slice(0, 80)}`));
    await say(`You will not get any more messages from ${brand || "us"}. Reply START anytime to join again. 🙏`, "wa_optout");
    await notifyAdmin(`🔕 WhatsApp ${maskPhone(m.digits)} opted out: "${m.text.slice(0, 120)}"`);
    return true;
  }
  if (/^\s*start\s*$/i.test(m.text) || m.buttonId === OPT_IN_YES) {
    await mutate((d) => recordConsent(d, { id: m.digits, name: m.name || undefined, marketing: true, source: m.buttonId ? "whatsapp chat (button)" : "whatsapp chat (START)", wording: CHAT_CONSENT, by: "customer" }));
    await say("Done ✅ You will get our new arrivals and offers. Reply STOP anytime to stop.", "wa_optin");
    return true;
  }
  if (m.buttonId === OPT_IN_NO) {
    await mutate((d) => recordConsent(d, { id: m.digits, name: m.name || undefined, marketing: false, source: "whatsapp chat (button)", wording: CHAT_CONSENT, by: "customer" }));
    await say("No problem 🙏 We will only message you about your orders and questions.", "wa_optin");
    return true;
  }
  const lead = (db().socialLeads ?? []).find((l) => l.id === `whatsapp:${m.digits}`);
  if (lead?.handoff || m.ruleReplied) return m.ruleReplied;

  if (m.type === "audio") {
    await say("Sorry, we cannot listen to voice notes here. Please type your question and we will reply 🙏", "wa_voice");
    await notifyAdmin(`🎤 Voice note on WhatsApp from ${m.name || maskPhone(m.digits)}: please listen in the WhatsApp app`);
    return true;
  }
  if (["image", "video", "document", "sticker"].includes(m.type)) {
    await notifyAdmin(`📎 ${m.type} on WhatsApp from ${m.name || maskPhone(m.digits)}: ${m.text.slice(0, 120)}`);
    if (m.type !== "sticker") await upsertLead("whatsapp", m.digits, { name: m.name || undefined, phone: `+${m.digits}`, handoff: true });
    return false;
  }

  if (m.isNew && w.agent.welcome) {
    const body = renderTemplate(w.agent.welcomeText, { name: m.name, first, brand, link: storeUrl("/") });
    const asked = consentOf(db(), m.digits);
    const r = asked
      ? await say(body, "wa_welcome")
      : await say(`${body}\n\n${CHAT_CONSENT}`, "wa_welcome", [{ id: OPT_IN_YES, title: "Yes, send offers" }, { id: OPT_IN_NO, title: "No, thanks" }]);
    // A greeting alone needs nothing more; a real question still goes to the assistant below.
    if (m.text.trim().split(/\s+/).length <= 2) return r === "sent";
  }

  const recent = (db().integrationMessages ?? []).some((x) => x.channel === "whatsapp" && x.direction === "out" && x.to === m.digits && !!x.automation && x.createdAt >= Date.now() - DAY && x.automation !== "wa_welcome");
  const answered = await dmAgent("whatsapp", m.accountId, m.digits, m.text, recent);
  // Same check as dmAgent: with no AI key the AI never answers, so fall through to the after-hours reply.
  if (answered || (a.aiReplies && llmConfigured() && a.knowledgeBase.trim())) return answered;

  // Nobody can answer now: tell them once a day when we will.
  if (!inHours(Date.now(), w.agent.hoursFrom, w.agent.hoursTo) && !(db().integrationMessages ?? []).some((x) => x.to === m.digits && x.automation === "wa_after_hours" && x.createdAt >= Date.now() - DAY)) {
    return (await say(w.agent.afterHoursText, "wa_after_hours")) === "sent";
  }
  return false;
}

/* ---------------- Number health & templates ---------------- */
/** Read quality rating and limit from Meta (every 6 hours, or now); alert when quality drops. */
export async function syncWaHealth(force = false) {
  const w = rawIntegrations().whatsapp;
  if (!w.phoneNumberId || !w.accessToken || (!force && Date.now() - (w.agent.qualityAt ?? 0) < 6 * 3_600_000)) return null;
  const h = await waPhoneHealth();
  const before = w.agent.quality;
  await mutate((d) => Object.assign(ensureIntegrations(d).whatsapp.agent, { quality: h.quality, limit: h.limit, qualityAt: Date.now() }));
  if (h.quality && h.quality !== before && (h.quality === "YELLOW" || h.quality === "RED")) {
    await notifyAdmin(`⚠️ WhatsApp number quality is now ${h.quality}. Offers are paused automatically; order updates and replies continue.`);
  }
  return h;
}

/** Webhook `message_template_status_update`: remember paused / rejected templates and alert the owner. */
export async function onTemplateStatus(v: Record<string, unknown>) {
  const name = String(v.message_template_name ?? "");
  const event = String(v.event ?? "");
  const reason = String(v.reason ?? "");
  if (!name || !event) return;
  const bad = /^(PAUSED|DISABLED|REJECTED|FLAGGED)$/.test(event);
  await mutate((d) => {
    const alerts = ensureIntegrations(d).whatsapp.agent.templateAlerts;
    if (bad) alerts[name] = `${event}${reason && reason !== "NONE" ? `: ${reason}` : ""}`;
    else if (/^(APPROVED|REINSTATED|UNARCHIVED|UNFLAGGED)$/.test(event)) delete alerts[name];
    audit(d, { actor: "meta", action: `Template ${event.toLowerCase()}`, platform: "whatsapp", target: name, detail: reason, mode: "live" });
  });
  if (bad) await notifyAdmin(`⚠️ WhatsApp template "${name}" is ${event}${reason ? ` (${reason})` : ""}. Messages using it are on hold.`);
}

/* ---------------- Privacy ---------------- */
/** Delete everything stored about one WhatsApp number (DPDP Act: erasure on request). */
export function deleteContactData(d: DB, digits: string) {
  const before = (d.integrationMessages ?? []).length;
  d.integrationMessages = (d.integrationMessages ?? []).filter((m) => !(m.channel === "whatsapp" && (m.to === digits || m.from === digits)));
  d.waConsents = (d.waConsents ?? []).filter((c) => c.id !== digits);
  d.socialLeads = (d.socialLeads ?? []).filter((l) => l.id !== `whatsapp:${digits}`);
  return before - d.integrationMessages.length;
}

/** Retention: chat text older than 180 days is erased; counts and statuses stay for reports. */
export function purgeOldChats(d: DB, now = Date.now()) {
  let n = 0;
  for (const m of d.integrationMessages ?? []) {
    if (m.channel === "whatsapp" && m.createdAt < now - 180 * DAY && m.body) { m.body = ""; n++; }
  }
  return n;
}
