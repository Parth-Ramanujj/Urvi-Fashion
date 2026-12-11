import { pageUser } from "@/lib/auth";
import { PageTitle } from "../_ui";
import { CrmUI } from "./CrmUI";
import { crmData } from "./data";

export const dynamic = "force-dynamic";
export const metadata = { title: "CRM & WhatsApp" };

export default async function CrmPage({ searchParams }: { searchParams: Promise<{ tab?: string; channel?: string }> }) {
  await pageUser("/admin/crm", "admin"); // layouts don't re-run on client navigation, so each page guards itself
  const data = await crmData();
  const { settings } = data;

  return (
    <div>
      <PageTitle title="CRM & WhatsApp">
        <span className={`badge ${settings.whatsapp.configured ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" : "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"}`}>
          {settings.whatsapp.configured ? "WhatsApp connected" : "WhatsApp not configured"}
        </span>
      </PageTitle>
      <CrmUI data={data} {...await searchParams} />
    </div>
  );
}
