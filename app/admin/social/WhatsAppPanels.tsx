"use client";
import { useEffect, useState, type ReactNode } from "react";
import { CircleAlert, ChevronRight, CircleCheck, CircleDashed, Copy, Info, Loader2, Download, RefreshCw, Send, ShieldCheck, Sparkles, Trash2, UserPlus } from "lucide-react";
import { Modal } from "@/components/ui";
import { useApp } from "@/components/Providers";
import { sendReportToTelegram } from "@/lib/crm/agent-actions";
import { checkWaCampaign, sendWaCampaign, sendWaCampaignTest } from "@/lib/crm/campaign-actions";
import { addWaConsent, aiStatusIdeas, checkWaHealth, draftWaTemplate, eraseWaContact, loadWaProfile, loadWaTemplates, saveStatusPlan, saveWaSettings, submitWaTemplate, updateWaProfile } from "@/lib/crm/wa-actions";
import { toCsv } from "@/lib/csv";
import type { WaProfile } from "@/lib/meta-messaging";

import { useAct } from "../_ui";
import { AutomationPanel } from "../crm/AutomationPanel";
import type { CrmData } from "../crm/types";
import { ago, type TemplatePick } from "../crm/ui-utils";
import type { HubData } from "./data";

const GREEN = "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300";
const AMBER = "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300";
const RED = "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300";
const GREY = "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300";
const QUALITY: Record<string, [string, string]> = {
  GREEN: [GREEN, "Good: offers can go out"],
  YELLOW: [AMBER, "Warning: offers paused to protect the number"],
  RED: [RED, "Low: offers paused. Check WhatsApp Manager"],
};
type ActResult<T> = { ok: true; data: T } | { ok: false; error: string };
/** useAct plus which button is working, so only that button shows a spinner. */
function useBusy() {
  const { pending, act } = useAct();
  const [key, setKey] = useState("");
  const go = <T,>(k: string, fn: () => Promise<ActResult<T>>, ok?: string, after?: (d: T) => void) => { setKey(k); act(fn, ok, after); };
  return { pending, go, busy: (k: string) => pending && key === k };
}
const Spin = ({ on, icon }: { on: boolean; icon: ReactNode }) => (on ? <Loader2 className="size-4 animate-spin" /> : <>{icon}</>);

