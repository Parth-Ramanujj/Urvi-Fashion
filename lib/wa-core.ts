// Pure WhatsApp rules (no I/O), so `npm run check` can test every one of them.
import { wantsStop } from "./ig-core.ts";

const DAY = 86_400_000;
const IST = 330 * 60_000;

/** reply = answer inside the 24-hour window; utility = order/account update; marketing = offers and campaigns. */
export type WaKind = "reply" | "utility" | "marketing";

const UTILITY = new Set(["order_placed", "order_shipped", "order_delivered", "return_update", "manual", "test"]);

/** Meta decides by the template's category; without a template we judge by what queued the message. */
export function waKind(automation: string | undefined, templateCategory?: string): WaKind {
  const c = templateCategory?.toUpperCase();
  if (c === "MARKETING") return "marketing";
  if (c === "UTILITY" || c === "AUTHENTICATION") return "utility";
  if (!automation || /^(auto_reply|agent_|wa_|social_)/.test(automation)) return "reply";
  return UTILITY.has(automation) ? "utility" : "marketing";
}

export interface WaGateInput {
  kind: WaKind;
  hasTemplate: boolean;
  now: number;
  /** Last message the customer sent us. */
  lastInboundAt?: number;
  consent?: { marketing: boolean; optedOut: boolean };
  /** A store customer who has not opted out (order updates are part of the purchase). */
  customer: boolean;
  /** When this contact last got marketing from us. */
  recentMarketing: number[];
  per2Days: number;
  perMonth: number;
  quietFrom: number;
  quietTo: number;
  /** Phone number quality from Meta: GREEN, YELLOW, RED, NA, UNKNOWN. */
  quality?: string;
  templatePaused?: boolean;
}
export type WaGate = { ok: true } | { ok: false; reason: string; retryAt?: number };

/** Every WhatsApp send passes here first. Order matters: the strictest rule wins. */
export function waGate(g: WaGateInput): WaGate {
  const inWindow = g.lastInboundAt !== undefined && g.now - g.lastInboundAt < DAY;
  if (g.kind !== "reply" && g.consent?.optedOut) return { ok: false, reason: "Customer opted out of WhatsApp messages" };
  if (g.templatePaused) return { ok: false, reason: "Meta paused or disabled this template" };
  if (!g.hasTemplate && !inWindow) return { ok: false, reason: "24-hour window closed: only an approved template can be sent" };
  if (g.kind === "reply") return { ok: true };
  if (g.kind === "utility") return inWindow || g.customer || g.consent ? { ok: true } : { ok: false, reason: "No opt-in record for this number" };
  if (!g.consent?.marketing) return { ok: false, reason: "No marketing opt-in for this number" };
  if (g.quality === "RED" || g.quality === "YELLOW") return { ok: false, reason: `Number quality is ${g.quality}: marketing paused to protect the number` };
  if (g.recentMarketing.filter((t) => g.now - t < 2 * DAY).length >= g.per2Days) return { ok: false, reason: `Limit: ${g.per2Days} offer(s) per 2 days per customer` };
  if (g.recentMarketing.filter((t) => g.now - t < 30 * DAY).length >= g.perMonth) return { ok: false, reason: `Limit: ${g.perMonth} offers per month per customer` };
  const retryAt = quietUntil(g.now, g.quietFrom, g.quietTo);
  return retryAt ? { ok: false, reason: "Quiet hours: will send in the morning", retryAt } : { ok: true };
}

/** End of quiet hours (IST) when `now` falls inside them, else null. Handles windows over midnight (21→9). */
export function quietUntil(now: number, from: number, to: number): number | null {
  if (from === to) return null;
  const d = new Date(now + IST);
  const h = d.getUTCHours();
  const inside = from < to ? h >= from && h < to : h >= from || h < to;
  if (!inside) return null;
  d.setUTCHours(to, 0, 0, 0);
  let t = d.getTime() - IST;
  if (t <= now) t += DAY;
  return t;
}

/** STOP words in English, Gujarati and Hindi (typed in English or own script). */
export const waWantsStop = (text: string) =>
  wantsStop(text) || /\b(nahi joie|nai joie|nathi joitu|mat bhejo|stop promotions)\b|બંધ કરો|બંધ કરી|बंद करो|मत भेजो/i.test(text);


