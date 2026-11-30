import { pageUser } from "@/lib/auth";
import { PageTitle } from "../_ui";
import AnalyticsClient from "./AnalyticsClient";
import { analyticsSource } from "./data";

export const dynamic = "force-dynamic";
export const metadata = { title: "Analytics" };

export default async function AnalyticsPage() {
  await pageUser("/admin/analytics", "admin"); // layouts don't re-run on client navigation, so each page guards itself
  const { events, orders } = analyticsSource();

  return (
    <div className="space-y-6">
      <PageTitle title="Live Analytics">
        <p className="w-full text-sm text-zinc-500">Track every user action from login and browsing to bag, checkout, orders, and returns.</p>
      </PageTitle>
      <AnalyticsClient events={events} orders={orders} />
    </div>
  );
}
