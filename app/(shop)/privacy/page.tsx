import Link from "next/link";
import { getBrand } from "@/lib/server-utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Privacy policy" };

export default function PrivacyPage() {
  const b = getBrand(), who = b.legal.company || b.name;
  return (
    <article className="mx-auto max-w-3xl space-y-4 px-4 py-10 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
      <h1 className="font-display text-3xl font-bold text-zinc-900 dark:text-white">Privacy policy</h1>
      <p>This explains what {who} collects when you use the {b.name} website or app, and why.</p>
      <h2 className="pt-2 text-base font-semibold text-zinc-900 dark:text-white">What we collect</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Account details: name, email, mobile number and, if you add them, date of birth, city and body measurements for size suggestions.</li>
        <li>Delivery addresses, orders, returns, reviews and support messages.</li>
        <li>Messages you send us on WhatsApp, Instagram or Facebook, so we can reply.</li>
        <li>Basic usage data such as pages and products viewed, to improve the store.</li>
      </ul>
      <h2 className="pt-2 text-base font-semibold text-zinc-900 dark:text-white">How we use it</h2>
      <p>To process and deliver orders, handle returns, answer questions, run rewards and memberships, and send order updates. We send offers only where you have agreed, and you can opt out at any time (reply STOP on WhatsApp).</p>
      <h2 className="pt-2 text-base font-semibold text-zinc-900 dark:text-white">Cookies and storage</h2>
      <p>We use a login cookie to keep you signed in. Your cart and wishlist are saved on your device. If enabled, analytics and advertising tools (such as Google Analytics or the Meta Pixel) may set their own cookies to measure visits and purchases.</p>
      <h2 className="pt-2 text-base font-semibold text-zinc-900 dark:text-white">Who we share it with</h2>
      <p>Only with services that help us run the store: delivery partners (name, address, phone), payment providers, hosting and image storage, and messaging platforms when you contact us there. We do not sell your data. We never store full card numbers.</p>
      <h2 className="pt-2 text-base font-semibold text-zinc-900 dark:text-white">Your choices</h2>
      <p>You can update your profile and addresses in <Link href="/account" className="underline">your account</Link>, and ask us to delete your account and data through <Link href="/account/support" className="underline">Support</Link>{b.contact.email && <> or <a href={`mailto:${b.contact.email}`} className="underline">{b.contact.email}</a></>}. We keep order records as long as tax law requires.</p>
      <p>See also our <Link href="/terms" className="underline">Terms of use</Link>.</p>
    </article>
  );
}
