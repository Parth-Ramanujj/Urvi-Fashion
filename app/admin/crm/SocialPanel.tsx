"use client";
import { useRef, useState } from "react";
import { Calendar, Check, CircleDashed, Clapperboard, Clock, Image as ImageIcon, ImagePlus, Images, Pencil, Plus, Send, Sparkles, Trash2, Upload, Wand2, X } from "lucide-react";
import { Modal } from "@/components/ui";
import { useApp } from "@/components/Providers";
import { generateCaptions } from "@/lib/crm/agent-actions";
import { approveSocialPost, publishSocialPost, removeSocialPost, removeSocialRule, saveSocialRule, toggleSocialRule, uploadPostMedia } from "@/lib/crm/social-actions";
import { needsPartnershipLabel, nextSlot } from "@/lib/ig-core";
import { useAct } from "../_ui";
import { Planner } from "../social/Planner";
import type { CrmData, CrmPost, CrmProduct, CrmRule } from "./types";
import { ago } from "./ui-utils";

type Platform = "instagram" | "facebook";
/** What the composer needs to know about the agent. */
export interface Studio { ai: boolean; requireApproval: boolean; bestHour: number | null; events: string }
/** Opens the composer: edit a saved post, or start from a planner idea. */
type Seed = { post?: CrmPost; topic?: string; when?: string };

const TYPE_LABEL = { IMAGE: "Post", CAROUSEL: "Carousel", REELS: "Reel", STORIES: "Story" } as const;
const POST_TONE: Record<CrmPost["status"], string> = {
  published: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  failed: "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300",
  pending: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  scheduled: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300",
  publishing: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300",
  draft: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
};
const POST_STATUS: Record<CrmPost["status"], string> = { published: "Published", failed: "Failed", pending: "Needs approval", scheduled: "Scheduled", publishing: "Publishing…", draft: "Draft" };
const RESULT: Record<string, string> = {
  published: "Published!",
  processing: "Instagram is preparing the video. It goes live in a minute or two.",
  "dry-run": "Practice mode is on: saved as a draft, not published.",
  pending: "Sent for approval",
  scheduled: "Post scheduled",
  draft: "Draft saved",
};

