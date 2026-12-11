"use client";
import { useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Check, EyeOff, MessageSquare, RefreshCw, Send, Sparkles } from "lucide-react";
import { draftYtReply, loadYtAnalytics, markYtComment, moderateYtComment, sendYtReply, sendYtReportNow, syncYtComments } from "@/lib/crm/yt-actions";
import { pctChange, toAnswer, TRAFFIC_LABELS, type YtComment } from "@/lib/yt-core";
import { useAct } from "../_ui";
import { ago } from "../crm/ui-utils";
import type { HubData } from "./data";
import { Note } from "./WhatsAppPanels";

type Yt = HubData["yt"];
const num = (n: number) => Math.round(n).toLocaleString("en-IN");
const KIND: Record<string, [string, string]> = {
  complaint: ["Complaint", "bg-rose-500/15 text-rose-700 dark:text-rose-300"],
  lead: ["Wants to buy", "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"],
  question: ["Question", "bg-sky-500/15 text-sky-700 dark:text-sky-300"],
  compliment: ["Praise", "bg-zinc-500/15"],
  other: ["Comment", "bg-zinc-500/15"],
  spam: ["Spam", "bg-amber-500/15 text-amber-800 dark:text-amber-300"],
  abusive: ["Abusive", "bg-rose-500/15 text-rose-700 dark:text-rose-300"],
};

/** Comments on our own videos: the agent sorts and drafts, a person sends. Nothing is posted on other channels. */
export function YtComments({ y }: { y: Yt }) {
  const { pending, act } = useAct();
  const list = y.comments?.list ?? [];
  const [view, setView] = useState<"answer" | "held" | "spam" | "all">("answer");
  const groups = {
    answer: toAnswer(list),
    held: list.filter((c) => c.held && c.status !== "hidden"),
    spam: list.filter((c) => (c.kind === "spam" || c.kind === "abusive") && c.status === "new" && !c.held),
    all: list,
  };
  const names = { answer: "To answer", held: "Held for review", spam: "Spam & abuse", all: "All" };
  if (!y.canEdit) return <Note tone="warn" action={<a href="/api/integrations/youtube/connect?add=manage" className="btn-ghost px-3 py-1.5 text-xs">Allow</a>}>Reading and answering comments needs the &quot;Manage comments &amp; edit videos&quot; permission.</Note>;
  return (
    <section className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex flex-1 items-center gap-2 font-semibold"><MessageSquare className="size-4" />Comments on your videos</h3>
        <span className="text-xs text-zinc-500">{y.comments ? `checked ${ago(y.comments.at)}` : "not checked yet"}</span>
        <button type="button" disabled={pending} onClick={() => act(() => syncYtComments(), undefined)} className="btn-ghost px-3 py-1.5 text-xs"><RefreshCw className={`size-3.5 ${pending ? "animate-spin" : ""}`} />Check for new</button>
      </div>
      <div role="tablist" aria-label="Comment lists" className="flex flex-wrap gap-1.5">
        {(Object.keys(names) as (keyof typeof names)[]).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} className={`rounded-full px-3 py-1 text-xs font-medium ${view === k ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "bg-zinc-100 dark:bg-zinc-800"}`}>
            {names[k]} <span className="opacity-70">{groups[k].length}</span>
          </button>
        ))}
      </div>
      {view === "held" && <p className="text-xs text-zinc-500">YouTube held these for you to check. Approve shows them on the video; Hide keeps them hidden.</p>}
      {groups[view].length === 0 ? (
        <p className="py-6 text-center text-sm text-zinc-500">{list.length ? "Nothing here. 🎉" : "Press “Check for new” to read the latest comments (2 of 10,000 daily units)."}</p>
      ) : (
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">{groups[view].slice(0, 60).map((c) => <CommentRow key={c.id} c={c} ai={y.ai} live={y.mode === "live"} />)}</ul>
      )}
      <p className="text-[11px] text-zinc-500">Replies are only sent when you press Send, as your channel, on your own videos. Hide never deletes; YouTube keeps hidden comments in Studio.</p>
    </section>
  );
}

