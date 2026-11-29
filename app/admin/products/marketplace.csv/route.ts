import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { categoryLabel, siteUrl } from "@/lib/server-utils";

export const dynamic = "force-dynamic";

// Quote every cell; a leading = + - @ is neutralised so Excel never runs it as a formula.
const cell = (v: string | number) => `"${String(v).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;

/**
 * Catalog sheet for Meesho / Flipkart / Shopsy bulk listing: one row per size+colour, with the columns their
 * upload templates ask for. Copy the columns into each platform's category template (downloaded from the seller panel).
 */
export async function GET() {
  const u = await currentUser();
  if (u?.role !== "admin") return new Response("Forbidden", { status: 403 });
  const site = await siteUrl();
  const head = ["Seller SKU", "Style Code (parent)", "Product Name", "Brand", "Category", "Sub-category", "Colour", "Size", "MRP", "Selling Price", "Stock", "Fabric", "Description", "Key Features", "HSN Code", "GST %", "Image 1", "Image 2", "Image 3", "Image 4", "Image 5", "Website Link"];
  const rows = db().products.filter((p) => p.active).flatMap((p) => p.variants.map((v) => {
    const imgs = (p.colors.find((c) => c.name === v.color)?.images ?? []).filter((i) => !i.startsWith("art:")).slice(0, 5).map((i) => new URL(i, site).toString());
    const price = v.price ?? p.price; // regular price: site-only flash sales are not pushed to marketplaces
    return [v.sku, p.id, p.name, p.brand, categoryLabel(p.category), p.subcategory, v.color, v.size, Math.max(p.mrp, price), price, v.stock, p.fabric, p.description, p.details.join(" | "),
      "", "", ...imgs, ...Array(5 - imgs.length).fill(""), `${site}/product/${p.slug}`].map(cell).join(",");
  }));
  // BOM so Excel opens Gujarati/Hindi text and ₹ correctly.
  return new Response("﻿" + [head.map(cell).join(","), ...rows].join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="marketplace-catalog-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" },
  });
}
