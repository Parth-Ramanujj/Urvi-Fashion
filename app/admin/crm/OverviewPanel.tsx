"use client";
import { Camera, Clock, Megaphone, MessageCircle, Package, RefreshCw, Send, ShoppingBag, Sparkles, Users, Webhook } from "lucide-react";
import { useApp } from "@/components/Providers";
import { registerArthaWebhook, runCronNow, syncArthaNow, testArthaConnection } from "@/lib/crm/settings-actions";
import { retryIntegrationMessage } from "@/lib/crm/whatsapp-actions";
import { useAct } from "../_ui";
import type { CrmData } from "./types";
import type { Tab } from "./CrmUI";
import { StatusBadge, ago, obj, display } from "./ui-utils";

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
  const ready = data.sessions.find((s) => s.status === "ready");
  const wallet = obj(data.wallet);
  const metaSpend = data.meta.insight?.spend;
  const kpis = [
    { label: "WhatsApp", value: ready?.status ?? data.sessions[0]?.status ?? "not connected", sub: ready?.phone ? `+${String(ready.phone).replace(/^\+/, "")}` : settingsLine(data), icon: MessageCircle },
    { label: "Leads (Hot / Warm / Cold)", value: `${hotCount} / ${warmCount} / ${coldCount}`, sub: `${data.customers.length} total customers`, icon: Users },
    { label: "Messages sent · 30d", value: sent30, sub: `${queued} queued · ${failed} failed`, icon: Send },
    { label: "Social accounts", value: data.accounts.length + data.settings.social.accounts.length, sub: `${data.rules.length} auto-reply rules`, icon: Camera },
    { label: "Wallet", value: display(wallet.balance ?? wallet.balanceInr ?? wallet.amount), sub: "Artha message wallet", icon: ShoppingBag },
    { label: "Meta spend", value: metaSpend ? `₹${metaSpend}` : data.meta.configured ? "—" : "not configured", sub: data.meta.configured ? `${data.meta.campaigns.length} campaigns` : "Add ads credentials in Settings", icon: Megaphone },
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
        <button onClick={() => onTab("social")} className="btn-ghost px-3 py-1.5 text-xs"><Sparkles className="size-3.5" />AI Content & IG</button>
        <button disabled={pending} className="btn-ghost px-3 py-1.5 text-xs" onClick={() => act(testArthaConnection, undefined, (r) => toast(`${r.count} Artha session${r.count === 1 ? "" : "s"} found`))}><RefreshCw className={`size-3.5 ${pending ? "animate-spin" : ""}`} />Test connection</button>
        <button disabled={pending} className="btn-ghost px-3 py-1.5 text-xs" onClick={() => act(syncArthaNow, undefined, (r) => toast(`Synced: ${r.accounts} accounts · ${r.rules} rules · ${r.threads} chats`))}><RefreshCw className="size-3.5" />Sync now</button>
        <button disabled={pending} className="btn-ghost px-3 py-1.5 text-xs" onClick={() => act(registerArthaWebhook, "Webhook registered")}><Webhook className="size-3.5" />Register webhook</button>
        <button disabled={pending} className="btn-ghost px-3 py-1.5 text-xs" onClick={() => act(runCronNow, undefined, (r) => toast(`Cron: ${r.sent} sent · ${r.failed} failed · ${r.abandoned} reminders queued`))}><Clock className="size-3.5" />Run cron</button>
      </div>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Sessions</h2><span className="text-xs text-zinc-500">WhatsApp engine</span></div>
          {data.sessions.length === 0 ? <p className="text-sm text-zinc-500">No sessions loaded. Check the API key in Settings.</p> : (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {data.sessions.map((s) => (
                <li key={s.id} className="flex items-center gap-3 py-2 text-sm">
                  <span className={`size-2.5 rounded-full ${s.status === "ready" ? "bg-emerald-500" : "bg-amber-500"}`} />
                  <span className="min-w-0 flex-1"><b className="block truncate">{s.name ?? s.id}</b><span className="text-xs text-zinc-500">{s.phone ? `+${String(s.phone).replace(/^\+/, "")}` : s.engineType ?? "WhatsApp"}</span></span>
                  <span className="badge bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">{s.status ?? "unknown"}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Webhooks</h2><span className="text-xs text-zinc-500">Inbound triggers</span></div>
          {data.webhooks.length === 0 ? <p className="text-sm text-zinc-500">No webhook registered yet. Use “Register webhook” above (needs APP_URL).</p> : (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {data.webhooks.map((w) => (
                <li key={w.id} className="py-2 text-sm">
                  <p className="truncate font-medium">{w.url}</p>
                  <p className="text-xs text-zinc-500">{(w.events ?? []).join(", ") || "all events"} · {w.active === false ? "inactive" : "active"}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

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

const settingsLine = (data: CrmData) =>
  data.settings.whatsapp.configured ? `session ${data.settings.whatsapp.sessionId.slice(0, 8)}…` : "add API key + session";
