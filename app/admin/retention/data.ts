import { db } from "@/lib/db";
import { segmentCustomers, SEGMENTS, type Segment } from "./segments";

const ago = (t: number) => { const h = Math.floor((Date.now() - t) / 3_600_000); return h < 1 ? "just now" : h < 48 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`; };

/** Everything the Retention page shows, as plain JSON (shared by the web page and the app's admin API). */
export function retentionData() {
  const d = db();
  const r = d.retention;
  const rows = segmentCustomers(d);
  const buyers = rows.filter((c) => c.orders > 0);
  const repeaters = buyers.filter((c) => c.orders >= 2).length;
  const since = Date.now() - 30 * 86_400_000;
  const referred = d.users.filter((u) => u.referredBy);
  const waiting = d.waitlist.filter((w) => !w.notifiedAt);
  const cutoff = Date.now() - r.abandonedCart.afterHours * 3_600_000;
  const bags = d.users.filter((u) => !u.blocked && u.cart?.items.length && u.cart.updatedAt <= cutoff)
    .map((u) => ({ id: u.id, name: u.name, contact: u.email ?? u.phone ?? "", items: u.cart!.items.map((i) => `${i.name} × ${i.qty}`), value: u.cart!.items.reduce((s, i) => s + i.price * i.qty, 0), age: ago(u.cart!.updatedAt), reminded: !!u.cart!.remindedAt && u.cart!.remindedAt >= u.cart!.updatedAt }))
    .sort((a, b) => b.value - a.value);

  // Back-in-stock demand grouped by variant.
  const demand = new Map<string, { productId: string; color: string; size: string; waiting: number }>();
  for (const w of waiting) {
    const k = `${w.productId}|${w.color}|${w.size}`;
    const e = demand.get(k) ?? { productId: w.productId, color: w.color, size: w.size, waiting: 0 };
    e.waiting++; demand.set(k, e);
  }

  return {
    settings: r,
    customers: rows.length,
    repeatRate: buyers.length ? Math.round((repeaters / buyers.length) * 100) : 0,
    repeaters,
    buyers: buyers.length,
    outstanding: d.users.reduce((s, u) => s + (u.coins ?? 0), 0),
    redeemed30: Math.abs(d.coinLedger.filter((e) => e.at >= since && e.reason === "Redeemed at checkout").reduce((s, e) => s + e.amount, 0)),
    referred: referred.length,
    referralsConverted: referred.filter((u) => u.referralRewarded).length,
    waiting: waiting.length,
    notified: d.waitlist.length - waiting.length,
    bags,
    coupons: d.coupons.filter((c) => c.active && !c.userIds?.length && (!c.expiresAt || c.expiresAt > Date.now())).map((c) => c.code),
    segments: (Object.keys(SEGMENTS) as Segment[]).map((s) => {
      const mine = rows.filter((c) => c.segment === s);
      return { id: s, label: SEGMENTS[s].label, hint: SEGMENTS[s].hint, count: mine.length, share: rows.length ? mine.length / rows.length : 0, avgSpend: mine.length ? Math.round(mine.reduce((a, c) => a + c.spend, 0) / mine.length) : 0 };
    }),
    demand: [...demand.values()].sort((a, b) => b.waiting - a.waiting).map((e) => {
      const p = d.products.find((x) => x.id === e.productId);
      return { ...e, name: p?.name ?? null, stock: p?.variants.find((v) => v.color === e.color && v.size === e.size)?.stock ?? 0, image: p?.colors.find((c) => c.name === e.color)?.images[0] ?? p?.colors[0]?.images[0] ?? "" };
    }),
    tiers: r.tiers.map((t) => ({ ...t, n: rows.filter((c) => c.tier.name === t.name).length })),
    topHolders: [...rows].sort((a, b) => (b.user.coins ?? 0) - (a.user.coins ?? 0)).slice(0, 10)
      .map((c) => ({ id: c.user.id, name: c.user.name, coins: c.user.coins ?? 0, tier: c.tier.name, tierColor: c.tier.color })),
  };
}
