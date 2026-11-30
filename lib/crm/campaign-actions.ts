"use server";
import { revalidatePath } from "next/cache";
import { segmentCustomers, SEGMENTS, type Segment } from "@/app/admin/retention/segments";
import { requireUser } from "@/lib/auth";
import { phoneDigits, queueMessage, renderTemplate, storeUrl, templateRef } from "@/lib/automation-core";
import { newId } from "@/lib/crypto";
import { mutate } from "@/lib/db";
import { deliverInBackground } from "@/lib/integrations";
import { rawIntegrations, whatsappConfigured } from "@/lib/integration-settings";
import { fail, run, str } from "@/lib/server-utils";
import { cleanTemplate, parsePhoneList, type TemplateInput } from "./shared";

export async function sendSegmentWhatsApp(input: { segment: Segment; message: string; confirm: boolean } & TemplateInput) {
  return run(async () => {
    await requireUser("admin");
    if (!input.confirm) fail("Tick the confirmation box before sending");
    if (!(input.segment in SEGMENTS)) fail("Choose a segment");
    const message = str(input.message, 1200);
    if (message.length < 3) fail("Write a message");
    const s = rawIntegrations();
    if (!whatsappConfigured(s)) fail("Connect WhatsApp first: CRM → Settings → Connect accounts");
    const tpl = cleanTemplate(input);
    const sent = await mutate((d) => {
      const customers = segmentCustomers(d).filter((c) => c.segment === input.segment).slice(0, 500);
      let n = 0;
      for (const c of customers) {
        const u = c.user;
        if (u.crm?.whatsappOptIn === false) continue;
        const digits = phoneDigits(u.phone, s.whatsapp.defaultCountryCode);
        if (!digits) continue;
        const vars = { name: u.name, first: u.name.split(" ")[0], brand: d.brand?.name ?? "", link: storeUrl("/shop") };
        const body = renderTemplate(message, vars);
        if (!body) continue;
        queueMessage(d, { channel: "whatsapp", to: digits, userId: u.id, body, automation: `segment:${input.segment}`, status: "queued", template: templateRef(tpl, vars) });
        d.notifications.push({ id: newId(), userId: u.id, title: "A message from us", body: body.slice(0, 240), href: "/shop", createdAt: Date.now(), readBy: [] });
        n++;
      }
      if (!n) fail("No reachable customers in this segment (need a phone and WhatsApp opt-in)");
      d.campaigns.unshift({ id: newId(), title: "WhatsApp campaign", body: message, href: "/shop", audience: `${SEGMENTS[input.segment].label} (WhatsApp)`, sentAt: Date.now(), reach: n });
      return n;
    });
    deliverInBackground();
    revalidatePath("/admin/crm");
    revalidatePath("/admin/marketing");
    return { sent };
  });
}

export async function sendBulkNumbersWhatsApp(input: { numbers: string; message: string; confirm: boolean } & TemplateInput) {
  return run(async () => {
    await requireUser("admin");
    if (!input.confirm) fail("Tick the confirmation box before sending");
    const message = str(input.message, 1500);
    if (message.length < 3) fail("Write a message");
    const s = rawIntegrations();
    if (!whatsappConfigured(s)) fail("Connect WhatsApp first: CRM → Settings → Connect accounts");
    const tpl = cleanTemplate(input);
    const unique = parsePhoneList(input.numbers, s.whatsapp.defaultCountryCode);
    if (!unique.length) fail("No valid 10-digit phone numbers found");
    const sent = await mutate((d) => {
      const vars = { name: "Friend", first: "there", brand: d.brand?.name ?? "", link: storeUrl("/shop") };
      const body = renderTemplate(message, vars);
      for (const digits of unique) {
        queueMessage(d, { channel: "whatsapp", to: digits, body, automation: "bulk:upload", status: "queued", template: templateRef(tpl, vars) });
      }
      d.campaigns.unshift({ id: newId(), title: "WhatsApp bulk list", body: message, href: "/shop", audience: `${unique.length} uploaded numbers`, sentAt: Date.now(), reach: unique.length });
      return unique.length;
    });
    deliverInBackground();
    revalidatePath("/admin/crm");
    return { sent };
  });
}

export async function sendProductCampaignWhatsApp(input: {
  productIds: string[];
  audience: "all" | "hot" | "warm" | "cold" | "numbers";
  numbers?: string;
  message: string;
  confirm: boolean;
} & TemplateInput) {
  return run(async () => {
    await requireUser("admin");
    if (!input.confirm) fail("Tick the confirmation box before sending");
    const message = str(input.message, 1500);
    if (message.length < 3) fail("Write a message");
    const s = rawIntegrations();
    if (!whatsappConfigured(s)) fail("Connect WhatsApp first: CRM → Settings → Connect accounts");
    const tpl = cleanTemplate(input);
    const now = Date.now();
    const sent = await mutate((d) => {
      const firstProd = d.products.find((p) => input.productIds.includes(p.id));
      const link = storeUrl(firstProd ? `/product/${firstProd.slug}` : "/shop");
      if (input.audience === "numbers") {
        const unique = parsePhoneList(input.numbers, s.whatsapp.defaultCountryCode);
        if (!unique.length) fail("No valid 10-digit phone numbers found");
        const vars = { name: "Friend", first: "there", brand: d.brand?.name ?? "", link };
        const body = renderTemplate(message, vars);
        for (const digits of unique) queueMessage(d, { channel: "whatsapp", to: digits, body, automation: "product_campaign", status: "queued", template: templateRef(tpl, vars) });
        d.campaigns.unshift({ id: newId(), title: "New stock WhatsApp", body: message, href: firstProd ? `/product/${firstProd.slug}` : "/shop", audience: `${unique.length} uploaded numbers`, sentAt: now, reach: unique.length });
        return unique.length;
      }

      const segs = segmentCustomers(d);
      const targets = segs.filter((c) => {
        if (input.audience === "all") return true;
        const autoTemp = c.user.crm?.leadTemp
          ?? ((c.lastOrderAt && now - c.lastOrderAt < 14 * 86_400_000) || (c.user.crm?.lastInboundAt && now - c.user.crm.lastInboundAt < 7 * 86_400_000) || c.segment === "vip"
            ? "hot"
            : now - c.user.lastActiveAt < 30 * 86_400_000
              ? "warm"
              : "cold");
        return autoTemp === input.audience;
      }).slice(0, 500);

      let n = 0;
      for (const c of targets) {
        const u = c.user;
        if (u.crm?.whatsappOptIn === false) continue;
        const digits = phoneDigits(u.phone, s.whatsapp.defaultCountryCode);
        if (!digits) continue;
        const vars = { name: u.name, first: u.name.split(" ")[0], brand: d.brand?.name ?? "", link };
        const body = renderTemplate(message, vars);
        queueMessage(d, { channel: "whatsapp", to: digits, userId: u.id, body, automation: `product:${input.audience}`, status: "queued", template: templateRef(tpl, vars) });
        n++;
      }
      if (!n) fail("No reachable customers found for this audience");
      d.campaigns.unshift({ id: newId(), title: "New stock WhatsApp", body: message, href: firstProd ? `/product/${firstProd.slug}` : "/shop", audience: `${input.audience.toUpperCase()} leads (${n})`, sentAt: now, reach: n });
      return n;
    });
    deliverInBackground();
    revalidatePath("/admin/crm");
    revalidatePath("/admin/marketing");
    return { sent };
  });
}
