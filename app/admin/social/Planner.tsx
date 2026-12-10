"use client";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { useApp } from "@/components/Providers";
import { generateIdeas } from "@/lib/crm/agent-actions";
import { parseEvents } from "@/lib/ig-core";
import type { AiIdea } from "@/lib/social-agent";
import type { SocialPost } from "@/lib/types";

const pad = (n: number) => String(n).padStart(2, "0");
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const DOT: Record<SocialPost["status"], string> = { published: "bg-emerald-500", scheduled: "bg-sky-500", publishing: "bg-sky-500", pending: "bg-amber-500", failed: "bg-rose-500", draft: "bg-zinc-400" };

/** Month calendar: your posts, your festival / sale days, and AI ideas you can turn into a post in one click. */
export function Planner({ posts, events, ai, onUse }: { posts: SocialPost[]; events: string; ai: boolean; onUse: (seed: { topic: string; when: string }) => void }) {
  const { toast } = useApp();
  const [first, setFirst] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [ideas, setIdeas] = useState<AiIdea[]>([]);
  const [busy, setBusy] = useState(false);
  const month = `${first.getFullYear()}-${pad(first.getMonth() + 1)}`;
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(first.getDay()).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${pad(i + 1)}`)];
  const eventsOn = parseEvents(events, first.getFullYear());
  const today = dayKey(new Date());
  const move = (by: number) => setFirst(new Date(first.getFullYear(), first.getMonth() + by, 1));

  const suggest = async () => {
    if (!ai) return toast("AI ideas are not set up yet (the server needs ANTHROPIC_API_KEY).", "err");
    setBusy(true);
    const r = await generateIdeas(month).finally(() => setBusy(false));
    if (!r.ok) return toast(r.error, "err");
    setIdeas((prev) => [...prev.filter((i) => !i.date.startsWith(month)), ...r.data]);
    toast(`${r.data.length} ideas added to the calendar`);
  };

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Content calendar</h2>
          <p className="text-xs text-zinc-500">Your posts and special days in one view. Edit the special days in Settings.</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button onClick={() => move(-1)} aria-label="Previous month" className="btn-ghost px-2 py-1.5"><ChevronLeft className="size-4" /></button>
          <span className="min-w-28 text-center text-sm font-semibold">{first.toLocaleString("en-IN", { month: "long", year: "numeric" })}</span>
          <button onClick={() => move(1)} aria-label="Next month" className="btn-ghost px-2 py-1.5"><ChevronRight className="size-4" /></button>
          <button disabled={busy} onClick={suggest} className="btn-primary px-3 py-1.5 text-xs"><Sparkles className="size-3.5" />{busy ? "Thinking…" : "Suggest ideas"}</button>
        </div>
      </div>
      <div className="card overflow-x-auto p-2">
        <div className="grid min-w-[640px] grid-cols-7 gap-1 text-xs">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <p key={d} className="px-1 pb-1 text-center font-semibold text-zinc-400">{d}</p>)}
          {cells.map((date, i) => {
            if (!date) return <div key={`blank-${i}`} />;
            const mine = posts.filter((p) => { const t = p.publishedAt ?? p.scheduledAt; return !!t && dayKey(new Date(t)) === date; });
            return (
              <div key={date} className={`min-h-20 rounded-lg border p-1.5 ${date === today ? "border-brand-400 bg-brand-50/40 dark:bg-brand-950/20" : "border-zinc-100 dark:border-zinc-800"}`}>
                <p className="mb-1 font-semibold text-zinc-500">{Number(date.slice(8))}</p>
                {eventsOn.filter((e) => e.date === date).map((e) => <p key={e.name} className="mb-0.5 truncate rounded bg-amber-100 px-1 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200" title={e.name}>{e.name}</p>)}
                {mine.map((p) => <p key={p.id} className="mb-0.5 flex items-center gap-1 truncate" title={`${p.status}: ${p.caption}`}><span className={`size-1.5 shrink-0 rounded-full ${DOT[p.status]}`} /><span className="truncate">{p.caption || "Story"}</span></p>)}
                {ideas.filter((x) => x.date === date).map((x, j) => (
                  <button key={j} onClick={() => onUse({ topic: `${x.topic} (${x.format})`, when: `${date}T10:00` })} title={`${x.format}: ${x.topic}\n${x.hook}\nClick to create this post`} className="mb-0.5 block w-full truncate rounded bg-violet-100 px-1 text-left text-violet-900 hover:bg-violet-200 dark:bg-violet-900/40 dark:text-violet-200">💡 {x.topic}</button>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