export const maskPhone = (digits: string) => (digits.length > 4 ? `•••${digits.slice(-4)}` : digits);
export const waLink = (digits: string, text: string) => `https://wa.me/${digits.replace(/\D/g, "")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

/** Rough cost in rupees: Meta charges per delivered template message (per-message pricing since July 2025). */
export const waCost = (count: number, pricePerMessage: number) => Math.round(count * pricePerMessage * 100) / 100;

/** True while inside working hours (IST). */
export const inHours = (now: number, from: number, to: number) => {
  const h = new Date(now + IST).getUTCHours();
  return from === to || (from < to ? h >= from && h < to : h >= from || h < to);
};

/** Meta template names: lowercase letters, digits and underscores. */
export const templateName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 512);

/** Consent text shown next to the website checkbox; stored word for word with each opt-in. */
export const WEB_CONSENT = "Send me new arrivals and offers on WhatsApp (max 1 every 2 days). I can reply STOP anytime.";

interface StatMsg { direction: string; channel: string; status: string; to?: string; from?: string; createdAt: number; sentAt?: number; deliveredAt?: number; readAt?: number; automation?: string; error?: string; label?: string }

/** WhatsApp numbers for the report, counted from our own message log (nothing estimated). */
export function waStats(msgs: StatMsg[], consents: { at: number; source: string; marketing: boolean; optedOutAt?: number }[], days: number, now: number) {
  const since = now - days * DAY;
  const wa = msgs.filter((m) => m.channel === "whatsapp" && m.createdAt >= since);
  const out = wa.filter((m) => m.direction === "out" && m.status !== "review" && m.status !== "skipped");
  const inbound = wa.filter((m) => m.direction === "in");
  const sent = out.filter((m) => m.status === "sent");
  const blocked = out.filter((m) => m.status === "failed" && m.error?.startsWith("Not sent:")).length;
  const failed = out.filter((m) => m.status === "failed").length - blocked;
  const delivered = sent.filter((m) => m.deliveredAt).length;
  const read = sent.filter((m) => m.readAt).length;
  // First reply time: customer message → our next message to the same number.
  const waits: number[] = [];
  for (const m of inbound) {
    const r = out.find((o) => o.to === m.from && o.status === "sent" && (o.sentAt ?? o.createdAt) > m.createdAt);
    if (r) waits.push((r.sentAt ?? r.createdAt) - m.createdAt);
  }
  waits.sort((a, b) => a - b);
  // Reply rate of offers: contacts who wrote back within 3 days of a campaign message.
  const offers = sent.filter((m) => m.automation?.startsWith("campaign:"));
  const answered = offers.filter((o) => inbound.some((i) => i.from === o.to && i.createdAt > (o.sentAt ?? o.createdAt) && i.createdAt - (o.sentAt ?? o.createdAt) < 3 * DAY)).length;
  const campaigns = new Map<string, { sent: number; delivered: number; read: number; failed: number; replied: number }>();
  for (const m of out.filter((x) => x.automation?.startsWith("campaign:"))) {
    const c = campaigns.get(m.automation!) ?? { sent: 0, delivered: 0, read: 0, failed: 0, replied: 0 };
    if (m.status === "sent") c.sent++;
    if (m.status === "failed") c.failed++;
    if (m.deliveredAt) c.delivered++;
    if (m.readAt) c.read++;
    campaigns.set(m.automation!, c);
  }
  for (const o of offers) if (inbound.some((i) => i.from === o.to && i.createdAt > (o.sentAt ?? o.createdAt) && i.createdAt - (o.sentAt ?? o.createdAt) < 3 * DAY)) campaigns.get(o.automation!)!.replied++;
  const bySource: Record<string, number> = {};
  for (const c of consents) if (c.at >= since && c.marketing) bySource[c.source] = (bySource[c.source] ?? 0) + 1;
  const ads: Record<string, number> = {};
  for (const m of inbound) if (m.label?.startsWith("ad: ")) ads[m.label.slice(4)] = (ads[m.label.slice(4)] ?? 0) + 1;
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
  return {
    days, sent: sent.length, delivered, read, failed, blocked, inbound: inbound.length,
    chats: new Set(inbound.map((m) => m.from)).size,
    deliveredPct: pct(delivered, sent.length), readPct: pct(read, delivered), offerReplyPct: pct(answered, offers.length),
    medianReplyMin: waits.length ? Math.round(waits[Math.floor(waits.length / 2)] / 60_000) : null,
    optIns: Object.values(bySource).reduce((a, b) => a + b, 0), bySource, ads,
    optOuts: consents.filter((c) => c.optedOutAt && c.optedOutAt >= since).length,
    campaigns: [...campaigns].map(([id, c]) => ({ id: id.slice(9), ...c })),
  };
}
export type WaStats = ReturnType<typeof waStats>;
