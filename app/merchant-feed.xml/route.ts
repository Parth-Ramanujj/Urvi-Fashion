import { db } from "@/lib/db";
import { unitPrice } from "@/lib/pricing";
import { categoryLabel, getBrand, siteUrl } from "@/lib/server-utils";

export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);

/** Google Merchant Center product feed (RSS 2.0). Add `<site>/merchant-feed.xml` as a scheduled-fetch feed in Merchant Center. */
export async function GET() {
  const site = await siteUrl();
  const brand = getBrand().name;
  const items = db().products.filter((p) => p.active).flatMap((p) =>
    // One item per size/colour variant, grouped by product, as Google wants for apparel.
    p.variants.map((v) => {
      const imgs = (p.colors.find((c) => c.name === v.color)?.images ?? []).filter((i) => !i.startsWith("art:")).map((i) => new URL(i, site).toString());
      if (!imgs.length) return ""; // Google rejects items without a real photo
      const sale = unitPrice(p, v), mrp = Math.max(p.mrp, sale);
      const f: [string, string | undefined][] = [
        ["g:id", v.sku], ["g:item_group_id", p.id],
        ["g:title", `${p.name} - ${v.color} - ${v.size}`.slice(0, 150)],
        ["g:description", p.description.slice(0, 5000)],
        ["g:link", `${site}/product/${p.slug}?color=${encodeURIComponent(v.color)}`],
        ["g:image_link", imgs[0]], ...imgs.slice(1, 10).map((i) => ["g:additional_image_link", i] as [string, string]),
        ["g:availability", v.stock > 0 ? "in_stock" : "out_of_stock"],
        ["g:price", `${mrp}.00 INR`], ["g:sale_price", sale < mrp ? `${sale}.00 INR` : undefined],
        ["g:brand", p.brand || brand], ["g:condition", "new"], ["g:identifier_exists", "no"],
        ["g:google_product_category", "1604"], // Apparel & Accessories > Clothing
        ["g:product_type", `${categoryLabel(p.category)} > ${p.subcategory}`],
        ["g:color", v.color], ["g:size", String(v.size)], ["g:material", p.fabric || undefined],
      ];
      return `<item>${f.filter(([, x]) => x).map(([k, x]) => `<${k}>${esc(x!)}</${k}>`).join("")}</item>`;
    }),
  ).join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>${esc(brand)}</title><link>${esc(site)}</link><description>${esc(brand)} products</description>\n${items}\n</channel></rss>`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
