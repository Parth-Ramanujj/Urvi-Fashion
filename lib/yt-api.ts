import "server-only";
import { ensureIntegrations } from "./automation-core";
import fs from "node:fs";
import path from "node:path";
import { db, mutate, UPLOAD_DIR } from "./db";
import { appBaseUrl, rawIntegrations } from "./integration-settings";
import { agentState, audit, notifyAdmin, telegramConfigured } from "./social-agent";
import { openToken, sealToken } from "./crypto";
import { unverifiedNumbers } from "./ig-core";
import { askJson } from "./llm";
import { newId } from "./crypto";
import { parseEvents } from "./ig-core";
import type { YtAudit, YtPack, YtPlanItem, YtRival } from "./types";
import { ask } from "./llm";
import { mergeComments, toAnswer, totalsFromRow, ytReportText, YT_TOTAL_METRICS, type YtAnalytics, type YtComment, rangeNext, uploadProblems, YT_CHUNK, type UploadInput, buildDescription, cleanChapters, cleanHashtags, fitTags, parseTranscript, YT_CATEGORIES, YT_LANGS, channelPace, isQuestion, planSlots, type Cadence, auditChannel, brandingUpdate, formatKeywords, hasScopes, isoSeconds, parseKeywords, type AuditVideo, type BrandingChannel, quotaCheck, ytBackoff, ytRetryable, ytWriteGate, type YtMethod } from "./yt-core";

/** Every YouTube call goes through here: token refresh, quota guard, kill switch / practice mode, retries and the audit log. */

export class YtError extends Error {
  constructor(message: string, readonly status = 0, readonly reason = "") {
    super(message);
  }
}

const env = (k: string) => (process.env[k] ?? "").trim();
const secret = () => env("YT_TOKEN_KEY") || env("SESSION_SECRET");
export const googleReady = () => ({ clientId: !!env("GOOGLE_CLIENT_ID"), clientSecret: !!env("GOOGLE_CLIENT_SECRET"), tokenKey: !!secret() });
export const YT_CALLBACK = "/api/integrations/youtube/callback";

const yt = () => rawIntegrations().youtube;
/** Writes are blocked by the tab's Paused mode, the shared social kill switch, or AGENT_PAUSED=true. */
export const ytGate = () => ytWriteGate(yt().mode, agentState().paused);

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(15_000),
    body: new URLSearchParams({ client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), ...body }),
  }).catch(() => null);
  const json = res ? ((await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string }) : { error: "network" };
  return { ok: !!res?.ok, ...json };
}

// shortcut: one cached access token per server process; fine for one channel, key it by channel when there are several.
let cached: { token: string; exp: number } | null = null;

async function accessToken(): Promise<string> {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const sealed = yt().refreshToken;
  const refresh = sealed ? openToken(sealed, secret()) : "";
  if (!refresh) throw new YtError("YouTube is not connected");
  const r = await tokenRequest({ grant_type: "refresh_token", refresh_token: refresh });
  if (!r.ok || !r.access_token) {
    if (r.error === "invalid_grant") {
      // The owner removed access in their Google account: forget the token so nothing keeps failing.
      await mutate((d) => { const y = ensureIntegrations(d).youtube; delete y.refreshToken; y.error = "Access to YouTube was removed in your Google account. Connect again."; });
      throw new YtError("Access to YouTube was removed in your Google account. Connect again.");
    }
    throw new YtError("Could not reach Google. Try again in a minute.");
  }
  cached = { token: r.access_token, exp: Date.now() + (r.expires_in ?? 3600) * 1000 };
  return cached.token;
}

interface CallOpts {
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  method?: "GET" | "POST" | "PUT" | "DELETE";
  /** Background jobs stop earlier so the owner always has quota left. */
  background?: boolean;
  /** Set for every call that changes something on YouTube. */
  write?: { action: string; target?: string; detail?: string; actor: string };
  /** Send to the upload endpoint with this raw body instead of JSON. */
  upload?: { body: Uint8Array | string; type: string };
}

/** Call the YouTube Data API v3. A write in practice mode returns { dryRun: true } and only logs what it would do. */
export async function ytCall<T>(api: YtMethod, path: string, o: CallOpts = {}): Promise<T | { dryRun: true }> {
  if (o.write) {
    const gate = ytGate();
    if (gate !== "live") {
      await mutate((d) => audit(d, { actor: o.write!.actor, action: o.write!.action, platform: "youtube", target: o.write!.target, detail: o.write!.detail, mode: gate, reason: gate === "blocked" ? "Agent paused" : "Practice mode" }));
      if (gate === "blocked") throw new YtError("YouTube is paused. Nothing was changed.");
      return { dryRun: true };
    }
  }
  const reserved = await mutate((d) => {
    const y = ensureIntegrations(d).youtube;
    const q = quotaCheck(y.quota, api, Date.now(), o.background);
    if (!q.ok) return q.reason;
    y.quota = q.next;
    return "";
  });
  if (reserved) throw new YtError(reserved, 403, "quotaExceeded");

  const url = new URL(`https://www.googleapis.com/${o.upload ? "upload/" : ""}youtube/v3/${path}`);
  for (const [k, v] of Object.entries(o.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method: o.method ?? "GET", signal: AbortSignal.timeout(30_000),
      headers: { authorization: `Bearer ${await accessToken()}`, ...(o.upload ? { "content-type": o.upload.type } : o.body ? { "content-type": "application/json" } : {}) },
      body: o.upload ? (o.upload.body as BodyInit) : o.body ? JSON.stringify(o.body) : undefined,
    }).catch(() => null);
    const json = res ? ((await res.json().catch(() => ({}))) as { error?: { message?: string; errors?: { reason?: string }[] } }) : {};
    const status = res?.status ?? 503;
    if (res?.ok) {
      if (o.write) await mutate((d) => audit(d, { actor: o.write!.actor, action: o.write!.action, platform: "youtube", target: o.write!.target, detail: o.write!.detail, mode: "live" }));
      // A resumable upload answers with its session URL in the Location header.
      return (o.upload ? { ...json, location: res.headers.get("location") ?? "" } : json) as T;
    }
    if (status === 401) cached = null;
    const reason = json.error?.errors?.[0]?.reason ?? "";
    if (attempt < 3 && (ytRetryable(status, reason) || (status === 401 && attempt === 0))) {
      await new Promise((r) => setTimeout(r, ytBackoff(attempt + 1)));
      continue;
    }
    if (reason === "quotaExceeded") throw new YtError("Google says today's YouTube quota is used up. It resets at midnight US Pacific time.", status, reason);
    throw new YtError(json.error?.message || `YouTube returned an error (${status})`, status, reason);
  }
}

interface ChannelsList { items?: { id: string; snippet?: { title?: string; customUrl?: string; thumbnails?: { default?: { url?: string } } }; statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean; videoCount?: string; viewCount?: string } }[] }

