import "server-only";
import { graph, MetaError } from "./meta";
import { rawIntegrations } from "./integration-settings";
import type { WhatsAppTemplateRef } from "./types";

/*
 * Direct Meta messaging with the store admin's own credentials:
 * WhatsApp Cloud API (phone number id + token) and a Facebook Page token
 * that also covers the Instagram business account linked to that Page.
 */

const wa = () => {
  const w = rawIntegrations().whatsapp;
  if (!w.phoneNumberId || !w.accessToken) throw new MetaError("Connect WhatsApp first (Phone number ID + access token)", 0);
  return w;
};
const page = () => {
  const s = rawIntegrations().social;
  if (!s.pageId || !s.pageToken) throw new MetaError("Connect Instagram / Facebook first (Page ID + Page access token)", 0);
  return s;
};

/** Meta error codes worth retrying: network, throttling and temporary outages. */
export const transientMetaError = (e: unknown) =>
  !(e instanceof MetaError) || [0, 1, 2, 4, 17, 32, 613, 80007, 130429, 131000, 131016].includes(e.code) || (e.code >= 500 && e.code < 600);

/** Plain words for the errors a shop owner actually hits. */
export function metaErrorText(e: unknown): string {
  if (!(e instanceof MetaError)) return e instanceof Error ? e.message : "Meta request failed";
  if (e.code === 131047 || (e.code === 131026 && /window|re-engage/i.test(e.message))) {
    return "Customer has not messaged you in 24 hours. Choose an approved WhatsApp template for this message.";
  }
  if (e.code === 190) return "Access token expired or invalid. Paste a new token and press Save & test.";
  if (e.code === 10 || e.code === 200) return `Permission missing on the token: ${e.message}`;
  return e.message;
}

/* ---------------- WhatsApp Cloud API ---------------- */
/** Checks the given credentials (defaults to the saved ones) and subscribes the app to the account. */
export async function testWhatsApp(w: { phoneNumberId: string; businessAccountId: string; accessToken: string } = wa()) {
  const info = await graph<{ display_phone_number?: string; verified_name?: string; quality_rating?: string }>(w.phoneNumberId, {
    token: w.accessToken,
    query: { fields: "display_phone_number,verified_name,quality_rating" },
  });
  // Subscribing the app to the WABA is what makes Meta deliver incoming messages to our webhook.
  if (w.businessAccountId) await graph(`${w.businessAccountId}/subscribed_apps`, { token: w.accessToken, method: "POST" });
  return { displayPhone: info.display_phone_number ?? "", verifiedName: info.verified_name ?? "", quality: info.quality_rating ?? "" };
}

export async function sendWhatsAppText(to: string, text: string): Promise<{ id?: string }> {
  const w = wa();
  const res = await graph<{ messages?: { id: string }[] }>(`${w.phoneNumberId}/messages`, {
    token: w.accessToken,
    method: "POST",
    body: { messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { body: text, preview_url: true } },
  });
  return { id: res.messages?.[0]?.id };
}

export async function sendWhatsAppTemplate(to: string, t: WhatsAppTemplateRef): Promise<{ id?: string }> {
  const w = wa();
  const components = t.params.length ? [{ type: "body", parameters: t.params.map((text) => ({ type: "text", text })) }] : [];
  const res = await graph<{ messages?: { id: string }[] }>(`${w.phoneNumberId}/messages`, {
    token: w.accessToken,
    method: "POST",
    body: { messaging_product: "whatsapp", to, type: "template", template: { name: t.name, language: { code: t.lang }, components } },
  });
  return { id: res.messages?.[0]?.id };
}

export interface WaTemplate {
  name: string;
  language: string;
  category?: string;
  /** Body text with {{1}}, {{2}}… */
  body: string;
  params: number;
}

let templateCache: { at: number; key: string; list: WaTemplate[] } | null = null;

