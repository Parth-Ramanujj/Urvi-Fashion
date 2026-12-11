// Pure analytics maths shared by the web page (client-side filtering) and the app API (app/admin/analytics/data.ts).
// No server imports here: AnalyticsClient.tsx bundles this file.
import type { AnalyticsEvent, AnalyticsKind } from "@/lib/types";

export type OrderSummary = { id: string; status: string; total: number; createdAt: number; userId: string };
export type RangeKey = "24h" | "7d" | "30d" | "all";
export type GroupKey = "all" | "auth" | "browse" | "bag" | "orders";
export type SelectedUser = { id?: string; name: string } | null;

export const KINDS: Record<AnalyticsKind, { label: string; group: Exclude<GroupKey, "all"> }> = {
  login: { label: "Logged in", group: "auth" },
  otp_login: { label: "OTP login", group: "auth" },
  login_failed: { label: "Failed login", group: "auth" },
  register: { label: "Signed up", group: "auth" },
  logout: { label: "Logged out", group: "auth" },
  profile_update: { label: "Updated profile", group: "auth" },
  address_save: { label: "Saved address", group: "auth" },
  password_change: { label: "Changed password", group: "auth" },
  account_delete: { label: "Deleted account", group: "auth" },
  page_view: { label: "Visited page", group: "browse" },
  product_view: { label: "Viewed product", group: "browse" },
  search: { label: "Searched", group: "browse" },
  add_to_cart: { label: "Added to bag", group: "bag" },
  remove_from_cart: { label: "Removed from bag", group: "bag" },
  wishlist_add: { label: "Saved to wishlist", group: "bag" },
  wishlist_remove: { label: "Removed wishlist", group: "bag" },
  waitlist_join: { label: "Joined waitlist", group: "bag" },
  review_add: { label: "Posted review", group: "bag" },
  social_claim: { label: "Social reward", group: "bag" },
  checkout_start: { label: "Started checkout", group: "orders" },
  coupon_apply: { label: "Claimed coupon", group: "orders" },
  order_place: { label: "Placed order", group: "orders" },
  order_cancel: { label: "Cancelled order", group: "orders" },
  return_request: { label: "Return / exchange", group: "orders" },
  membership_buy: { label: "Bought membership", group: "orders" },
  support_ticket: { label: "Support ticket", group: "orders" },
};

export const RANGES: { key: RangeKey; label: string; ms: number }[] = [
  { key: "24h", label: "Last 24h", ms: 86_400_000 },
  { key: "7d", label: "7 Days", ms: 7 * 86_400_000 },
  { key: "30d", label: "30 Days", ms: 30 * 86_400_000 },
  { key: "all", label: "All Time", ms: Infinity },
];

export const GROUPS: { key: GroupKey; label: string }[] = [
  { key: "all", label: "All activity" },
  { key: "auth", label: "Login & Account" },
  { key: "browse", label: "Views & Search" },
  { key: "bag", label: "Bag & Wishlist" },
  { key: "orders", label: "Checkout & Orders" },
];

export function cutoffOf(range: RangeKey) {
  const r = RANGES.find((x) => x.key === range) ?? RANGES[1];
  return r.ms === Infinity ? 0 : Date.now() - r.ms;
}

/** KPIs, per-user journeys, product interest, top searches/pages for events already limited to the time range. */
export function computeStats(inRange: AnalyticsEvent[], ordersInRange: OrderSummary[]) {
  const logins = inRange.filter((e) => e.kind === "login" || e.kind === "otp_login").length;
  const failedLogins = inRange.filter((e) => e.kind === "login_failed").length;
  const signups = inRange.filter((e) => e.kind === "register").length;
  const pageViews = inRange.filter((e) => e.kind === "page_view").length;
  const productViews = inRange.filter((e) => e.kind === "product_view").length;
  const carts = inRange.filter((e) => e.kind === "add_to_cart").length;
  const checkouts = inRange.filter((e) => e.kind === "checkout_start").length;
  const activeUserIds = new Set(inRange.map((e) => e.userId).filter(Boolean));
  const revenue = ordersInRange.reduce((s, o) => s + o.total, 0);

  // Per-user journey summary
  const userMap = new Map<string, { key: string; userId?: string; name: string; logins: number; views: number; carts: number; orders: number; totalEvents: number; lastAt: number }>();
  for (const e of inRange) {
    const key = e.userId || `guest:${e.userName || "Guest"}`;
    const cur = userMap.get(key) ?? { key, userId: e.userId, name: e.userName || "Guest", logins: 0, views: 0, carts: 0, orders: 0, totalEvents: 0, lastAt: e.at };
    cur.totalEvents++;
    if (e.at > cur.lastAt) cur.lastAt = e.at;
    if (e.kind === "login" || e.kind === "otp_login" || e.kind === "register") cur.logins++;
    if (e.kind === "product_view") cur.views++;
    if (e.kind === "add_to_cart") cur.carts++;
    if (e.kind === "order_place") cur.orders++;
    userMap.set(key, cur);
  }
  const users = [...userMap.values()].sort((a, b) => b.lastAt - a.lastAt).slice(0, 20);

  // Per-product breakdown
  const prodMap = new Map<string, { id: string; name: string; slug: string; views: number; carts: number; wishes: number }>();
  for (const e of inRange) {
    if (!e.productId) continue;
    const cur = prodMap.get(e.productId) ?? { id: e.productId, name: e.productName || "Product", slug: e.slug || "", views: 0, carts: 0, wishes: 0 };
    if (e.kind === "product_view") cur.views++;
    if (e.kind === "add_to_cart") cur.carts++;
    if (e.kind === "wishlist_add") cur.wishes++;
    prodMap.set(e.productId, cur);
  }
  const topProducts = [...prodMap.values()].sort((a, b) => b.views - a.views || b.carts - a.carts).slice(0, 12);

  // Top searches & pages
  const searchMap = new Map<string, number>();
  const pageMap = new Map<string, number>();
  for (const e of inRange) {
    if (e.kind === "search" && e.meta) {
      const q = e.meta.toLowerCase().trim();
      if (q) searchMap.set(q, (searchMap.get(q) ?? 0) + 1);
    }
    if (e.kind === "page_view" && e.meta) {
      const p = e.meta.split("?")[0] || "/";
      pageMap.set(p, (pageMap.get(p) ?? 0) + 1);
    }
  }
  const topSearches = [...searchMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const topPages = [...pageMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);

  return { logins, failedLogins, signups, pageViews, productViews, carts, checkouts, activeUsers: activeUserIds.size, ordersCount: ordersInRange.length, revenue, totalEvents: inRange.length, users, topProducts, topSearches, topPages };
}

/** Live activity feed: group chip, selected user and free-text filter; newest 100. */
export function filterFeed(inRange: AnalyticsEvent[], group: GroupKey, selectedUser: SelectedUser, query: string) {
  const q = query.trim().toLowerCase();
  return inRange.filter((e) => {
    if (group !== "all" && KINDS[e.kind]?.group !== group) return false;
    if (selectedUser) {
      if (selectedUser.id ? e.userId !== selectedUser.id : e.userName !== selectedUser.name || !!e.userId) return false;
    }
    if (q) {
      const hay = `${e.userName ?? ""} ${e.productName ?? ""} ${e.meta ?? ""} ${KINDS[e.kind]?.label ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }).slice(0, 100);
}
