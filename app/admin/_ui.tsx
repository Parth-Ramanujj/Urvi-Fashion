"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { BarChart3, Contact, Star, FolderTree, Crown, Database, HeartHandshake, Images, LayoutDashboard, Palette, MapPinned, Megaphone, MessageSquare, MoreHorizontal, Package, Share2, ShoppingCart, Store, Users, X } from "lucide-react";
import { useApp } from "@/components/Providers";

type NavLink = readonly [href: string, label: string, icon: typeof Store];
const GROUPS: [string, NavLink[]][] = [
  ["Overview", [["/admin", "Dashboard", LayoutDashboard], ["/admin/analytics", "Analytics", BarChart3]]],
  ["Sales", [["/admin/orders", "Orders", ShoppingCart], ["/admin/products", "Products", Package], ["/admin/categories", "Categories", FolderTree], ["/admin/delivery", "Delivery", MapPinned]]],
  ["Customers", [["/admin/customers", "Customers", Users], ["/admin/retention", "Retention", HeartHandshake], ["/admin/membership", "Membership", Crown], ["/admin/support", "Support", MessageSquare], ["/admin/reviews", "Reviews", Star], ["/admin/crm", "CRM", Contact], ["/admin/social", "Social media", Share2]]],
  ["Store", [["/admin/marketing", "Marketing", Megaphone], ["/admin/branding", "Branding", Palette], ["/admin/banners", "Banners", Images], ["/admin/database", "Database", Database]]],
];
const LINKS = GROUPS.flatMap(([, links]) => links);
export const ADMIN_LINKS = LINKS;
/** href → count of things waiting there (orders to handle, open tickets). */
export type NavBadges = Record<string, number>;
const Count = ({ n, on }: { n?: number; on?: boolean }) => (n ? <span className={`ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${on ? "bg-white/20 dark:bg-zinc-900/15" : "bg-brand-500 text-white"}`}>{n > 99 ? "99+" : n}</span> : null);

/** Desktop sidebar: grouped links, scrolls on its own when the window is short. */
export function AdminNav({ badges = {} }: { badges?: NavBadges }) {
  const path = usePathname();
  return (
    <nav className="no-scrollbar flex-1 space-y-5 overflow-y-auto px-3 pb-4" aria-label="Admin">
      {GROUPS.map(([group, links]) => (
        <div key={group}>
          <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">{group}</p>
          <div className="space-y-0.5">
            {links.map(([href, label, Icon]) => {
              const on = isOn(path, href);
              return (
                <Link key={href} href={href} aria-current={on ? "page" : undefined}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition ${on ? "bg-zinc-900 text-white shadow-sm dark:bg-white dark:text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"}`}>
                  <Icon className="size-4 shrink-0" />{label}<Count n={badges[href]} on={on} />
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

const isOn = (path: string, href: string) => (href === "/admin" ? path === href : path.startsWith(href));
const PRIMARY = ["/admin", "/admin/orders", "/admin/products", "/admin/customers"];

/** Phone layout: app-style bottom tabs; every other page lives in the "More" sheet. */
export function AdminBottomNav({ badges = {} }: { badges?: NavBadges }) {
  const path = usePathname();
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [path]);
  const rest = LINKS.filter(([h]) => !PRIMARY.includes(h));
  const moreOn = rest.some(([h]) => isOn(path, h));
  return (
    <>
      <nav className="no-print fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-zinc-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden dark:border-zinc-800 dark:bg-zinc-900/95" aria-label="Admin tabs">
        {LINKS.filter(([h]) => PRIMARY.includes(h)).map(([href, label, Icon]) => (
          <Link key={href} href={href} aria-current={isOn(path, href) ? "page" : undefined} className={`relative flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium ${isOn(path, href) ? "text-brand-600" : "text-zinc-500"}`}><Icon className="size-5" />{label}{badges[href] ? <span className="absolute right-[calc(50%-1.4rem)] top-1 min-w-4 rounded-full bg-brand-500 px-1 text-center text-[9px] font-bold leading-4 text-white">{badges[href] > 99 ? "99+" : badges[href]}</span> : null}</Link>
        ))}
        <button onClick={() => setMore(true)} aria-expanded={more} className={`flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium ${moreOn ? "text-brand-600" : "text-zinc-500"}`}><MoreHorizontal className="size-5" />More</button>
      </nav>
      {more && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="More admin pages">
          <div className="absolute inset-0 animate-fade-in bg-black/40" onClick={() => setMore(false)} />
          <div onClick={(e) => (e.target as HTMLElement).closest("a") && setMore(false)} className="absolute inset-x-0 bottom-0 mx-auto max-h-[85dvh] max-w-xl animate-slide-up overflow-y-auto rounded-t-3xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] dark:bg-zinc-900">
            <div className="mb-3 flex items-center justify-between"><p className="font-semibold">More</p><button onClick={() => setMore(false)} aria-label="Close" className="rounded-full p-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"><X className="size-5" /></button></div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {[...rest, ["/", "View store", Store] as NavLink].map(([href, label, Icon]) => (
                <Link key={href} href={href} className={`relative flex flex-col items-center gap-1.5 rounded-2xl p-3 text-center text-xs font-medium ${href !== "/" && isOn(path, href) ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "bg-zinc-50 dark:bg-zinc-800/60"}`}><Icon className="size-5" />{label}{badges[href] ? <span className="absolute right-2 top-2 min-w-4 rounded-full bg-brand-500 px-1 text-center text-[9px] font-bold leading-4 text-white">{badges[href]}</span> : null}</Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** Runs a server action returning Result, toasts the outcome and refreshes server data. */
export function useAct() {
  const { toast } = useApp();
  const router = useRouter();
  const [pending, start] = useTransition();
  const act = <T,>(fn: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>, okMsg?: string, after?: (data: T) => void) =>
    start(async () => {
      // Slow calls (Meta checks, campaigns) get a "please wait" so the click never feels ignored.
      const slow = setTimeout(() => toast("Working on it… please wait"), 900);
      const r = await fn().finally(() => clearTimeout(slow));
      if (!r.ok) return toast(r.error, "err");
      if (okMsg) toast(okMsg);
      after?.(r.data);
      router.refresh();
    });
  return { pending, act };
}

export function PageTitle({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 sm:mb-6">
      <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
      {children}
    </div>
  );
}

export const STATUS_TONE: Record<string, string> = {
  placed: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300",
  packed: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300",
  shipped: "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300",
  out_for_delivery: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  delivered: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  cancelled: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  return_requested: "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300",
  exchange_requested: "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300",
  returned: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  exchanged: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  return_rejected: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
};
