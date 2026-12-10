"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CornerDownLeft, Moon, Package, Plus, Search, ShoppingCart, Sun, TicketPercent, User } from "lucide-react";
import { useApp } from "@/components/Providers";
import { adminSearch, type SearchHit } from "@/lib/admin-extra-actions";
import { ADMIN_LINKS } from "./_ui";

const OPEN = "admin:search";
const HIT_ICON = { order: ShoppingCart, customer: User, product: Package };

/** Any button can open the palette; the dialog itself is mounted once in the layout. */
export function SearchButton({ compact }: { compact?: boolean }) {
  const open = () => window.dispatchEvent(new Event(OPEN));
  if (compact) return <button onClick={open} aria-label="Search" className="grid size-8 place-items-center rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800"><Search className="size-4" /></button>;
  return (
    <button onClick={open} className="flex w-full max-w-md items-center gap-2.5 rounded-full border border-zinc-200 bg-zinc-50 px-4 py-2 text-left text-sm text-zinc-500 transition hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600">
      <Search className="size-4 shrink-0" /><span className="flex-1 truncate">Search orders, customers, products…</span>
      <kbd className="rounded-md border border-zinc-300 px-1.5 py-0.5 text-[10px] font-semibold dark:border-zinc-700">Ctrl K</kbd>
    </button>
  );
}

export function ThemeToggle() {
  const { theme, setPref } = useApp();
  return (
    <button onClick={() => setPref("theme", theme === "dark" ? "light" : "dark")} aria-label="Switch light / dark theme" className="grid size-9 place-items-center rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800">
      <Sun className="hidden size-4 dark:block" /><Moon className="size-4 dark:hidden" />
    </button>
  );
}

type Item = { key: string; title: string; sub?: string; href: string; icon: typeof Search };
const ACTIONS: Item[] = [
  { key: "a-product", title: "Add a product", href: "/admin/products/new", icon: Plus },
  { key: "a-coupon", title: "Create a coupon or campaign", href: "/admin/marketing", icon: TicketPercent },
  { key: "a-pack", title: "Orders to pack", href: "/admin/orders?status=placed", icon: ShoppingCart },
];

export default function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const show = () => setOpen(true);
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((v) => !v); }
      else if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener(OPEN, show);
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener(OPEN, show); window.removeEventListener("keydown", key); };
  }, []);

  useEffect(() => { if (open) { setQ(""); setHits([]); setAt(0); input.current?.focus(); } }, [open]);

  // Debounced server search; a stale answer for an older query is dropped.
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setHits([]); setBusy(false); return; }
    let live = true;
    setBusy(true);
    const t = setTimeout(async () => {
      const r = await adminSearch(term);
      if (!live) return;
      setHits(r.ok ? r.data : []);
      setBusy(false);
    }, 200);
    return () => { live = false; clearTimeout(t); };
  }, [q]);

  if (!open) return null;

  const term = q.trim().toLowerCase();
  const pages: Item[] = ADMIN_LINKS.filter(([, label]) => !term || label.toLowerCase().includes(term)).map(([href, label, icon]) => ({ key: href, title: label, href, icon }));
  const actions = ACTIONS.filter((a) => !term || a.title.toLowerCase().includes(term));
  const found: Item[] = hits.map((h) => ({ key: h.href, title: h.title, sub: h.sub, href: h.href, icon: HIT_ICON[h.type] }));
  const groups = ([["Results", found], ["Quick actions", actions], ["Go to", pages]] as [string, Item[]][]).filter(([, items]) => items.length);
  const flat = groups.flatMap(([, items]) => items);
  const go = (href: string) => { setOpen(false); router.push(href); };

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center p-4 pt-[10vh]" role="dialog" aria-modal="true" aria-label="Search the admin">
      <div className="absolute inset-0 animate-fade-in bg-black/50" onClick={() => setOpen(false)} />
      <div className="relative flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        <label className="flex items-center gap-3 border-b border-zinc-200 px-4 dark:border-zinc-800">
          <Search className="size-4 shrink-0 text-zinc-400" />
          <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }} placeholder="Order number, customer name or phone, product, SKU…" aria-label="Search"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setAt((i) => Math.min(flat.length - 1, i + 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setAt((i) => Math.max(0, i - 1)); }
              else if (e.key === "Enter" && flat[at]) go(flat[at].href);
            }}
            className="w-full bg-transparent py-4 text-sm outline-none placeholder:text-zinc-400" />
          {busy && <span className="size-4 shrink-0 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-900 dark:border-zinc-700 dark:border-t-white" />}
        </label>
        <div className="overflow-y-auto p-2">
          {term.length >= 2 && !busy && !found.length && <p className="px-3 py-2 text-sm text-zinc-500">No order, customer or product matches “{q.trim()}”.</p>}
          {groups.map(([name, items]) => (
            <div key={name}>
              <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">{name}</p>
              {items.map((it) => {
                const on = flat[at] === it;
                return (
                  <button key={it.key} onClick={() => go(it.href)} onMouseEnter={() => setAt(flat.indexOf(it))}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm ${on ? "bg-zinc-100 dark:bg-zinc-800" : ""}`}>
                    <it.icon className="size-4 shrink-0 text-zinc-400" />
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{it.title}</span>{it.sub && <span className="block truncate text-xs text-zinc-500">{it.sub}</span>}</span>
                    {on && <CornerDownLeft className="size-3.5 shrink-0 text-zinc-400" />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
