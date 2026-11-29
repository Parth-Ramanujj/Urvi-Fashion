"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, ExternalLink, ImagePlus, Plus, Trash2 } from "lucide-react";
import ProductImage from "@/components/ProductImage";
import { useApp } from "@/components/Providers";
import { saveCategories } from "@/lib/admin-actions";
import type { CategoryDef } from "@/lib/types";
import { Toggle } from "../retention/Retention";

const slugify = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export default function CategoryEditor({ initial, counts, fallback }: { initial: CategoryDef[]; counts: Record<string, number>; fallback: Record<string, string | undefined> }) {
  const { toast } = useApp();
  const router = useRouter();
  const [list, setList] = useState(initial);
  const [files, setFiles] = useState<Record<string, File>>({});
  const [pending, start] = useTransition();
  const urls = useMemo(() => Object.fromEntries(Object.entries(files).map(([k, f]) => [k, URL.createObjectURL(f)])), [files]);
  useEffect(() => () => Object.values(urls).forEach(URL.revokeObjectURL), [urls]);
  const saved = new Set(initial.map((c) => c.slug));

  const patch = (i: number, p: Partial<CategoryDef>) => setList((l) => l.map((c, j) => (j === i ? { ...c, ...p } : c)));
  const move = (i: number, d: number) => setList((l) => { const n = [...l]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });

  const save = () => start(async () => {
    const fd = new FormData();
    fd.set("data", JSON.stringify(list));
    for (const [slug, f] of Object.entries(files)) fd.set(`image-${slug}`, f);
    const r = await saveCategories(fd);
    if (!r.ok) return toast(r.error, "err");
    setList(r.data); setFiles({});
    toast("Categories saved");
    router.refresh();
  });

  return (
    <div className="space-y-3">
      {list.map((c, i) => {
        const img = urls[c.slug] ?? c.image ?? fallback[c.slug];
        const n = counts[c.slug] ?? 0;
        return (
          <section key={i} className={`card flex flex-col gap-4 p-4 sm:flex-row ${c.active ? "" : "opacity-70"}`}>
            <label className="group relative aspect-[4/5] w-28 shrink-0 cursor-pointer overflow-hidden rounded-xl bg-surface" title="Change cover photo">
              {img ? <ProductImage src={img} alt="" /> : <span className="grid h-full place-items-center text-xs text-zinc-500">No photo</span>}
              <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-black/55 py-1 text-[11px] font-medium text-white opacity-0 transition group-hover:opacity-100"><ImagePlus className="size-3.5" />Change</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) setFiles((x) => ({ ...x, [c.slug]: f })); e.target.value = ""; }} />
            </label>
            <div className="grid flex-1 gap-3 sm:grid-cols-2">
              <label className="block"><span className="label">Name</span><input className="input" value={c.label} maxLength={40}
                onChange={(e) => patch(i, saved.has(c.slug) ? { label: e.target.value } : { label: e.target.value, slug: slugify(e.target.value) })} /></label>
              <label className="block"><span className="label">URL name</span><input className="input font-mono disabled:opacity-60" value={c.slug} maxLength={30} disabled={saved.has(c.slug)}
                title={saved.has(c.slug) ? "Fixed once saved, so existing links and products keep working" : undefined} onChange={(e) => patch(i, { slug: slugify(e.target.value) })} /></label>
              <label className="block sm:col-span-2"><span className="label">Tagline (shown on the home page and category page)</span><input className="input" value={c.tagline} maxLength={120} onChange={(e) => patch(i, { tagline: e.target.value })} /></label>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm sm:col-span-2">
                <Toggle label="Visible in shop" on={c.active} onChange={(v) => patch(i, { active: v })} />
                <Link href={`/admin/products?category=${c.slug}`} className="text-zinc-500 hover:text-zinc-900 dark:hover:text-white">{n} product{n === 1 ? "" : "s"}</Link>
                {saved.has(c.slug) && <Link href={`/shop?category=${c.slug}`} target="_blank" className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-white">View <ExternalLink className="size-3.5" /></Link>}
                {(urls[c.slug] || c.image) && <button type="button" onClick={() => { setFiles(({ [c.slug]: _, ...rest }) => rest); patch(i, { image: undefined }); }} className="text-zinc-500 hover:text-red-600">Use first product photo</button>}
              </div>
            </div>
            <div className="flex gap-1 sm:flex-col">
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="btn-ghost p-2 disabled:opacity-30" aria-label="Move up"><ArrowUp className="size-4" /></button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === list.length - 1} className="btn-ghost p-2 disabled:opacity-30" aria-label="Move down"><ArrowDown className="size-4" /></button>
              <button type="button" onClick={() => setList((l) => l.filter((_, j) => j !== i))} disabled={n > 0} title={n > 0 ? "Move or delete its products first — or just hide it" : "Delete"} className="btn-ghost p-2 text-red-600 disabled:opacity-30" aria-label="Delete category"><Trash2 className="size-4" /></button>
            </div>
          </section>
        );
      })}
      <div className="sticky bottom-20 z-10 flex flex-wrap gap-2 md:bottom-4">
        <button type="button" onClick={() => setList((l) => [...l, { slug: `new-${l.length + 1}`, label: "", tagline: "", active: true }])} className="btn-ghost bg-white dark:bg-zinc-900"><Plus className="size-4" />Add category</button>
        <button type="button" onClick={save} disabled={pending} className="btn-primary shadow-lg">{pending ? "Saving…" : "Save categories"}</button>
      </div>
    </div>
  );
}
