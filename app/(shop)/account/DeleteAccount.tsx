"use client";
import { useTransition } from "react";
import { Trash2 } from "lucide-react";
import { useApp } from "@/components/Providers";
import { deleteAccount } from "@/lib/actions";

export default function DeleteAccount() {
  const { toast } = useApp();
  const [pending, start] = useTransition();
  const submit = (fd: FormData) => start(async () => {
    const r = await deleteAccount({ confirm: String(fd.get("confirm") ?? "") });
    if (!r.ok) return toast(r.error, "err");
    window.location.assign("/"); // full reload: the session is gone
  });
  return (
    <form action={submit} className="card mt-6 space-y-3 border-red-200 p-5 dark:border-red-900/50">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-red-700 dark:text-red-400"><Trash2 className="size-5" />Delete my account</h2>
      <p className="text-sm text-zinc-500">This removes your name, email, mobile number, addresses, password, coins and saved details, and signs you out for good. Past orders stay in our records only as required for tax and returns.</p>
      <label className="block max-w-xs"><span className="label">Type DELETE to confirm</span><input name="confirm" required autoComplete="off" pattern="[Dd][Ee][Ll][Ee][Tt][Ee]" className="input" /></label>
      <button disabled={pending} className="btn rounded-full bg-red-600 px-5 py-2.5 text-white hover:bg-red-700">{pending ? "Deleting…" : "Delete my account"}</button>
    </form>
  );
}
