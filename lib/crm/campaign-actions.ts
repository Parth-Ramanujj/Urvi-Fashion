"use server";
import { revalidatePath } from "next/cache";
import { segmentCustomers, SEGMENTS, type Segment } from "@/app/admin/retention/segments";
import { requireUser } from "@/lib/auth";
import { ensureIntegrations, phoneDigits, queueMessage, renderTemplate, storeUrl, templateRef } from "@/lib/automation-core";
import { newId } from "@/lib/crypto";
import { db, mutate } from "@/lib/db";
import { deliverInBackground } from "@/lib/integrations";
import { rawIntegrations, whatsappConfigured } from "@/lib/integration-settings";
import { sendWhatsAppTemplate } from "@/lib/meta-messaging";
import { fail, run, str } from "@/lib/server-utils";
import { agentState, audit } from "@/lib/social-agent";
import type { DB, IntegrationMessage } from "@/lib/types";
import { gateFor, templateCategories } from "@/lib/wa-agent";
import { maskPhone, waCost } from "@/lib/wa-core";
import { cleanTemplate, parsePhoneList, type TemplateInput } from "./shared";

/*
 * WhatsApp campaigns (offers). Every campaign: opted-in contacts only, an approved MARKETING template
 * (offers go outside the 24-hour window), a test to the owner's own number first, a check with counts and
 * cost before sending, and the same delivery gate as everything else (caps, quiet hours, quality).
 */

type Audience = "segment" | "all" | "hot" | "warm" | "cold" | "numbers";
interface CampaignInput extends TemplateInput { audience: Audience; segment?: Segment; numbers?: string; productIds?: string[]; message: string }
interface Target { digits: string; userId?: string; name: string }

function targets(d: DB, input: CampaignInput): Target[] {
  const cc = ensureIntegrations(d).whatsapp.defaultCountryCode;
  if (input.audience === "numbers") {
    // Only numbers that agreed to offers: a pasted list is never proof of consent.
    return parsePhoneList(input.numbers, cc).map((digits) => ({ digits, name: d.waConsents?.find((c) => c.id === digits)?.name ?? "" }));
  }
  const now = Date.now();
  const list = segmentCustomers(d).filter((c) => {
    if (input.audience === "segment") return c.segment === input.segment;
    if (input.audience === "all") return true;
    const temp = c.user.crm?.leadTemp
      ?? ((c.lastOrderAt && now - c.lastOrderAt < 14 * 86_400_000) || (c.user.crm?.lastInboundAt && now - c.user.crm.lastInboundAt < 7 * 86_400_000) || c.segment === "vip"
        ? "hot" : now - c.user.lastActiveAt < 30 * 86_400_000 ? "warm" : "cold");
    return temp === input.audience;
  });
  const seen = new Set<string>();
  return list.flatMap((c) => {
    const digits = phoneDigits(c.user.phone, cc);
    if (!digits || seen.has(digits)) return [];
    seen.add(digits);
    return [{ digits, userId: c.user.id, name: c.user.name }];
  });
}

function clean(input: CampaignInput): CampaignInput {
  const audience = (["segment", "all", "hot", "warm", "cold", "numbers"] as const).includes(input.audience) ? input.audience : fail("Choose who gets it");
  if (audience === "segment" && !(String(input.segment) in SEGMENTS)) fail("Choose a segment");
  const message = str(input.message, 1500);
  if (message.length < 3) fail("Write a message");
  return { ...input, ...cleanTemplate(input), audience, message, productIds: (input.productIds ?? []).slice(0, 30).map(String) };
}

/** Practice run: who would get it, who is skipped and why, and the cost. Sends nothing. */
export async function checkWaCampaign(raw: CampaignInput) {
  return run(async () => {
    await requireUser("admin");
    const input = clean(raw);
    const categories = await templateCategories();
    const d = db();
    const w = ensureIntegrations(d).whatsapp.agent;
    const all = targets(d, input).slice(0, 500);
    const skipped: Record<string, number> = {};
    let ok = 0;
    let later = 0;
    for (const t of all) {
      const m = { channel: "whatsapp", direction: "out", to: t.digits, userId: t.userId, automation: "campaign:check", template: input.templateName ? { name: input.templateName, lang: input.templateLang ?? "en", params: [] } : undefined } as unknown as IntegrationMessage;
      const g = gateFor(d, m, categories);
      if (g.ok) ok++;
      else if (g.retryAt) { ok++; later++; }
      else skipped[g.reason] = (skipped[g.reason] ?? 0) + 1;
    }
    const category = input.templateName ? categories.get(input.templateName) : undefined;
    const test = w.lastTest && w.lastTest.template === input.templateName && Date.now() - w.lastTest.at < 86_400_000;
    return {
      total: all.length, ok, later, skipped: Object.entries(skipped).map(([reason, n]) => ({ reason, n })),
      cost: waCost(ok, category === "UTILITY" ? w.priceUtility : w.priceMarketing), price: category === "UTILITY" ? w.priceUtility : w.priceMarketing,
      category: category ?? (input.templateName ? "unknown" : "none"), tested: !!test, quality: w.quality ?? "unknown",
    };
  });
}

