import Link from "next/link";
import { getBrand } from "@/lib/server-utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Contact us" };

/** Seller details and grievance contact (Consumer Protection (E-Commerce) Rules 2020), filled from Admin → Branding. */
export default function ContactPage() {
  const b = getBrand(), c = b.contact, l = b.legal;
  const rows: [string, React.ReactNode][] = [
    ["Seller", l.company || b.name],
    ["Address", l.address || c.address],
    ["GSTIN", l.gstin],
    ["Email", c.email && <a href={`mailto:${c.email}`} className="underline">{c.email}</a>],
    ["Phone", c.phone && <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="underline">{c.phone}</a>],
    ["WhatsApp", c.whatsapp && <a href={`https://wa.me/${c.whatsapp.replace(/\D/g, "")}`} className="underline" rel="noopener noreferrer" target="_blank">Chat with us</a>],
  ];
  return (
    <article className="mx-auto max-w-3xl space-y-4 px-4 py-10 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
      <h1 className="font-display text-3xl font-bold text-zinc-900 dark:text-white">Contact us</h1>
      <dl className="card divide-y divide-zinc-200 dark:divide-zinc-800">
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="flex gap-4 p-4"><dt className="w-24 shrink-0 font-semibold text-zinc-900 dark:text-white">{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
      <p>Already have an order? Raise a ticket from <Link href="/account/support" className="underline">Support</Link> and we&apos;ll reply there.</p>
      <h2 className="pt-2 text-base font-semibold text-zinc-900 dark:text-white">Grievance officer</h2>
      <p>For complaints about an order, a product or this website, write to {c.email ? <a href={`mailto:${c.email}`} className="underline">{c.email}</a> : "us through Support"}. We acknowledge complaints within 48 hours and resolve them within one month.</p>
      <p>See also: <Link href="/returns" className="underline">Returns, refunds &amp; shipping</Link> · <Link href="/terms" className="underline">Terms</Link> · <Link href="/privacy" className="underline">Privacy policy</Link></p>
    </article>
  );
}
