// Admin JSON API for the Flutter app's admin panel. Reads mirror app/admin pages; writes call the same admin server
// actions as the website (each one checks requireUser("admin") itself). GETs check the admin role here.
import * as AA from "@/lib/admin-actions";
import { badRequestSource, json, readJson, runAction } from "@/lib/app-api";
import * as AX from "@/lib/admin-extra-actions";
import { currentUser } from "@/lib/auth";
import { saveBanners, saveBrand } from "@/lib/brand-admin";
import { FONT_PRESETS } from "@/lib/brand";
import { db } from "@/lib/db";
import { flashActive, unitPrice } from "@/lib/pricing";
import { activePlan, lifetimeSpend, tierOf } from "@/lib/retention-core";
import * as RA from "@/lib/retention-admin";
import { analyticsData } from "@/app/admin/analytics/data";
import { crmData } from "@/app/admin/crm/data";
import { databaseData } from "@/app/admin/database/data";
import { deliveryData } from "@/app/admin/delivery/data";
import { membershipData } from "@/app/admin/membership/data";
import { retentionData } from "@/app/admin/retention/data";
import * as CRM_CAMPAIGN from "@/lib/crm/campaign-actions";
import * as CRM_META from "@/lib/crm/meta-actions";
import * as CRM_SETTINGS from "@/lib/crm/settings-actions";
import * as CRM_SOCIAL from "@/lib/crm/social-actions";
import * as CRM_WHATSAPP from "@/lib/crm/whatsapp-actions";
import { getCategories, STATUS_LABEL } from "@/lib/server-utils";
import { ALL_SIZES, ART_KINDS, FLOW, type Order } from "@/lib/types";

export const dynamic = "force-dynamic";

class Denied extends Error {}

const counted = (o: Order) => o.status !== "cancelled" && o.status !== "returned";
const orderView = (o: Order, names: Map<string, string>) => ({
  ...o, statusLabel: STATUS_LABEL[o.status], customer: names.get(o.userId) ?? "Customer",
});

