// Retention rules shared by every write path: coins, tiers, referrals and back-in-stock alerts.
// Pure functions over the DB object (no I/O) so they can run inside mutate().
import { randomBytes } from "node:crypto";
import { DEFAULT_BRAND } from "./brand.ts";
import { buildGirlsCatalog, DEFAULT_CATEGORIES, LEGACY_CATEGORIES } from "./girls-catalog.ts";
import { mergeIntegrationDefaults, queueAutomation, storeUrl } from "./automation-core.ts";
import type { DB, DeliverySettings, MembershipPlan, Order, RetentionSettings, Tier, User } from "./types";

export const DEFAULT_DELIVERY: DeliverySettings = {
  restrictToCities: false, freeAbove: 999, standardFee: 49, expressFee: 149,
  cities: [
    { id: "ahmedabad", name: "Ahmedabad", active: true, standardFee: 29, expressFee: 79, standardDays: [1, 2], expressDays: [0, 1], express: true, cod: true },
    { id: "mumbai", name: "Mumbai", active: true, standardFee: 49, expressFee: 99, standardDays: [2, 4], expressDays: [1, 1], express: true, cod: true },
    { id: "bengaluru", name: "Bengaluru", active: true, standardFee: 49, expressFee: 129, standardDays: [3, 5], expressDays: [1, 2], express: true, cod: true },
    { id: "delhi", name: "Delhi", active: true, standardFee: 49, expressFee: 129, standardDays: [3, 5], expressDays: [1, 2], express: true, cod: false },
  ],
};

export const DEFAULT_RETENTION: RetentionSettings = {
  loyalty: { enabled: true, earnPer100: 5, maxRedeemPct: 20, welcomeCoins: 50 },
  tiers: [
    { name: "Bronze", minSpend: 0, multiplier: 1, color: "#b4793f" },
    { name: "Silver", minSpend: 10000, multiplier: 1.25, color: "#8e9aa6" },
    { name: "Gold", minSpend: 25000, multiplier: 1.5, color: "#d4a032" },
    { name: "Platinum", minSpend: 50000, multiplier: 2, color: "#5b6b8c" },
  ],
  referral: { enabled: true, referrerCoins: 100, refereeCoins: 100, rewardType: "coupon" },
  membership: {
    enabled: true,
    plans: [
      { id: "plus-m", name: "Plus Monthly", price: 99, days: 30, discountPct: 5, freeDelivery: true, coinMultiplier: 1.5, color: "#7c3aed", active: true, tagline: "Try the perks for a month" },
      { id: "plus-y", name: "Plus Yearly", price: 799, days: 365, discountPct: 10, freeDelivery: true, coinMultiplier: 2, color: "#d4a032", active: true, tagline: "Best value, save 33%" },
    ],
  },
  birthday: { enabled: true, type: "percent", value: 20, validDays: 30 },
  social: {
    enabled: true, coins: 25,
    links: [
      { id: "instagram", label: "Instagram", url: "https://instagram.com/" },
      { id: "facebook", label: "Facebook", url: "https://facebook.com/" },
      { id: "youtube", label: "YouTube", url: "https://youtube.com/" },
    ],
  },
  backInStock: { enabled: true },
  abandonedCart: { enabled: true, afterHours: 2 },
  segments: { atRiskDays: 30, churnDays: 60, vipOrders: 3 },
};

const id = () => randomBytes(9).toString("base64url");
export const newReferralCode = (name: string) => `${(name.replace(/[^a-z]/gi, "").slice(0, 5) || "TH").toUpperCase()}${randomBytes(2).toString("hex").toUpperCase()}`;

