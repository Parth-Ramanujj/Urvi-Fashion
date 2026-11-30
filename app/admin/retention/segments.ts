import { spendByUser, tierOf } from "@/lib/retention-core";
import type { DB, Tier, User } from "@/lib/types";

export const SEGMENTS = {
  new: { label: "New buyers", hint: "1 order, recent" },
  active: { label: "Repeat buyers", hint: "2+ orders, recent" },
  vip: { label: "VIPs", hint: "Most loyal, recent" },
  at_risk: { label: "At risk", hint: "Haven't ordered in a while" },
  churned: { label: "Churned", hint: "Gone quiet" },
  never: { label: "Never purchased", hint: "Signed up, no order" },
} as const;
export type Segment = keyof typeof SEGMENTS;

export type CustomerRow = { user: User; orders: number; spend: number; lastOrderAt: number | null; tier: Tier; segment: Segment };

/** Every non-blocked customer lands in exactly one segment. */
export function segmentCustomers(d: DB, now = Date.now()): CustomerRow[] {
  const { atRiskDays, churnDays, vipOrders } = d.retention.segments;
  const DAY = 86_400_000;
  // one pass over orders instead of one per customer (this also runs inside the write lock from sendSegmentOffer)
  const spendOf = spendByUser(d);
  const byUser = new Map<string, { n: number; last: number }>();
  for (const o of d.orders) {
    if (o.status === "cancelled") continue;
    const s = byUser.get(o.userId) ?? { n: 0, last: 0 };
    s.n++; s.last = Math.max(s.last, o.createdAt);
    byUser.set(o.userId, s);
  }
  return d.users.filter((u) => u.role === "customer" && !u.blocked).map((user) => {
    const mine = byUser.get(user.id);
    const count = mine?.n ?? 0;
    const lastOrderAt = mine ? mine.last : null;
    const spend = spendOf.get(user.id) ?? 0;
    const age = lastOrderAt === null ? Infinity : (now - lastOrderAt) / DAY;
    const segment: Segment =
      lastOrderAt === null ? "never"
      : age > churnDays ? "churned"
      : age > atRiskDays ? "at_risk"
      : count >= vipOrders ? "vip"
      : count >= 2 ? "active"
      : "new";
    return { user, orders: count, spend, lastOrderAt, tier: tierOf(spend, d.retention.tiers).tier, segment };
  });
}
