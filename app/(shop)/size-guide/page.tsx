import { chartFor, KID_AGE } from "@/lib/sizes";

export const metadata = { title: "Size guide" };

// Same charts the product page's size-guide pop-up uses (lib/sizes.ts).
const CHARTS = [
  ["Tops: tees, shirts, hoodies, jackets", chartFor("tee")],
  ["Bottoms: pants, shorts, skirts", chartFor("pants")],
  ["Dresses", chartFor("dress")],
  ["Kids (letter sizes)", chartFor("tee", true)],
  ["Kids (chest-inch sizes)", chartFor("tee", false, Object.keys(KID_AGE))],
] as const;

export default function SizeGuidePage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <div>
        <h1 className="font-display text-3xl font-bold">Size guide</h1>
        <p className="mt-1 text-sm text-zinc-500">Body measurements in cm. Between two sizes? Pick the larger one. Each product page also has its own size guide.</p>
      </div>
      {CHARTS.map(([title, c]) => c && (
        <section key={title} className="card overflow-x-auto p-4">
          <h2 className="mb-3 font-semibold">{title}</h2>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-zinc-500"><th className="py-1.5 pr-4">Size</th>{c.cols.map((h) => <th key={h} className="py-1.5 pr-4">{h}</th>)}</tr></thead>
            <tbody>{Object.entries(c.rows).map(([s, v]) => <tr key={s} className="border-t border-zinc-100 dark:border-zinc-800"><td className="py-1.5 pr-4 font-medium">{s}</td>{v.map((n, i) => <td key={i} className="py-1.5 pr-4">{n}</td>)}</tr>)}</tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