/** Posts (create, approve, schedule), the content planner and the auto-reply rules of one platform. */
export function SocialPanel({ data, platform, studio }: { data: CrmData; platform: Platform; studio: Studio }) {
  const [openRule, setOpenRule] = useState<CrmRule | "new" | null>(null);
  const [seed, setSeed] = useState<Seed | null>(null);
  const { pending, act } = useAct();
  const { toast } = useApp();
  const name = platform === "instagram" ? "Instagram" : "Facebook";
  const rules = data.rules.filter((r) => r.platform === "all" || r.platform === platform);
  const posts = data.posts.filter((p) => p.platform === platform);

  return (
    <div className="space-y-8">
      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">{name} posts</h2>
            <p className="text-xs text-zinc-500">{studio.requireApproval ? "Every post waits for your approval before it is published." : "Publish now, schedule for later, or save a draft."}</p>
          </div>
          <button onClick={() => setSeed({})} className="btn-brand px-3 py-1.5 text-xs"><Plus className="size-3.5" />Create post</button>
        </div>
        {posts.length === 0 ? <p className="card p-6 text-center text-sm text-zinc-500">No posts yet. Press &ldquo;Create post&rdquo; to make your first one.</p> : (
          <div className="card divide-y divide-zinc-100 dark:divide-zinc-800">
            {posts.slice(0, 30).map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
                <span className="badge bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">{TYPE_LABEL[p.mediaType ?? "IMAGE"]}</span>
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate text-zinc-700 dark:text-zinc-300">{p.caption || "(no caption)"}</p>
                  {p.error && <p className="text-xs text-rose-600">{p.error}</p>}
                </div>
                <span className="text-xs text-zinc-500">{p.publishedAt ? `Published ${ago(p.publishedAt)}` : p.scheduledAt ? new Date(p.scheduledAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : ""}</span>
                <span className={`badge ${POST_TONE[p.status]}`}>{POST_STATUS[p.status]}</span>
                {p.status === "pending" && <button disabled={pending} onClick={() => act(() => approveSocialPost(p.id), undefined, (r) => toast(RESULT[r.result] ?? "Approved"))} className="btn-primary px-2.5 py-1 text-xs"><Check className="size-3.5" />Approve</button>}
                {p.status !== "published" && p.status !== "publishing" && <button disabled={pending} onClick={() => setSeed({ post: p })} className="btn-ghost px-2 py-1 text-xs" aria-label="Edit post"><Pencil className="size-3.5" /></button>}
                <button disabled={pending} onClick={() => { if (confirm("Remove this post from the list?")) act(() => removeSocialPost(p.id), "Post removed"); }} className="btn-ghost px-2 py-1 text-xs text-rose-600" aria-label="Delete post"><Trash2 className="size-3.5" /></button>
              </div>
            ))}
          </div>
        )}
      </section>

      {platform === "instagram" && <Planner posts={posts} events={studio.events} ai={studio.ai} onUse={setSeed} />}

      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">Auto-reply rules</h2>
            <p className="text-xs text-zinc-500">Reply to {name} comments and DMs that contain a keyword (e.g. &ldquo;price&rdquo;, &ldquo;link&rdquo;), and send the link in a DM.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {platform === "instagram" && (
              <button
                disabled={pending}
                onClick={() => act(() => saveSocialRule({
                  name: "IG Comment Price → Auto DM",
                  platform: "instagram",
                  appliesTo: "comments",
                  matchType: "contains",
                  keywords: ["price", "pp", "rate", "link", "details"],
                  replyTemplates: ["Sent you the price & link in DM! Check your inbox ✨"],
                  autoLike: false,
                  autoDm: true,
                  autoDmTemplate: "Thanks for commenting ❤️ Here is our collection link: {{link}}",
                  enabled: true,
                }), "Instagram comment auto-reply created")}
                className="btn-ghost px-3 py-1.5 text-xs"
              >
                + Price comment preset
              </button>
            )}
            <button onClick={() => setOpenRule("new")} className="btn-primary px-3 py-1.5 text-xs"><Plus className="size-3.5" />New rule</button>
          </div>
        </div>
        {rules.length === 0 ? <p className="card p-6 text-center text-sm text-zinc-500">No auto-reply rules yet.{platform === "instagram" && " Press “+ Price comment preset” to add one in a click."}</p> : (
          <div className="card divide-y divide-zinc-100 dark:divide-zinc-800">
            {rules.map((r) => <SocialRuleRow key={r.id} rule={r} onEdit={() => setOpenRule(r)} />)}
          </div>
        )}
      </section>

      <Modal open={!!openRule} onClose={() => setOpenRule(null)} title={openRule && openRule !== "new" ? "Edit auto-reply rule" : `New ${name} auto-reply rule`}>
        {openRule && <SocialRuleForm key={openRule === "new" ? "new" : openRule.id} rule={openRule === "new" ? undefined : openRule} platform={platform} onDone={() => setOpenRule(null)} />}
      </Modal>
      <Modal open={!!seed} onClose={() => setSeed(null)} title={seed?.post ? `Edit ${name} post` : `Create ${name} post`} wide>
        {seed && <PostForm products={data.products} platform={platform} studio={studio} seed={seed} onDone={() => setSeed(null)} />}
      </Modal>
    </div>
  );
}

function SocialRuleRow({ rule, onEdit }: { rule: CrmRule; onEdit: () => void }) {
  const { pending, act } = useAct();
  return (
    <div className="flex flex-wrap items-center gap-3 p-3">
      <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" role="switch" aria-label="Rule enabled" checked={rule.enabled} disabled={pending} onChange={(e) => act(() => toggleSocialRule(rule.id, e.target.checked), e.target.checked ? "Rule enabled" : "Rule disabled")} className="size-5 accent-brand-500" /></label>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{rule.name} <span className="text-xs capitalize text-zinc-500">· {rule.platform} · {rule.appliesTo === "both" ? "comments & DMs" : rule.appliesTo}</span></p>
        <p className="truncate text-xs text-zinc-500">{rule.matchType === "all" ? "Every message" : rule.keywords.join(", ")} → {rule.replyTemplates[0] || "—"}</p>
      </div>
      <span className="text-xs text-zinc-500">{rule.triggerCount ?? 0} triggers</span>
      <button disabled={pending} onClick={onEdit} className="btn-ghost px-2 py-1 text-xs" aria-label="Edit rule"><Pencil className="size-3.5" /></button>
      <button disabled={pending} onClick={() => { if (confirm(`Delete rule “${rule.name}”?`)) act(() => removeSocialRule(rule.id), "Rule deleted"); }} className="btn-ghost px-2 py-1 text-xs text-rose-600" aria-label="Delete rule"><Trash2 className="size-3.5" /></button>
    </div>
  );
}

