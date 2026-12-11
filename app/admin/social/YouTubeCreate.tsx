"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Check, CloudUpload, Download, ExternalLink, FileText, Image as ImageIcon, ListOrdered, RefreshCw, Save, Sparkles, Type } from "lucide-react";
import { useApp } from "@/components/Providers";
import { cancelYtUpload, finishYtUpload, loadYtPlaylists, startYtUpload, makeYtChapters, saveYtDraft, saveYtFinal, saveYtThumb, writeYtScript, writeYtSeo } from "@/lib/crm/yt-actions";
import type { YtPlanItem } from "@/lib/types";
import { seoWarnings, shortWarnings, uploadProblems, YT_CATEGORIES, YT_CHUNK, YT_LANGS } from "@/lib/yt-core";
import { useRouter } from "next/navigation";
import { useAct } from "../_ui";
import { ago } from "../crm/ui-utils";
import type { HubData } from "./data";
import { Note } from "./WhatsAppPanels";

type Yt = HubData["yt"];
const dayLabel = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** Phase 4: everything a video needs before upload, step by step, for one calendar item. */
export function YtCreate({ y }: { y: Yt }) {
  // Uploaded videos stay here so the after-upload steps can finish.
  const videos = y.plan.filter((p) => p.type !== "community" && (p.status !== "done" || p.pack?.video));
  const today = new Date().toISOString().slice(0, 10);
  const [id, setId] = useState(() => (videos.find((v) => v.date >= today) ?? videos[0])?.id ?? "");
  const item = videos.find((v) => v.id === id);
  if (!videos.length) return <section className="card p-8 text-center text-sm text-zinc-500">No videos planned yet. Add a long video or Short in the Planner tab first.</section>;
  return (
    <div className="space-y-4">
      <section className="card p-4">
        <label className="block"><span className="label">Which video are you making?</span>
          <select value={id} onChange={(e) => setId(e.target.value)} className="input">
            {videos.map((v) => <option key={v.id} value={v.id}>{dayLabel(v.date)} · {v.type === "short" ? "Short" : "Long"} · {v.title}</option>)}
          </select>
        </label>
        {item?.idea && <p className="mt-2 text-xs text-zinc-500">{item.idea} · Goal: {item.goal}</p>}
      </section>
      {item && (
        // key: every step's form starts again from the saved values when another video is picked.
        <div key={item.id} className="space-y-4">
          <Script item={item} ai={y.ai} />
          {item.type === "long" && <Chapters item={item} ai={y.ai} />}
          <Seo item={item} ai={y.ai} />
          <Thumbnail item={item} photos={y.photos} />
          <Upload item={item} y={y} />
        </div>
      )}
    </div>
  );
}

