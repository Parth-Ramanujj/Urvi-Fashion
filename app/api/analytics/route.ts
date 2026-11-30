import { currentUser } from "@/lib/auth";
import { mutate } from "@/lib/db";
import { recordActivity, str } from "@/lib/server-utils";
import type { AnalyticsEvent, AnalyticsKind } from "@/lib/types";

const KINDS = new Set<AnalyticsKind>([
  "page_view",
  "product_view",
  "add_to_cart",
  "remove_from_cart",
  "wishlist_add",
  "wishlist_remove",
  "search",
  "checkout_start",
  "coupon_apply",
]);

// Every event used to take the global write lock. Buffer and flush in one write instead, capped so a flood can't grow memory.
type Pending = Omit<AnalyticsEvent, "id" | "at"> & { at: number };
const FLUSH_MS = 5000, MAX_BUFFER = 500;
const g = globalThis as unknown as { __analyticsBuf?: Pending[]; __analyticsTimer?: ReturnType<typeof setTimeout> };

function flush() {
  g.__analyticsTimer = undefined;
  const batch = g.__analyticsBuf ?? [];
  g.__analyticsBuf = [];
  if (!batch.length) return;
  void mutate((d) => {
    for (const { at, ...e } of batch) {
      recordActivity(d, e);
      d.analytics![0].at = at; // keep the time the shopper did it, not the flush time
    }
  }).catch((e) => console.error("[analytics] flush failed", e));
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || !KINDS.has(body.kind as AnalyticsKind)) return new Response(null, { status: 204 });
    const u = await currentUser();
    const kind = body.kind as AnalyticsKind;
    // Skip admin page views so store owner navigation doesn't skew shopper analytics.
    if (kind === "page_view" && u?.role === "admin" && str(body.meta, 120).startsWith("/admin")) {
      return new Response(null, { status: 204 });
    }
    const buf = (g.__analyticsBuf ??= []);
    if (buf.length < MAX_BUFFER) {
      buf.push({
        kind,
        userId: u?.id,
        userName: u?.name ?? "Guest",
        productId: str(body.productId, 30) || undefined,
        productName: str(body.productName, 120) || undefined,
        slug: str(body.slug, 120) || undefined,
        meta: str(body.meta, 120) || undefined,
        at: Date.now(),
      });
    }
    g.__analyticsTimer ??= setTimeout(flush, FLUSH_MS);
  } catch {
    // Analytics must never break the user's shopping flow
  }
  return new Response(null, { status: 204 });
}
