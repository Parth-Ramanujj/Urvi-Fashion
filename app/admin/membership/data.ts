import { db } from "@/lib/db";

const DAY = 86_400_000;

/** Everything the Membership admin page shows, as plain JSON (shared by the web page and the app's admin API). */
export function membershipData() {
  const d = db();
  const now = Date.now();
  const m = d.retention.membership ?? { enabled: false, plans: [] };
  const buys = d.memberships ?? [];
  const members = d.users.filter((u) => u.membership).map((u) => {
    const ms = u.membership!, plan = m.plans.find((p) => p.id === ms.planId), active = ms.expiresAt > now;
    return {
      id: u.id, name: u.name, contact: u.email ?? u.phone ?? "", planId: ms.planId, planName: plan?.name ?? ms.planId, planColor: plan?.color ?? "#71717a",
      since: ms.since, expiresAt: ms.expiresAt, active, daysLeft: active ? Math.ceil((ms.expiresAt - now) / DAY) : 0,
      paid: buys.filter((b) => b.userId === u.id).reduce((s, b) => s + b.price, 0),
    };
  }).sort((a, b) => Number(b.active) - Number(a.active) || b.expiresAt - a.expiresAt);
  const active = members.filter((x) => x.active);
  const perUser = new Map<string, number>();
  buys.forEach((b) => perUser.set(b.userId, (perUser.get(b.userId) ?? 0) + 1));
  const recent = buys.filter((b) => b.at >= now - 30 * DAY);
  return {
    enabled: m.enabled,
    plans: m.plans,
    sold: m.plans.filter((p) => buys.some((b) => b.planId === p.id) || d.users.some((u) => u.membership?.planId === p.id)).map((p) => p.id),
    activeCount: active.length,
    activeByPlan: m.plans.map((p) => ({ name: p.name, n: active.filter((x) => x.planId === p.id).length })),
    revenue: buys.reduce((s, b) => s + b.price, 0),
    purchases: buys.length,
    revenue30: recent.reduce((s, b) => s + b.price, 0),
    purchases30: recent.length,
    renewals: [...perUser.values()].filter((n) => n > 1).length,
    members,
  };
}