/** Load the connected channel's name and totals (1 unit). */
export async function refreshChannel(background = false) {
  const r = (await ytCall<ChannelsList>("channels.list", "channels", { query: { part: "snippet,statistics", mine: true }, background })) as ChannelsList;
  const c = r.items?.[0];
  if (!c) throw new YtError("This Google account has no YouTube channel. Create one on YouTube first, or sign in with the account that owns the channel.");
  const num = (v?: string) => (v === undefined ? undefined : Number(v));
  const channel = {
    id: c.id, title: c.snippet?.title ?? "", handle: c.snippet?.customUrl, thumb: c.snippet?.thumbnails?.default?.url,
    subscribers: num(c.statistics?.subscriberCount), hiddenSubscribers: c.statistics?.hiddenSubscriberCount, videos: num(c.statistics?.videoCount), views: num(c.statistics?.viewCount), fetchedAt: Date.now(),
  };
  await mutate((d) => { const y = ensureIntegrations(d).youtube; y.channel = channel; delete y.error; });
  return channel;
}

/** Finish the Google sign-in: keep the refresh token (encrypted) and load the channel. */
export async function connectWithCode(code: string, redirectUri: string, actor: string) {
  const r = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
  if (!r.ok || !r.access_token) throw new YtError("Google did not accept the sign-in. Try again.");
  const prev = yt();
  // Google sends a refresh token only on first consent; when adding a scope later the old one stays valid.
  const refresh = r.refresh_token ?? (prev.refreshToken ? openToken(prev.refreshToken, secret()) : "");
  if (!refresh) throw new YtError("Google did not give long-term access. Remove this app in your Google account's third-party access page, then connect again.");
  cached = { token: r.access_token, exp: Date.now() + (r.expires_in ?? 3600) * 1000 };
  const scopes = (r.scope ?? "").split(" ").filter(Boolean);
  await mutate((d) => {
    const y = ensureIntegrations(d).youtube;
    y.refreshToken = sealToken(refresh, secret());
    y.scopes = scopes;
    y.connectedAt ??= Date.now();
    y.connectedBy = actor;
    delete y.error;
    audit(d, { actor, action: "Connected YouTube", platform: "youtube", detail: scopes.map((s) => s.split("/").pop()).join(", "), mode: "live" });
  });
  try {
    return await refreshChannel();
  } catch (e) {
    await mutate((d) => { ensureIntegrations(d).youtube.error = e instanceof Error ? e.message : "Could not load the channel"; });
    throw e;
  }
}

/** Revoke Google access and delete every piece of YouTube data we keep (Developer Policies: within 7 days of revocation). */
export async function disconnectYouTube(actor: string) {
  const sealed = yt().refreshToken;
  const token = sealed ? openToken(sealed, secret()) : "";
  if (token) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST", signal: AbortSignal.timeout(10_000) }).catch(() => null);
  cached = null;
  await mutate((d) => {
    const y = ensureIntegrations(d).youtube;
    d.integrations!.youtube = { mode: "practice", autoPublish: false, madeForKids: y.madeForKids };
    audit(d, { actor, action: "Disconnected YouTube and deleted its data", platform: "youtube", mode: "live" });
  });
}

/** Daily: refresh cached channel data (1 unit) or delete it when it can no longer be refreshed (30-day rule). */
export async function ytDaily() {
  const yy = db().integrations?.youtube;
  if (yy?.lastAudit || yy?.research || yy?.rivals?.length || yy?.comments || yy?.analytics) await mutate((d) => dropOldAudit(ensureIntegrations(d).youtube));
  const y = db().integrations?.youtube;
  if (!y?.refreshToken) return;
  await ytWeekly().catch((e) => console.error("[youtube] weekly report failed", e instanceof Error ? e.message : e));
  if (y.channel && Date.now() - y.channel.fetchedAt < 86_400_000) return;
  await refreshChannel(true).catch(async (e) => {
    console.error("[youtube] daily refresh failed", e instanceof Error ? e.message : e);
    if (y.channel && Date.now() - y.channel.fetchedAt > 30 * 86_400_000) await mutate((d) => { delete ensureIntegrations(d).youtube.channel; });
  });
}

/** 30-day rule: an audit that was not run again is deleted. Call inside mutate(). */
export function dropOldAudit(y: { lastAudit?: YtAudit; research?: { at: number }; rivals?: YtRival[]; comments?: { at: number }; analytics?: { at: number } }, now = Date.now()) {
  const old = (at: number) => now - at > 30 * 86_400_000;
  if (y.comments && old(y.comments.at)) delete y.comments;
  if (y.analytics && old(y.analytics.at)) delete y.analytics;
  if (y.lastAudit && old(y.lastAudit.at)) delete y.lastAudit;
  if (y.research && old(y.research.at)) delete y.research;
  if (y.rivals) y.rivals = y.rivals.filter((r) => !old(r.at));
}

interface Branding { items?: { id: string; brandingSettings?: { channel?: BrandingChannel }; contentDetails?: { relatedPlaylists?: { uploads?: string } } }[] }
type R<T> = T | { dryRun: true };
const real = <T,>(r: R<T>) => r as T;

async function readBranding() {
  const r = real(await ytCall<Branding>("channels.list", "channels", { query: { part: "brandingSettings,contentDetails", mine: true } }));
  const c = r.items?.[0];
  if (!c) throw new YtError("This Google account has no YouTube channel.");
  return { id: c.id, branding: c.brandingSettings?.channel ?? {}, uploads: c.contentDetails?.relatedPlaylists?.uploads };
}

/** Read the channel, its playlists and the last 50 uploads (about 4 quota units), then run the code checks. */
export async function runChannelAudit(actor: string) {
  const { branding, uploads } = await readBranding();
  const pl = real(await ytCall<{ pageInfo?: { totalResults?: number } }>("playlists.list", "playlists", { query: { part: "id", mine: true, maxResults: 50 } }));
  let videos: AuditVideo[] = [];
  if (uploads) {
    const items = real(await ytCall<{ items?: { contentDetails?: { videoId?: string } }[] }>("playlistItems.list", "playlistItems", { query: { part: "contentDetails", playlistId: uploads, maxResults: 50 } }));
    const ids = (items.items ?? []).map((i) => i.contentDetails?.videoId).filter(Boolean).join(",");
    if (ids) {
      type V = { id: string; snippet?: { title?: string; description?: string; publishedAt?: string; tags?: string[] }; contentDetails?: { duration?: string; caption?: string }; statistics?: { viewCount?: string; likeCount?: string; commentCount?: string } };
      const vr = real(await ytCall<{ items?: V[] }>("videos.list", "videos", { query: { part: "snippet,contentDetails,statistics", id: ids, maxResults: 50 } }));
      videos = (vr.items ?? []).map((v) => ({
        id: v.id, title: v.snippet?.title ?? "", description: v.snippet?.description ?? "", publishedAt: Date.parse(v.snippet?.publishedAt ?? "") || 0,
        seconds: isoSeconds(v.contentDetails?.duration ?? ""), tags: v.snippet?.tags?.length ?? 0, captions: v.contentDetails?.caption === "true",
        views: Number(v.statistics?.viewCount ?? 0), likes: Number(v.statistics?.likeCount ?? 0), comments: Number(v.statistics?.commentCount ?? 0),
      }));
    }
  }
  const result = auditChannel({ description: branding.description ?? "", keywords: branding.keywords ?? "", country: branding.country, defaultLanguage: branding.defaultLanguage, trailer: branding.unsubscribedTrailer, playlists: pl.pageInfo?.totalResults ?? 0, videos }, Date.now());
  await mutate((d) => {
    const y = ensureIntegrations(d).youtube;
    y.lastAudit = { at: Date.now(), result, branding };
    audit(d, { actor, action: "Ran channel audit", platform: "youtube", detail: `Score ${result.score}, ${result.findings.length} things to fix, ${videos.length} videos`, mode: "live" });
  });
  return result;
}

