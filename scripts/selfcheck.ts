// Quick assert-based checks for money & sizing logic: `npm run check`
import assert from "node:assert/strict";
import { openToken, sealToken } from "../lib/crypto.ts";
import { commentKind, mergeComments, pctChange, toAnswer, totalsFromRow, ytReportText, rangeNext, shortWarnings, uploadProblems, buildDescription, cleanChapters, cleanHashtags, fitTags, fmtTime, parseTranscript, seoWarnings, tagsLength, auditChannel, brandingUpdate, channelPace, isQuestion, planSlots, formatKeywords, hasChapters, isoSeconds, parseKeywords, quotaCheck, ytBackoff, ytDay, ytRetryable, ytWriteGate, YT_DAILY_UNITS, YT_RESERVE } from "../lib/yt-core.ts";
import { computeTotals, couponDiscount, unitPrice } from "../lib/pricing.ts";
import { recommendSize } from "../lib/sizes.ts";
import { DEFAULT_DELIVERY, DEFAULT_RETENTION as R, envSwitch, lifetimeSpend, maxRedeemable, migrate, spendByUser, tierOf } from "../lib/retention-core.ts";
import { deliveryFor } from "../lib/delivery.ts";
import { brandCss, isCoord, isGa4, isPin, palette, verificationCodeOf } from "../lib/brand.ts";
import { appSecretProof, asciiDigits, hashPassword, verifyPassword, verifyPasswordAsync } from "../lib/crypto.ts";
import { applyAdminReset, buildBlankSeed, buildSeed } from "../lib/seed.ts";
import { diff, fromSnapshot, snapshotOf, toRows, writePlan } from "../lib/store-diff.ts";
import { change, dashboardStats, startOfDay } from "../app/admin/dashboard.ts";
import { toCsv } from "../lib/csv.ts";
import { maskPhone, quietUntil, templateName, waGate, waKind, waStats, waWantsStop } from "../lib/wa-core.ts";
import { igEngagement, igHandle } from "../lib/ig-core.ts";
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

// WhatsApp rules
{
  const H = 3_600_000;
  // 2026-12-10 12:00 IST = 06:30 UTC
  const noon = Date.UTC(2026, 11, 10, 6, 30);
  const base = { kind: "marketing" as const, hasTemplate: true, now: noon, customer: false, recentMarketing: [], per2Days: 1, perMonth: 4, quietFrom: 21, quietTo: 9, consent: { marketing: true, optedOut: false } };
  assert.equal(waGate(base).ok, true);
  assert.equal(waGate({ ...base, consent: undefined }).ok, false); // no opt-in record → blocked
  assert.equal(waGate({ ...base, consent: { marketing: false, optedOut: false } }).ok, false); // updates-only consent
  assert.equal(waGate({ ...base, consent: { marketing: true, optedOut: true } }).ok, false); // STOP wins
  assert.equal(waGate({ ...base, hasTemplate: false }).ok, false); // free text outside 24h
  assert.equal(waGate({ ...base, hasTemplate: false, lastInboundAt: noon - 2 * H }).ok, true); // inside the window
  assert.equal(waGate({ ...base, recentMarketing: [noon - 30 * H] }).ok, false); // 1 per 2 days
  assert.equal(waGate({ ...base, recentMarketing: [noon - 3 * 24 * H, noon - 6 * 24 * H, noon - 9 * 24 * H, noon - 12 * 24 * H] }).ok, false); // 4 per month
  assert.equal(waGate({ ...base, quality: "RED" }).ok, false);
  assert.equal(waGate({ ...base, templatePaused: true }).ok, false);
  const night = waGate({ ...base, now: Date.UTC(2026, 11, 10, 17, 0) }); // 22:30 IST
  assert.ok(!night.ok && night.retryAt === Date.UTC(2026, 11, 11, 3, 30)); // waits until 9:00 IST
  assert.equal(quietUntil(Date.UTC(2026, 11, 10, 1, 0), 21, 9), Date.UTC(2026, 11, 10, 3, 30)); // 06:30 IST → same morning
  assert.equal(waGate({ ...base, kind: "utility", consent: undefined, customer: true }).ok, true); // order update to a buyer
  assert.equal(waGate({ ...base, kind: "utility", consent: undefined }).ok, false);
  assert.equal(waGate({ ...base, kind: "reply", consent: { marketing: false, optedOut: true }, hasTemplate: false, lastInboundAt: noon - H }).ok, true); // answering their question
  assert.equal(waKind("campaign:abc"), "marketing");
  assert.equal(waKind("order_shipped"), "utility");
  assert.equal(waKind("wa_welcome"), "reply");
  assert.equal(waKind("order_shipped", "MARKETING"), "marketing"); // Meta's category decides
  for (const t of ["STOP", "band karo", "nahi joie", "મેસેજ બંધ કરો", "unsubscribe please"]) assert.ok(waWantsStop(t), t);
  assert.ok(!waWantsStop("kurti nu size?"));
  assert.equal(maskPhone("919876543210"), "•••3210");
  assert.equal(templateName("Diwali Sale 2026!"), "diwali_sale_2026");
  const s = waStats([
    { channel: "whatsapp", direction: "in", status: "received", from: "1", createdAt: noon - 10 * 60_000 },
    { channel: "whatsapp", direction: "out", status: "sent", to: "1", createdAt: noon - 5 * 60_000, deliveredAt: noon, readAt: noon, automation: "campaign:x" },
    { channel: "whatsapp", direction: "out", status: "failed", to: "2", createdAt: noon, error: "Not sent: No marketing opt-in", automation: "campaign:x" },
    { channel: "whatsapp", direction: "out", status: "failed", to: "3", createdAt: noon, error: "Meta error", automation: "campaign:x" },
  ], [{ at: noon, source: "website account", marketing: true }], 30, noon + H);
  assert.deepEqual([s.sent, s.delivered, s.read, s.failed, s.blocked, s.medianReplyMin, s.optIns], [1, 1, 1, 1, 1, 5, 1]);
  assert.deepEqual(s.campaigns, [{ id: "x", sent: 1, delivered: 1, read: 1, failed: 2, replied: 0 }]);
}

