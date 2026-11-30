import { pageUser } from "@/lib/auth";
import Link from "next/link";
import { Download, Plus, Search } from "lucide-react";
import ProductImage from "@/components/ProductImage";
import { Money } from "@/components/ui";
import { db } from "@/lib/db";
import { flashActive, unitPrice } from "@/lib/pricing";
import { PageTitle } from "../_ui";
import BulkImport from "./BulkImport";
import { DeleteProduct } from "./DeleteProduct";

export default async function Products({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await pageUser("/admin/products", "admin"); // layouts don't re-run on client navigation, so each page guards itself
  const { q = "", category = "", status = "" } = await searchParams;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const items = db().products.filter((p) => {
    const stock = p.variants.reduce((s, v) => s + v.stock, 0);
    return words.every((w) => `${p.name} ${p.brand} ${p.subcategory} ${p.id}`.toLowerCase().includes(w))
      && (!category || p.category === category)
      && (!status || (status === "active" ? p.active : status === "archived" ? !p.active : status === "low" ? p.variants.some((v) => v.stock <= 3) : stock === 0));
  }).sort((a, b) => b.createdAt - a.createdAt);

  return (
    <div>
      <PageTitle title="Products"><div className="flex flex-wrap gap-2"><BulkImport /><a href="/admin/products/marketplace.csv" download className="btn-ghost"><Download className="size-4" />Export for Meesho / Flipkart</a><Link href="/admin/products/new" className="btn-brand"><Plus className="size-4" />Add product</Link></div></PageTitle>
      <form className="card mb-4 grid grid-cols-2 gap-2 p-3 sm:flex sm:flex-wrap">
        <label className="relative col-span-2 min-w-48 flex-1"><span className="sr-only">Search products</span><Search className="absolute left-3 top-3 size-4 text-zinc-400" /><input name="q" defaultValue={q} placeholder="Search name, brand, ID…" className="input pl-9" /></label>
        <select name="category" defaultValue={category} className="input sm:w-auto" aria-label="Category"><option value="">All categories</option>{(db().categories ?? []).map((c) => <option key={c.slug} value={c.slug}>{c.label}</option>)}</select>
        <select name="status" defaultValue={status} className="input sm:w-auto" aria-label="Status"><option value="">Any status</option><option value="active">Active</option><option value="archived">Archived</option><option value="low">Low stock</option><option value="out">Out of stock</option></select>
        <button className="btn-primary col-span-2">Filter</button>
      </form>
      <p className="mb-2 text-sm text-zinc-500">{items.length} products</p>
      <div className="card overflow-x-auto">
        <table className="w-full sm:min-w-[640px] text-sm">
          <thead className="border-b border-zinc-200 text-left text-xs uppercase text-zinc-500 dark:border-zinc-800">
            <tr><th className="p-3 font-semibold">Product</th><th className="hidden font-semibold md:table-cell">Category</th><th className="px-2 font-semibold">Price</th><th className="px-2 font-semibold">Stock</th><th className="hidden font-semibold lg:table-cell">Sold</th><th className="hidden font-semibold sm:table-cell">Status</th><th className="p-3 text-right font-semibold">Actions</th></tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {items.map((p) => {
              const stock = p.variants.reduce((s, v) => s + v.stock, 0);
              const low = p.variants.filter((v) => v.stock <= 3).length;
              return (
                <tr key={p.id} className={p.active ? "" : "opacity-60"}>
                  <td className="p-2 sm:p-3">
                    <Link href={`/admin/products/${p.id}`} className="flex items-center gap-3 hover:text-brand-600">
                      <div className="h-14 w-11 shrink-0 overflow-hidden rounded-lg"><ProductImage src={p.colors[0].images[0]} alt={p.name} /></div>
                      <span className="min-w-0"><span className="line-clamp-2 font-medium">{p.name}</span><span className="hidden text-xs text-zinc-500 sm:block">{p.brand} · {p.colors.length} colours · {p.sizes.join("/")}</span></span>
                    </Link>
                  </td>
                  <td className="hidden md:table-cell">{db().categories?.find((c) => c.slug === p.category)?.label ?? p.category}<div className="text-xs text-zinc-500">{p.subcategory}</div></td>
                  <td className="px-2"><Money v={unitPrice(p)} className="font-semibold" /><div className="text-xs text-zinc-400 line-through"><Money v={p.mrp} /></div>{flashActive(p) && <span className="badge bg-brand-100 text-brand-700">Flash −{p.flashSale!.percent}%</span>}</td>
                  <td className="px-2"><span className={stock === 0 ? "font-semibold text-red-600" : low > 0 ? "text-amber-600 sm:text-inherit" : ""}>{stock}</span>{low > 0 && <div className="hidden text-xs text-amber-600 sm:block">{low} variants low</div>}</td>
                  <td className="hidden tabular-nums lg:table-cell">{p.sold}</td>
                  <td className="hidden sm:table-cell"><span className={`badge ${p.active ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" : "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"}`}>{p.active ? "Active" : "Archived"}</span></td>
                  <td className="p-2 text-right sm:p-3"><div className="flex justify-end gap-1"><Link href={`/admin/products/${p.id}`} className="btn-ghost hidden px-3 py-1.5 text-xs sm:inline-flex">Edit</Link><DeleteProduct id={p.id} name={p.name} /></div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