const HERO_BANNERS = [
  { id: "festive", eyebrow: "The Festive Edit", title: "Festive wear for\nlittle stars", subtitle: "Hand-embroidered plazo, sharara and Afghani sets in jewel tones — ready for every celebration.", cta: "Shop festive", href: "/shop?category=ethnic-sets", from: "#f4f1ec", to: "#efe7dc", image: "/products/banner-festive.webp", badge: "Up to 40% off" },
  { id: "lehenga", eyebrow: "Lehenga Choli", title: "Made to twirl", subtitle: "Flared, floral and wedding-ready lehengas for girls 2–12 years.", cta: "Shop lehengas", href: "/shop?category=lehenga-choli", from: "#f4f1ec", to: "#f1e6e3", image: "/products/banner-lehenga.webp" },
  { id: "coords", eyebrow: "New: Co-ord Sets", title: "Smart sets,\neasy days", subtitle: "Peplum blazers, denim sets and shirt-plazo pairs that need no styling.", cta: "Shop co-ords", href: "/shop?category=co-ord-sets", from: "#f4f1ec", to: "#e9e8e3", image: "/products/banner-coords.webp" },
];

const DEMO_EMAILS = new Set(["demo@threadly.dev", "rider@threadly.dev", "rider2@threadly.dev"]);
const DEMO_COUPONS = new Set(["STYLE20", "FLAT500", "MONSOON15"]);

/**
 * One-time launch cleanup: removes only what the demo seed created (example.com shoppers, demo/rider logins, their
 * orders/reviews/coins, drawn-art products, demo coupons) and blanks placeholder business details. The admin login stays.
 */
export function removeDemoData(d: DB) {
  const users = new Set(d.users.filter((u) => u.email?.endsWith("@example.com") || DEMO_EMAILS.has(u.email ?? "")).map((u) => u.id));
  const products = new Set(d.products.filter((p) => p.colors.some((c) => c.images.some((i) => i.startsWith("art:")))).map((p) => p.id));
  const mine = <T extends { userId?: string | null }>(xs: T[] | undefined) => (xs ?? []).filter((x) => !x.userId || !users.has(x.userId));
  d.users = d.users.filter((u) => !users.has(u.id));
  d.orders = mine(d.orders);
  d.reviews = mine(d.reviews).filter((r) => !products.has(r.productId));
  d.coinLedger = mine(d.coinLedger);
  d.waitlist = mine(d.waitlist).filter((w) => !products.has(w.productId));
  d.memberships = mine(d.memberships);
  d.notifications = mine(d.notifications);
  d.tickets = mine(d.tickets);
  d.analytics = mine(d.analytics);
  d.products = d.products.filter((p) => !products.has(p.id));
  d.coupons = d.coupons.filter((c) => !DEMO_COUPONS.has(c.code));
  for (const u of d.users) if (u.referredBy && users.has(u.referredBy)) delete u.referredBy;
  if (d.brand) {
    d.brand.showDemoLogins = false;
    // placeholder details from the demo brand must never reach invoices or the footer
    const D = DEFAULT_BRAND;
    if (d.brand.contact.email === D.contact.email) d.brand.contact = { email: "", phone: "", whatsapp: "", address: "" };
    if (d.brand.legal.gstin === D.legal.gstin) d.brand.legal = { ...d.brand.legal, company: "", gstin: "", address: "" };
  }
}

