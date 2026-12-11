import type { MetadataRoute } from "next";
import { db } from "@/lib/db";
import { getCategories, siteUrl } from "@/lib/server-utils";

export const dynamic = "force-dynamic";

/** Every public page of this store: home, shop, each visible category and every live product (with its photo). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const url = await siteUrl();
  const d = db(), now = new Date();
  const products = d.products.filter((p) => p.active);
  const abs = (u: string) => new URL(u, url).toString();
  return [
    { url, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${url}/shop`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    ...getCategories(true)
      .filter((c) => products.some((p) => p.category === c.slug))
      .map((c) => ({ url: `${url}/shop?category=${encodeURIComponent(c.slug)}`, lastModified: now, changeFrequency: "daily" as const, priority: 0.8 })),
    ...products.map((p) => ({
      url: `${url}/product/${p.slug}`,
      lastModified: new Date(p.createdAt),
      changeFrequency: "weekly" as const,
      priority: 0.7,
      images: p.colors.flatMap((c) => c.images).filter((i) => !i.startsWith("art:")).slice(0, 5).map(abs),
    })),
    ...(d.retention.membership?.enabled ? [{ url: `${url}/membership`, changeFrequency: "monthly" as const, priority: 0.4 }] : []),
    { url: `${url}/track`, changeFrequency: "yearly", priority: 0.2 },
    ...["size-guide", "terms", "privacy", "returns", "contact"].map((p) => ({ url: `${url}/${p}`, changeFrequency: "yearly" as const, priority: 0.2 })),
  ];
}
