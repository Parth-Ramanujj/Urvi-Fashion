import "server-only";
import { db, mutate } from "@/lib/db";
import { ensureIntegrations } from "@/lib/automation-core";
import { integrationView, rawIntegrations } from "@/lib/integration-settings";
import { metaAdsConfigured, metaCampaigns, metaInsights } from "@/lib/meta";
import { listTemplates, metaErrorText, type WaTemplate } from "@/lib/meta-messaging";
import { metaSetupGuide } from "@/lib/meta-setup-guide";
import { unitPrice } from "@/lib/pricing";
import type { IntegrationMessage } from "@/lib/types";
import { segmentCustomers } from "../retention/segments";
import type { CrmAccount, CrmConversation, CrmData, CrmThread, LeadTemp } from "./types";

/** Group stored messages into chats (newest first). Inbound messages after our last reply count as unread. */
function chats(list: IntegrationMessage[]) {
  const wa = new Map<string, CrmConversation>();
  const social = new Map<string, CrmThread>();
  const repliedAt = new Map<string, number>();
  // list is newest first, so the first message seen per chat is the latest one.
  for (const m of list) {
    if (m.automation === "comment" || m.automation?.startsWith("comment_")) continue;
    if (m.channel === "whatsapp") {
      const phone = (m.direction === "in" ? m.from : m.to) ?? "";
      if (!phone) continue;
      const c = wa.get(phone) ?? { id: phone, phone, lastMessage: m.body, updatedAt: m.createdAt, unread: 0, userId: m.userId };
      c.contactName ??= m.contactName;
      c.userId ??= m.userId;
      if (m.direction === "out") repliedAt.set(phone, Math.max(repliedAt.get(phone) ?? 0, m.createdAt));
      else if (m.createdAt > (repliedAt.get(phone) ?? 0)) c.unread++;
      wa.set(phone, c);
    } else if ((m.channel === "instagram" || m.channel === "facebook") && m.threadId) {
      // A draft waiting for approval or a dry-run reply never reached the customer: not part of the chat yet.
      if (m.status === "review" || m.status === "skipped") continue;
      const key = `${m.channel}:${m.threadId}`;
      const t = social.get(key) ?? { platform: m.channel, threadId: m.threadId, accountId: m.accountId, lastMessage: m.body, updatedAt: m.createdAt, unread: 0 };
      t.name ??= m.contactName;
      if (m.direction === "out") repliedAt.set(key, Math.max(repliedAt.get(key) ?? 0, m.createdAt));
      else if (m.createdAt > (repliedAt.get(key) ?? 0)) t.unread++;
      social.set(key, t);
    }
  }
  return { conversations: [...wa.values()].slice(0, 100), threads: [...social.values()].slice(0, 100) };
}

