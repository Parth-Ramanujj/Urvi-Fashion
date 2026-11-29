import Link from "next/link";
import { Store } from "lucide-react";
import { pageUser } from "@/lib/auth";
import Logo from "@/components/Logo";
import { AdminBottomNav, AdminNav } from "./_ui";

export const metadata = { title: "Admin", robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = await pageUser("/admin", "admin");
  const logo = <Link href="/admin"><Logo className="text-xl" suffix={<span className="font-sans text-xs font-semibold uppercase tracking-wider text-zinc-400">admin</span>} /></Link>;
  return (
    <div className="min-h-dvh bg-zinc-50 dark:bg-zinc-950 lg:flex">
      {/* Phone & tablet: slim top bar; pages are reached from the bottom tabs. */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-zinc-200 bg-white/90 px-4 py-3 backdrop-blur sm:px-6 lg:hidden dark:border-zinc-800 dark:bg-zinc-900/90">
        {logo}
        <div className="flex items-center gap-2">
          <Link href="/" className="btn-ghost px-3 py-1.5 text-xs"><Store className="size-3.5" />Store</Link>
          <span title={me.name} className="grid size-8 place-items-center rounded-full bg-zinc-900 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900">{me.name[0]?.toUpperCase()}</span>
        </div>
      </header>
      {/* Desktop: fixed-height sidebar with its own scroll. */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 lg:flex">
        <div className="px-6 py-5">{logo}</div>
        <AdminNav />
        <div className="space-y-2 border-t border-zinc-200 p-3 dark:border-zinc-800">
          <Link href="/" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-brand-600 hover:bg-zinc-100 dark:hover:bg-zinc-800"><Store className="size-4" />View store</Link>
          <div className="flex items-center gap-3 px-3 py-1">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-zinc-900 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900">{me.name[0]?.toUpperCase()}</span>
            <span className="min-w-0 text-xs leading-tight"><b className="block truncate text-zinc-800 dark:text-zinc-200">{me.name}</b><span className="text-zinc-500">Administrator</span></span>
          </div>
        </div>
      </aside>
      {/* Grid items default to min-width:auto, so a wide table would stretch the whole page; min-w-0 keeps it inside its own scroller. */}
      <main className="mx-auto w-full min-w-0 max-w-screen-2xl flex-1 p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:p-6 sm:pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:p-8 [&_.grid>*]:min-w-0">{children}</main>
      <AdminBottomNav />
    </div>
  );
}
