"use client";
import { AlertTriangle, CheckCircle2, Copy, ExternalLink } from "lucide-react";
import { useApp } from "@/components/Providers";
import type { GuideStep } from "@/lib/meta-setup-guide";

/** Step-by-step Meta setup. Steps the CRM can check get a live tick; the first unfinished one starts open. */
export function SetupGuide({ steps }: { steps: GuideStep[] }) {
  const { toast } = useApp();
  const checkable = steps.filter((s) => s.done !== undefined);
  const doneCount = checkable.filter((s) => s.done).length;
  const firstOpen = steps.findIndex((s) => s.done === false);
  const copy = (label: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    toast(`${label} copied ✓`);
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Setup guide: WhatsApp, Instagram & Facebook</h2>
          <p className="text-xs text-zinc-500">Follow the steps in order. Each step has the Meta links, and the yellow box lists common problems with the fix.</p>
        </div>
        <span className="badge bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">{doneCount} of {checkable.length} checks done</span>
      </div>
      <div className="space-y-2">
        {steps.map((s, i) => (
          <details key={s.id} open={i === firstOpen} className="card group p-0">
            <summary className="flex cursor-pointer list-none items-start gap-3 p-4">
              {s.done
                ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-label="Done" />
                : <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-zinc-200 text-xs font-bold dark:bg-zinc-700">{i + 1}</span>}
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{s.title}</span>
                {s.optional && <span className="ml-2 badge bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300">{s.optional}</span>}
                <span className="block text-xs text-zinc-500">{s.why}</span>
              </span>
            </summary>
            <div className="space-y-3 border-t border-zinc-200 p-4 text-sm dark:border-zinc-800">
              <ol className="list-decimal space-y-1.5 pl-5">
                {s.steps.map((t) => <li key={t}>{t}</li>)}
              </ol>
              {!!s.copy?.length && (
                <div className="space-y-2">
                  {s.copy.map((c) => (
                    <div key={c.label} className="flex items-center gap-2 rounded-lg bg-zinc-100 px-3 py-2 dark:bg-zinc-800">
                      <span className="shrink-0 text-xs font-semibold">{c.label}</span>
                      <code className="min-w-0 flex-1 truncate text-xs">{c.value || "—"}</code>
                      <button type="button" disabled={!c.value} onClick={() => copy(c.label, c.value)} className="btn-ghost px-2 py-1 text-xs"><Copy className="size-3.5" />Copy</button>
                    </div>
                  ))}
                </div>
              )}
              {!!s.links.length && (
                <div className="flex flex-wrap gap-2">
                  {s.links.map((l) => (
                    <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="btn-ghost px-3 py-1.5 text-xs">
                      <ExternalLink className="size-3.5" />{l.label}
                    </a>
                  ))}
                </div>
              )}
              {!!s.problems.length && (
                <div className="space-y-1.5 rounded-lg bg-amber-50 p-3 text-xs dark:bg-amber-950/30">
                  <p className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300"><AlertTriangle className="size-3.5" />If something goes wrong</p>
                  {s.problems.map((p) => (
                    <p key={p.problem}><span className="font-semibold">{p.problem}:</span> {p.fix}</p>
                  ))}
                </div>
              )}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
