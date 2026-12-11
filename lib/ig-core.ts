// Pure rules of the Instagram / social agent (no I/O), so scripts/selfcheck.ts can check them.
import type { IgDaily, IgMedia } from "./types.ts";

const DAY = 86_400_000;
/** India has one time zone and no daylight saving, so "best time" is computed in IST. */
const IST = 330 * 60_000;

/* ---------------- Insights ---------------- */
/** Metrics per media product type (Meta "Media Insights" reference). impressions / plays / video_views are deprecated and never requested. */
export const IG_METRICS: Record<"FEED" | "REELS" | "STORY", string[]> = {
  FEED: ["reach", "views", "likes", "comments", "shares", "saved", "follows", "profile_visits", "total_interactions"],
  REELS: ["reach", "views", "likes", "comments", "shares", "saved", "ig_reels_avg_watch_time", "total_interactions"],
  STORY: ["reach", "views", "shares", "follows", "profile_visits", "replies", "navigation", "total_interactions"],
};
/** Metrics every API version accepts; used once when Meta rejects a metric of the full list. */
const IG_METRICS_SAFE: typeof IG_METRICS = {
  FEED: ["reach", "likes", "comments", "shares", "saved", "total_interactions"],
  REELS: ["reach", "likes", "comments", "shares", "saved", "total_interactions"],
  STORY: ["reach", "replies", "shares", "total_interactions"],
};
export const metricsFor = (product: string, safe = false) =>
  (safe ? IG_METRICS_SAFE : IG_METRICS)[product === "REELS" || product === "STORY" ? product : "FEED"];

/** Interactions ÷ reach as a percentage; null when Meta gave no reach (no data is not zero). */
export function engagementRate(m: Record<string, number>): number | null {
  if (!m.reach) return null;
  const acts = m.total_interactions ?? (m.likes ?? 0) + (m.comments ?? 0) + (m.shares ?? 0) + (m.saved ?? 0);
  return Math.round((acts / m.reach) * 1000) / 10;
}

/** A post needs its insights fetched again while Meta is still counting (first 3 days), then weekly for a month. */
export function insightsStale(m: Pick<IgMedia, "timestamp" | "fetchedAt"> | undefined, now: number): boolean {
  if (!m) return true;
  const age = now - m.timestamp;
  if (age < 3 * DAY) return now - m.fetchedAt > 3 * 3_600_000;
  return age < 30 * DAY && now - m.fetchedAt > 7 * DAY;
}

/* ---------------- Text rules ---------------- */
const has = (text: string, words: string[]) => {
  const t = text.toLowerCase();
  // Whole words only, so "pp" does not match "happy".
  return words.some((w) => (/^[a-z0-9 ']+$/.test(w) ? new RegExp(`(^|[^a-z0-9])${w}($|[^a-z0-9])`).test(t) : t.includes(w)));
};

const ABUSE = ["fuck", "fucking", "bitch", "bastard", "asshole", "chutiya", "madarchod", "bhenchod", "gandu", "harami", "randi"];
const SPAM = ["http://", "https://", "www.", "follow me", "follow back", "f4f", "check my profile", "check my page", "earn money", "crypto", "bitcoin", "dm for collab", "promote it on", "free followers"];
const COMPLAINT = ["refund", "return", "fake", "fraud", "cheat", "cheated", "scam", "worst", "bad quality", "poor quality", "damaged", "defective", "not received", "didn't receive", "not delivered", "late delivery", "complaint", "kharab", "bekar", "nakli", "dhoka", "paisa pacha", "paise wapas"];
const LEAD = ["price", "pp", "rate", "cost", "how much", "kitna", "kitne", "ketla", "ketlu", "bhav", "kimat", "link", "order", "buy", "available", "cod", "details", "size"];
const PRAISE = ["nice", "love", "lovely", "beautiful", "awesome", "gorgeous", "cute", "mast", "saras", "sundar", "superb", "wow", "amazing", "❤", "😍", "🔥", "👌"];
const SENSITIVE = ["legal", "lawyer", "court", "police", "consumer forum", "sue", "allergy", "allergic", "rash", "infection", "doctor", "medical", "angry", "disgusting", "pathetic", "shame"];

export type CommentClass = "abusive" | "spam" | "complaint" | "lead" | "question" | "compliment" | "other";

/** Keyword classifier for comments: deterministic, free and safe to run on every webhook. */
export function classifyComment(text: string): CommentClass {
  if (has(text, ABUSE)) return "abusive";
  if (has(text, SPAM)) return "spam";
  if (has(text, COMPLAINT)) return "complaint";
  if (has(text, LEAD)) return "lead";
  if (text.includes("?")) return "question";
  if (has(text, PRAISE)) return "compliment";
  return "other";
}

/** Complaint, refund, legal, medical, angry or abusive: a person must approve any reply. */
export const isSensitive = (text: string) => has(text, ABUSE) || has(text, COMPLAINT) || has(text, SENSITIVE);
/** "@Priya.Shah", "instagram.com/priya.shah/" → "priya.shah"; "" when it is not a valid Instagram username. */
export function igHandle(input: string): string {
  const h = input.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").replace(/[/?#].*$/, "").toLowerCase();
  return /^(?!.*\.\.)(?!\.)[a-z0-9._]{1,30}(?<!\.)$/.test(h) ? h : "";
}

export const wantsStop = (text: string) => has(text, ["stop", "unsubscribe", "bandh karo", "band karo", "dont message", "don't message", "no more messages"]);
export const wantsHuman = (text: string) => has(text, ["human", "agent", "real person", "talk to someone", "customer care", "call me", "manas", "insaan", "owner"]);
/** Influencer / sponsored content must carry Instagram's paid-partnership label. */
export const needsPartnershipLabel = (text: string) => /influencer|sponsor|collab|paid partnership|brand ambassador|gifted|#ad\b/i.test(text);

/* ---------------- Outbound gate ---------------- */
export interface GateInput {
  paused: boolean;
  dryRun: boolean;
  sentToday: number;
  cap: number;
  /** Meta rate-limit usage is above 75%. */
  busy?: boolean;
  /** When set, the 24-hour messaging window is enforced from this time. */
  lastInboundAt?: number;
  now: number;
}
export interface Gate { mode: "live" | "dry-run" | "blocked"; reason?: string }

/** Every automatic reply, DM, hide and publish passes through here first. */
export function outboundGate(g: GateInput): Gate {
  if (g.paused) return { mode: "blocked", reason: "Agent is paused" };
  if (g.lastInboundAt !== undefined && g.now - g.lastInboundAt >= DAY) return { mode: "blocked", reason: "24-hour messaging window has closed" };
  if (g.sentToday >= g.cap) return { mode: "blocked", reason: `Daily limit of ${g.cap} reached` };
  if (g.busy) return { mode: "blocked", reason: "Meta rate limit usage is above 75%" };
  return g.dryRun ? { mode: "dry-run", reason: "Dry run: logged, not sent" } : { mode: "live" };
}

/* ---------------- Rate limits ---------------- */
/** Highest percentage in Meta's X-App-Usage / X-Business-Use-Case-Usage headers (0 when absent). */
export function usagePct(appUsage: string | null, bucUsage: string | null): number {
  let max = 0;
  const scan = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(scan);
    else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        if (typeof x === "number" && ["call_count", "total_time", "total_cputime"].includes(k)) max = Math.max(max, x);
        else scan(x);
      }
    }
  };
  for (const h of [appUsage, bucUsage]) {
    if (!h) continue;
    try { scan(JSON.parse(h)); } catch { /* a malformed header must never break the call */ }
  }
  return max;
}

