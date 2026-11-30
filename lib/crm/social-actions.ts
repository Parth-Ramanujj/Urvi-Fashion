"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { ensureIntegrations, queueMessage } from "@/lib/automation-core";
import { newId } from "@/lib/crypto";
import { db, mutate } from "@/lib/db";
import { appBaseUrl, rawIntegrations, socialConfigured } from "@/lib/integration-settings";
import { setPost } from "@/lib/integrations";
import { metaErrorText, publishPost, sendSocialMessage } from "@/lib/meta-messaging";
import { fail, run, saveUpload, str } from "@/lib/server-utils";
import type { SocialPost, SocialRule } from "@/lib/types";
import { bool, external, httpUrl, oneOf } from "./shared";

const requireSocial = () => {
  if (!socialConfigured(rawIntegrations())) fail("Connect Instagram / Facebook first: CRM → Settings → Connect accounts");
};

export async function uploadPostMedia(form: FormData) {
  return run(async () => {
    await requireUser("admin");
    const url = await saveUpload(form.get("file"));
    if (!url) fail("Choose an image to upload");
    const base = appBaseUrl();
    // Meta downloads the image itself, so it must be reachable on the public internet.
    if (process.env.NODE_ENV === "production" && !/^https:\/\//i.test(base)) fail("Set APP_URL to a public HTTPS URL before uploading social media");
    const fullUrl = url.startsWith("http") ? url : (base ? `${base}${url}` : url);
    return { url: fullUrl };
  });
}

export async function replySocialMessage(input: { accountId?: string; threadId: string; platform: "instagram" | "facebook"; text: string }) {
  return run(async () => {
    await requireUser("admin");
    requireSocial();
    const platform = oneOf(input.platform, ["instagram", "facebook"] as const, "platform");
    const threadId = str(input.threadId, 200);
    if (!threadId) fail("Choose a conversation first");
    const text = str(input.text, 2000);
    if (!text) fail("Write a reply");
    const res = await external(() => sendSocialMessage(threadId, text));
    await mutate((d) => {
      const m = queueMessage(d, { channel: platform, direction: "out", to: threadId, body: text, status: "sent", accountId: str(input.accountId, 120) || undefined, threadId, providerId: res.id });
      m.sentAt = Date.now();
    });
    revalidatePath("/admin/crm");
    return { sent: true };
  });
}

/** DM everyone who messaged the Page / Instagram in the last 24 hours (Meta's messaging window). */
export async function broadcastSocialMessages(input: { platform: "instagram" | "facebook"; text: string; confirm: boolean }) {
  return run(async () => {
    await requireUser("admin");
    if (!input.confirm) fail("Tick the confirmation box before broadcasting");
    requireSocial();
    const platform = oneOf(input.platform, ["instagram", "facebook"] as const, "platform");
    const text = str(input.text, 2000);
    if (text.length < 3) fail("Write a message");
    const since = Date.now() - 23 * 3_600_000; // an hour of margin before the window closes
    const people = [...new Set((db().integrationMessages ?? [])
      .filter((m) => m.channel === platform && m.direction === "in" && m.automation !== "comment" && m.createdAt >= since && m.threadId)
      .map((m) => m.threadId!))].slice(0, 200);
    if (!people.length) fail(`Nobody messaged you on ${platform === "instagram" ? "Instagram" : "Facebook"} in the last 24 hours`);
    let sent = 0, failed = 0;
    const log: { to: string; id?: string; error?: string }[] = [];
    for (const to of people) {
      try {
        const res = await sendSocialMessage(to, text);
        log.push({ to, id: res.id });
        sent++;
      } catch (e) {
        log.push({ to, error: metaErrorText(e) });
        failed++;
      }
    }
    await mutate((d) => {
      for (const l of log) {
        const m = queueMessage(d, { channel: platform, direction: "out", to: l.to, threadId: l.to, body: text, status: l.error ? "failed" : "sent", providerId: l.id, automation: "social_broadcast" });
        if (l.error) m.error = l.error;
        else m.sentAt = Date.now();
      }
    });
    revalidatePath("/admin/crm");
    return { sent, failed };
  });
}

export async function saveSocialRule(input: {
  id?: string; name: string; platform?: "all" | "instagram" | "facebook"; appliesTo?: "comments" | "dms" | "both";
  matchType?: "contains" | "exact" | "all"; keywords: string[]; replyTemplates: string[];
  autoLike?: boolean; autoDm?: boolean; autoDmTemplate?: string; enabled?: boolean;
}) {
  return run(async () => {
    await requireUser("admin");
    const name = str(input.name, 60);
    const platform = oneOf(input.platform ?? "all", ["all", "instagram", "facebook"] as const, "platform");
    const appliesTo = oneOf(input.appliesTo ?? "both", ["comments", "dms", "both"] as const, "applies-to");
    const matchType = oneOf(input.matchType ?? "contains", ["contains", "exact", "all"] as const, "match type");
    const keywords = (Array.isArray(input.keywords) ? input.keywords : []).map((k) => str(k, 50)).filter(Boolean).slice(0, 25);
    const replyTemplates = (Array.isArray(input.replyTemplates) ? input.replyTemplates : []).map((r) => str(r, 800)).filter(Boolean).slice(0, 10);
    const autoDmTemplate = str(input.autoDmTemplate, 800);
    if (!name) fail("Give the rule a name");
    if (matchType !== "all" && !keywords.length) fail("Add at least one keyword");
    if (!replyTemplates.length && !(input.autoDm && autoDmTemplate)) fail("Add a reply or a DM message");
    const rule = await mutate((d) => {
      const s = ensureIntegrations(d);
      const prev = s.social.rules.find((r) => r.id === input.id);
      const next: SocialRule = {
        id: prev?.id ?? newId(8),
        name, platform, appliesTo, matchType, keywords, replyTemplates,
        autoLike: bool(input.autoLike),
        autoDm: bool(input.autoDm),
        autoDmTemplate: autoDmTemplate || undefined,
        enabled: input.enabled === undefined ? prev?.enabled ?? true : bool(input.enabled),
        triggerCount: prev?.triggerCount,
        createdAt: prev?.createdAt ?? Date.now(),
      };
      if (!prev && s.social.rules.length >= 50) fail("You can keep up to 50 rules");
      s.social.rules = [...s.social.rules.filter((r) => r.id !== next.id), next];
      s.updatedAt = Date.now();
      return next;
    });
    revalidatePath("/admin/crm");
    return rule;
  });
}

export async function toggleSocialRule(id: string, enabled: boolean) {
  return run(async () => {
    await requireUser("admin");
    await mutate((d) => {
      const r = ensureIntegrations(d).social.rules.find((x) => x.id === str(id, 40));
      if (!r) fail("Rule not found");
      r!.enabled = !!enabled;
    });
    revalidatePath("/admin/crm");
    return { ok: true };
  });
}

export async function removeSocialRule(id: string) {
  return run(async () => {
    await requireUser("admin");
    await mutate((d) => {
      const s = ensureIntegrations(d);
      s.social.rules = s.social.rules.filter((r) => r.id !== str(id, 40));
    });
    revalidatePath("/admin/crm");
    return { ok: true };
  });
}

/** Publish now, schedule (the cron publishes it when due) or save as a draft. */
export async function publishSocialPost(input: {
  platform: "instagram" | "facebook"; caption: string; mediaUrl?: string; scheduledAt?: string; publishNow?: boolean;
}) {
  return run(async () => {
    await requireUser("admin");
    const platform = oneOf(input.platform, ["instagram", "facebook"] as const, "platform");
    const caption = str(input.caption, 2200);
    if (caption.length < 2) fail("Write a caption");
    const mediaUrl = httpUrl(input.mediaUrl) || undefined;
    if (platform === "instagram" && !mediaUrl) fail("Instagram posts need an image");
    let scheduledAt: number | undefined;
    if (input.scheduledAt && !input.publishNow) {
      scheduledAt = Date.parse(input.scheduledAt);
      if (!Number.isFinite(scheduledAt)) fail("Enter a valid schedule time");
    }
    if (input.publishNow || scheduledAt) requireSocial();
    const id = newId(8);
    await mutate((d) => {
      const s = ensureIntegrations(d);
      const post: SocialPost = {
        id, platform, caption, mediaUrl,
        status: input.publishNow ? "publishing" : scheduledAt ? "scheduled" : "draft",
        scheduledAt: scheduledAt ?? (input.publishNow ? Date.now() : undefined),
        createdAt: Date.now(),
      };
      s.social.posts = [post, ...s.social.posts].slice(0, 200);
    });
    if (input.publishNow) {
      try {
        const res = await publishPost(platform, caption, mediaUrl);
        await setPost(id, { status: "published", publishedAt: Date.now(), providerId: res.id });
      } catch (e) {
        await setPost(id, { status: "failed", error: metaErrorText(e).slice(0, 300) });
        revalidatePath("/admin/crm");
        fail(metaErrorText(e));
      }
    }
    revalidatePath("/admin/crm");
    return { id };
  });
}

export async function removeSocialPost(id: string) {
  return run(async () => {
    await requireUser("admin");
    await mutate((d) => {
      const s = ensureIntegrations(d);
      s.social.posts = s.social.posts.filter((p) => p.id !== str(id, 40));
    });
    revalidatePath("/admin/crm");
    return { ok: true };
  });
}
