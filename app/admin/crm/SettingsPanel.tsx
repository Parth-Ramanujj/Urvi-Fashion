"use client";
import { useState } from "react";
import { Camera, Copy, MessageCircle, Send, Webhook } from "lucide-react";
import { useApp } from "@/components/Providers";
import { connectSocial, connectWhatsApp, disconnectAccount, saveIntegrationSettings, saveWebhookSettings } from "@/lib/crm/settings-actions";
import { sendWhatsAppTest } from "@/lib/crm/whatsapp-actions";
import { useAct } from "../_ui";
import { SetupGuide } from "./SetupGuide";
import type { CrmData } from "./types";
import { ago } from "./ui-utils";

const OK = "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300";
const OFF = "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300";

type WaResult = Awaited<ReturnType<typeof connectWhatsApp>> extends { ok: true; data: infer D } | { ok: false } ? D : never;

/** One friendly line that also says what happened to Instagram & Facebook. */
function waConnectedText(r: WaResult) {
  const wa = `✅ WhatsApp connected: ${r.displayPhone}${r.verifiedName ? ` (${r.verifiedName})` : ""}.`;
  const tpl = r.templates ? ` ${r.templates} approved template${r.templates === 1 ? "" : "s"} found.` : " No approved templates yet.";
  const s = r.social;
  if (s.status === "connected") return `${wa} Facebook Page “${s.pageName}”${s.igUsername ? ` and Instagram @${s.igUsername}` : ""} connected automatically too.${tpl}`;
  if (s.status === "already") return wa + tpl;
  return `${wa}${tpl} Instagram & Facebook were not connected automatically: ${s.reason} Add your Page below.`;
}

