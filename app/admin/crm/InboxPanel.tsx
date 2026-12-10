"use client";
import { useState } from "react";
import { Camera, MessageCircle, ThumbsUp } from "lucide-react";
import { Modal } from "@/components/ui";
import { useApp } from "@/components/Providers";
import { broadcastSocialMessages, replySocialMessage } from "@/lib/crm/social-actions";
import { sendWhatsAppChat } from "@/lib/crm/whatsapp-actions";
import { useAct } from "../_ui";
import type { CrmData } from "./types";
import { ago } from "./ui-utils";

type Channel = "whatsapp" | "instagram" | "facebook";

/** One inbox for every channel; pass channel to show a single platform (Social section). */
export function InboxView({ data, channel }: { data: CrmData; channel?: Channel }) {
  const [channelFilter, setChannelFilter] = useState<"all" | Channel>(channel ?? "all");
  const [q, setQ] = useState("");
  const [wa, setWa] = useState<{ to: string; name: string } | null>(null);
  const [social, setSocial] = useState<{ accountId?: string; threadId: string; platform: "instagram" | "facebook"; name: string } | null>(null);
  const [text, setText] = useState("");
  const { pending, act } = useAct();
  const { toast } = useApp();

  const unified = [
    ...data.conversations.map((c) => ({
      key: `wa-${c.id}`,
      channel: "whatsapp" as const,
      name: c.contactName || `+${c.phone}`,
      preview: c.lastMessage || "—",
      to: c.phone,
      accountId: "",
      threadId: "",
      unread: c.unread,
      updatedAt: c.updatedAt,
    })),
    ...data.threads.map((t) => ({
      key: `soc-${t.platform}-${t.threadId}`,
      channel: t.platform,
      name: t.name || t.threadId,
      preview: t.lastMessage || "—",
      to: "",
      accountId: t.accountId ?? "",
      threadId: t.threadId,
      unread: t.unread,
      updatedAt: t.updatedAt,
    })),
  ].filter((item) => {
    if (channelFilter !== "all" && item.channel !== channelFilter) return false;
    if (q.trim() && !`${item.name} ${item.preview}`.toLowerCase().includes(q.trim().toLowerCase())) return false;
    return true;
  }).sort((a, b) => b.updatedAt - a.updatedAt);

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center justify-between gap-2 p-3">
        <div className="flex flex-wrap gap-1.5">
          {!channel && (["all", "whatsapp", "instagram", "facebook"] as const).map((ch) => (
            <button key={ch} onClick={() => setChannelFilter(ch)} className={`chip capitalize ${channelFilter === ch ? "chip-on" : ""}`}>
              {ch === "all" ? `All (${data.conversations.length + data.threads.length})` : ch}
            </button>
          ))}
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search chats…" className="input w-full py-1.5 text-sm sm:w-64" />
      </div>

      <section className="card overflow-hidden">
        {unified.length === 0 ? (
          <p className="p-8 text-center text-sm text-zinc-500">No chats here yet. They appear as soon as a customer writes to you.</p>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {unified.map((item) => {
              const Icon = item.channel === "whatsapp" ? MessageCircle : item.channel === "facebook" ? ThumbsUp : Camera;
              const badgeTone = item.channel === "whatsapp" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300" : item.channel === "facebook" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300" : "bg-pink-100 text-pink-700 dark:bg-pink-900/40 dark:text-pink-300";
              return (
                <li key={item.key} className="flex items-center gap-3 p-3.5">
                  <span className={`grid size-9 shrink-0 place-items-center rounded-full ${badgeTone}`}><Icon className="size-4" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2"><p className="truncate text-sm font-medium">{item.name}</p><span className="badge bg-zinc-100 text-[10px] capitalize text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">{item.channel}</span>{item.unread > 0 && <span className="badge bg-brand-500 text-[10px] text-white">{item.unread} new</span>}</div>
                    <p className="truncate text-xs text-zinc-500">{item.preview} · {ago(item.updatedAt)}</p>
                  </div>
                  {item.channel === "whatsapp" ? (
                    <button disabled={!item.to} onClick={() => { setWa({ to: item.to, name: item.name }); setText(""); }} className="btn-ghost px-3 py-1.5 text-xs">Reply</button>
                  ) : (
                    <button disabled={!item.threadId} onClick={() => { setSocial({ accountId: item.accountId || undefined, threadId: item.threadId, platform: item.channel, name: item.name }); setText(""); }} className="btn-ghost px-3 py-1.5 text-xs">Reply</button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="border-t border-zinc-100 p-3 text-xs text-zinc-500 dark:border-zinc-800">Replies only work within 24 hours of the customer’s last message (Meta rule).</p>
      </section>

      <Modal open={!!wa} onClose={() => setWa(null)} title={`WhatsApp · ${wa?.name ?? ""}`}>
        <form onSubmit={(e) => { e.preventDefault(); if (!wa) return; act(() => sendWhatsAppChat(wa.to, text), "Message sent", () => { setWa(null); setText(""); }); }} className="space-y-3">
          <p className="text-xs text-zinc-500">To: +{wa?.to}</p>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} className="input" required placeholder="Write a reply…" />
          <button disabled={pending || !text.trim()} className="btn-brand w-full">{pending ? "Sending…" : "Send WhatsApp"}</button>
        </form>
      </Modal>

      <Modal open={!!social} onClose={() => setSocial(null)} title={`${social?.platform === "facebook" ? "Facebook" : "Instagram"} · ${social?.name ?? ""}`}>
        <form onSubmit={(e) => { e.preventDefault(); if (!social) return; act(() => replySocialMessage({ ...social, text }), "Reply sent", () => { setSocial(null); setText(""); }); }} className="space-y-3">
          <p className="text-xs text-zinc-500">Replying inside Meta’s 24-hour messaging window.</p>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} className="input" required placeholder="Write a reply…" />
          <button disabled={pending || !text.trim()} className="btn-brand w-full">{pending ? "Sending…" : "Send reply"}</button>
        </form>
      </Modal>

      {channel !== "whatsapp" && (
        <div className="card p-4">
          <h2 className="mb-1 font-semibold">Broadcast to social inbox</h2>
          <p className="mb-3 text-xs text-zinc-500">Messages everyone who wrote to you on Instagram or Facebook in the last 24 hours (Meta rule).</p>
          <BroadcastForm only={channel} onDone={(n) => toast(n)} />
        </div>
      )}
    </div>
  );
}

function BroadcastForm({ onDone, only }: { onDone: (msg: string) => void; only?: "instagram" | "facebook" }) {
  const { pending, act } = useAct();
  const [platform, setPlatform] = useState<"instagram" | "facebook">(only ?? "instagram");
  const [text, setText] = useState("");
  const [confirm, setConfirm] = useState(false);
  return (
    <form onSubmit={(e) => { e.preventDefault(); act(() => broadcastSocialMessages({ platform, text, confirm }), undefined, (r) => { setText(""); setConfirm(false); onDone(`Broadcast: ${r.sent} sent · ${r.failed} failed`); }); }} className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {!only && <select value={platform} onChange={(e) => setPlatform(e.target.value as "instagram" | "facebook")} aria-label="Platform" className="input w-auto py-1.5 text-sm"><option value="instagram">Instagram</option><option value="facebook">Facebook</option></select>}
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder="Diwali offer: 20% off today only!" className="input min-w-48 flex-1 py-1.5 text-sm" required />
        <button disabled={pending || !confirm} className="btn-brand px-3 py-1.5 text-xs">Broadcast</button>
      </div>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />I understand this messages every eligible social contact.</label>
    </form>
  );
}
