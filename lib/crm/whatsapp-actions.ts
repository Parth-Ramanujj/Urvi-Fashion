"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { phoneDigits, queueMessage, templateRef } from "@/lib/automation-core";
import { newId } from "@/lib/crypto";
import { db, mutate } from "@/lib/db";
import { agentState, audit } from "@/lib/social-agent";
import { maskPhone } from "@/lib/wa-core";
import { deliverInBackground } from "@/lib/integrations";
import { rawIntegrations, whatsappConfigured } from "@/lib/integration-settings";
import { sendWhatsAppTemplate, sendWhatsAppText } from "@/lib/meta-messaging";
import { fail, run, str } from "@/lib/server-utils";
import { cleanTemplate, external, type TemplateInput } from "./shared";

export async function sendWhatsAppChat(to: string, text: string) {
  return run(async () => {
    const me = await requireUser("admin");
    if (!whatsappConfigured(rawIntegrations())) fail("Connect WhatsApp first: CRM → Settings → Connect accounts");
    if (agentState().paused) fail("All sending is paused (kill switch). Resume it in Social media → WhatsApp first.");
    const digits = phoneDigits(str(to, 120).replace(/@.*$/, ""), rawIntegrations().whatsapp.defaultCountryCode);
    if (digits.length < 10 || digits.length > 15) fail("Enter a valid phone number");
    const body = str(text, 1200);
    if (!body) fail("Write a message to send");
    // Free text is only allowed within 24 hours of the customer's last message (Meta rule).
    const last = (db().integrationMessages ?? []).reduce((t, m) => (m.channel === "whatsapp" && m.direction === "in" && m.from === digits ? Math.max(t, m.createdAt) : t), 0);
    if (Date.now() - last > 86_400_000) fail("The 24-hour chat window is closed: this customer has not written in the last 24 hours. Send an approved template from Customers instead.");
    const res = await external(() => sendWhatsAppText(digits, body));
    await mutate((d) => {
      const msg = queueMessage(d, { channel: "whatsapp", to: digits, body, status: "sent", providerId: res.id });
      msg.sentAt = Date.now();
      audit(d, { actor: me.name, action: "Reply on WhatsApp", platform: "whatsapp", target: maskPhone(digits), detail: body, mode: "live" });
    });
    revalidatePath("/admin/crm");
    return { id: res.id };
  });
}

export async function sendWhatsAppTest(phone: string, text: string) {
  return run(async () => {
    await requireUser("admin");
    const s = rawIntegrations();
    if (!whatsappConfigured(rawIntegrations())) fail("Connect WhatsApp first: CRM → Settings → Connect accounts");
    const digits = phoneDigits(phone, s.whatsapp.defaultCountryCode);
    if (digits.length < 10 || digits.length > 15) fail("Enter a valid phone number with country code");
    const body = str(text, 1000);
    // Empty message = Meta's built-in hello_world template, which works even outside the 24-hour window.
    const res = await external(() => (body ? sendWhatsAppText(digits, body) : sendWhatsAppTemplate(digits, { name: "hello_world", lang: "en_US", params: [] })));
    await mutate((d) => {
      const msg = queueMessage(d, { channel: "whatsapp", to: digits, body: body || "hello_world (test template)", status: "sent", providerId: res.id });
      msg.sentAt = Date.now();
    });
    revalidatePath("/admin/crm");
    return { id: res.id, to: `+${digits}` };
  });
}

export async function sendWhatsAppToCustomer(userId: string, text: string, template?: TemplateInput) {
  return run(async () => {
    await requireUser("admin");
    const s = rawIntegrations();
    if (!whatsappConfigured(rawIntegrations())) fail("Connect WhatsApp first: CRM → Settings → Connect accounts");
    const body = str(text, 1200);
    if (body.length < 1) fail("Write a message to send");
    const queued = await mutate((d) => {
      const u = d.users.find((x) => x.id === str(userId, 40));
      if (!u) fail("Customer not found");
      if (u!.crm?.whatsappOptIn === false) fail("This customer opted out of WhatsApp messages");
      const digits = phoneDigits(u!.phone, s.whatsapp.defaultCountryCode);
      if (digits.length < 10 || digits.length > 15) fail("This customer does not have a valid phone number");
      u!.crm ??= { whatsappOptIn: true };
      u!.crm.lastContactedAt = Date.now();
      const vars = { name: u!.name, first: u!.name.split(" ")[0], brand: d.brand?.name ?? "" };
      queueMessage(d, { channel: "whatsapp", to: digits, userId: u!.id, body, automation: "manual", status: "queued", template: templateRef(cleanTemplate(template), vars) });
      return 1;
    });
    deliverInBackground();
    revalidatePath("/admin/crm");
    revalidatePath(`/admin/customers/${userId}`);
    return { queued };
  });
}

export async function retryIntegrationMessage(id: string) {
  return run(async () => {
    await requireUser("admin");
    const ok = await mutate((d) => {
      const m = (d.integrationMessages ?? []).find((x) => x.id === str(id, 60));
      if (!m || m.channel !== "whatsapp" || m.direction !== "out") fail("WhatsApp message not found");
      // A fresh "sending" claim may still be in flight; requeueing it would send twice.
      const stale = m!.status === "sending" && Date.now() - (m!.claimedAt ?? 0) > 120_000;
      if (m!.status !== "failed" && !stale) fail(m!.status === "sent" ? "This message was already sent" : "Only failed or stuck messages can be retried");
      m!.status = "queued";
      m!.error = undefined;
      m!.claimedAt = undefined;
      m!.claimToken = undefined;
      m!.attempts = 0;
      return true;
    });
    deliverInBackground();
    revalidatePath("/admin/crm");
    return { ok };
  });
}

export async function updateCrmProfile(userId: string, input: { whatsappOptIn?: boolean; leadTemp?: "hot" | "warm" | "cold" | ""; tags?: string[]; note?: string; source?: string }) {
  return run(async () => {
    const me = await requireUser("admin");
    const id = str(userId, 40);
    const tags = (Array.isArray(input.tags) ? input.tags : []).map((t) => str(t, 30)).filter(Boolean).slice(0, 20);
    const note = str(input.note, 1000);
    await mutate((d) => {
      const u = d.users.find((x) => x.id === id);
      if (!u) fail("Customer not found");
      u!.crm ??= { whatsappOptIn: true };
      if (input.whatsappOptIn !== undefined) u!.crm.whatsappOptIn = !!input.whatsappOptIn;
      if (input.leadTemp !== undefined) {
        u!.crm.leadTemp = ["hot", "warm", "cold"].includes(input.leadTemp) ? (input.leadTemp as "hot" | "warm" | "cold") : undefined;
      }
      if (input.tags !== undefined) u!.crm.tags = tags;
      if (input.source !== undefined) u!.crm.source = str(input.source, 40) || undefined;
      if (note) {
        u!.crm.notes ??= [];
        u!.crm.notes.unshift({ id: newId(6), body: note, at: Date.now(), by: me.name });
        if (u!.crm.notes.length > 50) u!.crm.notes.length = 50;
      }
    });
    revalidatePath("/admin/crm");
    revalidatePath(`/admin/customers/${id}`);
    return { ok: true };
  });
}