/** Backfill fields for data created before retention existed. Returns true if anything changed. */
export function migrate(d: DB) {
  let changed = false;
  if (!d.retention) { d.retention = structuredClone(DEFAULT_RETENTION); changed = true; }
  if (!d.coinLedger) { d.coinLedger = []; changed = true; }
  if (!d.waitlist) { d.waitlist = []; changed = true; }
  if (!d.delivery) { d.delivery = structuredClone(DEFAULT_DELIVERY); changed = true; }
  if (!d.memberships) { d.memberships = []; changed = true; }
  if (!d.integrationMessages) { d.integrationMessages = []; changed = true; }
  for (const k of ["socialAudit", "socialLeads", "igDaily", "igMedia", "waConsents"] as const) if (!d[k]) { d[k] = []; changed = true; }
  if (!d.integrations) { d.integrations = mergeIntegrationDefaults(undefined); changed = true; }
  else {
    const merged = mergeIntegrationDefaults(d.integrations);
    if (JSON.stringify(merged) !== JSON.stringify(d.integrations)) { d.integrations = merged; changed = true; }
  }
  if (!d.categories) {
    // One-time switch to the real girls' wear catalog: demo products with generated art are hidden (not deleted).
    d.categories = [...structuredClone(DEFAULT_CATEGORIES), ...LEGACY_CATEGORIES];
    for (const p of d.products) if (p.colors.some((c) => c.images.some((i) => i.startsWith("art:")))) p.active = false;
    const have = new Set(d.products.map((p) => p.id));
    d.products.unshift(...buildGirlsCatalog().filter((p) => !have.has(p.id)));
    d.banners = HERO_BANNERS.map((b) => ({ ...b, art: { kind: "dress", hex: "#f4f1ec" }, active: true }));
    changed = true;
  }
  if (!d.brand) { d.brand = structuredClone(DEFAULT_BRAND); changed = true; }
  else for (const k of Object.keys(DEFAULT_BRAND) as (keyof typeof DEFAULT_BRAND)[]) if (d.brand[k] === undefined) { (d.brand as unknown as Record<string, unknown>)[k] = structuredClone(DEFAULT_BRAND[k]); changed = true; }
  if (d.version < 2) { removeDemoData(d); d.version = 2; changed = true; }
  if (d.version < 3) {
    // add the "worn by a model" photo next to each catalog cutout, unless the admin already changed that colour's photos
    for (const p of d.products) if (p.id.startsWith("gw-")) for (const c of p.colors)
      if (c.images.length === 1 && /^\/products\/[\w-]+\.webp$/.test(c.images[0]) && !c.images[0].endsWith("-model.webp")) c.images.push(c.images[0].replace(".webp", "-model.webp"));
    d.version = 3; changed = true;
  }
  if (d.version < 5) {
    // show only the worn-by-model photo, for colours still holding the original catalog pair (admin edits are kept)
    const base = (i: string) => i.replace("-model.webp", ".webp");
    for (const p of d.products) if (p.id.startsWith("gw-")) for (const c of p.colors)
      if (c.images.length && c.images.every((i) => /^\/products\/[\w-]+\.webp$/.test(i) && base(i) === base(c.images[0]))) c.images = [base(c.images[0]).replace(".webp", "-model.webp")];
    for (const c of d.categories ?? []) {
      const worn = c.image?.replace(".webp", "-model.webp");
      if (worn && DEFAULT_CATEGORIES.some((x) => x.image === worn)) c.image = worn;
    }
    d.version = 5; changed = true;
  }
  for (const k of ["membership", "birthday", "social"] as const) if (!d.retention[k]) { (d.retention as unknown as Record<string, unknown>)[k] = structuredClone(DEFAULT_RETENTION[k]); changed = true; }
  if (!d.retention.referral.rewardType) { d.retention.referral.rewardType = "coins"; changed = true; }
  for (const u of d.users) {
    if (u.coins === undefined) { u.coins = 0; changed = true; }
    if (!u.referralCode) { u.referralCode = newReferralCode(u.name); changed = true; }
    if (!u.crm) { u.crm = { whatsappOptIn: true }; changed = true; }
  }
  return changed;
}

const COUNTED = new Set(["delivered", "return_requested", "exchange_requested", "exchanged", "return_rejected"]);
export const lifetimeSpend = (d: DB, userId: string) => d.orders.filter((o) => o.userId === userId && COUNTED.has(o.status)).reduce((s, o) => s + o.totals.total, 0);
/** lifetimeSpend for every shopper in one pass over orders: use this in lists instead of calling lifetimeSpend per row. */
export function spendByUser(d: DB) {
  const m = new Map<string, number>();
  for (const o of d.orders) if (COUNTED.has(o.status)) m.set(o.userId, (m.get(o.userId) ?? 0) + o.totals.total);
  return m;
}

export function tierOf(spend: number, tiers: Tier[]) {
  const sorted = [...tiers].sort((a, b) => a.minSpend - b.minSpend);
  const i = sorted.reduce((k, t, j) => (spend >= t.minSpend ? j : k), 0);
  return { tier: sorted[i], next: sorted[i + 1] as Tier | undefined };
}

