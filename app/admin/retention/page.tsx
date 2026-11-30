import { pageUser } from "@/lib/auth";
import Link from "next/link";
import { BellRing, Coins, Gift, Repeat, ShoppingBag, Users } from "lucide-react";
import ProductImage from "@/components/ProductImage";
import { Money } from "@/components/ui";
import { PageTitle } from "../_ui";
import { AbandonedBags, AdjustCoins, SegmentCard, SettingsForm } from "./Retention";
import { retentionData } from "./data";

export const dynamic = "force-dynamic";
export const metadata = { title: "Retention" };

export default async function RetentionPage() {
  await pageUser("/admin/retention", "admin"); // layouts don't re-run on client navigation, so each page guards itself
  const x = retentionData();
  const { settings: r, bags } = x;
  const kpis = [
    { label: "Repeat purchase rate", value: `${x.repeatRate}%`, sub: `${x.repeaters} of ${x.buyers} buyers`, icon: Repeat },
    { label: "Coins outstanding", value: <Money v={x.outstanding} />, sub: `${x.outstanding.toLocaleString("en-IN")} coins (liability)`, icon: Coins },
    { label: "Redeemed · 30 days", value: <Money v={x.redeemed30} />, sub: `${x.redeemed30.toLocaleString("en-IN")} coins`, icon: Gift },
    { label: "Referral sign-ups", value: x.referred, sub: `${x.referralsConverted} converted to a delivered order`, icon: Users },
    { label: "Back-in-stock alerts", value: x.waiting, sub: `${x.notified} already notified`, icon: BellRing },
    { label: "Abandoned bags", value: bags.length, sub: <><Money v={bags.reduce((s, b) => s + b.value, 0)} /> waiting</>, icon: ShoppingBag },
  ];

  return (
    <div className="space-y-8">
      <PageTitle title="Retention" />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {kpis.map(({ label, value, sub, icon: I }) => (
          <div key={label} className="card p-4">
            <div className="flex items-center justify-between text-xs font-semibold uppercase text-zinc-500">{label}<I className="size-4" /></div>
            <p className="mt-2 text-2xl font-bold tabular-nums">{value}</p>
            <p className="mt-0.5 text-xs text-zinc-500">{sub}</p>
          </div>
        ))}
      </div>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Customer segments</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {x.segments.map((s) => <SegmentCard key={s.id} segment={s.id} label={s.label} hint={s.hint} count={s.count} share={s.share} avgSpend={s.avgSpend} />)}
        </div>
        <p className="mt-2 text-xs text-zinc-500">At risk = no order in {r.segments.atRiskDays}–{r.segments.churnDays} days · Churned = over {r.segments.churnDays} days · VIP = {r.segments.vipOrders}+ orders. Offers create a one-time personal coupon for everyone in the segment.</p>
      </section>

      <section>
        <h2 className="mb-1 text-lg font-semibold">Abandoned bags</h2>
        <p className="mb-3 text-sm text-zinc-500">Logged-in shoppers whose bag has been untouched for {r.abandonedCart.afterHours}h+.{!r.abandonedCart.enabled && " Reminders are switched off in settings."}</p>
        <AbandonedBags bags={bags} coupons={x.coupons} />
      </section>

      <section>
        <h2 className="mb-1 text-lg font-semibold">Back-in-stock demand</h2>
        <p className="mb-3 text-sm text-zinc-500">Restocking a variant automatically notifies everyone waiting for it.</p>
        {x.demand.length === 0 ? <p className="card p-6 text-center text-sm text-zinc-500">No one is waiting on a sold-out size.</p> : (
          <div className="card divide-y divide-zinc-100 dark:divide-zinc-800">
            {x.demand.map((e) => (
              <div key={`${e.productId}${e.color}${e.size}`} className="flex items-center gap-3 p-3">
                <div className="h-14 w-11 shrink-0 overflow-hidden rounded-lg"><ProductImage src={e.image} alt="" /></div>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{e.name ?? "Deleted product"}</p><p className="text-xs text-zinc-500">{e.color} · {e.size} · stock {e.stock}</p></div>
                <span className="badge bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">{e.waiting} waiting</span>
                {e.name && <Link href={`/admin/products/${e.productId}`} className="btn-ghost px-3 py-1.5 text-xs">Restock</Link>}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-4 font-semibold">Loyalty tiers</h2>
          <div className="space-y-3">
            {x.tiers.map((t) => (
              <div key={t.name}>
                <div className="flex justify-between text-sm"><span className="flex items-center gap-2 font-medium"><span className="size-3 rounded-full" style={{ background: t.color }} />{t.name} <span className="text-xs text-zinc-500">from <Money v={t.minSpend} /> · {t.multiplier}× coins</span></span><span className="tabular-nums">{t.n}</span></div>
                <div className="mt-1 h-2 rounded-full bg-zinc-100 dark:bg-zinc-800"><div className="h-full rounded-full" style={{ width: `${x.customers ? (t.n / x.customers) * 100 : 0}%`, background: t.color }} /></div>
              </div>
            ))}
          </div>
        </div>
        <div className="card p-5">
          <h2 className="mb-3 font-semibold">Top coin holders</h2>
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {x.topHolders.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate"><b>{c.name}</b> <span className="text-xs" style={{ color: c.tierColor }}>{c.tier}</span></span>
                <span className="tabular-nums font-semibold">🪙 {c.coins.toLocaleString("en-IN")}</span>
                <AdjustCoins userId={c.id} name={c.name} />
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Program settings</h2>
        <SettingsForm initial={r} />
      </section>
    </div>
  );
}
