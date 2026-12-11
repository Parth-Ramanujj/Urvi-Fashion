import "server-only";
import { db } from "@/lib/db";
import { buildReport, igEngagement, type IgEngagement, type IgReport } from "@/lib/ig-core";
import { appBaseUrl, rawIntegrations } from "@/lib/integration-settings";
import { googleReady, YT_CALLBACK } from "@/lib/yt-api";
import { hasScopes, ytDay } from "@/lib/yt-core";
import { llmConfigured } from "@/lib/llm";
import { telegramConfigured } from "@/lib/social-agent";
import QRCode from "qrcode";
import type { IgDaily, IgMedia, IntegrationMessage, SocialAgentSettings, SocialAudit, SocialLead, WaConsent, WaSettings, YtSettings } from "@/lib/types";
import { waLink, waStats, type WaStats } from "@/lib/wa-core";

export interface HubComment extends IntegrationMessage { replied: boolean; hidden: boolean }

/** Everything the Social section shows on top of the CRM data. No secrets: tokens never leave the server. */
export interface YtView {
  ready: { clientId: boolean; clientSecret: boolean; tokenKey: boolean };
  connected: boolean;
  channel?: YtSettings["channel"];
  scopes: string[];
  mode: YtSettings["mode"];
  madeForKids: "ask" | "yes" | "no";
  autoPublish: boolean;
  quota: { units: number; uploads: number; searches: number };
  error?: string;
  connectedBy?: string;
  callbackUrl: string;
  audit: SocialAudit[];
  lastAudit?: YtSettings["lastAudit"];
  research?: YtSettings["research"];
  rivals: NonNullable<YtSettings["rivals"]>;
  plan: NonNullable<YtSettings["plan"]>;
  /** Festival lines from the Instagram agent settings ("MM-DD Name"). */
  events: string;
  canEdit: boolean;
  ai: boolean;
  /** Store product photos for the thumbnail maker (the store's own images). */
  photos: { url: string; name: string }[];
  /** Upload that was cut off (the session URL itself stays on the server). */
  uploading?: { itemId: string; size: number; at: number };
  canUpload: boolean;
  comments?: NonNullable<YtSettings["comments"]>;
  analytics?: YtSettings["analytics"];
  reportAt?: number;
  telegram: boolean;
}

export interface HubData {
  yt: YtView;
  agent: SocialAgentSettings;
  /** AGENT_PAUSED=true on the server: the pause cannot be lifted from the screen. */
  envPaused: boolean;
  ai: boolean;
  telegram: boolean;
  appSecret: boolean;
  daily: IgDaily[];
  media: IgMedia[];
  /** Last 30 days; also gives the best posting time. */
  report: IgReport;
  leads: SocialLead[];
  auditLog: SocialAudit[];
  /** AI drafts waiting for a person. */
  review: IntegrationMessage[];
  comments: HubComment[];
  sentToday: { dm: number; reply: number };
  /** Customers who gave their Instagram username, most active first. */
  engaged: (IgEngagement & { id: string; name: string; handle: string; claimed: boolean })[];
  wa: {
    settings: WaSettings;
    consents: WaConsent[];
    stats: { week: WaStats; month: WaStats };
    /** wa.me link with "START" typed in, and its QR code (SVG). */
    link: string;
    qr: string;
    queued: number;
    brand: string;
    today: { sent: number; blocked: number };
  };
}

async function waData(): Promise<HubData["wa"]> {
  const d = db();
  const w = rawIntegrations().whatsapp;
  const msgs = d.integrationMessages ?? [];
  const consents = d.waConsents ?? [];
  const phone = (w.displayPhone ?? "").replace(/\D/g, "");
  const link = phone ? waLink(phone, "START") : "";
  return {
    settings: w.agent,
    consents: consents.slice(0, 500),
    stats: { week: waStats(msgs, consents, 7, Date.now()), month: waStats(msgs, consents, 30, Date.now()) },
    link,
    qr: link ? await QRCode.toString(link, { type: "svg", margin: 1, width: 220 }) : "",
    brand: d.brand?.name ?? "",
    today: (({ sent, blocked }) => ({ sent, blocked }))(waStats(msgs, consents, 1, Date.now())),
    queued: msgs.filter((m) => m.channel === "whatsapp" && m.direction === "out" && m.status === "queued").length,
  };
}