function Step({ n, title, done, icon: Icon, children, action }: { n: number; title: string; done: boolean; icon: typeof FileText; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold ${done ? "bg-emerald-500 text-white" : "bg-zinc-100 dark:bg-zinc-800"}`}>{done ? <Check className="size-3.5" /> : n}</span>
        <h3 className="flex flex-1 items-center gap-2 font-semibold"><Icon className="size-4" />{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function AiButton({ ai, again, onClick, pending, label }: { ai: boolean; again: boolean; onClick: () => void; pending: boolean; label: string }) {
  if (!ai) return <span className="text-xs text-zinc-500">AI needs ANTHROPIC_API_KEY</span>;
  return <button type="button" disabled={pending} onClick={onClick} className="btn-ghost px-3 py-1.5 text-xs">{pending ? <RefreshCw className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}{again ? "Write again" : label}</button>;
}

function Script({ item, ai }: { item: YtPlanItem; ai: boolean }) {
  const { pending, act } = useAct();
  const saved = item.pack?.script ?? "";
  const [text, setText] = useState(saved);
  const [minutes, setMinutes] = useState(8);
  useEffect(() => setText(saved), [saved]);
  const write = () => (!text || confirm("Replace your script with a new one?")) && act(() => writeYtScript(item.id, minutes), "Script written");
  return (
    <Step n={1} title="Script" icon={FileText} done={!!saved}
      action={<>{item.type === "long" && <label className="flex items-center gap-1 text-xs">Minutes<input type="number" min={1} max={60} value={minutes} onChange={(e) => setMinutes(Math.max(1, Math.min(60, Number(e.target.value) || 8)))} className="input w-16 py-1 text-xs" /></label>}
        <AiButton ai={ai} again={!!saved} pending={pending} onClick={write} label="Write with AI" /></>}>
      <p className="text-xs text-zinc-500">{item.type === "short" ? "15–60 seconds: a hook in the first 2 seconds, quick beats, and an ending that loops back to the start." : "A strong first 15–30 seconds, an outline with times, moments that keep people watching, a call to action and the end screen."}</p>
      <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 8000))} rows={text ? 12 : 4} className="input font-mono text-xs" placeholder="Write your script here, or let the AI write a first draft." />
      {text !== saved && <SaveBar pending={pending} onSave={() => act(() => saveYtDraft(item.id, { script: text }), "Script saved")} onUndo={() => setText(saved)} />}
    </Step>
  );
}

function SaveBar({ pending, onSave, onUndo, label = "Save" }: { pending: boolean; onSave: () => void; onUndo: () => void; label?: string }) {
  return (
    <div className="flex items-center gap-2">
      <button type="button" disabled={pending} onClick={onSave} className="btn-brand px-4 py-2 text-sm"><Save className="size-4" />{label}</button>
      <button type="button" onClick={onUndo} className="btn-ghost px-3 py-2 text-sm">Undo</button>
      <span className="text-xs text-amber-700 dark:text-amber-400">Unsaved changes</span>
    </div>
  );
}

function Chapters({ item, ai }: { item: YtPlanItem; ai: boolean }) {
  const { pending, act } = useAct();
  const saved = (item.pack?.chapters ?? []).join("\n");
  const [transcript, setTranscript] = useState(item.pack?.transcript ?? "");
  const [lines, setLines] = useState(saved);
  useEffect(() => setLines(saved), [saved]);
  return (
    <Step n={2} title="Chapters" icon={ListOrdered} done={!!saved}>
      <p className="text-xs text-zinc-500">After editing the video, paste its transcript with times: an .srt or .vtt file&apos;s text, or YouTube&apos;s transcript (lines like <code>1:20 text</code>). YouTube needs at least 3 chapters, the first at 0:00, each 10 seconds or longer.</p>
      <textarea value={transcript} onChange={(e) => setTranscript(e.target.value.slice(0, 50_000))} rows={4} className="input font-mono text-xs" placeholder={"00:00:01,000 --> 00:00:04,000\nHello friends…"} />
      <AiButton ai={ai} again={!!saved} pending={pending} onClick={() => act(() => makeYtChapters(item.id, transcript), "Chapters ready")} label="Make chapters with AI" />
      <label className="block"><span className="label">Chapters (one per line)</span>
        <textarea value={lines} onChange={(e) => setLines(e.target.value.slice(0, 5000))} rows={Math.max(3, lines.split("\n").length)} className="input font-mono text-xs" placeholder={"0:00 Intro\n1:10 Fabric close-up\n3:20 Size guide"} />
      </label>
      {lines !== saved && <SaveBar pending={pending} onSave={() => act(() => saveYtDraft(item.id, { chapters: lines }), "Chapters saved")} onUndo={() => setLines(saved)} />}
    </Step>
  );
}

function Seo({ item, ai }: { item: YtPlanItem; ai: boolean }) {
  const { pending, act } = useAct();
  const seo = item.pack?.seo, fin = item.pack?.final;
  // The approved description already ends with chapters and hashtags; edit only the text part.
  const text = (fin?.description ?? seo?.description ?? "").split("\n\nChapters\n")[0].replace(/\n\n(#[\p{L}\p{N}_]+\s?)+$/u, "");
  const init = { title: fin?.title ?? seo?.titles[0] ?? item.title, description: text, tags: (fin?.tags ?? seo?.tags ?? []).join(", "), hashtags: (seo?.hashtags ?? []).join(" "), category: fin?.category ?? "26", language: fin?.language ?? "en" };
  const [f, setF] = useState(init);
  const key = `${seo?.at ?? 0}-${JSON.stringify(fin ?? {})}`;
  useEffect(() => setF(init), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: keyof typeof f, v: string) => setF({ ...f, [k]: v });
  const warnings = seoWarnings({ title: f.title, description: f.description, tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean), keyword: seo?.keyword });
  const dirty = JSON.stringify(f) !== JSON.stringify(init);
  return (
    <Step n={item.type === "long" ? 3 : 2} title="Title, description & tags" icon={Type} done={!!fin && !dirty}
      action={<AiButton ai={ai} again={!!seo} pending={pending} onClick={() => act(() => writeYtSeo(item.id), "Ideas ready")} label="Write with AI" />}>
      {seo && seo.titles.length > 1 && (
        <fieldset className="space-y-1"><legend className="label">Pick a title</legend>
          {seo.titles.map((t) => (
            <label key={t} className="flex items-center gap-2 text-sm"><input type="radio" name={`title-${item.id}`} checked={f.title === t} onChange={() => set("title", t)} />{t} <span className="text-xs text-zinc-500">({t.length})</span></label>
          ))}
        </fieldset>
      )}
      <label className="block"><span className="label">Title <span className="font-normal text-zinc-500">({f.title.length}/70 shows fully in search, 100 max)</span></span><input value={f.title} onChange={(e) => set("title", e.target.value.slice(0, 100))} className="input" /></label>
      <label className="block"><span className="label">Description <span className="font-normal text-zinc-500">· chapters and hashtags are added at the end for you</span></span><textarea value={f.description} onChange={(e) => set("description", e.target.value.slice(0, 4000))} rows={6} className="input" /></label>
      <div className="grid gap-2 sm:grid-cols-2">
        <label><span className="label">Tags, separated by commas</span><input value={f.tags} onChange={(e) => set("tags", e.target.value)} className="input" /></label>
        <label><span className="label">Hashtags (3–5)</span><input value={f.hashtags} onChange={(e) => set("hashtags", e.target.value)} className="input" placeholder="#kidswear #navratri" /></label>
        <label><span className="label">Category</span><select value={f.category} onChange={(e) => set("category", e.target.value)} className="input">{Object.entries(YT_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label><span className="label">Video language</span><select value={f.language} onChange={(e) => set("language", e.target.value)} className="input">{Object.entries(YT_LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      </div>
      {warnings.length > 0 ? <Note tone="warn"><ul className="list-disc pl-4">{warnings.map((w) => <li key={w}>{w}</li>)}</ul></Note> : <Note tone="ok">Looks good for search and follows YouTube&apos;s metadata rules.</Note>}
      {seo && seo.titles.length > 1 && <p className="text-[11px] text-zinc-500">Not sure which title or thumbnail works best? After upload, use YouTube Studio → <i>Test &amp; compare</i> to try up to 3 options with real viewers.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={pending || !f.title.trim() || (!dirty && !!fin)} onClick={() => act(() => saveYtFinal(item.id, f), "Approved for upload")} className="btn-brand px-4 py-2 text-sm"><Check className="size-4" />Approve for upload</button>
        {dirty && fin && <button type="button" onClick={() => setF(init)} className="btn-ghost px-3 py-2 text-sm">Undo</button>}
        <span className="text-xs text-zinc-500">{fin && !dirty ? "Approved. It will be used in the upload step." : dirty ? "Unsaved changes" : ""}</span>
      </div>
    </Step>
  );
}

const W = 1280, H = 720;

/** Thumbnail from the store's own photo + big readable text, drawn in the browser (1280×720 JPG, no extra libraries). */
function Thumbnail({ item, photos }: { item: YtPlanItem; photos: Yt["photos"] }) {
  const { toast } = useApp();
  const { pending, act } = useAct();
  const canvas = useRef<HTMLCanvasElement>(null);
  const ideas = item.pack?.seo?.thumbs ?? [];
  const [src, setSrc] = useState<string>("");
  const [text, setText] = useState(ideas[0]?.text ?? "");
  const [color, setColor] = useState("#e11d48");
  const [side, setSide] = useState<"left" | "right">("left");
  const [tainted, setTainted] = useState(false);

  useEffect(() => {
    const c = canvas.current?.getContext("2d");
    if (!c) return;
    const draw = (img?: HTMLImageElement) => {
      c.fillStyle = "#18181b";
      c.fillRect(0, 0, W, H);
      if (img) {
        const s = Math.max(W / img.width, H / img.height);
        c.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
      }
      // Dark fade behind the words so they stay readable on any photo.
      const g = c.createLinearGradient(side === "left" ? 0 : W, 0, side === "left" ? W * 0.75 : W * 0.25, 0);
      g.addColorStop(0, "rgba(0,0,0,0.85)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      const words = text.trim().toUpperCase().split(/\s+/).filter(Boolean);
      const lines: string[] = [];
      c.font = "900 128px system-ui, sans-serif";
      for (const w of words) {
        const last = lines[lines.length - 1];
        if (last && c.measureText(`${last} ${w}`).width < W * 0.52) lines[lines.length - 1] = `${last} ${w}`;
        else lines.push(w);
      }
      const size = lines.length > 3 ? 96 : 128;
      c.font = `900 ${size}px system-ui, sans-serif`;
      c.textAlign = side;
      c.textBaseline = "top";
      const x = side === "left" ? 64 : W - 64;
      let yy = (H - lines.length * size * 1.05) / 2;
      lines.slice(0, 4).forEach((l, i) => {
        c.lineWidth = 14;
        c.strokeStyle = "#000";
        c.strokeText(l, x, yy);
        c.fillStyle = i === 0 ? color : "#fff";
        c.fillText(l, x, yy);
        yy += size * 1.05;
      });
    };
    if (!src) return draw();
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => { draw(img); setTainted(false); };
    img.onerror = () => { draw(); toast("Could not load that photo. Try one from your device.", "err"); };
    img.src = src;
  }, [src, text, color, side, toast]);

  const blob = () => new Promise<Blob | null>((res) => {
    try { canvas.current!.toBlob(res, "image/jpeg", 0.9); } catch { setTainted(true); res(null); }
  });
  const save = async () => {
    const b = await blob();
    if (!b) return toast("This photo cannot be saved from the browser. Use a photo from your device.", "err");
    const fd = new FormData();
    fd.set("id", item.id);
    fd.set("file", new File([b], "thumbnail.jpg", { type: "image/jpeg" }));
    act(() => saveYtThumb(fd), "Thumbnail saved for upload");
  };
  const download = async () => {
    const b = await blob();
    if (!b) return toast("This photo cannot be saved from the browser. Use a photo from your device.", "err");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b);
    a.download = `thumbnail-${item.date}.jpg`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <Step n={item.type === "long" ? 4 : 3} title="Thumbnail" icon={ImageIcon} done={!!item.pack?.thumbUrl}>
      {ideas.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-3">
          {ideas.map((t, i) => (
            <button key={i} type="button" onClick={() => setText(t.text)} className={`rounded-xl border p-2.5 text-left text-xs transition ${text === t.text ? "border-zinc-900 dark:border-white" : "border-zinc-200 hover:border-zinc-400 dark:border-zinc-700"}`}>
              <b className="block text-sm">{t.text}</b>{t.scene}
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-3 lg:grid-cols-[1fr_16rem]">
        <canvas ref={canvas} width={W} height={H} className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700" aria-label="Thumbnail preview" />
        <div className="space-y-2">
          <label className="block"><span className="label">Big text (2–4 words)</span><input value={text} onChange={(e) => setText(e.target.value.slice(0, 40))} className="input" /></label>
          <div className="flex gap-2">
            <label className="flex-1"><span className="label">Colour</span><input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-10 w-full cursor-pointer rounded-lg" /></label>
            <label className="flex-1"><span className="label">Text side</span><select value={side} onChange={(e) => setSide(e.target.value as "left" | "right")} className="input"><option value="left">Left</option><option value="right">Right</option></select></label>
          </div>
          <label className="block"><span className="label">Your photo</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { const file = e.target.files?.[0]; if (file) setSrc(URL.createObjectURL(file)); }} className="block w-full text-xs" />
          </label>
        </div>
      </div>
      {photos.length > 0 && (
        <div>
          <p className="label">Or a product photo from your store</p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {photos.map((p) => (
              <button key={p.url} type="button" onClick={() => setSrc(p.url)} title={p.name} className={`shrink-0 overflow-hidden rounded-lg border-2 ${src === p.url ? "border-zinc-900 dark:border-white" : "border-transparent"}`}><Image src={p.url} alt={p.name} width={64} height={64} unoptimized className="size-16 object-cover" /></button>
            ))}
          </div>
        </div>
      )}
      {tainted && <Note tone="warn">This photo&apos;s server does not allow saving it from the browser. Pick a photo from your device.</Note>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={pending || !text.trim()} onClick={save} className="btn-brand px-4 py-2 text-sm"><Save className="size-4" />Save for upload</button>
        <button type="button" onClick={download} className="btn-ghost px-3 py-2 text-sm"><Download className="size-4" />Download</button>
        {item.pack?.thumbUrl && <span className="text-xs text-emerald-700 dark:text-emerald-400">Saved{item.pack.seo ? ` · ideas from ${ago(item.pack.seo.at)}` : ""}</span>}
      </div>
      <p className="text-[11px] text-zinc-500">Use only your own photos or ones you have the rights to. The words must match what is really in the video (YouTube removes misleading thumbnails).</p>
    </Step>
  );
}

type YesNo = "" | "yes" | "no";
const mb = (n: number) => `${(n / 1024 ** 2).toFixed(n < 1024 ** 3 ? 0 : 1)} MB`;

function YesNoField({ label, hint, value, onChange }: { label: string; hint: string; value: YesNo; onChange: (v: YesNo) => void }) {
  return (
    <fieldset className="rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
      <legend className="px-1 text-sm font-medium">{label}</legend>
      <p className="mb-2 text-xs text-zinc-500">{hint}</p>
      <div className="flex gap-4 text-sm">
        {(["yes", "no"] as const).map((v) => <label key={v} className="flex items-center gap-1.5"><input type="radio" checked={value === v} onChange={() => onChange(v)} />{v === "yes" ? "Yes" : "No"}</label>)}
      </div>
    </fieldset>
  );
}

/** Upload with a checklist. Bytes go browser → our server → YouTube in 4 MB pieces, so a dropped connection can continue. */
function Upload({ item, y }: { item: YtPlanItem; y: Yt }) {
  const { toast } = useApp();
  const router = useRouter();
  const { pending, act } = useAct();
  const v = item.pack?.video;
  const [file, setFile] = useState<File | null>(null);
  const [meta, setMeta] = useState({ seconds: 0, width: 0, height: 0 });
  const [kids, setKids] = useState<YesNo>(y.madeForKids === "ask" ? "" : y.madeForKids);
  const [synthetic, setSynthetic] = useState<YesNo>("");
  const [paid, setPaid] = useState<YesNo>("");
  const [privacy, setPrivacy] = useState("private");
  const [schedule, setSchedule] = useState("");
  const [notify, setNotify] = useState(true);
  const [playlists, setPlaylists] = useState<{ id: string; title: string }[] | null>(null);
  const [playlistId, setPlaylistId] = useState("");
  const [sent, setSent] = useState<number | null>(null);
  const [error, setError] = useState("");
  const stop = useRef(false);
  const [notes, setNotes] = useState<string[]>([]);

  const publishAt = schedule ? new Date(schedule).getTime() : undefined;
  const problems = uploadProblems({ approved: !!item.pack?.final, madeForKids: kids ? kids === "yes" : undefined, synthetic: synthetic ? synthetic === "yes" : undefined, paidPromotion: paid ? paid === "yes" : undefined, privacy, publishAt, size: file?.size ?? 0, type: file?.type ?? "" }, Date.now());
  const warnings = shortWarnings(item.type === "short" ? "short" : "long", meta);
  const cutOff = y.uploading?.itemId === item.id ? y.uploading : undefined;

  const pick = (f: File | undefined) => {
    setFile(f ?? null); setMeta({ seconds: 0, width: 0, height: 0 }); setError(""); setSent(null);
    if (!f) return;
    const el = document.createElement("video");
    el.preload = "metadata";
    el.onloadedmetadata = () => { setMeta({ seconds: el.duration, width: el.videoWidth, height: el.videoHeight }); URL.revokeObjectURL(el.src); };
    el.src = URL.createObjectURL(f);
  };

  const upload = async () => {
    if (!file) return;
    setError(""); stop.current = false; setSent(0);
    const r = await startYtUpload({ id: item.id, size: file.size, type: file.type, privacy, publishAt: publishAt ? new Date(publishAt).toISOString() : undefined, madeForKids: kids, synthetic, paidPromotion: paid, notify, playlistId: playlistId || undefined });
    if (!r.ok) { setSent(null); return setError(r.error); }
    if ("dryRun" in r.data) { setSent(null); toast("Practice mode: the upload was written in the activity log. Nothing was sent to YouTube."); return router.refresh(); }
    let next = r.data.next;
    while (!stop.current) {
      setSent(next);
      const res = await fetch(`/api/integrations/youtube/upload?start=${next}`, { method: "POST", body: file.slice(next, next + YT_CHUNK) }).catch(() => null);
      const j = (await res?.json().catch(() => null)) as { next?: number; videoId?: string; error?: string } | null;
      if (!res?.ok || !j) return setError(j?.error ?? "The connection dropped. Press Continue to carry on from where it stopped.");
      if (j.videoId) { setSent(null); setFile(null); toast("Uploaded to YouTube"); return router.refresh(); }
      next = j.next ?? next;
    }
    setSent(null);
  };

  if (v) {
    const a = item.pack?.after ?? {};
    const steps = [item.pack?.thumbUrl && ["Thumbnail", a.thumb], v.playlistId && ["Playlist", a.playlist], item.pack?.transcript?.includes("-->") && ["Captions", a.captions]].filter(Boolean) as [string, boolean | undefined][];
    const left = steps.filter(([, d]) => !d).length;
    return (
      <Step n={item.type === "long" ? 5 : 4} title="Upload" icon={CloudUpload} done={!left}>
        <Note tone="ok">On YouTube as <b>{v.publishAt ? `private, goes public ${new Date(v.publishAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}` : v.privacy}</b> · uploaded {ago(v.at)} by {v.by}.{" "}
          <a href={`https://studio.youtube.com/video/${v.id}/edit`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium underline">Open in YouTube Studio<ExternalLink className="size-3" /></a>
        </Note>
        {steps.length > 0 && (
          <ul className="space-y-1 text-sm">{steps.map(([n, d]) => <li key={n} className="flex items-center gap-2">{d ? <Check className="size-4 text-emerald-600" /> : <span className="size-4 rounded-full border border-zinc-400" />}{n}</li>)}</ul>
        )}
        {notes.map((n) => <Note key={n} tone="warn">{n}</Note>)}
        {left > 0 && <button type="button" disabled={pending} onClick={() => act(() => finishYtUpload(item.id), undefined, (d) => setNotes(d.notes))} className="btn-brand px-4 py-2 text-sm">{pending ? <RefreshCw className="size-4 animate-spin" /> : <Check className="size-4" />}Finish: {steps.filter(([, d]) => !d).map(([n]) => n.toLowerCase()).join(", ")}</button>}
      </Step>
    );
  }

  const busy = sent !== null && !error;
  return (
    <Step n={item.type === "long" ? 5 : 4} title="Upload" icon={CloudUpload} done={false}>
      {!y.canUpload && <Note tone="warn" action={<a href="/api/integrations/youtube/connect?add=upload" className="btn-ghost px-3 py-1.5 text-xs">Allow</a>}>Allow &quot;Upload videos&quot; for this channel first.</Note>}
      {y.mode !== "live" && <Note>{y.mode === "paused" ? "YouTube is paused: uploads are blocked." : "Practice mode: pressing Upload only writes it in the activity log. Switch to Live to really upload."}</Note>}
      {cutOff && !file && <Note tone="warn">An upload of {mb(cutOff.size)} was cut off {ago(cutOff.at)}. Pick the same file and press Upload to continue from where it stopped.</Note>}
      <label className="block"><span className="label">Video file</span>
        <input type="file" accept="video/*" disabled={busy} onChange={(e) => pick(e.target.files?.[0])} className="block w-full text-sm" />
      </label>
      {file && <p className="text-xs text-zinc-500">{file.name} · {mb(file.size)}{meta.seconds ? ` · ${Math.round(meta.seconds)} s · ${meta.width}×${meta.height}` : ""}</p>}
      {warnings.map((w) => <Note key={w} tone="warn">{w}</Note>)}
      <div className="grid gap-2 sm:grid-cols-3">
        <YesNoField label="Made for kids?" hint="Is it made mainly for children? This is the law (COPPA); we never guess it." value={kids} onChange={setKids} />
        <YesNoField label="Realistic AI content?" hint="AI-made or altered people, places or events that look real." value={synthetic} onChange={setSynthetic} />
        <YesNoField label="Paid promotion?" hint="Did someone pay or give free products to be shown?" value={paid} onChange={setPaid} />
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <label><span className="label">Who can see it</span>
          <select value={privacy} onChange={(e) => { setPrivacy(e.target.value); if (e.target.value !== "private") setSchedule(""); }} className="input">
            <option value="private">Private (only you)</option><option value="unlisted">Unlisted (anyone with the link)</option><option value="public">Public now</option>
          </select>
        </label>
        <label><span className="label">Publish later (optional)</span><input type="datetime-local" value={schedule} disabled={privacy !== "private"} onChange={(e) => setSchedule(e.target.value)} className="input" /></label>
        <label><span className="label">Playlist (optional)</span>
          {playlists ? (
            <select value={playlistId} onChange={(e) => setPlaylistId(e.target.value)} className="input"><option value="">None</option>{playlists.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select>
          ) : <button type="button" disabled={pending} onClick={() => act(() => loadYtPlaylists(), undefined, (d) => setPlaylists(d.playlists))} className="btn-ghost w-full px-3 py-2 text-sm">Load playlists</button>}
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />Tell subscribers when it goes public</label>
      {problems.length > 0 && <Note tone="warn"><ul className="list-disc pl-4">{problems.map((p) => <li key={p}>{p}</li>)}</ul></Note>}
      {sent !== null && file && (
        <div>
          <div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800" role="progressbar" aria-valuenow={Math.round((sent / file.size) * 100)} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-red-600 transition-all" style={{ width: `${(sent / file.size) * 100}%` }} /></div>
          <p className="mt-1 text-xs text-zinc-500">{mb(sent)} of {mb(file.size)} sent · keep this page open</p>
        </div>
      )}
      {error && <Note tone="error">{error}</Note>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || problems.length > 0 || !y.canUpload || y.mode === "paused"} onClick={upload} className="btn-brand px-4 py-2 text-sm"><CloudUpload className="size-4" />{error ? "Continue" : privacy === "public" && !schedule ? "Upload and publish" : "Upload"}</button>
        {busy && <button type="button" onClick={() => { stop.current = true; }} className="btn-ghost px-3 py-2 text-sm">Pause</button>}
        {(cutOff || error) && !busy && <button type="button" disabled={pending} onClick={() => confirm("Forget the unfinished upload? You will need to send the whole file again.") && act(() => cancelYtUpload(), "Upload cancelled", () => { setError(""); setSent(null); })} className="btn-ghost px-3 py-2 text-sm">Cancel upload</button>}
      </div>
      <p className="text-[11px] text-zinc-500">Uploads one video (YouTube allows about 100 a day). Nothing goes public unless you choose Public or a publish time.</p>
    </Step>
  );
}
