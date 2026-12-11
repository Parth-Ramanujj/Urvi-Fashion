import type { Metadata, Viewport } from "next";
import { DM_Sans, Fraunces, Inter, Playfair_Display, Poppins } from "next/font/google";
import Script from "next/script";
import MetaPixel from "@/components/MetaPixel";
import Providers from "@/components/Providers";
import { currentUser, publicUser } from "@/lib/auth";
import { brandCss, iconVersion } from "@/lib/brand";
import { metaPixelId } from "@/lib/integration-settings";
import { db } from "@/lib/db";
import { features } from "@/lib/retention-core";
import { gujaratiTerms, gujlishTerms, shopSearchTerms } from "@/lib/local-terms";
import { getBrand, getCategories, prefs, shareImage, siteUrl } from "@/lib/server-utils";
import "./globals.css";

// All font presets are declared; preload: false so the browser downloads only the ones the brand's preset uses (preloading forced all 5).
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], preload: false });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], preload: false });
const poppins = Poppins({ variable: "--font-poppins", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], preload: false });
const playfair = Playfair_Display({ variable: "--font-playfair", subsets: ["latin"], preload: false });
const dmsans = DM_Sans({ variable: "--font-dmsans", subsets: ["latin"], preload: false });

export async function generateMetadata(): Promise<Metadata> {
  const b = getBrand();
  const v = `?v=${iconVersion(b)}`;
  const title = b.seo?.title || `${b.name} — ${b.tagline}`;
  return {
    title: { default: title, template: `%s · ${b.name}` },
    description: b.description,
    // Admin keywords, else the local search phrases (Gujarati + English letters). Bing reads these; Google ignores the tag.
    keywords: b.seo?.keywords || (b.seo?.city ? localKeywords(b.seo.city, b.seo.cityLocal).slice(0, 40).join(", ") : undefined),
    metadataBase: new URL(await siteUrl()),
    applicationName: b.name,
    appleWebApp: { capable: true, title: b.shortName, statusBarStyle: "default" },
    icons: { icon: [{ url: `/icons/32${v}`, sizes: "32x32" }, { url: `/icons/192${v}`, sizes: "192x192" }], apple: `/icons/180${v}` },
    openGraph: { type: "website", siteName: b.name, title, description: b.description, images: [shareImage()], locale: "en_IN" },
    twitter: { card: "summary_large_image", title, description: b.description, images: [shareImage()] },
    verification: { google: b.seo?.google || undefined, other: b.seo?.bing ? { "msvalidate.01": b.seo.bing } : undefined },
    other: {
      ...(b.seo?.city ? { "geo.placename": b.seo.city } : {}),
      ...(b.seo?.lat && b.seo?.lng ? { "geo.position": `${b.seo.lat};${b.seo.lng}`, ICBM: `${b.seo.lat}, ${b.seo.lng}` } : {}),
    },
  };
}

/** How local shoppers search (Gujarati script + Gujarati in English letters) for this shop and what it sells. */
function localKeywords(city?: string, cityLocal?: string) {
  const cats = getCategories(true).map((c) => c.label);
  return [...new Set([...shopSearchTerms(city, cityLocal), ...cats.map(gujaratiTerms).filter(Boolean), ...cats.flatMap(gujlishTerms)])];
}