const GETS: Record<string, (q: URLSearchParams) => unknown> = {
  dashboard() {
    const d = db(), now = Date.now(), day = 86_400_000;
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    const ok = d.orders.filter(counted);
    const sales = ok.reduce((s, o) => s + o.totals.total, 0);
    const rev = (from: number, to: number) => ok.filter((o) => o.createdAt >= from && o.createdAt < to).reduce((s, o) => s + o.totals.total, 0);
    const last14 = rev(now - 14 * day, now + 1), prev14 = rev(now - 28 * day, now - 14 * day);
    const days = Array.from({ length: 14 }, (_, i) => {
      const start = new Date(midnight.getTime() - (13 - i) * day).getTime();
      const os = ok.filter((o) => o.createdAt >= start && o.createdAt < start + day);
      return { day: start, revenue: os.reduce((s, o) => s + o.totals.total, 0), orders: os.length };
    });
    const top = new Map<string, { name: string; image: string; revenue: number; qty: number }>();
    for (const o of ok) for (const it of o.items) {
      const t = top.get(it.productId) ?? { name: it.name, image: it.image, revenue: 0, qty: 0 };
      t.revenue += it.price * it.qty; t.qty += it.qty; top.set(it.productId, t);
    }
    const names = new Map(d.users.map((u) => [u.id, u.name]));
    return {
      sales, orders: d.orders.length, toPack: d.orders.filter((o) => o.status === "placed").length,
      activeUsers: d.users.filter((u) => (u.lastActiveAt ?? 0) > now - 30 * day).length, users: d.users.length,
      aov: ok.length ? Math.round(sales / ok.length) : 0, growth: prev14 ? Math.round(((last14 - prev14) / prev14) * 100) : null,
      today: {
        orders: d.orders.filter((o) => o.createdAt >= midnight.getTime()).length,
        revenue: ok.filter((o) => o.createdAt >= midnight.getTime()).reduce((s, o) => s + o.totals.total, 0),
        returns: d.orders.filter((o) => ["return_requested", "exchange_requested"].includes(o.status)).length,
      },
      days,
      byStatus: Object.entries(STATUS_LABEL).map(([k, label]) => ({ status: k, label, count: d.orders.filter((o) => o.status === k).length })).filter((x) => x.count),
      lowStock: d.products.filter((p) => p.active).flatMap((p) => p.variants.filter((v) => v.stock <= 3).map((v) => ({ productId: p.id, name: p.name, image: p.colors.find((c) => c.name === v.color)?.images[0] ?? p.colors[0]?.images[0], sku: v.sku, color: v.color, size: v.size, stock: v.stock })))
        .sort((a, b) => a.stock - b.stock).slice(0, 20),
      recent: [...d.orders].sort((a, b) => b.createdAt - a.createdAt).slice(0, 8).map((o) => orderView(o, names)),
      top: [...top.entries()].map(([id, t]) => ({ id, ...t })).sort((a, b) => b.revenue - a.revenue).slice(0, 5),
    };
  },

  orders(q) {
    const d = db(), tab = q.get("status") ?? "", text = (q.get("q") ?? "").trim().toLowerCase();
    const groups: Record<string, string[]> = {
      placed: ["placed"], packed: ["packed"], shipped: ["shipped", "out_for_delivery"], delivered: ["delivered", "exchanged"],
      returns: ["return_requested", "exchange_requested", "returned", "return_rejected"], cancelled: ["cancelled"],
    };
    const names = new Map(d.users.map((u) => [u.id, u.name]));
    const riders = d.users.filter((u) => u.role === "delivery" && !u.blocked).map((u) => ({ id: u.id, name: u.name, city: u.city ?? "" }));
    const list = d.orders
      .filter((o) => !tab || groups[tab]?.includes(o.status))
      .filter((o) => !text || o.ref.toLowerCase().includes(text) || (names.get(o.userId) ?? "").toLowerCase().includes(text) || o.address.phone.includes(text))
      .sort((a, b) => b.createdAt - a.createdAt).slice(0, 100)
      .map((o) => ({ ...orderView(o, names), riderName: o.deliveryPartnerId ? names.get(o.deliveryPartnerId) : null }));
    return { orders: list, riders, flow: FLOW, labels: STATUS_LABEL };
  },

  products(q) {
    const d = db(), text = (q.get("q") ?? "").trim().toLowerCase(), cat = q.get("category") ?? "", status = q.get("status") ?? "";
    const words = text.split(/\s+/).filter(Boolean);
    return {
      categories: getCategories(),
      products: d.products
        .filter((p) => words.every((w) => `${p.name} ${p.brand} ${p.subcategory} ${p.id}`.toLowerCase().includes(w)))
        .filter((p) => !cat || p.category === cat)
        .filter((p) => !status || (status === "active" ? p.active : status === "archived" ? !p.active
          : status === "low" ? p.variants.some((v) => v.stock <= 3) : status === "out" ? p.variants.every((v) => v.stock === 0) : true))
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((p) => ({
          id: p.id, slug: p.slug, name: p.name, brand: p.brand, category: p.category, image: p.colors[0]?.images[0], price: unitPrice(p), mrp: p.mrp,
          flash: flashActive(p) ? p.flashSale : null, stock: p.variants.reduce((s, v) => s + v.stock, 0), low: p.variants.filter((v) => v.stock <= 3).length,
          sold: p.sold, active: p.active, colors: p.colors.length, sizes: p.sizes,
        })),
    };
  },

  /** Raw product for the editor ("new" = blank form) plus the option lists the form needs. */
  product(q) {
    const id = q.get("id");
    const p = id && id !== "new" ? db().products.find((x) => x.id === id) : null;
    if (id && id !== "new" && !p) throw new Error("Product not found");
    return { product: p, categories: getCategories(), kinds: ART_KINDS, sizes: ALL_SIZES };
  },

  customers(q) {
    const d = db(), text = (q.get("q") ?? "").trim().toLowerCase(), role = q.get("role") ?? "";
    // Group orders once (instead of scanning every order for every customer).
    const byUser = new Map<string, Order[]>();
    for (const o of d.orders) (byUser.get(o.userId) ?? byUser.set(o.userId, []).get(o.userId)!).push(o);
    return d.users
      .filter((u) => !role || (role === "blocked" ? u.blocked : u.role === role))
      .filter((u) => !text || `${u.name} ${u.email ?? ""} ${u.phone ?? ""}`.toLowerCase().includes(text))
      .sort((a, b) => b.createdAt - a.createdAt).slice(0, 200)
      .map((u) => {
        const mine = byUser.get(u.id) ?? [];
        const spend = mine.filter(counted).reduce((s, o) => s + o.totals.total, 0);
        return {
          id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, blocked: u.blocked, createdAt: u.createdAt, lastActiveAt: u.lastActiveAt,
          orders: mine.length, spend, coins: u.coins ?? 0,
          tier: u.role === "customer" ? tierOf(lifetimeSpend(d, u.id), d.retention.tiers).tier.name : null,
        };
      });
  },

  customer(q) {
    const d = db(), u = d.users.find((x) => x.id === q.get("id"));
    if (!u) throw new Error("Customer not found");
    const mine = d.orders.filter((o) => o.userId === u.id).sort((a, b) => b.createdAt - a.createdAt);
    const ok = mine.filter((o) => o.status !== "cancelled");
    const spend = lifetimeSpend(d, u.id);
    const names = new Map(d.users.map((x) => [x.id, x.name]));
    return {
      user: {
        id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, blocked: u.blocked, createdAt: u.createdAt, lastActiveAt: u.lastActiveAt,
        coins: u.coins ?? 0, dob: u.dob, city: u.city, addresses: u.addresses, member: activePlan(d, u)?.name ?? null,
        crm: u.crm ? { ...u.crm, notes: (u.crm.notes ?? []).slice(0, 5) } : null,
      },
      tier: tierOf(spend, d.retention.tiers).tier,
      stats: {
        orders: ok.length, spend, aov: ok.length ? Math.round(ok.reduce((s, o) => s + o.totals.total, 0) / ok.length) : 0,
        returns: mine.filter((o) => ["returned", "return_requested", "exchange_requested", "exchanged"].includes(o.status)).length,
        first: ok.at(-1)?.createdAt ?? null, last: ok[0]?.createdAt ?? null,
      },
      orders: mine.slice(0, 25).map((o) => orderView(o, names)),
      ledger: d.coinLedger.filter((e) => e.userId === u.id).sort((a, b) => b.at - a.at).slice(0, 20),
    };
  },

  offers() {
    const d = db();
    return {
      coupons: [...d.coupons].sort((a, b) => Number(b.active) - Number(a.active)).map((c) => ({ ...c, userIds: undefined, personal: !!c.userIds?.length })),
      flash: d.products.filter((p) => flashActive(p)).map((p) => ({ id: p.id, name: p.name, image: p.colors[0]?.images[0], percent: p.flashSale!.percent, endsAt: p.flashSale!.endsAt })),
      products: d.products.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name, image: p.colors[0]?.images[0], price: p.price })),
      campaigns: d.campaigns.slice(0, 20),
    };
  },

  tickets(q) {
    const d = db(), status = q.get("status") ?? "open";
    const names = new Map(d.users.map((u) => [u.id, u.name]));
    return d.tickets.filter((t) => !status || t.status === status).sort((a, b) => (b.messages.at(-1)?.at ?? b.createdAt) - (a.messages.at(-1)?.at ?? a.createdAt))
      .map((t) => ({ ...t, customer: names.get(t.userId) ?? "Customer" }));
  },

  categories() {
    const ps = db().products;
    return getCategories().map((c) => ({ ...c, count: ps.filter((p) => p.category === c.slug).length, fallback: ps.find((p) => p.category === c.slug)?.colors[0]?.images[0] }));
  },

  banners() {
    return { banners: db().banners, kinds: ART_KINDS, categories: getCategories() };
  },

  brand() {
    return { brand: db().brand, fonts: Object.fromEntries(Object.entries(FONT_PRESETS).map(([k, v]) => [k, v.label])) };
  },

  retention: () => retentionData(),
  membership: () => membershipData(),
  analytics: (q) => analyticsData(q),
  database: () => databaseData(),
  delivery: () => deliveryData(),
  crm: () => crmData(),

  riders() {
    const d = db();
    return d.users.filter((u) => u.role === "delivery").map((u) => ({
      id: u.id, name: u.name, email: u.email, phone: u.phone, city: u.city ?? "", blocked: u.blocked,
      active: d.orders.filter((o) => o.deliveryPartnerId === u.id && ["placed", "packed", "shipped", "out_for_delivery"].includes(o.status)).length,
      delivered: d.orders.filter((o) => o.deliveryPartnerId === u.id && o.status === "delivered").length,
    }));
  },
};