/** One coloured line telling the user the state they are in and what to do. */
export function Note({ tone = "info", children, action }: { tone?: "info" | "warn" | "error" | "ok"; children: ReactNode; action?: ReactNode }) {
  const t = { info: ["bg-sky-500/10 text-sky-900 dark:text-sky-200", Info], warn: ["bg-amber-500/10 text-amber-900 dark:text-amber-200", CircleAlert], error: ["bg-rose-500/10 text-rose-900 dark:text-rose-200", CircleAlert], ok: ["bg-emerald-500/10 text-emerald-900 dark:text-emerald-200", CircleCheck] }[tone] as [string, typeof Info];
  const Icon = t[1];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex flex-wrap items-center gap-2 rounded-2xl px-3 py-2 text-sm ${t[0]}`}>
      <Icon className="size-4 shrink-0" /><span className="min-w-0 flex-1">{children}</span>{action}
    </div>
  );
}

const n = (v: number | null) => (v === null ? "—" : v.toLocaleString("en-IN"));
const dl = (name: string, text: string, type = "text/csv") => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
};

/* ---------------- Overview: setup, number health, numbers, opt-in link ---------------- */
export function WaOverview({ crm, hub, onTab }: { crm: CrmData; hub: HubData; onTab: (t: string) => void }) {
  const { pending, go, busy } = useBusy();
  const { toast } = useApp();
  const w = hub.wa;
  const [range, setRange] = useState<"week" | "month">("week");
  const s = w.stats[range];
  const q = QUALITY[w.settings.quality ?? ""] ?? [GREY, "Not checked yet"];
  const steps: [boolean, string, string?][] = [
    [crm.settings.whatsapp.configured, "Connect your WhatsApp number (CRM → Settings)"],
    [!!crm.settings.lastWebhookAt, "Receive a test message (webhook works)"],
    [crm.templates.length > 0, "Have at least one approved template", "templates"],
    [hub.agent.knowledgeBase.trim().length > 20, "Fill the knowledge base so the AI answers correctly", "settings"],
    [w.settings.priceMarketing > 0, "Enter Meta's price per offer message (for cost estimates)", "settings"],
    [hub.telegram, "Get alerts on Telegram (TELEGRAM_BOT_TOKEN)"],
    [w.consents.some((c) => c.marketing), "Collect your first opt-in (share the link below)"],
  ];
  const todo = steps.filter(([ok]) => !ok).length;
  const report = [
    `WhatsApp report: last ${s.days} days`,
    `Messages sent: ${s.sent} · delivered ${s.deliveredPct}% · read ${s.readPct}%`,
    `Failed: ${s.failed} · stopped by safety rules: ${s.blocked}`,
    `Customer messages: ${s.inbound} from ${s.chats} people · median first reply ${s.medianReplyMin ?? "—"} min`,
    `New opt-ins: ${s.optIns} · opt-outs: ${s.optOuts}`,
    ...s.campaigns.map((c) => `Offer ${c.id}: ${c.sent} sent, ${c.read} read, ${c.replied} replied, ${c.failed} not sent`),
  ].join("\n");

  return (
    <div className="space-y-4">
      {crm.settings.whatsapp.configured && !crm.settings.lastWebhookAt && <Note tone="warn">No message has reached the store yet, so replies, delivery ticks and STOP cannot work. Check the webhook in CRM → Settings, then send &quot;hi&quot; to your number.</Note>}
      {todo > 0 && (
        <section className="card p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="font-semibold">Get set up</h3>
            <span className="text-xs text-zinc-500">{steps.length - todo} of {steps.length} done</span>
          </div>
          <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${((steps.length - todo) / steps.length) * 100}%` }} /></div>
          <ul className="space-y-1">
            {steps.filter(([ok]) => !ok).map(([, text, tab], i) => (
              <li key={text}>
                <button type="button" disabled={!tab} onClick={() => tab && onTab(tab)} className={`flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-sm ${i === 0 ? "bg-brand-500/10 font-medium" : ""} ${tab ? "hover:bg-zinc-50 dark:hover:bg-zinc-800/60" : "cursor-default"}`}>
                  <CircleDashed className={`size-4 shrink-0 ${i === 0 ? "text-brand-500" : "text-zinc-400"}`} />
                  <span className="flex-1">{text}</span>
                  {tab && <ChevronRight className="size-4 text-zinc-400" />}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <section className="card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Number health</p>
          <p className="mt-2"><span className={`badge ${q[0]}`}>{w.settings.quality ?? "Unknown"}</span></p>
          <p className="mt-1 text-sm">{q[1]}</p>
          {w.settings.limit && <p className="mt-1 text-xs text-zinc-500">Daily limit: {w.settings.limit.replace("TIER_", "")} people</p>}
          <button disabled={pending} onClick={() => go("health", () => checkWaHealth(), "Checked with Meta")} className="btn-ghost mt-3 px-3 py-1.5 text-xs"><Spin on={busy("health")} icon={<RefreshCw className="size-3.5" />} />{busy("health") ? "Checking…" : "Check now"}</button>
          {w.settings.qualityAt && <p className="mt-1 text-[11px] text-zinc-500">Checked {ago(w.settings.qualityAt)}</p>}
        </section>

        <section className="card p-4 md:col-span-2">
          <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Opt-in link</p>
          {w.link ? (
            <div className="mt-2 flex flex-wrap items-center gap-4">
              <div className="size-28 shrink-0 rounded-xl bg-white p-1 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: w.qr }} />
              <div className="min-w-0 flex-1 space-y-2 text-sm">
                <p>Put this QR on your counter, bags and Instagram bio. Customers send <b>START</b> and are saved as opted in, with proof.</p>
                <code className="block truncate rounded-lg bg-zinc-100 px-2 py-1 text-xs dark:bg-zinc-800">{w.link}</code>
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => { void navigator.clipboard.writeText(w.link); toast("Link copied"); }} className="btn-ghost px-3 py-1.5 text-xs"><Copy className="size-3.5" />Copy link</button>
                  <button onClick={() => dl("whatsapp-qr.svg", w.qr, "image/svg+xml")} className="btn-ghost px-3 py-1.5 text-xs"><Download className="size-3.5" />Download QR</button>
                </div>
              </div>
            </div>
          ) : <p className="mt-2 text-sm text-zinc-500">Connect WhatsApp to get your link and QR code.</p>}
          <p className="mt-3 text-xs text-zinc-500">Customers can also tick &quot;Send me offers on WhatsApp&quot; in their account on your website.</p>
        </section>
      </div>

      <section className="card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Results</h3>
          <div className="flex gap-1">
            {(["week", "month"] as const).map((r) => <button key={r} onClick={() => setRange(r)} className={`chip ${range === r ? "chip-on" : ""}`}>{r === "week" ? "7 days" : "30 days"}</button>)}
          </div>
        </div>
        {s.sent + s.inbound + s.failed + s.blocked === 0 ? (
          <p className="rounded-2xl bg-zinc-50 py-8 text-center text-sm text-zinc-500 dark:bg-zinc-800/50">No WhatsApp messages in the last {s.days} days.{range === "week" && w.stats.month.sent + w.stats.month.inbound > 0 ? " Try 30 days." : " Share your opt-in link to get started."}</p>
        ) : <>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {([
            ["Sent", n(s.sent)], ["Delivered", `${s.deliveredPct}%`], ["Read", `${s.readPct}%`], ["Failed", n(s.failed)],
            ["Customer messages", n(s.inbound)], ["First reply", s.medianReplyMin === null ? "—" : `${s.medianReplyMin} min`], ["New opt-ins", n(s.optIns)], ["Opt-outs", n(s.optOuts)],
          ] as const).map(([label, v]) => (
            <div key={label} className="rounded-2xl bg-zinc-50 p-3 dark:bg-zinc-800/50"><p className="text-xs text-zinc-500">{label}</p><p className="text-xl font-semibold">{v}</p></div>
          ))}
        </div>
        {s.blocked > 0 && <p className="mt-3 text-xs text-zinc-500"><ShieldCheck className="mr-1 inline size-3.5 text-emerald-600" />{s.blocked} messages were stopped by the safety rules (no opt-in, limits, 24-hour window). See Contacts → Activity.</p>}
        {Object.keys(s.bySource).length > 0 && <p className="mt-2 text-xs text-zinc-500">Opt-ins by source: {Object.entries(s.bySource).map(([k, v]) => `${k} ${v}`).join(" · ")}</p>}
        {Object.keys(s.ads).length > 0 && <p className="mt-1 text-xs text-zinc-500">Chats from ads: {Object.entries(s.ads).map(([k, v]) => `${k} ${v}`).join(" · ")}</p>}
        {s.campaigns.length > 0 && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-zinc-500"><tr><th className="py-1">Offer</th><th>Sent</th><th>Read</th><th>Replied</th><th>Not sent</th></tr></thead>
              <tbody>{s.campaigns.map((c) => <tr key={c.id} className="border-t border-zinc-100 dark:border-zinc-800"><td className="py-1 font-mono text-xs">{c.id}</td><td>{c.sent}</td><td>{c.read}</td><td>{c.replied}</td><td>{c.failed}</td></tr>)}</tbody>
            </table>
          </div>
        )}
        </>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={() => { void navigator.clipboard.writeText(report); toast("Report copied"); }} className="btn-ghost px-3 py-1.5 text-xs"><Copy className="size-3.5" />Copy report</button>
          {hub.telegram && <button disabled={pending} onClick={() => go("tg", () => sendReportToTelegram(report), "Sent to Telegram")} className="btn-ghost px-3 py-1.5 text-xs"><Spin on={busy("tg")} icon={<Send className="size-3.5" />} />Send to Telegram</button>}
        </div>
        <p className="mt-2 text-[11px] text-zinc-500">All numbers are counted from your own message log. Delivered and read need the webhook to be connected.</p>
      </section>
    </div>
  );
}

