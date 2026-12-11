// JSON API for the Flutter mobile app. Reads mirror the storefront pages; writes call the same server actions the
// website uses (same validation, pricing and stock rules). Session = the same th_session cookie, kept by the app.
import * as A from "@/lib/actions";
import { addTrackingCheckpoint, claimDeliveryOrder, deliveryUpdate } from "@/lib/admin-actions";
import { currentUser, publicUser } from "@/lib/auth";
import { cardData, personalRails, queryProducts, SORTS, type Filters } from "@/lib/catalog";
import { db } from "@/lib/db";
import { flashActive, pctOff, RETURN_WINDOW_DAYS, unitPrice } from "@/lib/pricing";
import { activePlan, features, lifetimeSpend, tierOf } from "@/lib/retention-core";
import { chartFor, KID_AGE, recommendSize } from "@/lib/sizes";
import { FLOW, type User } from "@/lib/types";
import { getBrand, getCategories, STATUS_LABEL } from "@/lib/server-utils";

export const dynamic = "force-dynamic";

import { badRequestSource, json, readJson, runAction } from "@/lib/app-api";

const GETS: Record<string, (q: URLSearchParams) => unknown> = {
  /** Everything the app needs to theme and build its home screen. */
  async config() {
    const d = db(), b = getBrand(), user = await currentUser();
    const ps = d.products.filter((p) => p.active);
    const top = (fn: (a: (typeof ps)[number], b: (typeof ps)[number]) => number, n = 10) => [...ps].sort(fn).slice(0, n).map(cardData);
    const personal = user ? personalRails(user.id) : null;
    const rails = [
      personal?.forYou.length && { title: "Picked for you", sort: "popular", items: personal.forYou },
      { title: "Flash sale", sort: "popular", sale: "flash", items: ps.filter((p) => flashActive(p)).slice(0, 10).map(cardData) },
      { title: "New arrivals", sort: "new", items: top((a, b) => b.createdAt - a.createdAt) },
      { title: "Trending now", sort: "popular", items: top((a, b) => b.sold - a.sold) },
      { title: "Top rated", sort: "rating", items: top((a, b) => b.rating - a.rating) },
      personal?.buyAgain.length && { title: "Buy again", sort: "popular", items: personal.buyAgain },
    ].filter((r) => r && r.items.length);
    return {
      brand: {
        name: b.name, shortName: b.shortName, tagline: b.tagline, description: b.description, logo: b.logo, icon: b.icon,
        primary: b.primary, font: b.font, defaultTheme: b.defaultTheme, announcement: b.announcement.enabled ? b.announcement.text : "",
        contact: b.contact, coinName: b.coinName, membershipName: b.membershipName, legal: b.legal,
      },
      membership: !!d.retention.membership?.enabled && d.retention.membership.plans.some((p) => p.active),
      features: features(d),
      categories: getCategories(true).map((c) => ({ ...c, image: c.image ?? ps.find((p) => p.category === c.slug)?.colors[0]?.images[0], count: ps.filter((p) => p.category === c.slug).length })).filter((c) => c.count),
      banners: d.banners.filter((x) => x.active !== false),
      rails,
      sorts: SORTS,
      freeAbove: d.delivery?.freeAbove ?? 0,
      returnDays: RETURN_WINDOW_DAYS,
      user: user && { ...publicUser(user), coins: user.coins ?? 0, member: activePlan(d, user)?.name ?? null },
      version: Date.now(),
    };
  },

  products(q) {
    return queryProducts(Object.fromEntries(q) as Filters);
  },

  async product(q) {
    const d = db(), p = d.products.find((x) => x.slug === q.get("slug") && x.active);
    const user = await currentUser();
    if (!p) throw new NotFound("Product not found");
    p.views++;
    const price = unitPrice(p);
    const others = d.products.filter((x) => x.active && x.id !== p.id);
    return {
      product: {
        id: p.id, slug: p.slug, name: p.name, brand: p.brand, category: p.category, subcategory: p.subcategory, fabric: p.fabric,
        description: p.description, details: p.details, price, mrp: p.mrp, off: pctOff(p.mrp, price), rating: p.rating, ratingCount: p.ratingCount,
        colors: p.colors, sizes: p.sizes, variants: p.variants.map((v) => ({ ...v, price: v.price ? unitPrice(p, v) : undefined })),
        flashEndsAt: flashActive(p) ? p.flashSale!.endsAt : null, video: p.video,
      },
      sizeChart: chartFor(p.kind, p.category === "kids", p.sizes),
      kidAge: KID_AGE,
      recommended: user?.measurements ? recommendSize(p.kind, user.measurements, p.category === "kids", p.sizes) : null,
      canReview: !!user,
      waitlist: d.retention.backInStock.enabled,
      reviews: d.reviews.filter((r) => r.productId === p.id).sort((a, b) => b.createdAt - a.createdAt).slice(0, 30),
      similar: others.filter((x) => x.category === p.category).sort((a, b) => Math.abs(unitPrice(a) - price) - Math.abs(unitPrice(b) - price)).slice(0, 10).map(cardData),
    };
  },

  async me() {
    const u = await currentUser();
    if (!u) return { user: null };
    const d = db();
    return {
      user: {
        ...publicUser(u), coins: u.coins ?? 0, referralCode: u.referralCode, member: activePlan(d, u)?.name ?? null, measurements: u.measurements,
        dob: u.dob ?? "", anniversary: u.anniversary ?? "", specialEvent: u.specialEvent ?? null, hasPassword: !!u.passwordHash,
      },
      addresses: u.addresses,
    };
  },

  async orders() {
    const u = await currentUser();
    if (!u) throw new Unauthorized();
    const d = db();
    return d.orders.filter((o) => o.userId === u.id).sort((a, b) => b.createdAt - a.createdAt).map((o) => {
      const deliveredAt = [...o.timeline].reverse().find((t) => t.status === "delivered")?.at;
      const rider = o.deliveryPartnerId && ["shipped", "out_for_delivery"].includes(o.status) ? d.users.find((x) => x.id === o.deliveryPartnerId) : undefined;
      // Sizes offered for an exchange: every size of the products in the order.
      const sizes = [...new Set(o.items.flatMap((i) => d.products.find((p) => p.id === i.productId)?.sizes ?? []))];
      return {
        ...o, statusLabel: STATUS_LABEL[o.status], deliveryPartnerId: undefined,
        returnable: o.status === "delivered" && !!deliveredAt && Date.now() - deliveredAt < RETURN_WINDOW_DAYS * 86_400_000,
        rider: rider ? { name: rider.name, phone: rider.phone } : null, exchangeSizes: sizes, flow: FLOW,
      };
    });
  },

  /** Public order tracking by order ref or tracking code (same as the website's /track). */
  track(q) {
    const code = (q.get("q") ?? "").trim().toLowerCase();
    const o = code ? db().orders.find((x) => x.ref.toLowerCase() === code || (x.trackingCode ?? "").toLowerCase() === code) : undefined;
    if (!o) throw new NotFound("No order found for this code");
    const rider = o.deliveryPartnerId ? db().users.find((u) => u.id === o.deliveryPartnerId) : undefined;
    return {
      ref: o.ref, trackingCode: o.trackingCode, courierName: o.courierName || "Store Delivery", trackingUrl: o.trackingUrl, city: o.address.city,
      status: o.status, statusLabel: STATUS_LABEL[o.status], eta: o.eta, timeline: o.timeline, trackingLogs: o.trackingLogs ?? [], flow: FLOW,
      labels: STATUS_LABEL, rider: rider && ["shipped", "out_for_delivery"].includes(o.status) ? rider.name : null,
    };
  },

  async rewards() {
    const u = await need();
    const d = db(), r = d.retention;
    const spend = lifetimeSpend(d, u.id);
    const { tier, next } = tierOf(spend, r.tiers);
    const invited = d.users.filter((x) => x.referredBy === u.id);
    return {
      coins: u.coins ?? 0, loyalty: r.loyalty, spend, tier, next, tiers: r.tiers,
      ledger: d.coinLedger.filter((e) => e.userId === u.id).sort((a, b) => b.at - a.at).slice(0, 50),
      referral: r.referral.enabled && u.referralCode ? { ...r.referral, code: u.referralCode, joined: invited.length, rewarded: invited.filter((x) => x.referralRewarded).length } : null,
      coupons: d.coupons.filter((c) => c.active && c.userIds?.includes(u.id) && (!c.expiresAt || c.expiresAt > Date.now()) && !d.orders.some((o) => o.userId === u.id && o.couponCode === c.code && o.status !== "cancelled"))
        .map((c) => ({ code: c.code, description: c.description, expiresAt: c.expiresAt })),
      social: r.social?.enabled ? { coins: r.social.coins, links: r.social.links, claimed: u.socialClaimed ?? [] } : null,
    };
  },

  async membership() {
    const u = await currentUser();
    const d = db(), cfg = d.retention.membership;
    const mine = activePlan(d, u);
    return {
      enabled: !!cfg?.enabled, plans: (cfg?.plans ?? []).filter((p) => p.active),
      current: mine && u?.membership ? { planId: mine.id, name: mine.name, expiresAt: u.membership.expiresAt } : null,
      program: `${d.brand!.name} ${d.brand!.membershipName}`.trim(), signedIn: !!u,
    };
  },

  async tickets() {
    const u = await need();
    const d = db();
    return {
      tickets: d.tickets.filter((t) => t.userId === u.id).sort((a, b) => b.createdAt - a.createdAt),
      orderRefs: d.orders.filter((o) => o.userId === u.id).sort((a, b) => b.createdAt - a.createdAt).slice(0, 10).map((o) => o.ref),
    };
  },

  /** Delivery partner's run: assigned orders, open orders to claim, and today's totals (website /delivery). */
  async deliveries() {
    const me = await need();
    if (me.role !== "delivery") throw new Unauthorized();
    const d = db();
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const mine = d.orders.filter((o) => o.deliveryPartnerId === me.id);
    const rank = (s: string) => (s === "out_for_delivery" ? 0 : s === "shipped" ? 1 : s === "packed" ? 2 : 3);
    const active = mine.filter((o) => ["placed", "packed", "shipped", "out_for_delivery"].includes(o.status)).sort((a, b) => rank(a.status) - rank(b.status) || a.eta - b.eta);
    const doneToday = mine.filter((o) => o.status === "delivered" && (o.timeline.findLast((t) => t.status === "delivered")?.at ?? 0) >= today.getTime());
    const names = new Map(d.users.map((x) => [x.id, x.name]));
    const view = (o: (typeof mine)[number]) => ({
      id: o.id, ref: o.ref, trackingCode: o.trackingCode, status: o.status, statusLabel: STATUS_LABEL[o.status], eta: o.eta, address: o.address,
      customer: names.get(o.userId) ?? "Customer", items: o.items.map((i) => ({ name: i.name, size: i.size, color: i.color, qty: i.qty, image: i.image })),
      total: o.totals.total, codDue: o.payment.method === "cod" && o.payment.status === "pending", speed: o.deliverySpeed, logs: (o.trackingLogs ?? []).slice(-3).reverse(),
    });
    return {
      name: me.name, city: me.city ?? "",
      stats: {
        pickup: active.filter((o) => ["placed", "packed"].includes(o.status)).length,
        road: active.filter((o) => ["shipped", "out_for_delivery"].includes(o.status)).length,
        doneToday: doneToday.length,
        codDue: active.filter((o) => o.payment.method === "cod" && o.payment.status === "pending").reduce((s, o) => s + o.totals.total, 0),
        codCollected: doneToday.filter((o) => o.payment.method === "cod").reduce((s, o) => s + o.totals.total, 0),
      },
      active: active.map(view),
      available: d.orders.filter((o) => !o.deliveryPartnerId && ["packed", "shipped"].includes(o.status) && (!me.city || o.address.city.trim().toLowerCase() === me.city.trim().toLowerCase()))
        .sort((a, b) => a.eta - b.eta).slice(0, 10).map(view),
    };
  },
};

