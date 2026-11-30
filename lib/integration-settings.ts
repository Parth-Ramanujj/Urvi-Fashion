import "server-only";
import { mergeIntegrationDefaults } from "./automation-core";
import { db } from "./db";
import type { IntegrationSettings, IntegrationView } from "./types";

const env = (key: string) => (process.env[key] ?? "").trim();

/** Settings with server-side env fallbacks applied. Never send this to the client. */
export function rawIntegrations(): IntegrationSettings {
  const stored = db().integrations;
  const s = mergeIntegrationDefaults(stored);
  const sm = stored?.meta;
  s.meta.pixelId = sm?.pixelId || env("META_PIXEL_ID");
  s.meta.capiToken = sm?.capiToken || env("META_CAPI_TOKEN");
  s.meta.adsToken = sm?.adsToken || env("META_ADS_TOKEN");
  s.meta.adAccountId = sm?.adAccountId || env("META_AD_ACCOUNT_ID");
  s.meta.pageId = sm?.pageId || env("META_PAGE_ID");
  s.meta.testEventCode = sm?.testEventCode || env("META_TEST_EVENT_CODE");
  return s;
}

export const maskSecret = (v: string | undefined | null) => {
  const s = String(v ?? "");
  if (!s) return "";
  return s.length <= 6 ? "••••••" : `••••${s.slice(-4)}`;
};

/** Hide the ?token= webhook secret before a URL reaches a client component. */
export const maskWebhookUrl = (url: string) => url.replace(/([?&]token=)[^&#]*/gi, "$1••••");

export function appBaseUrl(): string {
  const direct = env("APP_URL") || env("NEXT_PUBLIC_APP_URL") || env("NEXT_PUBLIC_SITE_URL");
  if (direct) return direct.replace(/\/+$/, "");
  // Render sets this automatically, so the webhook URL is right even when APP_URL was forgotten.
  const render = env("RENDER_EXTERNAL_URL");
  if (render) return render.replace(/\/+$/, "");
  const vercel = env("VERCEL_URL");
  if (vercel) return `https://${vercel.replace(/\/+$/, "")}`;
  return "";
}

export const WEBHOOK_PATH = "/api/integrations/meta/webhook";

export const whatsappConfigured = (s: IntegrationSettings) => !!s.whatsapp.phoneNumberId && !!s.whatsapp.accessToken;
export const socialConfigured = (s: IntegrationSettings) => !!s.social.pageId && !!s.social.pageToken;

/** Safe shape for admin client components: tokens are replaced with masks / booleans. */
export function integrationView(): IntegrationView {
  const s = rawIntegrations();
  const { accessToken, ...whatsapp } = s.whatsapp;
  const { pageToken, posts: _posts, ...social } = s.social;
  const { capiToken, adsToken, appSecret, ...meta } = s.meta;
  return {
    whatsapp: { ...whatsapp, tokenMasked: maskSecret(accessToken), configured: whatsappConfigured(s) },
    social: { ...social, pageTokenMasked: maskSecret(pageToken), configured: socialConfigured(s) },
    meta: { ...meta, appSecretSet: !!appSecret, capiConfigured: !!capiToken, adsConfigured: !!adsToken },
    automations: s.automations,
    webhookUrl: `${appBaseUrl()}${WEBHOOK_PATH}`,
    lastSyncAt: s.lastSyncAt,
    lastWebhookAt: s.lastWebhookAt,
    updatedAt: s.updatedAt,
  };
}

/** Meta Pixel id is public by design; only expose it when tracking is switched on. */
export function metaPixelId(): string {
  const s = rawIntegrations();
  return s.meta.enabled ? s.meta.pixelId : "";
}
