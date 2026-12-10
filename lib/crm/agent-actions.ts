"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { ensureIntegrations, queueMessage } from "@/lib/automation-core";
import { db, mutate } from "@/lib/db";
import { igBusinessDiscovery } from "@/lib/ig";
import { buildReport } from "@/lib/ig-core";
import { metaErrorText, replyToComment, sendSocialMessage } from "@/lib/meta-messaging";
import { unitPrice } from "@/lib/pricing";
import { fail, run, str } from "@/lib/server-utils";
import { aiCaptions, aiIdeas, audit, notifyAdmin, reportNarrative, syncInstagram, telegramConfigured } from "@/lib/social-agent";
import { bool, external, int, oneOf } from "./shared";

/* Server actions of the Social section: agent safety settings, insights, AI writing, approvals and leads. */

const done = () => revalidatePath("/admin/social");

/** Pause / resume (kill switch) and dry run / live, from the bar at the top of the Social section. */
export async function setAgentMode(input: { paused?: boolean; dryRun?: boolean }) {
  return run(async () => {
    const me = await requireUser("admin");
    await mutate((d) => {
      const a = ensureIntegrations(d).social.agent;
      if (input.paused !== undefined) {
        a.paused = bool(input.paused);
        audit(d, { actor: me.name, action: a.paused ? "Pause agent" : "Resume agent", platform: "all", mode: "live" });
      }
      if (input.dryRun !== undefined) {
        a.dryRun = bool(input.dryRun);
        audit(d, { actor: me.name, action: a.dryRun ? "Switch to dry run" : "Switch to live", platform: "all", mode: "live" });
      }
    });
    done();
    return { ok: true };
  });
}

export async function saveAgentSettings(input: {
  aiReplies: boolean; requireApproval: boolean; commentSafety: boolean; dmCap: number; replyCap: number;
  knowledgeBase: string; brandVoice: string; language: string; events: string;
}) {
  return run(async () => {
    const me = await requireUser("admin");
    const next = {
      aiReplies: bool(input.aiReplies),
      requireApproval: bool(input.requireApproval),
      commentSafety: bool(input.commentSafety),
      dmCap: int(input.dmCap, 1, 2000, "Daily DM limit"),
      replyCap: int(input.replyCap, 1, 2000, "Daily comment-reply limit"),
      knowledgeBase: str(input.knowledgeBase, 20_000),
      brandVoice: str(input.brandVoice, 300),
      language: oneOf(input.language, ["gujlish", "gujarati", "hindi", "english"] as const, "language"),
      events: str(input.events, 4000),
    };
    if (next.aiReplies && next.knowledgeBase.length < 20) fail("Write your prices, policies and FAQs in the knowledge base first. The AI answers only from it.");
    await mutate((d) => {
      Object.assign(ensureIntegrations(d).social.agent, next);
      audit(d, { actor: me.name, action: "Change agent settings", platform: "all", mode: "live" });
    });
    done();
    return { ok: true };
  });
}

export async function syncInstagramNow() {
  return run(async () => {
    await requireUser("admin");
    const r = await external(() => syncInstagram(true));
    if (!r) fail("Connect Instagram first: CRM → Settings → Connect accounts");
    done();
    return r;
  });
}

export async function generateCaptions(input: { topic: string; productId?: string; format: "post" | "reel" | "story" }) {
  return run(async () => {
    await requireUser("admin");
    const p = db().products.find((x) => x.id === str(input.productId, 60));
    const topic = str(input.topic, 300) || p?.name || "";
    if (!topic) fail("Say what the post is about, or pick a product");
    const price = p ? unitPrice(p) : 0;
    const facts = p ? `Product: ${p.name}\nCategory: ${p.category}\nPrice: ₹${price}${p.mrp > price ? ` (MRP ₹${p.mrp})` : ""}` : "";
    return external(() => aiCaptions({ topic, facts, format: oneOf(input.format, ["post", "reel", "story"] as const, "format") }));
  });
}

export async function generateIdeas(month: string) {
  return run(async () => {
    await requireUser("admin");
    const m = str(month, 7);
    if (!/^\d{4}-\d{2}$/.test(m)) fail("Choose a month");
    return external(() => aiIdeas(m));
  });
}

/** Weekly (7) or monthly (30) report from stored insights; ai adds a written summary whose numbers are checked. */
export async function instagramReport(input: { days: number; ai?: boolean }) {
  return run(async () => {
    await requireUser("admin");
    const d = db();
    const report = buildReport(d.igDaily ?? [], d.igMedia ?? [], input.days === 7 ? 7 : 30, Date.now());
    const narrative = input.ai ? await external(() => reportNarrative(report)) : null;
    return { report, text: narrative?.text ?? null, note: narrative?.note };
  });
}

export async function sendReportToTelegram(text: string) {
  return run(async () => {
    await requireUser("admin");
    if (!telegramConfigured()) fail("Telegram is not set up. Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID to the server environment.");
    if (!(await notifyAdmin(str(text, 3500)))) fail("Telegram did not accept the message. Check the bot token and chat id.");
    return { ok: true };
  });
}

