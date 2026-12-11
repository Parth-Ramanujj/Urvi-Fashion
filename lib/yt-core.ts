/** YouTube agent rules with no I/O, so they can be tested on their own. */
import { classifyComment, type CommentClass } from "./ig-core.ts";
/**
 * Units per call, from developers.google.com/youtube/v3/determine_quota_cost (checked Dec 2026).
 * Uploads and search.list have their own bucket of 100 calls a day; everything else shares 10,000 units.
 */
export const YT_COST = {
  "channels.list": 1, "channels.update": 50, "videos.list": 1, "videos.update": 50, "playlists.list": 1, "playlists.insert": 50,
  "playlistItems.list": 1, "playlistItems.insert": 50, "commentThreads.list": 1, "comments.insert": 50, "comments.setModerationStatus": 50,
  "thumbnails.set": 50, "captions.list": 50, "captions.insert": 400, "videos.insert": 1, "search.list": 1,
} as const;
export type YtMethod = keyof typeof YT_COST;

export const YT_DAILY_UNITS = 10_000;
export const YT_BUCKET_LIMIT = 100;
/** Methods with their own daily call bucket instead of the shared units. */
const BUCKET: Partial<Record<YtMethod, "uploads" | "searches">> = { "videos.insert": "uploads", "search.list": "searches" };
/** Leave this many units for writes the owner starts by hand; background jobs stop earlier. */
export const YT_RESERVE = 1_500;

export interface YtQuota { day: string; units: number; uploads: number; searches: number }

/** YouTube's quota day ends at midnight Pacific time. */
export const ytDay = (now: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(now);

/** Can this call run, and what does the quota look like after it? `background` jobs keep the reserve free. */
export function quotaCheck(q: YtQuota | undefined, method: YtMethod, now: number, background = false): { ok: true; next: YtQuota } | { ok: false; reason: string } {
  const day = ytDay(now);
  const cur: YtQuota = q?.day === day ? q : { day, units: 0, uploads: 0, searches: 0 };
  const bucket = BUCKET[method];
  if (bucket) {
    if (cur[bucket] + 1 > YT_BUCKET_LIMIT) return { ok: false, reason: `Daily ${bucket === "uploads" ? "upload" : "search"} limit (${YT_BUCKET_LIMIT}) reached. It resets at midnight US Pacific time.` };
    return { ok: true, next: { ...cur, [bucket]: cur[bucket] + 1 } };
  }
  const cost = YT_COST[method];
  const cap = YT_DAILY_UNITS - (background ? YT_RESERVE : 0);
  if (cur.units + cost > cap) return { ok: false, reason: background ? "Saving the rest of today's YouTube quota for your own actions." : "Today's YouTube quota is used up. It resets at midnight US Pacific time." };
  return { ok: true, next: { ...cur, units: cur.units + cost } };
}

export type YtMode = "practice" | "live" | "paused";

/** What a write does right now: really happen, only be noted (practice), or be stopped (kill switch). Reads are never blocked. */
export function ytWriteGate(mode: YtMode, globalPause: boolean): "live" | "dry-run" | "blocked" {
  if (globalPause || mode === "paused") return "blocked";
  return mode === "live" ? "live" : "dry-run";
}

/** Least access per feature; a scope is asked for only when that feature is switched on. */
export const YT_SCOPES = {
  read: ["https://www.googleapis.com/auth/youtube.readonly", "https://www.googleapis.com/auth/yt-analytics.readonly"],
  upload: ["https://www.googleapis.com/auth/youtube.upload"],
  manage: ["https://www.googleapis.com/auth/youtube.force-ssl"],
  revenue: ["https://www.googleapis.com/auth/yt-analytics-monetary.readonly"],
} as const;
export type YtFeature = keyof typeof YT_SCOPES;
export const hasScopes = (granted: string[] | undefined, f: YtFeature) => YT_SCOPES[f].every((s) => granted?.includes(s));

/** Cached YouTube data must be refreshed or deleted within 30 days (YouTube API Developer Policies III.E.4). */
export const YT_MAX_AGE = 30 * 86_400_000;

/** Retry only what can pass on a later try: rate limits and Google server errors, never a used-up daily quota. */
export function ytRetryable(status: number, reason?: string) {
  if (status >= 500) return true;
  return status === 403 || status === 429 ? reason === "rateLimitExceeded" || reason === "userRateLimitExceeded" : false;
}

/** Exponential backoff with full jitter: 0 … 1s, 2s, 4s (capped at 8s). */
export const ytBackoff = (attempt: number, rand = Math.random) => Math.floor(rand() * Math.min(8_000, 1_000 * 2 ** attempt));

/* ---------------- Channel audit ---------------- */

/** "PT1H2M3S" → seconds (0 when unreadable). */
export function isoSeconds(d: string): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(d ?? "");
  return m ? (+(m[1] ?? 0)) * 86400 + (+(m[2] ?? 0)) * 3600 + (+(m[3] ?? 0)) * 60 + (+(m[4] ?? 0)) : 0;
}

