"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Download, Flame, Printer, RefreshCw, Send, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui";
import { useApp } from "@/components/Providers";
import { compareCompetitor, deleteLead, instagramReport, replyComment, reviewReply, saveAgentSettings, saveLead, sendReportToTelegram, setAgentMode, syncInstagramNow } from "@/lib/crm/agent-actions";
import { toCsv } from "@/lib/csv";
import { buildReport, engagementRate, type IgReport, type Kpi } from "@/lib/ig-core";
import type { IntegrationMessage, SocialLead } from "@/lib/types";
import { useAct } from "../_ui";
import { ago } from "../crm/ui-utils";
import type { HubComment, HubData } from "./data";

type Platform = "instagram" | "facebook" | "whatsapp";
const num = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toLocaleString("en-IN"));
const GREEN = "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300";
const AMBER = "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300";
const RED = "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300";
const GREY = "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300";

/* ---------------- Mode switch (practice / live / paused) ---------------- */
const MODES = [
  ["practice", "Practice", AMBER, "The agent only notes what it would send. Nothing reaches customers."],
  ["live", "Live", GREEN, "Auto-replies and approved posts are really sent."],
  ["paused", "Paused", RED, "Nothing is sent or published automatically. Incoming messages are still saved."],
] as const;

/** One control for the whole agent: practice (dry run), live, or the kill switch. */
export function SafetyBar({ hub, whatsapp }: { hub: HubData; whatsapp?: boolean }) {
  const { pending, act } = useAct();
  const a = hub.agent;
  const mode = a.paused || hub.envPaused ? "paused" : a.dryRun ? "practice" : "live";
  const pick = (m: (typeof MODES)[number][0]) => {
    if (m === mode) return;
    if (m === "live" && !confirm("Go live? From now on auto-replies and approved posts are really sent to customers.")) return;
    const pause = m === "paused";
    // Send only what changes, so the activity log gets one honest line.
    act(() => setAgentMode({ ...(a.paused !== pause && { paused: pause }), ...(!pause && a.dryRun !== (m === "practice") && { dryRun: m === "practice" }) }),
      pause ? "Everything is paused" : m === "live" ? "The agent is live" : "Practice mode is on");
  };
  return (
    <div className="no-print card flex flex-wrap items-center gap-x-3 gap-y-2 p-3">
      <div role="group" aria-label="Agent mode" className="inline-flex rounded-xl bg-zinc-100 p-1 dark:bg-zinc-800">
        {MODES.map(([id, label, tone]) => (
          <button key={id} type="button" disabled={pending || hub.envPaused} aria-pressed={mode === id} onClick={() => pick(id)}
            className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${mode === id ? tone : "text-zinc-500 hover:text-zinc-900 dark:hover:text-white"}`}>
            {mode === id && <ShieldCheck className="size-3.5" />}{label}
          </button>
        ))}
      </div>
      <p className="min-w-0 flex-1 basis-56 text-xs text-zinc-600 dark:text-zinc-400">
        {hub.envPaused ? "Paused on the server (AGENT_PAUSED=true). Remove it there to resume." : MODES.find(([id]) => id === mode)![3]}
        <span className="block text-zinc-400 dark:text-zinc-500">{whatsapp
          ? `Today: ${hub.wa.today.sent} sent · ${hub.wa.today.blocked} stopped by safety rules${hub.wa.queued ? ` · ${hub.wa.queued} waiting` : ""}`
          : `Today: ${hub.sentToday.dm}/${a.dmCap} auto DMs · ${hub.sentToday.reply}/${a.replyCap} comment replies`}</span>
      </p>
    </div>
  );
}

/* ---------------- Instagram overview ---------------- */
function Tile({ label, kpi, suffix = "" }: { label: string; kpi: Kpi; suffix?: string }) {
  const up = (kpi.changePct ?? 0) >= 0;
  return (
    <div className="card p-4">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{num(kpi.value)}{kpi.value !== null && suffix}</p>
      <p className={`mt-0.5 text-xs ${kpi.changePct === null ? "text-zinc-400" : up ? "text-emerald-600" : "text-rose-600"}`}>{kpi.changePct === null ? "No earlier data to compare" : `${up ? "▲" : "▼"} ${Math.abs(kpi.changePct)}% vs previous period`}</p>
    </div>
  );
}

const TILES: [keyof IgReport["kpis"], string, string?][] = [["followers", "Followers"], ["reach", "Reach"], ["views", "Views"], ["interactions", "Likes, comments, shares, saves"], ["engagement", "Engagement rate", "%"], ["posts", "Posts"]];
const SORTS = [["timestamp", "Newest"], ["reach", "Reach"], ["likes", "Likes"], ["shares", "Shares"], ["saved", "Saves"], ["follows", "Follows"]] as const;

export function IgOverview({ hub }: { hub: HubData }) {
  const { pending, act } = useAct();
  const { toast } = useApp();
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>("timestamp");
  const [rivals, setRivals] = useState<{ username: string; followers: number; mediaCount: number; avgLikes: number; avgComments: number }[]>([]);
  const [rival, setRival] = useState("");
  const [busy, setBusy] = useState(false);
  const days = [...hub.daily].slice(0, 30).reverse();
  const lo = Math.min(...days.map((d) => d.followers)), hi = Math.max(...days.map((d) => d.followers));
  const media = [...hub.media].sort((a, b) => (sort === "timestamp" ? b.timestamp - a.timestamp : (b.metrics[sort] ?? -1) - (a.metrics[sort] ?? -1))).slice(0, 25);

  const compare = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await compareCompetitor(rival).finally(() => setBusy(false));
    if (!r.ok) return toast(r.error, "err");
    setRivals((prev) => [r.data, ...prev.filter((x) => x.username !== r.data.username)]);
    setRival("");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-zinc-500">{hub.agent.insightsAt ? `Numbers updated ${ago(hub.agent.insightsAt)} · last 30 days.` : "No numbers loaded yet."} Instagram needs up to 48 hours to finish counting a new post.</p>
        <button disabled={pending} onClick={() => act(() => syncInstagramNow(), undefined, (r) => toast(`Updated: ${r.media} posts refreshed`))} className="btn-ghost px-3 py-1.5 text-xs"><RefreshCw className="size-3.5" />{pending ? "Updating…" : "Update now"}</button>
      </div>

      {!hub.daily.length && !hub.media.length ? (
        <p className="card p-8 text-center text-sm text-zinc-500">Press &ldquo;Update now&rdquo; to load your followers and post numbers from Instagram. After that they refresh on their own.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">{TILES.map(([k, label, suffix]) => <Tile key={k} label={label} kpi={hub.report.kpis[k]} suffix={suffix} />)}</div>

          {days.length > 1 && (
            <section className="card p-4">
              <h2 className="text-sm font-semibold">Followers, day by day</h2>
              <div role="img" aria-label={`Followers went from ${num(days[0].followers)} to ${num(days[days.length - 1].followers)} over ${days.length} days`} className="mt-3 flex h-28 items-end gap-1">
                {days.map((d) => <div key={d.date} title={`${d.date}: ${num(d.followers)} followers`} style={{ height: `${20 + (80 * (d.followers - lo)) / (hi - lo || 1)}%` }} className="min-w-1 flex-1 rounded-t bg-brand-500/80 hover:bg-brand-600" />)}
              </div>
              <p className="mt-2 flex justify-between text-xs text-zinc-500"><span>{days[0].date}: {num(days[0].followers)}</span><span>{days[days.length - 1].date}: {num(days[days.length - 1].followers)}</span></p>
            </section>
          )}

          <section>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Your posts</h2>
              <label className="flex items-center gap-2 text-xs text-zinc-500">Sort by<select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="input w-auto py-1 text-xs">{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            </div>
            <div className="card overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="text-xs text-zinc-500"><tr>{["Post", "Date", "Reach", "Views", "Likes", "Shares", "Saves", "Follows", "Engagement"].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {media.map((m) => {
                    const rate = engagementRate(m.metrics);
                    return (
                      <tr key={m.id}>
                        <td className="max-w-64 p-3"><span className={`badge mr-1.5 ${GREY}`}>{m.product === "REELS" ? "Reel" : m.product === "STORY" ? "Story" : "Post"}</span>{m.permalink ? <a href={m.permalink} target="_blank" rel="noreferrer" className="hover:underline">{m.caption?.slice(0, 50) || "Open on Instagram"}</a> : m.caption?.slice(0, 50) || "—"}</td>
                        <td className="whitespace-nowrap p-3 text-xs text-zinc-500">{new Date(m.timestamp).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</td>
                        {(["reach", "views", "likes", "shares", "saved", "follows"] as const).map((k) => <td key={k} className="p-3 tabular-nums">{num(m.metrics[k])}</td>)}
                        <td className="p-3 tabular-nums">{rate === null ? "—" : `${rate}%`}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-1.5 text-xs text-zinc-500">&ldquo;—&rdquo; means Instagram has no number for it (for example, follows are not counted for reels).</p>
          </section>
        </>
      )}

      <section className="card space-y-3 p-4">
        <div><h2 className="text-sm font-semibold">Compare with another shop</h2><p className="text-xs text-zinc-500">Public numbers of any Business or Creator account, through Instagram&apos;s official API.</p></div>
        <form onSubmit={compare} className="flex flex-wrap gap-2">
          <input value={rival} onChange={(e) => setRival(e.target.value)} placeholder="@their_username" aria-label="Instagram username to compare" className="input min-w-40 flex-1 py-1.5 text-sm" required />
          <button disabled={busy} className="btn-primary px-3 py-1.5 text-xs">{busy ? "Checking…" : "Compare"}</button>
        </form>
        {rivals.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead className="text-xs text-zinc-500"><tr>{["Account", "Followers", "Posts", "Likes per post", "Comments per post"].map((h) => <th key={h} className="p-2 font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {rivals.map((r) => <tr key={r.username}><td className="p-2">@{r.username}</td><td className="p-2 tabular-nums">{num(r.followers)}</td><td className="p-2 tabular-nums">{num(r.mediaCount)}</td><td className="p-2 tabular-nums">{num(r.avgLikes)}</td><td className="p-2 tabular-nums">{num(r.avgComments)}</td></tr>)}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <EngagedCustomers rows={hub.engaged} />
    </div>
  );
}

/** Per-customer Instagram activity, matched by the username they gave for the follow reward. */
function EngagedCustomers({ rows }: { rows: HubData["engaged"] }) {
  return (
    <section className="card p-4">
      <h3 className="font-semibold">Your customers on Instagram</h3>
      <p className="mb-3 text-xs text-zinc-500">Customers who gave their username. Comments, DMs and story mentions come from Instagram; &quot;Follows&quot; is known once they DM you (Instagram does not share likes, shares or follower lists).</p>
      {rows.length === 0 ? <p className="py-6 text-center text-sm text-zinc-500">No customer has given an Instagram username yet. They add it when they claim the follow reward in their account.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="text-xs text-zinc-500"><tr>{["Customer", "Follows", "Comments", "DMs", "Story mentions", "Last active"].map((h) => <th key={h} className="p-2 font-medium">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="p-2"><Link href={`/admin/customers/${r.id}`} className="font-medium hover:underline">{r.name}</Link> <a href={`https://www.instagram.com/${r.handle}/`} target="_blank" rel="noreferrer" className="text-xs text-zinc-500 hover:underline">@{r.handle}</a></td>
                  <td className="p-2">{r.follows ? <span className={`badge ${r.follows.ok ? GREEN : RED}`}>{r.follows.ok ? "Yes" : "No"}</span> : <span className={`badge ${GREY}`} title={r.claimed ? "Claimed the reward; not confirmed by Instagram yet" : undefined}>{r.claimed ? "Says yes" : "Unknown"}</span>}</td>
                  <td className="p-2 tabular-nums">{r.comments}</td>
                  <td className="p-2 tabular-nums">{r.dms}</td>
                  <td className="p-2 tabular-nums">{r.mentions}</td>
                  <td className="p-2 text-xs text-zinc-500">{r.lastAt ? ago(r.lastAt) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ---------------- Reports ---------------- */
const TOPS: [keyof IgReport["top"], string][] = [["reach", "Most reach"], ["likes", "Most likes"], ["shares", "Most shares"], ["saved", "Most saves"], ["follows", "Most new follows"]];

export function IgReports({ hub }: { hub: HubData }) {
  const { toast } = useApp();
  const [days, setDays] = useState<7 | 30>(7);
  const [summary, setSummary] = useState<{ days: number; text: string } | null>(null);
  const [busy, setBusy] = useState("");
  const report = useMemo(() => buildReport(hub.daily, hub.media, days, Date.now()), [hub.daily, hub.media, days]);
  const text = summary?.days === days ? summary.text : "";
  const k = report.kpis;

  const write = async () => {
    if (!hub.ai) return toast("AI summaries are not set up yet (the server needs ANTHROPIC_API_KEY).", "err");
    setBusy("ai");
    const r = await instagramReport({ days, ai: true }).finally(() => setBusy(""));
    if (!r.ok) return toast(r.error, "err");
    if (!r.data.text) return toast(r.data.note ?? "No summary was written. Try again.", "err");
    setSummary({ days, text: r.data.text });
  };
  const telegram = async () => {
    const lines = [`Instagram report · last ${days} days (${report.from} to ${report.to})`, ...TILES.map(([key, label, suffix]) => `${label}: ${num(k[key].value)}${k[key].value !== null && suffix ? suffix : ""}${k[key].changePct === null ? "" : ` (${k[key].changePct! >= 0 ? "+" : ""}${k[key].changePct}%)`}`), text];
    setBusy("tg");
    const r = await sendReportToTelegram(lines.filter(Boolean).join("\n")).finally(() => setBusy(""));
    toast(r.ok ? "Report sent to Telegram" : r.error, r.ok ? undefined : "err");
  };

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center gap-2">
        {([7, 30] as const).map((d) => <button key={d} onClick={() => setDays(d)} aria-pressed={days === d} className={`chip ${days === d ? "chip-on" : ""}`}>{d === 7 ? "Weekly" : "Monthly"}</button>)}
        <span className="flex-1" />
        <button disabled={busy !== ""} onClick={write} className="btn-primary px-3 py-1.5 text-xs"><Sparkles className="size-3.5" />{busy === "ai" ? "Writing…" : "Write summary with AI"}</button>
        <button onClick={() => window.print()} className="btn-ghost px-3 py-1.5 text-xs"><Printer className="size-3.5" />Print / save PDF</button>
        <button disabled={busy !== ""} onClick={telegram} className="btn-ghost px-3 py-1.5 text-xs"><Send className="size-3.5" />Send to Telegram</button>
      </div>
      <div>
        <h2 className="text-lg font-semibold">{days === 7 ? "Weekly" : "Monthly"} Instagram report</h2>
        <p className="text-xs text-zinc-500">{report.from} to {report.to}, compared with the {days} days before.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">{TILES.map(([key, label, suffix]) => <Tile key={key} label={label} kpi={k[key]} suffix={suffix} />)}</div>
      {text && <section className="card p-4"><h3 className="mb-1 text-sm font-semibold">Summary</h3><p className="whitespace-pre-line text-sm text-zinc-700 dark:text-zinc-300">{text}</p><p className="mt-2 text-xs text-zinc-400">Written by AI. Every number in it was checked against your data.</p></section>}
      <section className="card grid gap-3 p-4 text-sm sm:grid-cols-3">
        <p><span className="block text-xs text-zinc-500">Best content type</span><b>{report.bestType === "REELS" ? "Reels" : report.bestType === "FEED" ? "Posts" : "Not enough data"}</b></p>
        <p><span className="block text-xs text-zinc-500">Best day to post</span><b>{report.bestDay ?? "Not enough data"}</b></p>
        <p><span className="block text-xs text-zinc-500">Best time to post (India time)</span><b>{report.bestHour === null ? "Not enough data" : `${String(report.bestHour).padStart(2, "0")}:00`}</b></p>
      </section>
      <div className="grid gap-3 lg:grid-cols-2">
        {TOPS.map(([key, title]) => (
          <section key={key} className="card p-4">
            <h3 className="mb-2 text-sm font-semibold">{title}</h3>
            {report.top[key].length === 0 ? <p className="text-xs text-zinc-500">No posts with this number in the period.</p> : (
              <ol className="space-y-1.5 text-sm">
                {report.top[key].map((p, i) => <li key={p.id} className="flex items-baseline gap-2"><span className="w-4 text-xs text-zinc-400">{i + 1}</span><span className="min-w-0 flex-1 truncate">{p.permalink ? <a href={p.permalink} target="_blank" rel="noreferrer" className="hover:underline">{p.caption || "Open on Instagram"}</a> : p.caption || "—"}</span><b className="tabular-nums">{num(p.value)}</b></li>)}
              </ol>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Inbox extras: AI drafts and comments ---------------- */
export function ReviewQueue({ items }: { items: IntegrationMessage[] }) {
  const { pending, act } = useAct();
  const [edits, setEdits] = useState<Record<string, string>>({});
  if (!items.length) return null;
  return (
    <section className="card border-amber-200 p-4 dark:border-amber-900/50">
      <h2 className="font-semibold">Replies waiting for you ({items.length})</h2>
      <p className="mb-3 text-xs text-zinc-500">These customers wrote about something sensitive (a complaint, refund, health or legal topic), so the AI only prepared a draft. Edit it, then send or discard.</p>
      <ul className="space-y-3">
        {items.map((m) => (
          <li key={m.id} className="space-y-2">
            <p className="text-xs text-zinc-500">Chat {m.to} · {ago(m.createdAt)}</p>
            <textarea value={edits[m.id] ?? m.body} onChange={(e) => setEdits({ ...edits, [m.id]: e.target.value })} rows={3} aria-label="Reply draft" className="input text-sm" />
            <div className="flex gap-2">
              <button disabled={pending} onClick={() => act(() => reviewReply({ id: m.id, approve: true, text: edits[m.id] ?? m.body }), "Reply sent")} className="btn-primary px-3 py-1.5 text-xs">Send reply</button>
              <button disabled={pending} onClick={() => act(() => reviewReply({ id: m.id, approve: false }), "Draft discarded")} className="btn-ghost px-3 py-1.5 text-xs">Discard</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

const LABEL: Record<string, { text: string; tone: string }> = {
  complaint: { text: "Complaint", tone: RED }, abusive: { text: "Abusive", tone: RED }, spam: { text: "Spam", tone: AMBER },
  lead: { text: "Wants to buy", tone: GREEN }, question: { text: "Question", tone: GREY }, compliment: { text: "Compliment", tone: GREY },
};

export function CommentsList({ comments, platform }: { comments: HubComment[]; platform: "instagram" | "facebook" }) {
  const { pending, act } = useAct();
  const [open, setOpen] = useState<HubComment | null>(null);
  const [text, setText] = useState("");
  const list = comments.filter((c) => c.channel === platform);
  return (
    <section>
      <h2 className="mb-1 text-lg font-semibold">Comments on your posts</h2>
      <p className="mb-3 text-xs text-zinc-500">Spam and abuse are hidden (never deleted). Complaints are never answered automatically: reply to them yourself.</p>
      {list.length === 0 ? <p className="card p-6 text-center text-sm text-zinc-500">No comments yet. New comments appear here as they arrive.</p> : (
        <ul className="card divide-y divide-zinc-100 dark:divide-zinc-800">
          {list.map((c) => {
            const l = LABEL[c.label ?? ""];
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
                <div className="min-w-0 flex-1 basis-48"><p className="truncate"><b>{c.contactName || c.from}</b> {c.body}</p><p className="text-xs text-zinc-500">{ago(c.createdAt)}</p></div>
                {l && <span className={`badge ${l.tone}`}>{l.text}</span>}
                {c.hidden ? <span className={`badge ${GREY}`}>Hidden</span> : c.replied ? <span className={`badge ${GREEN}`}>Replied</span> : <button onClick={() => { setOpen(c); setText(""); }} className={c.label === "complaint" ? "btn-primary px-3 py-1.5 text-xs" : "btn-ghost px-3 py-1.5 text-xs"}>Reply</button>}
              </li>
            );
          })}
        </ul>
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} title={`Reply to ${open?.contactName || "comment"}`}>
        <form onSubmit={(e) => { e.preventDefault(); if (open) act(() => replyComment({ platform, commentId: open.threadId ?? "", text }), "Reply posted", () => setOpen(null)); }} className="space-y-3">
          <p className="rounded-xl bg-zinc-50 p-3 text-sm dark:bg-zinc-800/60">{open?.body}</p>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} className="input" required placeholder="Write a public reply…" />
          <button disabled={pending || !text.trim()} className="btn-brand w-full">{pending ? "Posting…" : "Post reply"}</button>
        </form>
      </Modal>
    </section>
  );
}

/* ---------------- Leads ---------------- */
export function LeadsPanel({ leads, platform }: { leads: SocialLead[]; platform: Platform }) {
  const { pending, act } = useAct();
  const { toast } = useApp();
  const list = leads.filter((l) => l.platform === platform);
  const exportCsv = () => {
    const csv = toCsv(["Name", "Phone", "Requirement", "Status", "Hot", "Chat id", "Updated"], list.map((l) => [l.name ?? "", l.phone ?? "", l.requirement ?? "", l.status, l.hot ? "Yes" : "No", l.threadId, new Date(l.updatedAt).toISOString().slice(0, 10)]));
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = `${platform}-leads.csv`; a.click();
    URL.revokeObjectURL(url);
    toast(`Exported ${list.length} leads`);
  };
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="text-lg font-semibold">Leads from DMs</h2><p className="text-xs text-zinc-500">People who shared their details or asked for a person in chat. Only what they told you is stored.</p></div>
        <button disabled={!list.length} onClick={exportCsv} className="btn-ghost px-3 py-1.5 text-xs"><Download className="size-3.5" />Export CSV</button>
      </div>
      {list.length === 0 ? <p className="card p-6 text-center text-sm text-zinc-500">No leads yet. When the AI agent is on, it collects name, phone and requirement from interested customers.</p> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-xs text-zinc-500"><tr>{["Customer", "Phone", "Wants", "Status", "Chat", ""].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {list.map((l) => (
                <tr key={l.id}>
                  <td className="p-3"><span className="font-medium">{l.name || `Chat ${l.threadId.slice(-6)}`}</span>{l.hot && <span className={`badge ml-1.5 ${RED}`}><Flame className="size-3" />Hot</span>}<span className="block text-xs text-zinc-500">{ago(l.updatedAt)}</span></td>
                  <td className="whitespace-nowrap p-3">{l.phone ? <a href={`tel:${l.phone}`} className="hover:underline">{l.phone}</a> : "—"}</td>
                  <td className="max-w-56 p-3 text-xs text-zinc-600 dark:text-zinc-400">{l.requirement || "—"}</td>
                  <td className="p-3"><select value={l.status} disabled={pending} aria-label="Lead status" onChange={(e) => act(() => saveLead({ id: l.id, status: e.target.value }), "Lead updated")} className="input w-auto py-1 text-xs"><option value="new">New</option><option value="contacted">Contacted</option><option value="converted">Converted</option><option value="lost">Lost</option></select></td>
                  <td className="p-3 text-xs">
                    {l.optedOut ? <span className={`badge ${GREY}`}>Asked to stop</span> : l.handoff
                      ? <button disabled={pending} onClick={() => act(() => saveLead({ id: l.id, handoff: false }), "The agent answers this chat again")} className="btn-ghost px-2 py-1 text-xs" title="A person is handling this chat. Click to let the agent answer again.">You took over · hand back</button>
                      : <span className={`badge ${GREEN}`}>Agent answering</span>}
                  </td>
                  <td className="p-3 text-right"><button disabled={pending} onClick={() => { if (confirm("Delete this person's details and all stored messages of this chat? This cannot be undone.")) act(() => deleteLead(l.id), "Customer data deleted"); }} className="btn-ghost px-2 py-1 text-xs text-rose-600" aria-label="Delete customer data"><Trash2 className="size-3.5" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ---------------- Agent & safety ---------------- */
const MODE_TONE = { live: GREEN, "dry-run": AMBER, blocked: RED } as const;
const Check = ({ ok, children }: { ok: boolean; children: React.ReactNode }) => <li className="flex items-start gap-2"><span className={`badge ${ok ? GREEN : GREY}`}>{ok ? "Ready" : "Not set"}</span><span>{children}</span></li>;
const Switch = ({ checked, onChange, title, children, disabled }: { checked: boolean; onChange: (v: boolean) => void; title: string; children: React.ReactNode; disabled?: boolean }) => (
  <label className={`flex items-start gap-3 ${disabled ? "opacity-60" : "cursor-pointer"}`}><input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-5 accent-brand-500" /><span className="text-sm"><b className="block font-medium">{title}</b><span className="text-xs text-zinc-500">{children}</span></span></label>
);

export function AgentPanel({ hub }: { hub: HubData }) {
  const { pending, act } = useAct();
  const a = hub.agent;
  const [f, setF] = useState({ aiReplies: a.aiReplies, requireApproval: a.requireApproval, commentSafety: a.commentSafety, dmCap: a.dmCap, replyCap: a.replyCap, knowledgeBase: a.knowledgeBase, brandVoice: a.brandVoice, language: a.language as string, events: a.events });
  const [mode, setMode] = useState<"all" | keyof typeof MODE_TONE>("all");
  const log = hub.auditLog.filter((e) => mode === "all" || e.mode === mode);
  return (
    <div className="space-y-8">
      <form onSubmit={(e) => { e.preventDefault(); act(() => saveAgentSettings(f), "Settings saved"); }} className="card space-y-5 p-5">
        <div><h2 className="text-lg font-semibold">How the agent behaves</h2><p className="text-xs text-zinc-500">It only answers people who wrote or commented first, never invents prices or promises, and always hands over when someone asks for a person.</p></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Switch checked={f.aiReplies} onChange={(v) => setF({ ...f, aiReplies: v })} title="AI answers DMs" disabled={!hub.ai}>{hub.ai ? "Answers questions from your knowledge base and collects name, phone and requirement. Sensitive messages wait for you." : "Needs ANTHROPIC_API_KEY on the server."}</Switch>
          <Switch checked={f.requireApproval} onChange={(v) => setF({ ...f, requireApproval: v })} title="Posts need approval">Nothing is scheduled or published until you press Approve.</Switch>
          <Switch checked={f.commentSafety} onChange={(v) => setF({ ...f, commentSafety: v })} title="Protect my comments">Hide spam and abuse, and never auto-answer a complaint.</Switch>
          <label><span className="label">Reply language</span><select value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })} className="input"><option value="gujlish">Gujarati in English letters</option><option value="gujarati">ગુજરાતી</option><option value="hindi">हिन्दी</option><option value="english">English</option></select></label>
          <label><span className="label">Auto DMs allowed per day</span><input type="number" min={1} max={2000} value={f.dmCap} onChange={(e) => setF({ ...f, dmCap: Number(e.target.value) })} className="input" /></label>
          <label><span className="label">Auto comment replies allowed per day</span><input type="number" min={1} max={2000} value={f.replyCap} onChange={(e) => setF({ ...f, replyCap: Number(e.target.value) })} className="input" /></label>
        </div>
        <label className="block"><span className="label">Brand voice</span><input value={f.brandVoice} onChange={(e) => setF({ ...f, brandVoice: e.target.value })} maxLength={300} className="input" /></label>
        <label className="block"><span className="label">Knowledge base: the only facts the AI may use</span><textarea value={f.knowledgeBase} onChange={(e) => setF({ ...f, knowledgeBase: e.target.value })} rows={8} maxLength={20000} className="input text-sm" placeholder={"Delivery: 4-6 days across India, free above ₹999.\nReturns: 7 days, unused with tags.\nCOD: available.\nSizes: S to XXL, size chart on every product page.\nShop link: …"} /><span className="mt-1 block text-xs text-zinc-500">Write prices, delivery, return policy, sizes and common questions. Anything not written here is handed to you.</span></label>
        <label className="block"><span className="label">Special days for the calendar (one per line)</span><textarea value={f.events} onChange={(e) => setF({ ...f, events: e.target.value })} rows={5} maxLength={4000} className="input font-mono text-xs" /><span className="mt-1 block text-xs text-zinc-500">Format: <code>MM-DD Name</code> for every year, or <code>YYYY-MM-DD Name</code> for one year. Add festivals whose date changes (Diwali, Navratri, Holi, Raksha Bandhan) with this year&apos;s date.</span></label>
        <button disabled={pending} className="btn-brand">{pending ? "Saving…" : "Save settings"}</button>
      </form>

      <section className="card space-y-2 p-5 text-sm">
        <h2 className="text-lg font-semibold">Setup checklist</h2>
        <ul className="space-y-2">
          <Check ok={hub.appSecret}>App Secret saved (CRM → Settings): signs every Instagram call and verifies incoming webhooks.</Check>
          <Check ok={hub.ai}>AI key (<code>ANTHROPIC_API_KEY</code> on the server): captions, content ideas, report summaries and AI replies.</Check>
          <Check ok={hub.telegram}>Telegram alerts (<code>TELEGRAM_BOT_TOKEN</code> + <code>TELEGRAM_CHAT_ID</code>): instant alert for complaints, hot leads and &ldquo;talk to a person&rdquo;.</Check>
        </ul>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div><h2 className="text-lg font-semibold">Activity log</h2><p className="text-xs text-zinc-500">Every reply, DM, hidden comment and post: who did it, when, and whether it was really sent.</p></div>
          <div className="flex flex-wrap gap-1.5">{(["all", "live", "dry-run", "blocked"] as const).map((m) => <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m} className={`chip capitalize ${mode === m ? "chip-on" : ""}`}>{m === "all" ? "All" : m === "live" ? "Sent" : m === "dry-run" ? "Practice" : "Blocked"}</button>)}</div>
        </div>
        {log.length === 0 ? <p className="card p-6 text-center text-sm text-zinc-500">Nothing here yet.</p> : (
          <ul className="card divide-y divide-zinc-100 dark:divide-zinc-800">
            {log.slice(0, 60).map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
                <span className={`badge ${MODE_TONE[e.mode]}`}>{e.mode === "live" ? "Sent" : e.mode === "dry-run" ? "Practice" : "Blocked"}</span>
                <div className="min-w-0 flex-1 basis-56"><p className="truncate"><b>{e.action}</b>{e.detail ? ` · ${e.detail}` : ""}</p>{e.reason && <p className="text-xs text-zinc-500">{e.reason}</p>}</div>
                <span className="text-xs text-zinc-500"><span className="capitalize">{e.actor} · {e.platform === "all" ? "" : `${e.platform} · `}</span>{ago(e.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
