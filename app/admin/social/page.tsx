import { pageUser } from "@/lib/auth";
import { PageTitle } from "../_ui";
import { crmData } from "../crm/data";
import { hubData } from "./data";
import { SocialHub, type PlatformId } from "./SocialHub";

export const dynamic = "force-dynamic";
export const metadata = { title: "Social media" };

const PLATFORMS: PlatformId[] = ["instagram", "facebook", "whatsapp", "youtube"];

export default async function SocialPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  await pageUser("/admin/social", "admin"); // layouts don't re-run on client navigation, so each page guards itself
  const { p } = await searchParams;
  const platform = PLATFORMS.find((x) => x === p) ?? "instagram";
  return (
    <div>
      <PageTitle title="Social media" />
      <SocialHub crm={await crmData()} hub={await hubData()} platform={platform} />
    </div>
  );
}
