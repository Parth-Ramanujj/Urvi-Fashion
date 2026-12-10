"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { ensureIntegrations, queueMessage } from "@/lib/automation-core";
import { newId } from "@/lib/crypto";
import { db, mutate } from "@/lib/db";
import { appBaseUrl, rawIntegrations, socialConfigured } from "@/lib/integration-settings";
import { metaErrorText, sendSocialMessage } from "@/lib/meta-messaging";
import { agentState, audit, publishSocial, setPost } from "@/lib/social-agent";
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

/** A person's reply. Meta's 24-hour window is checked here first, and every send lands in the audit log. */
async function sendInWindow(platform: "instagram" | "facebook", threadId: string, text: string, actor: string, accountId?: string) {
  const last = (db().integrationMessages ?? []).find((m) => m.channel === platform && m.threadId === threadId && m.direction === "in" && m.automation !== "comment");
  if (!last || Date.now() - last.createdAt >= 86_400_000) {
    await mutate((d) => audit(d, { actor, action: "Send DM", platform, target: threadId, detail: text, mode: "blocked", reason: "24-hour messaging window has closed" }));
    fail("This customer last wrote more than 24 hours ago. Meta allows a reply only after they message you again.");
  }
  const res = await external(() => sendSocialMessage(threadId, text));
  await mutate((d) => {
    const m = queueMessage(d, { channel: platform, direction: "out", to: threadId, body: text, status: "sent", accountId, threadId, providerId: res.id });
    m.sentAt = Date.now();
    audit(d, { actor, action: "Send DM", platform, target: threadId, detail: text, mode: "live" });
  });
}

export async function replySocialMessage(input: { accountId?: string; threadId: string; platform: "instagram" | "facebook"; text: string }) {
  return run(async () => {
    const me = await requireUser("admin");
    requireSocial();
    const platform = oneOf(input.platform, ["instagram", "facebook"] as const, "platform");
    const threadId = str(input.threadId, 200);
    if (!threadId) fail("Choose a conversation first");
    const text = str(input.text, 2000);
    if (!text) fail("Write a reply");
    await sendInWindow(platform, threadId, text, me.name, str(input.accountId, 120) || undefined);
    revalidatePath("/admin/crm");
    return { sent: true };
  });
}

/** DM everyone who messaged the Page / Instagram in the last 24 hours (Meta's messaging window). */
export async function broadcastSocialMessages(input: { platform: "instagram" | "facebook"; text: string; confirm: boolean }) {
  return run(async () => {
    const me = await requireUser("admin");
    if (!input.confirm) fail("Tick the confirmation box before broadcasting");
    requireSocial();
    const agent = agentState();
    if (agent.paused) fail("The agent is paused, so broadcasts are off. Resume it in Social → Agent & safety.");
    if (agent.dryRun) fail("Dry run is on, so nothing is sent. Switch to Live in Social → Agent & safety to broadcast.");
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
      audit(d, { actor: me.name, action: `Broadcast to ${sent} people`, platform, detail: text, mode: "live", reason: failed ? `${failed} failed` : undefined });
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

/** Publish one saved post now. A failure is kept on the post so the owner sees why. */
async function publishById(id: string, actor: string) {
  const post = rawIntegrations().social.posts.find((p) => p.id === id);
  if (!post) fail("Post not found");
  try {
    return await publishSocial(post, actor);
  } catch (e) {
    if (rawIntegrations().social.posts.find((p) => p.id === id)?.status === "publishing") await setPost(id, { status: "failed", error: metaErrorText(e).slice(0, 300) });
    revalidatePath("/admin/crm");
    fail(metaErrorText(e));
  }
}

const POST_TYPES = ["IMAGE", "CAROUSEL", "REELS", "STORIES"] as const;

/**
 * Save a post: publish now, schedule (the cron publishes it when due) or keep as a draft.
 * While "posts need approval" is on, publish / schedule only sends it to the approval queue.
 * Pass id to edit a post that is not published yet.
 */
export async function publishSocialPost(input: {
  id?: string; platform: "instagram" | "facebook"; caption: string; mediaUrl?: string; mediaType?: (typeof POST_TYPES)[number];
  mediaUrls?: string[]; altText?: string; scheduledAt?: string; publishNow?: boolean;
}) {
  return run(async () => {
    const me = await requireUser("admin");
    const platform = oneOf(input.platform, ["instagram", "facebook"] as const, "platform");
    const mediaType = platform === "instagram" ? oneOf(input.mediaType ?? "IMAGE", POST_TYPES, "post type") : undefined;
    const caption = str(input.caption, 2200);
    if (caption.length < 2 && mediaType !== "STORIES") fail("Write a caption");
    const mediaUrl = httpUrl(input.mediaUrl) || undefined;
    const mediaUrls = mediaType === "CAROUSEL" ? (Array.isArray(input.mediaUrls) ? input.mediaUrls : []).map(httpUrl).filter(Boolean).slice(0, 19) : undefined;
    if (platform === "instagram" && !mediaUrl) fail(mediaType === "REELS" ? "Reels need a public video link (MP4)" : "Instagram posts need an image");
    if (mediaType === "CAROUSEL" && !mediaUrls?.length) fail("A carousel needs at least 2 images");
    let scheduledAt: number | undefined;
    if (input.scheduledAt && !input.publishNow) {
      scheduledAt = Date.parse(input.scheduledAt);
      if (!Number.isFinite(scheduledAt)) fail("Enter a valid schedule time");
    }
    const going = !!input.publishNow || !!scheduledAt;
    if (going) requireSocial();
    const status: SocialPost["status"] = !going ? "draft" : rawIntegrations().social.agent.requireApproval ? "pending" : input.publishNow ? "publishing" : "scheduled";
    const id = await mutate((d) => {
      const s = ensureIntegrations(d);
      const prev = s.social.posts.find((p) => p.id === str(input.id, 40) && p.status !== "published" && p.status !== "publishing");
      const post: SocialPost = {
        id: prev?.id ?? newId(8), platform, caption, mediaUrl, mediaType, mediaUrls, altText: str(input.altText, 300) || undefined,
        status, scheduledAt: scheduledAt ?? (input.publishNow ? Date.now() : undefined),
        claimedAt: status === "publishing" ? Date.now() : undefined, createdAt: prev?.createdAt ?? Date.now(),
      };
      s.social.posts = [post, ...s.social.posts.filter((p) => p.id !== post.id)].slice(0, 200);
      return post.id;
    });
    const result = status === "publishing" ? await publishById(id, me.name) : status;
    revalidatePath("/admin/crm");
    return { id, result };
  });
}

/** Approve a waiting post: it is scheduled, or published right away when its time has already passed. */
export async function approveSocialPost(id: string) {
  return run(async () => {
    const me = await requireUser("admin");
    requireSocial();
    const now = Date.now();
    const next = await mutate((d) => {
      const p = ensureIntegrations(d).social.posts.find((x) => x.id === str(id, 40));
      if (!p || p.status !== "pending") fail("This post is not waiting for approval");
      p!.approvedBy = me.name;
      p!.status = (p!.scheduledAt ?? 0) > now ? "scheduled" : "publishing";
      p!.claimedAt = now;
      audit(d, { actor: me.name, action: "Approve post", platform: p!.platform, detail: p!.caption, mode: "live" });
      return p!.status;
    });
    const result = next === "publishing" ? await publishById(str(id, 40), me.name) : next;
    revalidatePath("/admin/crm");
    return { result };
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