/** Send the chosen template to the owner's own number first, to see exactly what customers will get. */
export async function sendWaCampaignTest(input: { phone: string } & TemplateInput) {
  return run(async () => {
    const me = await requireUser("admin");
    const s = rawIntegrations();
    if (!whatsappConfigured(s)) fail("Connect WhatsApp first: CRM → Settings → Connect accounts");
    const t = cleanTemplate(input);
    if (!t.templateName) fail("Choose an approved template first");
    const digits = phoneDigits(str(input.phone, 20), s.whatsapp.defaultCountryCode);
    if (!digits) fail("Enter your own WhatsApp number");
    const ref = templateRef(t, { name: me.name, first: me.name.split(" ")[0], brand: db().brand?.name ?? "", link: storeUrl("/shop") });
    await sendWhatsAppTemplate(digits, ref!);
    await mutate((d) => {
      ensureIntegrations(d).whatsapp.agent.lastTest = { template: t.templateName!, at: Date.now() };
      audit(d, { actor: me.name, action: "Campaign test send", platform: "whatsapp", target: maskPhone(digits), detail: t.templateName, mode: "live" });
    });
    revalidatePath("/admin/social");
    return { ok: true };
  });
}

/** Queue a checked and tested campaign. Delivery applies the per-customer rules again at send time. */
export async function sendWaCampaign(raw: CampaignInput & { confirm: boolean; title?: string }) {
  return run(async () => {
    const me = await requireUser("admin");
    if (!raw.confirm) fail("Tick the confirmation box before sending");
    const input = clean(raw);
    const s = rawIntegrations();
    if (!whatsappConfigured(s)) fail("Connect WhatsApp first: CRM → Settings → Connect accounts");
    const mode = agentState();
    if (mode.paused) fail("Everything is paused. Switch to Live at the top of Social media to send offers.");
    if (mode.dryRun) fail("Practice mode is on. Switch to Live at the top of Social media to send offers.");
    if (!input.templateName) fail("Offers need an approved WhatsApp template (customers outside the 24-hour chat window can only get templates)");
    const test = s.whatsapp.agent.lastTest;
    if (!test || test.template !== input.templateName || Date.now() - test.at > 86_400_000) fail("Send a test to your own number first (step 3)");
    const categories = await templateCategories();
    const id = newId();
    const res = await mutate((d) => {
      const firstProd = d.products.find((p) => input.productIds?.includes(p.id));
      const link = storeUrl(firstProd ? `/product/${firstProd.slug}` : "/shop");
      let n = 0;
      let skipped = 0;
      for (const t of targets(d, input).slice(0, 500)) {
        const vars = { name: t.name || "Friend", first: t.name.split(" ")[0] || "there", brand: d.brand?.name ?? "", link };
        const probe = { channel: "whatsapp", direction: "out", to: t.digits, userId: t.userId, automation: `campaign:${id}`, template: { name: input.templateName!, lang: input.templateLang ?? "en", params: [] } } as unknown as IntegrationMessage;
        const g = gateFor(d, probe, categories);
        if (!g.ok && !g.retryAt) { skipped++; continue; }
        queueMessage(d, { channel: "whatsapp", to: t.digits, userId: t.userId, body: renderTemplate(input.message, vars), automation: `campaign:${id}`, status: "queued", template: templateRef(input, vars) });
        n++;
      }
      if (!n) fail("Nobody in this audience can get offers right now (no opt-in, limits or quiet hours). Use Check first.");
      d.campaigns.unshift({ id, title: raw.title?.slice(0, 80) || "WhatsApp offer", body: input.message, href: firstProd ? `/product/${firstProd.slug}` : "/shop", audience: `${input.audience === "segment" ? SEGMENTS[input.segment!].label : input.audience} (WhatsApp)`, sentAt: Date.now(), reach: n });
      audit(d, { actor: me.name, action: "Queue WhatsApp campaign", platform: "whatsapp", target: input.templateName!, detail: `${n} queued, ${skipped} skipped`, mode: "live" });
      return { sent: n, skipped };
    });
    deliverInBackground();
    revalidatePath("/admin/crm");
    revalidatePath("/admin/social");
    revalidatePath("/admin/marketing");
    return res;
  });
}

/* Older CRM forms call these; they now go through the same checked path. */
export async function sendSegmentWhatsApp(input: { segment: Segment; message: string; confirm: boolean } & TemplateInput) {
  return sendWaCampaign({ ...input, audience: "segment" });
}
export async function sendBulkNumbersWhatsApp(input: { numbers: string; message: string; confirm: boolean } & TemplateInput) {
  return sendWaCampaign({ ...input, audience: "numbers" });
}
export async function sendProductCampaignWhatsApp(input: { productIds: string[]; audience: "all" | "hot" | "warm" | "cold" | "numbers"; numbers?: string; message: string; confirm: boolean } & TemplateInput) {
  return sendWaCampaign(input);
}
