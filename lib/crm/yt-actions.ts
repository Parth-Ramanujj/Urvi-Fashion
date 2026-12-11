"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { ensureIntegrations } from "@/lib/automation-core";
import { mutate } from "@/lib/db";
import { LlmError, llmConfigured } from "@/lib/llm";
import { fail, run, saveUpload, str } from "@/lib/server-utils";
import { audit } from "@/lib/social-agent";
import { newId } from "@/lib/crypto";
import { aiCommentReply, markComment, moderateComment, replyComment, runAnalytics, sendYtReport, syncComments, cancelUpload, finishUpload, myPlaylists, startUpload, aiChapters, aiScript, aiSeo, planItem, saveFinal, savePack, addRival, aiPlanMonth, auditAdvice, disconnectYouTube, refreshChannel, runChannelAudit, runResearch, topicCheck, updateChannelText, YT_GOALS, YtError } from "@/lib/yt-api";
import { cleanChapters, parseTranscript } from "@/lib/yt-core";
import { bool, int, oneOf } from "./shared";

/* Server actions of the YouTube tab. Every change is written to the audit log. */

const done = () => revalidatePath("/admin/social");
const ytFail = (e: unknown): never => fail(e instanceof YtError ? e.message : "Could not reach YouTube. Try again.");

/** Practice (writes are only noted) / Live / Paused (kill switch: no writes at all). */
export async function setYtMode(mode: string) {
  return run(async () => {
    const me = await requireUser("admin");
    const m = oneOf(mode, ["practice", "live", "paused"] as const, "mode");
    await mutate((d) => {
      const y = ensureIntegrations(d).youtube;
      if (m === "live" && !y.refreshToken) fail("Connect your YouTube channel first");
      y.mode = m;
      audit(d, { actor: me.name, action: `YouTube mode: ${m}`, platform: "youtube", mode: "live" });
    });
    done();
    return { ok: true };
  });
}

/** Upload defaults. Made for Kids is never guessed: "ask" makes every upload choose. */
export async function saveYtDefaults(input: { madeForKids: string; autoPublish: boolean }) {
  return run(async () => {
    const me = await requireUser("admin");
    const kids = oneOf(input.madeForKids, ["ask", "yes", "no"] as const, "Made for Kids setting");
    await mutate((d) => {
      const y = ensureIntegrations(d).youtube;
      if (kids === "ask") delete y.madeForKids;
      else y.madeForKids = kids === "yes";
      y.autoPublish = bool(input.autoPublish);
      audit(d, { actor: me.name, action: "YouTube upload defaults", platform: "youtube", detail: `Made for Kids: ${kids}; auto publish: ${y.autoPublish ? "on" : "off"}`, mode: "live" });
    });
    done();
    return { ok: true };
  });
}

export async function refreshYtChannel() {
  return run(async () => {
    await requireUser("admin");
    await refreshChannel().catch(ytFail);
    done();
    return { ok: true };
  });
}

/** Remove Google access and delete all YouTube data this store keeps. */
export async function disconnectYt() {
  return run(async () => {
    const me = await requireUser("admin");
    await disconnectYouTube(me.name);
    done();
    return { ok: true };
  });
}

/** Read the channel and its last 50 videos and list what to fix (about 4 quota units). */
export async function runYtAudit() {
  return run(async () => {
    const me = await requireUser("admin");
    await runChannelAudit(me.name).catch(ytFail);
    done();
    return { ok: true };
  });
}

export async function ytAuditAdvice() {
  return run(async () => {
    await requireUser("admin");
    if (!llmConfigured()) fail("Add ANTHROPIC_API_KEY on the server to get AI advice");
    await auditAdvice().catch((e) => fail(e instanceof YtError || e instanceof LlmError ? e.message : "The AI could not answer. Try again."));
    done();
    return { ok: true };
  });
}

/** The owner approved this text: send it to YouTube (or only log it in Practice mode). */
export async function saveYtChannelText(input: { description: string; keywords: string }) {
  return run(async () => {
    const me = await requireUser("admin");
    const description = str(input.description, 1000).trim();
    if (description.length < 30) fail("Write at least a sentence or two for the description");
    // The form uses commas, so "kids wear" stays one keyword.
    const keywords = str(input.keywords, 600).split(",").map((k) => k.trim()).filter(Boolean);
    const r = await updateChannelText(description, keywords, me.name).catch(ytFail);
    done();
    return { ok: true, dryRun: r.dryRun };
  });
}

/* ---------------- Research & planner ---------------- */

