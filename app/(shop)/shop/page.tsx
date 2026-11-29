import { Suspense } from "react";
import { SearchX } from "lucide-react";
import Link from "next/link";
import ProductCard from "@/components/ProductCard";
import ShopFilters, { SortSelect } from "@/components/ShopFilters";
import { Empty } from "@/components/ui";
import { queryProducts, SORTS, type Filters } from "@/lib/catalog";
import { getCategories, getT } from "@/lib/server-utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shop" };

export default async function Shop({ searchParams }: { searchParams: Promise<Filters> }) {
  const f = await searchParams;
  const t = await getT();
  const { items, facets } = queryProducts(f);
  const cats = getCategories(true);
  const cat = getCategories().find((c) => c.slug === f.category);
  const title = f.q ? `Results for “${f.q}”` : f.sale === "flash" ? "Flash sale" : cat?.label ?? (f.sort === "new" ? "New in" : "Shop all");

  return (
    <div className="mx-auto max-w-7xl px-4 pt-6">
      <nav className="text-xs text-zinc-500"><Link href="/" className="hover:text-zinc-900 dark:hover:text-white">Home</Link><span className="mx-1.5">/</span>{cat ? <><Link href="/shop" className="hover:text-zinc-900 dark:hover:text-white">Shop</Link><span className="mx-1.5">/</span><span className="text-zinc-900 dark:text-white">{cat.label}</span></> : <span className="text-zinc-900 dark:text-white">Shop</span>}</nav>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight md:text-[42px]">{title}</h1>
          <p className="mt-1 text-sm text-zinc-500">{cat?.tagline ? `${cat.tagline} · ` : ""}{t("common.results", { n: items.length })}</p>
        </div>
      </div>
      {!f.q && cats.length > 1 && (
        <div className="no-scrollbar -mx-4 mt-5 flex gap-2 overflow-x-auto px-4">
          <Link href="/shop" className={`chip shrink-0 ${!f.category ? "chip-on" : ""}`}>All</Link>
          {cats.map((c) => <Link key={c.slug} href={`/shop?category=${c.slug}`} className={`chip shrink-0 ${f.category === c.slug ? "chip-on" : ""}`}>{c.label}</Link>)}
        </div>
      )}
      <Suspense>
        <div className="mt-6 gap-8 lg:flex">
          <ShopFilters facets={facets} />
          <div className="min-w-0 flex-1">
            <div className="mb-4 mt-3 flex items-center justify-end gap-3 lg:mt-0">
              <SortSelect sorts={SORTS} />
            </div>
            {items.length === 0 ? (
              <Empty icon={<SearchX className="size-7" />} title="No matches found"><p className="text-sm text-zinc-500">Try removing a filter or searching for something else.</p><Link href="/shop" className="btn-primary">Clear everything</Link></Empty>
            ) : (
              <div className="grid grid-cols-2 gap-x-3 gap-y-9 sm:grid-cols-3 md:gap-x-5 xl:grid-cols-4">
                {items.map((p, i) => <ProductCard key={p.id} p={p} priority={i < 8} />)}
              </div>
            )}
          </div>
        </div>
      </Suspense>
    </div>
  );
}