function CommentRow({ c, ai, live }: { c: YtComment; ai: boolean; live: boolean }) {
  const { pending, act } = useAct();
  const [text, setText] = useState(c.draft ?? "");
  const [open, setOpen] = useState(!!c.draft);
  useEffect(() => { if (c.draft) { setText(c.draft); setOpen(true); } }, [c.draft]);
  const [label, tone] = KIND[c.kind] ?? KIND.other;
  const bad = c.kind === "spam" || c.kind === "abusive";
  const hide = () => {
    if (!confirm(`Hide this comment from ${c.author}? It is not deleted.`)) return;
    const ban = bad && confirm(`Also ban ${c.author}? Their future comments will be hidden too.`);
    act(() => moderateYtComment(c.id, "rejected", ban), live ? "Comment hidden" : "Practice: written in the log");
  };
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <b className="text-sm">{c.author}</b>
        <span className={`rounded-full px-2 py-0.5 font-medium ${tone}`}>{label}</span>
        {c.status !== "new" && <span className="badge">{c.status}</span>}
        <span className="text-zinc-500">{ago(c.at)}{c.likes ? ` · ${c.likes} likes` : ""}{c.replies ? ` · ${c.replies} replies` : ""}</span>
        <a href={`https://www.youtube.com/watch?v=${c.videoId}&lc=${c.id}`} target="_blank" rel="noreferrer" className="text-zinc-500 underline">open</a>
      </div>
      <p className="whitespace-pre-line text-sm">{c.text}</p>
      {open && (
        <div className="space-y-2">
          <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 2000))} rows={2} className="input text-sm" placeholder="Write your reply" />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending || !text.trim()} onClick={() => act(() => sendYtReply(c.id, text), live ? "Reply sent" : "Practice: written in the log, not sent")} className="btn-brand px-3 py-1.5 text-xs"><Send className="size-3.5" />Send reply</button>
            {ai && <button type="button" disabled={pending} onClick={() => act(() => draftYtReply(c.id), "Draft ready")} className="btn-ghost px-3 py-1.5 text-xs"><Sparkles className="size-3.5" />Write again</button>}
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        {!open && !bad && <button type="button" onClick={() => setOpen(true)} className="btn-ghost px-2.5 py-1 text-xs">Reply</button>}
        {!open && !bad && ai && <button type="button" disabled={pending} onClick={() => act(() => draftYtReply(c.id), "Draft ready")} className="btn-ghost px-2.5 py-1 text-xs"><Sparkles className="size-3.5" />Draft with AI</button>}
        {c.held && <button type="button" disabled={pending} onClick={() => act(() => moderateYtComment(c.id, "published", false), live ? "Comment approved" : "Practice: written in the log")} className="btn-ghost px-2.5 py-1 text-xs"><Check className="size-3.5" />Approve</button>}
        {c.status !== "hidden" && <button type="button" disabled={pending} onClick={hide} className="btn-ghost px-2.5 py-1 text-xs"><EyeOff className="size-3.5" />Hide</button>}
        {c.status === "new" && <button type="button" disabled={pending} onClick={() => act(() => markYtComment(c.id, "done"))} className="btn-ghost px-2.5 py-1 text-xs">No reply needed</button>}
      </div>
    </li>
  );
}

function Stat({ label, value, cur, prev }: { label: string; value: string; cur: number; prev: number }) {
  const p = pctChange(cur, prev);
  return (
    <div className="rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="text-xl font-bold tabular-nums">{value}</p>
      {p !== null && <p className={`flex items-center gap-0.5 text-xs font-medium ${p >= 0 ? "text-emerald-600" : "text-rose-600"}`}>{p >= 0 ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}{Math.abs(p)}% <span className="font-normal text-zinc-500">vs 28 days before</span></p>}
    </div>
  );
}