// Instagram username from what a customer types
assert.equal(igHandle("@Priya.Shah"), "priya.shah");
assert.equal(igHandle("https://www.instagram.com/priya_shah/?hl=en"), "priya_shah");
{
  const m = (o: object) => ({ channel: "instagram", direction: "in", createdAt: 1, ...o });
  const e = igEngagement([
    m({ contactName: "priya", automation: "comment", createdAt: 5 }),
    m({ contactName: "@Priya", createdAt: 9, igFollows: false }),
    m({ contactName: "priya", createdAt: 12, igFollows: true }),
    m({ contactName: "priya", label: "story_mention", createdAt: 7 }),
    m({ contactName: "other", automation: "comment" }),
    { channel: "whatsapp", direction: "in", contactName: "priya", createdAt: 20 },
  ], "priya");
  assert.deepEqual([e.comments, e.dms, e.mentions, e.score, e.lastAt], [1, 2, 1, 8, 12]);
  assert.deepEqual(e.follows, { ok: true, at: 12 }); // the newest answer from Instagram wins
  assert.equal(igEngagement([], "priya").follows, null);
}
for (const bad of ["", "@", "priya shah", ".priya", "priya.", "pri..ya", "a".repeat(31)]) assert.equal(igHandle(bad), "", bad);

// YouTube: quota guard, kill switch / practice, token encryption, retries
{
  const now = Date.UTC(2026, 11, 11, 10); // 02:00 Pacific, 11 Dec
  assert.equal(ytDay(now), "2026-12-11");
  assert.equal(ytDay(Date.UTC(2026, 11, 11, 7)), "2026-12-10"); // still the 10th in California
  const a = quotaCheck(undefined, "videos.update", now);
  assert.ok(a.ok && a.next.units === 50);
  const full = { day: "2026-12-11", units: YT_DAILY_UNITS - 10, uploads: 100, searches: 3 };
  assert.equal(quotaCheck(full, "videos.update", now).ok, false);
  assert.equal(quotaCheck(full, "videos.insert", now).ok, false, "own upload bucket of 100");
  const s = quotaCheck(full, "search.list", now);
  assert.ok(s.ok && s.next.searches === 4 && s.next.units === full.units, "search uses its own bucket, not units");
  assert.ok(quotaCheck({ ...full, day: "2026-12-10" }, "videos.update", now).ok, "new day starts at zero");
  const near = { day: "2026-12-11", units: YT_DAILY_UNITS - YT_RESERVE, uploads: 0, searches: 0 };
  assert.ok(quotaCheck(near, "videos.list", now).ok && !quotaCheck(near, "videos.list", now, true).ok, "background jobs keep the reserve");
  assert.equal(ytWriteGate("live", false), "live");
  assert.equal(ytWriteGate("practice", false), "dry-run");
  assert.equal(ytWriteGate("live", true), "blocked", "AGENT_PAUSED stops writes");
  assert.equal(ytWriteGate("paused", false), "blocked");
  const t = sealToken("1//refresh-token", "secret-a");
  assert.ok(!t.includes("refresh"));
  assert.equal(openToken(t, "secret-a"), "1//refresh-token");
  assert.equal(openToken(t, "secret-b"), "", "wrong key");
  assert.equal(openToken(t.slice(0, -2) + "xx", "secret-a"), "", "changed token");
  assert.throws(() => sealToken("x", ""));
  assert.ok(ytRetryable(503) && ytRetryable(403, "rateLimitExceeded") && !ytRetryable(403, "quotaExceeded") && !ytRetryable(400));
  assert.ok(ytBackoff(2, () => 0.999) < 4_000 && ytBackoff(9, () => 0.999) < 8_000);
}