function SocialRuleForm({ rule, platform, onDone }: { rule?: CrmRule; platform: Platform; onDone: () => void }) {
  const { pending, act } = useAct();
  const [f, setF] = useState({
    name: rule?.name ?? "",
    platform: rule?.platform ?? platform,
    appliesTo: rule?.appliesTo ?? "both",
    matchType: rule?.matchType ?? "contains",
    keywords: rule ? rule.keywords.join(", ") : "price, cost, how much, link",
    replies: rule ? rule.replyTemplates.join("\n") : "We've sent you the details in DM ✨",
    autoLike: rule?.autoLike ?? false,
    autoDm: rule?.autoDm ?? true,
    autoDmTemplate: rule?.autoDmTemplate ?? "Here is the link: {{link}}",
  });
  const save = () => saveSocialRule({
    id: rule?.id, name: f.name, platform: f.platform, appliesTo: f.appliesTo, matchType: f.matchType,
    keywords: f.keywords.split(",").map((k) => k.trim()).filter(Boolean),
    replyTemplates: f.replies.split("\n").map((r) => r.trim()).filter(Boolean),
    autoLike: f.autoLike, autoDm: f.autoDm, autoDmTemplate: f.autoDmTemplate, enabled: rule?.enabled ?? true,
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); act(save, rule ? "Rule updated" : "Social rule created", onDone); }} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="label">Name</span><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="input" required placeholder="Price question" /></label>
        <label><span className="label">Platform</span><select value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value as CrmRule["platform"] })} className="input"><option value="all">All</option><option value="instagram">Instagram</option><option value="facebook">Facebook</option></select></label>
        <label><span className="label">Applies to</span><select value={f.appliesTo} onChange={(e) => setF({ ...f, appliesTo: e.target.value as CrmRule["appliesTo"] })} className="input"><option value="both">Comments & DMs</option><option value="comments">Comments only</option><option value="dms">DMs only</option></select></label>
        <label><span className="label">Match</span><select value={f.matchType} onChange={(e) => setF({ ...f, matchType: e.target.value as CrmRule["matchType"] })} className="input"><option value="contains">Contains a keyword</option><option value="exact">Exact keyword</option><option value="all">Every message</option></select></label>
      </div>
      {f.matchType !== "all" && <label className="block"><span className="label">Keywords (comma separated)</span><input value={f.keywords} onChange={(e) => setF({ ...f, keywords: e.target.value })} className="input" required /></label>}
      <label className="block"><span className="label">Reply messages (one per line, picked at random)</span><textarea value={f.replies} onChange={(e) => setF({ ...f, replies: e.target.value })} rows={2} className="input" required /></label>
      <div className="space-y-2 text-xs">
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.autoDm} onChange={(e) => setF({ ...f, autoDm: e.target.checked })} />Also send a DM to people who comment</label>
        <label className="flex items-start gap-2"><input type="checkbox" checked={f.autoLike} onChange={(e) => setF({ ...f, autoLike: e.target.checked })} className="mt-0.5" /><span>Auto-like comment<span className="block text-zinc-500">Facebook comments only — Instagram&apos;s API does not allow liking comments</span></span></label>
      </div>
      {f.autoDm && <label className="block"><span className="label">DM text</span><textarea value={f.autoDmTemplate} onChange={(e) => setF({ ...f, autoDmTemplate: e.target.value })} rows={2} className="input" /></label>}
      <button disabled={pending} className="btn-brand w-full">{pending ? "Saving…" : rule ? "Save rule" : "Create rule"}</button>
    </form>
  );
}

