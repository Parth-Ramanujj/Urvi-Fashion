// Quick assert-based checks for money & sizing logic: `npm run check`
import assert from "node:assert/strict";
import { computeTotals, couponDiscount, unitPrice } from "../lib/pricing.ts";
import { recommendSize } from "../lib/sizes.ts";
import { DEFAULT_DELIVERY, DEFAULT_RETENTION as R, lifetimeSpend, maxRedeemable, migrate, spendByUser, tierOf } from "../lib/retention-core.ts";
import { deliveryFor } from "../lib/delivery.ts";
import { brandCss, isCoord, isGa4, isPin, palette, verificationCodeOf } from "../lib/brand.ts";
import { appSecretProof, asciiDigits, hashPassword, verifyPassword, verifyPasswordAsync } from "../lib/crypto.ts";
import { applyAdminReset, buildBlankSeed, buildSeed } from "../lib/seed.ts";
import { diff, fromSnapshot, snapshotOf, toRows, writePlan } from "../lib/store-diff.ts";
import { change, dashboardStats, startOfDay } from "../app/admin/dashboard.ts";
import { toCsv } from "../lib/csv.ts";
import { backoffMs, buildReport, classifyComment, engagementRate, fitCaption, insightsStale, isSensitive, metricsFor, needsPartnershipLabel, nextSlot, outboundGate, parseEvents, retryable, unverifiedNumbers, usagePct, wantsHuman, wantsStop } from "../lib/ig-core.ts";
import { gujaratiTerms, gujlishTerms, shopSearchTerms } from "../lib/local-terms.ts";
import { DEFAULT_AUTO_REPLY_RULES, ensureIntegrations, mergeIntegrationDefaults, matchAutoReply, phoneDigits, queueAutomation, queueMessage, renderTemplate, matchSocialRule, templateRef, whatsappChatId } from "../lib/automation-core.ts";

const lines = [{ price: 500, mrp: 1000, qty: 2 }];
let t = computeTotals(lines, "standard");
assert.deepEqual(t, { mrp: 2000, discount: 1000, coupon: 0, member: 0, coins: 0, delivery: 0, tax: 50, total: 1050 }); // ≥ ₹999 → free standard
t = computeTotals([{ price: 400, mrp: 800, qty: 1 }], "standard");
assert.equal(t.delivery, 49); assert.equal(t.total, 400 + 49 + 20);
assert.equal(computeTotals(lines, "express").delivery, 149);
assert.equal(computeTotals([], "express").total, 0);

const c = { code: "X", description: "", type: "percent" as const, value: 20, minOrder: 1000, maxDiscount: 150, active: true, used: 0 };
assert.equal(couponDiscount(c, 999).amount, 0);
assert.equal(couponDiscount(c, 500 * 2).amount, 150); // capped
assert.equal(couponDiscount({ ...c, expiresAt: 1 }, 5000).error, "This coupon has expired");
assert.equal(couponDiscount({ ...c, type: "flat", value: 9999, maxDiscount: undefined, minOrder: 0 }, 300).amount, 300); // never exceeds subtotal

const p = { price: 1000, flashSale: { percent: 25, endsAt: Date.now() + 1000 } } as never;
assert.equal(unitPrice(p), 750);
assert.equal(unitPrice({ price: 1000, flashSale: { percent: 25, endsAt: 1 } } as never), 1000);