// YouTube channel audit
{
  assert.equal(isoSeconds("PT1H2M3S"), 3723);
  assert.equal(isoSeconds("PT45S"), 45);
  assert.equal(isoSeconds("P1DT1S"), 86401);
  assert.equal(isoSeconds("nope"), 0);
  assert.ok(hasChapters("Intro\n0:00 Start\n1:20 Fabric\n3:05 Price"));
  assert.ok(!hasChapters("0:00 Start\n1:20 Fabric"), "needs three timestamps");
  assert.ok(!hasChapters("Watch at 1:20 and 3:05 and 4:00"), "must start at 0:00");
  const now = Date.UTC(2026, 11, 11);
  const day = 86_400_000;
  const v = (id: string, ageDays: number, o: Partial<import("../lib/yt-core.ts").AuditVideo> = {}) => ({ id, title: `Video ${id}`, description: "", publishedAt: now - ageDays * day, seconds: 600, tags: 0, captions: false, views: 100, likes: 0, comments: 0, ...o });
  const empty = auditChannel({ description: "", keywords: "", playlists: 0, videos: [] }, now);
  assert.ok(empty.findings[0].priority === "high" && empty.stats.lastUploadDays === null && empty.top.length === 0);
  const a = auditChannel({ description: "x".repeat(400), keywords: "kurti", country: "IN", defaultLanguage: "gu", trailer: "t", playlists: 0, videos: [
    v("a", 40, { views: 4000 }), v("b", 50, { seconds: 30, views: 90 }), v("c", 60, { captions: true, description: "0:00 a\n1:00 b\n2:00 c\n" + "y".repeat(120) }),
    v("d", 70), v("e", 80), v("f", 90, { title: "HUGE DIWALI SALE TODAY" }), v("g", 3, { views: 9999 }),
  ] }, now);
  const areas = a.findings.map((x) => x.area);
  assert.ok(areas.includes("Playlists") && areas.includes("Chapters") && areas.includes("Captions") && areas.includes("Titles"));
  assert.ok(!areas.includes("Uploads"), "uploaded 3 days ago");
  assert.deepEqual([a.stats.videos, a.stats.shorts, a.stats.long], [7, 1, 6]);
  assert.equal(a.top[0].id, "a", "a 3-day-old video is not ranked yet");
  assert.ok(!a.top.some((r) => r.id === "g"));
  assert.ok(a.bottom.length === 1 && a.bottom[0].id === "f", "lowest views per day, not in the top list");
  assert.ok(a.score < 100 && a.score >= 0);
  assert.ok(a.findings.every((x, i, all) => i === 0 || ["high", "medium", "low"].indexOf(all[i - 1].priority) <= ["high", "medium", "low"].indexOf(x.priority)), "sorted by priority");
  assert.equal(formatKeywords(["kurti", "Ahmedabad kids wear", ' "bad" ', ""]), 'kurti "Ahmedabad kids wear" bad');
  assert.ok(formatKeywords(Array(200).fill("abcdef")).length <= 500);
  assert.deepEqual(parseKeywords('kurti "kids wear" lehenga'), ["kurti", "kids wear", "lehenga"]);
  const b = brandingUpdate({ description: "old", keywords: "old", country: "IN", defaultLanguage: "gu", unsubscribedTrailer: "abc" }, { description: "new", keywords: "k" });
  assert.deepEqual(b, { country: "IN", defaultLanguage: "gu", unsubscribedTrailer: "abc", description: "new", keywords: "k" }, "keeps the fields YouTube would otherwise clear");
}