/** Instagram's API accepts JPEG only (max 1440px wide), so every image is converted in the browser before upload. */
async function toJpeg(file: Blob): Promise<File> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1440 / bmp.width);
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff"; // transparent PNGs get a white background
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.9));
  if (!blob) throw new Error("This image could not be read");
  return new File([blob], "post.jpg", { type: "image/jpeg" });
}

const localTime = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
type Tone = "trendy" | "festive" | "minimal" | "gujarati";

function PostForm({ products, platform, studio, seed, onDone }: { products: CrmProduct[]; platform: Platform; studio: Studio; seed: Seed; onDone: () => void }) {
  const { pending, act } = useAct();
  const { toast } = useApp();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const old = seed.post;
  const [f, setF] = useState({
    mediaType: old?.mediaType ?? ("IMAGE" as NonNullable<CrmPost["mediaType"]>),
    caption: old?.caption ?? "",
    mediaUrl: old?.mediaUrl ?? "",
    mediaUrls: old?.mediaUrls ?? [],
    altText: old?.altText ?? "",
    scheduledAt: old?.scheduledAt && old.scheduledAt > Date.now() ? localTime(old.scheduledAt) : seed.when ?? "",
  });
  const set = (patch: Partial<typeof f>) => setF((prev) => ({ ...prev, ...patch }));
  const [topic, setTopic] = useState(seed.topic ?? "");
  const [prodId, setProdId] = useState("");
  const [tone, setTone] = useState<Tone>("trendy");
  const [when, setWhen] = useState<"draft" | "schedule" | "now">(f.scheduledAt ? "schedule" : "draft");
  const [busy, setBusy] = useState<"" | "ai" | "img" | "upload">("");
  const [ai, setAi] = useState<{ captions: string[]; reel: { hook: string; scenes: string[]; onScreen: string[] } | null } | null>(null);

  const ig = platform === "instagram";
  const type = ig ? f.mediaType : "IMAGE";
  const prod = products.find((p) => p.id === prodId);

  const upload = async (file: Blob) => {
    setBusy("upload");
    try {
      const fd = new FormData();
      fd.append("file", await toJpeg(file));
      const r = await uploadPostMedia(fd);
      if (!r.ok) { toast(r.error, "err"); return ""; }
      return r.data.url;
    } catch {
      toast("This image could not be read. Try a JPG or PNG file.", "err");
      return "";
    } finally {
      setBusy("");
    }
  };

  const writeWithAi = async () => {
    if (!studio.ai) return toast("AI writing is not set up yet (the server needs ANTHROPIC_API_KEY). Use “Quick caption” for now.", "err");
    if (!topic.trim() && !prod) return toast("Say what the post is about, or pick a product", "err");
    setBusy("ai");
    const r = await generateCaptions({ topic, productId: prodId || undefined, format: type === "REELS" ? "reel" : type === "STORIES" ? "story" : "post" }).finally(() => setBusy(""));
    if (!r.ok) return toast(r.error, "err");
    setAi(r.data);
    set({ caption: r.data.captions[0], altText: f.altText || r.data.altText });
    toast("3 captions ready: pick the one you like");
  };

  const quickCaption = (tone: Tone) => {
    const off = prod && prod.mrp > prod.price ? Math.round(((prod.mrp - prod.price) / prod.mrp) * 100) : 0;
    const title = prod ? prod.name : topic.trim() || "New Arrival Collection";
    const priceLine = prod ? `₹${prod.price}${off > 0 ? ` (${off}% OFF!)` : ""}` : "Special Launch Offer";
    let cap = "";
    if (tone === "trendy") cap = `✨ NEW DROP ALERT ✨\n\nUpgrade your wardrobe with ${title} — now at ${priceLine}!\n\n💬 Comment "LINK" or "PRICE" below & we'll DM you directly!\n\n#NewArrival #FashionIndia #TrendingStyle #ShopNow #OOTD`;
    else if (tone === "festive") cap = `🪔 FESTIVE SPECIAL 🪔\n\nShine bright this season with ${title} ✨\nSpecial Price: ${priceLine}\n\nLimited stock! Comment "PRICE" to grab yours before it's gone 🛍️\n\n#FestiveWear #EthnicFashion #IndianWear #SaleAlert`;
    else if (tone === "gujarati") cap = `🌟 નવું કલેક્શન આવી ગયું છે! 🌟\n\n${title} — માત્ર ${priceLine} માં!\n\nઓર્ડર કરવા માટે નીચે "PRICE" કોમેન્ટ કરો અથવા DM કરો 📩\n\n#NewCollection #GujaratFashion #ShopLocal #Trending`;
    else cap = `${title}.\nAvailable now for ${priceLine}.\n\nComment "LINK" for direct checkout.`;
    set({ caption: cap });
  };

  const makePoster = async () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    setBusy("img");
    canvas.width = 1080;
    canvas.height = 1080;
    const grad = ctx.createLinearGradient(0, 0, 1080, 1080);
    grad.addColorStop(0, "#18181b");
    grad.addColorStop(0.5, "#3f1d38");
    grad.addColorStop(1, "#7c2d12");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1080);
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(70, 70, 940, 940);
    const off = prod && prod.mrp > prod.price ? Math.round(((prod.mrp - prod.price) / prod.mrp) * 100) : 0;
    ctx.textAlign = "center";
    ctx.fillStyle = "#fbbf24";
    ctx.font = "bold 36px sans-serif";
    ctx.fillText(prod?.isNew ? "NEW ARRIVAL" : "FEATURED STYLE", 540, 220);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 68px sans-serif";
    ctx.fillText((prod?.name ?? (topic.trim() || "New Collection")).slice(0, 26), 540, 440);
    if (prod) {
      ctx.fillStyle = "#34d399";
      ctx.font = "bold 86px sans-serif";
      ctx.fillText(`₹${prod.price}`, 540, 580);
      if (off > 0) {
        ctx.fillStyle = "#f43f5e";
        ctx.fillRect(390, 640, 300, 76);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 40px sans-serif";
        ctx.fillText(`${off}% OFF`, 540, 692);
      }
    }
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.font = "34px sans-serif";
    ctx.fillText("Comment 'PRICE' to get the link in DM!", 540, 880);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.92));
    const url = blob ? await upload(blob) : "";
    if (url) { set({ mediaUrl: url }); toast("Promo image attached"); }
  };

  // Uploads one or many files; the first fills the main slot when empty, the rest become carousel slides.
  const addFiles = async (files: File[]) => {
    const urls: string[] = [];
    for (const file of files.filter((x) => x.type.startsWith("image/"))) { const u = await upload(file); if (u) urls.push(u); }
    if (!urls.length) return;
    const all = [f.mediaUrl, ...f.mediaUrls, ...urls].filter(Boolean);
    set(type === "CAROUSEL" ? { mediaUrl: all[0], mediaUrls: all.slice(1, 20) } : { mediaUrl: urls[0] });
  };
  const images = [f.mediaUrl, ...(type === "CAROUSEL" ? f.mediaUrls : [])].filter(Boolean);
  const removeImage = (i: number) => {
    const rest = images.filter((_, j) => j !== i);
    set({ mediaUrl: rest[0] ?? "", mediaUrls: rest.slice(1) });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (ig && !f.mediaUrl) return toast(type === "REELS" ? "Paste the public link of your reel video (MP4)" : "Add a photo first (step 2)", "err");
    if (type === "CAROUSEL" && !f.mediaUrls.length) return toast("A carousel needs at least 2 photos", "err");
    if (type !== "STORIES" && !f.caption.trim()) return toast("Write a caption first (step 3)", "err");
    if (when === "schedule" && !f.scheduledAt) return toast("Pick a date and time, or choose “Save as draft”", "err");
    act(() => publishSocialPost({
      id: old?.id, platform, caption: f.caption, mediaUrl: f.mediaUrl || undefined, mediaType: ig ? type : undefined, mediaUrls: f.mediaUrls, altText: f.altText,
      scheduledAt: when === "schedule" ? new Date(f.scheduledAt).toISOString() : undefined, publishNow: when === "now",
    }), undefined, (r) => { toast(RESULT[r.result] ?? "Saved"); onDone(); });
  };

  const types = ig ? (Object.keys(TYPE_INFO) as (keyof typeof TYPE_INFO)[]) : [];
  const steps = ig ? 4 : 3;
  const at = (n: number) => (ig ? n : n - 1);
  const cta = pending ? "Saving…" : when === "draft" ? "Save as draft" : studio.requireApproval ? "Send for approval" : when === "now" ? "Publish now" : "Schedule post";

  return (
    <form onSubmit={submit} className="grid gap-6 md:grid-cols-[minmax(0,1fr)_15rem]">
      <div className="space-y-6">
        {ig && (
          <Step n={1} of={steps} title="What are you posting?">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {types.map((t) => {
                const { label, hint, Icon } = TYPE_INFO[t];
                return (
                  <button type="button" key={t} onClick={() => set({ mediaType: t })} aria-pressed={type === t}
                    className={`flex flex-col items-center gap-1 rounded-2xl border-2 p-3 text-center transition ${type === t ? "border-brand-500 bg-brand-500/10" : "border-zinc-200 hover:border-zinc-400 dark:border-zinc-700"}`}>
                    <Icon className={`size-5 ${type === t ? "text-brand-600" : "text-zinc-500"}`} />
                    <b className="text-sm">{label}</b>
                    <span className="text-[11px] leading-tight text-zinc-500">{hint}</span>
                  </button>
                );
              })}
            </div>
          </Step>
        )}

        <Step n={at(2)} of={steps} title={type === "REELS" ? "Add your video" : type === "CAROUSEL" ? "Add your photos" : ig ? "Add your photo" : "Add a photo (optional)"}>
          {type === "REELS" ? (
            <label className="block">
              <input value={f.mediaUrl} onChange={(e) => set({ mediaUrl: e.target.value })} className="input" placeholder="https://…/reel.mp4" aria-label="Video link" />
              <span className="mt-1 block text-xs text-zinc-500">Paste the public link of your MP4 video (for example from Cloudinary or Google Drive direct link). Vertical 9:16 works best.</span>
            </label>
          ) : (
            <div className="space-y-2">
              {images.length > 0 && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {images.map((u, i) => (
                    <div key={u + i} className="group relative aspect-square overflow-hidden rounded-xl bg-zinc-100 dark:bg-zinc-800">
                      <img src={u} alt={i === 0 ? f.altText : ""} className="h-full w-full object-cover" />
                      {type === "CAROUSEL" && <span className="absolute left-1.5 top-1.5 rounded-full bg-black/60 px-1.5 text-[10px] font-bold text-white">{i + 1}</span>}
                      <button type="button" onClick={() => removeImage(i)} aria-label={`Remove photo ${i + 1}`} className="absolute right-1.5 top-1.5 rounded-full bg-black/60 p-1 text-white hover:bg-black/80"><X className="size-3.5" /></button>
                    </div>
                  ))}
                </div>
              )}
              {(type === "CAROUSEL" ? images.length < 20 : !images.length) && (
                <label onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles([...e.dataTransfer.files]); }}
                  className="flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 border-dashed border-zinc-300 p-6 text-center transition hover:border-brand-500 hover:bg-brand-50/40 dark:border-zinc-700">
                  <Upload className="size-6 text-zinc-400" />
                  <b className="text-sm">{busy === "upload" ? "Uploading…" : type === "CAROUSEL" ? (images.length ? "Add more photos" : "Choose 2 to 20 photos") : "Choose a photo"}</b>
                  <span className="text-xs text-zinc-500">or drag it here · JPG or PNG, square or 4:5 looks best</span>
                  <input type="file" accept="image/*" multiple={type === "CAROUSEL"} className="sr-only" onChange={async (e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; await addFiles(files); }} />
                </label>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {!images.length && <button type="button" disabled={busy !== ""} onClick={makePoster} className="btn-ghost px-3 py-1.5 text-xs"><ImagePlus className="size-3.5" />{busy === "img" ? "Making…" : prod ? `Make a promo image of ${prod.name.slice(0, 24)}` : "Make a promo image"}</button>}
                <details className="text-xs">
                  <summary className="cursor-pointer text-zinc-500 hover:text-zinc-900 dark:hover:text-white">Paste a link instead</summary>
                  <input value={f.mediaUrl} onChange={(e) => set({ mediaUrl: e.target.value })} aria-label="Image link" className="input mt-1.5 text-xs" placeholder="https://…/photo.jpg" />
                </details>
              </div>
              {ig && type === "IMAGE" && images.length > 0 && (
                <label className="block"><span className="label">Describe the photo <span className="font-normal text-zinc-400">(optional, helps blind users)</span></span><input value={f.altText} onChange={(e) => set({ altText: e.target.value })} maxLength={300} className="input" placeholder="A girl wearing a pink embroidered kurti" /></label>
              )}
            </div>
          )}
          <canvas ref={canvasRef} className="hidden" />
        </Step>

        <Step n={at(3)} of={steps} title={type === "STORIES" ? "Story idea (optional)" : "Write the caption"}>
          <div className="space-y-3 rounded-2xl bg-zinc-50 p-3 dark:bg-zinc-800/50">
            <p className="flex items-center gap-1.5 text-xs font-semibold"><Wand2 className="size-3.5 text-brand-600" />Get help writing it</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <input value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={300} aria-label="What is the post about" placeholder="What is it about? e.g. Diwali kurti collection" className="input py-2 text-sm" />
              <select value={prodId} onChange={(e) => setProdId(e.target.value)} aria-label="Product" className="input py-2 text-sm">
                <option value="">Pick a product (optional)</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name} (₹{p.price})</option>)}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={busy !== ""} onClick={writeWithAi} title={studio.ai ? undefined : "Needs ANTHROPIC_API_KEY on the server"} className={`btn-primary px-3 py-1.5 text-xs ${studio.ai ? "" : "opacity-60"}`}><Sparkles className="size-3.5" />{busy === "ai" ? "Writing…" : "Write 3 with AI"}</button>
              <span className="text-xs text-zinc-400">or a ready template:</span>
              {TONES.map(([t, label]) => (
                <button type="button" key={t} onClick={() => { setTone(t); quickCaption(t); }} aria-pressed={tone === t && !!f.caption} className="chip text-xs">{label}</button>
              ))}
            </div>
            {ai && (
              <div className="grid gap-2 sm:grid-cols-3">
                {ai.captions.map((c, i) => (
                  <button type="button" key={i} onClick={() => set({ caption: c })} aria-pressed={f.caption === c} className={`rounded-xl border p-2.5 text-left text-xs transition ${f.caption === c ? "border-brand-500 bg-white dark:bg-zinc-900" : "border-zinc-200 bg-white/60 hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900/60"}`}>
                    <span className="mb-1 flex items-center gap-1 font-semibold">{f.caption === c && <Check className="size-3.5 text-brand-600" />}Option {i + 1}</span>
                    <span className="line-clamp-5 whitespace-pre-line text-zinc-600 dark:text-zinc-400">{c}</span>
                  </button>
                ))}
              </div>
            )}
            {ai?.reel && (
              <div className="rounded-xl bg-white p-3 text-xs dark:bg-zinc-900">
                <p className="font-semibold">Reel script</p>
                <p className="mt-1"><b>Hook (first 3 seconds):</b> {ai.reel.hook}</p>
                <ol className="mt-1 list-inside list-decimal space-y-0.5">{ai.reel.scenes.map((s, i) => <li key={i}>{s}</li>)}</ol>
                {ai.reel.onScreen.length > 0 && <p className="mt-1"><b>On-screen text:</b> {ai.reel.onScreen.join(" · ")}</p>}
              </div>
            )}
          </div>
          {type !== "STORIES" && (
            <label className="mt-3 block">
              <span className="sr-only">Caption</span>
              <textarea value={f.caption} onChange={(e) => set({ caption: e.target.value })} rows={6} maxLength={2200} className="input" placeholder="Write your caption here, or use the buttons above" />
              <span className={`mt-1 block text-right text-xs ${f.caption.length > 2000 ? "text-amber-600" : "text-zinc-400"}`}>{f.caption.length}/2200</span>
            </label>
          )}
          {needsPartnershipLabel(`${f.caption} ${topic}`) && (
            <p className="mt-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">This looks like an influencer or sponsored post. Instagram requires the <b>Paid partnership</b> label: add it in the Instagram app after publishing.</p>
          )}
        </Step>

        <Step n={at(4)} of={steps} title="When should it go out?">
          <div role="radiogroup" aria-label="When to post" className="grid grid-cols-3 gap-2">
            {WHEN.map(([id, label, Icon]) => (
              <button type="button" role="radio" key={id} aria-checked={when === id} onClick={() => setWhen(id)}
                className={`flex flex-col items-center gap-1 rounded-2xl border-2 p-2.5 text-xs font-semibold transition ${when === id ? "border-brand-500 bg-brand-500/10" : "border-zinc-200 hover:border-zinc-400 dark:border-zinc-700"}`}>
                <Icon className="size-4" />{label}
              </button>
            ))}
          </div>
          {when === "schedule" && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input type="datetime-local" value={f.scheduledAt} onChange={(e) => set({ scheduledAt: e.target.value })} aria-label="Date and time" className="input w-auto flex-1" />
              {studio.bestHour !== null && <button type="button" onClick={() => set({ scheduledAt: localTime(nextSlot(studio.bestHour!, Date.now())) })} className="chip text-xs"><Clock className="size-3.5" />Best time: {String(studio.bestHour).padStart(2, "0")}:00</button>}
            </div>
          )}
          {when !== "draft" && studio.requireApproval && <p className="mt-2 text-xs text-zinc-500">It waits for your Approve click in the posts list before it goes out.</p>}
        </Step>

      </div>

      <Preview type={type} image={images[0]} count={images.length} caption={f.caption} ig={ig} />

      {/* Always in reach at the bottom of the dialog, however long the form gets. */}
      <div className="sticky bottom-0 -mx-5 -mb-5 border-t border-zinc-200 bg-white/95 px-5 py-3 backdrop-blur md:col-span-2 dark:border-zinc-800 dark:bg-zinc-900/95">
        <button disabled={pending || busy !== ""} className="btn-brand w-full">{cta}</button>
      </div>
    </form>
  );
}