assert.equal(recommendSize("tee", { chest: 95 }), "M");
assert.equal(recommendSize("tee", { chest: 95, fit: "relaxed" }), "L");
assert.equal(recommendSize("pants", { waist: 200 }), "XXL");
assert.equal(recommendSize("cap", { chest: 95 }), null);
// Coins: 1 coin = ₹1, applied after coupon, tax on the remainder, free delivery judged before coins.
t = computeTotals([{ price: 1000, mrp: 1000, qty: 1 }], "standard", 0, 200);
assert.deepEqual([t.coins, t.delivery, t.tax, t.total], [200, 0, 40, 840]);
assert.equal(computeTotals([{ price: 100, mrp: 100, qty: 1 }], "standard", 0, 500).coins, 100); // never more than the basket
assert.equal(maxRedeemable(R, 1000, 1000), 200); // capped at 20%
assert.equal(maxRedeemable(R, 50, 1000), 50); // capped at balance
assert.equal(maxRedeemable({ ...R, loyalty: { ...R.loyalty, enabled: false } }, 1000, 1000), 0);
assert.equal(tierOf(0, R.tiers).tier.name, "Bronze");
assert.equal(tierOf(10000, R.tiers).tier.name, "Silver");
assert.equal(tierOf(99999, R.tiers).next, undefined);
// Member discount after coupon, before coins; member free delivery; city fee override.
t = computeTotals([{ price: 1000, mrp: 1000, qty: 1 }], "express", 100, 50, { memberPct: 10, freeDelivery: true });
assert.deepEqual([t.member, t.coins, t.delivery, t.total], [90, 50, 0, 760 + 38]);
assert.equal(computeTotals([{ price: 500, mrp: 500, qty: 1 }], "standard", 0, 0, { fee: 29 }).delivery, 29);
assert.equal(computeTotals([{ price: 500, mrp: 500, qty: 3 }], "express", 0, 0, { fee: 79 }).delivery, 79); // express never auto-free
// City delivery rules
assert.equal(deliveryFor(DEFAULT_DELIVERY, "  ahmedabad ").options.standard.fee, 29);
assert.equal(deliveryFor(DEFAULT_DELIVERY, "Delhi").cod, false);
assert.equal(deliveryFor(DEFAULT_DELIVERY, "Surat").serviceable, true);
assert.equal(deliveryFor({ ...DEFAULT_DELIVERY, restrictToCities: true }, "Surat").serviceable, false);
// White-label: palette keeps the chosen colour at 500, CSS exposes it; blank store needs owner credentials.
assert.equal(palette("#123456")[500], "#123456");
assert.equal(palette("nope")[500], "#f45d17"); // invalid input falls back to default
assert.match(brandCss({ primary: "#0a7d4f", font: "elegant" }), /--brand-500:#0a7d4f;.*--font-head:var\(--font-playfair\)/);
assert.throws(() => buildBlankSeed({}), /ADMIN_EMAIL/);
assert.throws(() => buildBlankSeed({ ADMIN_EMAIL: "o@shop.in", ADMIN_PASSWORD: "short" }), /ADMIN_PASSWORD/);
const blank = buildBlankSeed({ ADMIN_EMAIL: "Owner@Shop.in", ADMIN_PASSWORD: "Secret123", STORE_NAME: "Kapda Ghar" });
assert.deepEqual([blank.users.length, blank.users[0].email, blank.products.length, blank.orders.length, blank.brand!.name, blank.brand!.orderPrefix, blank.brand!.showDemoLogins], [1, "owner@shop.in", 0, 0, "Kapda Ghar", "KAP", false]);
// Passwords typed with a Gujarati/Hindi keyboard (૧૨૩ / १२३) match the same password typed with 123, both ways.
assert.equal(asciiDigits("Urvi૧૨૩ १२ ９"), "Urvi123 12 9");
assert.ok(verifyPassword("Urvi૧૨૩", hashPassword("Urvi123")) && verifyPassword("Urvi123", hashPassword("Urvi૧૨૩")));
assert.ok(!verifyPassword("Urvi124", hashPassword("Urvi123")));
// Admin recovery: ADMIN_RESET_PASSWORD sets the owner's password once per value, signs old sessions out, ignores weak values.
{
  const s = structuredClone(blank), owner = s.users[0];
  assert.equal(applyAdminReset(s, {}), null);
  assert.match(applyAdminReset(s, { ADMIN_RESET_PASSWORD: "short" })!, /ignored/);
  assert.match(applyAdminReset(s, { ADMIN_RESET_PASSWORD: "NewPass123" })!, /reset for owner@shop.in/);
  assert.ok(verifyPassword("NewPass123", owner.passwordHash) && !verifyPassword("Secret123", owner.passwordHash));
  assert.equal(owner.tokenVersion, 1);
  owner.passwordHash = hashPassword("Changed123"); // later change in the app must survive a restart with the same env
  assert.equal(applyAdminReset(s, { ADMIN_RESET_PASSWORD: "NewPass123" }), null);
  assert.ok(verifyPassword("Changed123", owner.passwordHash));
  assert.match(applyAdminReset(s, { ADMIN_RESET_PASSWORD: "Other1234", ADMIN_EMAIL: "x@y.in" })!, /no admin/);
}
// Two server instances must build the same demo store (same user/order ids, referral codes) but never share the signing secret.
const a = buildSeed(), b = buildSeed();
assert.deepEqual(a.users.map((u) => [u.id, u.email, u.referralCode]), b.users.map((u) => [u.id, u.email, u.referralCode]));
assert.deepEqual(a.orders.map((o) => o.id), b.orders.map((o) => o.id));
assert.notEqual(a.secret, b.secret);
// MySQL write-diff: unchanged store → nothing written; edits, inserts, deletes and reorders → only those rows.
{
  const d = buildSeed();
  let snap = snapshotOf(toRows(d));
  assert.equal(diff(snap, d).changes.length, 0);
  d.products[0].name = "Edited";
  d.users.push({ ...d.users[0], id: "new-user", email: "new@x.in" });
  const gone = d.coupons.pop()!.code;
  let r = diff(snap, d);
  const by = (t: string) => r.changes.find((c) => c.table === t);
  assert.deepEqual(by("products")?.upserts.map((x) => x.id), [d.products[0].id]);
  assert.deepEqual(by("users")?.upserts.map((x) => x.id), ["new-user"]);
  assert.deepEqual(by("coupons")?.deletes, [gone]);
  assert.equal(r.changes.length, 3);
  snap = r.next;
  [d.banners[0], d.banners[1]] = [d.banners[1], d.banners[0]]; // reorder = position change only
  r = diff(snap, d);
  assert.deepEqual(r.changes.map((c) => [c.table, c.upserts.length, c.deletes.length]), [["banners", 2, 0]]);
  const back = fromSnapshot(r.next);
  assert.deepEqual([back.banners.map((b) => b.id), back.products[0].name, back.secret, back.brand?.name], [d.banners.map((b) => b.id), "Edited", d.secret, d.brand?.name]);
  d.users.push({ ...d.users[1] }); // same id twice must never reach MySQL
  assert.throws(() => diff(r.next, d), /Duplicate key/);
}
// Foreign-key-safe write order: parents inserted before children, children deleted before parents.
{
  const row = { id: "x", pos: 0, json: "{}" };
  const plan = writePlan([
    { table: "reviews", upserts: [row], deletes: ["r1"] }, { table: "products", upserts: [row], deletes: ["p1"] },
    { table: "users", upserts: [row], deletes: [] }, { table: "coin_ledger", upserts: [], deletes: ["c1"] }, { table: "orders", upserts: [row], deletes: [] },
  ]).map((s) => `${s.op}:${s.table}`);
  assert.deepEqual(plan, ["upsert:users", "upsert:products", "upsert:orders", "upsert:reviews", "delete:coin_ledger", "delete:reviews", "delete:products"]);
}
// WhatsApp/CRM pure logic: phone normalisation, templates, auto-replies and disabled-by-default automations.
{
  assert.equal(phoneDigits("9876543210"), "919876543210");
  assert.equal(phoneDigits("09876543210"), "919876543210");
  assert.equal(phoneDigits("+91 98765 43210"), "919876543210");
  assert.equal(phoneDigits("0091 98765 43210"), "919876543210");
  assert.equal(phoneDigits("", "91"), "");
  assert.equal(whatsappChatId("9876543210"), "919876543210@c.us");
  assert.equal(whatsappChatId(""), "");
  assert.equal(renderTemplate("Hi {{first}}, {{ unknown }}!", { first: "Aarav" }), "Hi Aarav, !");
  assert.equal(renderTemplate("{{ name }}", { name: "Threadly" }), "Threadly");
  assert.equal(matchAutoReply(DEFAULT_AUTO_REPLY_RULES, "What is the PRICE?")?.id, "price");
  assert.equal(matchAutoReply(DEFAULT_AUTO_REPLY_RULES, "hello"), undefined);
  assert.equal(matchAutoReply([{ ...DEFAULT_AUTO_REPLY_RULES[0], enabled: false }], "price"), undefined);

  const d = buildSeed();
  const s = ensureIntegrations(d);
  assert.equal(s.automations.every((a) => !a.enabled), true); // every automation ships disabled
  const u = { id: "u-test", name: "Aarav Shah", phone: "9876543210", crm: {} };
  assert.equal(queueAutomation(d, "welcome", u), null); // disabled → no message
  ensureIntegrations(d).automations.find((a) => a.key === "welcome")!.enabled = true;
  const msg = queueAutomation(d, "welcome", u, { link: "https://shop.in" });
  assert.ok(msg);
  assert.equal(msg!.status, "queued");
  assert.match(msg!.body, /^Hi Aarav, welcome/);
  assert.match(msg!.body, /https:\/\/shop\.in/);
  assert.equal(d.integrationMessages?.[0]?.id, msg!.id);
  assert.equal(queueAutomation(d, "welcome", { ...u, crm: { whatsappOptIn: false } }), null);
  assert.equal(queueAutomation(d, "welcome", { ...u, phone: "" }), null);

  const long = queueMessage(d, { channel: "system", body: "x".repeat(5000) });
  assert.equal(long.body.length, 4000);
  for (let i = 0; i < 2005; i++) queueMessage(d, { channel: "system", body: `m${i}`, status: "sent" });
  assert.equal(d.integrationMessages!.length, 2000); // log is capped (finished entries only)
}
// Password hashing & malformed hash safety
{
  const h = hashPassword("Secret123");
  assert.equal(verifyPassword("Secret123", h), true);
  assert.equal(verifyPassword("Wrong123", h), false);
  assert.equal(verifyPassword("Secret123", undefined), false);
  assert.equal(verifyPassword("Secret123", "malformed-without-colon"), false);
  // async variant used on the login path must agree with the sync one, including Indian-script digits
  assert.equal(await verifyPasswordAsync("Secret123", h), true);
  assert.equal(await verifyPasswordAsync("Wrong123", h), false);
  assert.equal(await verifyPasswordAsync("Urvi૧૨૩", hashPassword("Urvi123")), true);
  assert.equal(await verifyPasswordAsync("Secret123", "abc:def"), false);
  assert.equal(await verifyPasswordAsync("Secret123", undefined), false);
  assert.equal(verifyPassword("Secret123", "abc:def"), false);
}
{ // launch cleanup: a seeded store keeps only the admin, the real catalog and no demo coupons/orders/hints
  const d = buildSeed(); migrate(d);
  assert.deepEqual(d.users.map((u) => u.role), ["admin"]);
  assert.equal(d.orders.length, 0); assert.equal(d.reviews.length, 0);
  assert.ok(d.products.length > 0 && d.products.every((p) => p.colors.every((c) => !c.images[0].startsWith("art:"))));
  assert.ok(!d.coupons.some((c) => c.code === "FLAT500"));
  assert.equal(d.brand!.showDemoLogins, false); assert.equal(d.brand!.legal.gstin, "");
  assert.ok(d.products.every((p) => p.colors.every((c) => c.images.length === 1 && c.images[0].endsWith("-model.webp")))); // worn photo only
  assert.ok(d.categories!.filter((c) => c.active).every((c) => c.image?.endsWith("-model.webp")));
  { // an older store holding the cutout+worn pair is switched to the worn photo; an admin-uploaded photo is left alone
    const old = buildSeed(); old.version = 4; old.categories = undefined; migrate(old);
    const p = old.products.find((x) => x.id.startsWith("gw-"))!;
    p.colors[0].images = ["/products/x.webp", "/products/x-model.webp"]; p.colors[1 % p.colors.length].images = ["/api/files/mine.jpg"];
    old.version = 4; migrate(old);
    assert.deepEqual(p.colors[0].images, ["/products/x-model.webp"]);
    if (p.colors.length > 1) assert.deepEqual(p.colors[1].images, ["/api/files/mine.jpg"]);
  }
  assert.equal(migrate(d), false); // runs once
}
// SEO settings (Admin → Branding → SEO)
assert.equal(verificationCodeOf('<meta name="google-site-verification" content="abc123XYZ_-def456" />'), "abc123XYZ_-def456");
assert.equal(verificationCodeOf("abc123XYZ_-def456"), "abc123XYZ_-def456");
assert.equal(verificationCodeOf(""), "");
assert.equal(verificationCodeOf("bad code!"), null);
assert.ok(isPin("384240") && isPin("") && !isPin("38424") && !isPin("38424a"));
assert.ok(isCoord("23.6937", 90) && isCoord("-71.5", 180) && !isCoord("91", 90) && !isCoord("23,69", 90));
assert.ok(isGa4("G-ABC1234XYZ") && isGa4("") && !isGa4("UA-12345-1"));

// Gujarati search terms (Google-facing only)
assert.equal(gujaratiTerms("Lehenga Choli"), "લહેંગા ચોળી"); // phrase beats the single word
assert.equal(gujaratiTerms("Plazo & Sharara Sets"), "પ્લાઝો શરારા");
assert.equal(gujaratiTerms("Women"), "મહિલાઓના કપડાં"); // "men" inside "women" is not matched
assert.equal(gujaratiTerms("Kids T-Shirts"), "બાળકોના કપડાં ટી-શર્ટ"); // label order
assert.equal(gujaratiTerms("Dresses & Frocks"), "ડ્રેસ ફ્રોક"); // plurals
assert.equal(gujaratiTerms("Co-ord Sets"), "કો-ઓર્ડ સેટ");
assert.equal(gujaratiTerms("Accessories"), "");
assert.ok(gujlishTerms("Chaniya Choli").includes("chaniya chori")); // how it's typed in English letters
assert.ok(gujlishTerms("Sherwani").includes("seravani"));
assert.ok(shopSearchTerms("Harij", "હારીજ").includes("કપડાની દુકાન હારીજ"));
assert.ok(shopSearchTerms("Harij", "હારીજ").includes("kapda ni dukan harij"));

// CRM queue: trimming never drops undelivered messages; automation delay sets sendAfter.
{
  const q = { integrationMessages: [], brand: { name: "X" } } as unknown as Parameters<typeof queueMessage>[0];
  queueMessage(q, { channel: "whatsapp", to: "919999999999", body: "keep me" });
  for (let i = 0; i < 2005; i++) queueMessage(q, { channel: "whatsapp", direction: "in", body: `in ${i}`, status: "received" });
  assert.equal(q.integrationMessages!.length, 2000);
  assert.ok(q.integrationMessages!.some((m) => m.body === "keep me" && m.status === "queued"));
  const settings = mergeIntegrationDefaults(undefined);
  const cart = settings.automations.find((a) => a.key === "abandoned_cart")!;
  cart.enabled = true;
  q.integrations = settings;
  const msg = queueAutomation(q, "abandoned_cart", { id: "u1", name: "Asha K", phone: "9876543210" }, { product: "Tee" });
  assert.equal(msg!.sendAfter, msg!.createdAt + cart.delayMinutes * 60_000);
}

{ // one-pass spend map must match the per-user scan it replaced in admin lists
  const d = buildSeed();
  const m = spendByUser(d);
  for (const u of d.users) assert.equal(m.get(u.id) ?? 0, lifetimeSpend(d, u.id));
}

// WhatsApp templates: params keep their {{1}}, {{2}} positions even when a value is empty
{
  const vars = { first: "Asha", orderRef: "" };
  assert.equal(templateRef({}, vars), undefined);
  assert.deepEqual(templateRef({ templateName: " order_update ", templateParams: "{{first}}, {{orderRef}}" }, vars), { name: "order_update", lang: "en", params: ["Asha", "-"] });
  assert.deepEqual(templateRef({ templateName: "promo", templateLang: "hi" }, vars), { name: "promo", lang: "hi", params: [] });
}

// Social rules: platform, comment/DM scope, match type and disabled rules
{
  const base = { keywords: ["price", "rate"], replyTemplates: ["Hi"], autoLike: false, autoDm: false, createdAt: 0 };
  const rules = [
    { ...base, id: "off", name: "Off", platform: "all" as const, appliesTo: "both" as const, matchType: "contains" as const, enabled: false },
    { ...base, id: "fb", name: "FB only", platform: "facebook" as const, appliesTo: "comments" as const, matchType: "contains" as const, enabled: true },
    { ...base, id: "ig", name: "IG exact", platform: "instagram" as const, appliesTo: "both" as const, matchType: "exact" as const, enabled: true },
  ];
  assert.equal(matchSocialRule(rules, "facebook", "comments", "What is the PRICE?")?.id, "fb");
  assert.equal(matchSocialRule(rules, "facebook", "dms", "price?"), undefined); // FB rule is comments-only
  assert.equal(matchSocialRule(rules, "instagram", "dms", " Rate "), rules[2]);
  assert.equal(matchSocialRule(rules, "instagram", "comments", "rate please"), undefined); // exact match only
  assert.equal(matchSocialRule([{ ...rules[1], matchType: "all", platform: "all", appliesTo: "both" }], "instagram", "dms", "anything")?.id, "fb");
}

// Admin dashboard: period totals, comparison with the previous period, IST day boundary, CSV escaping
{
  const now = Date.parse("2026-12-10T12:00:00+05:30"), DAY = 86_400_000;
  assert.equal(startOfDay(now), Date.parse("2026-12-10T00:00:00+05:30"));
  assert.equal(startOfDay(Date.parse("2026-12-09T20:00:00Z")), Date.parse("2026-12-10T00:00:00+05:30")); // 01:30 IST next day
  const seed = buildSeed();
  const u = seed.users.find((x) => x.role === "customer")!;
  const order = (id: string, at: number, total: number, status = "delivered") => ({ ...seed.orders[0], id, ref: id, userId: u.id, createdAt: at, status, totals: { ...seed.orders[0].totals, total } });
  const d = { ...seed, analytics: [], orders: [order("a", now - 2 * DAY, 1000), order("b", now - DAY, 500), order("c", now - DAY, 900, "cancelled"), order("p", now - 9 * DAY, 3000)] } as unknown as typeof seed;
  const s = dashboardStats(d, "7d", now);
  assert.deepEqual(s.kpis.revenue, { value: 1500, prev: 3000 }); // cancelled order excluded, older one is the previous week
  assert.deepEqual([s.kpis.orders.value, s.kpis.aov.value, s.cancelled], [2, 750, 1]);
  assert.equal(change(s.kpis.revenue), -50);
  assert.equal(s.buckets.length, 7);
  assert.equal(s.buckets.reduce((a, b) => a + b.revenue, 0), 1500);
  assert.deepEqual([s.customers.buyers, s.customers.returning], [1, 1]); // bought before this week too
  assert.equal(dashboardStats(d, "90d", now).buckets.reduce((a, b) => a + b.revenue, 0), 4500);
  assert.equal(dashboardStats(d, "today", now).kpis.orders.value, 0);
  assert.deepEqual([change({ value: 5, prev: 0 }), change({ value: 0, prev: 0 })], [null, 0]);
  assert.equal(toCsv(["a"], [['=1+1 "x"'], [5]]), '"a"\r\n"\'=1+1 ""x"""\r\n"5"');
}

// Social agent safety rails: outbound gate, 24-hour window, comment triage, rate limits, reports
{
  const now = Date.parse("2026-12-10T12:00:00+05:30"), H = 3_600_000;
  const g = { paused: false, dryRun: false, sentToday: 0, cap: 200, now };
  assert.deepEqual(outboundGate(g), { mode: "live" });
  assert.equal(outboundGate({ ...g, dryRun: true }).mode, "dry-run");
  assert.equal(outboundGate({ ...g, paused: true, dryRun: true }).reason, "Agent is paused"); // kill switch wins over everything
  assert.equal(outboundGate({ ...g, lastInboundAt: now - 23 * H }).mode, "live");
  assert.equal(outboundGate({ ...g, lastInboundAt: now - 24 * H }).mode, "blocked"); // window closed: never sent, not even in dry run
  assert.equal(outboundGate({ ...g, dryRun: true, lastInboundAt: now - 25 * H }).mode, "blocked");
  assert.equal(outboundGate({ ...g, sentToday: 200 }).mode, "blocked");
  assert.equal(outboundGate({ ...g, busy: true }).mode, "blocked");

  assert.ok(!metricsFor("REELS").includes("follows") && metricsFor("FEED").includes("follows")); // Meta rejects follows on reels
  assert.deepEqual(metricsFor("CAROUSEL_ALBUM"), metricsFor("FEED"));
  for (const p of ["FEED", "REELS", "STORY"]) {
    assert.ok(!metricsFor(p).some((m) => ["impressions", "plays", "video_views", "clips_replays_count"].includes(m))); // deprecated
    assert.ok(metricsFor(p, true).every((m) => metricsFor(p).includes(m)));
  }
  assert.equal(engagementRate({}), null); // no reach is "no data", not 0%
  assert.equal(engagementRate({ reach: 200, likes: 10, comments: 5, shares: 3, saved: 2 }), 10);
  assert.equal(insightsStale(undefined, now), true);
  assert.equal(insightsStale({ timestamp: now - H, fetchedAt: now - H }, now), false);

  assert.deepEqual(["fuck this", "check my profile https://x.co", "worst quality, want refund", "pp please", "so happy", "Is this cotton?", "wow 😍"].map(classifyComment),
    ["abusive", "spam", "complaint", "lead", "other", "question", "compliment"]);
  assert.deepEqual([isSensitive("I will go to consumer forum"), isSensitive("refund my money"), isSensitive("price?")], [true, true, false]);
  assert.deepEqual([wantsStop("STOP"), wantsStop("nonstop offers"), wantsHuman("talk to a human please"), wantsHuman("humanity")], [true, false, true, false]);
  assert.deepEqual([needsPartnershipLabel("Collab with @x #ad"), needsPartnershipLabel("New kurti in stock")], [true, false]);

  assert.equal(usagePct('{"call_count":10,"total_time":80,"total_cputime":5}', null), 80);
  assert.equal(usagePct(null, '{"123":[{"type":"messaging","call_count":90,"total_cputime":1,"total_time":2,"estimated_time_to_regain_access":500}]}'), 90);
  assert.equal(usagePct("not json", null), 0);
  assert.deepEqual([4, 17, 32, 613, 429, 503, 100, 190, 10].map(retryable), [true, true, true, true, true, true, false, false, false]);
  assert.deepEqual([backoffMs(0, 0), backoffMs(0, 1), backoffMs(2, 1), backoffMs(10, 1)], [500, 1000, 4000, 30_000]);
  assert.match(appSecretProof("token", "secret"), /^[0-9a-f]{64}$/);
  assert.notEqual(appSecretProof("token", "secret"), appSecretProof("token", "other"));

  const post = (id: string, at: string, product: string, metrics: Record<string, number>) => ({ id, product, timestamp: Date.parse(at), metrics, fetchedAt: now });
  const media = [
    post("a", "2026-12-08T19:00:00+05:30", "FEED", { reach: 1000, likes: 50, views: 1500, total_interactions: 100 }),
    post("b", "2026-12-09T09:00:00+05:30", "REELS", { reach: 400, likes: 80, total_interactions: 100 }),
    post("p", "2026-11-30T12:00:00+05:30", "FEED", { reach: 500, total_interactions: 25 }),
    post("s", "2026-12-09T10:00:00+05:30", "STORY", { reach: 9999 }),
  ];
  const r = buildReport([{ date: "2026-12-01", followers: 900, mediaCount: 1, metrics: {} }, { date: "2026-12-10", followers: 1000, mediaCount: 3, metrics: {} }], media, 7, now);
  assert.deepEqual(r.kpis.followers, { value: 1000, prev: 900, changePct: 11.1 });
  assert.deepEqual(r.kpis.posts, { value: 2, prev: 1, changePct: 100 }); // stories are not posts
  assert.deepEqual(r.kpis.reach, { value: 1400, prev: 500, changePct: 180 });
  assert.deepEqual(r.kpis.views, { value: 1500, prev: null, changePct: null }); // no data stays null, never 0
  assert.deepEqual([r.top.likes[0].id, r.top.reach[0].id, r.top.saved.length], ["b", "a", 0]);
  assert.deepEqual([r.bestType, r.bestDay, r.bestHour], ["REELS", "Tuesday", 19]);
  assert.equal(buildReport([], [], 30, now).kpis.reach.value, null);
  assert.equal(nextSlot(19, now), Date.parse("2026-12-10T19:00:00+05:30"));
  assert.equal(nextSlot(12, now), Date.parse("2026-12-11T12:00:00+05:30")); // less than an hour away → tomorrow

  assert.deepEqual(unverifiedNumbers("Reach grew to 1,400 with 25% engagement and 99 saves", { reach: 1400, eng: 25 }), ["99"]); // invented number is caught
  assert.deepEqual(parseEvents("01-26 Republic Day\n2027-03-04 Holi\nnot a date\n2026-11-08 Diwali", 2026), [{ date: "2026-01-26", name: "Republic Day" }, { date: "2026-11-08", name: "Diwali" }]);
  assert.equal(fitCaption("Hi ", ["new arrival!", "new arrival!", "#kurti"]), "Hi\n\n#newarrival #kurti");
  assert.equal(fitCaption("x".repeat(3000), ["a"]).length, 2200);

  const fresh = mergeIntegrationDefaults(undefined);
  assert.deepEqual([fresh.social.agent.paused, fresh.social.agent.dryRun, fresh.social.agent.requireApproval, fresh.social.agent.aiReplies], [false, true, true, false]); // new store: nothing goes out by itself
  const live = structuredClone(fresh);
  live.social.pageToken = "tok";
  delete (live.social as { agent?: unknown }).agent;
  assert.equal(mergeIntegrationDefaults(live).social.agent.dryRun, false); // a store that was already live keeps working after the update
}

console.log("selfcheck: all passed");