export async function hubData(): Promise<HubData> {
  const d = db();
  const s = rawIntegrations();
  const msgs = d.integrationMessages ?? [];
  const since = Date.now() - 86_400_000;
  const auto = msgs.filter((m) => m.direction === "out" && m.status === "sent" && !!m.automation && m.createdAt >= since && (m.channel === "instagram" || m.channel === "facebook"));
  const answers = new Map<string, IntegrationMessage[]>();
  for (const m of msgs) if (m.direction === "out" && m.threadId && m.automation?.startsWith("comment_")) answers.set(m.threadId, [...(answers.get(m.threadId) ?? []), m]);
  return {
    agent: s.social.agent,
    envPaused: process.env.AGENT_PAUSED === "true",
    ai: llmConfigured(),
    telegram: telegramConfigured(),
    appSecret: !!s.meta.appSecret,
    daily: (d.igDaily ?? []).slice(0, 60),
    media: (d.igMedia ?? []).slice(0, 100),
    report: buildReport(d.igDaily ?? [], d.igMedia ?? [], 30, Date.now()),
    leads: d.socialLeads ?? [],
    auditLog: (d.socialAudit ?? []).slice(0, 150),
    review: msgs.filter((m) => m.status === "review"),
    comments: msgs.filter((m) => m.automation === "comment").slice(0, 80).map((m) => {
      const out = answers.get(m.threadId ?? "") ?? [];
      return { ...m, replied: out.some((x) => x.status === "sent" && x.automation !== "comment_hide"), hidden: out.some((x) => x.status === "sent" && x.automation === "comment_hide") };
    }),
    engaged: d.users.filter((u) => u.igHandle).map((u) => {
      const e = igEngagement(msgs, u.igHandle!);
      return { id: u.id, name: u.name, handle: u.igHandle!, claimed: !!u.socialClaimed?.length, ...e, follows: e.follows ?? (u.igOfficial ? { ok: u.igOfficial.follows, at: u.igOfficial.at } : null) };
    })
      .sort((a, b) => b.score - a.score || (b.lastAt ?? 0) - (a.lastAt ?? 0)).slice(0, 50),
    wa: await waData(),
    yt: ytView(),
    sentToday: { dm: auto.filter((m) => !m.automation!.startsWith("comment_")).length, reply: auto.filter((m) => m.automation!.startsWith("comment_")).length },
  };
}

function ytView(): YtView {
  const s = rawIntegrations();
  const y = s.youtube;
  const q = y.quota?.day === ytDay(Date.now()) ? y.quota : undefined;
  return {
    ready: googleReady(), connected: !!y.refreshToken, channel: y.channel, scopes: y.scopes ?? [], mode: y.mode,
    madeForKids: y.madeForKids === undefined ? "ask" : y.madeForKids ? "yes" : "no", autoPublish: y.autoPublish,
    quota: { units: q?.units ?? 0, uploads: q?.uploads ?? 0, searches: q?.searches ?? 0 },
    error: y.error, connectedBy: y.connectedBy, callbackUrl: `${appBaseUrl()}${YT_CALLBACK}`,
    audit: (db().socialAudit ?? []).filter((a) => a.platform === "youtube").slice(0, 30),
    comments: y.comments, analytics: y.analytics, reportAt: y.reportAt, telegram: telegramConfigured(),
    uploading: y.upload && { itemId: y.upload.itemId, size: y.upload.size, at: y.upload.at }, canUpload: hasScopes(y.scopes, "upload"),
    photos: db().products.flatMap((p) => { const url = p.colors?.find((c) => c.images?.length)?.images[0]; return url ? [{ url, name: p.name }] : []; }).slice(0, 24),
    lastAudit: y.lastAudit, research: y.research, rivals: y.rivals ?? [], plan: y.plan ?? [], events: s.social.agent.events, canEdit: hasScopes(y.scopes, "manage"), ai: llmConfigured(),
  };
}
