import Link from "next/link";
import { db } from "@/lib/db";
import { DELIVERY, RETURN_WINDOW_DAYS } from "@/lib/pricing";
import { DEFAULT_DELIVERY } from "@/lib/retention-core";
import { getBrand } from "@/lib/server-utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Returns, refunds & shipping" };

const H2 = ({ children }: { children: React.ReactNode }) => <h2 className="pt-2 text-base font-semibold text-zinc-900 dark:text-white">{children}</h2>;

export default function ReturnsPage() {
  const b = getBrand(), s = db().delivery ?? DEFAULT_DELIVERY;
  return (
    <article className="mx-auto max-w-3xl space-y-4 px-4 py-10 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
      <h1 className="font-display text-3xl font-bold text-zinc-900 dark:text-white">Returns, refunds &amp; shipping</h1>
      <H2>Shipping</H2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Standard delivery: ₹{s.standardFee}, usually {DELIVERY.standard.days[0]}–{DELIVERY.standard.days[1]} days.{s.freeAbove > 0 && <> Free on orders of ₹{s.freeAbove} or more.</>}</li>
        <li>Express delivery: ₹{s.expressFee}, usually {DELIVERY.express.days[0]}–{DELIVERY.express.days[1]} days, in cities where it is offered.</li>
        <li>Cash on Delivery is available on eligible addresses for orders up to ₹10,000. Checkout shows what your address supports.</li>
        <li>You can follow every order on the <Link href="/track" className="underline">Track order</Link> page or in your account.</li>
      </ul>
      <H2>Returns and exchanges</H2>
      <p>You can ask for a return or a size exchange within {RETURN_WINDOW_DAYS} days of delivery from <Link href="/account/orders" className="underline">My orders</Link>. Items must be unused, unwashed and have their original tags.</p>
      <H2>Refunds</H2>
      <p>Once the returned item reaches us and passes a quality check, we refund the amount you paid, usually within 7 working days. Online payments go back to the original payment method; Cash on Delivery orders are refunded to your bank account or UPI ID.</p>
      <H2>Cancellations</H2>
      <p>You can cancel an order from <Link href="/account/orders" className="underline">My orders</Link> until it is shipped.</p>
      <p>Questions? <Link href="/contact" className="underline">Contact {b.name}</Link>.</p>
    </article>
  );
}