/* ---------------- Offers: 4 steps with checks before anything is sent ---------------- */
type Check = Extract<Awaited<ReturnType<typeof checkWaCampaign>>, { ok: true }>["data"];
const AUDIENCES = [["all", "Everyone opted in"], ["hot", "Hot leads"], ["warm", "Warm leads"], ["cold", "Cold leads"], ["segment", "A segment"], ["numbers", "Paste numbers"]] as const;
const SEGMENTS = ["new", "active", "vip", "at_risk", "churned", "never"];
/** Sensible fill-ins for {{1}}, {{2}}, {{3}}: name first, link last. */
const FILL = ["", "{{first}}", "{{first}}, {{link}}", "{{first}}, {{brand}}, {{link}}", "{{first}}, {{brand}}, {{link}}, {{link}}"];

export function WaOffers({ crm, hub, onTab }: { crm: CrmData; hub: HubData; onTab: (t: string) => void }) {
  const { pending, go, busy } = useBusy();
  const { toast } = useApp();
  const [audience, setAudience] = useState<(typeof AUDIENCES)[number][0]>("all");
  const [segment, setSegment] = useState("vip");
  const [numbers, setNumbers] = useState("");
  const [title, setTitle] = useState("");
  const [tpl, setTpl] = useState<TemplatePick>({});
  const [phone, setPhone] = useState("");
  const [check, setCheck] = useState<Check | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const templates = [...crm.templates].sort((a, b) => Number(b.category === "MARKETING") - Number(a.category === "MARKETING"));
  const picked = crm.templates.find((t) => t.name === tpl.templateName && t.language === tpl.templateLang);
  const input = () => ({ audience, segment: segment as never, numbers, message: picked?.body || title || "Offer", ...tpl });
  const tested = !!hub.wa.settings.lastTest && hub.wa.settings.lastTest.template === tpl.templateName && Date.now() - hub.wa.settings.lastTest.at < 86_400_000;
  const reset = () => { setCheck(null); setConfirmed(false); };
  const done = [audience !== "numbers" || numbers.trim().length > 9, !!picked, tested, false];
  // What the customer sees: template text with the fill-ins shown as sample values.
  const sample: Record<string, string> = { "{{first}}": "Priya", "{{name}}": "Priya Shah", "{{brand}}": hub.wa.brand || "Your store", "{{link}}": "yourstore.com/shop" };
  const fills = (tpl.templateParams ?? "").split(",").map((x) => x.trim());
  const preview = picked?.body.replace(/\{\{(\d+)\}\}/g, (_, i) => sample[fills[Number(i) - 1]] ?? fills[Number(i) - 1] ?? `{{${i}}}`);

  const optedIn = hub.wa.consents.filter((c) => c.marketing && !c.optedOutAt).length;
  const quality = hub.wa.settings.quality;
  // Offers are real messages: they go out only in Live mode, never in Practice or Paused.
  const blocked = hub.envPaused || hub.agent.paused || hub.agent.dryRun;

  if (!crm.settings.whatsapp.configured) return <Empty text="Connect WhatsApp to send offers." />;
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_19rem]">
      <div className="space-y-4">
        {hub.envPaused || hub.agent.paused
          ? <Note tone="error">Everything is paused. You can prepare and check an offer, but it can be sent only after you switch to Live.</Note>
          : hub.agent.dryRun && <Note tone="warn">Practice mode is on. You can prepare, test on your phone and check an offer; switch to Live (top) to send it to customers.</Note>}
        {(quality === "YELLOW" || quality === "RED") && <Note tone="error">Your number quality is {quality}. Offers are paused automatically to protect the number; replies and order updates still work.</Note>}
        {optedIn === 0 && <Note tone="warn" action={<button onClick={() => onTab("overview")} className="btn-ghost px-3 py-1 text-xs">Get opt-ins</button>}>Nobody has agreed to get offers yet, so no one can receive one.</Note>}
        <Step no={1} title="Who gets it" done={done[0]}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {AUDIENCES.map(([id, label]) => <button key={id} type="button" onClick={() => { setAudience(id); reset(); }} className={`chip justify-center ${audience === id ? "chip-on" : ""}`}>{label}</button>)}
          </div>
          {audience === "segment" && <select value={segment} onChange={(e) => { setSegment(e.target.value); reset(); }} className="input mt-3">{SEGMENTS.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</select>}
          {audience === "numbers" && (
            <>
              <textarea value={numbers} onChange={(e) => { setNumbers(e.target.value); reset(); }} rows={3} className="input mt-3 font-mono text-xs" placeholder={"9876543210\n9825012345"} />
              <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">Only numbers with an opt-in record get it. Bought or copied lists are never messaged.</p>
            </>
          )}
          <p className="mt-2 text-xs text-zinc-500">{hub.wa.consents.filter((c) => c.marketing).length} people have agreed to get offers.</p>
        </Step>

        <Step no={2} title="Pick the message" done={done[1]}>
          {templates.length === 0 ? (
            <div className="rounded-2xl bg-zinc-50 p-4 text-sm dark:bg-zinc-800/50">
              <p>Offers need a Meta-approved template (that is how WhatsApp allows messages to people who did not write first).</p>
              <button type="button" onClick={() => onTab("templates")} className="btn-ghost mt-2 px-3 py-1.5 text-xs">Create a template</button>
            </div>
          ) : (
            <div className="space-y-3">
              <select value={picked ? `${picked.name}|${picked.language}` : ""} onChange={(e) => { const t = crm.templates.find((x) => `${x.name}|${x.language}` === e.target.value); setTpl(t ? { templateName: t.name, templateLang: t.language, templateParams: FILL[Math.min(t.params, 4)] } : {}); reset(); }} className="input">
                <option value="">Choose a template…</option>
                {templates.map((t) => <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{t.name.replace(/_/g, " ")} · {t.language}{t.category === "MARKETING" ? "" : ` · ${t.category?.toLowerCase()} (not for offers)`}</option>)}
              </select>
              {picked && picked.category !== "MARKETING" && <p className="text-xs text-rose-600">This is a {picked.category?.toLowerCase()} template. Offers must use a marketing template (Meta rule).</p>}
              {picked && picked.params > 0 && (
                <label className="block"><span className="label">Fill-ins for {Array.from({ length: picked.params }, (_, i) => `{{${i + 1}}}`).join(", ")}</span>
                  <input value={tpl.templateParams ?? ""} onChange={(e) => { setTpl({ ...tpl, templateParams: e.target.value }); reset(); }} className="input py-1.5 font-mono text-sm" />
                  <span className="mt-1 block text-[11px] text-zinc-500">Use {"{{first}}"} (first name), {"{{brand}}"}, {"{{link}}"} or plain words, separated by commas.</span>
                </label>
              )}
              <input value={title} onChange={(e) => setTitle(e.target.value)} className="input" placeholder="Name for your records (optional), e.g. Diwali kurti offer" maxLength={80} />
            </div>
          )}
        </Step>

        <Step no={3} title="Test on your own phone" done={done[2]} locked={!picked}>
          <div className="flex flex-wrap gap-2">
            <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" className="input min-w-0 flex-1 basis-44" placeholder="Your WhatsApp number" />
            <button disabled={pending || !picked || phone.replace(/\D/g, "").length < 10} onClick={() => go("test", () => sendWaCampaignTest({ phone, ...tpl }), "Test sent: check your WhatsApp")} className="btn-ghost"><Spin on={busy("test")} icon={<Send className="size-4" />} />{busy("test") ? "Sending…" : "Send test"}</button>
          </div>
          <p className={`mt-2 text-xs ${tested ? "text-emerald-700 dark:text-emerald-300" : "text-zinc-500"}`}>{tested ? `Test sent ${ago(hub.wa.settings.lastTest!.at)}. Check it looks right on your phone.` : "See exactly what customers will get before anyone else does."}</p>
        </Step>

        <Step no={4} title="Check and send" done={false} locked={!tested}>
          {!check ? (
            <button disabled={pending || !tested} onClick={() => go("check", () => checkWaCampaign(input()), undefined, (d) => setCheck(d))} className="btn-brand w-full sm:w-auto"><Spin on={busy("check")} icon={<ShieldCheck className="size-4" />} />{busy("check") ? "Checking…" : "Check who gets it (sends nothing)"}</button>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-2xl bg-emerald-500/10 p-3"><p className="text-2xl font-semibold text-emerald-700 dark:text-emerald-300">{check.ok}</p><p className="text-xs text-zinc-500">will get it</p></div>
                <div className="rounded-2xl bg-zinc-500/10 p-3"><p className="text-2xl font-semibold">{check.total - check.ok}</p><p className="text-xs text-zinc-500">skipped</p></div>
                <div className="rounded-2xl bg-zinc-500/10 p-3"><p className="text-2xl font-semibold">{check.price ? `₹${check.cost.toLocaleString("en-IN")}` : "—"}</p><p className="text-xs text-zinc-500">{check.price ? "est. cost" : "set price in Settings"}</p></div>
              </div>
              {check.later > 0 && <p className="text-xs text-zinc-500">{check.later} will get it at {hub.wa.settings.quietTo}:00 (quiet hours now).</p>}
              {check.skipped.length > 0 && <ul className="space-y-0.5 text-xs text-zinc-500">{check.skipped.map((x) => <li key={x.reason}>• {x.n} skipped: {x.reason}</li>)}</ul>}
              {check.ok > 0 ? (
                <>
                  <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1" />I checked the test and want to send this offer to {check.ok} {check.ok === 1 ? "person" : "people"}.</label>
                  <div className="flex flex-wrap gap-2">
                    <button disabled={pending || !confirmed || blocked} onClick={() => go("send", () => sendWaCampaign({ ...input(), title, confirm: true }), undefined, (r) => { toast(`Sending to ${r.sent}${r.skipped ? ` · ${r.skipped} skipped` : ""}`); reset(); })} className="btn-brand flex-1"><Spin on={busy("send")} icon={<Send className="size-4" />} />{busy("send") ? "Sending…" : `Send to ${check.ok}`}</button>
                    <button onClick={reset} className="btn-ghost">Change</button>
                  </div>
                </>
              ) : <p className="text-sm">Nobody can get it right now. Collect opt-ins with your QR link (Overview).</p>}
            </div>
          )}
        </Step>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-20 lg:h-fit">
        <div className="card p-4">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">Preview</p>
          <div className="rounded-2xl bg-[#efeae2] p-3 dark:bg-[#0b141a]">
            {preview ? (
              <div className="ml-auto max-w-[92%] rounded-xl rounded-tr-sm bg-[#d9fdd3] px-3 py-2 text-sm text-zinc-900 shadow-sm dark:bg-[#005c4b] dark:text-white">
                <p className="whitespace-pre-wrap">{preview}</p>
                {picked?.category === "MARKETING" && <p className="mt-1 text-[11px] opacity-60">Reply STOP to unsubscribe</p>}
              </div>
            ) : <p className="py-6 text-center text-xs text-zinc-500">Pick a template to see it here.</p>}
          </div>
        </div>
        <div className="card space-y-1.5 p-4 text-xs text-zinc-600 dark:text-zinc-400">
          <p className="font-semibold text-zinc-900 dark:text-white"><ShieldCheck className="mr-1 inline size-4 text-emerald-600" />Safety is automatic</p>
          <p>• Only people who opted in. STOP works at once.</p>
          <p>• Max {hub.wa.settings.per2Days} offer per 2 days, {hub.wa.settings.perMonth} per month, per person.</p>
          <p>• Nothing between {hub.wa.settings.quietFrom}:00 and {hub.wa.settings.quietTo}:00.</p>
          <p>• Stops by itself if quality drops or many sends fail.</p>
          {hub.wa.queued > 0 && <p className="pt-1 font-medium text-zinc-900 dark:text-white">{hub.wa.queued} messages waiting to send.</p>}
        </div>
      </aside>
    </div>
  );
}

