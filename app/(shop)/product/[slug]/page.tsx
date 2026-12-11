import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductRail } from "@/components/ProductCard";
import ProductView from "@/components/pdp/ProductView";
import Reviews from "@/components/pdp/Reviews";
import { currentUser } from "@/lib/auth";
import { cardData } from "@/lib/catalog";
import { db } from "@/lib/db";
import { pctOff, unitPrice } from "@/lib/pricing";
import { gujaratiTerms } from "@/lib/local-terms";
import { getBrand, getT, categoryLabel, siteUrl } from "@/lib/server-utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = db().products.find((x) => x.slug === slug && x.active);
  if (!p) return {};
  const img = p.colors.flatMap((c) => c.images).find((i) => !i.startsWith("art:"));
  const price = unitPrice(p);
  // "Name – ₹1,599 (36% off)" style descriptions win more clicks in Google than a bare description.
  const seo = getBrand().seo;
  const gu = gujaratiTerms(`${categoryLabel(p.category)} ${p.subcategory}`);
  const description = `${p.name} — ₹${price.toLocaleString("en-IN")}${pctOff(p.mrp, price) ? ` (${pctOff(p.mrp, price)}% off)` : ""}${seo?.city ? ` at ${getBrand().name}, ${seo.city}` : ""}.${gu ? ` ${gu}${seo?.cityLocal ? ` ${seo.cityLocal}` : ""}.` : ""} ${p.description}`.slice(0, 200);
  return {
    title: `${p.name} – ${categoryLabel(p.category)}`,
    description,
    alternates: { canonical: `/product/${p.slug}` },
    openGraph: { title: p.name, description, url: `/product/${p.slug}`, images: img ? [img] : undefined },
    twitter: { card: "summary_large_image", title: p.name, description, images: img ? [img] : undefined },
  };
}

export default async function ProductPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ color?: string }> }) {
  const [{ slug }, { color }, user, t] = await Promise.all([params, searchParams, currentUser(), getT()]);
  const p = db().products.find((x) => x.slug === slug && x.active);
  if (!p) notFound();
  p.views++; // in-memory view counter (persisted on next write, avoids a DB write lock on every GET)

  const all = db().products.filter((x) => x.active && x.id !== p.id);
  const price = unitPrice(p);
  const similar = all.filter((x) => x.category === p.category).sort((a, b) => Math.abs(unitPrice(a) - price) - Math.abs(unitPrice(b) - price)).slice(0, 5);
  const upsell = all.filter((x) => x.kind === p.kind && unitPrice(x) > price).sort((a, b) => b.rating - a.rating).slice(0, 5);
  const completeLook = all.filter((x) => x.category !== p.category && (x.category === "accessories" || x.kind !== p.kind)).sort((a, b) => b.sold - a.sold).slice(0, 5);
  const reviews = db().reviews.filter((r) => r.productId === p.id).sort((a, b) => b.createdAt - a.createdAt);
  const purchased = !!user && db().orders.some((o) => o.userId === user.id && o.status === "delivered" && o.items.some((i) => i.productId === p.id));

  const site = await siteUrl();
  const pageUrl = `${site}/product/${p.slug}`;
  const ld = { "@context": "https://schema.org", "@type": "Product", name: p.name, brand: { "@type": "Brand", name: p.brand }, description: p.description, sku: p.id, url: pageUrl,
    image: p.colors[0]?.images.filter((i) => !i.startsWith("art:")).map((i) => new URL(i, site).toString()),
    ...(p.ratingCount > 0 ? { aggregateRating: { "@type": "AggregateRating", ratingValue: p.rating, reviewCount: p.ratingCount } } : {}),
    offers: { "@type": "Offer", url: pageUrl, priceCurrency: "INR", price, itemCondition: "https://schema.org/NewCondition", seller: { "@type": "Organization", name: getBrand().name }, availability: p.variants.some((v) => v.stock > 0) ? "https://schema.org/InStock" : "https://schema.org/OutOfStock" } };

  return (
    <div className="mx-auto max-w-7xl px-4 pt-4">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify([ld, {
        "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: site },
          { "@type": "ListItem", position: 2, name: categoryLabel(p.category), item: `${site}/shop?category=${encodeURIComponent(p.category)}` },
          { "@type": "ListItem", position: 3, name: p.name, item: pageUrl },
        ] }]).replace(/</g, "\\u003c") }} />
      <nav className="mb-4 text-xs text-zinc-500">
        <Link href="/" className="hover:text-zinc-900 dark:hover:text-white">Home</Link><span className="mx-1.5">/</span><Link href={`/shop?category=${p.category}`} className="hover:text-zinc-900 dark:hover:text-white">{categoryLabel(p.category)}</Link><span className="mx-1.5">/</span><span className="text-zinc-900 dark:text-white">{p.subcategory}</span>
      </nav>
      <ProductView
        p={{ ...p, price, off: pctOff(p.mrp, price) }}
        initialColor={p.colors.find((c) => c.name === color)?.name ?? p.colors[0].name}
        measurements={user?.measurements ?? null}
        freeAbove={db().delivery?.freeAbove}
      />
      <Reviews productId={p.id} rating={p.rating} count={p.ratingCount} reviews={reviews} canReview={!!user} purchased={purchased} title={t("pdp.reviews")} />
      {similar.length > 0 && <Rail title={t("pdp.youMayLike")}><ProductRail items={similar.map(cardData)} /></Rail>}
      {upsell.length > 0 && <Rail title="Something special"><ProductRail items={upsell.map(cardData)} /></Rail>}
      {completeLook.length > 0 && <Rail title="More to explore"><ProductRail items={completeLook.map(cardData)} /></Rail>}
    </div>
  );
}

function Rail({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="mt-20"><h2 className="mb-6 font-display text-2xl font-semibold tracking-tight md:text-3xl">{title}</h2>{children}</section>;
}
