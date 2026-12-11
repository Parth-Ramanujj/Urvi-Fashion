"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { ensureIntegrations, phoneDigits } from "@/lib/automation-core";
import { db, mutate } from "@/lib/db";
import { rawIntegrations, whatsappConfigured } from "@/lib/integration-settings";
import { askJson, llmConfigured } from "@/lib/llm";
import { allWaTemplates, createWaTemplate, getWaProfile, saveWaProfile } from "@/lib/meta-messaging";
import { fail, run, str } from "@/lib/server-utils";
import { agentState, audit } from "@/lib/social-agent";
import { deleteContactData, recordConsent, syncWaHealth } from "@/lib/wa-agent";
import { maskPhone, templateName } from "@/lib/wa-core";
import { bool, external, int } from "./shared";

/* Server actions of Social media → WhatsApp: rules, consent records, number health, profile, templates, Status plan. */

const done = () => revalidatePath("/admin/social");
const connected = () => { if (!whatsappConfigured(rawIntegrations())) fail("Connect WhatsApp first: CRM → Settings → Connect accounts"); };

export async function saveWaSettings(input: {
  welcome: boolean; welcomeText: string; per2Days: number; perMonth: number; quietFrom: number; quietTo: number;
  hoursFrom: number; hoursTo: number; afterHoursText: string; priceMarketing: number; priceUtility: number;
}) {
  return run(async () => {
    const me = await requireUser("admin");
    const next = {
      welcome: bool(input.welcome),
      welcomeText: str(input.welcomeText, 600) || fail("Write a welcome message"),
      // Never looser than the agency default: 1 offer per 2 days, 4 per month.
      per2Days: int(input.per2Days, 0, 1, "Offers per 2 days"),
      perMonth: int(input.perMonth, 0, 4, "Offers per month"),
      quietFrom: int(input.quietFrom, 0, 23, "Quiet hours start"),
      quietTo: int(input.quietTo, 0, 23, "Quiet hours end"),
      hoursFrom: int(input.hoursFrom, 0, 23, "Opening hour"),
      hoursTo: int(input.hoursTo, 0, 23, "Closing hour"),
      afterHoursText: str(input.afterHoursText, 600) || fail("Write the closed-hours message"),
      priceMarketing: Number(input.priceMarketing) >= 0 && Number(input.priceMarketing) < 100 ? Number(input.priceMarketing) : fail("Price must be 0–100 rupees"),
      priceUtility: Number(input.priceUtility) >= 0 && Number(input.priceUtility) < 100 ? Number(input.priceUtility) : fail("Price must be 0–100 rupees"),
    };
    await mutate((d) => {
      Object.assign(ensureIntegrations(d).whatsapp.agent, next);
      audit(d, { actor: me.name, action: "Change WhatsApp settings", platform: "whatsapp", mode: "live" });
    });
    done();
    return { ok: true };
  });
}

/** Consent given outside WhatsApp (shop counter, paper form): the admin records who, how and the exact words. */
export async function addWaConsent(input: { phone: string; name: string; marketing: boolean; source: string; wording: string }) {
  return run(async () => {
    const me = await requireUser("admin");
    const digits = phoneDigits(str(input.phone, 20), rawIntegrations().whatsapp.defaultCountryCode);
    if (digits.length < 10 || digits.length > 15) fail("Enter a valid phone number");
    const wording = str(input.wording, 300);
    if (wording.length < 15) fail("Write the exact words the customer agreed to");
    await mutate((d) => recordConsent(d, { id: digits, name: str(input.name, 80) || undefined, marketing: bool(input.marketing), source: str(input.source, 40) || "in store", wording, by: me.name }));
    done();
    return { ok: true };
  });
}

/** DPDP Act: erase one person's WhatsApp chats, consent and lead on request. */
export async function eraseWaContact(phone: string) {
  return run(async () => {
    const me = await requireUser("admin");
    const digits = phoneDigits(str(phone, 20), rawIntegrations().whatsapp.defaultCountryCode);
    if (digits.length < 10) fail("Enter a valid phone number");
    const n = await mutate((d) => {
      const removed = deleteContactData(d, digits);
      audit(d, { actor: me.name, action: "Erase WhatsApp contact data", platform: "whatsapp", target: maskPhone(digits), detail: `${removed} messages`, mode: "live" });
      return removed;
    });
    done();
    revalidatePath("/admin/crm");
    return { removed: n };
  });
}

export async function checkWaHealth() {
  return run(async () => {
    await requireUser("admin");
    connected();
    const h = await external(() => syncWaHealth(true));
    done();
    return h ?? {};
  });
}

export async function loadWaProfile() {
  return run(async () => {
    await requireUser("admin");
    connected();
    return external(() => getWaProfile());
  });
}