function Step({ no, title, done, locked, children }: { no: number; title: string; done: boolean; locked?: boolean; children: React.ReactNode }) {
  return (
    <section className={`card p-4 transition ${locked ? "opacity-60" : ""}`} aria-disabled={locked}>
      <h3 className="mb-3 flex items-center gap-2 font-semibold">
        {done ? <CircleCheck className="size-6 text-emerald-600" /> : <span className="grid size-6 place-items-center rounded-full bg-brand-500 text-xs text-white">{no}</span>}
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Warn before leaving the page with unsaved edits. */
function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
}

function SaveRow({ dirty, busy, disabled, submit, onSave, onReset }: { dirty: boolean; busy: boolean; disabled: boolean; submit?: boolean; onSave?: () => void; onReset: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 p-2">
      <button type={submit ? "submit" : "button"} onClick={onSave} disabled={disabled || !dirty} className="btn-brand"><Spin on={busy} icon={null} />{busy ? "Saving…" : "Save"}</button>
      {dirty ? <><span className={`badge ${AMBER}`}>Unsaved changes</span><button type="button" onClick={onReset} className="text-xs text-zinc-500 underline">Undo</button></> : <span className="text-xs text-zinc-500"><CircleCheck className="mr-1 inline size-3.5 text-emerald-600" />All saved</span>}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="card p-8 text-center text-sm text-zinc-500">{text}</div>;
}

/* ---------------- Contacts: consent records, erase, activity ---------------- */
export function WaContacts({ hub }: { hub: HubData }) {
  const { pending, go, busy } = useBusy();
  const act = <T,>(fn: () => Promise<ActResult<T>>, ok?: string, after?: (d: T) => void) => go("save", fn, ok, after);
  const [q, setQ] = useState("");
  const [show, setShow] = useState<"all" | "offers" | "updates" | "stopped">("all");
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ phone: "", name: "", marketing: true, source: "in store", wording: "Customer agreed at the shop counter to get offers on WhatsApp and was told they can reply STOP anytime." });
  const kind = (c: (typeof hub.wa.consents)[number]) => (c.optedOutAt ? "stopped" : c.marketing ? "offers" : "updates");
  const count = (k: typeof show) => hub.wa.consents.filter((c) => k === "all" || kind(c) === k).length;
  const list = hub.wa.consents.filter((c) => (show === "all" || kind(c) === show) && (!q || c.id.includes(q.replace(/\D/g, "") || "x") || c.name?.toLowerCase().includes(q.toLowerCase())));
  const log = hub.auditLog.filter((a) => a.platform === "whatsapp").slice(0, 40);
  const erase = (phone: string) => {
    if (confirm(`Delete all WhatsApp chats, consent and lead data of ${phone}? This cannot be undone.`)) go(`erase:${phone}`, () => eraseWaContact(phone), "Contact data deleted");
  };

  return (
    <div className="space-y-4">
      <section className="card p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h3 className="flex-1 font-semibold">Opt-in records</h3>
          <input value={q} onChange={(e) => setQ(e.target.value)} className="input max-w-48 py-1.5 text-sm" placeholder="Search number or name" />
          <button onClick={() => setOpen(true)} className="btn-ghost px-3 py-1.5 text-xs"><UserPlus className="size-3.5" />Add consent</button>
          <button onClick={() => dl("whatsapp-consents.csv", toCsv(["Phone", "Name", "Offers", "Source", "Wording", "Agreed at", "Recorded by", "Opted out"], hub.wa.consents.map((c) => [c.id, c.name ?? "", c.marketing ? "yes" : "no", c.source, c.wording, new Date(c.at).toISOString(), c.by, c.optedOutAt ? new Date(c.optedOutAt).toISOString() : ""])))} className="btn-ghost px-3 py-1.5 text-xs"><Download className="size-3.5" />CSV</button>
        </div>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {([["all", "All"], ["offers", "Get offers"], ["updates", "Updates only"], ["stopped", "Stopped"]] as const).map(([k, label]) => (
            <button key={k} onClick={() => setShow(k)} aria-pressed={show === k} className={`chip ${show === k ? "chip-on" : ""}`}>{label} <span className="opacity-60">{count(k)}</span></button>
          ))}
        </div>
        {list.length === 0 ? <p className="py-6 text-center text-sm text-zinc-500">{hub.wa.consents.length ? "Nobody matches." : "No records yet. Share your opt-in link or QR from Overview."}</p> : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {list.slice(0, 100).map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <div className="min-w-0 flex-1 basis-48"><p><b>{c.name || "—"}</b> <span className="font-mono text-xs text-zinc-500">+{c.id}</span></p><p className="truncate text-xs text-zinc-500" title={c.wording}>{c.source} · {ago(c.at)}</p></div>
                {c.optedOutAt ? <span className={`badge ${RED}`}>Stopped</span> : c.marketing ? <span className={`badge ${GREEN}`}>Gets offers</span> : <span className={`badge ${GREY}`}>Updates only</span>}
                <button disabled={pending} onClick={() => erase(c.id)} className="btn-ghost p-1.5" aria-label={`Delete data of ${c.id}`}><Spin on={busy(`erase:${c.id}`)} icon={<Trash2 className="size-4" />} /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card p-4">
        <h3 className="mb-2 font-semibold">Activity</h3>
        {log.length === 0 ? <p className="text-sm text-zinc-500">Nothing yet.</p> : (
          <ul className="space-y-1 text-xs">
            {log.map((a) => (
              <li key={a.id} className="flex flex-wrap gap-x-2"><span className="text-zinc-500">{ago(a.at)}</span><b>{a.action}</b>{a.target && <span>{a.target}</span>}{a.mode === "blocked" && <span className={`badge ${AMBER}`}>Stopped: {a.reason}</span>}{a.mode === "dry-run" && <span className={`badge ${GREY}`}>Practice</span>}<span className="text-zinc-500">by {a.actor}</span></li>
            ))}
          </ul>
        )}
      </section>

      <Modal open={open} onClose={() => setOpen(false)} title="Add consent given in person">
        <form onSubmit={(e) => { e.preventDefault(); act(() => addWaConsent(f), "Consent saved", () => setOpen(false)); }} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label><span className="label">WhatsApp number</span><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} className="input" required inputMode="tel" /></label>
            <label><span className="label">Name</span><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="input" /></label>
          </div>
          <label><span className="label">Where</span><input value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} className="input" /></label>
          <label><span className="label">What they agreed to (exact words)</span><textarea value={f.wording} onChange={(e) => setF({ ...f, wording: e.target.value })} rows={3} className="input" required /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.marketing} onChange={(e) => setF({ ...f, marketing: e.target.checked })} />Agreed to get offers (not only order updates)</label>
          <button disabled={pending} className="btn-brand w-full"><Spin on={busy("save")} icon={null} />{busy("save") ? "Saving…" : "Save consent"}</button>
        </form>
      </Modal>
    </div>
  );
}

