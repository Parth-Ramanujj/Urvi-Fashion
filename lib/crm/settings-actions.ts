"use server";
import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { clearArthaCache, createWebhook, deleteWebhook, listSessions, socialAccounts, socialInbox, socialPosts, socialRules } from "@/lib/artha";
import { requireUser } from "@/lib/auth";
import { DEFAULT_AUTOMATION_DEFS, ensureIntegrations, mergeIntegrationDefaults } from "@/lib/automation-core";
import { db, mutate } from "@/lib/db";
import { runIntegrationCron } from "@/lib/integrations";
import { appBaseUrl, integrationView, maskWebhookUrl, rawIntegrations } from "@/lib/integration-settings";
import { fail, run, str } from "@/lib/server-utils";
import type { Automation, AutomationKey, IntegrationSettings, WhatsAppAutoReplyRule } from "@/lib/types";
import { bool, cleanRules, external, int } from "./shared";

export interface IntegrationSettingsInput {
  whatsapp: Omit<IntegrationSettings["whatsapp"], "apiKey" | "webhookSecret"> & { apiKey?: string; webhookSecret?: string };
  social: IntegrationSettings["social"];
  meta: Omit<IntegrationSettings["meta"], "capiToken" | "adsToken"> & { capiToken?: string; adsToken?: string };
  automations: Automation[];
}

export async function saveIntegrationSettings(input: IntegrationSettingsInput) {
  return run(async () => {
    await requireUser("admin");
    const current = rawIntegrations();
    // Keep secrets from stored values only; env stays a read-time fallback so key rotation works.
    const stored = mergeIntegrationDefaults(db().integrations);
    const w = input.whatsapp;
    const baseUrl = (str(w.baseUrl, 200) || current.whatsapp.baseUrl).replace(/\/+$/, "");
    if (!/^https:\/\//i.test(baseUrl) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(baseUrl)) {
      fail("Artha base URL must be HTTPS (localhost HTTP is allowed for development)");
    }
    const country = str(w.defaultCountryCode, 4).replace(/\D/g, "") || "91";
    const newApiKey = str(w.apiKey, 400);
    // The existing key must never be sent to a host the admin just typed in.
    if (baseUrl !== current.whatsapp.baseUrl && current.whatsapp.apiKey && !newApiKey) fail("Re-enter the API key when changing the base URL");
    const apiKey = newApiKey || stored.whatsapp.apiKey;
    const webhookSecret = str(w.webhookSecret, 200) || stored.whatsapp.webhookSecret;
    const sessionId = str(w.sessionId, 120);
    if (sessionId && !/^[a-zA-Z0-9_-]{3,120}$/.test(sessionId)) fail("Session id looks invalid");
    const rules = cleanRules(w.rules, current.whatsapp.rules);

    const social = input.social ?? current.social;
    const defaultReply = str(social.defaultReply, 600) || current.social.defaultReply;
    const accounts = (Array.isArray(social.accounts) ? social.accounts : []).map((a) => str(a, 120)).filter(Boolean).slice(0, 30);

    const m = input.meta ?? stored.meta;
    const pixelId = str(m.pixelId, 40).replace(/\D/g, "");
    const adAccountId = str(m.adAccountId, 60).replace(/^act_/, "");
    const capiToken = str(m.capiToken, 500) || stored.meta.capiToken;
    const adsToken = str(m.adsToken, 500) || stored.meta.adsToken;

    const previous = new Map(current.automations.map((a) => [a.key, a]));
    const incoming = Array.isArray(input.automations) ? input.automations : current.automations;
    const automations: Automation[] = DEFAULT_AUTOMATION_DEFS.map((def) => {
      const fromInput = incoming.find((a) => a.key === def.key);
      const prev = previous.get(def.key);
      const template = str(fromInput?.template ?? prev?.template ?? def.template, 1500) || def.template;
      return {
        ...def,
        id: def.key,
        enabled: fromInput ? bool(fromInput.enabled) : !!prev?.enabled,
        delayMinutes: int(fromInput?.delayMinutes ?? prev?.delayMinutes ?? def.delayMinutes, 0, 10_080, `${def.name} delay`),
        template,
        sent: prev?.sent,
        lastRunAt: prev?.lastRunAt,
      };
    });

    await mutate((d) => {
      d.integrations = {
        whatsapp: {
          enabled: bool(w.enabled),
          baseUrl,
          apiKey,
          sessionId,
          webhookSecret,
          autoReply: bool(w.autoReply),
          defaultCountryCode: country,
          rules,
        },
        social: { enabled: bool(social.enabled), autoReply: bool(social.autoReply), defaultReply, accounts },
        meta: {
          enabled: bool(m.enabled),
          pixelId,
          capiToken,
          adsToken,
          adAccountId,
          pageId: str(m.pageId, 60),
          testEventCode: str(m.testEventCode, 40),
        },
        automations,
        lastSyncAt: current.lastSyncAt,
        lastWebhookAt: current.lastWebhookAt,
        updatedAt: Date.now(),
      };
    });
    clearArthaCache();
    revalidatePath("/admin/crm");
    revalidatePath("/", "layout");
    return integrationView();
  });
}

