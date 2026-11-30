"use client";
import { useRef, useState } from "react";
import { Calendar, Camera, ImagePlus, Pencil, Plus, Send, Sparkles, ThumbsUp, Trash2, Upload, Wand2 } from "lucide-react";
import { Modal } from "@/components/ui";
import { useApp } from "@/components/Providers";
import { publishSocialPost, removeSocialPost, removeSocialRule, saveSocialRule, toggleSocialRule, uploadPostMedia } from "@/lib/crm/social-actions";
import { useAct } from "../_ui";
import type { CrmData, CrmProduct, CrmRule } from "./types";
import { ago } from "./ui-utils";

const platformIcon = (p?: string) => (p === "facebook" ? ThumbsUp : p === "instagram" ? Camera : Send);

export function SocialPanel({ data }: { data: CrmData }) {
  const [openRule, setOpenRule] = useState<CrmRule | "new" | null>(null);
  const [openPost, setOpenPost] = useState(false);
  const { pending, act } = useAct();

  return (
    <div className="space-y-8">
      <section className="card space-y-4 p-5">
        <div>
          <h2 className="text-lg font-semibold">Connected accounts</h2>
          <p className="text-xs text-zinc-500">Your own Facebook Page and the Instagram business account linked to it.</p>
        </div>
        {data.accounts.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.accounts.map((a) => {
              const Icon = platformIcon(a.platform);
              return (
                <div key={a.id} className="card flex items-center gap-3 p-3.5">
                  <span className="grid size-9 place-items-center rounded-xl bg-pink-50 text-pink-600 dark:bg-pink-950/40 dark:text-pink-300"><Icon className="size-4" /></span>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{a.username ? `@${a.username}` : a.accountName || a.id}</p><p className="text-xs capitalize text-zinc-500">{a.platform}</p></div>
                  <span className="badge bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">live</span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-zinc-500">No accounts connected yet. Add your Facebook Page ID and Page access token under Settings → Connect accounts.</p>
        )}
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">Instagram comments & DM auto-reply</h2>
            <p className="text-xs text-zinc-500">Automatically reply to comments (e.g. &ldquo;price&rdquo;, &ldquo;link&rdquo;) and send a DM with your product link.</p>
          </div>
          <div className="flex flex-wrap gap-2">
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
              + IG Comment Preset
            </button>
            <button onClick={() => setOpenRule("new")} className="btn-primary px-3 py-1.5 text-xs"><Plus className="size-3.5" />New rule</button>
          </div>
        </div>
        {data.rules.length === 0 ? <p className="card p-6 text-center text-sm text-zinc-500">No social auto-reply rules yet. Click &ldquo;+ IG Comment Preset&rdquo; to add one in 1 click.</p> : (
          <div className="card divide-y divide-zinc-100 dark:divide-zinc-800">
            {data.rules.map((r) => <SocialRuleRow key={r.id} rule={r} onEdit={() => setOpenRule(r)} />)}
          </div>
        )}
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">AI content studio & scheduled posts</h2>
            <p className="text-xs text-zinc-500">Generate promotional images & captions with AI, then publish now or schedule for later.</p>
          </div>
          <button onClick={() => setOpenPost(true)} className="btn-brand px-3 py-1.5 text-xs"><Sparkles className="size-3.5" />Create AI / Scheduled Post</button>
        </div>
        {data.posts.length === 0 ? <p className="card p-6 text-center text-sm text-zinc-500">No scheduled or published posts yet.</p> : (
          <div className="card divide-y divide-zinc-100 dark:divide-zinc-800">
            {data.posts.slice(0, 20).map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
                <span className="badge bg-zinc-100 capitalize text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">{p.platform}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-zinc-700 dark:text-zinc-300">{p.caption || "(no caption)"}</p>
                  {p.error && <p className="truncate text-xs text-rose-600">{p.error}</p>}
                </div>
                <span className="text-xs text-zinc-500">{p.publishedAt ? `Published ${ago(p.publishedAt)}` : p.scheduledAt ? new Date(p.scheduledAt).toLocaleString("en-IN") : ""}</span>
                <span className={`badge ${p.status === "published" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" : p.status === "failed" ? "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300" : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"}`}>{p.status}</span>
                <button disabled={pending} onClick={() => act(() => removeSocialPost(p.id), "Post removed")} className="btn-ghost px-2 py-1 text-xs text-rose-600" aria-label="Delete post"><Trash2 className="size-3.5" /></button>
              </div>
            ))}
          </div>
        )}
      </section>

      <Modal open={!!openRule} onClose={() => setOpenRule(null)} title={openRule && openRule !== "new" ? "Edit auto-reply rule" : "New Instagram / Facebook auto-reply rule"}>
        {openRule && <SocialRuleForm key={openRule === "new" ? "new" : openRule.id} rule={openRule === "new" ? undefined : openRule} onDone={() => setOpenRule(null)} />}
      </Modal>
      <Modal open={openPost} onClose={() => setOpenPost(false)} title="AI Content Studio & Schedule Post" wide>
        <PostForm products={data.products} brandName={data.settings.whatsapp ? "Our Store" : "Store"} onDone={() => setOpenPost(false)} />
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

function SocialRuleForm({ rule, onDone }: { rule?: CrmRule; onDone: () => void }) {
  const { pending, act } = useAct();
  const [f, setF] = useState({
    name: rule?.name ?? "",
    platform: rule?.platform ?? "instagram",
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

function PostForm({ products, brandName, onDone }: { products: CrmProduct[]; brandName: string; onDone: () => void }) {
  const { pending, act } = useAct();
  const { toast } = useApp();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [f, setF] = useState({ platform: "instagram" as "instagram" | "facebook", caption: "", mediaUrl: "", scheduledAt: "", publishNow: false });
  const [selectedProdId, setSelectedProdId] = useState(products[0]?.id ?? "");
  const [tone, setTone] = useState<"trendy" | "festive" | "minimal" | "gujarati">("trendy");
  const [generatingImg, setGeneratingImg] = useState(false);

  const selectedProd = products.find((p) => p.id === selectedProdId);

  const generateCaption = () => {
    const p = selectedProd;
    const off = p && p.mrp > p.price ? Math.round(((p.mrp - p.price) / p.mrp) * 100) : 0;
    const title = p ? p.name : "New Arrival Collection";
    const priceLine = p ? `₹${p.price}${off > 0 ? ` (${off}% OFF!)` : ""}` : "Special Launch Offer";
    let cap = "";
    if (tone === "trendy") cap = `✨ NEW DROP ALERT ✨\n\nUpgrade your wardrobe with ${title} — now at ${priceLine}!\n\n💬 Comment "LINK" or "PRICE" below & we'll DM you directly!\n\n#NewArrival #FashionIndia #TrendingStyle #ShopNow #OOTD`;
    else if (tone === "festive") cap = `🪔 FESTIVE SPECIAL 🪔\n\nShine bright this season with ${title} ✨\nSpecial Price: ${priceLine}\n\nLimited stock! Comment "PRICE" to grab yours before it's gone 🛍️\n\n#FestiveWear #EthnicFashion #IndianWear #SaleAlert`;
    else if (tone === "gujarati") cap = `🌟 નવું કલેક્શન આવી ગયું છે! 🌟\n\n${title} — માત્ર ${priceLine} માં!\n\nઓર્ડર કરવા માટે નીચે "PRICE" કોમેન્ટ કરો અથવા DM કરો 📩\n\n#NewCollection #GujaratFashion #ShopLocal #Trending`;
    else cap = `${title}.\nAvailable now for ${priceLine}.\n\nComment "LINK" for direct checkout.`;
    setF((prev) => ({ ...prev, caption: cap }));
    toast("AI caption generated!");
  };

  const generatePosterImage = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setGeneratingImg(true);
    try {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      canvas.width = 1080;
      canvas.height = 1080;
      const grad = ctx.createLinearGradient(0, 0, 1080, 1080);
      grad.addColorStop(0, "#18181b");
      grad.addColorStop(0.5, "#3f1d38");
      grad.addColorStop(1, "#7c2d12");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1080, 1080);

      // Decorative card
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fillRect(70, 70, 940, 940);

      const p = selectedProd;
      const off = p && p.mrp > p.price ? Math.round(((p.mrp - p.price) / p.mrp) * 100) : 0;

      ctx.fillStyle = "#fbbf24";
      ctx.font = "bold 36px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(p?.isNew ? "NEW ARRIVAL" : "FEATURED STYLE", 540, 220);

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 68px sans-serif";
      const name = (p?.name ?? brandName).slice(0, 26);
      ctx.fillText(name, 540, 440);

      if (p) {
        ctx.fillStyle = "#34d399";
        ctx.font = "bold 86px sans-serif";
        ctx.fillText(`₹${p.price}`, 540, 580);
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

      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
      if (!blob) return;
      const fd = new FormData();
      fd.append("file", new File([blob], "ai-promo.png", { type: "image/png" }));
      const r = await uploadPostMedia(fd);
      if (!r.ok) { toast(r.error, "err"); return; }
      setF((prev) => ({ ...prev, mediaUrl: r.data.url }));
      toast("AI promo image generated & attached!");
    } finally {
      setGeneratingImg(false);
    }
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (f.platform === "instagram" && !f.mediaUrl) { toast("Instagram posts need an image — upload or generate one", "err"); return; } act(() => publishSocialPost({ platform: f.platform, caption: f.caption, mediaUrl: f.mediaUrl || undefined, scheduledAt: !f.publishNow && f.scheduledAt ? new Date(f.scheduledAt).toISOString() : undefined, publishNow: f.publishNow }), f.publishNow ? "Published!" : f.scheduledAt ? "Post scheduled!" : "Draft saved", onDone); }} className="space-y-4">
      <div className="rounded-2xl border border-brand-200 bg-brand-50/40 p-3 dark:border-brand-900/40 dark:bg-brand-950/20">
        <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-brand-700 dark:text-brand-300"><Wand2 className="size-3.5" />AI Content & Poster Generator</p>
        <div className="grid gap-2 sm:grid-cols-3">
          <select value={selectedProdId} onChange={(e) => setSelectedProdId(e.target.value)} className="input py-1.5 text-xs sm:col-span-2">
            {products.map((p) => <option key={p.id} value={p.id}>{p.name} (₹{p.price})</option>)}
          </select>
          <select value={tone} onChange={(e) => setTone(e.target.value as never)} className="input py-1.5 text-xs">
            <option value="trendy">Trendy Tone</option>
            <option value="festive">Festive Tone</option>
            <option value="gujarati">Gujarati Tone</option>
            <option value="minimal">Minimal Tone</option>
          </select>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={generateCaption} className="btn-primary px-3 py-1.5 text-xs"><Sparkles className="size-3.5" />Generate AI Caption</button>
          <button type="button" disabled={generatingImg} onClick={generatePosterImage} className="btn-ghost px-3 py-1.5 text-xs"><ImagePlus className="size-3.5" />{generatingImg ? "Generating…" : "Generate AI Promo Image"}</button>
        </div>
        <canvas ref={canvasRef} className="hidden" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="label">Platform</span><select value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value as "instagram" | "facebook" })} className="input"><option value="instagram">Instagram</option><option value="facebook">Facebook</option></select></label>
        <label><span className="label flex items-center gap-1"><Calendar className="size-3" />Schedule date & time</span><input type="datetime-local" disabled={f.publishNow} value={f.scheduledAt} onChange={(e) => setF({ ...f, scheduledAt: e.target.value })} className="input" /></label>
      </div>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={f.publishNow} onChange={(e) => setF({ ...f, publishNow: e.target.checked })} />Publish immediately (uncheck to schedule or save draft)</label>
      <label className="block"><span className="label">Caption</span><textarea value={f.caption} onChange={(e) => setF({ ...f, caption: e.target.value })} rows={4} maxLength={2200} className="input" required /></label>
      <div className="space-y-1.5">
        <span className="label">Image URL {f.platform === "instagram" ? "(required for Instagram)" : "(optional)"} — or upload / generate above</span>
        <div className="flex gap-2">
          <input value={f.mediaUrl} onChange={(e) => setF({ ...f, mediaUrl: e.target.value })} className="input flex-1" placeholder="https://…" />
          <label className="btn-ghost cursor-pointer px-3 text-xs">
            <Upload className="size-3.5" />Upload
            <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const fd = new FormData(); fd.append("file", file);
              const r = await uploadPostMedia(fd);
              if (r.ok) { setF((prev) => ({ ...prev, mediaUrl: r.data.url })); toast("Image uploaded!"); }
              else toast(r.error, "err");
            }} />
          </label>
        </div>
      </div>
      <button disabled={pending} className="btn-brand w-full">{pending ? "Saving…" : f.publishNow ? "Publish Now" : f.scheduledAt ? "Schedule Post" : "Save Draft"}</button>
    </form>
  );
}