/* ---------------- Templates: status from Meta, new template with AI draft ---------------- */
type Tpl = { name: string; language: string; category?: string; status: string; body: string };
const READY = [
  { name: "new_arrivals", category: "MARKETING", body: "Hi {{1}}! New arrivals are here at {{brand}} ✨ See the latest collection: {{2}}", examples: ["Priya", "https://example.com/shop"] },
  { name: "festive_offer", category: "MARKETING", body: "Hi {{1}}, our festive collection at {{brand}} is live with {{2}} off. Shop here: {{3}}", examples: ["Priya", "10%", "https://example.com/shop"] },
  { name: "order_update", category: "UTILITY", body: "Hi {{1}}, your order {{2}} is {{3}}. Track it here: {{4}}", examples: ["Priya", "ORD123", "shipped", "https://example.com/account/orders"] },
];

export function WaTemplates({ crm, hub }: { crm: CrmData; hub: HubData }) {
  const { pending, go, busy } = useBusy();
  const [list, setList] = useState<Tpl[] | null>(null);
  const [err, setErr] = useState("");
  const [sent, setSent] = useState("");
  const load = () => go("load", async () => { const r = await loadWaTemplates(); setErr(r.ok ? "" : r.error); if (r.ok) { setList(r.data.list); setAlerts(r.data.alerts); } return r; });
  useEffect(() => { if (crm.settings.whatsapp.configured) load(); }, []);
  const [alerts, setAlerts] = useState<Record<string, string>>({});
  const [idea, setIdea] = useState("");
  const brand = hub.wa.brand;
  const [f, setF] = useState({ name: "", category: "MARKETING", language: "en", body: "", examples: [] as string[] });
  const vars = [...new Set(f.body.match(/\{\{\d+\}\}/g) ?? [])];
  const tone = (s: string) => (s === "APPROVED" ? GREEN : /PENDING|IN_APPEAL/.test(s) ? AMBER : RED);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="card p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="font-semibold">Your templates</h3>
          <button disabled={pending} onClick={load} className="btn-ghost px-3 py-1.5 text-xs"><Spin on={busy("load")} icon={<RefreshCw className="size-3.5" />} />Refresh</button>
        </div>
        {!crm.settings.whatsapp.configured ? <p className="py-6 text-center text-sm text-zinc-500">Connect WhatsApp to see your templates.</p>
          : err ? <Note tone="error" action={<button onClick={load} className="btn-ghost px-3 py-1 text-xs">Try again</button>}>{err}</Note>
          : !list ? <div className="space-y-2" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-zinc-100 dark:bg-zinc-800" />)}</div>
          : list.length === 0 ? <p className="py-6 text-center text-sm text-zinc-500">No templates yet. Create your first one here →</p> : (
          <ul className="space-y-2">
            {list.map((t) => (
              <li key={`${t.name}|${t.language}`} className="rounded-2xl bg-zinc-50 p-3 text-sm dark:bg-zinc-800/50">
                <div className="flex flex-wrap items-center gap-2"><b className="font-mono text-xs">{t.name}</b><span className="text-xs text-zinc-500">{t.language} · {t.category?.toLowerCase()}</span><span className={`badge ${tone(t.status)}`}>{t.status.toLowerCase()}</span></div>
                <p className="mt-1 whitespace-pre-wrap text-xs text-zinc-600 dark:text-zinc-300">{t.body}</p>
                {alerts[t.name] && <p className="mt-1 text-xs text-rose-600">Meta: {alerts[t.name]}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card space-y-3 p-4">
        <h3 className="font-semibold">New template</h3>
        <div className="flex flex-wrap gap-1">
          {READY.map((r) => <button key={r.name} type="button" onClick={() => setF({ ...f, name: r.name, category: r.category, body: r.body.replace("{{brand}}", brand || "our store"), examples: r.examples })} className="chip">{r.name.replace("_", " ")}</button>)}
        </div>
        <div className="flex gap-2">
          <input value={idea} onChange={(e) => setIdea(e.target.value)} className="input flex-1" placeholder="Or describe it: e.g. tell customers new lehengas arrived" />
          <button disabled={pending || idea.length < 5 || !hub.ai} title={hub.ai ? undefined : "Add ANTHROPIC_API_KEY on the server to use AI"} onClick={() => go("ai", () => draftWaTemplate({ idea, category: f.category }), undefined, (d) => setF({ ...f, ...d }))} className="btn-ghost"><Spin on={busy("ai")} icon={<Sparkles className="size-4" />} />{busy("ai") ? "Writing…" : "AI draft"}</button>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="sm:col-span-2"><span className="label">Name</span><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="input font-mono text-sm" placeholder="new_arrivals" /></label>
          <label><span className="label">Language</span><select value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })} className="input"><option value="en">English</option><option value="gu">Gujarati</option><option value="hi">Hindi</option></select></label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {[["MARKETING", "Offer / news", "Promotions. Needs opt-in."], ["UTILITY", "Order update", "Only about an order. No promotion."]].map(([id, label, hint]) => (
            <button key={id} type="button" onClick={() => setF({ ...f, category: id })} className={`rounded-2xl border p-2 text-left text-xs ${f.category === id ? "border-brand-500 bg-brand-500/10" : "border-zinc-200 dark:border-zinc-800"}`}><b className="block text-sm">{label}</b>{hint}</button>
          ))}
        </div>
        <label className="block"><span className="label">Message</span><textarea value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} rows={4} maxLength={1024} className="input" placeholder="Hi {{1}}! …" /></label>
        {vars.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {vars.map((v, i) => <label key={v}><span className="label">Example for {v}</span><input value={f.examples[i] ?? ""} onChange={(e) => { const x = [...f.examples]; x[i] = e.target.value; setF({ ...f, examples: x }); }} className="input py-1.5 text-sm" /></label>)}
          </div>
        )}
        {f.category === "MARKETING" && <p className="text-xs text-zinc-500">&quot;Reply STOP to unsubscribe&quot; is added at the bottom automatically. Must include &quot;{brand || "your business name"}&quot;.</p>}
        {sent && <Note tone="ok">Sent to Meta for review: <b>{sent}</b>. Approval usually takes minutes to a day; it appears on the left when approved.</Note>}
        <button disabled={pending || !f.name || f.body.length < 10 || !crm.settings.whatsapp.configured} onClick={() => go("submit", () => submitWaTemplate(f), undefined, (d) => { setF({ ...f, name: "", body: "", examples: [] }); setSent(d.name); load(); })} className="btn-brand w-full"><Spin on={busy("submit")} icon={null} />{busy("submit") ? "Submitting…" : "Submit to Meta for review"}</button>
      </section>
    </div>
  );
}

