"use server";
import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { requireUser } from "@/lib/auth";
import { DEFAULT_AUTOMATION_DEFS, ensureIntegrations, mergeIntegrationDefaults } from "@/lib/automation-core";
import { db, mutate } from "@/lib/db";
import { runIntegrationCron } from "@/lib/integrations";
import { integrationView, rawIntegrations } from "@/lib/integration-settings";
import { listTemplates, metaErrorText, pagesForToken, pageTokenFor, testSocial, testWhatsApp } from "@/lib/meta-messaging";
import { fail, run, str } from "@/lib/server-utils";
import type { Automation, AutomationKey, IntegrationSettings, WhatsAppAutoReplyRule } from "@/lib/types";
import { bool, cleanRules, external, int } from "./shared";

/** Switches, Pixel/Ads and automations. Account connections have their own Save & test actions below. */
interface IntegrationSettingsInput {
  whatsapp: Pick<IntegrationSettings["whatsapp"], "enabled" | "autoReply" | "defaultCountryCode" | "rules">;
  social: Pick<IntegrationSettings["social"], "enabled" | "autoReply" | "defaultReply">;
  meta: Pick<IntegrationSettings["meta"], "enabled" | "pixelId" | "adAccountId" | "pageId" | "testEventCode"> & { capiToken?: string; adsToken?: string };
  automations: Automation[];
}

