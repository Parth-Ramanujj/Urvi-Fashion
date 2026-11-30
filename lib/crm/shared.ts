import "server-only";
import { phoneDigits } from "@/lib/automation-core";
import { MetaError } from "@/lib/meta";
import { metaErrorText } from "@/lib/meta-messaging";
import { fail, str } from "@/lib/server-utils";
import type { WhatsAppAutoReplyRule, WhatsAppTemplateRef } from "@/lib/types";

// Shared validation helpers for the CRM server actions ("use server" files may only export async functions).
export const bool = (v: unknown) => v === true;
export const int = (v: unknown, min: number, max: number, label: string) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) fail(`${label} must be between ${min} and ${max}`);
  return Math.round(n);
};
export const oneOf = <T extends string>(value: unknown, allowed: readonly T[], label: string): T => {
  const v = str(value, 40) as T;
  if (!allowed.includes(v)) fail(`Choose a valid ${label}`);
  return v;
};
export const httpUrl = (value: unknown): string => {
  const u = str(value, 500);
  if (u && !/^https?:\/\//i.test(u)) fail("Media URL must start with http:// or https://");
  return u;
};

export async function external<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof MetaError) fail(metaErrorText(e));
    fail(e instanceof Error ? e.message : "The external service request failed");
  }
}

export function cleanRules(input: unknown, current: WhatsAppAutoReplyRule[]): WhatsAppAutoReplyRule[] {
  if (!Array.isArray(input)) return current;
  const rules = input.slice(0, 25).map((raw) => {
    const r = (raw ?? {}) as Partial<WhatsAppAutoReplyRule>;
    const id = str(r.id, 30).toLowerCase().replace(/[^a-z0-9_-]/g, "");
    const name = str(r.name, 50);
    if (!id || id.length < 2) fail("Every auto-reply rule needs an id (2+ letters/numbers)");
    if (!name) fail("Every auto-reply rule needs a name");
    const keywords = (Array.isArray(r.keywords) ? r.keywords : []).map((k) => str(k, 50)).filter(Boolean).slice(0, 25);
    if (!keywords.length) fail(`Add at least one keyword for "${name}"`);
    const reply = str(r.reply, 1200);
    if (reply.length < 2) fail(`Add a reply for "${name}"`);
    return { id, name, enabled: bool(r.enabled), keywords, reply, oncePerDay: bool(r.oncePerDay) };
  });
  if (new Set(rules.map((r) => r.id)).size !== rules.length) fail("Auto-reply rule ids must be unique");
  return rules;
}

/** Optional approved template chosen in a send form ({{1}}, {{2}}… filled from comma-separated placeholders). */
export interface TemplateInput {
  templateName?: string;
  templateLang?: string;
  templateParams?: string;
}

export const cleanTemplate = (t: TemplateInput | undefined): TemplateInput => ({
  templateName: str(t?.templateName, 120) || undefined,
  templateLang: str(t?.templateLang, 15) || undefined,
  templateParams: str(t?.templateParams, 500) || undefined,
});

export type { WhatsAppTemplateRef };

/** Unique 10-15 digit WhatsApp numbers from a pasted list (newline, comma, semicolon, pipe or tab separated), max 500. */
export function parsePhoneList(raw: unknown, countryCode: string): string[] {
  const rawList = String(raw ?? "").split(/[\n,;|\t]+/).map((x) => x.trim()).filter(Boolean);
  return [...new Set(rawList.map((n) => phoneDigits(n, countryCode)).filter((d) => d.length >= 10 && d.length <= 15))].slice(0, 500);
}
