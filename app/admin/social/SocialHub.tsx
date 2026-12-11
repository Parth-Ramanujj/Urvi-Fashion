"use client";
import Link from "next/link";
import { useState } from "react";
import { Bot, CalendarDays, ChartColumn, ChevronRight, CircleCheck, ExternalLink, FileText, LayoutDashboard, Megaphone, MessageSquare, Settings, Users, type LucideIcon } from "lucide-react";
import { SocialPanel } from "../crm/SocialPanel";
import type { CrmData } from "../crm/types";
import { BrandIcon } from "./BrandIcon";
import type { HubData } from "./data";
import { AgentPanel, CommentsList, IgOverview, IgReports, ReviewQueue, SafetyBar } from "./Panels";
import { YouTube } from "./YouTubePanels";
import { WaContacts, WaOffers, WaOverview, WaSettings, WaStatus, WaTemplates } from "./WhatsAppPanels";

export type PlatformId = "instagram" | "facebook" | "whatsapp" | "youtube";

/** One section per social account: pick the platform on top, then work inside its own tabs. */
export function SocialHub({ crm, hub, platform }: { crm: CrmData; hub: HubData; platform: PlatformId }) {
  const s = crm.settings;
  const unread = (p: PlatformId) => (p === "youtube" ? [] : p === "whatsapp" ? crm.conversations : crm.threads.filter((t) => t.platform === p)).reduce((n, c) => n + c.unread, 0);
  const accounts = [
    { id: "instagram" as const, name: "Instagram", connected: s.social.configured && !!s.social.igUserId, handle: s.social.igUsername ? `@${s.social.igUsername}` : "", url: s.social.igUsername ? `https://www.instagram.com/${s.social.igUsername}/` : "" },
    { id: "facebook" as const, name: "Facebook", connected: s.social.configured, handle: s.social.pageName ?? "", url: s.social.pageId ? `https://www.facebook.com/${s.social.pageId}` : "" },
    { id: "whatsapp" as const, name: "WhatsApp", connected: s.whatsapp.configured, handle: s.whatsapp.displayPhone || s.whatsapp.verifiedName || "", url: "" },
    { id: "youtube" as const, name: "YouTube", connected: hub.yt.connected, handle: hub.yt.channel?.handle || hub.yt.channel?.title || "", url: hub.yt.channel ? `https://www.youtube.com/channel/${hub.yt.channel.id}` : "" },
  ];
  const active = accounts.find((a) => a.id === platform)!;

  return (
    <div className="space-y-4">
      {/* Always one row: on a phone the icon sits above the name so four accounts fit side by side. */}
      <nav aria-label="Social accounts" className="no-print grid grid-cols-4 gap-2 sm:gap-3">
        {accounts.map((a) => (
          <Link key={a.id} href={`/admin/social?p=${a.id}`} aria-current={a.id === platform ? "page" : undefined}
            className={`card relative flex flex-col items-center gap-1.5 p-2.5 text-center transition sm:flex-row sm:gap-3 sm:p-3.5 sm:text-left ${a.id === platform ? "ring-2 ring-zinc-900 dark:ring-white" : "hover:border-zinc-400"}`}>
            <BrandIcon id={a.id} className="size-9 sm:size-10" />
            <span className="min-w-0 max-w-full sm:flex-1">
              <b className="block truncate text-xs sm:text-sm">{a.name}</b>
              <span className="block truncate text-[11px] text-zinc-500 sm:text-xs">{a.connected ? a.handle || "Connected" : "Not connected"}</span>
            </span>
            {unread(a.id) > 0 && (
              <span className="absolute right-1.5 top-1.5 rounded-full bg-brand-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white sm:static sm:px-2 sm:py-1">
                {unread(a.id)}<span className="hidden sm:inline"> new</span><span className="sr-only sm:hidden"> new messages</span>
              </span>
            )}
          </Link>
        ))}
      </nav>

      {platform === "youtube" ? (
        <YouTube hub={hub} />
      ) : !active.connected ? (
        <div className="card space-y-3 p-8 text-center">
          <BrandIcon id={active.id} className="mx-auto size-12" />
          <p className="font-semibold">{active.name} is not connected yet</p>
          <p className="mx-auto max-w-md text-sm text-zinc-500">{platform === "instagram" ? "Connect your Facebook Page with its linked Instagram business account. The step-by-step guide is in CRM settings." : `Connect your ${active.name} account once. The step-by-step guide is in CRM settings.`}</p>
          <Link href="/admin/crm?tab=settings" className="btn-brand inline-flex">Connect {active.name}</Link>
        </div>
      ) : platform === "whatsapp" ? (
        <WhatsApp crm={crm} hub={hub} />
      ) : (
        <Social key={platform} crm={crm} hub={hub} platform={platform} url={active.url} />
      )}
    </div>
  );
}

