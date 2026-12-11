import Link from "next/link";
import { RETURN_WINDOW_DAYS } from "@/lib/pricing";
import { getBrand } from "@/lib/server-utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Terms of use" };

export default function TermsPage() {
  const b = getBrand(), who = b.legal.company || b.name;
  return (
    <article className="mx-auto max-w-3xl space-y-4 px-4 py-10 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
      <h1 className="font-display text-3xl font-bold text-zinc-900 dark:text-white">Terms of use</h1>
      <p>These terms apply when you use the {b.name} website or app and when you place an order with {who}. By creating an account or placing an order you agree to them.</p>
      <h2 className="pt-2 text-base font-semibold text-zinc-900 dark:text-white">Orders and prices</h2>
      <p>Prices are in Indian Rupees and include GST where shown. Delivery charges, discounts and the final total are shown at checkout before you pay. An order is confirmed when you receive an order reference. We may cancel an order if an item is out of stock or a price was shown in error; any amount paid is then refunded.</p>
      <h2 className="pt-2 text-base font-semibold text-zinc-900 dark:text-white">Delivery</h2>
      <p>Delivery times shown at checkout are estimates. You can follow your order on the <Link href="/track" className="underline">Track order</Link> page or in your account.</p>
      <h2 className="pt-2 text-base font-semibold text-zinc-900 dark:text-white">Returns and exchanges</h2>
      <p>You can request a return or exchange from your order page within {RETURN_WINDOW_DAYS} days of delivery. Items must be unused, with tags attached. Approved refunds go back to the original payment method.</p>
      <h2 className="pt-2 text-base font-semibold text-zinc-900 dark:text-white">Coupons, coins and memberships</h2>
      <p>Coupons, reward coins and membership benefits have the conditions shown with them, cannot be exchanged for cash and may be withdrawn if misused.</p>
      <h2 className="pt-2 text-base font-semibold text-zinc-900 dark:text-white">Your account</h2>
      <p>Keep your login details private. We may block accounts used for fraud or abuse. Reviews you post must be honest and about products you bought.</p>
      <h2 className="pt-2 text-base font-semibold text-zinc-900 dark:text-white">Contact</h2>
      <p>Questions? Use <Link href="/account/support" className="underline">Support</Link>{b.contact.email && <> or write to <a href={`mailto:${b.contact.email}`} className="underline">{b.contact.email}</a></>}.{b.legal.address && <> {who}, {b.legal.address}.</>}</p>
      <p>See also our <Link href="/privacy" className="underline">Privacy policy</Link>.</p>
    </article>
  );
}