/** The API has no "is a Short" flag; Shorts can be up to 3 minutes, so this is a best guess. */
export const SHORT_MAX = 180;

export interface AuditVideo { id: string; title: string; description: string; publishedAt: number; seconds: number; tags: number; captions: boolean; views: number; likes: number; comments: number }
export interface AuditInput { description: string; keywords: string; country?: string; defaultLanguage?: string; trailer?: string; playlists: number; videos: AuditVideo[] }
export type Priority = "high" | "medium" | "low";
export interface Finding { priority: Priority; area: string; text: string; videos?: string[] }
export interface AuditVideoRow { id: string; title: string; views: number; perDay: number; short: boolean; publishedAt: number }
export interface ChannelAudit {
  score: number;
  findings: Finding[];
  stats: { videos: number; shorts: number; long: number; perMonth: number | null; lastUploadDays: number | null; captionsPct: number | null; chaptersPct: number | null; medianViews: number | null };
  top: AuditVideoRow[];
  bottom: AuditVideoRow[];
}

const DAYS = 86_400_000;
/** "1 title is" / "3 titles are" */
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : null);
const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
/** YouTube makes chapters from a list of timestamps that starts at 0:00 (at least three, each at least 10 seconds). */
export const hasChapters = (description: string) => /(^|\n)\s*\(?0?0:00\)?\s/.test(description) && (description.match(/(^|\n)\s*\(?(\d{1,2}:)?\d{1,2}:\d{2}\)?\s/g) ?? []).length >= 3;