export async function runYtResearch() {
  return run(async () => {
    const me = await requireUser("admin");
    await runResearch(me.name).catch(ytFail);
    done();
    return { ok: true };
  });
}

export async function addYtRival(handle: string) {
  return run(async () => {
    const me = await requireUser("admin");
    await addRival(str(handle, 120), me.name).catch(ytFail);
    done();
    return { ok: true };
  });
}

export async function removeYtRival(id: string) {
  return run(async () => {
    await requireUser("admin");
    await mutate((d) => { const y = ensureIntegrations(d).youtube; y.rivals = (y.rivals ?? []).filter((r) => r.id !== str(id, 40)); });
    done();
    return { ok: true };
  });
}

/** Not stored: the result is shown once (public search results). */
export async function checkYtTopic(q: string) {
  return run(async () => {
    await requireUser("admin");
    return await topicCheck(str(q, 100)).catch(ytFail);
  });
}

export async function planYtMonth(input: { month: string; long: number; shorts: number; community: number }) {
  return run(async () => {
    const me = await requireUser("admin");
    if (!llmConfigured()) fail("Add ANTHROPIC_API_KEY on the server to plan with AI");
    const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(input.month)) ? String(input.month) : fail("Pick a month");
    const cadence = { long: int(input.long, 0, 3, "Long videos a week"), shorts: int(input.shorts, 0, 7, "Shorts a week"), community: int(input.community, 0, 3, "Community posts a week") };
    const count = await aiPlanMonth(month, cadence, me.name)
      .catch((e) => fail(e instanceof YtError || e instanceof LlmError ? e.message : "The AI could not plan this month. Try again."));
    done();
    return { ok: true, count };
  });
}

/** Add or edit one calendar item (empty id = new). */
export async function saveYtPlanItem(input: { id?: string; date: string; type: string; title: string; idea: string; goal: string; status: string }) {
  return run(async () => {
    await requireUser("admin");
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(input.date)) ? String(input.date) : fail("Pick a date");
    const title = str(input.title, 100).trim() || fail("Give the item a title");
    const item = {
      date, title, idea: str(input.idea, 400), type: oneOf(input.type, ["long", "short", "community"] as const, "type"),
      goal: oneOf(input.goal, YT_GOALS, "goal"), status: oneOf(input.status, ["idea", "planned", "done"] as const, "status"),
    };
    await mutate((d) => {
      const y = ensureIntegrations(d).youtube;
      const list = (y.plan ??= []);
      const found = input.id ? list.find((p) => p.id === str(input.id, 20)) : undefined;
      if (found) Object.assign(found, item);
      else list.push({ id: newId(8), ...item });
      list.sort((a, b) => a.date.localeCompare(b.date));
    });
    done();
    return { ok: true };
  });
}

export async function deleteYtPlanItem(id: string) {
  return run(async () => {
    await requireUser("admin");
    await mutate((d) => { const y = ensureIntegrations(d).youtube; y.plan = (y.plan ?? []).filter((p) => p.id !== str(id, 20)); });
    done();
    return { ok: true };
  });
}

/* ---------------- Create: scripts, chapters, SEO, thumbnail ---------------- */

const aiFail = (e: unknown): never => fail(e instanceof YtError || e instanceof LlmError ? e.message : "The AI could not answer. Try again.");
const needAi = () => { if (!llmConfigured()) fail("Add ANTHROPIC_API_KEY on the server to write with AI"); };

export async function writeYtScript(id: string, minutes: number) {
  return run(async () => {
    await requireUser("admin");
    needAi();
    await aiScript(str(id, 20), int(minutes, 1, 60, "Length")).catch(aiFail);
    done();
    return { ok: true };
  });
}

export async function makeYtChapters(id: string, transcript: string) {
  return run(async () => {
    await requireUser("admin");
    needAi();
    await aiChapters(str(id, 20), str(transcript, 50_000)).catch(aiFail);
    done();
    return { ok: true };
  });
}

export async function writeYtSeo(id: string) {
  return run(async () => {
    await requireUser("admin");
    needAi();
    await aiSeo(str(id, 20)).catch(aiFail);
    done();
    return { ok: true };
  });
}

/** Save the owner's own edits to the script or chapters. Chapters must meet YouTube's rules. */
export async function saveYtDraft(id: string, input: { script?: string; chapters?: string }) {
  return run(async () => {
    await requireUser("admin");
    const iid = str(id, 20);
    const change: { script?: string; chapters?: string[] } = {};
    if (input.script !== undefined) change.script = str(input.script, 8000);
    if (input.chapters !== undefined) {
      const lines = parseTranscript(str(input.chapters, 5000)).map((l) => ({ t: l.t, title: l.text }));
      const clean = cleanChapters(lines);
      if (lines.length && !clean.length) fail("Chapters need at least 3 lines, starting at 0:00, each 10 seconds or more apart");
      change.chapters = clean;
    }
    await (async () => { planItem(iid); await savePack(iid, change); })().catch(ytFail);
    done();
    return { ok: true };
  });
}

