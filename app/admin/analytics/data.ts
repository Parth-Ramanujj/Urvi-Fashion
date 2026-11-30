import { db } from "@/lib/db";
import { computeStats, cutoffOf, filterFeed, GROUPS, KINDS, RANGES, type GroupKey, type OrderSummary, type RangeKey } from "./stats";

/** Raw inputs for the web page (it filters on the client). */
export function analyticsSource() {
  const d = db();
  const orders: OrderSummary[] = d.orders.map((o) => ({ id: o.id, status: o.status, total: o.totals.total, createdAt: o.createdAt, userId: o.userId }));
  return { events: d.analytics ?? [], orders };
}

/**
 * Already-computed analytics for the app (GET /api/app/admin/analytics).
 * q: range (24h|7d|30d|all), group (all|auth|browse|bag|orders), q (feed text), user (journey key: userId or "guest:Name").
 */
export function analyticsData(q: URLSearchParams) {
  const range = (RANGES.some((r) => r.key === q.get("range")) ? q.get("range") : "7d") as RangeKey;
  const group = (GROUPS.some((g) => g.key === q.get("group")) ? q.get("group") : "all") as GroupKey;
  const user = q.get("user") ?? "";
  const cutoff = cutoffOf(range);
  const { events, orders } = analyticsSource();
  const inRange = events.filter((e) => e.at >= cutoff);
  const stats = computeStats(inRange, orders.filter((o) => o.createdAt >= cutoff && o.status !== "cancelled"));
  const selected = !user ? null : user.startsWith("guest:") ? { name: user.slice(6) } : { id: user, name: "" };
  const feed = filterFeed(inRange, group, selected, q.get("q") ?? "").map((e) => ({ ...e, label: KINDS[e.kind]?.label ?? e.kind, group: KINDS[e.kind]?.group ?? "" }));
  return {
    range, group, user,
    ranges: RANGES.map(({ key, label }) => ({ key, label })),
    groups: GROUPS,
    ...stats,
    funnel: [
      { label: "Page views", count: stats.pageViews },
      { label: "Product views", count: stats.productViews },
      { label: "Added to bag", count: stats.carts },
      { label: "Started checkout", count: stats.checkouts },
      { label: "Orders placed", count: stats.ordersCount },
    ],
    feed,
  };
}
