import { db } from "@/lib/db";
import { DEFAULT_DELIVERY } from "@/lib/retention-core";

const OPEN = ["placed", "packed", "shipped", "out_for_delivery"];

/** Delivery settings, orders-by-city stats and riders, as plain JSON (shared by the admin page and the app API). */
export function deliveryData() {
  const d = db();
  const settings = d.delivery ?? DEFAULT_DELIVERY;
  const since = Date.now() - 30 * 86_400_000;
  const key = (c: string) => c.trim().toLowerCase();
  const stats = new Map<string, { name: string; recent: number; open: number }>();
  const riderOpen = new Map<string, number>();
  for (const o of d.orders) {
    const k = key(o.address.city);
    const st = stats.get(k) ?? { name: o.address.city.trim(), recent: 0, open: 0 };
    if (o.createdAt >= since && o.status !== "cancelled") st.recent++;
    if (OPEN.includes(o.status)) {
      st.open++;
      if (o.deliveryPartnerId) riderOpen.set(o.deliveryPartnerId, (riderOpen.get(o.deliveryPartnerId) ?? 0) + 1);
    }
    stats.set(k, st);
  }
  const listed = new Set(settings.cities.map((c) => key(c.name)));
  const cityStats = [...stats.values()].sort((a, b) => b.recent - a.recent).slice(0, 15).map((r) => ({ ...r, listed: listed.has(key(r.name)) }));
  const riders = d.users.filter((u) => u.role === "delivery").map((u) => ({
    id: u.id, name: u.name, phone: u.phone, city: u.city ?? "",
    open: riderOpen.get(u.id) ?? 0,
  }));
  return { settings, cityStats, riders, cityNames: settings.cities.map((c) => c.name) };
}
