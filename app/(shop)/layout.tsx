import Link from "next/link";
import Header from "@/components/Header";
import Logo from "@/components/Logo";
import { getBrand, getCategories } from "@/lib/server-utils";

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  const b = getBrand();
  return (
    <>
      <Header />
      <main className="min-h-[70vh] pb-20 md:pb-0">{children}</main>
      <footer className="no-print mt-24 border-t border-zinc-200 bg-surface/60 pb-24 dark:border-zinc-800 dark:bg-zinc-900/40 md:pb-0">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-zinc-500">{b.footerAbout}</p>
            {(b.contact.email || b.contact.phone || b.contact.whatsapp) && (
              <p className="mt-3 space-y-1 text-sm text-zinc-500">
                {b.contact.email && <a href={`mailto:${b.contact.email}`} className="block hover:text-zinc-900 dark:hover:text-white">{b.contact.email}</a>}
                {b.contact.phone && <a href={`tel:${b.contact.phone.replace(/\s/g, "")}`} className="block hover:text-zinc-900 dark:hover:text-white">{b.contact.phone}</a>}
                {b.contact.whatsapp && <a href={`https://wa.me/${b.contact.whatsapp}`} target="_blank" rel="noopener noreferrer" className="block hover:text-zinc-900 dark:hover:text-white">WhatsApp us</a>}
              </p>
            )}
          </div>
          {[
            ["Shop", [["New in", "/shop?sort=new"], ...getCategories(true).map((c) => [c.label, `/shop?category=${c.slug}`])]],
            ["Help", [["Track order", "/track"], ["Returns & exchanges", "/account/orders"], ["Contact support", "/account/support"], ["Size guide", "/size-guide"], ["Terms", "/terms"], ["Privacy policy", "/privacy"]]],
            ["Account", [["My account", "/account"], ["Wishlist", "/wishlist"], ["Addresses", "/account/addresses"], ["Log in", "/login"]]],
          ].map(([title, links]) => (
            <div key={title as string}>
              <p className="label">{title as string}</p>
              <ul className="space-y-2 text-sm">{(links as string[][]).map(([l, h]) => <li key={l}><Link href={h} className="text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white">{l}</Link></li>)}</ul>
            </div>
          ))}
        </div>
        <p className="mx-auto max-w-7xl border-t border-zinc-200 px-4 py-6 text-xs text-zinc-500 dark:border-zinc-800">© {new Date().getFullYear()} {b.legal.company || b.name}. All rights reserved.</p>
      </footer>
    </>
  );
}
