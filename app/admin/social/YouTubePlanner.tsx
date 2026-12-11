"use client";
import { useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, MessageCircleQuestion, Pencil, Plus, RefreshCw, Search, Sparkles, Trash2, Users } from "lucide-react";
import { addYtRival, checkYtTopic, deleteYtPlanItem, planYtMonth, removeYtRival, runYtResearch, saveYtPlanItem } from "@/lib/crm/yt-actions";
import { parseEvents } from "@/lib/ig-core";
import type { YtPlanItem } from "@/lib/types";
import { useAct } from "../_ui";
import { ago } from "../crm/ui-utils";
import type { HubData } from "./data";
import { Note } from "./WhatsAppPanels";

type Yt = HubData["yt"];
const num = (v?: number | null) => (v === undefined || v === null ? "—" : v.toLocaleString("en-IN"));
const pad = (n: number) => String(n).padStart(2, "0");
const GOALS = ["Reach new viewers", "Get subscribers", "Sell products", "Answer viewer questions", "Build watch time"];
const TYPE: Record<YtPlanItem["type"], [string, string]> = {
  long: ["Long video", "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300"],
  short: ["Short", "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300"],
  community: ["Community post", "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300"],
};
const STATUS: Record<YtPlanItem["status"], string> = { idea: "Idea", planned: "Planned", done: "Done" };
const dayLabel = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });

/** Phase 3: what to make next. Calendar first, then the research it is built from. */
export function YtPlanner({ y }: { y: Yt }) {
  return (
    <div className="space-y-4">
      <Calendar y={y} />
      <Research y={y} />
      <Rivals y={y} />
    </div>
  );
}