/** Last 28 days from the YouTube Analytics API, and the weekly Telegram report. */
export function YtAnalyticsPanel({ y }: { y: Yt }) {
  const { pending, act } = useAct();
  const a = y.analytics;
  const load = <button type="button" disabled={pending} onClick={() => act(() => loadYtAnalytics(), "Analytics updated")} className="btn-ghost px-3 py-1.5 text-xs"><RefreshCw className={`size-3.5 ${pending ? "animate-spin" : ""}`} />{a ? "Update" : "Load analytics"}</button>;
  if (!a) return <section className="card space-y-3 p-6 text-center"><p className="text-sm text-zinc-500">See views, watch time, subscribers, your best videos and where viewers come from. Uses YouTube Analytics, not your daily upload quota.</p><div>{load}</div></section>;
  const c = a.cur, p = a.prev, hi = Math.max(1, ...a.daily.map((d) => d.views));
  const totalType = a.types.reduce((n, t) => n + t.views, 0) || 1;
  const typeName: Record<string, string> = { SHORTS: "Shorts", VIDEO_ON_DEMAND: "Long videos", LIVE_STREAM: "Live", STORY: "Stories" };
  const net = c.subsGained - c.subsLost;
  return (
    <div className="space-y-4">
      <section className="card space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex-1 font-semibold">Last 28 days <span className="text-xs font-normal text-zinc-500">{a.from} to {a.to} · updated {ago(a.at)}</span></h3>
          {load}
        </div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Stat label="Views" value={num(c.views)} cur={c.views} prev={p.views} />
          <Stat label="Watch time (hours)" value={num(c.minutes / 60)} cur={c.minutes} prev={p.minutes} />
          <Stat label="Subscribers" value={`${net >= 0 ? "+" : ""}${num(net)}`} cur={c.subsGained} prev={p.subsGained} />
          <Stat label="Average view" value={`${Math.floor(c.avgViewSeconds / 60)}:${String(Math.round(c.avgViewSeconds % 60)).padStart(2, "0")}`} cur={c.avgViewSeconds} prev={p.avgViewSeconds} />
        </div>
        <p className="text-xs text-zinc-500">{num(c.likes)} likes · {num(c.comments)} comments · {num(c.shares)} shares · {num(c.subsLost)} unsubscribed</p>
        {a.daily.length > 1 && (
          <div>
            <p className="label">Views per day</p>
            <div className="flex h-24 items-end gap-0.5" role="img" aria-label={`Views per day, highest ${num(hi)}`}>
              {a.daily.map((d) => <div key={d.day} title={`${d.day}: ${num(d.views)} views`} style={{ height: `${Math.max(2, (100 * d.views) / hi)}%` }} className="min-w-1 flex-1 rounded-t bg-red-500/80 hover:bg-red-600" />)}
            </div>
          </div>
        )}
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card space-y-2 p-4">
          <h3 className="font-semibold">Best videos</h3>
          {a.top.length ? (
            <ol className="space-y-1.5 text-sm">{a.top.map((v) => (
              <li key={v.id} className="flex items-baseline gap-2"><a href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer" className="flex-1 truncate hover:underline">{v.title}</a><span className="shrink-0 tabular-nums text-xs text-zinc-500">{num(v.views)} views · {Math.round(v.avgPct)}% watched</span></li>
            ))}</ol>
          ) : <p className="text-sm text-zinc-500">No views in this period.</p>}
        </section>
        <section className="card space-y-3 p-4">
          <h3 className="font-semibold">Where viewers come from</h3>
          {a.sources.map((s) => { const share = Math.round((100 * s.views) / (c.views || 1)); return (
            <div key={s.source} className="text-sm"><div className="flex justify-between"><span>{TRAFFIC_LABELS[s.source] ?? s.source}</span><span className="tabular-nums text-xs text-zinc-500">{num(s.views)} · {share}%</span></div><div className="h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800"><div className="h-full rounded-full bg-red-500/80" style={{ width: `${share}%` }} /></div></div>
          ); })}
          {a.types.length > 1 && <p className="text-xs text-zinc-500">{a.types.map((t) => `${typeName[t.type] ?? t.type} ${Math.round((100 * t.views) / totalType)}%`).join(" · ")} of views</p>}
        </section>
      </div>
      <section className="card flex flex-wrap items-center gap-3 p-4">
        <div className="flex-1">
          <h3 className="font-semibold">Weekly report on Telegram</h3>
          <p className="text-xs text-zinc-500">{y.telegram ? `Sent every week with views, watch time, subscribers and comments waiting.${y.reportAt ? ` Last sent ${ago(y.reportAt)}.` : ""}` : "Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID on the server to get it."}</p>
        </div>
        <button type="button" disabled={pending || !y.telegram} onClick={() => act(() => sendYtReportNow(), "Report sent to Telegram")} className="btn-ghost px-3 py-2 text-sm"><Send className="size-4" />Send now</button>
      </section>
      <p className="text-[11px] text-zinc-500">YouTube does not share impressions or click-through rate with apps; see those in YouTube Studio. Analytics are deleted here after 30 days, as YouTube&apos;s rules require.</p>
    </div>
  );
}
