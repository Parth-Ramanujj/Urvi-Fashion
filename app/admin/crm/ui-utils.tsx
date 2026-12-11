// Small display helpers shared by the CRM tab panels.
import type { IntegrationMessage } from "@/lib/types";
import type { CrmTemplate, LeadTemp } from "./types";

/** Badge tones shared by the Social panels. */
export const GREEN = "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300";
export const AMBER = "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300";
export const RED = "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300";
export const GREY = "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300";

export const ago = (t?: number) => {
  if (!t) return "—";
  const m = Math.floor((Date.now() - t) / 60_000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
};
export const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
export const display = (v: unknown) => (typeof v === "number" ? v.toLocaleString("en-IN") : typeof v === "string" && v ? v : "—");

export const LEAD_BADGE: Record<LeadTemp, { label: string; tone: string }> = {
  hot: { label: "Hot", tone: "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300" },
  warm: { label: "Warm", tone: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300" },
  cold: { label: "Cold", tone: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300" },
};

export function StatusBadge({ status }: { status: IntegrationMessage["status"] }) {
  const tone =
    status === "sent" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
    : status === "failed" ? "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300"
    : status === "queued" || status === "sending" ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
    : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300";
  return <span className={`badge ${tone}`}>{status}</span>;
}

export type TemplatePick = { templateName?: string; templateLang?: string; templateParams?: string };

/** Optional approved WhatsApp template for messages sent outside Meta's 24-hour window. */
export function TemplatePicker({ templates, value, onChange }: { templates: CrmTemplate[]; value: TemplatePick; onChange: (v: TemplatePick) => void }) {
  const key = value.templateName ? `${value.templateName}|${value.templateLang ?? ""}` : "";
  const picked = templates.find((t) => `${t.name}|${t.language}` === key);
  return (
    <div className="space-y-2 rounded-2xl bg-zinc-50 p-3 dark:bg-zinc-800/50">
      <p className="text-[11px] text-zinc-500">Needed when the customer hasn&apos;t messaged you in 24 hours (Meta rule). Without a template only the text above is sent.</p>
      {templates.length === 0 ? <p className="text-xs text-amber-700 dark:text-amber-300">No approved templates found — create one in WhatsApp Manager.</p> : (
        <>
          <label className="block"><span className="label">Approved template (optional)</span>
            <select value={key} onChange={(e) => { const t = templates.find((x) => `${x.name}|${x.language}` === e.target.value); onChange({ ...value, templateName: t?.name ?? "", templateLang: t?.language ?? "" }); }} className="input py-1.5 text-sm">
              <option value="">None</option>
              {value.templateName && !picked && <option value={key}>{value.templateName} ({value.templateLang}) — not found</option>}
              {templates.map((t) => <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{t.name} ({t.language})</option>)}
            </select>
          </label>
          {picked && <p className="whitespace-pre-wrap rounded-xl bg-white p-2 text-xs text-zinc-600 dark:bg-zinc-900 dark:text-zinc-300">{picked.body}</p>}
          {value.templateName && (
            <label className="block"><span className="label">Template values{picked ? ` (${picked.params} needed)` : ""}</span>
              <input value={value.templateParams ?? ""} onChange={(e) => onChange({ ...value, templateParams: e.target.value })} className="input py-1.5 text-sm" placeholder="{{first}}, {{orderRef}}" />
              <span className="mt-1 block text-[11px] text-zinc-500">Comma-separated, in order of {"{{1}}"}, {"{{2}}"}… e.g. {"{{first}}"}, {"{{orderRef}}"}</span>
            </label>
          )}
        </>
      )}
    </div>
  );
}