/** AI advice on top of the code checks: a summary, extra to-dos, and a draft channel description + keywords. */
export async function auditAdvice() {
  const la = yt().lastAudit;
  if (!la) throw new YtError("Run the audit first.");
  const brand = db().brand?.name ?? "our store";
  const data = { brand, channel: yt().channel?.title, currentDescription: la.branding.description ?? "", currentKeywords: parseKeywords(la.branding.keywords ?? ""), score: la.result.score, stats: la.result.stats, findings: la.result.findings.map((f) => `${f.priority}: ${f.text}`), topVideos: la.result.top.map((t) => t.title), weakVideos: la.result.bottom.map((t) => t.title) };
  const out = await askJson<{ summary?: string; todo?: string[]; description?: string; keywords?: string[] }>(
    `You are a YouTube channel consultant for ${brand}, an online clothing store in India. Write in simple English.
Return ONLY JSON: {"summary": string, "todo": string[], "description": string, "keywords": string[]}.
- summary: 3 to 5 short sentences on how the channel is doing. Use ONLY numbers from the data; never invent numbers.
- todo: up to 6 practical next steps, most important first, that are NOT already in "findings". No numbers.
- description: a new channel description, at most 900 characters, first two lines say what the channel offers. Only facts from the data or general facts about the store; no fake claims, offers, prices, reviews or promises. No keyword stuffing.
- keywords: 5 to 12 search words or short phrases that truly describe this channel.
Follow YouTube's spam and misleading-metadata policies.`,
    JSON.stringify(data),
  );
  const summary = String(out.summary ?? "").slice(0, 1200);
  const todo = (Array.isArray(out.todo) ? out.todo : []).map((t) => String(t).slice(0, 300)).slice(0, 6);
  const bad = unverifiedNumbers([summary, ...todo].join(" "), data);
  if (bad.length) throw new YtError(`The AI used numbers that are not in your data (${bad.slice(0, 4).join(", ")}), so its advice was thrown away. Try again.`);
  const ai = { at: Date.now(), summary, todo, description: String(out.description ?? "").slice(0, 1000), keywords: parseKeywords(formatKeywords((Array.isArray(out.keywords) ? out.keywords : []).map(String))) };
  await mutate((d) => { const y = ensureIntegrations(d).youtube; if (y.lastAudit) y.lastAudit.ai = ai; });
  return ai;
}

/** Change the channel description and keywords. Other channel settings are read first and sent back unchanged. */
export async function updateChannelText(description: string, keywords: string[], actor: string) {
  if (!hasScopes(yt().scopes, "manage")) throw new YtError('Allow "Manage comments & edit videos" in Settings → Permissions first.');
  const { id, branding } = await readBranding();
  const body = brandingUpdate(branding, { description, keywords: formatKeywords(keywords) });
  const r = await ytCall<unknown>("channels.update", "channels", {
    method: "PUT", query: { part: "brandingSettings" }, body: { id, brandingSettings: { channel: body } },
    write: { action: "Update channel description and keywords", target: id, detail: `${body.description.slice(0, 80)}… | ${body.keywords}`, actor },
  });
  const dry = !!(r && typeof r === "object" && "dryRun" in r);
  if (!dry) await mutate((d) => { const y = ensureIntegrations(d).youtube; if (y.lastAudit) y.lastAudit.branding = { ...y.lastAudit.branding, ...body }; });
  return { dryRun: dry };
}

/* ---------------- Research & planner (Phase 3) ---------------- */

/** YouTube Analytics API (its own quota, not the 10,000 Data API units). */
async function ytReport(q: Record<string, string | number>) {
  const url = new URL("https://youtubeanalytics.googleapis.com/v2/reports");
  for (const [k, v] of Object.entries({ ids: "channel==MINE", ...q })) url.searchParams.set(k, String(v));
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers: { authorization: `Bearer ${await accessToken()}` }, signal: AbortSignal.timeout(30_000) }).catch(() => null);
    const json = res ? ((await res.json().catch(() => ({}))) as { rows?: (string | number)[][]; error?: { message?: string } }) : {};
    if (res?.ok) return json.rows ?? [];
    if (res?.status === 401) cached = null;
    if (attempt < 2 && (!res || res.status >= 500 || res.status === 401)) { await new Promise((r) => setTimeout(r, ytBackoff(attempt + 1))); continue; }
    throw new YtError(json.error?.message || "YouTube Analytics did not answer. Try again.", res?.status ?? 0);
  }
}

const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Top search terms that brought viewers (last 90 days) and questions from recent comments. */
export async function runResearch(actor: string) {
  const now = Date.now();
  const rows = await ytReport({ startDate: isoDay(now - 90 * 86_400_000), endDate: isoDay(now), metrics: "views", dimensions: "insightTrafficSourceDetail", filters: "insightTrafficSourceType==YT_SEARCH", sort: "-views", maxResults: 25 });
  const searchTerms = rows.map((r) => ({ term: String(r[0]), views: Number(r[1]) || 0 })).filter((t) => t.term);
  // Reading comments needs the "manage" permission (youtube.force-ssl); without it, questions are skipped.
  const commentsAllowed = hasScopes(yt().scopes, "manage");
  let questions: { text: string; videoId: string; at: number }[] = [];
  const channelId = yt().channel?.id;
  if (commentsAllowed && channelId) {
    type T = { items?: { snippet?: { videoId?: string; topLevelComment?: { snippet?: { textDisplay?: string; publishedAt?: string } } } }[] };
    const r = real(await ytCall<T>("commentThreads.list", "commentThreads", { query: { part: "snippet", allThreadsRelatedToChannelId: channelId, maxResults: 100, order: "time", textFormat: "plainText" } }));
    questions = (r.items ?? []).map((i) => ({ text: (i.snippet?.topLevelComment?.snippet?.textDisplay ?? "").slice(0, 300), videoId: i.snippet?.videoId ?? "", at: Date.parse(i.snippet?.topLevelComment?.snippet?.publishedAt ?? "") || 0 }))
      .filter((q) => isQuestion(q.text)).slice(0, 25);
  }
  await mutate((d) => {
    ensureIntegrations(d).youtube.research = { at: now, searchTerms, questions, commentsAllowed };
    audit(d, { actor, action: "Collected YouTube research", platform: "youtube", detail: `${searchTerms.length} search terms, ${questions.length} viewer questions`, mode: "live" });
  });
}

type Pub = { id: string; snippet?: { title?: string; publishedAt?: string; channelTitle?: string; customUrl?: string }; statistics?: { viewCount?: string; subscriberCount?: string; videoCount?: string } };