/** Approved templates of the connected WhatsApp Business Account (cached 5 minutes). */
export async function listTemplates(force = false): Promise<WaTemplate[]> {
  const w = wa();
  if (!w.businessAccountId) return [];
  const key = `${w.businessAccountId}:${w.accessToken.slice(-6)}`;
  if (!force && templateCache && templateCache.key === key && Date.now() - templateCache.at < 300_000) return templateCache.list;
  const res = await graph<{ data?: { name: string; language: string; status: string; category?: string; components?: { type: string; text?: string }[] }[] }>(
    `${w.businessAccountId}/message_templates`,
    { token: w.accessToken, query: { fields: "name,language,status,category,components", limit: "200" } },
  );
  const list = (res.data ?? [])
    .filter((t) => t.status === "APPROVED")
    .map((t) => {
      const body = t.components?.find((c) => c.type === "BODY")?.text ?? "";
      return { name: t.name, language: t.language, category: t.category, body, params: new Set(body.match(/\{\{\d+\}\}/g) ?? []).size };
    });
  templateCache = { at: Date.now(), key, list };
  return list;
}

/* ---------------- Facebook Page + Instagram ---------------- */
export async function testSocial(s: { pageId: string; pageToken: string } = page()) {
  const info = await graph<{ name?: string; instagram_business_account?: { id: string; username?: string } }>(s.pageId, {
    token: s.pageToken,
    query: { fields: "name,instagram_business_account{id,username}" },
  });
  // Without this subscription Meta never sends Page / Instagram messages and comments to the webhook.
  await graph(`${s.pageId}/subscribed_apps`, { token: s.pageToken, method: "POST", query: { subscribed_fields: "messages,feed" } });
  return { pageName: info.name ?? "", igUserId: info.instagram_business_account?.id ?? "", igUsername: info.instagram_business_account?.username ?? "" };
}

/** DM inside Meta's 24-hour window (Messenger or Instagram, both through the Page). */
export async function sendSocialMessage(recipientId: string, text: string): Promise<{ id?: string }> {
  const s = page();
  const res = await graph<{ message_id?: string }>(`${s.pageId}/messages`, {
    token: s.pageToken,
    method: "POST",
    body: { recipient: { id: recipientId }, messaging_type: "RESPONSE", message: { text } },
  });
  return { id: res.message_id };
}

/** Private DM to the person who wrote a comment (allowed once per comment, within 7 days). */
export async function privateReply(commentId: string, text: string) {
  const s = page();
  return graph(`${s.pageId}/messages`, { token: s.pageToken, method: "POST", body: { recipient: { comment_id: commentId }, message: { text } } });
}

export async function replyToComment(platform: "instagram" | "facebook", commentId: string, text: string) {
  const s = page();
  return graph(`${commentId}/${platform === "instagram" ? "replies" : "comments"}`, { token: s.pageToken, method: "POST", body: { message: text } });
}

/**
 * Like a comment. Facebook Page comments support it; the Instagram Graph API has no like endpoint,
 * so for Instagram this throws a clear error instead of pretending.
 */
export async function likeComment(platform: "instagram" | "facebook", commentId: string) {
  if (platform === "instagram") throw new MetaError("Instagram does not allow liking comments through its API", 0);
  const s = page();
  return graph(`${commentId}/likes`, { token: s.pageToken, method: "POST" });
}

export async function publishPost(platform: "instagram" | "facebook", caption: string, mediaUrl?: string): Promise<{ id?: string }> {
  const s = page();
  if (platform === "instagram") {
    if (!s.igUserId) throw new MetaError("No Instagram business account is linked to this Page. Press Save & test after linking it.", 0);
    if (!mediaUrl) throw new MetaError("Instagram posts need an image", 0);
    const media = await graph<{ id: string }>(`${s.igUserId}/media`, { token: s.pageToken, method: "POST", body: { image_url: mediaUrl, caption } });
    const done = await graph<{ id: string }>(`${s.igUserId}/media_publish`, { token: s.pageToken, method: "POST", body: { creation_id: media.id } });
    return { id: done.id };
  }
  const res = mediaUrl
    ? await graph<{ post_id?: string; id?: string }>(`${s.pageId}/photos`, { token: s.pageToken, method: "POST", body: { url: mediaUrl, caption } })
    : await graph<{ post_id?: string; id?: string }>(`${s.pageId}/feed`, { token: s.pageToken, method: "POST", body: { message: caption } });
  return { id: res.post_id || res.id };
}
