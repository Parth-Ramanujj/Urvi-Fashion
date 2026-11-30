import { pageUser } from "@/lib/auth";
import { getBrand } from "@/lib/server-utils";
import { PageTitle } from "../_ui";
import BrandForm from "./BrandForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Branding" };

export default async function BrandingPage() {
  await pageUser("/admin/branding", "admin"); // layouts don't re-run on client navigation, so each page guards itself
  return (
    <div>
      <PageTitle title="Branding"><p className="w-full text-sm text-zinc-500">White-label the whole store: name, logo, app icon, colours, fonts, contact and invoice details.</p></PageTitle>
      <BrandForm initial={getBrand()} />
    </div>
  );
}