// YouTube planner
{
  assert.ok(isQuestion("Is this available in size 8?") && isQuestion("aa dress ni price ketla che") && isQuestion("ye kitne ka hai bhai"));
  assert.ok(!isQuestion("Beautiful collection!") && !isQuestion("nice") && !isQuestion("Superb work, loved it"));
  const dec = planSlots("2026-12", { long: 1, shorts: 3, community: 1 });
  assert.ok(dec.every((s) => s.date.startsWith("2026-12-")), "stays inside the month");
  const n = (t: string) => dec.filter((s) => s.type === t).length;
  assert.ok(n("long") >= 4 && n("long") <= 5 && n("short") >= 12 && n("short") <= 15, `${n("long")} long, ${n("short")} shorts`);
  assert.deepEqual(dec.map((s) => s.date), [...dec.map((s) => s.date)].sort(), "sorted by date");
  assert.equal(planSlots("2026-02", { long: 0, shorts: 0, community: 0 }).length, 0);
  assert.ok(planSlots("2026-02", { long: 7, shorts: 0, community: 0 }).length === 28, "never more than one of a type per day");
  const now = Date.UTC(2026, 11, 11), day = 86_400_000;
  assert.deepEqual(channelPace([{ views: 10, publishedAt: now - 2 * day }, { views: 30, publishedAt: now - 32 * day }, { views: 20, publishedAt: now - 17 * day }], now), { medianViews: 20, perMonth: 2, lastUploadDays: 2 });
  assert.deepEqual(channelPace([], now), { medianViews: null, perMonth: null, lastUploadDays: null });
}

// YouTube scripts, SEO and chapters
{
  assert.equal(fmtTime(75), "1:15");
  assert.equal(fmtTime(3723), "1:02:03");
  const srt = parseTranscript("1\n00:00:01,000 --> 00:00:04,000\nHello friends\n\n2\n00:01:05,500 --> 00:01:08,000\nThis fabric is <b>cotton</b>\nvery soft\n");
  assert.deepEqual(srt, [{ t: 1, text: "Hello friends" }, { t: 65, text: "This fabric is cotton very soft" }]);
  const vtt = parseTranscript("WEBVTT\n\n00:10.000 --> 00:12.000\nSize guide\n");
  assert.deepEqual(vtt, [{ t: 10, text: "Size guide" }]);
  assert.deepEqual(parseTranscript("0:00\nIntro\n1:20\nPrice\n2:05 - Wash care"), [{ t: 0, text: "Intro" }, { t: 80, text: "Price" }, { t: 125, text: "Wash care" }]);
  assert.deepEqual(cleanChapters([{ t: 5, title: "Intro" }, { t: 60, title: "Fabric" }, { t: 65, title: "Too close" }, { t: 130, title: "Price" }]), ["0:00 Intro", "1:00 Fabric", "2:10 Price"]);
  assert.deepEqual(cleanChapters([{ t: 0, title: "A" }, { t: 30, title: "B" }]), [], "fewer than three");
  assert.deepEqual(cleanChapters([{ t: 0, title: "A" }, { t: 30, title: "B" }, { t: 95, title: "C" }], 100), [], "a chapter must not start in the last 10 seconds");
  assert.equal(tagsLength(["kurti", "kids wear"]), 5 + 11 + 1);
  const many = fitTags(Array.from({ length: 80 }, (_, i) => `ethnic wear ${i}`));
  assert.ok(tagsLength(many) <= 500 && many.length > 10);
  assert.deepEqual(fitTags(["Kurti", "kurti", "a<b", "x".repeat(101)]), ["Kurti", "a b"]);
  assert.deepEqual(cleanHashtags(["kidswear", "#Navratri", "kids wear!", "#", "a", "b2", "c3", "d4", "e5"]), ["#kidswear", "#Navratri", "#b2", "#c3", "#d4"], "no duplicates, at most 5");
  assert.deepEqual(seoWarnings({ title: "Navratri chaniya choli for girls – try-on", description: "Five festive chaniya cholis for girls aged 4 to 12, with fit and fabric close-ups.\nShop the look on our website.", tags: ["chaniya choli"], keyword: "chaniya choli" }), []);
  const bad = seoWarnings({ title: "SHOCKING SALE YOU WON'T BELIEVE THIS PRICE TODAY ONLY FOR KIDS WEAR AHMEDABAD", description: "buy", tags: [], keyword: "lehenga" });
  assert.ok(bad.length >= 4, bad.join(" | "));
  const desc = buildDescription("Try-on of 5 dresses.\n0:00 old chapter\n", ["0:00 Intro", "1:00 Fabric", "2:10 Price"], ["#kidswear"]);
  assert.equal(desc, "Try-on of 5 dresses.\n\nChapters\n0:00 Intro\n1:00 Fabric\n2:10 Price\n\n#kidswear", "old timestamps replaced, hashtags last");
}

