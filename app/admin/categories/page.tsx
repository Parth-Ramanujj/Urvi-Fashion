import { db } from "@/lib/db";
import { PageTitle } from "../_ui";
import CategoryEditor from "./CategoryEditor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Categories" };

export default function CategoriesPage() {
  const d = db();
  const counts = Object.fromEntries((d.categories ?? []).map((c) => [c.slug, d.products.filter((p) => p.category === c.slug).length]));
  const firstImage = Object.fromEntries((d.categories ?? []).map((c) => [c.slug, d.products.find((p) => p.category === c.slug && p.active)?.colors[0]?.images[0]]));
  return (
    <div>
      <PageTitle title="Categories"><p className="w-full text-sm text-zinc-500">The order here is the order in the menu, home page and footer. Hidden categories keep their products but disappear from the shop.</p></PageTitle>
      <CategoryEditor initial={d.categories ?? []} counts={counts} fallback={firstImage} />
    </div>
  );
}