async function need(): Promise<User> {
  const u = await currentUser();
  if (!u) throw new Unauthorized();
  return u;
}

/** Reviews arrive as JSON from the app (photos as base64 data URLs) and become the FormData the website action expects. */
async function review(input: { productId?: string; rating?: number; title?: string; body?: string; photos?: string[] }) {
  const fd = new FormData();
  fd.set("productId", String(input?.productId ?? ""));
  fd.set("rating", String(input?.rating ?? ""));
  fd.set("title", String(input?.title ?? ""));
  fd.set("body", String(input?.body ?? ""));
  for (const [i, url] of (Array.isArray(input?.photos) ? input.photos : []).slice(0, 4).entries()) {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(String(url));
    if (m) fd.append("photos", new File([Buffer.from(m[2], "base64")], `photo${i}.${m[1].split("/")[1]}`, { type: m[1] }));
  }
  return A.addReview(fd);
}

// Shopper actions plus the delivery-partner ones; store-admin actions stay web-only.
const POSTS = {
  login: A.login, register: A.register, logout: A.logout, sendOtp: A.sendOtp, verifyOtp: A.verifyOtp,
  updateProfile: A.updateProfile, saveAddress: A.saveAddress, deleteAddress: A.deleteAddress, changePassword: A.changePassword,
  suggest: A.suggest, productsByIds: A.productsByIds, quote: A.quote, placeOrder: A.placeOrder, cancelOrder: A.cancelOrder,
  requestReturn: A.requestReturn, createTicket: A.createTicket, myNotifications: A.myNotifications, joinWaitlist: A.joinWaitlist,
  syncCart: A.syncCart, savedCart: A.savedCart, markNotificationsRead: A.markNotificationsRead, replyTicket: A.replyTicket,
  buyMembership: A.buyMembership, claimSocial: A.claimSocial, addReview: review, deleteAccount: A.deleteAccount,
  // Delivery partner actions (each checks the "delivery" role itself).
  deliveryUpdate, claimDeliveryOrder, addTrackingCheckpoint,
} as Record<string, (...args: unknown[]) => Promise<unknown>>;