export function creditCoins(d: DB, u: User, amount: number, reason: string, orderId?: string) {
  const amt = Math.round(amount);
  if (!amt) return 0;
  const applied = Math.max(-(u.coins ?? 0), amt); // balance never goes negative
  u.coins = (u.coins ?? 0) + applied;
  d.coinLedger.push({ id: id(), userId: u.id, amount: applied, reason, orderId, at: Date.now() });
  return applied;
}

/** Coins a user may spend on a basket worth `amount` (after coupon). 1 coin = ₹1. */
export const maxRedeemable = (r: RetentionSettings, balance: number, amount: number) =>
  r.loyalty.enabled ? Math.max(0, Math.min(balance, Math.floor((amount * r.loyalty.maxRedeemPct) / 100))) : 0;

const note = (d: DB, userId: string, title: string, body: string, href: string) =>
  d.notifications.push({ id: id(), userId, title, body, href, createdAt: Date.now(), readBy: [] });

/** Earn coins on delivery (tier multiplier) and pay out the referrer on the referee's first delivered order. */
export function onDelivered(d: DB, o: Order) {
  const u = d.users.find((x) => x.id === o.userId);
  if (!u) return;
  const r = d.retention;
  if (r.loyalty.enabled && !o.coinsEarned) {
    const { tier } = tierOf(lifetimeSpend(d, u.id) - o.totals.total, r.tiers);
    const base = o.totals.total - o.totals.delivery - o.totals.tax;
    const plan = activePlan(d, u);
    const earned = Math.floor((base / 100) * r.loyalty.earnPer100 * tier.multiplier * (plan?.coinMultiplier ?? 1));
    if (earned > 0) {
      o.coinsEarned = creditCoins(d, u, earned, `Earned on order ${o.ref}${tier.multiplier > 1 ? ` (${tier.name} ${tier.multiplier}×)` : ""}`, o.id);
      note(d, u.id, `+${earned} coins earned 🪙`, `Thanks for shopping! Use them on your next order.`, "/account/rewards");
    }
  }
  if (r.referral.enabled && u.referredBy && !u.referralRewarded) {
    const ref = d.users.find((x) => x.id === u.referredBy);
    u.referralRewarded = true;
    if (ref && !ref.blocked) {
      const first = u.name.split(" ")[0];
      if (r.referral.rewardType === "coupon") {
        const code = personalCoupon(d, [ref.id], { type: "flat", value: r.referral.referrerCoins, days: 60, description: `Referral reward: ₹${r.referral.referrerCoins} off for inviting ${first}`, prefix: "REF" });
        note(d, ref.id, `You earned a ₹${r.referral.referrerCoins} coupon 🎉`, `${first} just received their first order. Use code ${code} on your next order.`, "/account/rewards");
      } else {
        creditCoins(d, ref, r.referral.referrerCoins, `Referral reward — ${u.name} placed their first order`);
        note(d, ref.id, `You earned ${r.referral.referrerCoins} referral coins 🎉`, `${first} just received their first order.`, "/account/rewards");
      }
    }
  }
}

/** Cancel refunds spent coins; a completed return also takes back the coins that order earned. */
export function onReversed(d: DB, o: Order, status: "cancelled" | "returned") {
  const u = d.users.find((x) => x.id === o.userId);
  if (!u) return;
  if (o.coinsUsed) { creditCoins(d, u, o.coinsUsed, `Refund of coins used on ${o.ref}`, o.id); o.coinsUsed = 0; }
  if (status === "returned" && o.coinsEarned) { creditCoins(d, u, -o.coinsEarned, `Reversed — order ${o.ref} returned`, o.id); o.coinsEarned = 0; }
}

