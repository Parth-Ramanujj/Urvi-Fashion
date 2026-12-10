import { currentUser } from "@/lib/auth";
import { csvResponse } from "@/lib/csv";
import { db } from "@/lib/db";
import { STATUS_LABEL } from "@/lib/server-utils";

export const dynamic = "force-dynamic";
const day = (t: number) => new Date(t).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

/** One row per order, for accounts and GST filing. `?days=30` limits it to recent orders. */
export async function GET(req: Request) {
  const u = await currentUser();
  if (u?.role !== "admin") return new Response("Forbidden", { status: 403 });
  const days = Number(new URL(req.url).searchParams.get("days"));
  const since = days > 0 ? Date.now() - days * 86_400_000 : 0;
  const d = db();
  const users = new Map(d.users.map((x) => [x.id, x]));
  const rows = d.orders.filter((o) => o.createdAt >= since).sort((a, b) => b.createdAt - a.createdAt).map((o) => {
    const c = users.get(o.userId);
    return [
      o.ref, day(o.createdAt), STATUS_LABEL[o.status], c?.name ?? "", c?.email ?? "", o.address.phone, o.address.city, o.address.state, o.address.pincode,
      o.items.map((i) => `${i.name} (${i.color}/${i.size}) x${i.qty}`).join("; "), o.items.reduce((s, i) => s + i.qty, 0),
      o.totals.mrp, o.totals.discount, o.totals.coupon, o.couponCode ?? "", o.totals.delivery, o.totals.tax, o.totals.total,
      o.payment.method, o.payment.status, o.payment.txnId ?? "", o.courierName ?? "", o.trackingCode ?? "",
    ];
  });
  return csvResponse("orders", ["Order", "Date (IST)", "Status", "Customer", "Email", "Phone", "City", "State", "Pincode", "Items", "Qty", "MRP", "Discount", "Coupon discount", "Coupon code", "Delivery", "GST", "Total", "Payment method", "Payment status", "Transaction ID", "Courier", "Tracking"], rows);
}
