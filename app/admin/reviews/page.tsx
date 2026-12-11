import Link from "next/link";
import { pageUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageTitle } from "../_ui";
import DeleteReview from "./DeleteReview";

export default async function Reviews({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await pageUser("/admin/reviews", "admin"); // layouts don't re-run on client navigation, so each page guards itself
  const { stars = "" } = await searchParams;
  const d = db();
  const all = [...d.reviews].sort((a, b) => b.createdAt - a.createdAt);
  const list = all.filter((r) => !stars || (stars === "low" ? r.rating <= 2 : String(r.rating) === stars)).slice(0, 200);
  return (
    <div>
      <PageTitle title="Reviews" />
      <nav className="mb-4 flex flex-wrap gap-1.5" aria-label="Filter by rating">
        {[["", "All"], ["low", "1–2 ★"], ["5", "5 ★"], ["4", "4 ★"], ["3", "3 ★"]].map(([k, l]) => <Link key={k} href={`/admin/reviews${k ? `?stars=${k}` : ""}`} className={`chip text-sm ${stars === k ? "chip-on" : ""}`}>{l}</Link>)}
      </nav>
      {list.length === 0 && <p className="card p-10 text-center text-sm text-zinc-500">No reviews here.</p>}
      <ul className="space-y-3">
        {list.map((r) => {
          const p = d.products.find((x) => x.id === r.productId);
          return (
            <li key={r.id} className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{"★".repeat(r.rating)}<span className="text-zinc-300">{"★".repeat(5 - r.rating)}</span> {r.title}</p>
                  <p className="text-xs text-zinc-500">{r.name}{r.verified && " · verified buyer"} · {p ? <Link href={`/product/${p.slug}`} className="underline">{p.name}</Link> : "deleted product"} · {new Date(r.createdAt).toLocaleDateString("en-IN")}</p>
                </div>
                <DeleteReview id={r.id} />
              </div>
              {r.body && <p className="mt-2 whitespace-pre-wrap text-sm">{r.body}</p>}
              {r.photos.length > 0 && <p className="mt-1 text-xs text-zinc-500">{r.photos.length} photo(s)</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