export async function saveYtFinal(id: string, input: { title: string; description: string; tags: string; hashtags: string; category: string; language: string }) {
  return run(async () => {
    await requireUser("admin");
    const list = (s: string, n: number) => str(s, n).split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
    await saveFinal(str(id, 20), { title: str(input.title, 120), description: str(input.description, 5000), tags: list(input.tags, 1000), hashtags: list(input.hashtags.replace(/\s+/g, ","), 200), category: str(input.category, 4), language: str(input.language, 4) }).catch(ytFail);
    done();
    return { ok: true };
  });
}

/** Keep the thumbnail made in the browser, so the upload step can send it. */
export async function saveYtThumb(form: FormData) {
  return run(async () => {
    await requireUser("admin");
    const id = str(form.get("id"), 20);
    try { planItem(id); } catch (e) { ytFail(e); }
    const url = await saveUpload(form.get("file"));
    if (!url) fail("Make a thumbnail first");
    await savePack(id, { thumbUrl: url! });
    done();
    return { ok: true };
  });
}

/* ---------------- Upload ---------------- */

const tri = (v: unknown) => (v === "yes" ? true : v === "no" ? false : undefined);

export async function startYtUpload(input: { id: string; size: number; type: string; privacy: string; publishAt?: string; madeForKids: string; synthetic: string; paidPromotion: string; notify: boolean; playlistId?: string }) {
  return run(async () => {
    const me = await requireUser("admin");
    const at = input.publishAt ? Date.parse(str(input.publishAt, 40)) : undefined;
    if (at !== undefined && Number.isNaN(at)) fail("Pick a valid publish time");
    const r = await startUpload({
      id: str(input.id, 20), size: Number(input.size) || 0, type: str(input.type, 100), privacy: str(input.privacy, 10), publishAt: at,
      madeForKids: tri(input.madeForKids), synthetic: tri(input.synthetic), paidPromotion: tri(input.paidPromotion), notify: bool(input.notify),
      playlistId: input.playlistId ? str(input.playlistId, 64) : undefined, actor: me.name,
    }).catch(ytFail);
    done();
    return r;
  });
}

export async function cancelYtUpload() {
  return run(async () => { await requireUser("admin"); await cancelUpload(); done(); return { ok: true }; });
}

export async function finishYtUpload(id: string) {
  return run(async () => {
    const me = await requireUser("admin");
    const r = await finishUpload(str(id, 20), me.name).catch(ytFail);
    done();
    return r;
  });
}

export async function loadYtPlaylists() {
  return run(async () => { await requireUser("admin"); return { playlists: await myPlaylists().catch(ytFail) }; });
}

/* ---------------- Comments & analytics ---------------- */

export async function syncYtComments() {
  return run(async () => { const me = await requireUser("admin"); const r = await syncComments(me.name).catch(ytFail); done(); return r; });
}

export async function draftYtReply(id: string) {
  return run(async () => { await requireUser("admin"); needAi(); const reply = await aiCommentReply(str(id, 100)).catch(aiFail); done(); return { reply }; });
}

export async function sendYtReply(id: string, text: string) {
  return run(async () => { const me = await requireUser("admin"); const r = await replyComment(str(id, 100), str(text, 2000), me.name).catch(ytFail); done(); return r; });
}

export async function moderateYtComment(id: string, to: string, ban: boolean) {
  return run(async () => {
    const me = await requireUser("admin");
    const r = await moderateComment(str(id, 100), oneOf(to, ["published", "rejected"] as const, "Action"), bool(ban), me.name).catch(ytFail);
    done();
    return r;
  });
}

export async function markYtComment(id: string, status: string) {
  return run(async () => { await requireUser("admin"); await markComment(str(id, 100), oneOf(status, ["new", "done"] as const, "Status")); done(); return { ok: true }; });
}

export async function loadYtAnalytics() {
  return run(async () => { const me = await requireUser("admin"); await runAnalytics(me.name).catch(ytFail); done(); return { ok: true }; });
}

export async function sendYtReportNow() {
  return run(async () => { const me = await requireUser("admin"); await sendYtReport(me.name).catch(ytFail); done(); return { ok: true }; });
}
