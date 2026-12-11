"use client";
import { Check, ExternalLink, Undo2, X } from "lucide-react";
import { setFollowCheck } from "@/lib/admin-actions";
import type { IgEngagement } from "@/lib/ig-core";
import { useAct } from "../../_ui";

export interface FollowRow { id: string; label: string; url: string; claimed: boolean; check?: { ok: boolean; at: number; by: string } }

const ago = (t: number) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** Does this customer follow us? Instagram/Facebook give no API for it, so: their claim + their username + a check by hand. */
export default function FollowCard({ userId, rows, handle, eng, official }: { userId: string; rows: FollowRow[]; handle?: string; eng: IgEngagement | null; official?: { follows: boolean; at: number } }) {
  // Instagram's own answer (from their DMs) beats anything else.
  const ig = eng?.follows ?? (official ? { ok: official.follows, at: official.at } : null);
  const { pending, act } = useAct();
  const mark = (id: string, ok: boolean | null) => act(() => setFollowCheck(userId, id, ok), ok === null ? "Check cleared" : ok ? "Marked as following" : "Marked as not following");

  return (
    <section className="card mt-6 p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Follows us?</h2>
        {handle ? (
          <a href={`https://www.instagram.com/${handle}/`} target="_blank" rel="noreferrer" className="btn-ghost px-3 py-1.5 text-xs">@{handle}<ExternalLink className="size-3.5" /></a>
        ) : <span className="text-xs text-zinc-500">No Instagram username given</span>}
      </div>
      {eng && (
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {([["Comments", eng.comments], ["DMs", eng.dms], ["Story mentions", eng.mentions], ["Last active", eng.lastAt ? ago(eng.lastAt) : "—"]] as const).map(([l, v]) => (
            <div key={l} className="rounded-xl bg-zinc-50 p-2.5 dark:bg-zinc-800/50"><p className="text-[11px] text-zinc-500">{l}</p><p className="font-semibold tabular-nums">{v}</p></div>
          ))}
        </div>
      )}
      {ig && (
        <p className={`mb-3 rounded-xl px-3 py-2 text-xs ${ig.ok ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-200" : "bg-rose-500/10 text-rose-800 dark:text-rose-200"}`}>
          Instagram says: {ig.ok ? "follows you ✓" : "does not follow you"} (checked {ago(ig.at)} when they sent a DM).
        </p>
      )}
      {rows.length === 0 ? <p className="text-sm text-zinc-500">No social links set up. Add them in Retention → Follow reward.</p> : (
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
              <span className="w-24 font-medium">{r.label}</span>
              <span className="min-w-0 flex-1">
                {r.check ? (
                  <span className={`badge ${r.check.ok ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" : "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300"}`}>
                    {r.check.ok ? "Follows ✓" : "Not following"} · checked {ago(r.check.at)} by {r.check.by}
                  </span>
                ) : r.claimed ? (
                  <span className="badge bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">Says followed · not checked</span>
                ) : <span className="badge bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">Not claimed</span>}
              </span>
              {r.check ? (
                <button disabled={pending} onClick={() => mark(r.id, null)} className="btn-ghost px-2 py-1 text-xs" aria-label={`Clear ${r.label} check`}><Undo2 className="size-3.5" />Undo</button>
              ) : (
                <span className="flex gap-1">
                  <button disabled={pending} onClick={() => mark(r.id, true)} className="btn-ghost px-2 py-1 text-xs"><Check className="size-3.5 text-emerald-600" />Follows</button>
                  <button disabled={pending} onClick={() => mark(r.id, false)} className="btn-ghost px-2 py-1 text-xs"><X className="size-3.5 text-rose-600" />Not following</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[11px] text-zinc-500">Instagram tells us if someone follows you only after they DM you, and never shares who liked or shared a post. For everyone else, open the profile above, check in the app, then mark it here.</p>
    </section>
  );
}
