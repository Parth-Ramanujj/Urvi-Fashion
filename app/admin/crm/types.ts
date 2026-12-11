import type { IntegrationMessage, IntegrationView, SocialLead, SocialPost, SocialRule } from "@/lib/types";
import type { WaTemplate } from "@/lib/meta-messaging";
import type { GuideStep } from "@/lib/meta-setup-guide";
import type { Segment } from "../retention/segments";

export type LeadTemp = "hot" | "warm" | "cold";

export interface CrmCustomer {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  segment: Segment;
  leadTemp: LeadTemp;
  isManualLead?: boolean;
  orders: number;
  spend: number;
  lastOrderAt: number | null;
  tier: { name: string; color: string };
  whatsappOptIn: boolean;
  tags: string[];
  lastContactedAt?: number;
  lastInboundAt?: number;
  noteCount: number;
}

export interface CrmProduct {
  id: string;
  name: string;
  slug: string;
  brand: string;
  category: string;
  price: number;
  mrp: number;
  image: string;
  isNew?: boolean;
}

export interface CrmAccount { id: string; platform: "instagram" | "facebook"; accountName?: string; username?: string }
/** Instagram / Facebook DM chat, built from messages the webhook stored. threadId is the sender's id. */
export interface CrmThread { accountId?: string; threadId: string; platform: "instagram" | "facebook"; name?: string; lastMessage?: string; updatedAt: number; unread: number }
/** WhatsApp chat, built from stored messages. */
export interface CrmConversation { id: string; phone: string; contactName?: string; lastMessage?: string; updatedAt: number; unread: number; userId?: string }
export type { SocialPost as CrmPost, SocialRule as CrmRule } from "@/lib/types";
export type { WaTemplate as CrmTemplate } from "@/lib/meta-messaging";
interface CrmMetaCampaign { id: string; name?: string; status?: string; objective?: string; daily_budget?: string }
interface CrmMetaInsight { spend?: string; impressions?: string; clicks?: string; ctr?: string; cpc?: string; reach?: string }

export interface CrmData {
  settings: IntegrationView;
  /** Leads the social/WhatsApp agent collected in DMs (shown under Leads & Customers). */
  socialLeads: SocialLead[];
  customers: CrmCustomer[];
  products: CrmProduct[];
  messages: IntegrationMessage[];
  accounts: CrmAccount[];
  rules: SocialRule[];
  posts: SocialPost[];
  threads: CrmThread[];
  conversations: CrmConversation[];
  /** Approved WhatsApp templates of the connected account. */
  templates: WaTemplate[];
  /** Step-by-step Meta setup with live ticks for the steps the CRM can check. */
  guide: GuideStep[];
  meta: { insight: CrmMetaInsight | null; campaigns: CrmMetaCampaign[]; configured: boolean };
  errors: string[];
}
