// Everything the admin dashboard shows for a date range. Pure (no I/O) so it is checked in scripts/selfcheck.ts.
import type { DB, Order, PaymentMethod } from "../../lib/types.ts";

export const RANGES = { today: "Today", "7d": "7 days", "30d": "30 days", "90d": "90 days" } as const;
export type RangeKey = keyof typeof RANGES;
export const rangeOf = (v: string | undefined): RangeKey => (v && v in RANGES ? (v as RangeKey) : "7d");

const HOUR = 3_600_000, DAY = 24 * HOUR, IST = 5.5 * HOUR;
const COUNTED = (o: Order) => o.status !== "cancelled" && o.status !== "returned";
/** Midnight in India time, so "today" matches the shop's day wherever the server runs. */
export const startOfDay = (t: number) => Math.floor((t + IST) / DAY) * DAY - IST;

const sum = (os: Order[]) => os.reduce((s, o) => s + o.totals.total, 0);
export type Delta = { value: number; prev: number };

export function dashboardStats(d: DB, range: RangeKey, now = Date.now()) {
  const today = startOfDay(now);
  const days = range === "today" ? 1 : range === "7d" ? 7 : range === "30d" ? 30 : 90;
  const from = today - (days - 1) * DAY;
  const prevFrom = from - days * DAY;
  // "Today so far" is compared with yesterday up to the same time of day, otherwise the morning always looks down.
  const prevTo = range === "today" ? now - DAY : from;

  const inPeriod = d.orders.filter((o) => o.createdAt >= from);
  const sold = inPeriod.filter(COUNTED);
  const prevSold = d.orders.filter((o) => o.createdAt >= prevFrom && o.createdAt < prevTo && COUNTED(o));
  const customers = d.users.filter((u) => u.role === "customer");
  const newCustomers = customers.filter((u) => u.createdAt >= from);
  const aov = (os: Order[]) => (os.length ? Math.round(sum(os) / os.length) : 0);

  // Chart buckets: hours for today, days up to 30 days, weeks for 90 days.
  const size = range === "today" ? HOUR : range === "90d" ? 7 * DAY : DAY;
  const count = range === "today" ? 24 : range === "90d" ? 13 : days;
  const chartFrom = range === "90d" ? today + DAY - count * size : from;
  const buckets = Array.from({ length: count }, (_, i) => ({ from: chartFrom + i * size, revenue: 0, orders: 0 }));
  for (const o of sold) {
    const b = buckets[Math.floor((o.createdAt - chartFrom) / size)];
    if (b) { b.revenue += o.totals.total; b.orders++; }
  }

  // Who bought in this period, and had they bought before it?
  const firstOrder = new Map<string, number>();
  for (const o of d.orders) if (COUNTED(o)) firstOrder.set(o.userId, Math.min(firstOrder.get(o.userId) ?? Infinity, o.createdAt));
  const buyers = [...new Set(sold.map((o) => o.userId))];
  const returning = buyers.filter((id) => (firstOrder.get(id) ?? Infinity) < from).length;

  const lifetime = new Map<string, { orders: number; spend: number; last: number }>();
  for (const o of d.orders) if (COUNTED(o)) {
    const s = lifetime.get(o.userId) ?? { orders: 0, spend: 0, last: 0 };
    s.orders++; s.spend += o.totals.total; s.last = Math.max(s.last, o.createdAt);
    lifetime.set(o.userId, s);
  }
  const allBuyers = [...lifetime.values()];
  const name = new Map(d.users.map((u) => [u.id, u]));

  const group = <K extends string>(key: (o: Order) => K) => {
    const m = new Map<K, { orders: number; revenue: number }>();
    for (const o of sold) { const k = key(o); const e = m.get(k) ?? { orders: 0, revenue: 0 }; e.orders++; e.revenue += o.totals.total; m.set(k, e); }
    return [...m].map(([k, v]) => ({ key: k, ...v })).sort((a, b) => b.revenue - a.revenue);
  };

  const products = new Map<string, { qty: number; revenue: number }>();
  for (const o of sold) for (const it of o.items) { const s = products.get(it.productId) ?? { qty: 0, revenue: 0 }; s.qty += it.qty; s.revenue += it.price * it.qty; products.set(it.productId, s); }

  const events = (d.analytics ?? []).filter((e) => e.at >= from);
  const kind = (k: string) => events.filter((e) => e.kind === k).length;

  const active = d.products.filter((p) => p.active);
  const variants = active.flatMap((p) => p.variants.map((v) => ({ p, v })));
  const is = (...s: Order["status"][]) => d.orders.filter((o) => s.includes(o.status)).length;
  const bags = customers.filter((u) => !u.blocked && u.cart?.items.length && u.cart.updatedAt < now - HOUR);

  return {
    range, from, days, bucketSize: size,
    kpis: {
      revenue: { value: sum(sold), prev: sum(prevSold) },
      orders: { value: sold.length, prev: prevSold.length },
      aov: { value: aov(sold), prev: aov(prevSold) },
      newCustomers: { value: newCustomers.length, prev: customers.filter((u) => u.createdAt >= prevFrom && u.createdAt < prevTo).length },
    } satisfies Record<string, Delta>,
    cancelled: inPeriod.length - sold.length,
    buckets,
    /** Live work queues, independent of the date range. */
    todo: {
      toPack: is("placed"), toShip: is("packed"), inTransit: is("shipped", "out_for_delivery"),
      returns: is("return_requested", "exchange_requested"),
      tickets: d.tickets.filter((t) => t.status === "open").length,
      lowStock: variants.filter((x) => x.v.stock > 0 && x.v.stock <= 3).length,
      outOfStock: variants.filter((x) => x.v.stock === 0).length,
      bags: bags.length,
      bagsValue: bags.reduce((s, u) => s + u.cart!.items.reduce((a, i) => a + i.price * i.qty, 0), 0),
      codToCollect: sum(d.orders.filter((o) => o.payment.method === "cod" && o.payment.status === "pending" && ["placed", "packed", "shipped", "out_for_delivery"].includes(o.status))),
    },
    customers: {
      total: customers.length,
      new: newCustomers.length,
      buyers: buyers.length,
      returning,
      repeatRate: allBuyers.length ? Math.round((allBuyers.filter((b) => b.orders >= 2).length / allBuyers.length) * 100) : 0,
      activeNow: customers.filter((u) => u.lastActiveAt >= now - 7 * DAY).length,
      top: [...lifetime].sort((a, b) => b[1].spend - a[1].spend).slice(0, 5)
        .map(([id, s]) => ({ id, name: name.get(id)?.name ?? "Deleted user", ...s })),
      recent: [...customers].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5)
        .map((u) => ({ id: u.id, name: u.name, contact: u.email ?? u.phone ?? "", createdAt: u.createdAt, orders: lifetime.get(u.id)?.orders ?? 0 })),
    },
    payments: group((o) => o.payment.method as PaymentMethod),
    cities: group((o) => (o.address.city || "Unknown").trim()).slice(0, 5),
    funnel: [
      { label: "Product views", n: kind("product_view") },
      { label: "Added to bag", n: kind("add_to_cart") },
      { label: "Started checkout", n: kind("checkout_start") },
      { label: "Orders", n: inPeriod.length },
    ],
    topProducts: [...products].sort((a, b) => b[1].revenue - a[1].revenue).slice(0, 5)
      .map(([id, s]) => ({ p: d.products.find((x) => x.id === id), ...s })).filter((x) => x.p),
    low: variants.filter((x) => x.v.stock <= 3).sort((a, b) => a.v.stock - b.v.stock),
    recent: [...d.orders].sort((a, b) => b.createdAt - a.createdAt).slice(0, 6),
    /** First-run checklist; the page hides it once everything is done. */
    setup: [
      { label: "Add your first product", done: d.products.length > 0, href: "/admin/products/new" },
      { label: "Upload your logo and brand colour", done: !!(d.brand?.logo || d.brand?.icon), href: "/admin/branding" },
      { label: "Add a home page banner", done: d.banners.length > 0, href: "/admin/banners" },
      { label: "Add business details for invoices (GSTIN, address)", done: !!d.brand?.legal.company, href: "/admin/branding" },
      { label: "Create a welcome coupon", done: d.coupons.length > 0, href: "/admin/marketing" },
      { label: "Connect WhatsApp for order updates", done: !!d.integrations?.whatsapp.phoneNumberId, href: "/admin/crm" },
      { label: "Get your first order", done: d.orders.length > 0, href: "/" },
    ],
  };
}
export type DashboardStats = ReturnType<typeof dashboardStats>;

/** Percent change for a KPI chip; null when there is nothing to compare with. */
export const change = ({ value, prev }: Delta) => (prev ? Math.round(((value - prev) / prev) * 100) : value ? null : 0);
