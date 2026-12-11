"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, ExternalLink } from "lucide-react";
import { useApp } from "@/components/Providers";
import { claimSocial } from "@/lib/actions";
import type { SocialLink } from "@/lib/types";

const COLORS: Record<string, string> = { instagram: "from-pink-500 via-red-500 to-amber-400", facebook: "from-blue-600 to-blue-500", youtube: "from-red-600 to-red-500", x: "from-zinc-900 to-zinc-700", twitter: "from-sky-500 to-sky-400", whatsapp: "from-emerald-500 to-emerald-400" };

const isIg = (l: SocialLink) => /instagram\.com/i.test(l.url);

export default function SocialFollow({ links, coins, claimed, handle: saved = "" }: { links: SocialLink[]; coins: number; claimed: string[]; handle?: string }) {
  const { toast } = useApp();
  const router = useRouter();
  const [done, setDone] = useState(claimed);
  const [handle, setHandle] = useState(saved);
  const askIg = links.some((l) => isIg(l) && !claimed.includes(l.id));
  const follow = async (l: SocialLink) => {
    if (isIg(l) && !done.includes(l.id) && !handle.trim()) return toast("Enter your Instagram username first", "err");
    window.open(l.url, "_blank", "noopener,noreferrer");
    if (done.includes(l.id)) return;
    const r = await claimSocial(l.id, isIg(l) ? handle : undefined);
    if (!r.ok) return toast(r.error, "err");
    setDone((x) => [...x, l.id]);
    if (r.data) { toast(`+${r.data} coins — thanks for following on ${l.label}!`); router.refresh(); }
  };
  return (
    <section className="card p-5">
      <h2 className="font-semibold">Follow us, earn coins 📲</h2>
      <p className="mb-4 text-sm text-zinc-500">Get {coins} coins for each platform you follow — new drops, offers and styling tips first.</p>
      {askIg && (
        <label className="mb-4 block max-w-xs"><span className="label">Your Instagram username</span>
          <input value={handle} onChange={(e) => setHandle(e.target.value)} className="input" placeholder="@yourname" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={60} />
          <span className="mt-1 block text-xs text-zinc-500">So we can say thanks. We check follows by hand.</span>
        </label>
      )}
      <div className="grid gap-2 sm:grid-cols-3">
        {links.map((l) => {
          const got = done.includes(l.id);
          return (
            <button key={l.id} onClick={() => follow(l)} className={`flex items-center justify-between gap-2 rounded-xl bg-gradient-to-r px-4 py-3 text-left text-sm font-semibold text-white transition hover:opacity-90 ${COLORS[l.id] ?? "from-violet-600 to-fuchsia-600"}`}>
              <span>{l.label}</span>
              <span className="flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-xs">{got ? <><Check className="size-3" />Followed</> : <>+{coins} 🪙 <ExternalLink className="size-3" /></>}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