/**
 * The website's admin forms post multipart FormData (a JSON "data" field plus image files). The app sends
 * { fields: {name: value}, files: {name: [dataUrl, ...]} } and we rebuild the same FormData here.
 */
function toForm(input: { fields?: Record<string, string>; files?: Record<string, string[]> }) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(input?.fields ?? {})) fd.set(k, String(v));
  for (const [k, list] of Object.entries(input?.files ?? {})) {
    for (const [i, url] of (Array.isArray(list) ? list : []).slice(0, 10).entries()) {
      const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/.exec(String(url));
      if (m) fd.append(k, new File([Buffer.from(m[2], "base64")], `${k}-${i}.${m[1].split("/")[1]}`, { type: m[1] }));
    }
  }
  return fd;
}
type FormInput = Parameters<typeof toForm>[0];

const POSTS = {
  saveProduct: (i: FormInput) => AA.saveProduct(toForm(i)),
  saveCategories: (i: FormInput) => AA.saveCategories(toForm(i)),
  saveBanners: (i: FormInput) => saveBanners(toForm(i)),
  saveBrand: (i: FormInput) => saveBrand(toForm(i)),
  deleteProduct: AA.deleteProduct, updateStock: AA.updateStock, updateOrder: AA.updateOrder, resolveReturn: AA.resolveReturn,
  addTrackingCheckpoint: AA.addTrackingCheckpoint, setUserBlocked: AA.setUserBlocked, setUserRole: AA.setUserRole,
  adminReplyTicket: AA.adminReplyTicket, saveCoupon: AA.saveCoupon, setCouponActive: AA.setCouponActive, deleteCoupon: AA.deleteCoupon,
  createFlashSale: AA.createFlashSale, endFlashSale: AA.endFlashSale, sendCampaign: AA.sendCampaign,
  adjustCoins: RA.adjustCoins, sendPersonalCoupon: AX.sendPersonalCoupon, createDeliveryPartner: AX.createDeliveryPartner, setRiderCity: AX.setRiderCity,
  bulkImportProducts: AA.bulkImportProducts,
  saveMembership: AX.saveMembership, extendMembership: AX.extendMembership, cancelMembership: AX.cancelMembership,
  saveDeliverySettings: AX.saveDeliverySettings,
  saveRetentionSettings: RA.saveRetentionSettings, sendSegmentOffer: RA.sendSegmentOffer, remindAbandonedCarts: RA.remindAbandonedCarts,
  ...CRM_CAMPAIGN, ...CRM_META, ...CRM_SETTINGS, ...CRM_WHATSAPP,
  ...CRM_SOCIAL, uploadPostMedia: (i: FormInput) => CRM_SOCIAL.uploadPostMedia(toForm(i)),
} as Record<string, (...args: never[]) => Promise<unknown>>;