/** Meta throttling / temporary errors that are safe to retry on a read. */
export const retryable = (code: number) => [1, 2, 4, 17, 32, 613, 429].includes(code) || (code >= 500 && code < 600);
/** Exponential backoff with jitter: 0.5–1s, 1–2s, 2–4s… capped at 30s. */
export const backoffMs = (attempt: number, rand = Math.random()) => Math.min(30_000, 1000 * 2 ** attempt) * (0.5 + rand / 2);

/* ---------------- Reports ---------------- */
export interface Kpi { value: number | null; prev: number | null; changePct: number | null }
export interface TopPost { id: string; caption: string; permalink?: string; product: string; value: number }
export interface IgReport {
  days: number;
  from: string;
  to: string;
  kpis: Record<"followers" | "posts" | "reach" | "views" | "interactions" | "engagement", Kpi>;
  top: Record<"likes" | "shares" | "follows" | "saved" | "reach", TopPost[]>;
  bestType: string | null;
  bestDay: string | null;
  /** Hour of day in IST (0–23). */
  bestHour: number | null;
}

const kpi = (value: number | null, prev: number | null): Kpi => ({
  value, prev,
  changePct: value === null || !prev ? null : Math.round(((value - prev) / prev) * 1000) / 10,
});
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Best-performing group by average, e.g. the weekday with the highest average reach. */
function best<K extends string | number>(media: IgMedia[], key: (m: IgMedia) => K, score: (m: IgMedia) => number | null): K | null {
  const sums = new Map<K, [number, number]>();
  for (const m of media) {
    const v = score(m);
    if (v === null) continue;
    const s = sums.get(key(m)) ?? [0, 0];
    sums.set(key(m), [s[0] + v, s[1] + 1]);
  }
  let top: K | null = null, topAvg = -1;
  for (const [k, [sum, n]] of sums) if (sum / n > topAvg) { top = k; topAvg = sum / n; }
  return top;
}

/** Weekly (7) or monthly (30) report from stored insights, compared with the period before it. */
interface EngMsg { channel: string; direction: string; from?: string; contactName?: string; automation?: string; label?: string; createdAt: number; igFollows?: boolean }