// YouTube upload rules
{
  const now = Date.UTC(2026, 11, 11);
  const ok = { approved: true, madeForKids: false, synthetic: false, paidPromotion: false, privacy: "private", size: 1e8, type: "video/mp4" };
  assert.deepEqual(uploadProblems(ok, now), []);
  assert.equal(uploadProblems({ ...ok, madeForKids: undefined, synthetic: undefined, paidPromotion: undefined }, now).length, 3, "the three questions are never guessed");
  assert.equal(uploadProblems({ ...ok, alreadyUploaded: "abc" }, now).length, 1, "duplicate guard");
  assert.equal(uploadProblems({ ...ok, privacy: "public", publishAt: now + 86_400_000 }, now).length, 1, "schedule needs private");
  assert.equal(uploadProblems({ ...ok, publishAt: now + 60_000 }, now).length, 1, "too soon");
  assert.equal(uploadProblems({ ...ok, type: "image/png" }, now).length, 1);
  assert.equal(rangeNext("bytes=0-999999"), 1_000_000);
  assert.equal(rangeNext(null), 0);
  assert.equal(shortWarnings("short", { seconds: 40, width: 1920, height: 1080 }).length, 1);
  assert.equal(shortWarnings("short", { seconds: 40, width: 1080, height: 1920 }).length, 0);
  assert.equal(shortWarnings("long", { seconds: 60, width: 1080, height: 1920 }).length, 1);
}

// YouTube comments and reports
{
  assert.equal(commentKind("kya ye cotton hai"), "question");
  assert.equal(commentKind("price ketla che"), "lead");
  assert.equal(commentKind("Beautiful dress!"), "compliment");
  assert.equal(commentKind("worst quality, I want a refund"), "complaint");
  const base = { videoId: "v", author: "a", likes: 0, replies: 0, held: false };
  const old = mergeComments([], [{ ...base, id: "1", text: "size 10 available?", at: 1 }]);
  old[0].status = "replied"; old[0].draft = "Yes";
  const merged = mergeComments(old, [{ ...base, id: "1", text: "size 10 available?", at: 1 }, { ...base, id: "2", text: "nice", at: 2 }]);
  assert.deepEqual(merged.map((c) => [c.id, c.status, c.draft]), [["2", "new", undefined], ["1", "replied", "Yes"]], "keeps our status and draft");
  const queue = toAnswer(mergeComments([], [{ ...base, id: "q", text: "price?", at: 5 }, { ...base, id: "c", text: "fake product, refund", at: 1 }, { ...base, id: "s", text: "check my channel", at: 9 }, { ...base, id: "h", text: "where to buy?", at: 9, held: true }]));
  assert.deepEqual(queue.map((c) => c.id).slice(0, 2), ["c", "q"], "complaints first; held ones wait in their own list");
  assert.equal(pctChange(150, 100), 50);
  assert.equal(pctChange(5, 0), null);
  const t = totalsFromRow([1200, 600, 95, 30, 5, 80, 10, 4]);
  const text = ytReportText({ at: 0, from: "2026-11-13", to: "2026-12-10", cur: t, prev: totalsFromRow([1000, 500, 90, 10, 2, 50, 5, 1]), daily: [], types: [], top: [{ id: "x", title: "Size guide", views: 700, minutes: 300, avgPct: 40 }], sources: [{ source: "YT_SEARCH", views: 500 }] }, "Threadly", 3);
  assert.ok(text.includes("Views: 1,200 (+20%)") && text.includes("+25") && text.includes("1:35") && text.includes("YouTube search") && text.includes("3 comments"), text);
}

// Stub switches: off in production unless set to "true"; on in dev; explicit value always wins.
{
  const env = process.env as Record<string, string | undefined>, saved = { n: env.NODE_ENV, p: env.ONLINE_PAYMENTS };
  env.NODE_ENV = "production"; delete env.ONLINE_PAYMENTS;
  assert.equal(envSwitch("ONLINE_PAYMENTS"), false);
  env.ONLINE_PAYMENTS = "TRUE"; assert.equal(envSwitch("ONLINE_PAYMENTS"), true);
  env.NODE_ENV = "development"; env.ONLINE_PAYMENTS = "false"; assert.equal(envSwitch("ONLINE_PAYMENTS"), false);
  delete env.ONLINE_PAYMENTS; assert.equal(envSwitch("ONLINE_PAYMENTS"), true);
  if (saved.n === undefined) delete env.NODE_ENV; else env.NODE_ENV = saved.n;
  if (saved.p === undefined) delete env.ONLINE_PAYMENTS; else env.ONLINE_PAYMENTS = saved.p;
}

console.log("selfcheck: all passed");