async function admin() {
  const u = await currentUser();
  if (!u || u.role !== "admin") throw new Denied();
}

export async function GET(req: Request, { params }: { params: Promise<{ fn: string }> }) {
  const name = (await params).fn;
  const fn = Object.hasOwn(GETS, name) ? GETS[name] : undefined;
  if (!fn) return json({ ok: false, error: "Unknown endpoint" }, 404);
  try {
    await admin();
    return json({ ok: true, data: await fn(new URL(req.url).searchParams) });
  } catch (e) {
    if (e instanceof Denied) return json({ ok: false, error: "Admins only" }, 403);
    if (e instanceof Error && /not found/i.test(e.message)) return json({ ok: false, error: e.message }, 404);
    console.error(e);
    return json({ ok: false, error: "Something went wrong" }, 500);
  }
}

// Product photos arrive as base64 (several colours × up to 10 photos), so admins get a larger cap.
const MAX_BODY = 40 * 1024 * 1024;

export async function POST(req: Request, { params }: { params: Promise<{ fn: string }> }) {
  const name = (await params).fn;
  const fn = Object.hasOwn(POSTS, name) ? POSTS[name] : undefined;
  if (!fn) return json({ ok: false, error: "Unknown endpoint" }, 404);
  const blocked = badRequestSource(req);
  if (blocked) return blocked;
  // Check the role before reading a large body (each action re-checks admin itself too).
  try {
    await admin();
  } catch {
    return json({ ok: false, error: "Admins only" }, 403);
  }
  const body = await readJson(req, MAX_BODY);
  if (body === "too_large") return json({ ok: false, error: "Request is too large" }, 413);
  if (!body) return json({ ok: false, error: "Invalid request" }, 400);
  return runAction(fn as (...a: unknown[]) => Promise<unknown>, body);
}
