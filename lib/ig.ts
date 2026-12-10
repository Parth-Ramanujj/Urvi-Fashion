import "server-only";
import { metricsFor } from "./ig-core";
import { rawIntegrations } from "./integration-settings";
import { graph, MetaError } from "./meta";
import type { SocialPost } from "./types";

/*
 * Instagram Graph API (official API only, through the Page token of the linked Facebook Page).
 * Every call is signed with appsecret_proof; reads retry with backoff on throttling.
 * Endpoints and metrics follow developers.facebook.com/docs/instagram-platform.
 */

const ig = () => {
  const s = rawIntegrations().social;
  if (!s.pageToken || !s.igUserId) throw new MetaError("Connect Instagram first: CRM → Settings → Connect accounts (the Page needs a linked Instagram business account).", 0);
  return { id: s.igUserId, token: s.pageToken };
};
const read = <T>(path: string, query: Record<string, string>) => graph<T>(path, { token: ig().token, query, proof: true, retry: 2 });
const write = <T>(path: string, body?: Record<string, unknown>, query?: Record<string, string>) => graph<T>(path, { token: ig().token, method: "POST", body, query, proof: true });

export interface IgRawMedia { id: string; caption?: string; media_type?: string; media_product_type?: string; permalink?: string; timestamp: string }
const MEDIA_FIELDS = "id,caption,media_type,media_product_type,permalink,timestamp";

export async function igAccount() {
  const a = await read<{ username?: string; followers_count?: number; media_count?: number }>(ig().id, { fields: "username,followers_count,media_count" });
  return { username: a.username ?? "", followers: a.followers_count ?? 0, mediaCount: a.media_count ?? 0 };
}

export const igMediaList = async () => (await read<{ data?: IgRawMedia[] }>(`${ig().id}/media`, { fields: MEDIA_FIELDS, limit: "30" })).data ?? [];
/** Stories are only listed while they are live (24 hours). */
export const igStories = async () => (await read<{ data?: IgRawMedia[] }>(`${ig().id}/stories`, { fields: MEDIA_FIELDS })).data ?? [];

type Insight = { name: string; values?: { value?: unknown }[]; total_value?: { value?: unknown } };
const toMetrics = (rows: Insight[] | undefined) => {
  const out: Record<string, number> = {};
  for (const r of rows ?? []) {
    const v = r.total_value?.value ?? r.values?.[0]?.value;
    if (typeof v === "number") out[r.name] = v; // anything else is "no data", never zero
  }
  return out;
};

/** Insights of one post, reel or story. Never call this for the children of a carousel: Meta has no data for them. */
export async function igMediaInsights(mediaId: string, product: string): Promise<Record<string, number>> {
  const get = (safe: boolean) => read<{ data?: Insight[] }>(`${mediaId}/insights`, { metric: metricsFor(product, safe).join(",") });
  try {
    return toMetrics((await get(false)).data);
  } catch (e) {
    if (!(e instanceof MetaError)) throw e;
    if (e.code === 10 && product === "STORY") return {}; // "(#10) Not enough viewers": stories under 5 viewers have no insights
    if (e.code !== 100) throw e;
    return toMetrics((await get(true)).data); // one metric isn't available for this media / API version
  }
}

/** Account totals for the last 24 hours. */
export async function igAccountInsights(): Promise<Record<string, number>> {
  const res = await read<{ data?: Insight[] }>(`${ig().id}/insights`, { metric: "reach,views,accounts_engaged,total_interactions,profile_links_taps", period: "day", metric_type: "total_value" });
  return toMetrics(res.data);
}

/** Posts published through the API in the last 24 hours, against Instagram's limit. */
export async function igPublishingLimit(): Promise<{ used: number; total: number }> {
  const res = await read<{ data?: { quota_usage?: number; config?: { quota_total?: number } }[] }>(`${ig().id}/content_publishing_limit`, { fields: "quota_usage,config" });
  return { used: res.data?.[0]?.quota_usage ?? 0, total: res.data?.[0]?.config?.quota_total ?? 0 };
}

