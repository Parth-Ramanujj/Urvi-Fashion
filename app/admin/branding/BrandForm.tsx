"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { AlertTriangle, Check, Copy, ImagePlus, Smartphone, Trash2 } from "lucide-react";
import { useApp } from "@/components/Providers";
import { FONT_PRESETS, isHex, memberProgram, palette, type Brand, type FontPreset } from "@/lib/brand";
import { saveBrand } from "@/lib/brand-admin";
import { Toggle } from "../retention/Retention";

const SWATCHES = ["#f45d17", "#e11d48", "#7c3aed", "#2563eb", "#0d9488", "#16a34a", "#ca8a04", "#18181b"];

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="block"><span className="label">{label}</span>{children}{hint && <span className="mt-1 block text-xs text-zinc-500">{hint}</span>}</label>;
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="card space-y-4 p-5"><h2 className="font-semibold">{title}</h2>{children}</section>;
}

/** Square app icon: uploaded image, or the auto icon (first letter on the brand gradient) the app generates. */
function IconTile({ src, name, primary, size = 64 }: { src?: string; name: string; primary: string; size?: number }) {
  const p = palette(primary);
  return src
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={src} alt="App icon" style={{ width: size, height: size }} className="rounded-2xl object-cover shadow" />
    : <span style={{ width: size, height: size, background: `linear-gradient(135deg, ${p[500]}, ${p[700]})`, fontSize: size * 0.55 }} className="grid place-items-center rounded-2xl font-extrabold text-white shadow">{(name.trim()[0] ?? "S").toUpperCase()}</span>;
}

const ICON_PENDING = "appIconPending";

/** Copyable command line. */
function Cmd({ text }: { text: string }) {
  const { toast } = useApp();
  return (
    <div className="mt-1.5 flex items-start gap-2 rounded-lg bg-zinc-900 px-3 py-2 font-mono text-[11px] leading-relaxed text-zinc-100">
      <code className="flex-1 break-all">{text}</code>
      <button type="button" aria-label="Copy command" className="shrink-0 rounded p-1 hover:bg-white/10"
        onClick={() => navigator.clipboard.writeText(text).then(() => toast("Copied"), () => toast("Could not copy", "err"))}>
        <Copy className="size-3.5" />
      </button>
    </div>
  );
}

/**
 * The phone's home-screen icon is built into the mobile app, so it can't change live like the logo, colours and
 * banners. These are the exact steps to ship it; highlighted after the icon was changed until marked done.
 */
function AppIconSteps({ b, pending, onDone }: { b: Brand; pending: boolean; onDone: () => void }) {
  const [origin, setOrigin] = useState("https://your-store.com");
  useEffect(() => setOrigin(window.location.origin), []);
  // Same App ID every time (Play Store identifies the app by it); defaults to com.<storename>.app like setup does.
  const appId = b.android?.packageName || `com.${b.name.toLowerCase().replace(/[^a-z0-9]/g, "") || "store"}.app`;
  return (
    <details open={pending} className={`rounded-xl border p-4 text-sm ${pending ? "border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/30" : "border-zinc-200 dark:border-zinc-800"}`}>
      <summary className="flex cursor-pointer items-center gap-2 font-semibold">
        {pending ? <AlertTriangle className="size-4 text-amber-600" /> : <Smartphone className="size-4 text-zinc-500" />}
        {pending ? "App icon changed — update the mobile app to show it" : "How to change the mobile app icon"}
      </summary>
      <div className="mt-3 space-y-3 text-zinc-700 dark:text-zinc-300">
        <p className="text-xs">Logo, colours, fonts, banners, products and prices update in the app <b>automatically</b>. Only the
          <b> home-screen app icon</b> is built into the app (an Android/iOS rule), so a new icon needs an app update:</p>
        <ol className="list-decimal space-y-3 pl-5 text-xs">
          <li>On the laptop, open <b>PowerShell</b> in the project&apos;s <code>mobile</code> folder.</li>
          <li>Raise the app version in <code>mobile/pubspec.yaml</code> (Play Store needs a higher number every update), e.g.
            <code> version: 1.0.0+1</code> → <code>version: 1.0.1+2</code>.</li>
          <li>Download this icon into the app and regenerate all icon sizes:
            <Cmd text={`.\\setup.ps1 -Name "${b.name}" -AppId "${appId}" -Api "${origin}"`} /></li>
          <li>Build the Play Store file:
            <Cmd text="flutter build appbundle --dart-define-from-file=env.json" /></li>
          <li>In <b>Google Play Console</b> → your app → <b>Production → Create new release</b>, upload
            <code> mobile/build/app/outputs/bundle/release/app-release.aab</code> and roll it out.</li>
          <li>Customers see the new icon after the app updates on their phone (usually within a day).</li>
        </ol>
        <p className="text-xs text-zinc-500">Testing on your own phone instead: connect it by USB and run
          <code> flutter build apk --release --dart-define-from-file=env.json</code>, then
          <code> adb install -r build/app/outputs/flutter-apk/app-release.apk</code>.</p>
        {pending && <button type="button" onClick={onDone} className="btn-primary py-2 text-xs"><Check className="size-4" />Done — app updated</button>}
      </div>
    </details>
  );
}