const VERTICALS = ["APPAREL", "RETAIL", "BEAUTY", "OTHER"] as const;
export async function updateWaProfile(input: { about: string; description: string; address: string; email: string; website: string; vertical: string }) {
  return run(async () => {
    const me = await requireUser("admin");
    connected();
    const website = str(input.website, 256);
    if (website && !/^https?:\/\//.test(website)) fail("Website must start with https://");
    const email = str(input.email, 128);
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail("Enter a valid email");
    const about = str(input.about, 139);
    if (!about) fail("Write a short About line (max 139 characters)");
    await external(() => saveWaProfile({
      about, description: str(input.description, 512), address: str(input.address, 256), email,
      websites: website ? [website] : [], vertical: (VERTICALS as readonly string[]).includes(input.vertical) ? input.vertical : "APPAREL",
    }));
    await mutate((d) => audit(d, { actor: me.name, action: "Update WhatsApp business profile", platform: "whatsapp", mode: "live" }));
    return { ok: true };
  });
}

export async function loadWaTemplates() {
  return run(async () => {
    await requireUser("admin");
    connected();
    const list = await external(() => allWaTemplates());
    return { list, alerts: rawIntegrations().whatsapp.agent.templateAlerts };
  });
}

/** Submit a new template to Meta for review. Offers must be MARKETING and carry the brand name and a STOP line. */
export async function submitWaTemplate(input: { name: string; category: string; language: string; body: string; examples: string[] }) {
  return run(async () => {
    const me = await requireUser("admin");
    connected();
    const name = templateName(str(input.name, 120));
    if (name.length < 3) fail("Give the template a name");
    const category = input.category === "UTILITY" ? "UTILITY" : "MARKETING";
    const language = /^[a-z]{2}(_[A-Z]{2})?$/.test(input.language) ? input.language : "en";
    const body = str(input.body, 1024);
    if (body.length < 10) fail("Write the message");
    const vars = [...new Set(body.match(/\{\{\d+\}\}/g) ?? [])];
    const examples = (Array.isArray(input.examples) ? input.examples : []).map((x) => str(x, 60)).slice(0, vars.length);
    if (examples.length < vars.length || examples.some((x) => !x)) fail("Give an example value for every {{1}}, {{2}}… in the message");
    const brand = db().brand?.name ?? "";
    if (category === "MARKETING" && brand && !body.toLowerCase().includes(brand.toLowerCase())) fail(`Offer templates must include your business name "${brand}"`);
    const footer = category === "MARKETING" ? "Reply STOP to unsubscribe" : undefined;
    const r = await external(() => createWaTemplate({ name, category, language, body, examples, footer }));
    await mutate((d) => audit(d, { actor: me.name, action: "Submit WhatsApp template", platform: "whatsapp", target: name, detail: `${category} · ${r.status ?? "PENDING"}`, mode: "live" }));
    done();
    return { name, status: r.status ?? "PENDING" };
  });
}

/** AI first draft of a template from a plain idea; the owner edits it before submitting. */
export async function draftWaTemplate(input: { idea: string; category: string }) {
  return run(async () => {
    await requireUser("admin");
    if (!llmConfigured()) fail("Add ANTHROPIC_API_KEY to use AI drafts");
    const idea = str(input.idea, 300);
    if (idea.length < 5) fail("Describe the message in a few words");
    const brand = db().brand?.name ?? "our store";
    const out = await external(() => askJson<{ name?: string; body?: string; examples?: string[] }>(
      `You draft WhatsApp message templates for "${brand}", a clothing store, for Meta review.
Rules: plain honest text, no fake urgency, no false claims, no prices or offers that were not given in the idea.
${input.category === "UTILITY" ? "UTILITY: a transactional update only (order, delivery, return). No promotion at all." : `MARKETING: must mention "${brand}".`}
Use {{1}} for the customer's first name; other variables {{2}}, {{3}} only if needed. Max 500 characters. Voice: ${agentState().brandVoice}.
Reply as JSON: {"name": "lowercase_with_underscores", "body": "...", "examples": ["value for {{1}}", ...]}`,
      idea,
    ));
    return { name: templateName(out.name ?? idea), body: String(out.body ?? "").slice(0, 1024), examples: (out.examples ?? []).map(String).slice(0, 5) };
  });
}

/** WhatsApp Status plan: there is no official API to post Status, so the owner posts by hand and gets a daily reminder. */
export async function saveStatusPlan(plan: { date: string; text: string; done?: boolean }[]) {
  return run(async () => {
    await requireUser("admin");
    const clean = (Array.isArray(plan) ? plan : [])
      .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(String(p.date)) && str(p.text, 700))
      .slice(0, 60)
      .map((p) => ({ date: String(p.date), text: str(p.text, 700), done: bool(p.done) || undefined }))
      .sort((a, b) => a.date.localeCompare(b.date));
    await mutate((d) => { ensureIntegrations(d).whatsapp.agent.statusPlan = clean; });
    done();
    return { ok: true };
  });
}

export async function aiStatusIdeas(input: { days: number; focus: string }) {
  return run(async () => {
    await requireUser("admin");
    if (!llmConfigured()) fail("Add ANTHROPIC_API_KEY to use AI ideas");
    const days = int(input.days, 1, 14, "Days");
    const products = db().products.filter((p) => p.active !== false).slice(0, 15).map((p) => `${p.name} ₹${p.price}`).join("; ");
    const out = await external(() => askJson<{ items?: { text?: string }[] }>(
      `You plan daily WhatsApp Status posts for "${db().brand?.name ?? "our store"}", a clothing store. One short, friendly Status text per day (max 250 characters, 1–2 emoji), each a different angle: new arrival, styling tip, behind the scenes, customer love (no invented reviews), festival look. Use only the products and prices given. Write in ${agentState().language === "english" ? "English" : "Gujarati written in English letters, mixed with simple English"}.
Reply as JSON: {"items": [{"text": "..."}]}`,
      `Days: ${days}. Focus: ${str(input.focus, 200) || "new collection"}. Products: ${products}`,
    ));
    return (out.items ?? []).map((i) => String(i.text ?? "").slice(0, 300)).filter(Boolean).slice(0, days);
  });
}
