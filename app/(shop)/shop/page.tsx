import { Suspense } from "react";
import { SearchX } from "lucide-react";
import Link from "next/link";
import ProductCard from "@/components/ProductCard";
import ShopFilters, { SortSelect } from "@/components/ShopFilters";
import { Empty } from "@/components/ui";
import { queryProducts, SORTS, type Filters } from "@/lib/catalog";
import { gujaratiTerms, gujlishTerms } from "@/lib/local-terms";
import { getBrand, getCategories, getT } from "@/lib/server-utils";

export const dynamic = "force-dynamic";
export async function generateMetadata({ searchParams }: { searchParams: Promise<Filters> }) {
  const f = await searchParams;
  const b = getBrand();
  const cat = getCategories(true).find((c) => c.slug === f.category);
  // City from Admin → Branding → SEO adds local intent ("Lehenga Choli in Harij") to the tab/Google title only.
  const city = b.seo?.city ? ` in ${b.seo.city}` : "";
  // Gujarati words for the category + town ("લહેંગા ચોળી હારીજ") so Gujarati searches match; Google-facing only.
  const gu = cat ? gujaratiTerms(cat.label) : "";
  const guPart = gu ? ` | ${gu}${b.seo?.cityLocal ? ` ${b.seo.cityLocal}` : ""}` : "";
  const title = f.q ? `Search: ${f.q}` : cat ? `${cat.label}${city}${guPart}` : f.sale === "flash" ? "Flash sale" : `Shop all${city}`;
  const description = (cat ? `${cat.label} at ${b.name}${b.seo?.city ? `, ${b.seo.city}` : ""}. ${gu ? `${gu} – ${b.name}${b.seo?.cityLocal ? `, ${b.seo.cityLocal}` : ""}. ` : ""}${cat.tagline || ""} ${b.description}` : b.description).replace(/\s+/g, " ").trim().slice(0, 200);
  // Only the plain shop and plain category pages are indexed; search results and filter/sort combinations are not.
  const filtered = Object.keys(f).some((k) => k !== "category" && f[k as keyof Filters]);
  return {
    title,
    description,
    keywords: cat ? [...gujlishTerms(cat.label), ...(b.seo?.city ? gujlishTerms(cat.label).slice(0, 3).map((t) => `${t} ${b.seo!.city!.toLowerCase()}`) : [])].join(", ") || undefined : undefined,
    alternates: { canonical: cat ? `/shop?category=${encodeURIComponent(cat.slug)}` : "/shop" },
    robots: filtered || (f.category && !cat) ? { index: false, follow: true } : undefined,
    openGraph: { title: `${title} · ${b.name}`, description, images: cat?.image ? [cat.image] : undefined },
  };
}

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
