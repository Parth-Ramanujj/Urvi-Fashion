"use server";
import { revalidatePath } from "next/cache";
import { arthaConfig, sendWhatsAppText } from "@/lib/artha";
import { requireUser } from "@/lib/auth";
import { phoneDigits, queueMessage } from "@/lib/automation-core";
import { newId } from "@/lib/crypto";
import { mutate } from "@/lib/db";
import { deliverInBackground } from "@/lib/integrations";
import { rawIntegrations } from "@/lib/integration-settings";
import { fail, run, str } from "@/lib/server-utils";
import { external } from "./shared";

export async function sendWhatsAppChat(to: string, text: string) {
  return run(async () => {
    await requireUser("admin");
    if (!arthaConfig().configured) fail("Add the Artha API key and session id first");
    const raw = str(to, 120);
    const chatId = raw.includes("@") ? raw : `${phoneDigits(raw, rawIntegrations().whatsapp.defaultCountryCode)}@c.us`;
    if (!/^[0-9]{6,20}@(c|g)\.us$/i.test(chatId)) fail("Enter a valid phone number or WhatsApp chat id");
    const body = str(text, 1200);
    if (!body) fail("Write a message to send");
    const res = await external(() => sendWhatsAppText(chatId, body));
    await mutate((d) => {
      const msg = queueMessage(d, { channel: "whatsapp", to: chatId.replace(/@c\.us$/i, ""), body, status: "sent", providerId: res.id });
      msg.sentAt = Date.now();
    });
    revalidatePath("/admin/crm");
    return { id: res.id };
  });
}

export async function sendWhatsAppTest(phone: string, text: string) {
  return run(async () => {
    await requireUser("admin");
    const s = rawIntegrations();
    if (!arthaConfig().configured) fail("Add the Artha API key and session id first");
    const digits = phoneDigits(phone, s.whatsapp.defaultCountryCode);
    if (digits.length < 10 || digits.length > 15) fail("Enter a valid phone number with country code");
    const body = str(text, 1000);
    if (!body) fail("Write a message to send");
    const res = await external(() => sendWhatsAppText(`${digits}@c.us`, body));
    await mutate((d) => {
      const msg = queueMessage(d, { channel: "whatsapp", to: digits, body, status: "sent", providerId: res.id });
      msg.sentAt = Date.now();
    });
    revalidatePath("/admin/crm");
    return { id: res.id, to: `+${digits}` };
  });
}

export async function sendWhatsAppToCustomer(userId: string, text: string) {
  return run(async () => {
    await requireUser("admin");
    const s = rawIntegrations();
    if (!arthaConfig().configured) fail("Add the Artha API key and session id first");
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
      queueMessage(d, { channel: "whatsapp", to: digits, userId: u!.id, body, automation: "manual", status: "queued" });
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