/** Search settings + a live preview of how the store looks in Google. Everything is per store (white-label). */
function SeoSection({ b, setDescription, setSeo }: { b: Brand; setDescription: (v: string) => void; setSeo: (p: Partial<NonNullable<Brand["seo"]>>) => void }) {
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const seo = b.seo ?? { title: "", keywords: "", google: "", bing: "" };
  const title = seo.title || `${b.name} — ${b.tagline}`;
  return (
    <Section title="SEO (Google search)">
      <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900" aria-label="Google preview">
        <p className="text-xs text-zinc-500">{origin.replace(/^https?:\/\//, "")}</p>
        <p className="mt-0.5 truncate text-lg text-[#1a0dab] dark:text-[#8ab4f8]">{title.length > 60 ? `${title.slice(0, 60)}…` : title}</p>
        <p className="line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">{b.description || "Add a description below."}</p>
      </div>
      <Field label={`Google title (${title.length}/60)`} hint="Leave empty to use “Store name — Tagline”. Keep it under 60 characters with your main keyword, e.g. “Urvi Fashion — Kids Ethnic Wear in Harij”.">
        <input className="input" value={seo.title} maxLength={70} placeholder={`${b.name} — ${b.tagline}`} onChange={(e) => setSeo({ title: e.target.value })} />
      </Field>
      <Field label={`Description (${b.description.length}/160)`} hint="Shown under the title in Google and in WhatsApp/Facebook link previews. 120–160 characters works best.">
        <textarea className="input" rows={3} value={b.description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Field label="Keywords" hint="Comma-separated words customers search for, e.g. lehenga choli for girls, kids ethnic wear, plazo set.">
        <input className="input" value={seo.keywords} maxLength={200} onChange={(e) => setSeo({ keywords: e.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Google Search Console code" hint="Search Console → Add property → HTML tag → paste the code (or the whole tag).">
          <input className="input font-mono text-xs" value={seo.google} maxLength={300} onChange={(e) => setSeo({ google: e.target.value })} />
        </Field>
        <Field label="Bing Webmaster code" hint="Bing Webmaster Tools → Add site → HTML meta tag → paste it.">
          <input className="input font-mono text-xs" value={seo.bing} maxLength={300} onChange={(e) => setSeo({ bing: e.target.value })} />
        </Field>
      </div>
      <div className="space-y-4 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
        <div>
          <p className="font-semibold">Local shop (Google Maps &amp; &ldquo;near me&rdquo; searches)</p>
          <p className="text-xs text-zinc-500">Hidden data for Google only — nothing here is shown on the website or app. Fill it exactly as on your Google Business Profile.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Shop type">
            <select className="input" value={seo.type ?? "ClothingStore"} onChange={(e) => setSeo({ type: e.target.value as "ClothingStore" })}>
              <option value="ClothingStore">Clothing store</option>
              <option value="ShoeStore">Shoe store</option>
              <option value="Store">General store</option>
            </select>
          </Field>
          <Field label="Price range" hint="₹ cheap · ₹₹ mid · ₹₹₹ premium"><input className="input" value={seo.priceRange ?? ""} maxLength={20} placeholder="₹₹" onChange={(e) => setSeo({ priceRange: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Street address"><input className="input" value={seo.street ?? ""} maxLength={200} placeholder="Shop no., road, landmark" onChange={(e) => setSeo({ street: e.target.value })} /></Field></div>
          <Field label="City / town"><input className="input" value={seo.city ?? ""} maxLength={60} placeholder="Harij" onChange={(e) => setSeo({ city: e.target.value })} /></Field>
          <Field label="City in Gujarati" hint="So Gujarati searches (કપડાની દુકાન હારીજ) find you"><input className="input" value={seo.cityLocal ?? ""} maxLength={60} placeholder="હારીજ" onChange={(e) => setSeo({ cityLocal: e.target.value })} /></Field>
          <Field label="State"><input className="input" value={seo.region ?? ""} maxLength={60} placeholder="Gujarat" onChange={(e) => setSeo({ region: e.target.value })} /></Field>
          <Field label="PIN code"><input className="input" inputMode="numeric" value={seo.postalCode ?? ""} maxLength={6} onChange={(e) => setSeo({ postalCode: e.target.value })} /></Field>
          <Field label="Opening hours" hint="Mo Tu We Th Fr Sa Su; e.g. Mo-Sa 09:30-21:00, Su 10:00-14:00"><input className="input font-mono text-xs" value={seo.hours ?? ""} maxLength={120} onChange={(e) => setSeo({ hours: e.target.value })} /></Field>
          <Field label="Latitude" hint="Google Maps → long-press your shop → copy the first number"><input className="input font-mono text-xs" value={seo.lat ?? ""} maxLength={20} onChange={(e) => setSeo({ lat: e.target.value })} /></Field>
          <Field label="Longitude" hint="…and the second number"><input className="input font-mono text-xs" value={seo.lng ?? ""} maxLength={20} onChange={(e) => setSeo({ lng: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Google Maps link" hint="Google Maps → your shop → Share → Copy link"><input className="input" value={seo.mapUrl ?? ""} maxLength={400} onChange={(e) => setSeo({ mapUrl: e.target.value })} /></Field></div>
          <div className="sm:col-span-2"><Field label="Areas you serve / deliver to" hint="Comma separated. Only places you really serve."><input className="input" value={seo.areas ?? ""} maxLength={300} placeholder="Harij, Patan, Sami, Radhanpur, Chanasma" onChange={(e) => setSeo({ areas: e.target.value })} /></Field></div>
          <div className="sm:col-span-2"><Field label="Other names / spellings" hint="How people may type your shop name, in any language. Comma separated."><input className="input" value={seo.altNames ?? ""} maxLength={300} placeholder={`${b.name} Harij, ઉર્વી ફેશન, उर्वी फैशन`} onChange={(e) => setSeo({ altNames: e.target.value })} /></Field></div>
          <Field label="Google Analytics 4 ID" hint="analytics.google.com → Admin → Data streams → Measurement ID"><input className="input font-mono text-xs" value={seo.ga4 ?? ""} maxLength={20} placeholder="G-XXXXXXXXXX" onChange={(e) => setSeo({ ga4: e.target.value })} /></Field>
        </div>
      </div>
      <p className="text-xs text-zinc-500">
        Automatic for every store: sitemap at <a className="underline" href="/sitemap.xml" target="_blank">/sitemap.xml</a> (all products and categories),
        <a className="underline" href="/robots.txt" target="_blank"> /robots.txt</a>, product rich results (price, stock, rating), breadcrumbs, and
        Google search box. After verifying in Search Console, submit <code>{origin}/sitemap.xml</code> there.
      </p>
    </Section>
  );
}

export default function BrandForm({ initial }: { initial: Brand }) {
  const { toast } = useApp();
  const router = useRouter();
  const [b, setB] = useState<Brand>(initial);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [iconFile, setIconFile] = useState<File | null>(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [removeIcon, setRemoveIcon] = useState(false);
  const [pending, start] = useTransition();
  // Remembered in this browser until the admin confirms the app was rebuilt with the new icon.
  const [iconPending, setIconPending] = useState(false);
  useEffect(() => setIconPending(localStorage.getItem(ICON_PENDING) === "1"), []);
  const markIcon = (v: boolean) => { setIconPending(v); if (v) localStorage.setItem(ICON_PENDING, "1"); else localStorage.removeItem(ICON_PENDING); };
  const set = <K extends keyof Brand>(k: K, v: Brand[K]) => setB((x) => ({ ...x, [k]: v }));
  const setIn = <K extends "contact" | "legal" | "announcement">(k: K, patch: Partial<Brand[K]>) => setB((x) => ({ ...x, [k]: { ...x[k], ...patch } }));

  const logoUrl = useMemo(() => (logoFile ? URL.createObjectURL(logoFile) : removeLogo ? undefined : b.logo), [logoFile, removeLogo, b.logo]);
  const iconUrl = useMemo(() => (iconFile ? URL.createObjectURL(iconFile) : removeIcon ? undefined : b.icon), [iconFile, removeIcon, b.icon]);
  useEffect(() => () => { if (logoFile && logoUrl) URL.revokeObjectURL(logoUrl); }, [logoFile, logoUrl]);
  useEffect(() => () => { if (iconFile && iconUrl) URL.revokeObjectURL(iconUrl); }, [iconFile, iconUrl]);
  const pal = palette(isHex(b.primary) ? b.primary : initial.primary);
  const previewVars = Object.fromEntries(Object.entries(pal).map(([k, v]) => [`--brand-${k}`, v])) as React.CSSProperties;
  const font = FONT_PRESETS[b.font] ?? FONT_PRESETS.classic;
  const sampleRef = `${(b.orderPrefix || "AB").toUpperCase()}${new Date().toISOString().slice(2, 10).replace(/-/g, "")}-1A2B3C4D`;

  const save = () => start(async () => {
    const fd = new FormData();
    fd.set("data", JSON.stringify(b));
    if (logoFile) fd.set("logo", logoFile);
    if (iconFile) fd.set("icon", iconFile);
    if (removeLogo) fd.set("removeLogo", "1");
    if (removeIcon) fd.set("removeIcon", "1");
    const r = await saveBrand(fd);
    if (!r.ok) return toast(r.error, "err");
    const iconChanged = !!iconFile || removeIcon;
    setB(r.data); setLogoFile(null); setIconFile(null); setRemoveLogo(false); setRemoveIcon(false);
    if (iconChanged) markIcon(true);
    toast(iconChanged ? "Saved. Follow the steps below to update the app icon on phones." : "Branding saved — the whole store is updated");
    router.refresh();
  });

  const upload = (label: string, url: string | undefined, onFile: (f: File) => void, onRemove: () => void, tile: React.ReactNode) => (
    <div>
      <span className="label">{label}</span>
      <div className="flex items-center gap-3">
        {tile}
        <label className="btn-ghost cursor-pointer py-2"><ImagePlus className="size-4" />{url ? "Replace" : "Upload"}
          <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
        </label>
        {url && <button type="button" onClick={onRemove} className="btn-ghost py-2 text-red-600" aria-label={`Remove ${label}`}><Trash2 className="size-4" /></button>}
      </div>
    </div>
  );

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
      <div className="space-y-5">
        <Section title="Identity">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Store name"><input className="input" value={b.name} maxLength={40} onChange={(e) => set("name", e.target.value)} /></Field>
            <Field label="Short name" hint="Under the app icon on phones (max 12)"><input className="input" value={b.shortName} maxLength={12} onChange={(e) => set("shortName", e.target.value)} /></Field>
            <div className="sm:col-span-2"><Field label="Tagline"><input className="input" value={b.tagline} maxLength={80} onChange={(e) => set("tagline", e.target.value)} /></Field></div>
          </div>
          <Toggle label="Show a coloured dot after the name (text logo only)" on={b.wordmarkDot} onChange={(v) => set("wordmarkDot", v)} />
          <div className="grid gap-5 sm:grid-cols-2">
            {upload("Logo (wide, PNG with transparent background)", logoUrl, (f) => { setLogoFile(f); setRemoveLogo(false); }, () => { setLogoFile(null); setRemoveLogo(true); },
              <span className="grid h-16 w-32 place-items-center overflow-hidden rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-2 dark:border-zinc-700 dark:bg-zinc-800">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {logoUrl ? <img src={logoUrl} alt="Logo" className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-zinc-400">Text logo</span>}
              </span>)}
            {upload("App icon (square, 512×512)", iconUrl, (f) => { setIconFile(f); setRemoveIcon(false); }, () => { setIconFile(null); setRemoveIcon(true); },
              <IconTile src={iconUrl} name={b.name} primary={pal[500]} />)}
          </div>
          {!iconUrl && <p className="text-xs text-zinc-500">No icon uploaded: the app icon and favicon are generated from your first letter on the brand colour (shown above).</p>}
          <AppIconSteps b={b} pending={iconPending} onDone={() => markIcon(false)} />
        </Section>

        <Section title="Look">
          <div>
            <span className="label">Brand colour</span>
            <div className="flex flex-wrap items-center gap-2">
              <input type="color" value={isHex(b.primary) ? b.primary : "#000000"} onChange={(e) => set("primary", e.target.value)} className="h-10 w-14 cursor-pointer rounded-lg border border-zinc-300 bg-transparent dark:border-zinc-700" aria-label="Pick brand colour" />
              <input className="input w-32 font-mono" value={b.primary} maxLength={7} onChange={(e) => set("primary", e.target.value)} aria-label="Brand colour hex" />
              {SWATCHES.map((c) => <button key={c} type="button" onClick={() => set("primary", c)} aria-label={c} className={`size-8 rounded-full ring-offset-2 dark:ring-offset-zinc-900 ${b.primary === c ? "ring-2 ring-zinc-900 dark:ring-white" : ""}`} style={{ background: c }} />)}
            </div>
            {!isHex(b.primary) && <p className="mt-1 text-xs text-red-600">Enter a 6-digit hex colour like #f45d17</p>}
            <div className="mt-3 flex overflow-hidden rounded-xl">{Object.entries(pal).map(([k, v]) => <span key={k} title={`${k} ${v}`} className="h-8 flex-1" style={{ background: v }} />)}</div>
          </div>
          <div>
            <span className="label">Font style</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {(Object.keys(FONT_PRESETS) as FontPreset[]).map((k) => (
                <button key={k} type="button" onClick={() => set("font", k)} className={`rounded-2xl border p-4 text-left transition ${b.font === k ? "border-zinc-900 ring-1 ring-zinc-900 dark:border-white dark:ring-white" : "border-zinc-200 hover:border-zinc-400 dark:border-zinc-700"}`}>
                  <span className="block text-xl font-bold" style={{ fontFamily: FONT_PRESETS[k].head }}>{b.name || "Your store"}</span>
                  <span className="block text-xs text-zinc-500" style={{ fontFamily: FONT_PRESETS[k].body }}>{FONT_PRESETS[k].label}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="label">Default theme for new visitors</span>
            <div className="flex gap-2">{(["light", "dark", "system"] as const).map((t) => <button key={t} type="button" onClick={() => set("defaultTheme", t)} className={`chip capitalize ${b.defaultTheme === t ? "chip-on" : ""}`}>{t}</button>)}</div>
          </div>
        </Section>

        <Section title="Store content">
          <Toggle label="Announcement bar at the top of the store" on={b.announcement.enabled} onChange={(v) => setIn("announcement", { enabled: v })} />
          <Field label="Announcement text"><input className="input" value={b.announcement.text} maxLength={140} onChange={(e) => setIn("announcement", { text: e.target.value })} /></Field>
          <Field label="Footer about text"><textarea className="input" rows={2} value={b.footerAbout} maxLength={300} onChange={(e) => set("footerAbout", e.target.value)} /></Field>
        </Section>

        <SeoSection b={b} setDescription={(v) => set("description", v)} setSeo={(patch) => setB((x) => ({ ...x, seo: { title: "", keywords: "", google: "", bing: "", ...x.seo, ...patch } }))} />

        <Section title="Contact & legal">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Support email"><input className="input" type="email" value={b.contact.email} onChange={(e) => setIn("contact", { email: e.target.value })} /></Field>
            <Field label="Support phone"><input className="input" value={b.contact.phone} maxLength={20} onChange={(e) => setIn("contact", { phone: e.target.value })} /></Field>
            <Field label="WhatsApp number" hint="With country code, digits only (e.g. 919876543210)"><input className="input" inputMode="numeric" value={b.contact.whatsapp} onChange={(e) => setIn("contact", { whatsapp: e.target.value.replace(/\D/g, "") })} /></Field>
            <Field label="Store address"><input className="input" value={b.contact.address} maxLength={200} onChange={(e) => setIn("contact", { address: e.target.value })} /></Field>
            <Field label="Legal company name (invoice)"><input className="input" value={b.legal.company} maxLength={80} onChange={(e) => setIn("legal", { company: e.target.value })} /></Field>
            <Field label="GSTIN"><input className="input font-mono uppercase" value={b.legal.gstin} maxLength={15} onChange={(e) => setIn("legal", { gstin: e.target.value.toUpperCase() })} /></Field>
            <div className="sm:col-span-2"><Field label="Registered address (invoice)"><input className="input" value={b.legal.address} maxLength={200} onChange={(e) => setIn("legal", { address: e.target.value })} /></Field></div>
            <div className="sm:col-span-2"><Field label="Invoice footer note"><textarea className="input" rows={2} value={b.legal.invoiceNote} maxLength={300} onChange={(e) => setIn("legal", { invoiceNote: e.target.value })} /></Field></div>
          </div>
        </Section>

        <Section title="Programme names">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Order number prefix" hint={`New orders: ${sampleRef}`}><input className="input font-mono uppercase" value={b.orderPrefix} maxLength={4} onChange={(e) => set("orderPrefix", e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))} /></Field>
            <Field label="Membership name" hint={`Shown as “${memberProgram(b)}”`}><input className="input" value={b.membershipName} maxLength={20} onChange={(e) => set("membershipName", e.target.value)} /></Field>
            <Field label="Reward coin name" hint={`e.g. “120 ${b.coinName || "coins"}”`}><input className="input" value={b.coinName} maxLength={20} onChange={(e) => set("coinName", e.target.value)} /></Field>
          </div>
        </Section>

        <Section title="Android app (APK / Play Store)">
          <p className="text-sm text-zinc-500">Built an Android app from this site with PWABuilder or Bubblewrap? Paste its package name and signing fingerprint here. Android then opens it full-screen with no URL bar at the top. Both values are in the PWABuilder download (<code>assetlinks.json</code> / signing key info).</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Package name" hint="e.g. app.vercel.clothing_psi_six.twa"><input className="input font-mono" value={b.android.packageName} maxLength={150} onChange={(e) => set("android", { ...b.android, packageName: e.target.value.trim() })} /></Field>
            <Field label="SHA-256 signing fingerprint(s)" hint="One per line. Add the Play Store app-signing key too if you publish there."><textarea className="input font-mono text-xs" rows={3} value={b.android.sha256.join("\n")} onChange={(e) => set("android", { ...b.android, sha256: e.target.value.split(/\n+/) })} /></Field>
          </div>
          {b.android.packageName && <p className="text-xs text-zinc-500">Served at <code>/.well-known/assetlinks.json</code> once saved.</p>}
        </Section>

        <Section title="Demo mode">
          <Toggle label="Show demo login hints on the login page" on={b.showDemoLogins} onChange={(v) => set("showDemoLogins", v)} />
          {b.showDemoLogins && <p className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-300"><AlertTriangle className="size-4 shrink-0" />Turn this off for a real store — it shows demo account passwords to every visitor.</p>}
        </Section>

        <div className="sticky bottom-20 z-10 md:bottom-4"><button onClick={save} disabled={pending || !isHex(b.primary)} className="btn-primary w-full py-3 shadow-lg sm:w-auto">{pending ? "Saving…" : "Save branding"}</button></div>
      </div>

      {/* Live preview with the edited palette applied locally */}
      <aside className="xl:sticky xl:top-6 xl:self-start" style={previewVars}>
        <p className="label">Live preview</p>
        <div className="card overflow-hidden" style={{ fontFamily: font.body }}>
          {b.announcement.enabled && b.announcement.text && <p className="bg-zinc-900 px-3 py-1.5 text-center text-[10px] text-white">{b.announcement.text}</p>}
          <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
            <span className="text-lg font-bold" style={{ fontFamily: font.head }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {logoUrl ? <img src={logoUrl} alt="" className="h-6 w-auto max-w-[140px] object-contain" /> : <>{b.name || "Store"}{b.wordmarkDot && <span style={{ color: pal[500] }}>.</span>}</>}
            </span>
            <span className="size-6 rounded-full" style={{ background: pal[500] }} />
          </div>
          <div className="space-y-3 p-4">
            <p className="text-xs uppercase tracking-wider text-zinc-500">{b.tagline}</p>
            <p className="text-2xl font-bold" style={{ fontFamily: font.head }}>New season edit</p>
            <p className="text-sm"><b style={{ color: pal[600] }}>₹1,299</b> <span className="text-zinc-400 line-through">₹2,499</span> <span className="badge" style={{ background: pal[100], color: pal[700] }}>48% off</span></p>
            <button type="button" className="btn w-full text-white" style={{ background: pal[500] }}>Add to bag</button>
            <p className="rounded-xl p-2 text-center text-xs" style={{ background: pal[50], color: pal[700] }}>👑 Join {memberProgram(b)} · earn 50 {b.coinName}</p>
          </div>
          <div className="flex items-center gap-3 border-t border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-800/40">
            <IconTile src={iconUrl} name={b.name} primary={pal[500]} size={52} />
            <div><p className="text-sm font-semibold">{b.shortName || "Store"}</p><p className="text-xs text-zinc-500">Home-screen app icon</p></div>
          </div>
        </div>
      </aside>
    </div>
  );
}