function Tabs<T extends string>({ tabs, tab, onTab }: { tabs: [T, string, LucideIcon, number?][]; tab: T; onTab: (t: T) => void }) {
  return (
    // Phone: a tidy grid, every tab visible without sideways scrolling. Wider screens: one row.
    <div style={{ gridTemplateColumns: `repeat(${tabs.length > 6 ? 4 : Math.min(3, tabs.length)}, minmax(0, 1fr))` }}
      className="no-print grid gap-1 rounded-2xl border border-zinc-200 bg-white p-1 sm:flex dark:border-zinc-800 dark:bg-zinc-900">
      {tabs.map(([id, label, Icon, count]) => (
        <button key={id} onClick={() => onTab(id)} aria-current={tab === id ? "page" : undefined}
          className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-medium transition sm:px-3 sm:text-sm ${tab === id ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"}`}>
          <Icon className="size-4 shrink-0" /><span className="truncate">{label}</span>
          {!!count && <span className="rounded-full bg-brand-500 px-1.5 text-[10px] font-bold text-white">{count}</span>}
        </button>
      ))}
    </div>
  );
}

type SocialTab = "overview" | "posts" | "inbox" | "reports" | "agent";
/** A "Needs you" target: a tab here, or a CRM link (DMs and leads live in CRM). */
type Target<T> = T | `/${string}`;

function NeedsChip<T extends string>({ label, to, onTab, className }: { label: string; to: Target<T>; onTab: (t: T) => void; className: string }) {
  const inner = <>{label}<ChevronRight className="size-3.5" /></>;
  return to.startsWith("/") ? <Link href={to} className={className}>{inner}</Link> : <button onClick={() => onTab(to as T)} className={className}>{inner}</button>;
}

function Social({ crm, hub, platform, url }: { crm: CrmData; hub: HubData; platform: "instagram" | "facebook"; url: string }) {
  const ig = platform === "instagram";
  const [tab, setTab] = useState<SocialTab>(ig ? "overview" : "inbox");
  const review = hub.review.filter((m) => m.channel === platform);
  const complaints = hub.comments.filter((c) => c.channel === platform && c.label === "complaint" && !c.replied).length;
  const waiting = crm.posts.filter((p) => p.platform === platform && p.status === "pending").length;
  const chats = crm.threads.filter((t) => t.platform === platform && t.unread).length;
  const hot = hub.leads.filter((l) => l.platform === platform && l.hot && l.status === "new").length;
  const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
  // What is waiting for the owner right now; each one jumps to the tab where it is handled.
  const todo: [string, Target<SocialTab>][] = [
    ...(review.length ? [[`${n(review.length, "reply", "replies")} to approve`, "inbox"] as [string, SocialTab]] : []),
    ...(waiting ? [[`${n(waiting, "post")} to approve`, "posts"] as [string, SocialTab]] : []),
    ...(complaints ? [[`${n(complaints, "complaint")} to answer`, "inbox"] as [string, SocialTab]] : []),
    ...(chats ? [[n(chats, "unread chat"), `/admin/crm?tab=inbox&channel=${platform}`] as [string, Target<SocialTab>]] : []),
    ...(hot ? [[n(hot, "hot lead"), "/admin/crm?tab=customers"] as [string, Target<SocialTab>]] : []),
  ];
  const tabs: [SocialTab, string, LucideIcon, number?][] = [
    ...(ig ? [["overview", "Overview", LayoutDashboard] as [SocialTab, string, LucideIcon]] : []),
    ["posts", "Posts", CalendarDays, waiting],
    ["inbox", "Comments", MessageSquare, review.length + complaints],
    ...(ig ? [["reports", "Reports", ChartColumn] as [SocialTab, string, LucideIcon]] : []),
    ["agent", "Settings", Bot],
  ];
  return (
    <div className="space-y-4">
      <div className="no-print card flex flex-wrap items-center gap-2 p-3">
        {todo.length ? (
          <>
            <b className="text-sm">Needs you</b>
            {todo.map(([label, to]) => <NeedsChip key={label} label={label} to={to} onTab={setTab} className="inline-flex items-center gap-1 rounded-full bg-brand-500/10 py-1.5 pl-3 pr-2 text-xs font-semibold text-brand-700 transition hover:bg-brand-500/20 dark:text-brand-300" />)}
          </>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400"><CircleCheck className="size-4" />All caught up. Nothing is waiting for you.</span>
        )}
        {url && <a href={url} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white"><ExternalLink className="size-3.5" />Open profile</a>}
      </div>
      <SafetyBar hub={hub} />
      <Tabs tabs={tabs} tab={tab} onTab={setTab} />
      {tab === "overview" && <IgOverview hub={hub} />}
      {tab === "posts" && <SocialPanel data={crm} platform={platform} studio={{ ai: hub.ai, requireApproval: hub.agent.requireApproval, bestHour: hub.report.bestHour, events: hub.agent.events }} />}
      {tab === "inbox" && (
        <div className="space-y-6">
          <ReviewQueue items={review} />
          <CrmLink href={`/admin/crm?tab=inbox&channel=${platform}`} count={chats}>Direct messages are answered in CRM → One Inbox, together with WhatsApp.</CrmLink>
          <CommentsList comments={hub.comments} platform={platform} />
        </div>
      )}
      {tab === "reports" && <IgReports hub={hub} />}
      {tab === "agent" && <AgentPanel hub={hub} />}
    </div>
  );
}

type WaTab = "overview" | "offers" | "contacts" | "templates" | "status" | "settings";

function CrmLink({ href, count, children }: { href: string; count?: number; children: React.ReactNode }) {
  return (
    <Link href={href} className="card flex items-center gap-3 p-4 text-sm transition hover:border-brand-300">
      <MessageSquare className="size-5 shrink-0 text-brand-600" /><span className="flex-1">{children}</span>
      {!!count && <span className="rounded-full bg-brand-500 px-2 text-xs font-bold text-white">{count}</span>}
      <ChevronRight className="size-4 text-zinc-400" />
    </Link>
  );
}

function WhatsApp({ crm, hub }: { crm: CrmData; hub: HubData }) {
  const [tab, setTab] = useState<WaTab>("overview");
  const unread = crm.conversations.reduce((n, c) => n + c.unread, 0);
  const handoff = hub.leads.filter((l) => l.platform === "whatsapp" && l.handoff && l.status === "new").length;
  const alerts = Object.keys(hub.wa.settings.templateAlerts).length;
  const todo: [string, Target<WaTab>][] = [
    ...(handoff ? [[`${handoff} chat${handoff > 1 ? "s" : ""} need a person`, "/admin/crm?tab=customers"] as [string, Target<WaTab>]] : []),
    ...(unread ? [[`${unread} unread message${unread > 1 ? "s" : ""}`, "/admin/crm?tab=inbox&channel=whatsapp"] as [string, Target<WaTab>]] : []),
    ...(alerts ? [[`${alerts} template${alerts > 1 ? "s" : ""} paused or rejected`, "templates"] as [string, WaTab]] : []),
    ...(hub.wa.settings.quality === "YELLOW" || hub.wa.settings.quality === "RED" ? [[`Number quality ${hub.wa.settings.quality}: offers paused`, "overview"] as [string, WaTab]] : []),
  ];
  return (
    <div className="space-y-4">
      {todo.length > 0 && (
        <div className="no-print flex flex-wrap items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-2 text-sm dark:border-amber-900/50 dark:bg-amber-950/30">
          <span className="px-1 font-medium">Needs you:</span>
          {todo.map(([text, t]) => <NeedsChip key={text} label={text} to={t} onTab={setTab} className="chip" />)}
        </div>
      )}
      <SafetyBar hub={hub} whatsapp />
      <Tabs tabs={[["overview", "Overview", LayoutDashboard], ["offers", "Offers", Megaphone], ["contacts", "Contacts", Users], ["templates", "Templates", FileText, alerts], ["status", "Status", CalendarDays], ["settings", "Settings", Settings]]} tab={tab} onTab={setTab} />
      {tab === "overview" && <WaOverview crm={crm} hub={hub} onTab={(t) => setTab(t as WaTab)} />}
      {tab === "overview" && <CrmLink href="/admin/crm?tab=inbox&channel=whatsapp" count={unread}>WhatsApp chats are answered in CRM → One Inbox. Chats that need a person are under CRM → Leads &amp; Customers.</CrmLink>}
      {tab === "offers" && <WaOffers crm={crm} hub={hub} onTab={(t) => setTab(t as WaTab)} />}
      {tab === "contacts" && <WaContacts hub={hub} />}
      {tab === "templates" && <WaTemplates crm={crm} hub={hub} />}
      {tab === "status" && <WaStatus hub={hub} />}
      {tab === "settings" && <WaSettings crm={crm} hub={hub} />}
    </div>
  );
}