export function SettingsPanel({ data }: { data: CrmData }) {
  const { settings } = data;
  const { toast } = useApp();
  const { pending, act } = useAct();
  const [f, setF] = useState({
    whatsapp: {
      enabled: settings.whatsapp.enabled,
      autoReply: settings.whatsapp.autoReply,
      defaultCountryCode: settings.whatsapp.defaultCountryCode,
    },
    social: { enabled: settings.social.enabled, autoReply: settings.social.autoReply, defaultReply: settings.social.defaultReply },
    meta: {
      enabled: settings.meta.enabled,
      pixelId: settings.meta.pixelId,
      capiToken: "",
      adsToken: "",
      adAccountId: settings.meta.adAccountId,
      pageId: settings.meta.pageId,
      testEventCode: settings.meta.testEventCode,
    },
  });
  const [test, setTest] = useState({ phone: "", text: "Hi! This is a test message from the store admin." });
  const [wa, setWa] = useState({ phoneNumberId: settings.whatsapp.phoneNumberId, businessAccountId: settings.whatsapp.businessAccountId, accessToken: "" });
  const [page, setPage] = useState({ pageId: settings.social.pageId, pageToken: "" });
  const [appSecret, setAppSecret] = useState("");
  const webhookUrl = settings.webhookUrl;
  const copy = (v: string, what: string) => { void navigator.clipboard?.writeText(v); toast(`${what} copied`); };
  const disconnect = (kind: "whatsapp" | "social") => { if (confirm(`Disconnect ${kind === "whatsapp" ? "WhatsApp" : "Instagram & Facebook"}? Saved IDs and token are removed.`)) act(() => disconnectAccount(kind), "Disconnected"); };

  return (
    <div className="space-y-8">
      <SetupGuide steps={data.guide} />
      <section className="space-y-3">
        <div><h2 className="text-lg font-semibold">Connect accounts</h2><p className="text-xs text-zinc-500">Use your own Meta accounts. Tokens stay on the server; the browser only sees a mask.</p></div>
        <div className="grid gap-4 lg:grid-cols-3">
          <form onSubmit={(e) => { e.preventDefault(); act(() => connectWhatsApp(wa), undefined, (r) => { setWa({ ...wa, accessToken: "" }); toast(waConnectedText(r)); }); }} className="card space-y-3 p-5">
            <div className="flex items-center justify-between gap-2"><h3 className="flex items-center gap-2 font-semibold"><MessageCircle className="size-4" />WhatsApp</h3><span className={`badge ${settings.whatsapp.configured ? OK : OFF}`}>{settings.whatsapp.configured ? "connected" : "not connected"}</span></div>
            <p className="text-xs text-zinc-500">Meta app → WhatsApp → API Setup shows both IDs. Use a System User token from Business settings (temporary tokens expire in 24h). If the same token also has your Facebook Page, Instagram & Facebook connect automatically.</p>
            {settings.whatsapp.configured && <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Connected · {settings.whatsapp.displayPhone || "—"} · {settings.whatsapp.verifiedName || "—"}</p>}
            <label className="block"><span className="label">Phone number ID</span><input value={wa.phoneNumberId} onChange={(e) => setWa({ ...wa, phoneNumberId: e.target.value })} className="input" inputMode="numeric" required /></label>
            <label className="block"><span className="label">WhatsApp Business Account ID</span><input value={wa.businessAccountId} onChange={(e) => setWa({ ...wa, businessAccountId: e.target.value })} className="input" inputMode="numeric" required /></label>
            <label className="block"><span className="label">Access token</span><input type="password" value={wa.accessToken} onChange={(e) => setWa({ ...wa, accessToken: e.target.value })} className="input" placeholder={settings.whatsapp.tokenMasked ? `${settings.whatsapp.tokenMasked} · Leave blank to keep current token` : "EAAG…"} autoComplete="off" /></label>
            <div className="flex flex-wrap gap-2">
              <button disabled={pending} className="btn-brand px-3 py-1.5 text-xs">Save & test</button>
              {settings.whatsapp.configured && <button type="button" disabled={pending} onClick={() => disconnect("whatsapp")} className="btn-ghost px-3 py-1.5 text-xs text-rose-600">Disconnect</button>}
            </div>
          </form>

          <form onSubmit={(e) => { e.preventDefault(); act(() => connectSocial(page), undefined, (r) => { setPage({ ...page, pageToken: "" }); toast(`Connected: ${r.pageName}${r.igUsername ? ` · @${r.igUsername}` : ""}`); }); }} className="card space-y-3 p-5">
            <div className="flex items-center justify-between gap-2"><h3 className="flex items-center gap-2 font-semibold"><Camera className="size-4" />Instagram & Facebook</h3><span className={`badge ${settings.social.configured ? OK : OFF}`}>{settings.social.configured ? "connected" : "not connected"}</span></div>
            <p className="text-xs text-zinc-500">Page ID is under your Facebook Page → About → Page transparency. Get a Page access token from Graph API Explorer or a System User; Instagram must be a business account linked to this Page.</p>
            {settings.social.configured && (
              <div className="text-xs">
                <p className="font-medium text-emerald-700 dark:text-emerald-300">Connected · {settings.social.pageName || settings.social.pageId}{settings.social.igUsername ? ` · @${settings.social.igUsername}` : ""}</p>
                {!settings.social.igUserId && <p className="mt-1 text-amber-700 dark:text-amber-300">No Instagram business account linked to this Page.</p>}
              </div>
            )}
            <label className="block"><span className="label">Page ID</span><input value={page.pageId} onChange={(e) => setPage({ ...page, pageId: e.target.value })} className="input" inputMode="numeric" required /></label>
            <label className="block"><span className="label">Page access token</span><input type="password" value={page.pageToken} onChange={(e) => setPage({ ...page, pageToken: e.target.value })} className="input" placeholder={settings.social.pageTokenMasked ? `${settings.social.pageTokenMasked} · Leave blank to keep current token` : settings.whatsapp.configured ? "Leave blank to use the WhatsApp token" : "EAAG…"} autoComplete="off" /></label>
            <div className="flex flex-wrap gap-2">
              <button disabled={pending} className="btn-brand px-3 py-1.5 text-xs">Save & test</button>
              {settings.social.configured && <button type="button" disabled={pending} onClick={() => disconnect("social")} className="btn-ghost px-3 py-1.5 text-xs text-rose-600">Disconnect</button>}
            </div>
          </form>

          <form onSubmit={(e) => { e.preventDefault(); act(() => saveWebhookSettings({ appSecret }), "Webhook settings saved", () => setAppSecret("")); }} className="card space-y-3 p-5">
            <div className="flex items-center justify-between gap-2"><h3 className="flex items-center gap-2 font-semibold"><Webhook className="size-4" />Meta webhook</h3><span className={`badge ${settings.meta.appSecretSet ? OK : OFF}`}>{settings.meta.appSecretSet ? "App secret saved" : "no app secret"}</span></div>
            <p className="text-xs text-zinc-500">In your Meta app → Webhooks, paste the Callback URL and Verify token below. App secret is in App settings → Basic.</p>
            <div><span className="label">Callback URL</span><div className="flex gap-2"><input readOnly value={webhookUrl} className="input min-w-0 flex-1 text-xs" /><button type="button" onClick={() => copy(webhookUrl, "Callback URL")} className="btn-ghost px-2 py-1 text-xs"><Copy className="size-3.5" />Copy</button></div></div>
            {!webhookUrl.startsWith("https") && <p className="text-xs text-amber-700 dark:text-amber-300">Meta needs a public https URL. Set APP_URL in the environment to your live site.</p>}
            <div><span className="label">Verify token</span>
              {settings.meta.verifyToken
                ? <div className="flex gap-2"><input readOnly value={settings.meta.verifyToken} className="input min-w-0 flex-1 font-mono text-xs" /><button type="button" onClick={() => copy(settings.meta.verifyToken, "Verify token")} className="btn-ghost px-2 py-1 text-xs"><Copy className="size-3.5" />Copy</button></div>
                : <button type="button" disabled={pending} onClick={() => act(() => saveWebhookSettings({ newVerifyToken: true }), "Verify token created")} className="btn-ghost px-3 py-1.5 text-xs">Create verify token</button>}
            </div>
            <label className="block"><span className="label">App secret</span><input type="password" value={appSecret} onChange={(e) => setAppSecret(e.target.value)} className="input" placeholder={settings.meta.appSecretSet ? "Leave blank to keep current secret" : "32-character code"} autoComplete="off" required={!settings.meta.appSecretSet} /></label>
            <button disabled={pending} className="btn-brand px-3 py-1.5 text-xs">Save</button>
            <p className="text-xs text-zinc-500">{settings.lastWebhookAt ? `Last event received: ${ago(settings.lastWebhookAt)}` : "No event received yet"}</p>
            <div className="text-xs text-zinc-500"><p className="font-medium text-zinc-700 dark:text-zinc-300">Subscribe to these fields</p>
              <ul className="mt-1 list-inside list-disc"><li>WhatsApp → messages</li><li>Page → messages, feed</li><li>Instagram → messages, comments</li></ul>
            </div>
          </form>
        </div>
      </section>

      <form onSubmit={(e) => { e.preventDefault(); act(() => saveIntegrationSettings({ ...f, whatsapp: { ...f.whatsapp, rules: settings.whatsapp.rules }, automations: settings.automations }), "Integration settings saved"); }} className="space-y-6">
        <section className="card p-5">
          <h2 className="mb-3 font-semibold">WhatsApp</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label><span className="label">Country code</span><input value={f.whatsapp.defaultCountryCode} onChange={(e) => setF({ ...f, whatsapp: { ...f.whatsapp, defaultCountryCode: e.target.value } })} className="input" placeholder="91" /></label>
            <div className="flex flex-wrap items-end gap-4 pb-1 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={f.whatsapp.enabled} onChange={(e) => setF({ ...f, whatsapp: { ...f.whatsapp, enabled: e.target.checked } })} className="size-4 accent-brand-500" />WhatsApp enabled</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={f.whatsapp.autoReply} onChange={(e) => setF({ ...f, whatsapp: { ...f.whatsapp, autoReply: e.target.checked } })} className="size-4 accent-brand-500" />Auto-reply</label>
            </div>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="font-semibold">Social automation</h2>
          <p className="mb-3 text-xs text-zinc-500">Keyword rules live in the Social tab. The fallback reply answers DMs that match no rule.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.social.enabled} onChange={(e) => setF({ ...f, social: { ...f.social, enabled: e.target.checked } })} className="size-4 accent-brand-500" />Social enabled</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.social.autoReply} onChange={(e) => setF({ ...f, social: { ...f.social, autoReply: e.target.checked } })} className="size-4 accent-brand-500" />Fallback auto-reply</label>
            <label className="sm:col-span-2"><span className="label">Fallback reply</span><textarea value={f.social.defaultReply} onChange={(e) => setF({ ...f, social: { ...f.social, defaultReply: e.target.value } })} rows={2} className="input" /></label>
          </div>
        </section>

        <section className="card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div><h2 className="font-semibold">Meta Pixel & Ads</h2><p className="text-xs text-zinc-500">Purchase events use the Conversions API; campaign creation is always paused.</p></div>
            <span className={`badge ${settings.meta.capiConfigured ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"}`}>{settings.meta.capiConfigured ? "pixel ready" : "pixel not set"}</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.meta.enabled} onChange={(e) => setF({ ...f, meta: { ...f.meta, enabled: e.target.checked } })} className="size-4 accent-brand-500" />Meta tracking enabled</label>
            <label><span className="label">Pixel id</span><input value={f.meta.pixelId} onChange={(e) => setF({ ...f, meta: { ...f.meta, pixelId: e.target.value } })} className="input" placeholder="1234567890" /></label>
            <label><span className="label">Conversions API token {settings.meta.capiConfigured && <span className="text-zinc-400">(set)</span>}</span><input value={f.meta.capiToken} onChange={(e) => setF({ ...f, meta: { ...f.meta, capiToken: e.target.value } })} className="input" placeholder={settings.meta.capiConfigured ? "Leave blank to keep current token" : "CAPI token"} autoComplete="off" /></label>
            <label><span className="label">Ads token {settings.meta.adsConfigured && <span className="text-zinc-400">(set)</span>}</span><input value={f.meta.adsToken} onChange={(e) => setF({ ...f, meta: { ...f.meta, adsToken: e.target.value } })} className="input" placeholder={settings.meta.adsConfigured ? "Leave blank to keep current token" : "Marketing API token"} autoComplete="off" /></label>
            <label><span className="label">Ad account id</span><input value={f.meta.adAccountId} onChange={(e) => setF({ ...f, meta: { ...f.meta, adAccountId: e.target.value } })} className="input" placeholder="act_1234567890" /></label>
            <label><span className="label">Page id</span><input value={f.meta.pageId} onChange={(e) => setF({ ...f, meta: { ...f.meta, pageId: e.target.value } })} className="input" placeholder="Facebook Page id" /></label>
            <label><span className="label">Test event code (optional)</span><input value={f.meta.testEventCode} onChange={(e) => setF({ ...f, meta: { ...f.meta, testEventCode: e.target.value } })} className="input" placeholder="TEST12345" /></label>
          </div>
        </section>

        <button disabled={pending} className="btn-brand w-full sm:w-auto">{pending ? "Saving…" : "Save integration settings"}</button>
      </form>

      <section className="card p-5">
        <h2 className="font-semibold">Send a test WhatsApp</h2>
        <p className="mb-3 text-xs text-zinc-500">Sends immediately from your connected number and logs it in the CRM. Leave the message empty to send Meta&apos;s hello_world template (works even if the number never messaged you).</p>
        <form onSubmit={(e) => { e.preventDefault(); act(() => sendWhatsAppTest(test.phone, test.text), "Test message sent", () => setTest({ ...test, text: "" })); }} className="grid gap-3 sm:grid-cols-[180px_1fr_auto] sm:items-end">
          <label><span className="label">Phone</span><input value={test.phone} onChange={(e) => setTest({ ...test, phone: e.target.value })} className="input" placeholder="9876543210" required /></label>
          <label><span className="label">Message</span><input value={test.text} onChange={(e) => setTest({ ...test, text: e.target.value })} className="input" placeholder="Empty = hello_world template" /></label>
          <button disabled={pending} className="btn-brand px-4 py-2 text-sm"><Send className="size-4" />Send</button>
        </form>
      </section>
    </div>
  );
}
