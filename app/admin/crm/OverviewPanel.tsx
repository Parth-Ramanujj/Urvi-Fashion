"use client";
import { Camera, Clock, Megaphone, MessageCircle, Package, Send, Settings as SettingsIcon, Sparkles, Users } from "lucide-react";
import Link from "next/link";
import { useApp } from "@/components/Providers";
import { runCronNow } from "@/lib/crm/settings-actions";
import { retryIntegrationMessage } from "@/lib/crm/whatsapp-actions";
import { useAct } from "../_ui";
import type { CrmData } from "./types";
import type { Tab } from "./CrmUI";
import { StatusBadge, ago } from "./ui-utils";

export function Overview({ data, onTab }: { data: CrmData; onTab: (t: Tab) => void }) {
  const { pending, act } = useAct();
  const { toast } = useApp();
  const out = data.messages.filter((m) => m.direction === "out");
  const since = Date.now() - 30 * 86_400_000;
  const sent30 = out.filter((m) => m.status === "sent" && m.createdAt >= since).length;
  const queued = out.filter((m) => m.status === "queued" || m.status === "sending").length;
  const failed = out.filter((m) => m.status === "failed").length;
  const hotCount = data.customers.filter((c) => c.leadTemp === "hot").length;
  const warmCount = data.customers.filter((c) => c.leadTemp === "warm").length;
  const coldCount = data.customers.filter((c) => c.leadTemp === "cold").length;
  const wa = data.settings.whatsapp;
  const metaSpend = data.meta.insight?.spend;
  const kpis = [
    { label: "WhatsApp", value: wa.configured ? "connected" : "not connected", sub: wa.configured ? wa.displayPhone || wa.verifiedName || "Meta Cloud API" : "Connect in Settings", icon: MessageCircle },
    { label: "Leads (Hot / Warm / Cold)", value: `${hotCount} / ${warmCount} / ${coldCount}`, sub: `${data.customers.length} total customers`, icon: Users },
    { label: "Messages sent · 30d", value: sent30, sub: `${queued} queued · ${failed} failed`, icon: Send },
    { label: "Social accounts", value: data.accounts.length, sub: `${data.rules.length} auto-reply rules`, icon: Camera },
    { label: "Meta spend", value: metaSpend ? `₹${metaSpend}` : data.meta.configured ? "—" : "not configured", sub: data.meta.configured ? `${data.meta.campaigns.length} campaigns` : "Add Pixel & Ads details in Settings", icon: Megaphone },
  ];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {kpis.map(({ label, value, sub, icon: Icon }) => (
          <div key={label} className="card p-4">
            <div className="flex items-center justify-between text-xs font-semibold uppercase text-zinc-500">{label}<Icon className="size-4" /></div>
            <p className="mt-2 truncate text-2xl font-bold capitalize tabular-nums">{value}</p>
            <p className="mt-0.5 truncate text-xs text-zinc-500">{sub}</p>
          </div>
        ))}
      </div>

      <div className="card flex flex-wrap items-center gap-2 p-3">
        <button onClick={() => onTab("customers")} className="btn-brand px-3 py-1.5 text-xs"><Package className="size-3.5" />New Stock WhatsApp</button>
        <button onClick={() => onTab("inbox")} className="btn-ghost px-3 py-1.5 text-xs"><MessageCircle className="size-3.5" />One Inbox</button>
        <Link href="/admin/social" className="btn-ghost px-3 py-1.5 text-xs"><Sparkles className="size-3.5" />Social media</Link>
        <button onClick={() => onTab("settings")} className="btn-ghost px-3 py-1.5 text-xs"><SettingsIcon className="size-3.5" />Connect accounts</button>
        <button disabled={pending} className="btn-ghost px-3 py-1.5 text-xs" onClick={() => act(runCronNow, undefined, (r) => toast(`Cron: ${r.sent} sent · ${r.failed} failed · ${r.abandoned} reminders queued`))}><Clock className="size-3.5" />Run cron</button>
      </div>

      <section>
        <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">Recent messages</h2><span className="text-xs text-zinc-500">Last {Math.min(8, data.messages.length)} of {data.messages.length}</span></div>
        {data.messages.length === 0 ? <p className="card p-6 text-center text-sm text-zinc-500">No CRM messages yet. Enable an automation or send a message.</p> : (
          <div className="card divide-y divide-zinc-100 dark:divide-zinc-800">
            {data.messages.slice(0, 8).map((m) => (
              <div key={m.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
                <span className="badge bg-zinc-100 capitalize text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">{m.channel}</span>
                <span className="text-xs font-medium text-zinc-500">{m.direction === "in" ? "from" : "to"} {m.to || m.from || "—"}</span>
                <p className="min-w-0 flex-1 truncate text-zinc-700 dark:text-zinc-300">{m.body}</p>
                <span className="text-xs text-zinc-400">{ago(m.createdAt)}</span>
                <StatusBadge status={m.status} />
                {m.status === "failed" && <button onClick={() => act(() => retryIntegrationMessage(m.id), "Queued for retry")} className="btn-ghost px-2 py-1 text-xs">Retry</button>}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

