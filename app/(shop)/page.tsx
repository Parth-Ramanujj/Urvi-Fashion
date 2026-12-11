import Link from "next/link";
import { ArrowRight, RotateCcw, ShieldCheck, Truck, Zap } from "lucide-react";
import HeroCarousel from "@/components/HeroCarousel";
import ProductImage from "@/components/ProductImage";
import { ProductRail } from "@/components/ProductCard";
import { Countdown } from "@/components/ui";
import { cardData, personalRails } from "@/lib/catalog";
import { activePlan, envSwitch } from "@/lib/retention-core";
import { memberProgram } from "@/lib/brand";
import { getBrand, getCategories, getT } from "@/lib/server-utils";
import { db } from "@/lib/db";
import { MobileTop } from "@/components/HomeExtras";
import { currentUser } from "@/lib/auth";
import { flashActive, RETURN_WINDOW_DAYS } from "@/lib/pricing";

export const dynamic = "force-dynamic";
export const metadata = { alternates: { canonical: "/" } };

function Section({ title, eyebrow, href, children }: { title: string; eyebrow?: string; href?: string; children: React.ReactNode }) {
  return (
    <section className="mx-auto mt-16 max-w-7xl px-4 md:mt-24">
      <div className="mb-6 flex items-end justify-between gap-3">
        <div>
          {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
          <h2 className="font-display text-2xl font-semibold tracking-tight md:text-[34px]">{title}</h2>
        </div>
        {href && <Link href={href} className="group inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white">View all <ArrowRight className="size-4 transition group-hover:translate-x-0.5" /></Link>}
      </div>
      {children}
    </section>
  );
}

export default async function Home() {
  const t = await getT();
  const d = db();
  const brand = getBrand();
  const ps = d.products.filter((p) => p.active);
  const top = (fn: (a: (typeof ps)[number], b: (typeof ps)[number]) => number, n = 10) => [...ps].sort(fn).slice(0, n).map(cardData);
  const flash = ps.filter((p) => flashActive(p));
  const flashEnds = Math.min(...flash.map((p) => p.flashSale!.endsAt));
  const cats = getCategories(true).map((c) => {
    const items = ps.filter((p) => p.category === c.slug);
    return { ...c, items, image: c.image ?? items[0]?.colors[0]?.images[0] };
  }).filter((c) => c.items.length);
  const user = await currentUser();
  const welcome = d.coupons.filter((c) => c.active && (!c.expiresAt || c.expiresAt > Date.now())).sort((a, b) => a.minOrder - b.minOrder)[0];
  const brands = [...new Set(ps.map((p) => p.brand))];

  const personal = user ? personalRails(user.id) : null;
  const plusPlans = d.retention.membership?.enabled ? d.retention.membership.plans.filter((p) => p.active) : [];
  const isMember = !!activePlan(d, user);
  const first = user?.name.split(" ")[0];
  const free = d.delivery?.freeAbove;

  return (
    <div className="md:pt-2">
      <MobileTop />
      <div className="mx-auto mt-3 max-w-7xl px-3 md:mt-2 md:px-4"><HeroCarousel banners={d.banners.filter((b) => b.active !== false)} /></div>

      {/* Category tiles — order, names, photos and visibility come from Admin → Categories */}
      {cats.length > 0 && (
        <section className="mx-auto mt-10 max-w-7xl px-4 md:mt-16">
          <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 md:mx-0 md:grid md:gap-5 md:overflow-visible md:px-0" style={{ gridTemplateColumns: `repeat(${Math.min(cats.length, 6)}, minmax(0, 1fr))` }}>
            {cats.map((c) => (
              <Link key={c.slug} href={`/shop?category=${c.slug}`} className="group w-[38vw] shrink-0 snap-start sm:w-[28vw] md:w-auto">
                <div className="aspect-[4/5] overflow-hidden rounded-xl bg-surface">
                  {c.image && <ProductImage src={c.image} alt={c.label} className="transition duration-700 ease-out group-hover:scale-105" />}
                </div>
                <p className="mt-3 text-sm font-semibold md:text-base">{c.label}</p>
                <p className="text-xs text-zinc-500">{c.items.length} styles</p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Service promises */}
      <div className="mx-auto mt-12 grid max-w-7xl grid-cols-3 divide-x divide-zinc-200 border-y border-zinc-200 px-0 dark:divide-zinc-800 dark:border-zinc-800 md:mt-16">
        {[
          [Truck, free ? `Free delivery over ₹${free}` : "Fast delivery", "Shipped in 24–48 hrs"],
          [RotateCcw, `Easy ${RETURN_WINDOW_DAYS}-day returns`, "Size exchange, no fuss"],
          [ShieldCheck, "Secure checkout", envSwitch("ONLINE_PAYMENTS") ? "UPI, cards & COD" : "Cash on Delivery"],
        ].map(([I, l, s]) => {
          const Icon = I as typeof Truck;
          return (
            <div key={l as string} className="flex flex-col items-center gap-1.5 px-2 py-5 text-center md:flex-row md:justify-center md:gap-3 md:text-left">
              <Icon className="size-5 shrink-0 text-zinc-700 dark:text-zinc-300" strokeWidth={1.5} />
              <span><span className="block text-xs font-semibold md:text-sm">{l as string}</span><span className="hidden text-xs text-zinc-500 md:block">{s as string}</span></span>
            </div>
          );
        })}
      </div>

      {personal && personal.forYou.length > 0 && <Section eyebrow="For you" title={`Picked for you, ${first}`}><ProductRail items={personal.forYou} /></Section>}
      {personal && personal.buyAgain.length > 0 && <Section eyebrow="Your favourites" title="Buy again" href="/account/orders"><ProductRail items={personal.buyAgain} /></Section>}

      <Section eyebrow="Just landed" title={t("home.new")} href="/shop?sort=new"><ProductRail items={top((a, b) => b.createdAt - a.createdAt)} /></Section>

      {flash.length > 0 && (
        <section className="mx-auto mt-16 max-w-7xl px-4 md:mt-24">
          <div className="rounded-2xl bg-zinc-900 p-5 text-white md:p-10 dark:bg-zinc-900">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="eyebrow mb-2 flex items-center gap-1.5 text-amber-300"><Zap className="size-3.5" />Limited time</p>
                <h2 className="font-display text-2xl font-semibold md:text-[34px]">{t("home.flash")}</h2>
              </div>
              <div className="flex items-center gap-3 text-sm text-white/70">{t("home.endsIn")}<Countdown endsAt={flashEnds} /></div>
            </div>
            <div className="[&_a]:text-white [&_.text-zinc-500]:text-white/60 [&_.text-zinc-800]:text-white"><ProductRail items={flash.map(cardData)} /></div>
          </div>
        </section>
      )}

      {/* One rail per category, in admin order */}
      {cats.map((c, i) => (
        <div key={c.slug}>
          <Section eyebrow={c.tagline || undefined} title={c.label} href={`/shop?category=${c.slug}`}>
            <ProductRail items={[...c.items].sort((a, b) => b.sold - a.sold || b.createdAt - a.createdAt).slice(0, 5).map(cardData)} />
          </Section>
          {i === 1 && welcome && (
            <section className="mx-auto mt-16 max-w-7xl px-4 md:mt-24">
              <div className="grid items-center gap-6 rounded-2xl bg-surface p-6 md:grid-cols-[1fr_auto] md:p-10 dark:bg-zinc-900">
                <div>
                  <p className="eyebrow mb-2">Welcome offer</p>
                  <p className="font-display text-2xl font-semibold md:text-3xl">{welcome.description}</p>
                  <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">Use code <span className="rounded border border-dashed border-zinc-400 px-1.5 py-0.5 font-mono font-semibold text-zinc-900 dark:text-white">{welcome.code}</span> at checkout{welcome.minOrder > 0 ? ` on orders over ₹${welcome.minOrder}` : ""}.</p>
                </div>
                <Link href="/shop" className="btn-primary justify-self-start px-7 py-3">Start shopping</Link>
              </div>
            </section>
          )}
        </div>
      ))}

      {plusPlans.length > 0 && !isMember && (
        <section className="mx-auto mt-16 max-w-7xl px-4 md:mt-24">
          <Link href="/membership" className="group flex flex-col gap-4 rounded-2xl border border-zinc-200 p-6 transition hover:border-zinc-900 md:flex-row md:items-center md:p-8 dark:border-zinc-800 dark:hover:border-zinc-500">
            <span className="flex-1">
              <span className="eyebrow mb-2 block">Membership</span>
              <span className="block font-display text-2xl font-semibold">Join {memberProgram(brand)}</span>
              <span className="mt-1 block text-sm text-zinc-600 dark:text-zinc-400">Up to {Math.max(...plusPlans.map((p) => p.discountPct))}% extra off and free delivery on every order · from ₹{Math.min(...plusPlans.map((p) => p.price))}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold">Learn more <ArrowRight className="size-4 transition group-hover:translate-x-1" /></span>
          </Link>
        </section>
      )}

      {brands.length > 1 && (
        <section className="mx-auto mt-16 max-w-7xl px-4 md:mt-24">
          <p className="eyebrow mb-4 text-center">Labels we carry</p>
          <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-3">
            {brands.map((b) => <Link key={b} href={`/shop?brand=${encodeURIComponent(b)}`} className="font-display text-xl font-semibold text-zinc-400 transition hover:text-zinc-900 md:text-2xl dark:hover:text-white">{b}</Link>)}
          </div>
        </section>
      )}
    </div>
  );
}
