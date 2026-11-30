import { pageUser } from "@/lib/auth";
import { PageTitle } from "../_ui";
import { AddDeliveryPartner, DeliveryForm, RiderCity } from "./Delivery";
import { deliveryData } from "./data";

export const dynamic = "force-dynamic";
export const metadata = { title: "Delivery" };

export default async function DeliveryAdmin() {
  await pageUser("/admin/delivery", "admin"); // layouts don't re-run on client navigation, so each page guards itself
  const { settings: s, cityStats: rows, riders, cityNames } = deliveryData();

  return (
    <div>
      <PageTitle title="Delivery & cities" />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <section>
          <h2 className="mb-3 text-lg font-semibold">Cities & fees</h2>
          <DeliveryForm initial={s} />
        </section>
        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Orders by city</h2>
            {rows.length === 0 ? <p className="text-sm text-zinc-500">No orders yet.</p> : (
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-zinc-500"><tr><th className="pb-2">City</th><th className="pb-2 text-right">30 days</th><th className="pb-2 text-right">Open</th></tr></thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {rows.map((r) => (
                    <tr key={r.name}><td className="py-2">{r.name} {!r.listed && <span className="badge ml-1 bg-zinc-100 text-zinc-500 dark:bg-zinc-800">default</span>}</td><td className="py-2 text-right tabular-nums">{r.recent}</td><td className="py-2 text-right tabular-nums">{r.open}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          <section className="card p-5">
            <h2 className="mb-1 font-semibold">Delivery partners</h2>
            <p className="mb-3 text-xs text-zinc-500">Riders are suggested first on orders going to their city.</p>
            {riders.length === 0 ? <p className="text-sm text-zinc-500">No delivery partners yet.</p> : (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {riders.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className="min-w-0"><span className="block font-medium">{r.name}</span><span className="text-xs text-zinc-500">{r.phone ? `${r.phone} · ` : ""}{r.open} open orders</span></span>
                    <RiderCity id={r.id} city={r.city} cities={cityNames} />
                  </li>
                ))}
              </ul>
            )}
            <AddDeliveryPartner cities={cityNames} />
          </section>
        </div>
      </div>
    </div>
  );
}
