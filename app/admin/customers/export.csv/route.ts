import { currentUser } from "@/lib/auth";
import { csvResponse } from "@/lib/csv";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
const day = (t?: number | null) => (t ? new Date(t).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) : "");

/** Customer list with lifetime orders and spend, for marketing lists and CRM imports. */
export async function GET() {
  const u = await currentUser();
  if (u?.role !== "admin") return new Response("Forbidden", { status: 403 });
  const d = db();
  const stats = new Map<string, { orders: number; spend: number; last: number }>();
  for (const o of d.orders) {
    if (o.status === "cancelled" || o.status === "returned") continue;
    const s = stats.get(o.userId) ?? { orders: 0, spend: 0, last: 0 };
    s.orders++; s.spend += o.totals.total; s.last = Math.max(s.last, o.createdAt);
    stats.set(o.userId, s);
  }
  const rows = d.users.filter((x) => x.role === "customer").sort((a, b) => b.createdAt - a.createdAt).map((c) => {
    const s = stats.get(c.id);
    return [c.name, c.email ?? "", c.phone ?? "", c.addresses[0]?.city ?? "", day(c.createdAt), day(c.lastActiveAt), s?.orders ?? 0, s?.spend ?? 0, day(s?.last), c.coins ?? 0, c.dob ?? "", c.blocked ? "Yes" : "No"];
  });
  return csvResponse("customers", ["Name", "Email", "Phone", "City", "Joined", "Last active", "Orders", "Total spend", "Last order", "Coins", "Birthday", "Blocked"], rows);
}