/** Organization + WebSite structured data: store name, logo, contact and the site search box in Google. */
async function storeJsonLd() {
  const b = getBrand(), url = await siteUrl(), seo = b.seo ?? { title: "", keywords: "", google: "", bing: "" };
  const abs = (u?: string) => (u ? new URL(u, url).toString() : undefined);
  const list = (v?: string) => (v ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const social = db().retention.social?.links.map((l) => l.url).filter((u) => /^https?:\/\//.test(u)) ?? [];
  // With an address set in Admin → Branding → SEO, the store is described as a local shop (Google Maps, "near me").
  const local = !!(seo.city || seo.street);
  const altNames = list(seo.altNames);
  return [
    {
      "@context": "https://schema.org", "@type": local ? seo.type || "ClothingStore" : "Organization", "@id": `${url}/#store`,
      name: b.name, url, logo: abs(b.logo ?? "/icons/512"), image: abs(shareImage()), description: b.description,
      ...(altNames.length ? { alternateName: altNames } : {}),
      ...(social.length ? { sameAs: social } : {}),
      ...(b.contact.phone ? { telephone: b.contact.phone } : {}),
      ...(b.contact.email ? { email: b.contact.email } : {}),
      ...(local ? {
        address: {
          "@type": "PostalAddress", streetAddress: seo.street || b.contact.address || undefined, addressLocality: seo.city || undefined,
          addressRegion: seo.region || undefined, postalCode: seo.postalCode || undefined, addressCountry: "IN",
        },
        ...(seo.lat && seo.lng ? { geo: { "@type": "GeoCoordinates", latitude: Number(seo.lat), longitude: Number(seo.lng) } } : {}),
        ...(seo.mapUrl ? { hasMap: seo.mapUrl } : {}),
        ...(seo.hours ? { openingHours: list(seo.hours.replace(/;/g, ",")) } : {}),
        ...(list(seo.areas).length ? { areaServed: list(seo.areas).map((name) => ({ "@type": "City", name })) } : {}),
        priceRange: seo.priceRange || "₹₹",
        currenciesAccepted: "INR",
        knowsLanguage: ["gu", "hi", "en"],
        // How local shoppers search in Gujarati: shop phrases + Gujarati names of the categories sold.
        keywords: localKeywords(seo.city, seo.cityLocal).join(", "),
      } : {}),
    },
    {
      "@context": "https://schema.org", "@type": "WebSite", name: b.name, url, publisher: { "@id": `${url}/#store` },
      ...(altNames.length ? { alternateName: altNames } : {}),
      inLanguage: ["en-IN", "gu-IN", "hi-IN"],
      potentialAction: { "@type": "SearchAction", target: `${url}/shop?q={search_term_string}`, "query-input": "required name=search_term_string" },
    },
  ];
}
export async function generateViewport(): Promise<Viewport> {
  return { themeColor: getBrand().primary };
}

// Applies the "system" theme before paint to avoid a light flash in dark mode.
const themeScript = `try{if(!document.documentElement.classList.contains('dark')&&!document.documentElement.classList.contains('light')&&matchMedia('(prefers-color-scheme: dark)').matches)document.documentElement.classList.add('dark')}catch(e){}`;

// Dev only: a service worker left from a production run (or another app on this port) serves stale /_next chunks
// ("Cannot read properties of undefined (reading 'call')"). Inline so it runs even when those chunks are broken.
const devUnregisterSw = `if('serviceWorker' in navigator)navigator.serviceWorker.getRegistrations().then(function(rs){if(!rs.length)return;Promise.all(rs.map(function(r){return r.unregister()})).then(function(){return caches.keys()}).then(function(ks){return Promise.all(ks.map(function(k){return caches.delete(k)}))}).then(function(){location.reload()})}).catch(function(){})`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [p, u] = await Promise.all([prefs(), currentUser()]);
  const brand = getBrand();
  const theme = p.theme === "system" && brand.defaultTheme !== "system" && !p.themeSet ? brand.defaultTheme : p.theme;
  return (
    <html lang={p.lang} className={`${inter.variable} ${fraunces.variable} ${poppins.variable} ${playfair.variable} ${dmsans.variable} ${theme === "dark" ? "dark" : theme === "light" ? "light" : ""}`} suppressHydrationWarning>
      <head>
        <style dangerouslySetInnerHTML={{ __html: brandCss(brand) }} />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {process.env.NODE_ENV !== "production" && <script dangerouslySetInnerHTML={{ __html: devUnregisterSw }} />}
      </head>
      <body className="min-h-dvh font-sans">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(await storeJsonLd()).replace(/</g, "\\u003c") }} />
        <MetaPixel pixelId={metaPixelId()} />
        {brand.seo?.ga4 && (
          <>
            <Script src={`https://www.googletagmanager.com/gtag/js?id=${brand.seo.ga4}`} strategy="afterInteractive" />
            <Script id="ga4" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${brand.seo.ga4}')`}</Script>
          </>
        )}
        <Providers user={u ? publicUser(u) : null} lang={p.lang} currency={p.currency} theme={theme} brand={brand} features={features(db())} categories={getCategories(true).map(({ slug, label }) => ({ slug, label }))}>{children}</Providers>
      </body>
    </html>
  );
}