/* ---------------- Status planner (posted by hand: WhatsApp has no Status API) ---------------- */
export function WaStatus({ hub }: { hub: HubData }) {
  const { pending, go, busy } = useBusy();
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const savedPlan = hub.wa.settings.statusPlan.filter((p) => p.date >= today);
  const [plan, setPlan] = useState(savedPlan);
  const dirty = JSON.stringify(plan) !== JSON.stringify(savedPlan);
  useUnsaved(dirty);
  const [focus, setFocus] = useState("");
  const addDays = (texts: string[]) => {
    const used = new Set(plan.map((p) => p.date));
    const next = [...plan];
    let d = new Date(`${today}T00:00:00Z`);
    for (const text of texts) {
      while (used.has(d.toISOString().slice(0, 10))) d = new Date(d.getTime() + 86_400_000);
      used.add(d.toISOString().slice(0, 10));
      next.push({ date: d.toISOString().slice(0, 10), text });
    }
    setPlan(next.sort((a, b) => a.date.localeCompare(b.date)));
  };
  const image = (text: string, date: string) => {
    // 1080×1920 story image drawn in the browser: no upload, no external service.
    const c = document.createElement("canvas");
    c.width = 1080; c.height = 1920;
    const g = c.getContext("2d")!;
    const grad = g.createLinearGradient(0, 0, 1080, 1920);
    grad.addColorStop(0, "#111827"); grad.addColorStop(1, "#7c3aed");
    g.fillStyle = grad; g.fillRect(0, 0, 1080, 1920);
    g.fillStyle = "#fff"; g.font = "bold 64px system-ui, sans-serif"; g.textAlign = "center";
    const lines: string[] = [];
    for (const para of text.split("\n")) {
      let line = "";
      for (const word of para.split(" ")) {
        if (g.measureText(`${line} ${word}`).width > 900 && line) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
      }
      lines.push(line);
    }
    lines.forEach((l, i) => g.fillText(l, 540, 960 - (lines.length * 80) / 2 + i * 80));
    g.font = "36px system-ui, sans-serif"; g.fillText(location.host, 540, 1800);
    c.toBlob((b) => { if (!b) return; const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `status-${date}.png`; a.click(); });
  };

  return (
    <div className="space-y-4">
      <section className="card space-y-3 p-4">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">WhatsApp has no official way to post Status automatically, so plan here and post from your phone. {hub.telegram ? "You get a Telegram reminder each day." : "Set up Telegram to get a daily reminder."}</p>
        <div className="flex flex-wrap gap-2">
          <input value={focus} onChange={(e) => setFocus(e.target.value)} className="input flex-1" placeholder="Focus, e.g. Navratri chaniya choli" />
          <button disabled={pending || !hub.ai} title={hub.ai ? undefined : "Add ANTHROPIC_API_KEY on the server to use AI"} onClick={() => go("ai", () => aiStatusIdeas({ days: 7, focus }), "7 ideas added: edit, then Save", addDays)} className="btn-ghost"><Spin on={busy("ai")} icon={<Sparkles className="size-4" />} />{busy("ai") ? "Writing…" : "7 days with AI"}</button>
          <button onClick={() => addDays([""])} className="btn-ghost">Add a day</button>
        </div>
      </section>
      {plan.length === 0 && !dirty && <p className="card p-8 text-center text-sm text-zinc-500">Nothing planned yet. Add a day or let AI plan a week.</p>}
      {(plan.length > 0 || dirty) && (
        <section className="card divide-y divide-zinc-100 p-2 dark:divide-zinc-800">
          {plan.map((p, i) => (
            <div key={p.date} className="flex flex-wrap items-start gap-2 p-2">
              <div className="w-24 shrink-0 text-sm"><b>{new Date(`${p.date}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}</b>{p.date === today && <span className={`badge ml-1 ${AMBER}`}>Today</span>}</div>
              <textarea value={p.text} onChange={(e) => setPlan(plan.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} rows={2} className="input min-w-0 flex-1 basis-56 text-sm" />
              <div className="flex gap-1">
                <button onClick={() => image(p.text, p.date)} disabled={!p.text} className="btn-ghost p-1.5" aria-label="Download image"><Download className="size-4" /></button>
                <button onClick={() => setPlan(plan.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))} className={`btn-ghost p-1.5 ${p.done ? "text-emerald-600" : ""}`} aria-label="Mark posted"><CircleCheck className="size-4" /></button>
                <button onClick={() => setPlan(plan.filter((_, j) => j !== i))} className="btn-ghost p-1.5" aria-label="Remove"><Trash2 className="size-4" /></button>
              </div>
            </div>
          ))}
          <SaveRow dirty={dirty} busy={busy("save")} disabled={pending} onSave={() => go("save", () => saveStatusPlan(plan), "Plan saved")} onReset={() => setPlan(savedPlan)} />
        </section>
      )}
    </div>
  );
}

/* ---------------- Settings: rules, hours, prices, business profile, automations ---------------- */
export function WaSettings({ crm, hub }: { crm: CrmData; hub: HubData }) {
  const { pending, go, busy } = useBusy();
  const act = <T,>(fn: () => Promise<ActResult<T>>, ok?: string, after?: (d: T) => void) => go("profile", fn, ok, after);
  const [pErr, setPErr] = useState("");
  const w = hub.wa.settings;
  const [f, setF] = useState({ welcome: w.welcome, welcomeText: w.welcomeText, per2Days: w.per2Days, perMonth: w.perMonth, quietFrom: w.quietFrom, quietTo: w.quietTo, hoursFrom: w.hoursFrom, hoursTo: w.hoursTo, afterHoursText: w.afterHoursText, priceMarketing: w.priceMarketing, priceUtility: w.priceUtility });
  const [p, setP] = useState<(WaProfile & { website?: string }) | null>(null);
  const saved = { welcome: w.welcome, welcomeText: w.welcomeText, per2Days: w.per2Days, perMonth: w.perMonth, quietFrom: w.quietFrom, quietTo: w.quietTo, hoursFrom: w.hoursFrom, hoursTo: w.hoursTo, afterHoursText: w.afterHoursText, priceMarketing: w.priceMarketing, priceUtility: w.priceUtility };
  const dirty = JSON.stringify(f) !== JSON.stringify(saved);
  useUnsaved(dirty);
  const loadProfile = () => go("load", async () => { const r = await loadWaProfile(); setPErr(r.ok ? "" : r.error); return r; }, undefined, (d) => setP({ ...d, website: d.websites?.[0] ?? "" }));
  const hour = (k: "quietFrom" | "quietTo" | "hoursFrom" | "hoursTo", label: string) => (
    <label><span className="label">{label}</span><select value={f[k]} onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })} className="input">{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}</select></label>
  );

  return (
    <div className="space-y-4">
      <form onSubmit={(e) => { e.preventDefault(); go("rules", () => saveWaSettings(f), "Saved"); }} className="card space-y-4 p-4">
        <h3 className="font-semibold">Chat rules</h3>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.welcome} onChange={(e) => setF({ ...f, welcome: e.target.checked })} />Welcome new contacts and ask if they want offers (Yes / No buttons)</label>
        <label className="block"><span className="label">Welcome message</span><textarea value={f.welcomeText} onChange={(e) => setF({ ...f, welcomeText: e.target.value })} rows={2} className="input" /></label>
        <div className="grid gap-3 sm:grid-cols-4">{hour("hoursFrom", "Open from")}{hour("hoursTo", "Open until")}{hour("quietFrom", "No offers after")}{hour("quietTo", "No offers before")}</div>
        <label className="block"><span className="label">Message when closed (once a day per customer)</span><textarea value={f.afterHoursText} onChange={(e) => setF({ ...f, afterHoursText: e.target.value })} rows={2} className="input" /></label>
        <div className="grid gap-3 sm:grid-cols-4">
          <label><span className="label">Offers per 2 days</span><select value={f.per2Days} onChange={(e) => setF({ ...f, per2Days: Number(e.target.value) })} className="input">{[0, 1].map((x) => <option key={x}>{x}</option>)}</select></label>
          <label><span className="label">Offers per month</span><select value={f.perMonth} onChange={(e) => setF({ ...f, perMonth: Number(e.target.value) })} className="input">{[0, 1, 2, 3, 4].map((x) => <option key={x}>{x}</option>)}</select></label>
          <label><span className="label">₹ per offer message</span><input type="number" step="0.01" min={0} value={f.priceMarketing} onChange={(e) => setF({ ...f, priceMarketing: Number(e.target.value) })} className="input" /></label>
          <label><span className="label">₹ per order update</span><input type="number" step="0.01" min={0} value={f.priceUtility} onChange={(e) => setF({ ...f, priceUtility: Number(e.target.value) })} className="input" /></label>
        </div>
        <p className="text-xs text-zinc-500">Prices: copy India&apos;s rates from <a className="underline" href="https://developers.facebook.com/docs/whatsapp/pricing" target="_blank" rel="noreferrer">Meta&apos;s pricing page</a>. AI answers use the knowledge base in Instagram → Settings (shared by all channels).</p>
        <SaveRow dirty={dirty} busy={busy("rules")} disabled={pending} submit onReset={() => setF(saved)} />
      </form>

      <section className="card space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold">Business profile</h3>
          {!p && crm.settings.whatsapp.configured && <button disabled={pending} onClick={loadProfile} className="btn-ghost px-3 py-1.5 text-xs"><Spin on={busy("load")} icon={null} />{busy("load") ? "Loading…" : "Load from WhatsApp"}</button>}
        </div>
        {pErr && <Note tone="error" action={<button onClick={loadProfile} className="btn-ghost px-3 py-1 text-xs">Try again</button>}>{pErr}</Note>}
        {!p ? <p className="text-sm text-zinc-500">{crm.settings.whatsapp.configured ? "What customers see when they tap your name in WhatsApp." : "Connect WhatsApp to edit your business profile."}</p> : (
          <form onSubmit={(e) => { e.preventDefault(); act(() => updateWaProfile({ about: p.about ?? "", description: p.description ?? "", address: p.address ?? "", email: p.email ?? "", website: p.website ?? "", vertical: p.vertical ?? "APPAREL" }), "Profile updated"); }} className="space-y-3">
            <label className="block"><span className="label">About ({(p.about ?? "").length}/139)</span><input value={p.about ?? ""} onChange={(e) => setP({ ...p, about: e.target.value })} maxLength={139} className="input" /></label>
            <label className="block"><span className="label">Description</span><textarea value={p.description ?? ""} onChange={(e) => setP({ ...p, description: e.target.value })} maxLength={512} rows={3} className="input" /></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label><span className="label">Address</span><input value={p.address ?? ""} onChange={(e) => setP({ ...p, address: e.target.value })} maxLength={256} className="input" /></label>
              <label><span className="label">Email</span><input type="email" value={p.email ?? ""} onChange={(e) => setP({ ...p, email: e.target.value })} className="input" /></label>
              <label><span className="label">Website</span><input value={p.website ?? ""} onChange={(e) => setP({ ...p, website: e.target.value })} className="input" placeholder="https://" /></label>
              <label><span className="label">Category</span><select value={p.vertical ?? "APPAREL"} onChange={(e) => setP({ ...p, vertical: e.target.value })} className="input"><option value="APPAREL">Clothing and apparel</option><option value="RETAIL">Shopping and retail</option><option value="BEAUTY">Beauty</option><option value="OTHER">Other</option></select></label>
            </div>
            <button disabled={pending} className="btn-brand"><Spin on={busy("profile")} icon={null} />{busy("profile") ? "Saving…" : "Save profile"}</button>
          </form>
        )}
      </section>

      <AutomationPanel automations={crm.settings.automations} rules={crm.settings.whatsapp.rules} templates={crm.templates} />
    </div>
  );
}