const TYPE_INFO = {
  IMAGE: { label: "Post", hint: "1 photo in feed", Icon: ImageIcon },
  CAROUSEL: { label: "Carousel", hint: "2–20 photos, swipe", Icon: Images },
  REELS: { label: "Reel", hint: "Short video", Icon: Clapperboard },
  STORIES: { label: "Story", hint: "Gone in 24 hours", Icon: CircleDashed },
} as const;
const TONES: [Tone, string][] = [["trendy", "Trendy"], ["festive", "Festive"], ["gujarati", "ગુજરાતી"], ["minimal", "Simple"]];
const WHEN = [["draft", "Save as draft", Pencil], ["schedule", "Schedule", Calendar], ["now", "Post now", Send]] as const;

function Step({ n, of, title, children }: { n: number; of: number; title: string; children: React.ReactNode }) {
  return (
    <section aria-label={`Step ${n} of ${of}: ${title}`}>
      <h3 className="mb-2.5 flex items-center gap-2 text-sm font-semibold">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-zinc-900 text-xs text-white dark:bg-white dark:text-zinc-900">{n}</span>{title}
      </h3>
      {children}
    </section>
  );
}

/** How it will look in the feed: a quick sanity check before publishing. */
function Preview({ type, image, count, caption, ig }: { type: string; image?: string; count: number; caption: string; ig: boolean }) {
  const tall = type === "REELS" || type === "STORIES";
  return (
    <aside className="hidden md:block">
      <div className="sticky top-20 space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Preview</p>
        <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white text-xs dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex items-center gap-2 p-2.5">
            <span className="size-6 rounded-full bg-gradient-to-tr from-amber-400 via-rose-500 to-fuchsia-600" />
            <b>Your {ig ? "account" : "page"}</b>
          </div>
          <div className={`relative grid place-items-center bg-zinc-100 text-zinc-400 dark:bg-zinc-900 ${tall ? "aspect-[9/16]" : "aspect-square"}`}>
            {image && type !== "REELS" ? <img src={image} alt="" className="h-full w-full object-cover" /> : type === "REELS" ? <Clapperboard className="size-8" /> : <ImageIcon className="size-8" />}
            {count > 1 && <span className="absolute right-2 top-2 rounded-full bg-black/60 px-1.5 text-[10px] font-bold text-white">1/{count}</span>}
          </div>
          {type !== "STORIES" && <p className="line-clamp-4 whitespace-pre-line p-2.5 text-zinc-700 dark:text-zinc-300">{caption || <span className="text-zinc-400">Your caption shows here</span>}</p>}
        </div>
      </div>
    </aside>
  );
}
