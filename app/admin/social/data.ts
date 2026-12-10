import "server-only";
import { db } from "@/lib/db";
import { buildReport, type IgReport } from "@/lib/ig-core";
import { rawIntegrations } from "@/lib/integration-settings";
import { llmConfigured } from "@/lib/llm";
import { telegramConfigured } from "@/lib/social-agent";
import type { IgDaily, IgMedia, IntegrationMessage, SocialAgentSettings, SocialAudit, SocialLead } from "@/lib/types";

export interface HubComment extends IntegrationMessage { replied: boolean; hidden: boolean }

/** Everything the Social section shows on top of the CRM data. No secrets: tokens never leave the server. */
export interface HubData {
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
}

export function hubData(): HubData {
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
    sentToday: { dm: auto.filter((m) => !m.automation!.startsWith("comment_")).length, reply: auto.filter((m) => m.automation!.startsWith("comment_")).length },
  };
}
