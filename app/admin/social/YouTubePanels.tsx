"use client";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CalendarDays, ChartColumn, Check, Clapperboard, MessageSquare, ClipboardCheck, Copy, ExternalLink, Gauge, KeyRound, LogOut, RefreshCw, Settings, ShieldCheck, Sparkles, Upload } from "lucide-react";
import { useApp } from "@/components/Providers";
import { disconnectYt, refreshYtChannel, runYtAudit, saveYtChannelText, saveYtDefaults, setYtMode, ytAuditAdvice } from "@/lib/crm/yt-actions";
import { formatKeywords, hasScopes, parseKeywords, YT_BUCKET_LIMIT, YT_DAILY_UNITS, type AuditVideoRow, type YtFeature } from "@/lib/yt-core";
import { useAct } from "../_ui";
import { ago } from "../crm/ui-utils";
import { BrandIcon } from "./BrandIcon";
import type { HubData } from "./data";
import { Note } from "./WhatsAppPanels";
import { YtCreate } from "./YouTubeCreate";
import { YtAnalyticsPanel, YtComments } from "./YouTubeEngage";
import { YtPlanner } from "./YouTubePlanner";

type Yt = HubData["yt"];
const num = (v?: number) => (v === undefined ? "—" : v.toLocaleString("en-IN"));

const MESSAGES: Record<string, ["ok" | "warn" | "error", string]> = {
  connected: ["ok", "YouTube channel connected. It starts in Practice mode: nothing changes on YouTube until you go Live."],
  cancelled: ["warn", "Google sign-in was cancelled. Nothing was connected."],
  failed: ["error", "Could not connect to Google. Try again."],
  not_configured: ["error", "Google keys are missing on the server. Follow the steps below first."],
};

/** The YouTube tab: connect the store's channel, then the safety controls every later feature goes through. */
export function YouTube({ hub }: { hub: HubData }) {
  const y = hub.yt;
  const msg = MESSAGES[useSearchParams().get("yt") ?? ""];
  return (
    <div className="space-y-4">
      {msg && !(y.error && msg[0] === "error") && <Note tone={msg[0]}>{msg[1]}</Note>}
      {y.error && <Note tone="error">{y.error}</Note>}
      {y.connected ? <Connected y={y} globalPaused={hub.agent.paused || hub.envPaused} /> : <Setup y={y} />}
    </div>
  );
}