/** Public numbers of the latest videos in an uploads playlist (2 units). */
async function latestVideos(uploads: string, n: number) {
  const items = real(await ytCall<{ items?: { contentDetails?: { videoId?: string } }[] }>("playlistItems.list", "playlistItems", { query: { part: "contentDetails", playlistId: uploads, maxResults: n } }));
  const ids = (items.items ?? []).map((i) => i.contentDetails?.videoId).filter(Boolean).join(",");
  if (!ids) return [];
  const vr = real(await ytCall<{ items?: Pub[] }>("videos.list", "videos", { query: { part: "snippet,statistics", id: ids } }));
  return (vr.items ?? []).map((v) => ({ id: v.id, title: v.snippet?.title ?? "", views: Number(v.statistics?.viewCount ?? 0), publishedAt: Date.parse(v.snippet?.publishedAt ?? "") || 0 }));
}

/** Compare with another channel by its @handle: official public numbers only (about 3 units). */
export async function addRival(handle: string, actor: string) {
  const h = handle.trim().replace(/^https?:\/\/(www\.)?youtube\.com\//i, "").replace(/^@?/, "@").replace(/[/?#].*$/, "");
  if (!/^@[\w.-]{3,30}$/.test(h)) throw new YtError("Enter a channel handle like @shopname");
  type C = { items?: (Pub & { contentDetails?: { relatedPlaylists?: { uploads?: string } } })[] };
  const r = real(await ytCall<C>("channels.list", "channels", { query: { part: "snippet,statistics,contentDetails", forHandle: h } }));
  const c = r.items?.[0];
  if (!c) throw new YtError(`No YouTube channel found for ${h}`);
  const uploads = c.contentDetails?.relatedPlaylists?.uploads;
  const pace = channelPace(uploads ? await latestVideos(uploads, 10) : [], Date.now());
  const n = (v?: string) => (v === undefined ? undefined : Number(v));
  const rival: YtRival = { id: c.id, handle: c.snippet?.customUrl || h, title: c.snippet?.title ?? h, subscribers: n(c.statistics?.subscriberCount), videos: n(c.statistics?.videoCount), views: n(c.statistics?.viewCount), ...pace, at: Date.now() };
  await mutate((d) => {
    const y = ensureIntegrations(d).youtube;
    y.rivals = [rival, ...(y.rivals ?? []).filter((x) => x.id !== rival.id)].slice(0, 5);
    audit(d, { actor, action: "Compared with a channel", platform: "youtube", target: rival.handle, mode: "live" });
  });
}

/** How big is a topic on YouTube in India: top videos of the last year (1 search call + 1 unit). */
export async function topicCheck(q: string) {
  const query = q.trim().slice(0, 100);
  if (query.length < 3) throw new YtError("Type a topic to check");
  const s = real(await ytCall<{ items?: { id?: { videoId?: string } }[] }>("search.list", "search", {
    query: { part: "id", q: query, type: "video", order: "viewCount", regionCode: "IN", publishedAfter: new Date(Date.now() - 365 * 86_400_000).toISOString(), maxResults: 10 },
  }));
  const ids = (s.items ?? []).map((i) => i.id?.videoId).filter(Boolean).join(",");
  if (!ids) return { query, videos: [], medianViews: null };
  const vr = real(await ytCall<{ items?: Pub[] }>("videos.list", "videos", { query: { part: "snippet,statistics", id: ids } }));
  const videos = (vr.items ?? []).map((v) => ({ id: v.id, title: v.snippet?.title ?? "", channel: v.snippet?.channelTitle ?? "", views: Number(v.statistics?.viewCount ?? 0), publishedAt: Date.parse(v.snippet?.publishedAt ?? "") || 0 }));
  return { query, videos, medianViews: channelPace(videos, Date.now()).medianViews };
}

const GOALS = ["Reach new viewers", "Get subscribers", "Sell products", "Answer viewer questions", "Build watch time"];

/** Fill a month: code picks the dates from the weekly plan, the AI suggests a topic for each date. Planned and done items are kept. */
export async function aiPlanMonth(month: string, cadence: Cadence, actor: string) {
  const slots = planSlots(month, cadence);
  if (!slots.length) throw new YtError("Choose at least one video, Short or post a week");
  if (slots.length > 60) throw new YtError("That is too much for one month. Lower the numbers.");
  const y = yt();
  const keep = (y.plan ?? []).filter((p) => p.date.startsWith(month) && p.status !== "idea");
  const free = slots.filter((s) => !keep.some((k) => k.date === s.date && k.type === s.type));
  if (!free.length) throw new YtError("Every slot in this month is already planned.");
  const data = {
    brand: db().brand?.name ?? "our store", business: "online clothing store in India (ethnic and everyday wear)", month,
    festivals: parseEvents(agentState().events, Number(month.slice(0, 4))).filter((e) => e.date.startsWith(month)),
    topVideos: y.lastAudit?.result.top.map((t) => t.title) ?? [], searchTerms: y.research?.searchTerms.map((t) => t.term) ?? [], viewerQuestions: y.research?.questions.map((q) => q.text) ?? [],
    alreadyPlanned: (y.plan ?? []).filter((p) => p.date >= `${month}-01`).map((p) => p.title), slots: free,
  };
  const out = await askJson<{ items?: { title?: string; idea?: string; goal?: string; source?: string }[] }>(
    `You plan YouTube content for ${data.brand}, an ${data.business}.
Return ONLY JSON: {"items": [{"title", "idea", "goal", "source"}]} with exactly one item per slot, in the same order as "slots".
- long = a long video (try-on, styling guide, size guide, behind the scenes); short = a vertical Short under 60 seconds with a hook in the first 2 seconds; community = a text or poll post for the Community tab.
- title: honest, under 70 characters, main search words near the start, no clickbait, no ALL CAPS.
- idea: 1 or 2 sentences on what to show.
- goal: one of ${GOALS.join(" | ")}.
- source: why this topic, e.g. "Search: <term>", "Question: <short>", "Festival: <name>", "Top video", "Evergreen".
- Use festivals near their dates, answer viewer questions, build on search terms and top videos. Do not repeat "alreadyPlanned".
- Never invent offers, prices, discounts, reviews or facts about the store.`,
    JSON.stringify(data),
  );
  const items = Array.isArray(out.items) ? out.items : [];
  const fresh: YtPlanItem[] = free.map((s, i) => ({
    id: newId(8), date: s.date, type: s.type, status: "idea",
    title: String(items[i]?.title ?? "").slice(0, 100) || "Topic to decide", idea: String(items[i]?.idea ?? "").slice(0, 400),
    goal: GOALS.includes(String(items[i]?.goal)) ? String(items[i]?.goal) : GOALS[0], source: String(items[i]?.source ?? "").slice(0, 80) || undefined,
  }));
  await mutate((d) => {
    const yy = ensureIntegrations(d).youtube;
    yy.plan = [...(yy.plan ?? []).filter((p) => !(p.date.startsWith(month) && p.status === "idea")), ...fresh].sort((a, b) => a.date.localeCompare(b.date));
    audit(d, { actor, action: "Planned YouTube month", platform: "youtube", target: month, detail: `${fresh.length} ideas`, mode: "live" });
  });
  return fresh.length;
}
export const YT_GOALS = GOALS;

/* ---------------- Scripts, SEO & chapters (Phase 4) ---------------- */

const RULES = `Rules: be honest and accurate to the video. Never invent offers, prices, discounts, reviews, testimonials, celebrity links or facts about the store. No clickbait, no keyword stuffing, no ALL CAPS. Follow YouTube's spam, deceptive practices and misleading metadata policies.`;
const brandName = () => db().brand?.name ?? "our store";

export function planItem(id: string): YtPlanItem {
  const it = (yt().plan ?? []).find((p) => p.id === id);
  if (!it) throw new YtError("This calendar item was deleted.");
  if (it.type === "community") throw new YtError("Community posts have no video to write for.");
  return it;
}

/** Save part of a calendar item's pack. Call outside mutate(). */
export async function savePack(id: string, change: Partial<YtPack>) {
  await mutate((d) => {
    const it = (ensureIntegrations(d).youtube.plan ?? []).find((p) => p.id === id);
    if (!it) throw new YtError("This calendar item was deleted.");
    it.pack = { ...it.pack, ...change };
  });
}

/** A ready-to-read script. Long video: hook, outline, retention moments, CTA, end screen. Short: hook in 2 seconds and a loop ending. */
export async function aiScript(id: string, minutes: number) {
  const it = planItem(id);
  const short = it.type === "short";
  const text = await ask(
    `You write YouTube ${short ? "Shorts" : "video"} scripts for ${brandName()}, an online clothing store in India. Simple spoken English; if the topic is in Hindi or Gujarati, write in that language in Latin script.
${short ? `Format a 15–60 second vertical Short:
HOOK (0–2 sec): one line plus what is on screen.
BEATS: 3–6 short lines with on-screen text in [brackets].
LOOP ENDING: a last line that flows back into the first.
CTA: one soft line.` : `Format a ${minutes}-minute video:
HOOK (first 15–30 sec): what the viewer gets, shown not told.
OUTLINE: numbered sections with a rough time for each and 2–4 talking points.
RETENTION: 3 moments to keep people watching (a reveal, a comparison, a question).
CTA: one natural call to action (subscribe, or see the link in the description).
END SCREEN: which video or playlist to suggest for the last 5–20 seconds.`}
Plain text, no markdown symbols. ${RULES}`,
    JSON.stringify({ title: it.title, idea: it.idea, goal: it.goal, source: it.source }),
  );
  const script = text.trim().slice(0, 8000);
  await savePack(id, { script });
  return script;
}

/** Chapters from a pasted transcript. The AI may only use start times that are in the transcript; code checks YouTube's rules. */
export async function aiChapters(id: string, transcript: string) {
  planItem(id);
  const lines = parseTranscript(transcript);
  if (lines.length < 3) throw new YtError("Paste a transcript with times (SRT, VTT, or lines like 1:20 text).");
  const starts = new Set(lines.map((l) => l.t));
  // shortcut: long transcripts are thinned to every 3rd line for the AI; fine for chapters, upgrade if titles miss topics.
  const shown = lines.length > 600 ? lines.filter((_, i) => i % 3 === 0) : lines;
  const out = await askJson<{ chapters?: { t?: number; title?: string }[] }>(
    `Make YouTube chapters for a video from its transcript. Return ONLY JSON {"chapters":[{"t": seconds, "title": string}]}.
- 3 to 12 chapters; the first at 0; each at least 10 seconds after the previous one.
- t must be one of the "t" values in the transcript.
- title: 2–6 words saying what that part covers, in the transcript's language.`,
    JSON.stringify(shown.map((l) => ({ t: l.t, text: l.text.slice(0, 160) }))),
  );
  const chapters = cleanChapters((Array.isArray(out.chapters) ? out.chapters : []).filter((c) => Number(c.t) === 0 || starts.has(Number(c.t))).map((c) => ({ t: Number(c.t), title: String(c.title ?? "") })));
  if (!chapters.length) throw new YtError("Could not make at least 3 chapters 10 seconds apart from this transcript. Try a longer transcript.");
  await savePack(id, { transcript: transcript.slice(0, 50_000), chapters });
  return chapters;
}

/** Title options, description, tags, hashtags and thumbnail ideas. */
export async function aiSeo(id: string) {
  const it = planItem(id);
  const y = yt();
  const data = {
    brand: brandName(), type: it.type === "short" ? "YouTube Short" : "long video", title: it.title, idea: it.idea, goal: it.goal,
    script: it.pack?.script?.slice(0, 3000), chapters: it.pack?.chapters, searchTermsThatWork: y.research?.searchTerms.slice(0, 10).map((t) => t.term), storeUrl: appBaseUrl() || undefined,
  };
  const out = await askJson<{ keyword?: string; titles?: string[]; description?: string; tags?: string[]; hashtags?: string[]; thumbs?: { text?: string; scene?: string }[] }>(
    `You do YouTube SEO for ${data.brand}, an online clothing store in India. Return ONLY JSON:
{"keyword": the main search phrase, "titles": [3 options], "description": string, "tags": [8-15], "hashtags": [3-5], "thumbs": [3 x {"text", "scene"}]}
- titles: under 70 characters, keyword near the start, honest, different angles. ${it.type === "short" ? "Shorts titles can be shorter." : ""}
- description: first two lines say clearly what the viewer gets (they show in search); then 1 short paragraph; then "Shop: <storeUrl>" only if storeUrl is given. Do NOT write chapters or hashtags in it.
- tags: real search phrases for this video, including common misspellings of the product words; nothing unrelated.
- hashtags: without spaces.
- thumbs: text = 2–4 big words for the thumbnail; scene = what the photo shows. Must match what is really in the video.
${RULES}`,
    JSON.stringify(data),
  );
  const seo = {
    keyword: String(out.keyword ?? "").slice(0, 60),
    titles: (Array.isArray(out.titles) ? out.titles : []).map((t) => String(t).replace(/[<>]/g, "").slice(0, 100)).filter(Boolean).slice(0, 3),
    description: String(out.description ?? "").replace(/[<>]/g, "").slice(0, 3000),
    tags: fitTags((Array.isArray(out.tags) ? out.tags : []).map(String)),
    hashtags: cleanHashtags((Array.isArray(out.hashtags) ? out.hashtags : []).map(String)),
    thumbs: (Array.isArray(out.thumbs) ? out.thumbs : []).slice(0, 3).map((t) => ({ text: String(t.text ?? "").slice(0, 40), scene: String(t.scene ?? "").slice(0, 200) })),
    at: Date.now(),
  };
  if (!seo.titles.length) throw new YtError("The AI returned no titles. Try again.");
  await savePack(id, { seo });
  return seo;
}

/** The owner's approved title, description, tags, category and language, ready for upload. */
export async function saveFinal(id: string, f: { title: string; description: string; tags: string[]; hashtags: string[]; category: string; language: string }) {
  const title = f.title.replace(/[<>]/g, "").trim().slice(0, 100);
  if (!title) throw new YtError("Add a title");
  const it = planItem(id);
  const final = {
    title, description: buildDescription(f.description.replace(/[<>]/g, ""), it.pack?.chapters ?? [], cleanHashtags(f.hashtags)),
    tags: fitTags(f.tags), category: f.category in YT_CATEGORIES ? f.category : "26", language: f.language in YT_LANGS ? f.language : "en",
  };
  await savePack(id, { final });
  return final;
}

/* ---------------- Upload (Phase 5) ---------------- */

const findUploaded = (title: string, exceptId: string) => (yt().plan ?? []).find((p) => p.id !== exceptId && p.pack?.video && p.pack.final?.title.trim().toLowerCase() === title.trim().toLowerCase())?.pack?.video?.id;

export interface StartUpload { id: string; size: number; type: string; privacy: string; publishAt?: number; madeForKids?: boolean; synthetic?: boolean; paidPromotion?: boolean; notify: boolean; playlistId?: string; actor: string }

/** Ask Google for an upload session (1 of the 100 daily uploads). Returns where to start sending bytes, or dryRun in practice mode. */
export async function startUpload(s: StartUpload): Promise<{ dryRun: true } | { next: number }> {
  if (!hasScopes(yt().scopes, "upload")) throw new YtError('Allow "Upload videos" in Settings → Permissions first.');
  const it = planItem(s.id), fin = it.pack?.final;
  const input: UploadInput = { approved: !!fin, madeForKids: s.madeForKids, synthetic: s.synthetic, paidPromotion: s.paidPromotion, privacy: s.privacy, publishAt: s.publishAt, size: s.size, type: s.type, alreadyUploaded: it.pack?.video?.id, sameTitleVideo: fin ? findUploaded(fin.title, s.id) : undefined };
  const problems = uploadProblems(input, Date.now());
  if (problems.length) throw new YtError(problems[0]);

  // Same video picked again after a dropped connection: continue the old session, no new quota.
  const old = yt().upload;
  if (old && old.itemId === s.id && old.size === s.size && Date.now() - old.at < 6 * 86_400_000 && ytGate() === "live") {
    const r = await sessionPut(old.uri, old.size);
    if (r?.status === 308) return { next: rangeNext(r.headers.get("range")) };
  }

  const status: Record<string, unknown> = { privacyStatus: s.privacy, selfDeclaredMadeForKids: s.madeForKids, containsSyntheticMedia: s.synthetic, embeddable: true, license: "youtube" };
  if (s.publishAt) status.publishAt = new Date(s.publishAt).toISOString();
  const body = JSON.stringify({
    snippet: { title: fin!.title, description: fin!.description, tags: fin!.tags, categoryId: fin!.category, defaultLanguage: fin!.language, defaultAudioLanguage: fin!.language },
    status, paidProductPlacementDetails: { hasPaidProductPlacement: s.paidPromotion },
  });
  const when = s.publishAt ? `scheduled ${new Date(s.publishAt).toISOString().slice(0, 16)} UTC` : s.privacy;
  const r = await ytCall<{ location: string }>("videos.insert", "videos", {
    method: "POST", query: { uploadType: "resumable", part: "snippet,status,paidProductPlacementDetails", notifySubscribers: s.notify },
    upload: { body, type: "application/json; charset=UTF-8" },
    write: { action: "Upload video", target: fin!.title, detail: `${when} · made for kids: ${s.madeForKids ? "yes" : "no"} · AI content: ${s.synthetic ? "yes" : "no"} · paid promotion: ${s.paidPromotion ? "yes" : "no"} · ${(s.size / 1024 ** 2).toFixed(0)} MB`, actor: s.actor },
  });
  if ("dryRun" in r) return r;
  if (!r.location) throw new YtError("YouTube did not start the upload. Try again.");
  await mutate((d) => { ensureIntegrations(d).youtube.upload = { itemId: s.id, uri: r.location, size: s.size, type: s.type, at: Date.now(), by: s.actor, privacy: s.privacy, publishAt: s.publishAt, playlistId: s.playlistId }; });
  return { next: 0 };
}

/** PUT to the session URL: a piece of the file, or with no body just "how far did you get?". */
async function sessionPut(uri: string, size: number, start?: number, chunk?: Uint8Array, type?: string) {
  const range = chunk ? `bytes ${start}-${start! + chunk.length - 1}/${size}` : `bytes */${size}`;
  return fetch(uri, {
    method: "PUT", signal: AbortSignal.timeout(120_000),
    headers: { authorization: `Bearer ${await accessToken()}`, "content-range": range, ...(type ? { "content-type": type } : {}) },
    body: chunk as BodyInit | undefined,
  }).catch(() => null);
}

/** Send one piece. Returns the next byte to send, or the new video when YouTube has the whole file. */
export async function uploadChunk(start: number, chunk: Uint8Array): Promise<{ next: number } | { videoId: string }> {
  const up = yt().upload;
  if (!up) throw new YtError("No upload is running. Start it again.");
  if (ytGate() !== "live") throw new YtError("YouTube was paused or set to practice, so the upload stopped.");
  const last = start + chunk.length >= up.size;
  if (start < 0 || start + chunk.length > up.size || (!last && chunk.length !== YT_CHUNK)) throw new YtError("That piece of the file does not fit. Start again.");
  let res = await sessionPut(up.uri, up.size, start, chunk, up.type);
  if (!res || res.status === 401 || res.status >= 500) {
    if (res?.status === 401) cached = null;
    await new Promise((r) => setTimeout(r, ytBackoff(1)));
    res = await sessionPut(up.uri, up.size); // ask where Google got to, and carry on from there
  }
  if (!res) throw new YtError("Could not reach YouTube. Check the internet and press Continue.");
  if (res.status === 308) return { next: rangeNext(res.headers.get("range")) };
  if (res.status === 200 || res.status === 201) {
    const v = (await res.json().catch(() => ({}))) as { id?: string };
    if (!v.id) throw new YtError("YouTube finished but sent no video id. Check YouTube Studio before uploading again.");
    await mutate((d) => {
      const y = ensureIntegrations(d).youtube;
      const it = (y.plan ?? []).find((p) => p.id === up.itemId);
      if (it) { it.pack = { ...it.pack, video: { id: v.id!, at: Date.now(), by: up.by, privacy: up.privacy, publishAt: up.publishAt, playlistId: up.playlistId } }; it.status = "done"; }
      delete y.upload;
      audit(d, { actor: up.by, action: "Video uploaded", platform: "youtube", target: v.id, detail: it?.pack?.final?.title, mode: "live" });
    });
    return { videoId: v.id };
  }
  if (res.status === 404 || res.status === 410) {
    await mutate((d) => { delete ensureIntegrations(d).youtube.upload; });
    throw new YtError("The upload expired on YouTube's side. Start it again.");
  }
  const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
  throw new YtError(j.error?.message || `YouTube returned an error (${res.status}). Press Continue to try again.`, res.status);
}

export async function cancelUpload() {
  await mutate((d) => { delete ensureIntegrations(d).youtube.upload; });
}

export async function myPlaylists() {
  const r = real(await ytCall<{ items?: { id: string; snippet?: { title?: string } }[] }>("playlists.list", "playlists", { query: { part: "snippet", mine: true, maxResults: 50 } }));
  return (r.items ?? []).map((p) => ({ id: p.id, title: p.snippet?.title ?? p.id }));
}

/** The saved thumbnail's bytes, from local uploads or Cloudinary. */
async function thumbBytes(url: string): Promise<Uint8Array> {
  const local = /^\/api\/files\/([\w.-]+)$/.exec(url);
  if (local) return new Uint8Array(await fs.promises.readFile(path.join(UPLOAD_DIR, local[1])));
  if (!/^https:\/\/res\.cloudinary\.com\//.test(url)) throw new YtError("Save the thumbnail again.");
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new YtError("Could not read the saved thumbnail. Save it again.");
  return new Uint8Array(await r.arrayBuffer());
}

/** After upload: thumbnail, playlist and captions. Each step runs once; a step that cannot run yet says why. */
export async function finishUpload(id: string, actor: string) {
  const it = planItem(id), v = it.pack?.video, after = { ...it.pack?.after };
  if (!v) throw new YtError("Upload the video first.");
  const notes: string[] = [];
  const done = async () => savePack(id, { after });
  const info = real(await ytCall<{ items?: { processingDetails?: { processingStatus?: string }; status?: { uploadStatus?: string; rejectionReason?: string } }[] }>("videos.list", "videos", { query: { part: "processingDetails,status", id: v.id } })).items?.[0];
  if (!info) throw new YtError("YouTube cannot find this video. It may have been deleted in YouTube Studio.");
  if (info.status?.uploadStatus === "rejected" || info.status?.uploadStatus === "failed") throw new YtError(`YouTube did not accept the video (${info.status.rejectionReason ?? info.status.uploadStatus}).`);
  const processed = info.processingDetails?.processingStatus === "succeeded";

  if (it.pack?.thumbUrl && !after.thumb) {
    if (it.type === "short" && !processed) notes.push("Thumbnail: YouTube is still processing the Short. Try again in a few minutes.");
    else {
      const r = await ytCall("thumbnails.set", "thumbnails/set", { method: "POST", query: { videoId: v.id }, upload: { body: await thumbBytes(it.pack.thumbUrl), type: "image/jpeg" }, write: { action: "Set thumbnail", target: v.id, actor } });
      if (!("dryRun" in (r as object))) after.thumb = true;
    }
  }
  if (v.playlistId && !after.playlist) {
    const r = await ytCall("playlistItems.insert", "playlistItems", { method: "POST", query: { part: "snippet" }, body: { snippet: { playlistId: v.playlistId, resourceId: { kind: "youtube#video", videoId: v.id } } }, write: { action: "Add to playlist", target: v.id, detail: v.playlistId, actor } });
    if (!("dryRun" in (r as object))) after.playlist = true;
  }
  const cues = it.pack?.transcript && /-->/.test(it.pack.transcript) ? it.pack.transcript : "";
  if (cues && !after.captions) {
    if (!hasScopes(yt().scopes, "manage")) notes.push('Captions: allow "Manage comments & edit videos" in Settings → Permissions.');
    else {
      const lang = it.pack?.final?.language ?? "en";
      const boundary = `yt${Date.now()}`;
      const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ snippet: { videoId: v.id, language: lang, name: YT_LANGS[lang] ?? "Captions", isDraft: false } })}\r\n--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n${cues}\r\n--${boundary}--`;
      const r = await ytCall("captions.insert", "captions", { method: "POST", query: { part: "snippet", uploadType: "multipart" }, upload: { body, type: `multipart/related; boundary=${boundary}` }, write: { action: "Add captions", target: v.id, detail: YT_LANGS[lang], actor } });
      if (!("dryRun" in (r as object))) after.captions = true;
    }
  }
  await done();
  return { notes, processed };
}

/* ---------------- Comments (Phase 6) ---------------- */

const needManage = () => { if (!hasScopes(yt().scopes, "manage")) throw new YtError('Allow "Manage comments & edit videos" in Settings → Permissions first.'); };
type ThreadList = { items?: { id: string; snippet?: { videoId?: string; totalReplyCount?: number; topLevelComment?: { id: string; snippet?: { authorDisplayName?: string; textDisplay?: string; publishedAt?: string; likeCount?: number } } } }[] };

/** Newest comments on our videos plus those held for review (2 units). Our status and drafts are kept. */
export async function syncComments(actor: string, background = false) {
  needManage();
  const channelId = yt().channel?.id;
  if (!channelId) throw new YtError("Press Update on the channel card first.");
  const get = async (held: boolean) => real(await ytCall<ThreadList>("commentThreads.list", "commentThreads", { background, query: { part: "snippet", allThreadsRelatedToChannelId: channelId, maxResults: 100, order: "time", textFormat: "plainText", ...(held ? { moderationStatus: "heldForReview" } : {}) } }));
  const [pub, held] = await Promise.all([get(false), get(true)]);
  const rows = (r: ThreadList, isHeld: boolean) => (r.items ?? []).flatMap((t) => {
    const c = t.snippet?.topLevelComment;
    return c ? [{ id: c.id, videoId: t.snippet?.videoId ?? "", author: (c.snippet?.authorDisplayName ?? "").slice(0, 80), text: (c.snippet?.textDisplay ?? "").slice(0, 1000), at: Date.parse(c.snippet?.publishedAt ?? "") || 0, likes: c.snippet?.likeCount ?? 0, replies: t.snippet?.totalReplyCount ?? 0, held: isHeld }] : [];
  });
  const fresh = [...rows(held, true), ...rows(pub, false).filter((c) => !(held.items ?? []).some((h) => h.snippet?.topLevelComment?.id === c.id))];
  let added = 0;
  await mutate((d) => {
    const y = ensureIntegrations(d).youtube;
    const before = new Set((y.comments?.list ?? []).map((c) => c.id));
    const list = mergeComments(y.comments?.list ?? [], fresh);
    added = list.filter((c) => !before.has(c.id)).length;
    y.comments = { at: Date.now(), list };
    if (!background) audit(d, { actor, action: "Checked YouTube comments", platform: "youtube", detail: `${fresh.length} read, ${added} new`, mode: "live" });
  });
  return { added };
}

const findComment = (id: string): YtComment => {
  const c = yt().comments?.list.find((x) => x.id === id);
  if (!c) throw new YtError("This comment is no longer in the list. Check for new comments.");
  return c;
};
async function setComment(id: string, patch: Partial<YtComment>) {
  await mutate((d) => { const c = ensureIntegrations(d).youtube.comments?.list.find((x) => x.id === id); if (c) Object.assign(c, patch); });
}

/** A short, friendly reply for the owner to check. Never for spam or abuse; numbers must come from the comment or the video. */
export async function aiCommentReply(id: string) {
  const c = findComment(id);
  if (c.kind === "spam" || c.kind === "abusive") throw new YtError("Spam and abusive comments get no reply. Hide them instead.");
  const video = (yt().plan ?? []).find((p) => p.pack?.video?.id === c.videoId);
  const facts = { brand: brandName(), storeUrl: appBaseUrl() || undefined, videoTitle: video?.pack?.final?.title, videoDescription: video?.pack?.final?.description?.slice(0, 1500) };
  const out = await askJson<{ reply?: string }>(
    `You reply to YouTube comments for ${facts.brand}, an online clothing store in India. Return ONLY JSON {"reply": string}.
- 1–3 short sentences, warm and human, in the commenter's language (English, Hindi or Gujarati in Latin script, matching them).
- Answer only from the facts given. If you do not know (price, stock, size, delivery), say we will help and point to the store link or WhatsApp; never guess.
- Complaints: say sorry, ask them to message us with their order number; do not argue or promise refunds.
- No hashtags, no links except storeUrl, no asking for likes or subscribes.`,
    JSON.stringify({ comment: c.text, kind: c.kind, ...facts }),
  );
  const reply = String(out.reply ?? "").replace(/\s+/g, " ").trim().slice(0, 500);
  if (!reply) throw new YtError("The AI returned nothing. Try again.");
  const bad = unverifiedNumbers(reply, JSON.stringify({ comment: c.text, ...facts }));
  if (bad.length) throw new YtError(`The AI used numbers it was not given (${bad.slice(0, 3).join(", ")}). Write the reply yourself or try again.`);
  await setComment(id, { draft: reply });
  return reply;
}

/** Reply as the channel (50 units). Only ever on our own videos' comments, and only when the owner presses Send. */
export async function replyComment(id: string, text: string, actor: string) {
  needManage();
  const c = findComment(id);
  const body = text.replace(/[<>]/g, "").trim().slice(0, 10_000);
  if (!body) throw new YtError("Write a reply first.");
  const r = await ytCall("comments.insert", "comments", { method: "POST", query: { part: "snippet" }, body: { snippet: { parentId: c.id, textOriginal: body } }, write: { action: "Reply to comment", target: c.author, detail: body, actor } });
  const dry = "dryRun" in (r as object);
  await setComment(id, dry ? { draft: body } : { status: "replied", draft: undefined });
  return { dryRun: dry };
}

/** Publish a held comment, or hide one (optionally banning its author) — 50 units. Never deletes. */
export async function moderateComment(id: string, to: "published" | "rejected", ban: boolean, actor: string) {
  needManage();
  const c = findComment(id);
  const r = await ytCall("comments.setModerationStatus", "comments/setModerationStatus", { method: "POST", query: { id: c.id, moderationStatus: to, ...(to === "rejected" && ban ? { banAuthor: true } : {}) }, write: { action: to === "published" ? "Approve comment" : ban ? "Hide comment and ban author" : "Hide comment", target: c.author, detail: c.text, actor } });
  const dry = "dryRun" in (r as object);
  if (!dry) await setComment(id, to === "published" ? { held: false } : { status: "hidden", held: false });
  return { dryRun: dry };
}

export const markComment = (id: string, status: YtComment["status"]) => setComment(id, { status });

/* ---------------- Analytics & weekly report (Phase 6) ---------------- */

/** Last 28 days from YouTube Analytics (its own quota) plus titles for the top videos (1 unit). */
export async function runAnalytics(actor: string, background = false): Promise<YtAnalytics> {
  const DAY = 86_400_000, end = Date.now() - DAY; // the newest day is still being counted
  const range = (from: number, to: number) => ({ startDate: isoDay(from), endDate: isoDay(to) });
  const cur = range(end - 27 * DAY, end), prev = range(end - 55 * DAY, end - 28 * DAY);
  const soft = (p: Promise<(string | number)[][]>) => p.catch(() => [] as (string | number)[][]); // one missing table should not hide the rest
  const [c, p, daily, types, top, sources] = await Promise.all([
    ytReport({ ...cur, metrics: YT_TOTAL_METRICS }),
    soft(ytReport({ ...prev, metrics: YT_TOTAL_METRICS })),
    soft(ytReport({ ...cur, metrics: "views", dimensions: "day", sort: "day" })),
    soft(ytReport({ ...cur, metrics: "views,estimatedMinutesWatched", dimensions: "creatorContentType" })),
    soft(ytReport({ ...cur, metrics: "views,estimatedMinutesWatched,averageViewPercentage", dimensions: "video", sort: "-views", maxResults: 10 })),
    soft(ytReport({ ...cur, metrics: "views", dimensions: "insightTrafficSourceType", sort: "-views" })),
  ]);
  const ids = top.map((r) => String(r[0]));
  const titles = new Map<string, string>();
  if (ids.length) {
    const v = real(await ytCall<{ items?: { id: string; snippet?: { title?: string } }[] }>("videos.list", "videos", { background, query: { part: "snippet", id: ids.join(","), maxResults: 10 } }));
    for (const i of v.items ?? []) titles.set(i.id, i.snippet?.title ?? i.id);
  }
  const a: YtAnalytics = {
    at: Date.now(), from: cur.startDate, to: cur.endDate, cur: totalsFromRow(c[0]), prev: totalsFromRow(p[0]),
    daily: daily.map((r) => ({ day: String(r[0]), views: Number(r[1]) || 0 })),
    types: types.map((r) => ({ type: String(r[0]), views: Number(r[1]) || 0, minutes: Number(r[2]) || 0 })).filter((t) => t.views),
    top: top.map((r) => ({ id: String(r[0]), title: titles.get(String(r[0])) ?? String(r[0]), views: Number(r[1]) || 0, minutes: Number(r[2]) || 0, avgPct: Number(r[3]) || 0 })),
    sources: sources.map((r) => ({ source: String(r[0]), views: Number(r[1]) || 0 })).filter((s) => s.views).slice(0, 8),
  };
  await mutate((d) => {
    ensureIntegrations(d).youtube.analytics = a;
    if (!background) audit(d, { actor, action: "Loaded YouTube analytics", platform: "youtube", detail: `${a.from} to ${a.to}`, mode: "live" });
  });
  return a;
}

export const pendingComments = () => toAnswer(yt().comments?.list ?? []).length;

/** Send the report to Telegram now. */
export async function sendYtReport(actor: string) {
  if (!telegramConfigured()) throw new YtError("Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID on the server to get reports on Telegram.");
  const a = yt().analytics && Date.now() - yt().analytics!.at < 86_400_000 ? yt().analytics! : await runAnalytics(actor);
  if (!(await notifyAdmin(ytReportText(a, yt().channel?.title ?? "YouTube", pendingComments())))) throw new YtError("Telegram did not accept the message. Check the bot token and chat id.");
  await mutate((d) => { const y = ensureIntegrations(d).youtube; y.reportAt = Date.now(); audit(d, { actor, action: "Sent YouTube report to Telegram", platform: "youtube", mode: "live" }); });
}

/** Once a week (from the daily job): fresh comments and analytics, then the Telegram report. */
async function ytWeekly() {
  const y = yt();
  if (!telegramConfigured() || !y.channel || (y.reportAt && Date.now() - y.reportAt < 7 * 86_400_000 - 3_600_000)) return;
  if (hasScopes(y.scopes, "manage")) await syncComments("agent", true).catch(() => null);
  await runAnalytics("agent", true);
  await sendYtReport("agent");
}