class NotFound extends Error {}
class Unauthorized extends Error {}

export async function GET(req: Request, { params }: { params: Promise<{ fn: string }> }) {
  const name = (await params).fn;
  const fn = Object.hasOwn(GETS, name) ? GETS[name] : undefined;
  if (!fn) return json({ ok: false, error: "Unknown endpoint" }, 404);
  try {
    return json({ ok: true, data: await fn(new URL(req.url).searchParams) });
  } catch (e) {
    if (e instanceof NotFound) return json({ ok: false, error: e.message }, 404);
    if (e instanceof Unauthorized) return json({ ok: false, error: "Please log in to continue" }, 401);
    console.error(e);
    return json({ ok: false, error: "Something went wrong" }, 500);
  }
}

// Biggest legit body: a review with 4 phone photos as base64.
const MAX_BODY = 12 * 1024 * 1024;

export async function POST(req: Request, { params }: { params: Promise<{ fn: string }> }) {
  const name = (await params).fn;
  const fn = Object.hasOwn(POSTS, name) ? POSTS[name] : undefined;
  if (!fn) return json({ ok: false, error: "Unknown endpoint" }, 404);
  const blocked = badRequestSource(req);
  if (blocked) return blocked;
  const body = await readJson(req, MAX_BODY);
  if (body === "too_large") return json({ ok: false, error: "Request is too large" }, 413);
  if (!body) return json({ ok: false, error: "Invalid request" }, 400);
  return runAction(fn, body);
}
