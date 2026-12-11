import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // review photos + product image uploads go through server actions
  experimental: { serverActions: { bodySizeLimit: "12mb" } },
  async headers() {
    // Catalog photos in public/ rarely change: let browsers and Cloudflare keep them a day instead of re-checking every visit.
    // (One day, not "immutable": a photo replaced under the same name still shows up by tomorrow.)
    const assetCache = { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" };
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), geolocation=()" },
          // Browsers ignore HSTS on plain-http localhost, so this only affects the live HTTPS site.
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
        ],
      },
      { source: "/products/:path*", headers: [assetCache] },
      { source: "/cloths/:path*", headers: [assetCache] },
    ];
  },
};

export default nextConfig;