export async function saveAutomation(input: { key: AutomationKey; enabled: boolean; delayMinutes: number; template: string }) {
  return run(async () => {
    await requireUser("admin");
    if (!DEFAULT_AUTOMATION_DEFS.some((a) => a.key === input.key)) fail("Unknown automation");
    const template = str(input.template, 1500);
    if (template.length < 3) fail("Write a message template");
    const delayMinutes = int(input.delayMinutes, 0, 10_080, "Delay");
    await mutate((d) => {
      const s = ensureIntegrations(d);
      const a = s.automations.find((x) => x.key === input.key);
      if (!a) fail("Automation not found");
      a!.enabled = !!input.enabled;
      a!.template = template;
      a!.delayMinutes = delayMinutes;
      s.updatedAt = Date.now();
    });
    revalidatePath("/admin/crm");
    return { ok: true };
  });
}

export async function saveAutoReplyRule(rule: WhatsAppAutoReplyRule) {
  return run(async () => {
    await requireUser("admin");
    const [clean] = cleanRules([rule], []);
    if (!clean) fail("Invalid auto-reply rule");
    await mutate((d) => {
      const s = ensureIntegrations(d);
      const rules = s.whatsapp.rules.filter((r) => r.id !== clean!.id);
      rules.push(clean!);
      s.whatsapp.rules = rules;
      s.updatedAt = Date.now();
    });
    revalidatePath("/admin/crm");
    return clean;
  });
}

export async function removeAutoReplyRule(id: string) {
  return run(async () => {
    await requireUser("admin");
    await mutate((d) => {
      const s = ensureIntegrations(d);
      s.whatsapp.rules = s.whatsapp.rules.filter((r) => r.id !== str(id, 30));
      s.updatedAt = Date.now();
    });
    revalidatePath("/admin/crm");
    return { ok: true };
  });
}

export async function testArthaConnection() {
  return run(async () => {
    await requireUser("admin");
    const sessions = await external(listSessions);
    return {
      count: sessions.length,
      sessions: sessions.map((s) => ({ id: s.id, name: s.name, status: s.status, phone: s.phone, engineType: s.engineType })),
    };
  });
}

export async function syncArthaNow() {
  return run(async () => {
    await requireUser("admin");
    clearArthaCache();
    const results = await Promise.allSettled([listSessions(), socialAccounts(), socialRules(), socialPosts(), socialInbox()]);
    const value = <T>(i: number): T[] => (results[i].status === "fulfilled" ? (results[i].value as T[]) : []);
    const errors = results.flatMap((r) => (r.status === "rejected" ? [r.reason instanceof Error ? r.reason.message : "Request failed"] : []));
    await mutate((d) => {
      ensureIntegrations(d).lastSyncAt = Date.now();
    });
    revalidatePath("/admin/crm");
    return {
      sessions: value(0).length,
      accounts: value(1).length,
      rules: value(2).length,
      posts: value(3).length,
      threads: value(4).length,
      errors,
    };
  });
}

export async function registerArthaWebhook() {
  return run(async () => {
    await requireUser("admin");
    const s = rawIntegrations();
    if (!s.whatsapp.apiKey || !s.whatsapp.sessionId) fail("Add the Artha API key and session id first");
    const base = appBaseUrl();
    if (!base) fail("Set APP_URL to your public site URL before registering the webhook");
    if (process.env.NODE_ENV === "production" && !/^https:\/\//i.test(base)) fail("APP_URL must be a public HTTPS URL in production");
    const secret = s.whatsapp.webhookSecret || randomBytes(16).toString("hex");
    if (!s.whatsapp.webhookSecret) {
      await mutate((d) => {
        ensureIntegrations(d).whatsapp.webhookSecret = secret;
      });
    }
    const url = `${base}/api/integrations/artha/webhook?token=${encodeURIComponent(secret)}`;
    const hook = await external(() => createWebhook({ url, secret }));
    revalidatePath("/admin/crm");
    return { ...hook, url: maskWebhookUrl(hook.url ?? "") };
  });
}

export async function removeArthaWebhook(id: string) {
  return run(async () => {
    await requireUser("admin");
    await external(() => deleteWebhook(str(id, 80)));
    clearArthaCache();
    revalidatePath("/admin/crm");
    return { deleted: true };
  });
}

export async function runCronNow() {
  return run(async () => {
    await requireUser("admin");
    const result = await runIntegrationCron();
    revalidatePath("/admin/crm");
    return result;
  });
}