function Calendar({ y }: { y: Yt }) {
  const { pending, act } = useAct();
  const [first, setFirst] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [cad, setCad] = useState({ long: 1, shorts: 3, community: 1 });
  const [adding, setAdding] = useState(false);
  const month = `${first.getFullYear()}-${pad(first.getMonth() + 1)}`;
  const items = y.plan.filter((p) => p.date.startsWith(month));
  const festivals = parseEvents(y.events, first.getFullYear()).filter((e) => e.date.startsWith(month));
  const dates = [...new Set([...items.map((i) => i.date), ...festivals.map((f) => f.date)])].sort();
  const move = (by: number) => setFirst(new Date(first.getFullYear(), first.getMonth() + by, 1));
  const ideas = items.filter((i) => i.status === "idea").length;
  const plan = () => {
    if (ideas && !confirm(`Replace the ${ideas} unplanned ideas of this month? Planned and done items stay.`)) return;
    act(() => planYtMonth({ month, ...cad }), "Month planned");
  };

  return (
    <section className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex flex-1 items-center gap-2 font-semibold"><CalendarDays className="size-4" />Content calendar</h3>
        <button type="button" onClick={() => move(-1)} className="btn-ghost p-1.5" aria-label="Previous month"><ChevronLeft className="size-4" /></button>
        <b className="w-32 text-center text-sm">{first.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</b>
        <button type="button" onClick={() => move(1)} className="btn-ghost p-1.5" aria-label="Next month"><ChevronRight className="size-4" /></button>
      </div>

      <div className="flex flex-wrap items-end gap-2 rounded-2xl bg-zinc-50 p-3 dark:bg-zinc-800/50">
        {([["long", "Long videos / week", 3], ["shorts", "Shorts / week", 7], ["community", "Community / week", 3]] as const).map(([k, label, max]) => (
          <label key={k} className="w-36"><span className="label">{label}</span>
            <input type="number" min={0} max={max} value={cad[k]} onChange={(e) => setCad({ ...cad, [k]: Math.max(0, Math.min(max, Number(e.target.value) || 0)) })} className="input" />
          </label>
        ))}
        <button type="button" disabled={pending || !y.ai} onClick={plan} className="btn-brand px-4 py-2 text-sm">{pending ? <RefreshCw className="size-4 animate-spin" /> : <Sparkles className="size-4" />}Plan this month with AI</button>
        <p className="w-full text-[11px] text-zinc-500">{y.ai ? "Dates come from your weekly numbers; the AI picks topics from your search terms, viewer questions, festivals and best videos." : "AI planning needs ANTHROPIC_API_KEY on the server. You can still add items by hand."}</p>
      </div>

      {dates.length === 0 && !adding ? <p className="py-6 text-center text-sm text-zinc-500">Nothing planned for this month yet.</p> : (
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {dates.map((date) => (
            <li key={date} className="py-2.5">
              <p className="mb-1 flex flex-wrap items-center gap-2 text-xs font-semibold text-zinc-500">{dayLabel(date)}
                {festivals.filter((f) => f.date === date).map((f) => <span key={f.name} className="badge bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">{f.name}</span>)}
              </p>
              <div className="space-y-2">{items.filter((i) => i.date === date).map((i) => <PlanRow key={i.id} item={i} />)}</div>
            </li>
          ))}
        </ul>
      )}
      {adding ? <ItemForm init={{ date: `${month}-${pad(Math.min(28, new Date().getDate()))}`, type: "long", title: "", idea: "", goal: GOALS[0], status: "planned" }} onDone={() => setAdding(false)} />
        : <button type="button" onClick={() => setAdding(true)} className="btn-ghost px-3 py-1.5 text-xs"><Plus className="size-3.5" />Add by hand</button>}
      <p className="text-[11px] text-zinc-500">Community posts cannot be published through YouTube&apos;s API: post them yourself in the YouTube app, then mark them done.</p>
    </section>
  );
}

function PlanRow({ item }: { item: YtPlanItem }) {
  const { pending, act } = useAct();
  const [edit, setEdit] = useState(false);
  if (edit) return <ItemForm init={item} onDone={() => setEdit(false)} />;
  const setStatus = (status: string) => act(() => saveYtPlanItem({ ...item, status }), status === "done" ? "Marked done" : "Updated");
  return (
    <div className={`flex flex-wrap items-start gap-2 rounded-xl border border-zinc-100 p-2.5 dark:border-zinc-800 ${item.status === "done" ? "opacity-60" : ""}`}>
      <span className={`badge shrink-0 ${TYPE[item.type][1]}`}>{TYPE[item.type][0]}</span>
      <div className="min-w-0 flex-1 basis-48">
        <p className={`text-sm font-medium ${item.status === "done" ? "line-through" : ""}`}>{item.title}</p>
        {item.idea && <p className="text-xs text-zinc-600 dark:text-zinc-400">{item.idea}</p>}
        <p className="mt-0.5 text-[11px] text-zinc-500">Goal: {item.goal}{item.source ? ` · ${item.source}` : ""}</p>
      </div>
      <select value={item.status} disabled={pending} onChange={(e) => setStatus(e.target.value)} aria-label="Status" className="input w-auto py-1 text-xs">
        {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <button type="button" onClick={() => setEdit(true)} className="btn-ghost p-1.5" aria-label={`Edit ${item.title}`}><Pencil className="size-3.5" /></button>
      <button type="button" disabled={pending} onClick={() => confirm("Delete this item?") && act(() => deleteYtPlanItem(item.id), "Deleted")} className="btn-ghost p-1.5 text-rose-600" aria-label={`Delete ${item.title}`}><Trash2 className="size-3.5" /></button>
    </div>
  );
}

function ItemForm({ init, onDone }: { init: Omit<YtPlanItem, "id" | "source"> & { id?: string }; onDone: () => void }) {
  const { pending, act } = useAct();
  const [f, setF] = useState(init);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF({ ...f, [k]: v });
  return (
    <div className="space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
      <div className="grid gap-2 sm:grid-cols-4">
        <label><span className="label">Date</span><input type="date" value={f.date} onChange={(e) => set("date", e.target.value)} className="input" /></label>
        <label><span className="label">Type</span><select value={f.type} onChange={(e) => set("type", e.target.value as YtPlanItem["type"])} className="input">{Object.entries(TYPE).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select></label>
        <label className="sm:col-span-2"><span className="label">Goal</span><select value={f.goal} onChange={(e) => set("goal", e.target.value)} className="input">{GOALS.map((g) => <option key={g}>{g}</option>)}</select></label>
      </div>
      <label className="block"><span className="label">Title <span className="font-normal text-zinc-500">({f.title.length}/70 shows fully in search)</span></span><input value={f.title} onChange={(e) => set("title", e.target.value.slice(0, 100))} className="input" /></label>
      <label className="block"><span className="label">What to show</span><textarea value={f.idea} onChange={(e) => set("idea", e.target.value.slice(0, 400))} rows={2} className="input" /></label>
      <div className="flex gap-2">
        <button type="button" disabled={pending || !f.title.trim() || !f.date} onClick={() => act(() => saveYtPlanItem({ ...f, status: f.status === "idea" ? "planned" : f.status }), "Saved", onDone)} className="btn-brand px-4 py-2 text-sm">Save</button>
        <button type="button" onClick={onDone} className="btn-ghost px-3 py-2 text-sm">Cancel</button>
      </div>
    </div>
  );
}

function Research({ y }: { y: Yt }) {
  const { pending, act } = useAct();
  const r = y.research;
  const [q, setQ] = useState("");
  const [topic, setTopic] = useState<{ query: string; videos: { id: string; title: string; channel: string; views: number }[]; medianViews: number | null } | null>(null);
  return (
    <section className="card space-y-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex flex-1 items-center gap-2 font-semibold"><Search className="size-4" />Research</h3>
        {r && <span className="text-xs text-zinc-500">Collected {ago(r.at)}</span>}
        <button type="button" disabled={pending} onClick={() => act(() => runYtResearch(), "Research collected")} className="btn-ghost px-3 py-1.5 text-xs"><RefreshCw className={`size-3.5 ${pending ? "animate-spin" : ""}`} />{r ? "Collect again" : "Collect research"}</button>
      </div>
      {!r ? <p className="text-sm text-zinc-500">Finds the words people searched on YouTube to reach your videos (last 90 days) and the questions viewers ask in your comments. Uses 1–2 quota units.</p> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <p className="mb-1 text-sm font-medium">Search words that brought viewers</p>
            {r.searchTerms.length === 0 ? <p className="text-xs text-zinc-500">No search data yet. It appears once people find your videos through YouTube search.</p> : (
              <ul className="space-y-1 text-sm">{r.searchTerms.slice(0, 15).map((t) => <li key={t.term} className="flex justify-between gap-2"><span className="truncate">{t.term}</span><span className="shrink-0 tabular-nums text-xs text-zinc-500">{num(t.views)} views</span></li>)}</ul>
            )}
          </div>
          <div>
            <p className="mb-1 flex items-center gap-1.5 text-sm font-medium"><MessageCircleQuestion className="size-4" />Viewers are asking</p>
            {!r.commentsAllowed ? <Note tone="warn" action={<a href="/api/integrations/youtube/connect?add=manage" className="btn-ghost px-3 py-1 text-xs">Allow</a>}>Reading comments needs the &quot;Manage comments&quot; permission.</Note>
              : r.questions.length === 0 ? <p className="text-xs text-zinc-500">No questions in your latest 100 comments.</p> : (
                <ul className="space-y-1.5 text-sm">{r.questions.slice(0, 10).map((x, i) => <li key={i}><a href={`https://www.youtube.com/watch?v=${x.videoId}`} target="_blank" rel="noreferrer" className="hover:underline">&ldquo;{x.text}&rdquo;</a></li>)}</ul>
              )}
          </div>
        </div>
      )}
      <div className="border-t border-zinc-100 pt-3 dark:border-zinc-800">
        <p className="mb-1 text-sm font-medium">Is a topic popular?</p>
        <form onSubmit={(e) => { e.preventDefault(); act(() => checkYtTopic(q), undefined, setTopic); }} className="flex gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} className="input" placeholder="e.g. navratri chaniya choli for girls" maxLength={100} />
          <button disabled={pending || q.trim().length < 3} className="btn-ghost shrink-0 px-3 text-sm"><Search className="size-4" />Check</button>
        </form>
        <p className="mt-1 text-[11px] text-zinc-500">Top videos in India from the last year. Uses 1 of your 100 daily searches; results are not saved.</p>
        {topic && (
          <div className="mt-2 text-sm">
            {topic.videos.length === 0 ? <p className="text-zinc-500">No videos found for &ldquo;{topic.query}&rdquo;.</p> : (
              <>
                <p className="mb-1 text-xs text-zinc-500">Typical views of the top {topic.videos.length}: <b>{num(topic.medianViews)}</b></p>
                <ul className="space-y-1">{topic.videos.map((v) => <li key={v.id} className="flex justify-between gap-2"><a href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer" className="truncate hover:underline">{v.title} <span className="text-xs text-zinc-500">· {v.channel}</span></a><span className="shrink-0 tabular-nums text-xs text-zinc-500">{num(v.views)}</span></li>)}</ul>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function Rivals({ y }: { y: Yt }) {
  const { pending, act } = useAct();
  const [handle, setHandle] = useState("");
  return (
    <section className="card space-y-3 p-4">
      <h3 className="flex items-center gap-2 font-semibold"><Users className="size-4" />Compare with other channels</h3>
      <form onSubmit={(e) => { e.preventDefault(); act(() => addYtRival(handle), "Channel added", () => setHandle("")); }} className="flex gap-2">
        <input value={handle} onChange={(e) => setHandle(e.target.value)} className="input" placeholder="@channelhandle" maxLength={120} autoCapitalize="none" />
        <button disabled={pending || handle.trim().length < 3} className="btn-ghost shrink-0 px-3 text-sm"><Plus className="size-4" />Add</button>
      </form>
      <p className="text-[11px] text-zinc-500">Public numbers from YouTube&apos;s official API only (about 3 quota units each). Up to 5 channels; refreshed numbers are deleted after 30 days.</p>
      {y.rivals.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="text-xs text-zinc-500"><tr>{["Channel", "Subscribers", "Videos", "Typical views (last 10)", "Uploads / month", "Last upload", ""].map((h) => <th key={h} className="p-2 font-medium">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {y.channel && <tr className="bg-zinc-50 dark:bg-zinc-800/50"><td className="p-2 font-medium">You</td><td className="p-2 tabular-nums">{y.channel.hiddenSubscribers ? "Hidden" : num(y.channel.subscribers)}</td><td className="p-2 tabular-nums">{num(y.channel.videos)}</td><td className="p-2 tabular-nums">{num(y.lastAudit?.result.stats.medianViews)}</td><td className="p-2 tabular-nums">{num(y.lastAudit?.result.stats.perMonth)}</td><td className="p-2 text-xs">{y.lastAudit?.result.stats.lastUploadDays == null ? "—" : `${y.lastAudit.result.stats.lastUploadDays} days`}</td><td /></tr>}
              {y.rivals.map((r) => (
                <tr key={r.id}>
                  <td className="p-2"><a href={`https://www.youtube.com/channel/${r.id}`} target="_blank" rel="noreferrer" className="font-medium hover:underline">{r.title}</a> <span className="text-xs text-zinc-500">{r.handle}</span></td>
                  <td className="p-2 tabular-nums">{num(r.subscribers)}</td>
                  <td className="p-2 tabular-nums">{num(r.videos)}</td>
                  <td className="p-2 tabular-nums">{num(r.medianViews)}</td>
                  <td className="p-2 tabular-nums">{num(r.perMonth)}</td>
                  <td className="p-2 text-xs">{r.lastUploadDays === null ? "—" : `${r.lastUploadDays} days`}</td>
                  <td className="p-2"><button type="button" disabled={pending} onClick={() => act(() => removeYtRival(r.id), "Removed")} className="btn-ghost p-1.5" aria-label={`Remove ${r.title}`}><Trash2 className="size-3.5" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
