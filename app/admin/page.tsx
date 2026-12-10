import Link from "next/link";
import {
  AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, Banknote, Boxes, CheckCircle2, Circle, IndianRupee, MessageSquare,
  PackageCheck, PackageOpen, Receipt, RotateCcw, ShoppingBag, ShoppingCart, Truck, UserPlus, Users,
} from "lucide-react";
import ProductImage from "@/components/ProductImage";
import { Money } from "@/components/ui";
import { pageUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { STATUS_LABEL } from "@/lib/server-utils";
import { STATUS_TONE } from "./_ui";
import { change, dashboardStats, rangeOf, RANGES, type Delta, type RangeKey } from "./dashboard";
import QuickRestock from "./QuickRestock";
import { SEGMENTS, segmentCustomers, type Segment } from "./retention/segments";

export const dynamic = "force-dynamic";

const IN = "en-IN", TZ = "Asia/Kolkata";
const PAY_LABEL: Record<string, string> = { upi: "UPI", card: "Card", netbanking: "Net banking", wallet: "Wallet", cod: "Cash on delivery" };
const SEGMENT_TONE: Record<Segment, string> = { vip: "bg-amber-500", active: "bg-emerald-500", new: "bg-sky-500", at_risk: "bg-orange-500", churned: "bg-rose-500", never: "bg-zinc-400" };

function Trend({ d, vs }: { d: Delta; vs: string }) {
  const pct = change(d);
  if (pct === 0) return <span className="text-xs text-zinc-500">No change {vs}</span>;
  if (pct === null) return <span className="text-xs font-medium text-emerald-600">New {vs}</span>;
  const up = pct > 0;
  return (
    <span className="flex items-center gap-1 text-xs text-zinc-500">
      <span className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold ${up ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300" : "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300"}`}>
        {up ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}{Math.abs(pct)}%
      </span>
      {vs}
    </span>
  );
}

function Panel({ title, action, children, className = "" }: { title: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card p-5 ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-semibold">{title}</h2>{action}</div>
      {children}
    </section>
  );
}
const More = ({ href, children = "View all" }: { href: string; children?: React.ReactNode }) => (
  <Link href={href} className="flex shrink-0 items-center gap-1 text-sm font-medium text-brand-600 hover:underline">{children}<ArrowRight className="size-3.5" /></Link>
);
const Empty = ({ children }: { children: React.ReactNode }) => <p className="py-6 text-center text-sm text-zinc-500">{children}</p>;

/** Label + value + proportional bar: the one list style used for payments, cities, segments and the funnel. */
function BarRow({ label, value, share, tone = "bg-brand-500" }: { label: React.ReactNode; value: React.ReactNode; share: number; tone?: string }) {
  return (
    <li>
      <div className="flex justify-between gap-3 text-sm"><span className="truncate">{label}</span><span className="shrink-0 tabular-nums text-zinc-500">{value}</span></div>
      <div className="mt-1.5 h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800"><div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(share > 0 ? 3 : 0, Math.min(100, share * 100))}%` }} /></div>
    </li>
  );
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const me = await pageUser("/admin", "admin"); // layouts don't re-run on client navigation, so each page guards itself
  const range: RangeKey = rangeOf((await searchParams).range);
  const d = db(), now = Date.now();
  const s = dashboardStats(d, range, now);
  const vs = range === "today" ? "vs yesterday" : `vs previous ${RANGES[range]}`;
  const hour = Number(new Date(now).toLocaleString(IN, { hour: "numeric", hour12: false, timeZone: TZ }));
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const users = new Map(d.users.map((u) => [u.id, u]));

  const peak = Math.max(1, ...s.buckets.map((b) => b.revenue));
  const bucketLabel = (t: number, long = false) =>
    range === "today" ? new Date(t).toLocaleTimeString(IN, { hour: "numeric", timeZone: TZ }).replace(" ", "").toLowerCase()
      : new Date(t).toLocaleDateString(IN, long || range === "90d" ? { day: "numeric", month: "short", timeZone: TZ } : { day: "numeric", timeZone: TZ });
  const every = Math.ceil(s.buckets.length / 12); // at most ~12 axis labels

  const segRows = segmentCustomers(d, now);
  const segments = (Object.keys(SEGMENTS) as Segment[]).map((k) => ({ k, label: SEGMENTS[k].label, n: segRows.filter((c) => c.segment === k).length }));

  const kpis = [
    { label: "Revenue", value: <Money v={s.kpis.revenue.value} />, d: s.kpis.revenue, icon: IndianRupee, tone: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300" },
    { label: "Orders", value: s.kpis.orders.value.toLocaleString(IN), d: s.kpis.orders, icon: ShoppingCart, tone: "bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300" },
    { label: "Avg. order value", value: <Money v={s.kpis.aov.value} />, d: s.kpis.aov, icon: Receipt, tone: "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300" },
    { label: "New customers", value: s.kpis.newCustomers.value.toLocaleString(IN), d: s.kpis.newCustomers, icon: UserPlus, tone: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300" },
  ];

  const t = s.todo;
  const todo = [
    { n: t.toPack, label: "Orders to pack", hint: "New orders waiting", href: "/admin/orders?status=placed", icon: PackageOpen },
    { n: t.toShip, label: "Ready to ship", hint: "Packed, assign a rider", href: "/admin/orders?status=packed", icon: PackageCheck },
    { n: t.returns, label: "Returns to review", hint: "Approve or reject", href: "/admin/orders?status=returns", icon: RotateCcw },
    { n: t.tickets, label: "Open support tickets", hint: "Customers waiting for a reply", href: "/admin/support", icon: MessageSquare },
    { n: t.outOfStock + t.lowStock, label: "Stock alerts", hint: `${t.outOfStock} sold out · ${t.lowStock} running low`, href: "/admin/products", icon: Boxes },
    { n: t.bags, label: "Abandoned bags", hint: <>Worth <Money v={t.bagsValue} /> · send a reminder</>, href: "/admin/retention", icon: ShoppingBag },
  ];
  const pending = todo.filter((x) => x.n > 0);
  const setupLeft = s.setup.filter((x) => !x.done);
  const funnelTop = Math.max(1, ...s.funnel.map((f) => f.n));
  const payTotal = Math.max(1, s.payments.reduce((a, p) => a + p.revenue, 0));
  const cityTop = Math.max(1, ...s.cities.map((c) => c.revenue));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">{greeting}, {me.name.split(" ")[0]}</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {new Date(now).toLocaleDateString(IN, { weekday: "long", day: "numeric", month: "long", timeZone: TZ })} ·{" "}
            {pending.length ? `${pending.length} thing${pending.length > 1 ? "s" : ""} need your attention` : "you're all caught up"}
          </p>
        </div>
        <nav aria-label="Date range" className="flex rounded-full border border-zinc-200 bg-white p-1 text-sm dark:border-zinc-800 dark:bg-zinc-900">
          {(Object.keys(RANGES) as RangeKey[]).map((k) => (
            <Link key={k} href={k === "7d" ? "/admin" : `/admin?range=${k}`} scroll={false} aria-current={k === range ? "true" : undefined}
              className={`rounded-full px-3 py-1.5 font-medium transition ${k === range ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "text-zinc-500 hover:text-zinc-900 dark:hover:text-white"}`}>{RANGES[k]}</Link>
          ))}
        </nav>
      </div>

      {setupLeft.length > 0 && (
        <section className="card overflow-hidden" aria-labelledby="setup-h">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 bg-brand-500/5 px-5 py-4 dark:border-zinc-800">
            <div><h2 id="setup-h" className="font-semibold">Finish setting up your store</h2><p className="text-sm text-zinc-500">{s.setup.length - setupLeft.length} of {s.setup.length} done</p></div>
            <div className="h-2 w-40 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"><div className="h-full rounded-full bg-brand-500" style={{ width: `${((s.setup.length - setupLeft.length) / s.setup.length) * 100}%` }} /></div>
          </div>
          <ul className="grid gap-x-6 p-3 sm:grid-cols-2">
            {s.setup.map((x) => (
              <li key={x.label}>
                {x.done
                  ? <span className="flex items-center gap-2.5 px-2 py-2 text-sm text-zinc-400 line-through"><CheckCircle2 className="size-4 shrink-0 text-emerald-500" />{x.label}</span>
                  : <Link href={x.href} className="flex items-center gap-2.5 rounded-xl px-2 py-2 text-sm font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800"><Circle className="size-4 shrink-0 text-zinc-300 dark:text-zinc-600" /><span className="flex-1">{x.label}</span><ArrowRight className="size-3.5 text-zinc-400" /></Link>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map(({ label, value, d: delta, icon: Icon, tone }) => (
          <div key={label} className="card p-4 sm:p-5">
            <div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{label}</span><span className={`grid size-8 place-items-center rounded-full ${tone}`}><Icon className="size-4" /></span></div>
            <p className="mt-2 text-2xl font-bold tabular-nums sm:text-3xl">{value}</p>
            <div className="mt-2"><Trend d={delta} vs={vs} /></div>
          </div>
        ))}
      </div>

      <Panel title={<span className="flex items-center gap-2">{pending.length > 0 ? <AlertTriangle className="size-4 text-amber-500" /> : <CheckCircle2 className="size-4 text-emerald-500" />}Needs your attention</span>}
        action={t.codToCollect > 0 && <span className="flex items-center gap-1.5 text-xs text-zinc-500"><Banknote className="size-4" />Cash to collect: <b className="text-zinc-900 dark:text-white"><Money v={t.codToCollect} /></b></span>}>
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {todo.map(({ n, label, hint, href, icon: Icon }) => (
            <li key={label}>
              <Link href={href} className={`flex items-center gap-3 rounded-xl border p-3 transition hover:border-zinc-900 dark:hover:border-zinc-300 ${n > 0 ? "border-amber-200 bg-amber-50/60 dark:border-amber-900/50 dark:bg-amber-900/10" : "border-zinc-200 dark:border-zinc-800"}`}>
                <span className={`grid size-10 shrink-0 place-items-center rounded-full ${n > 0 ? "bg-amber-500 text-white" : "bg-zinc-100 text-zinc-400 dark:bg-zinc-800"}`}><Icon className="size-5" /></span>
                <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{label}</span><span className="block truncate text-xs text-zinc-500">{n > 0 ? hint : "Nothing pending"}</span></span>
                <span className={`text-xl font-bold tabular-nums ${n > 0 ? "" : "text-zinc-300 dark:text-zinc-600"}`}>{n}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title={`Revenue · ${range === "today" ? "today by hour" : `last ${RANGES[range]}`}`}
          action={<span className="text-sm text-zinc-500"><b className="text-zinc-900 dark:text-white"><Money v={s.kpis.revenue.value} /></b> · {s.kpis.orders.value} orders{s.cancelled > 0 && ` · ${s.cancelled} cancelled/returned`}</span>}>
          <div className="flex h-56 items-end gap-1 sm:gap-1.5" role="list" aria-label="Revenue chart">
            {s.buckets.map((b, i) => (
              <div key={b.from} role="listitem" aria-label={`${bucketLabel(b.from, true)}: ${b.orders} orders`} className="group relative flex h-full min-w-0 flex-1 flex-col justify-end">
                <div className={`pointer-events-none absolute -top-1 z-10 -translate-y-full whitespace-nowrap rounded-lg bg-zinc-900 px-2 py-1 text-[11px] text-white opacity-0 shadow-lg transition group-hover:opacity-100 dark:bg-white dark:text-zinc-900 ${i < s.buckets.length / 2 ? "left-0" : "right-0"}`}>
                  <b>{bucketLabel(b.from, true)}</b> · <Money v={b.revenue} /> · {b.orders} order{b.orders === 1 ? "" : "s"}
                </div>
                <div className={`w-full rounded-t-md transition ${b.revenue ? "bg-gradient-to-t from-brand-600 to-brand-400 group-hover:from-brand-700 group-hover:to-brand-500" : "bg-zinc-100 dark:bg-zinc-800"}`} style={{ height: `${Math.max(2, (b.revenue / peak) * 100)}%` }} />
                <span className="mt-1.5 h-3 truncate text-center text-[10px] text-zinc-500">{i % every === 0 ? bucketLabel(b.from) : ""}</span>
              </div>
            ))}
          </div>
          {s.kpis.orders.value === 0 && <p className="mt-3 text-center text-sm text-zinc-500">No sales in this period yet.</p>}
        </Panel>

        <Panel title="Order pipeline" action={<More href="/admin/orders" />}>
          <ul className="space-y-3">
            {[
              { n: t.toPack, label: "New · to pack", icon: PackageOpen, href: "/admin/orders?status=placed" },
              { n: t.toShip, label: "Packed · to ship", icon: PackageCheck, href: "/admin/orders?status=packed" },
              { n: t.inTransit, label: "On the way", icon: Truck, href: "/admin/orders?status=shipped" },
              { n: t.returns, label: "Return requests", icon: RotateCcw, href: "/admin/orders?status=returns" },
            ].map(({ n, label, icon: Icon, href }) => (
              <li key={label}><Link href={href} className="flex items-center gap-3 rounded-xl p-2 hover:bg-zinc-50 dark:hover:bg-zinc-800"><Icon className="size-4 text-zinc-400" /><span className="flex-1 text-sm">{label}</span><span className="font-semibold tabular-nums">{n}</span></Link></li>
            ))}
          </ul>
          <h3 className="mb-3 mt-5 border-t border-zinc-100 pt-4 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:border-zinc-800">How customers paid</h3>
          {s.payments.length ? (
            <ul className="space-y-3">{s.payments.map((p) => <BarRow key={p.key} label={PAY_LABEL[p.key] ?? p.key} value={<>{p.orders} · <Money v={p.revenue} /></>} share={p.revenue / payTotal} tone="bg-zinc-900 dark:bg-white" />)}</ul>
          ) : <Empty>No payments in this period.</Empty>}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title={<span className="flex items-center gap-2"><Users className="size-4 text-zinc-400" />Customers</span>} action={<More href="/admin/customers" />}>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            {[
              ["Total customers", s.customers.total.toLocaleString(IN)],
              ["Active this week", s.customers.activeNow.toLocaleString(IN)],
              [`Buyers · ${RANGES[range].toLowerCase()}`, `${s.customers.buyers} (${s.customers.returning} returning)`],
              ["Repeat purchase rate", `${s.customers.repeatRate}%`],
            ].map(([k, v]) => <div key={k} className="rounded-xl bg-zinc-50 p-3 dark:bg-zinc-800/50"><dt className="text-xs text-zinc-500">{k}</dt><dd className="mt-0.5 font-semibold tabular-nums">{v}</dd></div>)}
          </dl>
          <h3 className="mb-3 mt-5 text-xs font-semibold uppercase tracking-wide text-zinc-500">Segments</h3>
          <ul className="space-y-3">{segments.map((g) => <BarRow key={g.k} label={g.label} value={g.n} share={segRows.length ? g.n / segRows.length : 0} tone={SEGMENT_TONE[g.k]} />)}</ul>
        </Panel>

        <Panel title="Top customers" action={<More href="/admin/retention">Win-back offers</More>}>
          {s.customers.top.length ? (
            <ol className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {s.customers.top.map((c, i) => (
                <li key={c.id}>
                  <Link href={`/admin/customers/${c.id}`} className="flex items-center gap-3 py-2.5 hover:text-brand-600">
                    <span className={`grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold ${i === 0 ? "bg-amber-400 text-amber-950" : "bg-zinc-200 dark:bg-zinc-700"}`}>{c.name[0]?.toUpperCase()}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{c.name}</span><span className="block text-xs text-zinc-500">{c.orders} order{c.orders === 1 ? "" : "s"} · last {new Date(c.last).toLocaleDateString(IN, { day: "numeric", month: "short", timeZone: TZ })}</span></span>
                    <Money v={c.spend} className="text-sm font-semibold" />
                  </Link>
                </li>
              ))}
            </ol>
          ) : <Empty>Your best customers will show here after the first order.</Empty>}
        </Panel>

        <Panel title="New sign-ups" action={<span className="text-sm text-zinc-500">{s.customers.new} in {RANGES[range].toLowerCase()}</span>}>
          {s.customers.recent.length ? (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {s.customers.recent.map((c) => (
                <li key={c.id}>
                  <Link href={`/admin/customers/${c.id}`} className="flex items-center gap-3 py-2.5 hover:text-brand-600">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-zinc-200 text-sm font-semibold dark:bg-zinc-700">{c.name[0]?.toUpperCase()}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{c.name}</span><span className="block truncate text-xs text-zinc-500">{c.contact || "No contact"}</span></span>
                    <span className="shrink-0 text-right text-xs text-zinc-500">{new Date(c.createdAt).toLocaleDateString(IN, { day: "numeric", month: "short", timeZone: TZ })}<span className={`block font-medium ${c.orders ? "text-emerald-600" : ""}`}>{c.orders ? `${c.orders} order${c.orders === 1 ? "" : "s"}` : "No order yet"}</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <Empty>No customers have signed up yet.</Empty>}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title="Shopping funnel" action={<More href="/admin/analytics">Analytics</More>}>
          <ul className="space-y-3">
            {s.funnel.map((f, i) => {
              const prev = s.funnel[i - 1]?.n;
              return <BarRow key={f.label} label={f.label} value={<>{f.n.toLocaleString(IN)}{i > 0 && prev ? <span className="ml-1.5 text-xs">({Math.min(100, Math.round((f.n / prev) * 100))}%)</span> : null}</>} share={f.n / funnelTop} />;
            })}
          </ul>
          <p className="mt-4 text-xs text-zinc-500">Each % is the share that moved on from the step above it.</p>
        </Panel>

        <Panel title="Top cities">
          {s.cities.length ? <ul className="space-y-3">{s.cities.map((c) => <BarRow key={c.key} label={c.key} value={<>{c.orders} · <Money v={c.revenue} /></>} share={c.revenue / cityTop} tone="bg-sky-500" />)}</ul> : <Empty>No orders in this period.</Empty>}
        </Panel>

        <Panel title="Best sellers" action={<More href="/admin/products" />}>
          {s.topProducts.length ? (
            <ul className="space-y-1">
              {s.topProducts.map(({ p, qty, revenue }) => (
                <li key={p!.id}>
                  <Link href={`/admin/products/${p!.id}`} className="flex items-center gap-3 rounded-xl p-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800">
                    <div className="size-11 shrink-0 overflow-hidden rounded-lg"><ProductImage src={p!.colors[0].images[0]} alt={p!.name} /></div>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{p!.name}</span><span className="block text-xs text-zinc-500">{qty} sold</span></span>
                    <Money v={revenue} className="text-sm font-semibold" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : <Empty>Nothing sold in this period.</Empty>}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title={<span className="flex items-center gap-2">Quick restock <span className="badge bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">{s.low.length}</span></span>}>
          <p className="-mt-2 text-xs text-zinc-500">Saving a restock also alerts customers waiting for it.</p>
          <ul className="mt-2 max-h-80 divide-y divide-zinc-100 overflow-y-auto dark:divide-zinc-800">
            {s.low.length === 0 && <li><Empty>All variants are well stocked.</Empty></li>}
            {s.low.map(({ p, v }) => <QuickRestock key={v.sku} productId={p.id} sku={v.sku} name={p.name} variant={`${v.color} · ${v.size}`} stock={v.stock} />)}
          </ul>
        </Panel>

        <Panel className="lg:col-span-2" title="Recent orders" action={<More href="/admin/orders" />}>
          {s.recent.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-left text-xs uppercase text-zinc-500"><tr><th className="pb-2 font-semibold">Order</th><th className="pb-2 font-semibold">Customer</th><th className="pb-2 font-semibold">Payment</th><th className="pb-2 font-semibold">Status</th><th className="pb-2 text-right font-semibold">Total</th></tr></thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {s.recent.map((o) => (
                    <tr key={o.id}>
                      <td className="py-2.5"><Link href={`/admin/orders?q=${o.ref}`} className="font-mono text-xs font-semibold hover:text-brand-600">{o.ref}</Link><div className="text-xs text-zinc-500">{new Date(o.createdAt).toLocaleString(IN, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: TZ })}</div></td>
                      <td><Link href={`/admin/customers/${o.userId}`} className="hover:text-brand-600">{users.get(o.userId)?.name ?? "—"}</Link><div className="text-xs text-zinc-500">{o.address.city} · {o.items.reduce((a, i) => a + i.qty, 0)} item{o.items.reduce((a, i) => a + i.qty, 0) === 1 ? "" : "s"}</div></td>
                      <td><span className="text-xs">{PAY_LABEL[o.payment.method] ?? o.payment.method}</span><div className={`text-xs ${o.payment.status === "paid" ? "text-emerald-600" : o.payment.status === "refunded" ? "text-zinc-500" : "text-amber-600"}`}>{o.payment.status}</div></td>
                      <td><span className={`badge ${STATUS_TONE[o.status]}`}>{STATUS_LABEL[o.status]}</span></td>
                      <td className="text-right font-semibold"><Money v={o.totals.total} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty>Orders will appear here as soon as customers start buying.</Empty>}
        </Panel>
      </div>
    </div>
  );
}
