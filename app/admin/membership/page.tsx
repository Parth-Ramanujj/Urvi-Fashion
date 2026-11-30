import { pageUser } from "@/lib/auth";
import Link from "next/link";
import { Crown, IndianRupee, Repeat, Users } from "lucide-react";
import { Money } from "@/components/ui";
import { PageTitle } from "../_ui";
import { membershipData } from "./data";
import { MemberActions, PlansEditor } from "./Membership";

export const dynamic = "force-dynamic";
export const metadata = { title: "Membership" };

export default async function MembershipAdmin() {
  await pageUser("/admin/membership", "admin"); // layouts don't re-run on client navigation, so each page guards itself
  const x = membershipData();
  const tiles = [
    { label: "Active members", value: x.activeCount.toLocaleString("en-IN"), sub: x.activeByPlan.map((p) => `${p.name}: ${p.n}`).join(" · ") || "No plans", icon: Users },
    { label: "Revenue · all time", value: <Money v={x.revenue} />, sub: `${x.purchases} purchases`, icon: IndianRupee },
    { label: "Revenue · 30 days", value: <Money v={x.revenue30} />, sub: `${x.purchases30} purchases`, icon: Crown },
    { label: "Renewals", value: x.renewals.toLocaleString("en-IN"), sub: "members who bought more than once", icon: Repeat },
  ];
  const { members } = x;

  return (
    <div>
      <PageTitle title="Membership"><Link href="/membership" target="_blank" className="btn-ghost text-sm">View customer page</Link></PageTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="card p-4">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-zinc-500">{t.label}<t.icon className="size-4" /></div>
            <p className="mt-2 text-2xl font-bold tabular-nums">{t.value}</p>
            <p className="mt-0.5 text-xs text-zinc-500">{t.sub}</p>
          </div>
        ))}
      </div>

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">Plans & perks</h2>
        <PlansEditor enabled={x.enabled} plans={x.plans} sold={x.sold} />
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">Members <span className="text-sm font-normal text-zinc-500">({members.length})</span></h2>
        {members.length === 0 ? <p className="card p-8 text-center text-sm text-zinc-500">No members yet.</p> : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b border-zinc-200 text-left text-xs uppercase text-zinc-500 dark:border-zinc-800"><tr><th className="p-3">Customer</th><th>Plan</th><th>Since</th><th>Expires</th><th>Days left</th><th>Total paid</th><th className="p-3" /></tr></thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {members.map((u) => (
                  <tr key={u.id} className={u.active ? "" : "opacity-60"}>
                    <td className="p-3"><Link href={`/admin/customers/${u.id}`} className="font-medium hover:underline">{u.name}</Link><span className="block text-xs text-zinc-500">{u.contact}</span></td>
                    <td><span className="badge text-white" style={{ background: u.planColor }}>{u.planName}</span></td>
                    <td className="text-zinc-500">{new Date(u.since).toLocaleDateString("en-IN")}</td>
                    <td className="text-zinc-500">{new Date(u.expiresAt).toLocaleDateString("en-IN")}</td>
                    <td className="tabular-nums">{u.active ? u.daysLeft : <span className="text-red-600">Expired</span>}</td>
                    <td><Money v={u.paid} /></td>
                    <td className="p-3"><MemberActions userId={u.id} active={u.active} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