/** Approve (optionally edited) or discard an AI draft that was held for a person. */
export async function reviewReply(input: { id: string; approve: boolean; text?: string }) {
  return run(async () => {
    const me = await requireUser("admin");
    const m = (db().integrationMessages ?? []).find((x) => x.id === str(input.id, 60) && x.status === "review");
    if (!m || (m.channel !== "instagram" && m.channel !== "facebook") || !m.threadId) fail("This draft is no longer waiting");
    const platform = m!.channel as "instagram" | "facebook", threadId = m!.threadId!;
    const text = str(input.text, 2000) || m!.body;
    if (input.approve) {
      const last = (db().integrationMessages ?? []).find((x) => x.channel === platform && x.threadId === threadId && x.direction === "in" && x.automation !== "comment");
      if (!last || Date.now() - last.createdAt >= 86_400_000) fail("This customer last wrote more than 24 hours ago. Meta allows a reply only after they message you again.");
    }
    let providerId: string | undefined, error: string | undefined;
    if (input.approve) {
      try {
        providerId = (await sendSocialMessage(threadId, text)).id;
      } catch (e) {
        error = metaErrorText(e).slice(0, 300);
      }
    }
    await mutate((d) => {
      const list = d.integrationMessages ?? [];
      const i = list.findIndex((x) => x.id === m!.id);
      if (i >= 0) list.splice(i, 1);
      if (input.approve) {
        const out = queueMessage(d, { channel: platform, direction: "out", to: threadId, threadId, body: text, status: error ? "failed" : "sent", providerId, automation: "agent_ai_approved" });
        if (error) out.error = error;
        else out.sentAt = Date.now();
      }
      audit(d, { actor: me.name, action: input.approve ? "Approve AI reply" : "Discard AI reply", platform, target: threadId, detail: text, mode: "live", reason: error });
    });
    done();
    if (error) fail(error);
    return { ok: true };
  });
}

/** A person's public reply to a comment (complaints and questions the agent left alone). */
export async function replyComment(input: { platform: "instagram" | "facebook"; commentId: string; text: string }) {
  return run(async () => {
    const me = await requireUser("admin");
    const platform = oneOf(input.platform, ["instagram", "facebook"] as const, "platform");
    const commentId = str(input.commentId, 200), text = str(input.text, 2000);
    if (!commentId || !text) fail("Write a reply");
    await external(() => replyToComment(platform, commentId, text));
    await mutate((d) => {
      // "comment_" keeps it out of the DM inbox, next to the comment it answers.
      queueMessage(d, { channel: platform, direction: "out", body: text, status: "sent", threadId: commentId, automation: "comment_manual" }).sentAt = Date.now();
      audit(d, { actor: me.name, action: "Reply to comment", platform, target: commentId, detail: text, mode: "live" });
    });
    done();
    return { ok: true };
  });
}

export async function saveLead(input: { id: string; status?: string; name?: string; phone?: string; requirement?: string; handoff?: boolean; optedOut?: boolean }) {
  return run(async () => {
    await requireUser("admin");
    await mutate((d) => {
      const lead = (d.socialLeads ?? []).find((l) => l.id === str(input.id, 200));
      if (!lead) fail("Lead not found");
      if (input.status !== undefined) lead!.status = oneOf(input.status, ["new", "contacted", "converted", "lost"] as const, "status");
      if (input.name !== undefined) lead!.name = str(input.name, 80) || undefined;
      if (input.phone !== undefined) lead!.phone = str(input.phone, 20) || undefined;
      if (input.requirement !== undefined) lead!.requirement = str(input.requirement, 300) || undefined;
      if (input.handoff !== undefined) lead!.handoff = bool(input.handoff);
      if (input.optedOut !== undefined) lead!.optedOut = bool(input.optedOut);
      lead!.updatedAt = Date.now();
    });
    done();
    return { ok: true };
  });
}

/** Delete a person's data on request: the lead and every stored message of that chat. */
export async function deleteLead(id: string) {
  return run(async () => {
    const me = await requireUser("admin");
    await mutate((d) => {
      const lead = (d.socialLeads ?? []).find((l) => l.id === str(id, 200));
      if (!lead) fail("Lead not found");
      d.socialLeads = (d.socialLeads ?? []).filter((l) => l.id !== lead!.id);
      d.integrationMessages = (d.integrationMessages ?? []).filter((m) => !(m.channel === lead!.platform && (m.threadId === lead!.threadId || m.from === lead!.threadId || m.to === lead!.threadId)));
      audit(d, { actor: me.name, action: "Delete customer data", platform: lead!.platform, mode: "live" });
    });
    done();
    return { ok: true };
  });
}

/** Public counts of another Business / Creator account (official Business Discovery API, no scraping). */
export async function compareCompetitor(username: string) {
  return run(async () => {
    await requireUser("admin");
    return external(() => igBusinessDiscovery(str(username, 60)));
  });
}