export async function saveIntegrationSettings(input: IntegrationSettingsInput) {
  return run(async () => {
    await requireUser("admin");
    const current = rawIntegrations();
    // Keep secrets from stored values only; env stays a read-time fallback so key rotation works.
    const stored = mergeIntegrationDefaults(db().integrations);
    const w = input.whatsapp ?? current.whatsapp;
    const country = str(w.defaultCountryCode, 4).replace(/\D/g, "") || "91";
    const rules = cleanRules(w.rules, current.whatsapp.rules);

    const social = input.social ?? current.social;
    const defaultReply = str(social.defaultReply, 600) || current.social.defaultReply;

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
        templateName: fromInput ? str(fromInput.templateName, 120) || undefined : prev?.templateName,
        templateLang: fromInput ? str(fromInput.templateLang, 15) || undefined : prev?.templateLang,
        templateParams: fromInput ? str(fromInput.templateParams, 500) || undefined : prev?.templateParams,
        sent: prev?.sent,
        lastRunAt: prev?.lastRunAt,
      };
    });

    await mutate((d) => {
      // Connection fields (tokens, ids, test results) are kept exactly as stored.
      d.integrations = {
        whatsapp: { ...stored.whatsapp, enabled: bool(w.enabled), autoReply: bool(w.autoReply), defaultCountryCode: country, rules },
        social: { ...stored.social, enabled: bool(social.enabled), autoReply: bool(social.autoReply), defaultReply },
        // YouTube has its own tab; read it fresh so a connect that just happened is not lost.
        youtube: mergeIntegrationDefaults(d.integrations).youtube,
        meta: {
          ...stored.meta,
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
    revalidatePath("/admin/crm");
    revalidatePath("/", "layout");
    return integrationView();
  });
}

export async function saveAutomation(input: {
  key: AutomationKey; enabled: boolean; delayMinutes: number; template: string;
  templateName?: string; templateLang?: string; templateParams?: string;
}) {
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
      a!.templateName = str(input.templateName, 120) || undefined;
      a!.templateLang = str(input.templateLang, 15) || undefined;
      a!.templateParams = str(input.templateParams, 500) || undefined;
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

const metaId = (v: unknown, label: string) => {
  const id = str(v, 40).replace(/\s/g, "");
  if (!/^\d{5,30}$/.test(id)) fail(`${label} should be the number shown in Meta (digits only)`);
  return id;
};

/** Save & test the admin's own WhatsApp Cloud API number. Nothing is saved unless Meta accepts the details. */
export async function connectWhatsApp(input: { phoneNumberId: string; businessAccountId: string; accessToken?: string }) {
  return run(async () => {
    await requireUser("admin");
    const stored = mergeIntegrationDefaults(db().integrations).whatsapp;
    const phoneNumberId = metaId(input.phoneNumberId, "Phone number ID");
    const businessAccountId = metaId(input.businessAccountId, "WhatsApp Business Account ID");
    const accessToken = str(input.accessToken, 1000) || stored.accessToken;
    if (!accessToken) fail("Paste the access token");
    const info = await external(() => testWhatsApp({ phoneNumberId, businessAccountId, accessToken }));
    await mutate((d) => {
      const s = ensureIntegrations(d);
      s.whatsapp = { ...s.whatsapp, phoneNumberId, businessAccountId, accessToken, displayPhone: info.displayPhone, verifiedName: info.verifiedName, checkedAt: Date.now() };
      s.updatedAt = Date.now();
    });
    const templates = await listTemplates(true).catch(() => []);
    // Same token often manages the Facebook Page (and its Instagram) too: connect them without a second form.
    const social = mergeIntegrationDefaults(db().integrations).social.pageToken ? { status: "already" as const } : await autoConnectSocial(accessToken);
    revalidatePath("/admin/crm");
    return { ...info, templates: templates.length, social };
  });
}

type AutoSocial =
  | { status: "already" }
  | { status: "connected"; pageName: string; igUsername: string; pages: number }
  | { status: "none"; reason: string };

/** Find a Page this token manages and connect it. Never fails the caller: returns why it could not. */
async function autoConnectSocial(token: string, wantedPageId?: string): Promise<AutoSocial> {
  try {
    const pages = await pagesForToken(token).catch(() => []);
    // Prefer the requested Page, then one that has Instagram linked.
    let page: { id: string; access_token?: string } | undefined =
      pages.find((p) => p.id === wantedPageId) ?? (wantedPageId ? undefined : pages.find((p) => p.instagram_business_account) ?? pages[0]);
    // me/accounts can be empty for system users; asking the Page directly still works when it is assigned.
    if (!page && wantedPageId) page = { id: wantedPageId, access_token: await pageTokenFor(token, wantedPageId) };
    if (!page?.access_token) {
      return { status: "none", reason: wantedPageId ? "This token cannot manage that Page (assign the Page to the system user)." : "No Facebook Page found on this token." };
    }
    const info = await testSocial({ pageId: page.id, pageToken: page.access_token });
    await mutate((d) => {
      const s = ensureIntegrations(d);
      s.social = { ...s.social, pageId: page.id, pageToken: page.access_token!, pageName: info.pageName, igUserId: info.igUserId || undefined, igUsername: info.igUsername || undefined, checkedAt: Date.now() };
      s.updatedAt = Date.now();
    });
    return { status: "connected", pageName: info.pageName, igUsername: info.igUsername, pages: pages.length };
  } catch (e) {
    return { status: "none", reason: metaErrorText(e) };
  }
}

/** Save & test the admin's own Facebook Page (and the Instagram business account linked to it). */
export async function connectSocial(input: { pageId: string; pageToken?: string }) {
  return run(async () => {
    await requireUser("admin");
    const stored = mergeIntegrationDefaults(db().integrations).social;
    const pageId = metaId(input.pageId, "Facebook Page ID");
    const pageToken = str(input.pageToken, 1000) || stored.pageToken;
    if (!pageToken) {
      // No Page token typed: try the WhatsApp token, which can hold the Page as well.
      const waToken = mergeIntegrationDefaults(db().integrations).whatsapp.accessToken;
      if (!waToken) fail("Paste the Page access token");
      const auto = await autoConnectSocial(waToken, pageId);
      if (auto.status !== "connected") fail(`Paste the Page access token. (${auto.status === "none" ? auto.reason : ""})`);
      revalidatePath("/admin/crm");
      return { pageName: auto.pageName, igUserId: "", igUsername: auto.igUsername };
    }
    const info = await external(() => testSocial({ pageId, pageToken }));
    await mutate((d) => {
      const s = ensureIntegrations(d);
      s.social = { ...s.social, pageId, pageToken, pageName: info.pageName, igUserId: info.igUserId || undefined, igUsername: info.igUsername || undefined, checkedAt: Date.now() };
      s.updatedAt = Date.now();
    });
    revalidatePath("/admin/crm");
    return info;
  });
}

/** App secret for webhook signatures; also creates the verify token the first time. */
export async function saveWebhookSettings(input: { appSecret?: string; newVerifyToken?: boolean }) {
  return run(async () => {
    await requireUser("admin");
    const appSecret = str(input.appSecret, 200);
    if (appSecret && !/^[a-f0-9]{32}$/i.test(appSecret)) fail("App secret is a 32-character code from Meta app → App settings → Basic");
    const view = await mutate((d) => {
      const s = ensureIntegrations(d);
      if (appSecret) s.meta.appSecret = appSecret;
      if (input.newVerifyToken || !s.meta.verifyToken) s.meta.verifyToken = randomBytes(12).toString("hex");
      s.updatedAt = Date.now();
      return { verifyToken: s.meta.verifyToken, appSecretSet: !!s.meta.appSecret };
    });
    revalidatePath("/admin/crm");
    return view;
  });
}

export async function disconnectAccount(kind: "whatsapp" | "social") {
  return run(async () => {
    await requireUser("admin");
    await mutate((d) => {
      const s = ensureIntegrations(d);
      if (kind === "whatsapp") {
        s.whatsapp = { ...s.whatsapp, phoneNumberId: "", businessAccountId: "", accessToken: "", displayPhone: undefined, verifiedName: undefined, checkedAt: undefined };
      } else {
        s.social = { ...s.social, pageId: "", pageToken: "", pageName: undefined, igUserId: undefined, igUsername: undefined, checkedAt: undefined };
      }
      s.updatedAt = Date.now();
    });
    revalidatePath("/admin/crm");
    return { ok: true };
  });
}

export async function runCronNow() {
  return run(async () => {
    await requireUser("admin");
    const result = await runIntegrationCron();
    revalidatePath("/admin/crm");
    if (result.failedSteps.length) fail(`These steps failed: ${result.failedSteps.join(", ")}. The others ran. Check the server log.`);
    return result;
  });
}