/** Checks done by code, so every finding is true for this channel; the AI only adds advice on top. */
export function auditChannel(a: AuditInput, now: number): ChannelAudit {
  const f: Finding[] = [];
  const add = (priority: Priority, area: string, text: string, videos?: AuditVideo[]) => f.push({ priority, area, text, ...(videos?.length ? { videos: videos.slice(0, 5).map((v) => v.title) } : {}) });
  const vids = [...a.videos].sort((x, y) => y.publishedAt - x.publishedAt);
  const long = vids.filter((v) => v.seconds > SHORT_MAX);
  const shorts = vids.filter((v) => v.seconds > 0 && v.seconds <= SHORT_MAX);

  const desc = a.description.trim();
  if (!desc) add("high", "Channel", "The channel has no description. Write who you are, what you sell and how often you post; put the main search words in the first two lines.");
  else if (desc.length < 300) add("medium", "Channel", `The channel description is short (${desc.length} of 1000 characters). Add what viewers get, your upload days and how to shop.`);
  if (!a.keywords.trim()) add("medium", "Channel", "No channel keywords are set. Add 5–10 words people search for, such as your products and city.");
  if (!a.defaultLanguage) add("low", "Channel", "No default language is set for the channel.");
  if (!a.country) add("low", "Channel", "No country is set for the channel.");
  if (!a.trailer && vids.length >= 3) add("low", "Channel", "No trailer for new visitors. Pick a short video that shows what the channel is about (set it in YouTube Studio → Customisation).");
  if (vids.length >= 6 && a.playlists === 0) add("medium", "Playlists", "There are no playlists. Group videos by topic (for example by product type or occasion) so viewers keep watching.");

  if (!vids.length) add("high", "Uploads", "No videos yet. Start with 2 long videos and 3 Shorts about your best sellers.");
  const lastDays = vids.length ? Math.floor((now - vids[0].publishedAt) / DAYS) : null;
  if (lastDays !== null && lastDays > 30) add("high", "Uploads", `The last upload was ${lastDays} days ago. Viewers and YouTube favour channels that post on a steady schedule.`);
  else if (lastDays !== null && lastDays > 14) add("medium", "Uploads", `The last upload was ${lastDays} days ago. Aim for at least one video a week.`);
  const span = vids.length >= 2 ? (vids[0].publishedAt - vids[vids.length - 1].publishedAt) / DAYS : 0;
  const perMonth = span >= 7 ? Math.round(((vids.length - 1) / span) * 30 * 10) / 10 : null;

  const noCaptions = long.filter((v) => !v.captions);
  if (noCaptions.length) add(noCaptions.length > long.length / 2 ? "medium" : "low", "Captions", `${noCaptions.length} of ${long.length} long videos have no captions. Captions help viewers who watch without sound and help search.`, noCaptions);
  const noChapters = long.filter((v) => v.seconds >= 300 && !hasChapters(v.description));
  if (noChapters.length) add("medium", "Chapters", `${count(noChapters.length, "long video has", "long videos have")} no chapters. Add timestamps starting at 0:00 to the description.`, noChapters);
  const longTitles = vids.filter((v) => v.title.length > 70);
  if (longTitles.length) add("low", "Titles", `${count(longTitles.length, "title is", "titles are")} longer than 70 characters and get cut off in search.`, longTitles);
  const shouting = vids.filter((v) => { const letters = v.title.replace(/[^A-Za-z]/g, ""); return letters.length >= 10 && letters === letters.toUpperCase(); });
  if (shouting.length) add("low", "Titles", `${count(shouting.length, "title is", "titles are")} all in capital letters, which reads as shouting.`, shouting);
  const shortDesc = long.filter((v) => v.description.trim().length < 100);
  if (shortDesc.length) add("medium", "Descriptions", `${count(shortDesc.length, "long video has", "long videos have")} almost no description. The first two lines show in search: say what the video is about.`, shortDesc);
  const noTags = vids.filter((v) => v.tags === 0);
  if (noTags.length > vids.length / 2) add("low", "Tags", `${count(noTags.length, "video has", "videos have")} no tags. A few accurate tags help with misspellings of your brand.`);
  if (vids.length >= 6 && !shorts.length) add("medium", "Shorts", "No Shorts found. Short vertical clips from your long videos bring new viewers.");
  if (vids.length >= 6 && !long.length) add("medium", "Long videos", "Only Shorts found. A few longer videos (try-ons, styling guides) build watch time and loyal subscribers.");

  const rows: AuditVideoRow[] = vids.map((v) => ({ id: v.id, title: v.title, views: v.views, short: v.seconds > 0 && v.seconds <= SHORT_MAX, publishedAt: v.publishedAt, perDay: Math.round((v.views / Math.max(1, (now - v.publishedAt) / DAYS)) * 10) / 10 }));
  // Rank by views per day, so a new video is not compared with a year-old one; skip videos younger than a week.
  const settled = rows.filter((r) => now - r.publishedAt >= 7 * DAYS).sort((x, y) => y.perDay - x.perDay);
  const weight = { high: 15, medium: 7, low: 2 };
  return {
    score: Math.max(0, 100 - f.reduce((s, x) => s + weight[x.priority], 0)),
    findings: f.sort((x, y) => weight[y.priority] - weight[x.priority]),
    stats: { videos: vids.length, shorts: shorts.length, long: long.length, perMonth, lastUploadDays: lastDays, captionsPct: pct(long.length - noCaptions.length, long.length), chaptersPct: pct(long.filter((v) => hasChapters(v.description)).length, long.length), medianViews: median(vids.map((v) => v.views)) },
    top: settled.slice(0, 5),
    // Bottom list never repeats a top video.
    bottom: settled.slice(5).slice(-5).reverse(),
  };
}

