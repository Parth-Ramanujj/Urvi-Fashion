import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/server-utils";

export const dynamic = "force-dynamic";

// Private and per-shopper pages stay out of search results; everything else is crawlable.
export default async function robots(): Promise<MetadataRoute.Robots> {
  const url = await siteUrl();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/api/", "/account", "/cart", "/checkout", "/delivery", "/invoice", "/order-success", "/login", "/wishlist"],
    },
    sitemap: `${url}/sitemap.xml`,
  };
}
