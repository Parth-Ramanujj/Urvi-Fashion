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
  !(e instanceof MetaError) || [0, 1, 2, 4, 17, 32, 613, 80007, 130429, 131000, 131016, 131056].includes(e.code) || (e.code >= 500 && e.code < 600);

/** Plain words for the errors a shop owner actually hits. */
export function metaErrorText(e: unknown): string {
  if (!(e instanceof MetaError)) return e instanceof Error ? e.message : "Something went wrong with Meta. Please try again.";
  const m = e.message;
  if (e.code === 131047 || (e.code === 131026 && /window|re-engage/i.test(m))) {
    return "This customer hasn't messaged you in 24 hours. Choose an approved WhatsApp template to message them.";
  }
  if (e.code === 0 && /reach/i.test(m)) return "Could not reach Meta. Check the internet connection and try again.";
  if (/appsecret_proof/i.test(m)) return "The App Secret saved in CRM → Settings does not belong to the Meta app that created this token. Paste the App Secret of the same app.";
  if (e.code === 190) return "This access token has expired or is wrong. Create a new token in Meta and press Save & test again.";
  if (e.code === 10 || e.code === 200 || (e.code >= 200 && e.code < 300) || e.code === 3) {
    return "This token is missing a permission or the account isn't assigned to it. Open Setup guide step 5: assign the WhatsApp account, Page and Instagram to the system user, tick every listed permission, then generate a new token.";
  }
  if (e.code === 100 && /does not exist|unsupported get|cannot be loaded|missing permissions/i.test(m)) {
    return "Meta could not find this ID, or the token can't open it. Check the ID and that the token belongs to the same business.";
  }
  if (e.code === 4 || e.code === 17 || e.code === 32 || e.code === 613 || e.code === 80007 || e.code === 130429) {
    return "Meta says too many requests right now. Wait a few minutes and try again.";
  }
  if (e.code === 131030) return "This number is not in your test recipients list. Add it in Meta → WhatsApp → API Setup, or use a live number.";
  if (e.code === 131031 || e.code === 368) return "Meta has restricted this account. Open Meta Business Suite to see why.";
  if (e.code === 133010) return "This WhatsApp number isn't registered on the Cloud API yet. Finish number setup in Meta → WhatsApp Manager.";
  return m;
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

/** Up to 3 quick-reply buttons (Meta limit), titles max 20 characters. Only inside the 24-hour window. */
export async function sendWhatsAppButtons(to: string, text: string, buttons: { id: string; title: string }[]): Promise<{ id?: string }> {
  const w = wa();
  const res = await graph<{ messages?: { id: string }[] }>(`${w.phoneNumberId}/messages`, {
    token: w.accessToken,
    method: "POST",
    body: {
      messaging_product: "whatsapp", recipient_type: "individual", to, type: "interactive",
      interactive: { type: "button", body: { text: text.slice(0, 1024) }, action: { buttons: buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: b.title.slice(0, 20) } })) } },
    },
  });
  return { id: res.messages?.[0]?.id };
}

/** Quality rating (GREEN / YELLOW / RED) and messaging limit of the connected number. */
export async function waPhoneHealth(): Promise<{ quality?: string; limit?: string; nameStatus?: string }> {
  const w = wa();
  const r = await graph<{ quality_rating?: string; whatsapp_business_manager_messaging_limit?: string; name_status?: string }>(w.phoneNumberId, {
    token: w.accessToken, query: { fields: "quality_rating,whatsapp_business_manager_messaging_limit,name_status" },
  });
  return { quality: r.quality_rating, limit: r.whatsapp_business_manager_messaging_limit, nameStatus: r.name_status };
}

export interface WaProfile { about?: string; address?: string; description?: string; email?: string; websites?: string[]; vertical?: string; profile_picture_url?: string }
const PROFILE_FIELDS = "about,address,description,email,websites,vertical,profile_picture_url";

export async function getWaProfile(): Promise<WaProfile> {
  const w = wa();
  const r = await graph<{ data?: WaProfile[] }>(`${w.phoneNumberId}/whatsapp_business_profile`, { token: w.accessToken, query: { fields: PROFILE_FIELDS } });
  return r.data?.[0] ?? {};
}

export async function saveWaProfile(p: Omit<WaProfile, "profile_picture_url">) {
  const w = wa();
  await graph(`${w.phoneNumberId}/whatsapp_business_profile`, { token: w.accessToken, method: "POST", body: { messaging_product: "whatsapp", ...p } });
}

/** Submit a template for Meta's review. Body uses {{1}}, {{2}}… with one example value each. */
export async function createWaTemplate(t: { name: string; category: "MARKETING" | "UTILITY"; language: string; body: string; examples: string[]; footer?: string }) {
  const w = wa();
  if (!w.businessAccountId) throw new MetaError("Add your WhatsApp Business Account ID in CRM settings first", 0);
  const components: Record<string, unknown>[] = [{ type: "BODY", text: t.body, ...(t.examples.length ? { example: { body_text: [t.examples] } } : {}) }];
  if (t.footer) components.push({ type: "FOOTER", text: t.footer.slice(0, 60) });
  const r = await graph<{ id?: string; status?: string; category?: string }>(`${w.businessAccountId}/message_templates`, {
    token: w.accessToken, method: "POST", body: { name: t.name, language: t.language, category: t.category, components },
  });
  templateCache = null;
  return r;
}

/** Every template with its review status (approved, pending, rejected, paused). */
export async function allWaTemplates(): Promise<(WaTemplate & { status: string })[]> {
  const w = wa();
  if (!w.businessAccountId) return [];
  const res = await graph<{ data?: { name: string; language: string; status: string; category?: string; components?: { type: string; text?: string }[] }[] }>(
    `${w.businessAccountId}/message_templates`, { token: w.accessToken, query: { fields: "name,language,status,category,components", limit: "200" } },
  );
  return (res.data ?? []).map((t) => {
    const body = t.components?.find((c) => c.type === "BODY")?.text ?? "";
    return { name: t.name, language: t.language, category: t.category, status: t.status, body, params: new Set(body.match(/\{\{\d+\}\}/g) ?? []).size };
  });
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

/**
 * Facebook Pages (with linked Instagram) that a token can manage, each with its own Page token.
 * A system-user token that has WhatsApp *and* Page assets returns them here, which lets one token connect everything.
 */
export async function pagesForToken(token: string) {
  const res = await graph<{ data?: { id: string; name?: string; access_token?: string; instagram_business_account?: { id: string; username?: string } }[] }>(
    "me/accounts",
    { token, query: { fields: "id,name,access_token,instagram_business_account{id,username}", limit: "50" } },
  );
  return (res.data ?? []).filter((p) => p.access_token);
}

/** Page token for one Page, using a token (e.g. the system-user token) that manages it. More reliable than me/accounts. */
export async function pageTokenFor(token: string, pageId: string) {
  const res = await graph<{ id: string; name?: string; access_token?: string }>(pageId, { token, query: { fields: "id,name,access_token" } });
  return res.access_token ?? "";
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

/** Username and follow status of someone who sent us an Instagram DM (Meta allows it only after they message us). */
export async function igUserProfile(igsid: string) {
  const s = page();
  return graph<{ username?: string; name?: string; is_user_follow_business?: boolean }>(igsid, { token: s.pageToken, query: { fields: "username,name,is_user_follow_business" } });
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
