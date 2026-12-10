"use client";
import Link from "next/link";
import { useState } from "react";
import { Camera, LayoutDashboard, Megaphone, MessageCircle, Settings as SettingsIcon, Users, Zap } from "lucide-react";
import { AdsPanel } from "./AdsPanel";
import { AutomationPanel } from "./AutomationPanel";
import { SettingsPanel } from "./SettingsPanel";
import type { CrmData } from "./types";
import { CustomersView } from "./CustomersPanel";
import { InboxView } from "./InboxPanel";
import { Overview } from "./OverviewPanel";

export type Tab = "overview" | "customers" | "inbox" | "automations" | "social" | "ads" | "settings";
const TABS: [Tab, string, typeof LayoutDashboard][] = [
  ["overview", "Overview", LayoutDashboard],
  ["customers", "Leads & Customers", Users],
  ["inbox", "One Inbox", MessageCircle],
  ["automations", "Automations", Zap],
  ["social", "Social & AI Studio", Camera],
  ["ads", "Ads", Megaphone],
  ["settings", "Settings", SettingsIcon],
];

export function CrmUI({ data, tab: first }: { data: CrmData; tab?: string }) {
  const [tab, setTab] = useState<Tab>(TABS.find(([id]) => id === first)?.[0] ?? "overview");
  const { settings } = data;
  return (
    <div className="space-y-6">
      <div className="no-scrollbar flex gap-1 overflow-x-auto rounded-2xl border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900">
        {TABS.map(([id, label, Icon]) => (
          <button key={id} onClick={() => setTab(id)} aria-current={tab === id ? "page" : undefined}
            className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition ${tab === id ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"}`}>
            <Icon className="size-4" />{label}
          </button>
        ))}
      </div>

      {data.errors.length > 0 && (
        <div className="card border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          <p className="font-semibold">Some live data could not be loaded</p>
          <ul className="mt-1 list-inside list-disc space-y-0.5 text-xs">{data.errors.slice(0, 6).map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}

      {tab === "overview" && <Overview data={data} onTab={setTab} />}
      {tab === "customers" && <CustomersView data={data} />}
      {tab === "inbox" && <InboxView data={data} />}
      {tab === "automations" && <AutomationPanel automations={settings.automations} rules={settings.whatsapp.rules} templates={data.templates} />}
      {tab === "social" && (
        <div className="card space-y-3 p-8 text-center">
          <p className="font-semibold">Social media has its own section now</p>
          <p className="mx-auto max-w-md text-sm text-zinc-500">Posts, comments, DMs, insights, reports and the AI agent of each account are together in one place.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/admin/social?p=instagram" className="btn-brand">Open Instagram</Link>
            <Link href="/admin/social?p=facebook" className="btn-ghost">Open Facebook</Link>
          </div>
        </div>
      )}
      {tab === "ads" && <AdsPanel data={data} />}
      {tab === "settings" && <SettingsPanel data={data} />}
    </div>
  );
}