/** Notify everyone waiting on a variant that is back in stock. Runs after every write, so any restock path triggers it. */
export function processWaitlist(d: DB) {
  if (!d.retention?.backInStock.enabled || !d.waitlist?.length) return;
  for (const w of d.waitlist) {
    if (w.notifiedAt) continue;
    const p = d.products.find((x) => x.id === w.productId);
    const v = p?.variants.find((x) => x.color === w.color && x.size === w.size);
    if (!p || !p.active || !v || v.stock <= 0) continue;
    w.notifiedAt = Date.now();
    const href = `/product/${p.slug}?color=${encodeURIComponent(w.color)}`;
    note(d, w.userId, "Back in stock! 🔔", `${p.name} (${w.color}, ${w.size}) is available again — grab it before it sells out.`, href);
    const u = d.users.find((x) => x.id === w.userId);
    queueAutomation(d, "back_in_stock", u, { product: p.name, color: w.color, size: w.size, link: storeUrl(href) });
  }
}

/** Personal one-time coupon locked to the given customers. Returns the code. */
export function personalCoupon(d: DB, userIds: string[], o: { type: "percent" | "flat"; value: number; days: number; description: string; prefix: string; minOrder?: number; maxDiscount?: number }) {
  let code: string;
  do code = `${o.prefix}-${randomBytes(3).toString("hex").toUpperCase()}`; while (d.coupons.some((c) => c.code === code));
  d.coupons.unshift({ code, description: o.description, type: o.type, value: o.value, minOrder: o.minOrder ?? 0, maxDiscount: o.maxDiscount, expiresAt: Date.now() + o.days * 86_400_000, active: true, used: 0, userIds, onePerUser: true });
  return code;
}

/** The member plan a user currently enjoys (membership enabled and unexpired). */
export function activePlan(d: DB, u: Pick<User, "membership"> | null | undefined): MembershipPlan | undefined {
  const m = u?.membership;
  if (!m || m.expiresAt < Date.now() || !d.retention.membership?.enabled) return undefined;
  return d.retention.membership.plans.find((p) => p.id === m.planId);
}

/** Yearly birthday reward, granted when the shopper is active in their birthday month. Returns true if granted. */
export function grantBirthday(d: DB, u: User) {
  const b = d.retention.birthday;
  if (!b?.enabled || !u.dob || u.role !== "customer") return false;
  const now = new Date();
  if (Number(u.dob.slice(5, 7)) !== now.getMonth() + 1 || u.birthdayRewardYear === now.getFullYear()) return false;
  u.birthdayRewardYear = now.getFullYear();
  const first = u.name.split(" ")[0];
  const off = b.type === "percent" ? `${b.value}% off` : `₹${b.value} off`;
  const code = personalCoupon(d, [u.id], { type: b.type, value: b.value, days: b.validDays, description: `Happy birthday, ${first}! ${off}`, prefix: "BDAY", maxDiscount: b.type === "percent" ? 2000 : undefined });
  note(d, u.id, `Happy birthday, ${first}! 🎂`, `Here is ${off} as our gift. Use code ${code} within ${b.validDays} days.`, "/shop");
  return true;
}

/** Which shopper-facing programs the admin has switched on; screens hide links/cards for anything off. */
export function features(d: DB) {
  const r = d.retention;
  const f = { coins: r.loyalty.enabled, referral: r.referral.enabled, social: !!r.social?.enabled && !!r.social.links.length, backInStock: r.backInStock.enabled, birthday: !!r.birthday?.enabled,
    membership: !!r.membership?.enabled && r.membership.plans.some((p) => p.active) };
  return { ...f, rewards: f.coins || f.referral || f.social, onlinePay: envSwitch("ONLINE_PAYMENTS"), otp: envSwitch("OTP_LOGIN") };
}

/**
 * Stubs that must not reach real customers: online payment (simulated, no gateway) and phone OTP (no SMS provider).
 * On in development (demo keeps working), off in production unless the env var is "true" (the fallback to the old behaviour).
 */
export const envSwitch = (name: "ONLINE_PAYMENTS" | "OTP_LOGIN") => {
  const v = process.env[name]?.trim().toLowerCase();
  return v ? v === "true" : process.env.NODE_ENV !== "production";
};
export type Features = ReturnType<typeof features>;
