"use server";
import { revalidatePath } from "next/cache";
import { broadcastSocial, clearArthaCache, createSocialPost, createSocialRule, deleteSocialRule, replySocial, toggleSocialRule } from "@/lib/artha";
import { requireUser } from "@/lib/auth";
import { ensureIntegrations, queueMessage } from "@/lib/automation-core";
import { mutate } from "@/lib/db";
import { appBaseUrl } from "@/lib/integration-settings";
import { fail, run, saveUpload, str } from "@/lib/server-utils";
import { external, httpUrl, oneOf } from "./shared";

export async function quickConnectSocialAccount(input: { platform: "instagram" | "facebook"; handle: string }) {
  return run(async () => {
    await requireUser("admin");
    const platform = oneOf(input.platform, ["instagram", "facebook"] as const, "platform");
    const handle = str(input.handle, 80).replace(/^@+/, "");
    if (!/^[a-zA-Z0-9._-]{2,80}$/.test(handle)) fail("Enter a valid Instagram or Facebook username");
    const label = `${platform}:${handle}`;
    await mutate((d) => {
      const s = ensureIntegrations(d);
      if (!s.social.accounts.includes(label)) s.social.accounts = [...s.social.accounts, label];
      s.social.enabled = true;
      s.updatedAt = Date.now();
    });
    revalidatePath("/admin/crm");
    return { label };
  });
}

export async function uploadPostMedia(form: FormData) {
  return run(async () => {
    await requireUser("admin");
    const url = await saveUpload(form.get("file"));
    if (!url) fail("Choose an image to upload");
    const base = appBaseUrl();
    if (process.env.NODE_ENV === "production" && !/^https:\/\//i.test(base)) fail("Set APP_URL to a public HTTPS URL before uploading social media");
    const fullUrl = url.startsWith("http") ? url : (base ? `${base}${url}` : url);
    return { url: fullUrl };
  });
}

export async function replySocialMessage(input: { accountId: string; threadId: string; platform: "instagram" | "facebook"; text: string }) {
  return run(async () => {
    await requireUser("admin");
    const platform = oneOf(input.platform, ["instagram", "facebook"] as const, "platform");
    const accountId = str(input.accountId, 120);
    const threadId = str(input.threadId, 200);
    if (!accountId || !threadId) fail("Choose a conversation first");
    const text = str(input.text, 2000);
    if (!text) fail("Write a reply");
    await external(() => replySocial(accountId, threadId, text));
    await mutate((d) => {
      queueMessage(d, { channel: platform, direction: "out", to: threadId, body: text, status: "sent", accountId, threadId });
    });
    revalidatePath("/admin/crm");
    return { sent: true };
  });
}

export async function broadcastSocialMessages(input: { platform: "instagram" | "facebook"; text: string; confirm: boolean }) {
  return run(async () => {
    await requireUser("admin");
    if (!input.confirm) fail("Tick the confirmation box before broadcasting");
    const platform = oneOf(input.platform, ["instagram", "facebook"] as const, "platform");
    const text = str(input.text, 2000);
    if (text.length < 3) fail("Write a message");
    const result = await external(() => broadcastSocial(platform, text));
    await mutate((d) => {
      queueMessage(d, { channel: platform, direction: "out", body: text, status: "sent", accountId: "broadcast" });
    });
    revalidatePath("/admin/crm");
    return result;
  });
}

export async function saveSocialRule(input: {
  name: string; platform?: "all" | "instagram" | "facebook" | "youtube"; appliesTo?: "comments" | "dms" | "both";
  matchType?: "contains" | "exact" | "regex" | "all"; keywords: string[]; replyTemplates: string[];
  autoLike?: boolean; autoDm?: boolean; autoDmTemplate?: string; enabled?: boolean;
}) {
  return run(async () => {
    await requireUser("admin");
    const name = str(input.name, 60);
    const platform = oneOf(input.platform ?? "all", ["all", "instagram", "facebook", "youtube"] as const, "platform");
    const appliesTo = oneOf(input.appliesTo ?? "both", ["comments", "dms", "both"] as const, "applies-to");
    const matchType = oneOf(input.matchType ?? "contains", ["contains", "exact", "regex", "all"] as const, "match type");
    const keywords = (Array.isArray(input.keywords) ? input.keywords : []).map((k) => str(k, 50)).filter(Boolean).slice(0, 25);
    const replies = (Array.isArray(input.replyTemplates) ? input.replyTemplates : []).map((r) => str(r, 800)).filter(Boolean).slice(0, 10);
    const autoDmTemplate = str(input.autoDmTemplate, 800);
    if (!name) fail("Give the rule a name");
    if (!keywords.length) fail("Add at least one keyword");
    if (!replies.length) fail("Add at least one reply");
    const result = await external(() => createSocialRule({ ...input, name, platform, appliesTo, matchType, keywords, replyTemplates: replies, autoDmTemplate: autoDmTemplate || undefined }));
    clearArthaCache();
    revalidatePath("/admin/crm");
    return result;
  });
}

export async function toggleArthaSocialRule(id: string, enabled: boolean) {
  return run(async () => {
    await requireUser("admin");
    const result = await external(() => toggleSocialRule(str(id, 120), !!enabled));
    clearArthaCache();
    revalidatePath("/admin/crm");
    return result;
  });
}

export async function removeArthaSocialRule(id: string) {
  return run(async () => {
    await requireUser("admin");
    const result = await external(() => deleteSocialRule(str(id, 120)));
    clearArthaCache();
    revalidatePath("/admin/crm");
    return result;
  });
}

export async function publishSocialPost(input: {
  platform: "instagram" | "facebook" | "youtube" | "x" | "linkedin";
  caption: string; mediaUrl?: string; mediaType?: "IMAGE" | "VIDEO"; scheduledAt?: string; publishNow?: boolean;
}) {
  return run(async () => {
    await requireUser("admin");
    const platform = oneOf(input.platform, ["instagram", "facebook", "youtube", "x", "linkedin"] as const, "platform");
    const caption = str(input.caption, 2200);
    if (caption.length < 2) fail("Write a caption");
    const mediaUrl = httpUrl(input.mediaUrl);
    const mediaType = input.mediaType ? oneOf(input.mediaType, ["IMAGE", "VIDEO"] as const, "media type") : undefined;
    let scheduledAt: string | undefined;
    if (input.scheduledAt) {
      const at = Date.parse(input.scheduledAt);
      if (!Number.isFinite(at)) fail("Enter a valid schedule time");
      scheduledAt = new Date(at).toISOString();
    }
    const result = await external(() => createSocialPost({ ...input, platform, caption, mediaUrl: mediaUrl || undefined, mediaType, scheduledAt }));
    clearArthaCache();
    revalidatePath("/admin/crm");
    return result;
  });
}