function Setup({ y }: { y: Yt }) {
  const { toast } = useApp();
  const ready = y.ready.clientId && y.ready.clientSecret && y.ready.tokenKey;
  // Without APP_URL the server only knows the path; the browser knows the real address.
  const [callback, setCallback] = useState(y.callbackUrl);
  useEffect(() => { if (callback.startsWith("/")) setCallback(location.origin + callback); }, [callback]);
  const copy = () => navigator.clipboard.writeText(callback).then(() => toast("Copied"), () => toast("Copy it by hand", "err"));
  const steps: [string, React.ReactNode, boolean?][] = [
    ["Create a Google Cloud project", <>Open <a className="underline" href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noreferrer">Google Cloud console</a> and make a project for your store (or use the one for Google sign-in).</>],
    ["Turn on two APIs", <>In <i>APIs &amp; Services → Library</i>, enable <b>YouTube Data API v3</b> and <b>YouTube Analytics API</b>.</>],
    ["OAuth consent screen", <>Choose <i>External</i>, add your store name, support email and the link to your privacy policy. While it is in <i>Testing</i>, add your own Gmail under <i>Test users</i>.</>],
    ["Create the OAuth client", <>Credentials → Create credentials → OAuth client ID → <i>Web application</i>. Add this as an authorised redirect URI:</>],
    ["Put the keys on the server", <>Set <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> in Render → Environment (same keys as Google sign-in), and a long random <code>SESSION_SECRET</code>. Redeploy.</>, ready],
  ];
  return (
    <section className="card space-y-4 p-5">
      <div className="flex items-center gap-3">
        <BrandIcon id="youtube" className="size-11" />
        <div>
          <h2 className="font-semibold">Connect your YouTube channel</h2>
          <p className="text-sm text-zinc-500">Uses Google&apos;s official YouTube API only. You can remove access any time.</p>
        </div>
      </div>
      <ol className="space-y-3">
        {steps.map(([title, body, ok], i) => (
          <li key={title} className="flex gap-3 text-sm">
            <span className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold ${ok ? "bg-emerald-500 text-white" : "bg-zinc-100 dark:bg-zinc-800"}`}>{ok ? <Check className="size-3.5" /> : i + 1}</span>
            <div className="min-w-0 flex-1">
              <b>{title}</b>
              <p className="text-zinc-600 dark:text-zinc-400">{body}</p>
              {i === 3 && (
                <div className="mt-1.5 flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded-lg bg-zinc-100 px-2 py-1.5 text-xs dark:bg-zinc-800">{callback}</code>
                  <button type="button" onClick={copy} className="btn-ghost px-2 py-1.5 text-xs"><Copy className="size-3.5" />Copy</button>
                </div>
              )}
              {i === 4 && !ready && (
                <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                  Missing on the server: {[!y.ready.clientId && "GOOGLE_CLIENT_ID", !y.ready.clientSecret && "GOOGLE_CLIENT_SECRET", !y.ready.tokenKey && "SESSION_SECRET"].filter(Boolean).join(", ")}
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
      {/* A plain link: this starts a full-page Google sign-in, not an app page. */}
      <a href={ready ? "/api/integrations/youtube/connect" : undefined} aria-disabled={!ready} className={`btn-brand w-full justify-center sm:w-auto ${ready ? "" : "pointer-events-none opacity-50"}`}>
        <BrandIcon id="youtube" className="size-5" />Connect with Google
      </a>
      <p className="text-xs text-zinc-500">We first ask only to <b>read</b> your channel and its analytics. Upload and comment access are asked for later, only when you turn those on. The channel starts in Practice mode.</p>
    </section>
  );
}

const MODES = [
  ["practice", "Practice", "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300", "Uploads, edits and replies are only written in the log below. Nothing changes on YouTube."],
  ["live", "Live", "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300", "Approved changes are really made on YouTube. New videos are still private or scheduled until you approve them."],
  ["paused", "Paused", "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300", "Nothing is changed on YouTube. Reading numbers still works."],
] as const;

const FEATURES: [YtFeature, string, string][] = [
  ["read", "Read channel & analytics", "Channel details, videos, playlists, views and watch time."],
  ["upload", "Upload videos", "Needed for uploads, thumbnails and captions."],
  ["manage", "Manage comments & edit videos", "Reply to and hide comments, edit titles, playlists."],
  ["revenue", "Revenue numbers", "Only if your channel earns money on YouTube."],
];

function Connected({ y, globalPaused }: { y: Yt; globalPaused: boolean }) {
  const { pending, act } = useAct();
  const c = y.channel;
  const mode = globalPaused ? "paused" : y.mode;
  const [tab, setTab] = useState<"audit" | "planner" | "create" | "comments" | "analytics" | "settings">("audit");
  const [kids, setKids] = useState(y.madeForKids);
  const [autoPublish, setAutoPublish] = useState(y.autoPublish);
  const dirty = kids !== y.madeForKids || autoPublish !== y.autoPublish;
  const pick = (m: (typeof MODES)[number][0]) => {
    if (m === y.mode) return;
    if (m === "live" && !confirm("Go live? Approved uploads and changes will really be made on your YouTube channel.")) return;
    act(() => setYtMode(m), m === "live" ? "YouTube is live" : m === "paused" ? "YouTube is paused" : "Practice mode is on");
  };
  const bars: [string, number, number][] = [
    ["API units", y.quota.units, YT_DAILY_UNITS],
    ["Uploads", y.quota.uploads, YT_BUCKET_LIMIT],
    ["Searches", y.quota.searches, YT_BUCKET_LIMIT],
  ];

  return (
    <>
      <section className="card flex flex-wrap items-center gap-3 p-4">
        {c?.thumb ? <Image src={c.thumb} alt="" width={48} height={48} unoptimized className="size-12 rounded-full" /> : <BrandIcon id="youtube" className="size-12" />}
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">{c?.title || "Your channel"}</h2>
          <p className="truncate text-xs text-zinc-500">{c?.handle}{c ? ` · updated ${ago(c.fetchedAt)}` : ""}{y.connectedBy ? ` · connected by ${y.connectedBy}` : ""}</p>
        </div>
        <button type="button" disabled={pending} onClick={() => act(() => refreshYtChannel(), "Channel updated")} className="btn-ghost px-3 py-1.5 text-xs"><RefreshCw className={`size-3.5 ${pending ? "animate-spin" : ""}`} />Update</button>
        {c && <a href={`https://www.youtube.com/channel/${c.id}`} target="_blank" rel="noreferrer" className="btn-ghost px-3 py-1.5 text-xs"><ExternalLink className="size-3.5" />Open</a>}
        <div className="grid w-full grid-cols-3 gap-2">
          {([["Subscribers", c?.hiddenSubscribers ? "Hidden" : num(c?.subscribers)], ["Videos", num(c?.videos)], ["Views", num(c?.views)]] as const).map(([l, v]) => (
            <div key={l} className="rounded-xl bg-zinc-50 p-2.5 dark:bg-zinc-800/50"><p className="text-[11px] text-zinc-500">{l}</p><p className="font-semibold tabular-nums">{v}</p></div>
          ))}
        </div>
      </section>

      <section className="card flex flex-wrap items-center gap-x-3 gap-y-2 p-3">
        <div role="group" aria-label="YouTube mode" className="inline-flex rounded-xl bg-zinc-100 p-1 dark:bg-zinc-800">
          {MODES.map(([id, label, tone]) => (
            <button key={id} type="button" disabled={pending || globalPaused} aria-pressed={mode === id} onClick={() => pick(id)}
              className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${mode === id ? tone : "text-zinc-500 hover:text-zinc-900 dark:hover:text-white"}`}>
              {mode === id && <ShieldCheck className="size-3.5" />}{label}
            </button>
          ))}
        </div>
        <p className="min-w-0 flex-1 basis-56 text-xs text-zinc-600 dark:text-zinc-400">
          {globalPaused ? "Paused for every channel (kill switch in Instagram settings, or AGENT_PAUSED=true on the server)." : MODES.find(([id]) => id === mode)![3]}
        </p>
      </section>

      <div role="tablist" aria-label="YouTube" className="grid grid-cols-3 gap-1 rounded-2xl sm:grid-cols-6 border border-zinc-200 bg-white p-1 sm:inline-grid dark:border-zinc-800 dark:bg-zinc-900">
        {([["audit", "Audit", ClipboardCheck], ["planner", "Planner", CalendarDays], ["create", "Create", Clapperboard], ["comments", "Comments", MessageSquare], ["analytics", "Analytics", ChartColumn], ["settings", "Settings", Settings]] as const).map(([id, label, Icon]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-2 text-[11px] font-medium transition sm:flex-row sm:gap-1.5 sm:px-4 sm:text-sm ${tab === id ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"}`}>
            <Icon className="size-4" />{label}
          </button>
        ))}
      </div>

      {tab === "audit" && <Audit y={y} />}
      {tab === "planner" && <YtPlanner y={y} />}
      {tab === "create" && <YtCreate y={y} />}
      {tab === "comments" && <YtComments y={y} />}
      {tab === "analytics" && <YtAnalyticsPanel y={y} />}
      {tab === "settings" && (<>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card space-y-3 p-4">
          <h3 className="flex items-center gap-2 font-semibold"><Gauge className="size-4" />Today&apos;s YouTube quota</h3>
          {bars.map(([label, used, max]) => {
            const pct = Math.min(100, Math.round((used / max) * 100));
            return (
              <div key={label}>
                <div className="flex justify-between text-xs"><span>{label}</span><span className="tabular-nums text-zinc-500">{used.toLocaleString("en-IN")} / {max.toLocaleString("en-IN")}</span></div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                  <div className={`h-full rounded-full ${pct >= 85 ? "bg-rose-500" : pct >= 60 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
          <p className="text-xs text-zinc-500">Resets at midnight US Pacific time (about 1 pm India time). Automatic jobs stop early so you always have some left.</p>
        </section>

        <section className="card space-y-3 p-4">
          <h3 className="flex items-center gap-2 font-semibold"><KeyRound className="size-4" />Permissions</h3>
          <ul className="space-y-2">
            {FEATURES.map(([f, label, hint]) => {
              const ok = hasScopes(y.scopes, f);
              return (
                <li key={f} className="flex items-center gap-2 text-sm">
                  <span className={`grid size-5 shrink-0 place-items-center rounded-full ${ok ? "bg-emerald-500 text-white" : "bg-zinc-100 dark:bg-zinc-800"}`}>{ok && <Check className="size-3" />}</span>
                  <span className="min-w-0 flex-1"><b className="block text-sm font-medium">{label}</b><span className="text-xs text-zinc-500">{hint}</span></span>
                  {!ok && <a href={`/api/integrations/youtube/connect?add=${f}`} className="btn-ghost px-2 py-1 text-xs">Allow</a>}
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-zinc-500">Only ask for what you use. You can also remove access in your Google account any time.</p>
        </section>
      </div>

      <section className="card space-y-3 p-4">
        <h3 className="flex items-center gap-2 font-semibold"><Upload className="size-4" />Upload rules</h3>
        <label className="block max-w-sm"><span className="label">Are your videos made for kids? (required by law, COPPA)</span>
          <select value={kids} onChange={(e) => setKids(e.target.value as Yt["madeForKids"])} className="input">
            <option value="ask">Ask me on every upload</option>
            <option value="no">No, not made for kids</option>
            <option value="yes">Yes, made for kids</option>
          </select>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={autoPublish} onChange={(e) => setAutoPublish(e.target.checked)} className="mt-1" />
          <span><b className="font-medium">Publish without my approval</b><span className="block text-xs text-zinc-500">Off is safer: every video waits as private or scheduled until you approve it.</span></span>
        </label>
        <div className="flex items-center gap-2">
          <button type="button" disabled={!dirty || pending} onClick={() => act(() => saveYtDefaults({ madeForKids: kids, autoPublish }), "Upload rules saved")} className="btn-brand px-4 py-2 text-sm">Save</button>
          {dirty ? <span className="text-xs text-amber-700 dark:text-amber-400">Unsaved changes</span> : <span className="text-xs text-zinc-500">All saved</span>}
        </div>
      </section>

      <section className="card p-4">
        <h3 className="mb-2 font-semibold">Activity log</h3>
        {y.audit.length === 0 ? <p className="py-4 text-center text-sm text-zinc-500">Nothing yet. Every change to your channel will be listed here.</p> : (
          <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
            {y.audit.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline gap-x-2 py-2">
                <span className="font-medium">{a.action}</span>
                {a.mode !== "live" && <span className="badge bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">{a.mode === "dry-run" ? "practice" : "stopped"}</span>}
                <span className="text-xs text-zinc-500">{a.actor} · {ago(a.at)}</span>
                {a.detail && <span className="w-full truncate text-xs text-zinc-500">{a.detail}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card flex flex-wrap items-center gap-3 p-4">
        <p className="min-w-0 flex-1 text-sm"><b>Disconnect YouTube</b><span className="block text-xs text-zinc-500">Removes our access in Google and deletes every YouTube detail this store keeps. The activity log stays.</span></p>
        <button type="button" disabled={pending} onClick={() => confirm("Disconnect YouTube and delete its data here? Your videos on YouTube are not touched.") && act(() => disconnectYt(), "YouTube disconnected")} className="btn-ghost px-3 py-2 text-sm text-rose-600"><LogOut className="size-4" />Disconnect</button>
      </section>
      </>)}
    </>
  );
}

const PRIORITY = {
  high: ["Fix first", "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300"],
  medium: ["Soon", "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"],
  low: ["Nice to have", "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"],
} as const;

/** What to improve on the channel: code checks first (always true), AI advice on top, then the approved description update. */
function Audit({ y }: { y: Yt }) {
  const { pending, act } = useAct();
  const la = y.lastAudit;
  const run = () => act(() => runYtAudit(), "Audit finished");
  if (!la) {
    return (
      <section className="card space-y-3 p-8 text-center">
        <ClipboardCheck className="mx-auto size-10 text-zinc-400" />
        <p className="font-semibold">Check your channel</p>
        <p className="mx-auto max-w-md text-sm text-zinc-500">Reads your channel settings, playlists and last 50 videos, then lists what to fix first. Nothing on YouTube is changed. Uses about 4 of today&apos;s 10,000 quota units.</p>
        <button type="button" disabled={pending} onClick={run} className="btn-brand inline-flex">{pending ? <RefreshCw className="size-4 animate-spin" /> : <ClipboardCheck className="size-4" />}Run audit</button>
      </section>
    );
  }
  const r = la.result, s = r.stats;
  const tone = r.score >= 80 ? "text-emerald-600" : r.score >= 50 ? "text-amber-600" : "text-rose-600";
  const stat: [string, string][] = [
    ["Videos checked", String(s.videos)], ["Long / Shorts", `${s.long} / ${s.shorts}`], ["Uploads a month", s.perMonth === null ? "—" : String(s.perMonth)],
    ["Last upload", s.lastUploadDays === null ? "—" : s.lastUploadDays === 0 ? "Today" : `${s.lastUploadDays} days ago`], ["Captions", s.captionsPct === null ? "—" : `${s.captionsPct}%`],
    ["Chapters", s.chaptersPct === null ? "—" : `${s.chaptersPct}%`], ["Typical views", num(s.medianViews ?? undefined)],
  ];
  return (
    <div className="space-y-4">
      <section className="card space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="text-center"><p className={`text-4xl font-bold tabular-nums ${tone}`}>{r.score}</p><p className="text-[11px] text-zinc-500">out of 100</p></div>
          <div className="min-w-0 flex-1"><h3 className="font-semibold">Channel health</h3><p className="text-xs text-zinc-500">Checked {ago(la.at)} · {r.findings.length} things to improve. Deleted after 30 days unless you check again (YouTube rule).</p></div>
          <button type="button" disabled={pending} onClick={run} className="btn-ghost px-3 py-1.5 text-xs"><RefreshCw className={`size-3.5 ${pending ? "animate-spin" : ""}`} />Check again</button>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {stat.map(([l, v]) => <div key={l} className="rounded-xl bg-zinc-50 p-2.5 dark:bg-zinc-800/50"><p className="text-[11px] text-zinc-500">{l}</p><p className="font-semibold tabular-nums">{v}</p></div>)}
        </div>
        <p className="text-[11px] text-zinc-500">YouTube does not mark Shorts in its data, so videos of 3 minutes or less are counted as Shorts.</p>
      </section>

      <section className="card p-4">
        <h3 className="mb-2 font-semibold">What to fix</h3>
        {r.findings.length === 0 ? <Note tone="ok">Nothing to fix. Your channel follows the basics well.</Note> : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {r.findings.map((f, i) => (
              <li key={i} className="flex flex-wrap items-start gap-2 py-2.5 text-sm">
                <span className={`badge shrink-0 ${PRIORITY[f.priority][1]}`}>{PRIORITY[f.priority][0]}</span>
                <span className="min-w-0 flex-1"><b className="font-medium">{f.area}:</b> {f.text}
                  {f.videos && <details className="mt-1 text-xs text-zinc-500"><summary className="cursor-pointer">Which videos</summary><ul className="mt-1 list-disc pl-4">{f.videos.map((t) => <li key={t}>{t}</li>)}</ul></details>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card space-y-2 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex flex-1 items-center gap-2 font-semibold"><Sparkles className="size-4" />AI advice</h3>
          {y.ai && <button type="button" disabled={pending} onClick={() => act(() => ytAuditAdvice(), "AI advice ready")} className="btn-ghost px-3 py-1.5 text-xs"><Sparkles className="size-3.5" />{la.ai ? "Ask again" : "Get AI advice"}</button>}
        </div>
        {!y.ai ? <Note tone="info">Add ANTHROPIC_API_KEY on the server to get AI advice. The checks above work without it.</Note>
          : !la.ai ? <p className="text-sm text-zinc-500">Get a short summary, extra ideas and a draft channel description. The AI only sees the numbers above.</p> : (
            <>
              <p className="text-sm">{la.ai.summary}</p>
              {la.ai.todo.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm">{la.ai.todo.map((t) => <li key={t}>{t}</li>)}</ul>}
              <p className="text-[11px] text-zinc-500">Written {ago(la.ai.at)}. Every number was checked against your data.</p>
            </>
          )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <VideoList title="Doing best" rows={r.top} empty="Videos need to be at least a week old to be ranked." />
        <VideoList title="Doing worst" rows={r.bottom} empty="Not enough videos to compare yet." />
      </div>

      <ChannelText y={y} />
    </div>
  );
}

function VideoList({ title, rows, empty }: { title: string; rows: AuditVideoRow[]; empty: string }) {
  return (
    <section className="card p-4">
      <h3 className="mb-1 font-semibold">{title}</h3>
      <p className="mb-2 text-[11px] text-zinc-500">By views per day since upload.</p>
      {rows.length === 0 ? <p className="py-4 text-center text-sm text-zinc-500">{empty}</p> : (
        <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
          {rows.map((v) => (
            <li key={v.id} className="flex items-center gap-2 py-2">
              <a href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate hover:underline">{v.title}</a>
              {v.short && <span className="badge bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">Short</span>}
              <span className="shrink-0 text-right text-xs tabular-nums text-zinc-500">{num(v.views)} views<br />{v.perDay}/day</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Channel description and keywords: the owner edits or takes the AI draft, then approves sending it to YouTube. */
function ChannelText({ y }: { y: Yt }) {
  const { pending, act } = useAct();
  const b = y.lastAudit!.branding;
  const saved = { description: b.description ?? "", keywords: parseKeywords(b.keywords ?? "").join(", ") };
  const [desc, setDesc] = useState(saved.description);
  const [keys, setKeys] = useState(saved.keywords);
  const dirty = desc !== saved.description || keys !== saved.keywords;
  const keyLen = formatKeywords(keys.split(",")).length;
  const ai = y.lastAudit!.ai;
  const send = () => {
    const what = y.mode === "live" ? "This changes your channel description and keywords on YouTube now." : "Practice mode: this is only written in the activity log, YouTube is not changed.";
    if (confirm(`${what} Continue?`)) act(() => saveYtChannelText({ description: desc, keywords: keys }), y.mode === "live" ? "Channel updated on YouTube" : "Noted in the activity log (Practice mode)");
  };
  return (
    <section className="card space-y-3 p-4">
      <h3 className="font-semibold">Channel description &amp; keywords</h3>
      {ai && (desc !== ai.description || keys !== ai.keywords.join(", ")) && (
        <Note tone="info" action={<button type="button" onClick={() => { setDesc(ai.description); setKeys(ai.keywords.join(", ")); }} className="btn-ghost px-3 py-1 text-xs">Use AI draft</button>}>
          The AI wrote a new description and keywords. Read them before you send.
        </Note>
      )}
      <label className="block"><span className="label">Description <span className="font-normal text-zinc-500">({desc.length}/1000) · the first two lines show in search</span></span>
        <textarea value={desc} onChange={(e) => setDesc(e.target.value.slice(0, 1000))} rows={6} className="input" />
      </label>
      <label className="block"><span className="label">Keywords, separated by commas <span className="font-normal text-zinc-500">({keyLen}/500)</span></span>
        <input value={keys} onChange={(e) => setKeys(e.target.value)} className="input" placeholder="kurti, kids ethnic wear, Ahmedabad" />
      </label>
      {!y.canEdit && <Note tone="warn" action={<a href="/api/integrations/youtube/connect?add=manage" className="btn-ghost px-3 py-1 text-xs">Allow</a>}>To change the channel, allow &quot;Manage comments &amp; edit videos&quot;.</Note>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={!dirty || pending || !y.canEdit || desc.trim().length < 30 || keyLen > 500} onClick={send} className="btn-brand px-4 py-2 text-sm">{y.mode === "live" ? "Update on YouTube" : "Send (practice)"}</button>
        {dirty && <button type="button" onClick={() => { setDesc(saved.description); setKeys(saved.keywords); }} className="btn-ghost px-3 py-2 text-sm">Undo</button>}
        <span className="text-xs text-zinc-500">{dirty ? "Unsaved changes" : "Same as on YouTube"}</span>
      </div>
      <p className="text-[11px] text-zinc-500">Banner, profile picture, channel name and links are changed in YouTube Studio. Your country, language and trailer are kept as they are.</p>
    </section>
  );
}