/** One Instagram user's activity with us: comments, DMs, story mentions and the latest follow status from Instagram. */
export function igEngagement(msgs: EngMsg[], handle: string) {
  const mine = msgs.filter((m) => m.channel === "instagram" && m.direction === "in" && !!handle && m.contactName?.toLowerCase().replace(/^@/, "") === handle);
  const comments = mine.filter((m) => m.automation === "comment").length;
  const mentions = mine.filter((m) => m.label === "story_mention").length;
  const dms = mine.length - comments - mentions;
  const follow = mine.filter((m) => m.igFollows !== undefined).sort((a, b) => b.createdAt - a.createdAt)[0];
  return {
    comments, dms, mentions,
    // Weighted: a DM or a story mention is a stronger signal than a comment.
    score: comments + dms * 2 + mentions * 3,
    lastAt: mine.reduce((t, m) => Math.max(t, m.createdAt), 0) || null,
    follows: follow ? { ok: follow.igFollows!, at: follow.createdAt } : null,
  };
}
export type IgEngagement = ReturnType<typeof igEngagement>;

export function buildReport(daily: IgDaily[], media: IgMedia[], days: number, now: number): IgReport {
  const from = now - days * DAY, prevFrom = from - days * DAY;
  const posts = media.filter((m) => m.product !== "STORY");
  const inRange = (a: number, b: number) => posts.filter((m) => m.timestamp >= a && m.timestamp < b);
  const cur = inRange(from, now), prev = inRange(prevFrom, from);
  const sum = (list: IgMedia[], k: string) => (list.some((m) => m.metrics[k] !== undefined) ? list.reduce((n, m) => n + (m.metrics[k] ?? 0), 0) : null);
  const avgEng = (list: IgMedia[]) => {
    const r = list.map((m) => engagementRate(m.metrics)).filter((x): x is number => x !== null);
    return r.length ? Math.round((r.reduce((a, b) => a + b, 0) / r.length) * 10) / 10 : null;
  };
  const followersAt = (t: number) => [...daily].filter((d) => d.date <= iso(t)).sort((a, b) => b.date.localeCompare(a.date))[0]?.followers ?? null;
  const top = (k: string): TopPost[] =>
    cur.filter((m) => m.metrics[k]).sort((a, b) => b.metrics[k] - a.metrics[k]).slice(0, 5)
      .map((m) => ({ id: m.id, caption: (m.caption ?? "").slice(0, 80), permalink: m.permalink, product: m.product, value: m.metrics[k] }));
  const reach = (m: IgMedia) => m.metrics.reach ?? null;
  const day = best(posts, (m) => new Date(m.timestamp + IST).getUTCDay(), reach);
  return {
    days, from: iso(from), to: iso(now),
    kpis: {
      followers: kpi(followersAt(now), followersAt(from)),
      posts: kpi(cur.length, prev.length),
      reach: kpi(sum(cur, "reach"), sum(prev, "reach")),
      views: kpi(sum(cur, "views"), sum(prev, "views")),
      interactions: kpi(sum(cur, "total_interactions"), sum(prev, "total_interactions")),
      engagement: kpi(avgEng(cur), avgEng(prev)),
    },
    top: { likes: top("likes"), shares: top("shares"), follows: top("follows"), saved: top("saved"), reach: top("reach") },
    bestType: best(posts, (m) => m.product, (m) => engagementRate(m.metrics)),
    bestDay: day === null ? null : WEEKDAYS[day],
    bestHour: best(posts, (m) => new Date(m.timestamp + IST).getUTCHours(), reach),
  };
}

/** Next time the clock shows `hour` in IST, at least an hour from now. */
export function nextSlot(hour: number, now: number): number {
  const d = new Date(now + IST);
  d.setUTCHours(hour, 0, 0, 0);
  let t = d.getTime() - IST;
  while (t < now + 3_600_000) t += DAY;
  return t;
}

/** Numbers written in `text` that do not appear anywhere in `data`: an AI narrative with any is rejected. */
export function unverifiedNumbers(text: string, data: unknown): string[] {
  const nums = (s: string) => (s.match(/\d+(?:[.,]\d+)*/g) ?? []).map((x) => x.replace(/,/g, ""));
  const allowed = new Set(nums(JSON.stringify(data)).map(Number));
  return [...new Set(nums(text).filter((n) => !allowed.has(Number(n))))];
}

/* ---------------- Calendar ---------------- */
/** "MM-DD Name" (every year) or "YYYY-MM-DD Name" lines → dated events of one year. */
export function parseEvents(text: string, year: number): { date: string; name: string }[] {
  const out: { date: string; name: string }[] = [];
  for (const line of String(text ?? "").split("\n")) {
    const m = line.trim().match(/^(?:(\d{4})-)?(\d{2})-(\d{2})\s+(.+)$/);
    if (m && (!m[1] || Number(m[1]) === year)) out.push({ date: `${year}-${m[2]}-${m[3]}`, name: m[4].trim().slice(0, 60) });
  }
  return out;
}

/** Trim an AI caption to Instagram's limits: 2,200 characters and at most 15 hashtags. */
export function fitCaption(text: string, hashtags: string[]): string {
  const tags = [...new Set(hashtags.map((h) => `#${h.replace(/[^\p{L}\p{N}_]/gu, "")}`).filter((h) => h.length > 1))].slice(0, 15).join(" ");
  return `${text.trim().slice(0, 2200 - tags.length - 2)}${tags ? `\n\n${tags}` : ""}`;
}