/** Channel keywords: space separated, multi-word ones in quotes, 500 characters at most. */
export function formatKeywords(words: string[]): string {
  let out = "";
  for (const w of words.map((x) => x.replace(/["\s]+/g, " ").trim()).filter(Boolean)) {
    const k = w.includes(" ") ? `"${w}"` : w;
    if ((out ? out.length + 1 : 0) + k.length > 500) break;
    out = out ? `${out} ${k}` : k;
  }
  return out;
}
export const parseKeywords = (s: string) => [...(s ?? "").matchAll(/"([^"]+)"|(\S+)/g)].map((m) => (m[1] ?? m[2]).trim()).filter(Boolean);

export interface BrandingChannel { description?: string; keywords?: string; country?: string; defaultLanguage?: string; trackingAnalyticsAccountId?: string; unsubscribedTrailer?: string }
/** channels.update clears every writable field that is left out, so send the current ones back with the change. */
export function brandingUpdate(current: BrandingChannel, change: { description: string; keywords: string }): Required<Pick<BrandingChannel, "description" | "keywords">> & BrandingChannel {
  const keep: BrandingChannel = {};
  for (const k of ["country", "defaultLanguage", "trackingAnalyticsAccountId", "unsubscribedTrailer"] as const) if (current[k]) keep[k] = current[k];
  return { ...keep, description: change.description.slice(0, 1000), keywords: change.keywords.slice(0, 500) };
}

/* ---------------- Research & planner ---------------- */

/** A viewer comment that asks something (English, Hindi or Gujarati in Latin script). */
export function isQuestion(text: string): boolean {
  const t = ` ${(text ?? "").toLowerCase().replace(/\s+/g, " ")} `;
  if (t.trim().length < 6) return false;
  return t.includes("?") || / (how|what|where|when|which|price|size|available|cost|kya|kitna|kitne|kaise|kab|kaha|kahan|su |shu |ketla|ketlo|kyare|kya |kem |kevi|kai rite|link|order) /.test(t);
}

export type PlanType = "long" | "short" | "community";
export interface Cadence { long: number; shorts: number; community: number }

/** Spread n items evenly over the days given (n ≤ days). */
const spread = (days: string[], n: number, shift: number) =>
  Array.from({ length: Math.min(n, days.length) }, (_, i) => days[(Math.round(((i + 0.5) * days.length) / n - 0.5) + shift) % days.length]);

/** Dates for a month: each week (Monday to Sunday, cut at the month's edges) gets the weekly count of each type. */
export function planSlots(month: string, c: Cadence): { date: string; type: PlanType }[] {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const weeks: string[][] = [];
  for (let d = 1; d <= last; d++) {
    const date = new Date(Date.UTC(y, m - 1, d));
    if (d === 1 || date.getUTCDay() === 1) weeks.push([]);
    weeks[weeks.length - 1].push(date.toISOString().slice(0, 10));
  }
  const out: { date: string; type: PlanType }[] = [];
  for (const w of weeks) {
    // A short first or last week gets a share, so the month total stays close to weekly × weeks.
    const share = (n: number) => Math.round((n * w.length) / 7);
    for (const date of spread(w, share(c.long), 0)) out.push({ date, type: "long" });
    for (const date of spread(w, share(c.shorts), 1)) out.push({ date, type: "short" });
    for (const date of spread(w, share(c.community), 2)) out.push({ date, type: "community" });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.type.localeCompare(b.type));
}

/** Middle value of recent views, and uploads a month, from public numbers of a channel's latest videos. */
export function channelPace(videos: { views: number; publishedAt: number }[], now: number) {
  const vs = [...videos].sort((a, b) => b.publishedAt - a.publishedAt);
  const span = vs.length >= 2 ? (vs[0].publishedAt - vs[vs.length - 1].publishedAt) / DAYS : 0;
  return { medianViews: median(vs.map((v) => v.views)), perMonth: span >= 7 ? Math.round(((vs.length - 1) / span) * 30 * 10) / 10 : null, lastUploadDays: vs.length ? Math.floor((now - vs[0].publishedAt) / DAYS) : null };
}

/* ---------------- Scripts, SEO & chapters (Phase 4) ---------------- */

/** 75 → "1:15", 3723 → "1:02:03" */
export function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}
const toSec = (h: string | undefined, m: string, s: string) => (+(h ?? 0)) * 3600 + +m * 60 + +s;

/** Transcript lines with start times, from SRT, WebVTT or plain "1:02 text" lines (e.g. copied from YouTube's transcript panel). */
export function parseTranscript(text: string): { t: number; text: string }[] {
  const out: { t: number; text: string }[] = [];
  const lines = String(text ?? "").replace(/\r/g, "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const cue = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[.,]\d{1,3}\s*-->/.exec(lines[i].trim());
    if (cue) {
      const said: string[] = [];
      while (i + 1 < lines.length && lines[i + 1].trim()) said.push(lines[++i].trim());
      const t = said.join(" ").replace(/<[^>]+>/g, "").trim();
      if (t) out.push({ t: toSec(cue[1], cue[2], cue[3]), text: t });
      continue;
    }
    const plain = /^\(?(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\)?\s*[-–:]?\s*(.*)$/.exec(lines[i].trim());
    if (plain) {
      // YouTube's panel puts the words on the next line.
      const t = plain[4] || (lines[i + 1] && !/^\(?\d{1,2}:\d{2}/.test(lines[i + 1].trim()) ? lines[++i].trim() : "");
      if (t) out.push({ t: toSec(plain[1], plain[2], plain[3]), text: t });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

/**
 * YouTube's chapter rules: first at 0:00, at least three, each at least 10 seconds long.
 * Returns ready "0:00 Title" lines, or [] when the list cannot meet the rules.
 */
export function cleanChapters(list: { t: number; title: string }[], duration?: number): string[] {
  const sorted = list.map((c) => ({ t: Math.max(0, Math.floor(c.t)), title: c.title.replace(/\s+/g, " ").trim().slice(0, 80) }))
    .filter((c) => c.title && (!duration || c.t < duration - 10)).sort((a, b) => a.t - b.t);
  if (!sorted.length) return [];
  sorted[0].t = 0;
  const keep: typeof sorted = [];
  for (const c of sorted) if (!keep.length || c.t - keep[keep.length - 1].t >= 10) keep.push(c);
  return keep.length >= 3 ? keep.map((c) => `${fmtTime(c.t)} ${c.title}`) : [];
}

/** Tag length as YouTube counts it: a tag with a space gets quotes (2 more characters), plus commas between tags. */
export const tagsLength = (tags: string[]) => tags.reduce((n, t) => n + t.length + (t.includes(" ") ? 2 : 0), 0) + Math.max(0, tags.length - 1);

/** Keep tags that fit YouTube's 500-character limit, without duplicates or tags over 100 characters (YouTube drops those). */
export function fitTags(tags: string[]): string[] {
  const out: string[] = [];
  for (const raw of tags) {
    const t = raw.replace(/[<>,]/g, " ").replace(/\s+/g, " ").trim();
    if (!t || t.length > 100 || out.some((o) => o.toLowerCase() === t.toLowerCase())) continue;
    if (tagsLength([...out, t]) > 500) break;
    out.push(t);
  }
  return out;
}

export const cleanHashtags = (tags: string[]) =>
  [...new Set(tags.map((h) => `#${h.replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "")}`).filter((h) => h.length > 2))].slice(0, 5);

const CLICKBAIT = /\b(shocking|you won'?t believe|gone wrong|must watch|100% (?:free|guaranteed)|click here|not clickbait)\b/i;

/** Plain warnings for a title, description and tags before upload. An empty list means it looks fine. */
export function seoWarnings(p: { title: string; description: string; tags: string[]; keyword?: string }): string[] {
  const w: string[] = [];
  const title = p.title.trim();
  if (!title) w.push("Add a title.");
  if (title.length > 100) w.push("YouTube titles can be 100 characters at most.");
  else if (title.length > 70) w.push(`The title is ${title.length} characters; past 70 it gets cut off in search.`);
  const letters = title.replace(/[^A-Za-z]/g, "");
  if (letters.length >= 10 && letters === letters.toUpperCase()) w.push("Avoid writing the title in capital letters.");
  if (CLICKBAIT.test(title) || CLICKBAIT.test(p.description)) w.push("Remove clickbait words; YouTube treats misleading titles as spam.");
  const kw = p.keyword?.trim().toLowerCase();
  if (kw && !title.toLowerCase().slice(0, 45).includes(kw)) w.push(`Put the main search words ("${p.keyword}") near the start of the title.`);
  const first = p.description.trim().split("\n")[0] ?? "";
  if (p.description.trim().length < 100) w.push("Write a longer description: the first two lines show in search.");
  else if (first.length < 40) w.push("Make the first line of the description say what the video is about.");
  if (p.description.length > 5000) w.push("Descriptions can be 5000 characters at most.");
  if (/[<>]/.test(p.title + p.description)) w.push("Remove < and > characters; YouTube does not allow them.");
  const hashtags = p.description.match(/(^|\s)#[\p{L}\p{N}_]+/gu) ?? [];
  if (hashtags.length > 15) w.push("More than 15 hashtags: YouTube ignores all of them. Use 3 to 5.");
  else if (hashtags.length > 5) w.push("Use 3 to 5 hashtags.");
  if (tagsLength(p.tags) > 500) w.push("Tags are over YouTube's 500-character limit.");
  return w;
}

/** Final description: text, then chapters, then hashtags at the end. */
export function buildDescription(text: string, chapters: string[], hashtags: string[]): string {
  const body = text.trim().replace(/(^|\n)\s*\(?(\d{1,2}:)?\d{1,2}:\d{2}\)?\s.*(?=\n|$)/g, "").replace(/\n{3,}/g, "\n\n").trim();
  return [body, chapters.length ? `Chapters\n${chapters.join("\n")}` : "", hashtags.join(" ")].filter(Boolean).join("\n\n").slice(0, 5000);
}

/** Categories that fit a clothing store (videoCategories in India). */
export const YT_CATEGORIES: Record<string, string> = { "26": "Howto & Style", "22": "People & Blogs", "24": "Entertainment", "27": "Education" };
export const YT_LANGS: Record<string, string> = { en: "English", hi: "Hindi", gu: "Gujarati" };

/* ---------------- Upload (Phase 5) ---------------- */

/** Bytes per upload request: Google wants a multiple of 256 KiB. */
export const YT_CHUNK = 16 * 256 * 1024;
export type YtPrivacy = "private" | "unlisted" | "public";

export interface UploadInput {
  approved: boolean;
  /** undefined = not answered yet. These three are never guessed. */
  madeForKids?: boolean;
  synthetic?: boolean;
  paidPromotion?: boolean;
  privacy: string;
  publishAt?: number;
  size: number;
  type: string;
  alreadyUploaded?: string;
  sameTitleVideo?: string;
}

/** What still blocks an upload, in plain words. Empty = ready. */
export function uploadProblems(u: UploadInput, now: number): string[] {
  const p: string[] = [];
  if (u.alreadyUploaded) p.push(`This video is already on YouTube (${u.alreadyUploaded}). Uploading again would make a duplicate.`);
  else if (u.sameTitleVideo) p.push(`Another upload already uses this title (${u.sameTitleVideo}). Change the title to avoid a duplicate.`);
  if (!u.approved) p.push("Approve the title and description first.");
  if (u.madeForKids === undefined) p.push("Answer: is this video made for kids?");
  if (u.synthetic === undefined) p.push("Answer: does it use realistic AI-made or altered content?");
  if (u.paidPromotion === undefined) p.push("Answer: does it include paid promotion?");
  if (!["private", "unlisted", "public"].includes(u.privacy)) p.push("Choose who can see the video.");
  if (u.publishAt !== undefined) {
    if (u.privacy !== "private") p.push("A scheduled video must start as private.");
    if (!(u.publishAt > now + 15 * 60_000)) p.push("Pick a publish time at least 15 minutes from now.");
    else if (u.publishAt > now + 180 * 86_400_000) p.push("Pick a publish time within the next 6 months.");
  }
  if (!/^video\//.test(u.type)) p.push("Choose a video file.");
  else if (!(u.size > 0) || u.size > 256 * 1024 ** 3) p.push("The video must be under 256 GB.");
  return p;
}

/** Next byte to send after Google's "308 Resume Incomplete": `Range: bytes=0-999` → 1000; no header → 0. */
export function rangeNext(range: string | null): number {
  const m = /bytes=0-(\d+)/.exec(range ?? "");
  return m ? Number(m[1]) + 1 : 0;
}

/** Things to check on a Short before upload (YouTube treats vertical videos up to 3 minutes as Shorts). */
export function shortWarnings(type: "long" | "short", v: { seconds: number; width: number; height: number }): string[] {
  const w: string[] = [];
  if (!v.seconds) return w;
  const vertical = v.height >= v.width;
  if (type === "short" && !vertical) w.push("This is planned as a Short, but the video is horizontal. Shorts must be vertical or square.");
  if (type === "short" && v.seconds > SHORT_MAX) w.push("Shorts can be 3 minutes at most. This one is longer, so it will be a normal video.");
  if (type === "long" && vertical && v.seconds <= SHORT_MAX) w.push("This vertical clip is 3 minutes or less, so YouTube will treat it as a Short.");
  return w;
}

/* ---------------- Comments & analytics (Phase 6) ---------------- */

export type YtCommentKind = CommentClass;
export interface YtComment {
  id: string; videoId: string; author: string; text: string; at: number; likes: number; replies: number;
  kind: YtCommentKind;
  /** heldForReview = waiting in YouTube Studio for the owner. */
  held: boolean;
  /** Our own state: new → replied / hidden / done. */
  status: "new" | "replied" | "hidden" | "done";
  draft?: string;
}

/** Label a comment. Questions also count when they have no "?" (e.g. "price ketla"). */
export function commentKind(text: string): YtCommentKind {
  const c = classifyComment(text);
  return c === "other" || c === "compliment" ? (isQuestion(text) ? "question" : c) : c;
}

/** Fresh comments from YouTube, keeping our status and drafts. Newest first, at most 300. */
export function mergeComments(old: YtComment[], fresh: Omit<YtComment, "status" | "kind">[]): YtComment[] {
  const byId = new Map(old.map((c) => [c.id, c]));
  for (const f of fresh) {
    const o = byId.get(f.id);
    byId.set(f.id, { ...f, kind: commentKind(f.text), status: o?.status ?? "new", draft: o?.draft, held: f.held });
  }
  return [...byId.values()].sort((a, b) => b.at - a.at).slice(0, 300);
}

/** Comments that need the owner, most important first. Spam and abuse never need a reply. */
export function toAnswer(list: YtComment[]): YtComment[] {
  const rank: Record<string, number> = { complaint: 0, lead: 1, question: 2 };
  return list.filter((c) => c.status === "new" && !c.held && c.kind !== "spam" && c.kind !== "abusive")
    .sort((a, b) => (rank[a.kind] ?? 3) - (rank[b.kind] ?? 3) || b.at - a.at);
}

export interface YtTotals { views: number; minutes: number; avgViewSeconds: number; subsGained: number; subsLost: number; likes: number; comments: number; shares: number }
export const YT_TOTAL_METRICS = "views,estimatedMinutesWatched,averageViewDuration,subscribersGained,subscribersLost,likes,comments,shares";
export const totalsFromRow = (r: (string | number)[] | undefined): YtTotals => {
  const n = (i: number) => Number(r?.[i]) || 0;
  return { views: n(0), minutes: n(1), avgViewSeconds: n(2), subsGained: n(3), subsLost: n(4), likes: n(5), comments: n(6), shares: n(7) };
};

/** % change, or null when there is nothing to compare with. */
export const pctChange = (cur: number, prev: number) => (prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null);

export const TRAFFIC_LABELS: Record<string, string> = {
  YT_SEARCH: "YouTube search", SUGGESTED: "Suggested videos", BROWSE: "Home & browse", SHORTS: "Shorts feed", EXT_URL: "Other websites",
  NO_LINK_OTHER: "Direct or unknown", PLAYLIST: "Playlists", YT_CHANNEL: "Your channel page", SUBSCRIBER: "Subscriptions", NOTIFICATION: "Notifications",
  YT_OTHER_PAGE: "Other YouTube pages", END_SCREEN: "End screens", HASHTAGS: "Hashtag pages", RELATED_VIDEO: "Related videos",
};

export interface YtAnalytics {
  at: number; from: string; to: string;
  cur: YtTotals; prev: YtTotals;
  daily: { day: string; views: number }[];
  types: { type: string; views: number; minutes: number }[];
  top: { id: string; title: string; views: number; minutes: number; avgPct: number }[];
  sources: { source: string; views: number }[];
}

const signed = (p: number | null) => (p === null ? "" : ` (${p >= 0 ? "+" : ""}${p}%)`);
const num = (n: number) => Math.round(n).toLocaleString("en-IN");

/** The weekly Telegram message. Only numbers YouTube gave us. */
export function ytReportText(a: YtAnalytics, channel: string, pending: number): string {
  const c = a.cur, p = a.prev;
  const net = c.subsGained - c.subsLost;
  const lines = [
    `📺 YouTube report · ${channel} · ${a.from} to ${a.to}`,
    `Views: ${num(c.views)}${signed(pctChange(c.views, p.views))}`,
    `Watch time: ${num(c.minutes / 60)} hours${signed(pctChange(c.minutes, p.minutes))}`,
    `Subscribers: ${net >= 0 ? "+" : ""}${num(net)} (gained ${num(c.subsGained)}, lost ${num(c.subsLost)})`,
    `Average view: ${Math.floor(c.avgViewSeconds / 60)}:${String(Math.round(c.avgViewSeconds % 60)).padStart(2, "0")}`,
  ];
  if (a.top[0]) lines.push(`Top video: ${a.top[0].title} (${num(a.top[0].views)} views)`);
  if (a.sources[0]) lines.push(`Most views came from: ${TRAFFIC_LABELS[a.sources[0].source] ?? a.sources[0].source}`);
  if (pending) lines.push(`💬 ${pending} comment${pending === 1 ? "" : "s"} waiting for your reply`);
  return lines.join("\n");
}
