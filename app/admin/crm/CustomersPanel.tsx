"use client";
import Link from "next/link";
import { useState } from "react";
import { Download, Flame, MessageCircle, Package, Send, Snowflake, Sparkles, Sun, Upload } from "lucide-react";
import { Modal } from "@/components/ui";
import { useApp } from "@/components/Providers";
import { sendBulkNumbersWhatsApp, sendProductCampaignWhatsApp, sendSegmentWhatsApp } from "@/lib/crm/campaign-actions";
import { sendWhatsAppToCustomer, updateCrmProfile } from "@/lib/crm/whatsapp-actions";
import { useAct } from "../_ui";
import type { CrmCustomer, CrmData, LeadTemp } from "./types";
import { LEAD_BADGE, TemplatePicker, type TemplatePick } from "./ui-utils";

export function CustomersView({ data }: { data: CrmData }) {
  const [q, setQ] = useState("");
  const [leadFilter, setLeadFilter] = useState<"all" | LeadTemp>("all");
  const [segment, setSegment] = useState("all");
  const [composer, setComposer] = useState<CrmCustomer | null>(null);
  const [text, setText] = useState("");
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [productCampOpen, setProductCampOpen] = useState(false);
  const [b, setB] = useState({ segment: "vip", message: "Hi {{first}}! A little something from {{brand}}: use code STYLE20 for 20% off your next order. {{link}}", confirm: false });
  const [bulk, setBulk] = useState({ numbers: "", message: "Hi! Check out our latest collection at {{brand}} ✨ {{link}}", confirm: false });
  const [selectedProdIds, setSelectedProdIds] = useState<string[]>(() => data.products.slice(0, 2).map((p) => p.id));
  const [prodAudience, setProdAudience] = useState<"hot" | "warm" | "cold" | "all" | "numbers">("hot");
  const [prodNumbers, setProdNumbers] = useState("");
  const [prodMsg, setProdMsg] = useState(() => {
    const first = data.products[0];
    return first ? `Hi {{first}}! ✨ New Stock Alert from {{brand}}:\n*${first.name}* now at ₹${first.price}!\nShop now: {{link}}` : "Hi {{first}}! ✨ New Stock just arrived at {{brand}}! Shop now: {{link}}";
  });
  const [prodConfirm, setProdConfirm] = useState(false);
  const [tpl, setTpl] = useState<TemplatePick>({});
  const picker = <TemplatePicker templates={data.templates} value={tpl} onChange={setTpl} />;

  const { pending, act } = useAct();
  const { toast } = useApp();

  const counts = {
    all: data.customers.length,
    hot: data.customers.filter((c) => c.leadTemp === "hot").length,
    warm: data.customers.filter((c) => c.leadTemp === "warm").length,
    cold: data.customers.filter((c) => c.leadTemp === "cold").length,
  };

  const filtered = data.customers.filter((c) => {
    if (leadFilter !== "all" && c.leadTemp !== leadFilter) return false;
    if (segment !== "all" && c.segment !== segment) return false;
    const hay = `${c.name} ${c.email ?? ""} ${c.phone ?? ""} ${c.tags.join(" ")}`.toLowerCase();
    return hay.includes(q.toLowerCase());
  });

  const exportCsv = () => {
    const rows = [["Name", "Phone", "Email", "Lead", "Segment", "Orders", "Spend", "WhatsApp Opt-in"].join(",")];
    for (const c of filtered) {
      rows.push([`"${c.name.replace(/"/g, '""')}"`, c.phone ?? "", c.email ?? "", c.leadTemp, c.segment, c.orders, c.spend, c.whatsappOptIn ? "Yes" : "No"].join(","));
    }
    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `customers-${leadFilter}.csv`; a.click();
    URL.revokeObjectURL(url);
    toast(`Exported ${filtered.length} customers`);
  };

  const applyProdSelection = (ids: string[]) => {
    setSelectedProdIds(ids);
    const picked = data.products.filter((p) => ids.includes(p.id));
    if (picked.length) {
      const list = picked.slice(0, 3).map((p) => `• *${p.name}* — ₹${p.price}`).join("\n");
      setProdMsg(`Hi {{first}}! ✨ New Stock Alert from {{brand}}:\n${list}\n\nShop now: {{link}}`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setLeadFilter("all")} className={`chip ${leadFilter === "all" ? "chip-on" : ""}`}>All ({counts.all})</button>
        <button onClick={() => setLeadFilter("hot")} className={`chip ${leadFilter === "hot" ? "bg-rose-600 text-white" : ""}`}><Flame className="size-3.5 text-rose-500" />Hot Leads ({counts.hot})</button>
        <button onClick={() => setLeadFilter("warm")} className={`chip ${leadFilter === "warm" ? "bg-amber-500 text-white" : ""}`}><Sun className="size-3.5 text-amber-500" />Warm Leads ({counts.warm})</button>
        <button onClick={() => setLeadFilter("cold")} className={`chip ${leadFilter === "cold" ? "bg-sky-600 text-white" : ""}`}><Snowflake className="size-3.5 text-sky-500" />Cold Leads ({counts.cold})</button>
      </div>

      <div className="card flex flex-wrap items-center gap-2 p-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, email or tag" className="input min-w-48 flex-1 py-1.5 text-sm" />
        <select value={segment} onChange={(e) => setSegment(e.target.value)} className="input w-auto py-1.5 text-sm" aria-label="Segment">
          <option value="all">All segments</option>
          {["new", "active", "vip", "at_risk", "churned", "never"].map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
        </select>
        <button onClick={exportCsv} className="btn-ghost px-3 py-1.5 text-xs"><Download className="size-3.5" />Export CSV</button>
        <button onClick={() => { setUploadOpen(true); setTpl({}); }} className="btn-ghost px-3 py-1.5 text-xs"><Upload className="size-3.5" />Upload Numbers</button>
        <button onClick={() => { setProductCampOpen(true); setTpl({}); }} className="btn-primary px-3 py-1.5 text-xs"><Package className="size-3.5" />New Stock Alert</button>
        <button onClick={() => { setBroadcastOpen(true); setTpl({}); }} className="btn-brand px-3 py-1.5 text-xs"><Send className="size-3.5" />Segment WhatsApp</button>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="text-left text-xs uppercase text-zinc-500">
            <tr><th className="p-3">Customer</th><th>Lead</th><th>Segment</th><th>Orders</th><th>Spend</th><th>Opt-in</th><th className="p-3" /></tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {filtered.map((c) => (
              <tr key={c.id}>
                <td className="p-3">
                  <Link href={`/admin/customers/${c.id}`} className="font-medium hover:underline">{c.name}</Link>
                  <p className="text-xs text-zinc-500">{c.phone ? `+91 ${c.phone}` : c.email ?? "No contact"}{c.noteCount ? ` · ${c.noteCount} note${c.noteCount === 1 ? "" : "s"}` : ""}</p>
                </td>
                <td>
                  <select
                    disabled={pending}
                    value={c.isManualLead ? c.leadTemp : ""}
                    onChange={(e) => act(() => updateCrmProfile(c.id, { leadTemp: e.target.value as LeadTemp | "" }), "Lead status updated")}
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold ${LEAD_BADGE[c.leadTemp].tone}`}
                    aria-label={`Lead status for ${c.name}`}
                  >
                    <option value="">Auto ({LEAD_BADGE[c.leadTemp].label})</option>
                    <option value="hot">Hot</option>
                    <option value="warm">Warm</option>
                    <option value="cold">Cold</option>
                  </select>
                </td>
                <td><span className="badge bg-zinc-100 capitalize text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">{c.segment.replace("_", " ")}</span></td>
                <td className="tabular-nums">{c.orders}</td>
                <td className="tabular-nums">₹{c.spend.toLocaleString("en-IN")}</td>
                <td>
                  <button disabled={pending} onClick={() => act(() => updateCrmProfile(c.id, { whatsappOptIn: !c.whatsappOptIn }), c.whatsappOptIn ? "WhatsApp opted out" : "WhatsApp opted in")}
                    className={`badge ${c.whatsappOptIn ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" : "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"}`}>
                    {c.whatsappOptIn ? "opted in" : "opted out"}
                  </button>
                </td>
                <td className="p-3 text-right">
                  <button disabled={pending || !c.phone} onClick={() => { setComposer(c); setText(""); setTpl({}); }} className="btn-ghost px-3 py-1 text-xs"><MessageCircle className="size-3.5" />WhatsApp</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <p className="p-6 text-center text-sm text-zinc-500">No customers match this filter.</p>}
      </div>

      <Modal open={!!composer} onClose={() => setComposer(null)} title={composer ? `WhatsApp · ${composer.name}` : "WhatsApp"}>
        <form onSubmit={(e) => { e.preventDefault(); if (!composer) return; act(() => sendWhatsAppToCustomer(composer.id, text, tpl), "Message queued", () => { setComposer(null); setText(""); }); }} className="space-y-3">
          <p className="text-xs text-zinc-500">Sends from your connected WhatsApp number. Use {"{{first}}"} or {"{{brand}}"} for personalisation.</p>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={1200} className="input" placeholder={`Hi ${composer?.name.split(" ")[0] ?? "there"}! …`} required />
          {picker}
          <button disabled={pending || !text.trim()} className="btn-brand w-full">{pending ? "Queueing…" : "Queue WhatsApp message"}</button>
        </form>
      </Modal>

      <Modal open={broadcastOpen} onClose={() => setBroadcastOpen(false)} title="WhatsApp campaign by segment" wide>
        <form onSubmit={(e) => { e.preventDefault(); act(() => sendSegmentWhatsApp({ segment: b.segment as never, message: b.message, confirm: b.confirm, ...tpl }), undefined, (r) => { setBroadcastOpen(false); toast(`Queued for ${r.sent} customers`); }); }} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label><span className="label">Segment</span><select value={b.segment} onChange={(e) => setB({ ...b, segment: e.target.value })} className="input">{["new", "active", "vip", "at_risk", "churned", "never"].map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</select></label>
            <div className="rounded-2xl bg-zinc-50 p-3 text-xs text-zinc-500 dark:bg-zinc-800/50"><Sparkles className="mb-1 size-4 text-brand-500" />Only customers with a phone number and WhatsApp opt-in receive it. Max 500 per send.</div>
          </div>
          <label><span className="label">Message</span><textarea value={b.message} onChange={(e) => setB({ ...b, message: e.target.value })} rows={4} maxLength={1200} className="input" required /></label>
          {picker}
          <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={b.confirm} onChange={(e) => setB({ ...b, confirm: e.target.checked })} className="mt-0.5" />I understand this sends a real WhatsApp message to every opted-in customer in this segment.</label>
          <button disabled={pending || !b.confirm} className="btn-brand w-full">{pending ? "Queueing…" : "Queue campaign"}</button>
        </form>
      </Modal>

      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title="Upload / Paste Phone Numbers for WhatsApp" wide>
        <form onSubmit={(e) => { e.preventDefault(); act(() => sendBulkNumbersWhatsApp({ ...bulk, ...tpl }), undefined, (r) => { setUploadOpen(false); setBulk({ ...bulk, numbers: "", confirm: false }); toast(`Queued for ${r.sent} numbers`); }); }} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="label">Phone numbers (one per line or comma separated)</span>
            <label className="btn-ghost cursor-pointer px-3 py-1 text-xs">
              <Upload className="size-3.5" />Upload CSV / TXT
              <input type="file" accept=".csv,.txt" className="hidden" onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const txt = await file.text();
                const found = txt.match(/(?:\+?91)?[6-9]\d{9}/g) ?? [];
                setBulk((prev) => ({ ...prev, numbers: [...new Set(found)].join("\n") }));
                toast(`Loaded ${new Set(found).size} phone numbers`);
              }} />
            </label>
          </div>
          <textarea value={bulk.numbers} onChange={(e) => setBulk({ ...bulk, numbers: e.target.value })} rows={4} className="input font-mono text-xs" placeholder={"9876543210\n9825012345"} required />
          <label className="block"><span className="label">Message</span><textarea value={bulk.message} onChange={(e) => setBulk({ ...bulk, message: e.target.value })} rows={4} maxLength={1500} className="input" required /></label>
          {picker}
          <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={bulk.confirm} onChange={(e) => setBulk({ ...bulk, confirm: e.target.checked })} className="mt-0.5" />I understand this sends WhatsApp messages to all listed numbers.</label>
          <button disabled={pending || !bulk.confirm} className="btn-brand w-full">{pending ? "Queueing…" : "Send to Uploaded Numbers"}</button>
        </form>
      </Modal>

      <Modal open={productCampOpen} onClose={() => setProductCampOpen(false)} title="New Stock / Selected Product WhatsApp Campaign" wide>
        <form onSubmit={(e) => { e.preventDefault(); act(() => sendProductCampaignWhatsApp({ productIds: selectedProdIds, audience: prodAudience, numbers: prodNumbers, message: prodMsg, confirm: prodConfirm, ...tpl }), undefined, (r) => { setProductCampOpen(false); setProdConfirm(false); toast(`Sent product alert to ${r.sent} recipients!`); }); }} className="space-y-3">
          <div>
            <span className="label">Select products to promote</span>
            <div className="mt-1 max-h-40 space-y-1 overflow-y-auto rounded-xl border border-zinc-200 p-2 dark:border-zinc-800">
              {data.products.slice(0, 30).map((p) => {
                const checked = selectedProdIds.includes(p.id);
                return (
                  <label key={p.id} className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1 text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                    <span className="flex items-center gap-2"><input type="checkbox" checked={checked} onChange={() => applyProdSelection(checked ? selectedProdIds.filter((x) => x !== p.id) : [...selectedProdIds, p.id])} /><b>{p.name}</b> {p.isNew && <span className="badge bg-emerald-100 text-emerald-700">New</span>}</span>
                    <span className="text-zinc-500">₹{p.price}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <label className="block"><span className="label">Target audience</span>
            <select value={prodAudience} onChange={(e) => setProdAudience(e.target.value as never)} className="input">
              <option value="hot">Hot Leads ({counts.hot})</option>
              <option value="warm">Warm Leads ({counts.warm})</option>
              <option value="cold">Cold Leads ({counts.cold})</option>
              <option value="all">All Opted-in Customers ({counts.all})</option>
              <option value="numbers">Custom / Uploaded Phone Numbers</option>
            </select>
          </label>
          {prodAudience === "numbers" && (
            <textarea value={prodNumbers} onChange={(e) => setProdNumbers(e.target.value)} rows={3} className="input font-mono text-xs" placeholder="Paste phone numbers (one per line or comma separated)" required />
          )}
          <label className="block"><span className="label">WhatsApp Message</span><textarea value={prodMsg} onChange={(e) => setProdMsg(e.target.value)} rows={4} maxLength={1500} className="input" required /></label>
          {picker}
          <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={prodConfirm} onChange={(e) => setProdConfirm(e.target.checked)} className="mt-0.5" />Confirm sending this product alert via WhatsApp.</label>
          <button disabled={pending || !prodConfirm} className="btn-brand w-full">{pending ? "Queueing…" : "Launch Product WhatsApp Alert"}</button>
        </form>
      </Modal>
    </div>
  );
}