/** Everything the CRM admin shows (website page and app API). Secrets are masked by integrationView / maskWebhookUrl. Caller must check the admin role. */
export async function crmData(): Promise<CrmData> {
  const d = db();
  const rows = segmentCustomers(d);
  const now = Date.now();
  const autoLead = (c: (typeof rows)[number]): LeadTemp => {
    if (c.user.crm?.leadTemp) return c.user.crm.leadTemp;
    const recentOrder = c.lastOrderAt && now - c.lastOrderAt < 14 * 86_400_000;
    const recentInbound = c.user.crm?.lastInboundAt && now - c.user.crm.lastInboundAt < 7 * 86_400_000;
    const recentCart = c.user.cart?.items.length && now - c.user.cart.updatedAt < 7 * 86_400_000;
    if (recentOrder || recentInbound || recentCart || c.segment === "vip") return "hot";
    const activeRecently = now - c.user.lastActiveAt < 30 * 86_400_000 || (c.lastOrderAt && now - c.lastOrderAt < 60 * 86_400_000);
    if (activeRecently) return "warm";
    return "cold";
  };

  const customers = rows.map((c) => ({
    id: c.user.id,
    name: c.user.name,
    email: c.user.email,
    phone: c.user.phone,
    segment: c.segment,
    leadTemp: autoLead(c),
    isManualLead: !!c.user.crm?.leadTemp,
    orders: c.orders,
    spend: c.spend,
    lastOrderAt: c.lastOrderAt,
    tier: { name: c.tier.name, color: c.tier.color },
    whatsappOptIn: c.user.crm?.whatsappOptIn !== false,
    tags: c.user.crm?.tags ?? [],
    lastContactedAt: c.user.crm?.lastContactedAt,
    lastInboundAt: c.user.crm?.lastInboundAt,
    noteCount: c.user.crm?.notes?.length ?? 0,
  })).sort((a, b) => b.spend - a.spend);

  const products = d.products
    .filter((p) => p.active)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 100)
    .map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      brand: p.brand,
      category: p.category,
      price: unitPrice(p),
      mrp: p.mrp,
      image: p.colors[0]?.images[0] ?? "",
      isNew: now - p.createdAt < 14 * 86_400_000,
    }));

  const messages = (d.integrationMessages ?? []).slice(0, 100);
  const errors: string[] = [];

  // The admin copies this into the Meta app once, so create it on first visit.
  if (!rawIntegrations().meta.verifyToken) {
    await mutate((x) => { ensureIntegrations(x).meta.verifyToken ||= crypto.randomUUID().replace(/-/g, ""); });
  }
  const settings = integrationView();
  const raw = rawIntegrations();

  const accounts: CrmAccount[] = [];
  if (settings.social.configured) {
    accounts.push({ id: raw.social.pageId, platform: "facebook", accountName: raw.social.pageName });
    if (raw.social.igUserId) accounts.push({ id: raw.social.igUserId, platform: "instagram", username: raw.social.igUsername });
  } else {
    errors.push("Instagram / Facebook is not connected yet. Add your Page in Settings → Connect accounts.");
  }
  if (!settings.whatsapp.configured) errors.push("WhatsApp is not connected yet. Add your number in Settings → Connect accounts.");

  let templates: WaTemplate[] = [];
  if (settings.whatsapp.configured && raw.whatsapp.businessAccountId) {
    try {
      templates = await listTemplates();
    } catch (e) {
      errors.push(`WhatsApp templates: ${metaErrorText(e)}`);
    }
  }
  const { conversations, threads } = chats(d.integrationMessages ?? []);

  let metaInsight: CrmData["meta"]["insight"] = null;
  let metaCampaignRows: CrmData["meta"]["campaigns"] = [];
  const metaConfigured = settings.meta.enabled && metaAdsConfigured();
  if (metaConfigured) {
    const [insight, campaigns] = await Promise.allSettled([metaInsights(), metaCampaigns()]);
    if (insight.status === "fulfilled") metaInsight = insight.value;
    else errors.push(`Meta insights: ${insight.reason instanceof Error ? insight.reason.message : "failed"}`);
    if (campaigns.status === "fulfilled") metaCampaignRows = campaigns.value.map((c) => ({ id: c.id, name: c.name, status: c.status, objective: c.objective, daily_budget: c.daily_budget }));
    else errors.push(`Meta campaigns: ${campaigns.reason instanceof Error ? campaigns.reason.message : "failed"}`);
  }

  return {
    settings,
    socialLeads: d.socialLeads ?? [],
    customers,
    products,
    messages,
    accounts,
    rules: raw.social.rules,
    posts: raw.social.posts.slice(0, 50),
    threads,
    conversations,
    templates,
    guide: metaSetupGuide({
      whatsapp: settings.whatsapp.configured,
      social: settings.social.configured,
      instagram: !!raw.social.igUserId,
      appSecret: settings.meta.appSecretSet,
      webhookSeen: !!settings.lastWebhookAt,
      templates: templates.length,
      webhookUrl: settings.webhookUrl,
      verifyToken: settings.meta.verifyToken,
    }),
    meta: { insight: metaInsight, campaigns: metaCampaignRows, configured: metaConfigured },
    errors,
  };
}