const isVideo = (url: string) => /\.(mp4|mov)(\?|$)/i.test(url);

async function createContainer(p: SocialPost): Promise<string> {
  const { id } = ig();
  if (!p.mediaUrl) throw new MetaError("Instagram posts need an image or a video", 0);
  const make = async (body: Record<string, unknown>) => (await write<{ id: string }>(`${id}/media`, body)).id;
  switch (p.mediaType ?? "IMAGE") {
    case "CAROUSEL": {
      const urls = [p.mediaUrl, ...(p.mediaUrls ?? [])];
      if (urls.length < 2 || urls.length > 20) throw new MetaError("A carousel needs 2 to 20 images", 0);
      const children: string[] = [];
      for (const image_url of urls) children.push(await make({ image_url, is_carousel_item: true }));
      return make({ media_type: "CAROUSEL", children: children.join(","), caption: p.caption });
    }
    case "REELS":
      return make({ media_type: "REELS", video_url: p.mediaUrl, caption: p.caption });
    case "STORIES":
      return make({ media_type: "STORIES", ...(isVideo(p.mediaUrl) ? { video_url: p.mediaUrl } : { image_url: p.mediaUrl }) });
    default:
      return make({ image_url: p.mediaUrl, caption: p.caption, ...(p.altText ? { alt_text: p.altText } : {}) });
  }
}

/**
 * Official container flow: create container → wait for FINISHED → media_publish.
 * The container id is saved before publishing, so a retry resumes the same container and can never post twice.
 * Returns pending when Instagram is still processing (videos): the next cron run finishes it.
 */
export async function publishInstagram(post: SocialPost, saveContainer: (containerId: string) => Promise<void>): Promise<{ id?: string; pending?: boolean }> {
  let containerId = post.containerId;
  if (!containerId) {
    const limit = await igPublishingLimit();
    if (limit.total && limit.used >= limit.total) throw new MetaError(`Instagram's publishing limit is reached (${limit.used} of ${limit.total} posts in 24 hours). Try again later.`, 0);
    containerId = await createContainer(post);
    await saveContainer(containerId);
  }
  for (let i = 0; i < 6; i++) {
    const { status_code } = await read<{ status_code?: string }>(containerId, { fields: "status_code" });
    if (status_code === "FINISHED") return { id: (await write<{ id: string }>(`${ig().id}/media_publish`, { creation_id: containerId })).id };
    if (status_code === "PUBLISHED") return { id: containerId }; // an earlier attempt already published it
    if (status_code === "ERROR" || status_code === "EXPIRED") throw new MetaError("Instagram could not process this media. Check that it is a public JPEG image or MP4 video and try again.", 0);
    await new Promise((r) => setTimeout(r, 5000));
  }
  return { pending: true };
}

/** Hide a comment on the account's own post (it is never deleted). */
export const igHideComment = (commentId: string) => write(commentId, undefined, { hide: "true" });

/** Public numbers of another Business / Creator account through the official Business Discovery API. */
export async function igBusinessDiscovery(username: string) {
  const name = username.replace(/^@/, "").toLowerCase().replace(/[^a-z0-9._]/g, "");
  if (!name) throw new MetaError("Enter an Instagram username", 0);
  const res = await read<{ business_discovery?: { username?: string; followers_count?: number; media_count?: number; media?: { data?: { like_count?: number; comments_count?: number }[] } } }>(
    ig().id, { fields: `business_discovery.username(${name}){username,followers_count,media_count,media.limit(12){like_count,comments_count}}` },
  );
  const b = res.business_discovery;
  if (!b) throw new MetaError("That account was not found. Only Business and Creator accounts can be compared.", 0);
  const posts = b.media?.data ?? [];
  const avg = (k: "like_count" | "comments_count") => (posts.length ? Math.round(posts.reduce((n, p) => n + (p[k] ?? 0), 0) / posts.length) : 0);
  return { username: b.username ?? name, followers: b.followers_count ?? 0, mediaCount: b.media_count ?? 0, avgLikes: avg("like_count"), avgComments: avg("comments_count"), sample: posts.length };
}
