# Urvi Fashion: Production-Readiness Audit

**Date:** 2026-12-12
**Commit:** `31c3e0c` (main); uncommitted work-in-progress noted separately
**Scope:** Next.js website, admin/CRM, Flutter app, CI and the Render deploy
**Mode:** read-only. No code, config or data was changed; production received only plain GETs.
**Evidence labels:**
- **VERIFIED:** ran or observed it myself.
- **CONFIRMED IN CODE:** read it in source, with file:line.
- **SUSPECTED:** likely, but not provable without access I do not have.

Running notes, commands and raw outputs: [audit/notes.md](notes.md).

---

# Part 1: The 14 review phases

Each phase is short: what was checked, what was found, and what does not apply.

### 0. Baseline
**Results:**
- `tsc --noEmit` is clean.
- `npm run check` passes. This selfcheck is the only test suite.
- `npm audit`: 1 high and 1 moderate, both in the `postcss` copy that Next bundles.
- Prod `/api/health` returns 200 in Postgres mode in 0.48 s.
- The repo is **public** on GitHub.

**Not done:**
- `next build` was not re-run: another session was building in this folder, and its notes say the build passes.
- gitleaks and semgrep were not available and nothing was installed globally. A manual secret grep and a git-history grep found nothing.

### 1. Scope
**Shape of the system:**
- One Next.js 15 server on Render with Render PostgreSQL and Cloudinary.
- The Flutter Android app (iOS folder exists but has never shipped) uses the same cookie session through `/api/app/*`.
- GitHub Actions runs only a keep-alive / cron ping.

**Users:** shoppers, the admin (owner), and delivery riders.

**Money flow:** COD is real. "Online" payments are simulated.

### 2. Functionality
**Works:**
- Catalog, cart, checkout (COD), orders, returns, tracking, rider app, admin, CRM, WhatsApp/IG/YouTube tools.

**Blocking problems:**
- Online payment is a stub that marks orders paid (PAY-01).
- Phone OTP and password recovery cannot work in production (AUTH-01).
- Legal and contact pages are missing (LEG-01).
- Several UI promises are hardcoded or wrong (FE-01).
- A test product "jk" is live (DATA-01).

### 3. Security
**Good:**
- HMAC session cookie with revocation, scrypt hashing, CSRF guards on JSON routes.
- Every admin action is role-checked; this was verified by script over all spread modules.
- Webhook signatures, path-safe file serving and an open-redirect guard are in place.

**Gaps:**
- The demo admin `admin@threadly.dev / Admin@123` is publicly documented and is seeded unless `DEMO_DATA=false` (SEC-01). Whether it exists in prod is unknown.
- Login throttling is per email and in memory only (SEC-02).
- Free sign-ups can farm coins (SEC-03).
- No HSTS or CSP (SEC-04), plus smaller items SEC-05 to SEC-08.

### 4. Privacy and compliance
**Missing:**
- Privacy policy and terms (LEG-01).
- An account-deletion flow, which Google Play requires (PRIV-01).

**Exposure:**
- The app stores the session in plain prefs with Android backup on, and keeps private data cached after logout (PRIV-02).
- The backup download contains hashes and tokens (PRIV-03).
- The Meta Pixel and CAPI are used without a consent notice (PRIV-04, low; DPDP Act 2023).

### 5. Database
**Design:** the whole store is held in memory and diffed into JSONB rows on every write.
- Correct and transactional, with serialized writes and rollback to a snapshot.
- But it is O(store size) per write (DB-01, measured).
- List order is part of each row, so `unshift` rewrites about 2,000 rows (DB-02, measured).

**Backups / DR:** unknown on Render (DB-03).

**N/A:**
- Indexes and query plans: rows are loaded once into memory, so there are no runtime queries to index.
- Migrations: versioned in `lib/db-schema.ts` and run automatically.

### 6. Backend
**Good:**
- Validation at the action boundary.
- `run()` maps errors to friendly messages.
- Outbound calls to Meta, YouTube and the LLM have timeouts.

**Gaps:**
- The cron runner stops at the first failing step (REL-02).
- The Cloudinary upload has no timeout (REL-04).
- `p.views++` mutates the `db()` object outside `mutate()` (CQ-01).

### 7. Frontend
**Good:**
- SEO basics are strong: metadata, canonicals, Product and Breadcrumb JSON-LD, sitemap, robots.
- Error pages exist and image alts are present.

**Gaps:**
- Misleading copy (FE-01).
- Focus handling in the cart drawer, a soft-404, a developer message shown on login, and a mostly untranslated Hindi option (FE-02).

### 8. Performance
**Findings (VERIFIED):**
- 9 font preloads, 3 hero image preloads, and `max-age=0` on 20 MB of `public/` images.
- Every page renders dynamically (PERF-01).

**Server side:** the write path is the real ceiling (DB-01).

**N/A:** CDN tuning beyond headers. Cloudflare already fronts Render.

### 9. Reliability
**Risks:**
- A single Render instance kept awake by a GitHub cron ping (REL-01).
- The cron chain is fragile (REL-02).
- No error monitoring or alerting (REL-03).

**Good:**
- The health endpoint checks the DB.
- Queued messages recover stale claims.

### 10. DevOps
**Gaps:**
- No CI build/typecheck/test on push.
- No `engines` pin.
- No `render.yaml`, so the infrastructure lives only in the dashboard (OPS-01).

**Good:** secrets stay out of git (verified).

### 11. Integrations
- **Meta webhook:** correct signature check.
- **WhatsApp after-hours bug (INT-01) and dead YouTube `autoPublish` (INT-02):** both are being fixed in the uncommitted working copy.
- **Google OAuth:** not configured in prod (VERIFIED); the route stays as dormant code.
- **SMS:** none (AUTH-01).
- **Payment gateway:** none (PAY-01).

### 12. Testing
- Only pure-logic asserts exist (`scripts/selfcheck.ts`, 550 lines; it passes).
- There are no tests for auth, actions, routes or checkout.
- The Flutter tests are 18 lines (TEST-01).

### 13. Code quality
**Clean:**
- Strict TypeScript, clear conventions in AGENTS.md, and `shortcut:` markers for deliberate stubs.

**Debt:**
- Stale MySQL references and the unused `mysql2` dependency.
- Several 1,000+ line Flutter screens built on untyped `Map` access (CQ-01).

### 14. PM view
- Feature breadth is far ahead of launch basics.
- The store can take **COD orders today**.
- It must **not** show UPI or card until a gateway is integrated.
- It needs legal and contact pages before any payment gateway onboarding or a Play Store listing.

---

# Part A: Executive summary

**Gujarati-English:**
Store nu core (catalog, cart, COD order, admin, rider app) kaam kare chhe ane code quality saari chhe: login cookie safe chhe, admin ni dareke action ma admin check chhe, webhook signature check thay chhe. Pan **live customer mate 3 moti vaat hamna bandh chhe**:

1. **Online payment nakli chhe.** UPI/Card select karo to paisa lidha vagar order "Paid" thai jaay chhe, ane card form CVV pan maange chhe. Gateway (Razorpay) na aave tya sudhi **fakt COD** batavo.
2. **Phone OTP nu SMS jatu j nathi**, ane app ma "Forgot password? Use OTP" chhe, etle password bhuli jaay to customer login nathi kari shakto.
3. **Terms / Privacy / Refund / Contact pages nathi.** Links `#` chhe ane live site par contact details khali chhe. Payment gateway ane Play Store banne aa vagar approve nahi kare. Play Store mate **account delete** option pan joiye.

Biju: repo **public** chhe ane demo admin `admin@threadly.dev / Admin@123` AGENTS.md ma lakhelu chhe. Production ma aa account nathi e confirm karo. Play Store mate release signing key banavi nathi. Database aakhu memory ma rahe chhe ane dareke save par aakhu store compare thay chhe; 20,000 orders par ek save ~100 ms le chhe. Etle haal nana store mate barabar chhe, pan growth mate plan joiye. CI, tests ane error monitoring nathi.

**English:**
The codebase is solid for a small store, and COD selling can go live after a few days of P0 work. Online payments are simulated and mark orders "paid". OTP and password recovery do not work in production. There are no legal or contact pages and no account deletion. Those block payment-gateway onboarding, Play Store submission and honest operation. Two things need confirming: that the publicly known demo admin does not exist in prod, and what backups the Render database has.

**Verdict:** **Not ready for online payments or the Play Store. Ready for COD-only soft launch after the P0 list.**
**Overall score:** **5.0 / 10** (capped; see Part F).

---

# Part B: Coverage

| Area | Covered | How |
|---|---|---|
| Storefront `app/(shop)`, `components/` | Yes | Code review via subagent, spot-checked; live GETs |
| Admin/CRM `app/admin`, `lib/*actions*`, `lib/crm` | Yes | Scripted admin-check over every exported action; targeted reads |
| API routes `app/api/**` | Yes, all 14 | Read in full |
| Data layer `lib/db.ts`, `store-diff.ts` | Yes | Read, plus local micro-benchmark |
| Integrations (Meta, YouTube, LLM, Cloudinary, Google) | Yes | Read the security-relevant paths; did not exercise live APIs |
| Flutter `mobile/` | Yes | Subagent; key claims spot-checked. `flutter analyze` not run (no Flutter SDK) |
| CI `.github/` | Yes | One workflow |
| Render dashboard, env vars, DB plan, logs | **No** | No access. See Part I |
| Logged-in prod flows, load test | **No** | Forbidden by the rules. A local pure-function benchmark was used instead |
| Pen-test, DAST | N/A | Read-only audit |

---

# Part C: System overview

```
Browser / Flutter app ──HTTPS (Cloudflare)──> Render web service: Next.js 15 (single Node process)
                                                ├─ Server Actions (lib/actions.ts, admin, crm)
                                                ├─ /api/app/[fn], /api/app/admin/[fn]  (JSON wrapper over the same actions)
                                                ├─ /api/integrations/{meta/webhook, cron, youtube/*}
                                                ├─ In-memory store (db()) ── mutate() ── diff ──> Render PostgreSQL (JSONB rows)
                                                └─ Uploads ──> Cloudinary
GitHub Actions (every 10 min) ──> GET /api/health  +  /api/integrations/cron (Bearer CRON_SECRET)
Meta (WhatsApp/IG/FB) ──webhook──> /api/integrations/meta/webhook ; outbound Graph API
Anthropic API (optional AI replies), YouTube Data API (OAuth, sealed refresh token)
```

---

# Part D: Findings

## D.1 Findings index (grouped by root cause)

| ID | Sev | Title | Label | Priority |
|---|---|---|---|---|
| **Root cause 1: deliberate stubs are reachable by real customers** |||||
| PAY-01 | Critical | Online payments are simulated, but orders and memberships are marked **paid**; a fake card form asks for CVV | CONFIRMED IN CODE | P0 |
| AUTH-01 | High | Phone OTP is shown but no SMS is sent; the app's only "forgot password" path is OTP, so there is no account recovery | VERIFIED + CODE | P0 |
| LEG-01 | High | No Terms/Privacy/Refund/Shipping/Grievance pages; links are `#`; live contact details are empty | VERIFIED | P0 |
| PRIV-01 | High | No account-deletion flow (Google Play requirement for apps with sign-up) | CONFIRMED IN CODE | P0 (before Play) |
| FE-01 | Medium | UI promises that are not true: "COD available" always, hardcoded 14-day / free-delivery figures, footer links to login-only pages, size guide to /shop | CONFIRMED IN CODE | P1 |
| DATA-01 | Low | Test product "jk" is live on the production catalog | VERIFIED | P0 (2 min) |
| **Root cause 2: abuse and access controls sized for a demo** |||||
| SEC-01 | High | Public repo documents the demo admin `admin@threadly.dev` and its password; seeded unless `DEMO_DATA=false` | SUSPECTED (prod state unknown) | P0 (confirm) |
| SEC-02 | Medium | Login throttle is per email, in memory: lets anyone lock the admin out, allows no-IP-limit spraying, writes the DB on each failure | CONFIRMED IN CODE | P1 |
| SEC-03 | Medium | Unverified sign-ups earn welcome and referral coins that are redeemable at checkout | CONFIRMED IN CODE | P1 |
| SEC-04 | Low | No HSTS or CSP; `x-powered-by` exposed | VERIFIED | P2 |
| SEC-05 | Low | Google sign-in would link to an existing unverified email account (pre-account takeover); dormant | CONFIRMED IN CODE | P3 |
| SEC-06 | Low | PostgreSQL TLS with `rejectUnauthorized:false` | CONFIRMED IN CODE | P3 |
| SEC-07 | Low | Cron secret accepted in `?token=` (lands in logs); GET performs writes | CONFIRMED IN CODE | P3 |
| SEC-08 | Low | `npm audit`: high-severity postcss advisories inside next 15.5.29 (build-time, CSS not user-controlled) | VERIFIED | P2 |
| PRIV-02 | Medium | App: session in plain SharedPreferences, Android backup on, private data still cached after logout | CONFIRMED IN CODE | P1 |
| PRIV-03 | Low | Backup JSON contains password hashes, Meta tokens and the fallback session secret; instructions say `mysqldump` | CONFIRMED IN CODE | P2 |
| PRIV-04 | Low | Meta Pixel and CAPI with no consent or notice text | CONFIRMED IN CODE | P2 |
| **Root cause 3: single-process in-memory store** |||||
| DB-01 | High (growth) | Every write serializes and diffs the whole store: ~100 ms at 20k orders, ~300 ms and 440 MB heap at 60k | VERIFIED (benchmark) | P2 (plan now) |
| DB-02 | Medium | `unshift` changes every row's `pos`: 2,001 rows rewritten per new WhatsApp/IG message; analytics is one 3,000-event JSON row | VERIFIED (benchmark) | P1 |
| DB-03 | High | Backups and disaster recovery unknown (Render plan, PITR, restore never tested) | SUSPECTED | P0 (confirm) |
| **Root cause 4: operations without a safety net** |||||
| REL-01 | Medium | Single free-tier style instance kept awake by a GitHub cron; cold starts and drift | SUSPECTED | P1 |
| REL-02 | Medium | Cron runner: the first failing step aborts every later step (delivery, posts, purge, YouTube) | CONFIRMED IN CODE | P1 |
| REL-03 | Medium | No error monitoring or alerting on web or app | CONFIRMED IN CODE | P1 |
| REL-04 | Low | Cloudinary upload `fetch` has no timeout | CONFIRMED IN CODE | P3 |
| OPS-01 | Medium | No CI build/typecheck/test; no `engines`; infrastructure not in code | CONFIRMED IN CODE | P1 |
| TEST-01 | Medium | No tests for auth, actions, routes or checkout; Flutter has 18 lines of tests | CONFIRMED IN CODE | P1 |
| **Root cause 5: mobile release configuration** |||||
| MOB-01 | High | Release build silently signs with the debug key; no upload keystore exists | VERIFIED | P0 (before Play) |
| MOB-02 | Medium | Default API base is `http://10.0.2.2:3000`; cleartext allowed in all builds; README release command uses `env.usb.json` | CONFIRMED IN CODE | P1 |
| MOB-03 | Medium | HTML error pages (Render 502/503) surface as "FormatException" and skip the offline cache | CONFIRMED IN CODE | P1 |
| MOB-04 | Medium | iOS: no `NSPhotoLibraryUsageDescription`, so the image picker crashes | CONFIRMED IN CODE | P2 (iOS only) |
| **Other** |||||
| PERF-01 | Medium | 9 font preloads, all 3 hero images preloaded, `public/` images `max-age=0`, no page caching | VERIFIED | P1 |
| FE-02 | Low | Cart drawer focus not managed; soft-404 on missing product; developer message on login; Hindi mostly untranslated | VERIFIED + CODE | P2 |
| INT-01 | Low | WhatsApp after-hours reply skipped when AI is on with no API key (fix in progress, uncommitted) | CONFIRMED IN CODE | P1 (commit) |
| INT-02 | Low | YouTube `autoPublish` setting never read (removal in progress, uncommitted) | CONFIRMED IN CODE | P3 |
| CQ-01 | Low | Stale MySQL docs, unused `mysql2`, `p.views++` outside `mutate()`, leftover `com.threadly` namespace, very large Flutter screens | CONFIRMED IN CODE | P3 |

## D.2 Findings detail

### PAY-01: Online payments simulated but marked paid · Critical · CONFIRMED IN CODE
- **Evidence:**
  - `lib/actions.ts:390` has the comment `// shortcut: payment is simulated`.
  - `:397` sets `payment: { status: method === "cod" ? "pending" : "paid", txnId: "pay_<random>" }`.
  - Memberships do the same at `lib/actions.ts:544-553`.
  - Web checkout offers UPI, card, netbanking and wallet (`app/(shop)/checkout/Checkout.tsx:17-22`). It collects card number, expiry and CVV (`:158-167`), shows "Demo gateway… Try 4111 1111 1111 1111" (`:167`), and has a "Pay ₹X" button after a fake 1.4 s wait (`:69`, `:184`).
  - The app offers the same (`mobile/lib/screens/cart.dart:370-372`).
  - The Meta Purchase event fires for these orders (`lib/actions.ts:403`).
- **Impact:**
  - Any customer can get goods without paying.
  - Revenue, dashboard and ad-conversion data are wrong.
  - A card form that asks for a CVV on a non-gateway page looks like phishing, which risks Google Safe Browsing flags and loss of customer trust.
- **Fix:**
  - Now (S): show only COD in production, behind an env flag such as `PAYMENTS_ONLINE=false`, on web and app. Remove the demo hint and block non-COD methods server-side in `placeOrder` and `buyMembership`.
  - Later (L): integrate Razorpay. Create the order server-side, mark it `paid` only from a signature-verified webhook or verify call, and handle the pending/failed state.
- **Effort:** S now, L for the gateway.

### AUTH-01: OTP never delivered; no password recovery · High · VERIFIED + CONFIRMED IN CODE
- **Evidence:**
  - The live `/login` shows a "Phone OTP" tab.
  - `lib/actions.ts:135-137` only `console.log`s the code, and the browser receives `devCode` only outside production.
  - The UI says "Code sent via SMS" (`login/page.tsx:63`).
  - The app's "Forgot password? Use OTP" (`mobile/lib/screens/account.dart:618`) is the only recovery path. There is no email reset.
  - Side effect: anyone who can read Render logs can sign in as any phone number, including an admin who has a phone set.
- **Impact:** customers who choose phone login, or who forget their password, are locked out.
- **Fix:** hide the OTP tab and recovery link unless an SMS provider env is set. Integrate MSG91 or Twilio with a DLT-registered template. Stop logging the code in production.
- **Effort:** S to hide, M to integrate.

### LEG-01: No legal or contact pages · High · VERIFIED
- **Evidence:**
  - No `/terms`, `/privacy`, `/refund*`, `/shipping*` or `/contact` route exists under `app/`.
  - `login/page.tsx:133` uses `href="#"`; the live page has 2.
  - The live `/api/app/config` returns `contact: {email:"", phone:"", address:"", whatsapp:""}`.
  - The site promises "Easy 14-day returns" (`app/(shop)/page.tsx:82`).
- **Impact:**
  - Consumer Protection (E-Commerce) Rules 2020 require seller identity, address, a grievance officer and a refund policy.
  - Razorpay, PayU and Cashfree onboarding and the Play listing need privacy and terms URLs.
- **Fix:** add 5 static Server Component pages built from `brand.legal` and `brand.contact`, add a footer "Policies" column, and fill in contact details and GSTIN in Admin → Branding.
- **Effort:** M (mostly writing the policy text).

### PRIV-01: No account deletion · High (Play blocker) · CONFIRMED IN CODE
- **Evidence:** grep for `deleteAccount` / "delete account" in `lib`, `app` and `mobile/lib` finds nothing relevant.
- **Impact:** Google Play requires both an in-app path and a web URL to request account deletion for apps that create accounts. DPDP also gives users an erasure right.
- **Fix:** add a "Delete my account" action. Anonymise the user (keep orders for GST and accounting with the name and phone removed), bump `tokenVersion`, and add a public `/account-deletion` page.
- **Effort:** M.

### SEC-01: Publicly known demo admin credentials · High · SUSPECTED
- **Evidence:**
  - The repo is public (VERIFIED).
  - `lib/seed.ts:112` creates `admin@threadly.dev` with `Admin@123` whenever the DB is empty and `DEMO_DATA` is not `false` (`.env.example:16` defaults to `true`).
  - AGENTS.md and `login/page.tsx:80-82` print the credentials.
  - The prod catalog is real and demo logins are hidden, so prod was probably set up deliberately. But whether the seeded admin, demo and rider users still exist cannot be checked without logging in, which is out of scope.
- **Impact:** if that admin exists, anyone gets full admin: orders, customer PII, Meta tokens and the backup download.
- **Fix:**
  - Check now: in Admin → Customers, search for `threadly.dev`, then block or delete any match and change the passwords.
  - Code fix: on production start, refuse to start, or auto-block, any user whose hash matches a seed password.
- **Effort:** S.

### SEC-02: Weak login throttling · Medium · CONFIRMED IN CODE
- **Evidence:** `lib/actions.ts:29-46` and `:92-101` keep an in-memory map keyed by email (10 failures per 15 min) and write a `login_failed` activity row on every failure.
- **Impact:**
  - Anyone can lock the owner out for 15 minutes, repeatedly, by typing the admin email wrong 10 times.
  - With no per-IP limit, password spraying across many emails is unthrottled.
  - Each failure is a full-store DB write (see DB-01).
  - The limit resets on every deploy or restart.
- **Fix:** key by IP plus email, using `x-forwarded-for` / `cf-connecting-ip`. Stop the DB write for failures, or sample it. Optionally add Cloudflare rate-limit rules on `/login` and `/api/app/login`.
- **Effort:** S.

### SEC-03: Coin farming via unverified sign-ups · Medium · CONFIRMED IN CODE
- **Evidence:**
  - `register` (`lib/actions.ts:69-90`) needs no email or phone verification.
  - `onboard` credits `welcomeCoins` and, with any referral code, `refereeCoins` (`:55-66`).
  - Coins are redeemed at checkout (`:383-384`).
- **Impact:** scripted accounts multiply discounts. It is limited today by COD, but becomes real money once online pay or coupons scale.
- **Fix:** credit welcome and referral coins only after the first delivered order, or after phone verification once SMS works. Cap coins per order, which may already exist; confirm in retention settings.
- **Effort:** S.

### SEC-04: Missing HSTS and CSP · Low · VERIFIED
- **Evidence:** prod response headers have XFO, nosniff, Referrer and Permissions, but no `Strict-Transport-Security` and no `Content-Security-Policy`. `x-powered-by: Next.js` is present.
- **Fix:**
  - In `next.config.ts`, add `Strict-Transport-Security: max-age=31536000; includeSubDomains`.
  - Add a report-only CSP allowing self, Cloudinary, connect.facebook.net and the Google fonts origin.
  - Set `poweredByHeader: false`.
- **Effort:** S.

### SEC-05 / SEC-06 / SEC-07 / SEC-08 · Low
- **SEC-05:** `app/api/auth/google/callback/route.ts:28` links Google logins to an existing account by email. Because registration does not verify email, an attacker could pre-create a victim's account and keep password access after the victim later uses Google. Dormant (Google is not configured, VERIFIED). **Fix:** when linking to an account that has a `passwordHash` and no `googleId`, require the password once, or verify email at registration.
- **SEC-06:** `lib/db.ts:46` uses `ssl: { rejectUnauthorized: false }`. Acceptable on Render's private network. **Fix:** use the internal URL (no TLS needed) or pin the CA.
- **SEC-07:** `app/api/integrations/cron/route.ts:14` accepts `?token=`. **Fix:** accept only the Bearer header, and make the route POST-only once the workflow uses POST.
- **SEC-08:** `npm audit` reports postcss <=8.5.22 in `node_modules/next/node_modules`, with XSS-in-stringify and source-map file-read advisories. This is exploitable only if attacker-controlled CSS is processed at build time, which is not the case here. **Fix:** move to the next 15.5.x patch that bumps postcss, or plan the Next 16 upgrade. Do not run `npm audit fix --force` blindly.

### PRIV-02: App session and cache exposure · Medium · CONFIRMED IN CODE
- **Evidence:**
  - The session cookie is stored in SharedPreferences (`mobile/lib/api.dart:27,49`).
  - `AndroidManifest.xml` has no `allowBackup="false"`.
  - `clearPrivateCache` (`api.dart:188-194`) leaves the rewards, membership, tickets, deliveries and `track?q=` caches behind.
- **Impact:** on shared or rooted phones, and through cloud backups, an admin session token or a customer's data can leak.
- **Fix:** use `flutter_secure_storage` for the session and `allowBackup="false"`. On logout, clear every `cache:` key except a public allowlist.
- **Effort:** S/M.

### PRIV-03 / PRIV-04 · Low
- **PRIV-03:** `app/admin/backup/route.ts` dumps the full `db()`. That includes password hashes, Meta/WhatsApp tokens, the sealed YouTube token and `secret`. The page text admits this, but the restore guidance still says `mysqldump` (`app/admin/database/page.tsx:91`). **Fix:** fix the docs to say `pg_dump`. Optionally strip integration tokens from the download.
- **PRIV-04:** the Meta Pixel and CAPI (hashed email and phone, `lib/meta.ts:149-150`) run with no notice. **Fix:** a short notice in the privacy policy, and a consent toggle if marketing pixels are enabled.

### DB-01: Whole-store diff on every write · High (for growth) · VERIFIED by local benchmark
- **Evidence:**
  - `lib/db.ts:130-156`: every `mutate()` runs `diff()` (`lib/store-diff.ts:39`), which `JSON.stringify`s every record in every collection, inside a serialized chain.
  - Benchmark (notes.md): 2k orders take 11 ms per write; 20k orders take ~100 ms (17.7 MB store, 151 MB heap); 60k orders take ~300 ms (52.6 MB, 439 MB heap).
- **Impact:**
  - The event loop is blocked for each write.
  - The ceiling is roughly 10 writes per second at 20k orders, counting orders, logins, webhooks and analytics flushes together.
  - Memory approaches Render's 512 MB tier at ~60k orders.
  - Horizontal scaling is not possible, because each instance reloads the full store when the version changes.
- **Fix (staged):**
  1. Short term: keep a dirty-set per collection, marked inside `mutate` helpers, so only touched collections are diffed.
  2. Medium term: move `orders`, `analytics` and `integrationMessages` to real per-row queries.
  - Fine for current size; plan before ~10k orders.
- **Effort:** M (dirty-set), L (move off in-memory).

### DB-02: `unshift` rewrites whole tables · Medium · VERIFIED
- **Evidence:**
  - `pos` is part of the compared cell (`store-diff.ts:33`).
  - `queueMessage` does `list.unshift` (`lib/automation-core.ts:323`), so the benchmark shows **2,001 rows upserted** for one new message.
  - Analytics is a single settings row of up to 3,000 events (`lib/server-utils.ts:145-153`), rewritten on every 5 s flush.
  - Coupons and campaigns use `unshift` too.
- **Impact:** each inbound or outbound WhatsApp message is about a 2,000-row transaction, which means slow webhooks, DB load and WAL growth.
- **Fix:** append (`push`) and sort at read time, or drop `pos` from the compared cell for append-only collections. Move analytics to its own table.
- **Effort:** S/M.

### DB-03: Backups and DR unknown · High · SUSPECTED
- **Evidence:**
  - No backup automation in the repo. The only backup is the manual admin JSON download.
  - The Render plan is not visible. Render's free Postgres expires after 30 days and has no backups; paid plans have daily backups and PITR on higher tiers.
  - Restore has never been tested.
- **Fix:**
  - Confirm the plan, and use paid Postgres with backups.
  - Add a weekly `pg_dump` (GitHub Action to private storage, or Render cron).
  - Do one restore drill into a scratch DB.
  - Cloudinary holds the images; the product URLs live in the DB.
- **Effort:** S.

### REL-01: Instance kept warm by GitHub cron · Medium · SUSPECTED
- **Evidence:** `.github/workflows/keep-alive.yml` pings every 10 minutes "so the free instance doesn't sleep".
- **Impact:**
  - GitHub delays scheduled runs (often 10-30 min) and disables them after 60 days without repo activity, so the instance can sleep. The first visitor then waits 30-60 s, and the app shows "offline" with its 12 s timeout.
  - Cron jobs (message delivery, scheduled posts) inherit the same delays.
- **Fix:** move to a paid always-on instance and a Render Cron Job, or an external monitor such as UptimeRobot, which also gives alerting.
- **Effort:** S (cost decision).

### REL-02: Cron chain aborts on first failure · Medium · CONFIRMED IN CODE
- **Evidence:** in `lib/integrations.ts:418-428`, `queueAbandonedCarts`, `deliverQueuedMessages`, `publishDuePosts`, `purgeOldChats` and `ytDaily` are awaited without a per-step catch. Only insights, WhatsApp health and the status reminder are guarded.
- **Impact:** one Meta or YouTube error stops queued WhatsApp delivery and scheduled posts for every run until it clears.
- **Fix:** wrap each step with `.catch(log)` and return the per-step status.
- **Effort:** S.

### REL-03: No error monitoring · Medium · CONFIRMED IN CODE
- **Evidence:** errors only go to `console.error`. There is no Sentry, Crashlytics or alerting (the grep found none). The Flutter app has no `FlutterError.onError`.
- **Fix:** Sentry free tier for Next and Flutter, plus an uptime alert. The Telegram `notifyAdmin` already exists and could carry 5xx alerts.
- **Effort:** S/M.

### REL-04 · Low
- **Evidence:** `lib/server-utils.ts:96` calls the Cloudinary `fetch` with no `AbortSignal.timeout`, so a hung upload holds the request.
- **Fix:** add a 30 s timeout.

### OPS-01: No CI or infrastructure-as-code · Medium · CONFIRMED IN CODE
- **Evidence:**
  - The only workflow is the keep-alive.
  - `package.json` has no `engines` field, although `npm run check` needs Node >= 22.6.
  - There is no `render.yaml`.
- **Fix:** add a workflow on push that runs `npm ci`, `tsc`, `npm run check` and `next build`. Add `"engines": {"node": ">=22.6"}` and a `render.yaml` describing the service, its env names and health check path.
- **Effort:** S.

### TEST-01: Thin tests on money and auth paths · Medium · CONFIRMED IN CODE
- **Evidence:**
  - `scripts/selfcheck.ts` covers pricing, sizes, delivery, crypto, seed and diff.
  - Nothing exercises `placeOrder`, `login`, the role guards, or the `/api/app` CSRF guard.
  - `mobile/test/state_test.dart` is 18 lines.
- **Fix:** add assert-based checks for the role table (every POSTS entry rejects a customer) and for `placeOrder` stock, coupon and COD rules, run against JSON-file mode in a temp `DATA_DIR`. In Flutter, test `Api` handling of HTML 502, 401 and the cache fallback.
- **Effort:** M.

### MOB-01: Debug-signed release · High · VERIFIED
- **Evidence:** `mobile/android/app/build.gradle.kts:51` picks `release` signing only if `key.properties` exists. It does not exist (VERIFIED), so the build silently uses the debug key.
- **Fix:** create the upload keystore and back it up in two places. Make a release build fail when `key.properties` is missing. Enrol in Play App Signing.
- **Effort:** S.

### MOB-02: Unsafe defaults for the API base · Medium · CONFIRMED IN CODE
- **Evidence:**
  - `mobile/lib/api.dart:8-9` defaults to `http://10.0.2.2:3000`.
  - `network_security_config.xml:6-10` permits cleartext in every build type.
  - `env.json` (prod, HTTPS) is git-ignored, while `env.usb.json` (localhost) is committed.
- **Fix:** with `kReleaseMode`, require an https base and fail fast. Move cleartext to `src/debug`.
- **Effort:** S.

### MOB-03: FormatException on HTML errors · Medium · CONFIRMED IN CODE
- **Evidence:** `_unwrap` calls `jsonDecode` with no try (`api.dart:53`), from `_fetch` (`:111`) and `_send` (`:147`). Only `postBytes` handles it.
- **Fix:** catch `FormatException` and throw `ApiError('Server unavailable (${status})')`. GETs should fall back to the cached copy.
- **Effort:** S.
- **Note:** the uncommitted `api.dart` change, which also clears the stored session on 401, is correct and should be committed.

### MOB-04: iOS picker crash · Medium (iOS only) · CONFIRMED IN CODE
- **Evidence:** `ios/Runner/Info.plist` has no `*UsageDescription` keys, but `image_picker` is used (`screens/product.dart:593`, `admin/common.dart:69-75`).
- **Fix:** add `NSPhotoLibraryUsageDescription`.
- **Effort:** S.

### PERF-01: Front-end loading and caching · Medium · VERIFIED
- **Evidence:**
  - The live `Link` header has 9 font preloads: `app/layout.tsx:15-20` declares 5 families, including 5 weights of Poppins. The comment at `:15` claims only the active font downloads, which is wrong while `preload` stays true.
  - All 3 hero images are preloaded (`components/HeroCarousel.tsx:58,65`).
  - `/products/*.webp` is served with `max-age=0` (20 MB in `public/`).
  - HTML is `no-store`, because the root layout reads cookies, so every page is dynamic.
- **Fix:**
  - Set `preload: false` on the fonts that are not active, or load only the chosen preset.
  - Lazy-load slides 2-3 and give slide 1 `fetchPriority="high"`.
  - Add a `headers()` rule giving `/products/*` and `/cloths/*` `max-age=31536000, immutable`.
  - Longer term, move per-user bits out of the root layout so catalog pages can use ISR.
- **Effort:** S (first three), L (ISR).

### FE-01: Misleading storefront promises · Medium · CONFIRMED IN CODE
- **Evidence:**
  - `components/pdp/ProductView.tsx:147` always says "Cash on Delivery available", but COD depends on the city and is capped at ₹10,000 (`lib/actions.ts:363,367`).
  - Free delivery on the product page uses the hardcoded `DELIVERY.standard.freeAbove`, while the homepage uses the admin setting.
  - "14-day" is hardcoded (`page.tsx:82`).
  - Footer (`app/(shop)/layout.tsx:29`): Size guide goes to `/shop`; Track goes to `/account/orders` (login only), although public `/track` exists; Contact goes to `/account/support` (login only).
  - The homepage says "Secure checkout: UPI, cards & COD" (`page.tsx:83`).
- **Fix:** read the delivery and return settings from the data, reword the COD line, and point Track to `/track` and Contact to `/contact`. Remove "Size guide" or add a size-chart page. Remove UPI and cards from the copy while PAY-01 stands.
- **Effort:** S.

### FE-02 · Low
- **Cart drawer:** no focus move or trap (`components/CartDrawer.tsx:22`).
- **Soft 404:** `/product/<missing>` returns 200 with noindex (VERIFIED).
- **Developer message:** the Google error text tells customers to edit `.env.local` (`login/page.tsx:10`).
- **Hindi:** the switcher translates only 38 keys; checkout, account and login stay English.
- **Fix:** small fixes for each, or hide the language switcher.

### DATA-01: Test product live · Low · VERIFIED
- **Evidence:** `GET /api/app/products` lists "jk" (brand "jk", ₹1207) first on production.
- **Fix:** deactivate or delete it in Admin → Products.

### INT-01 / INT-02 · Low · CONFIRMED IN CODE (at HEAD)
- **INT-01:** `lib/wa-agent.ts` returned early when `aiReplies` and a knowledge base were set, even with no `ANTHROPIC_API_KEY`, so the after-hours reply never went out. The working copy adds `llmConfigured()`. **Fix:** commit it.
- **INT-02:** `youtube.autoPublish` was saved but never read. The working copy removes it. **Fix:** commit it; also drop it from `lib/types.ts:435` and `automation-core.ts:156`.

### CQ-01 · Low
- **Stale MySQL references:** README, `instrumentation.ts`, `store-diff.ts` comments and `app/admin/database/page.tsx:91`. `mysql2` is unused in `package.json`.
- **State mutated outside `mutate()`:** `app/api/app/[fn]/route.ts:62` does `p.views++` on the `db()` object, breaking the "never edit `db()`" rule. The count is lost, or gets written by an unrelated later mutate.
- **Leftover namespace:** Android `namespace` is still `com.threadly.store_app`.
- **Large files:** seven Flutter screens exceed 1,000 lines and use untyped `Map` casts, so a server shape change crashes them.
- **Fix:** hygiene pass. Low priority.

---

# Part E: Recommendations (by root cause)

1. **Stubs gated by config.** One rule: any stub (online pay, OTP, Google) is hidden unless its provider env is present. That removes PAY-01, AUTH-01 and part of FE-01 in one small change. Then add the real Razorpay and MSG91 integrations.
2. **Launch paperwork as product.** Legal pages, contact details, account deletion and the privacy notice. Together these unlock gateway KYC and the Play Store.
3. **Harden what is cheap:** confirm the demo admin is gone, add IP-aware login throttling, credit coins after the first delivery, add HSTS and CSP.
4. **Know your recovery story:** confirm the Render DB plan and backups, do one restore drill, use paid always-on hosting with a Render cron, and add Sentry plus an uptime alert.
5. **Keep the in-memory design, but stop the waste:** append instead of `unshift`, put analytics in its own table, then diff only touched collections. Revisit the architecture before ~10k orders.
6. **CI before features:** a push workflow (tsc, check, build) and a handful of role and checkout asserts. Most of the guards above would then be locked in.
7. **Mobile release hygiene:** keystore, https-only release base, error decoding, secure session storage, cache clearing on logout.

---

# Part F: Scores

**Hard caps applied:**
- An open Critical in money flow caps Functionality at 4 and **Overall at 5**.
- Unconfirmed backups cap Reliability at 5.
- No automated tests on money or auth paths caps Testing at 4.
- An unconfirmed publicly known admin credential caps Security at 6.

| Category | Weight | Score /10 | Weighted | Note |
|---|---|---|---|---|
| Functionality | 15 | 4 (cap) | 0.60 | Core works; payments, OTP and recovery stubbed |
| Security | 15 | 6 (cap) | 0.90 | Strong fundamentals; SEC-01 unconfirmed, weak throttling |
| Privacy & compliance | 10 | 3 | 0.30 | No legal pages, no account deletion |
| Database | 8 | 5 | 0.40 | Correct and transactional; O(store) writes, backups unknown |
| Backend | 8 | 7 | 0.56 | Clean validation and guards; fragile cron chain |
| Frontend | 7 | 6 | 0.42 | Good SEO and error pages; misleading copy |
| Performance | 7 | 5 | 0.35 | Preload bloat, no caching, write ceiling |
| Reliability | 8 | 5 (cap) | 0.40 | Single instance, no monitoring |
| DevOps | 6 | 4 | 0.24 | No CI or IaC; secrets hygiene good |
| Integrations | 5 | 7 | 0.35 | Meta webhook and OAuth done right; two small bugs being fixed |
| Testing | 6 | 3 | 0.18 | Pure-logic asserts only |
| Code quality | 5 | 6 | 0.30 | Clear conventions; stale docs, huge Flutter screens |
| **Overall** | 100 | | **5.0** | Cap of 5 applies, so **5.0 / 10** |

---

# Part G: Roadmap

| Priority | Item | IDs | Effort |
|---|---|---|---|
| **P0: before taking real orders** | Hide UPI, card, netbanking and wallet on web and app; reject them server-side; remove the demo-card text and the "UPI, cards" copy | PAY-01, FE-01 (part) | S (½ day) |
| P0 | Hide Phone OTP and "Forgot password? Use OTP" until SMS exists; add an email-based reset or a "contact us to reset" fallback | AUTH-01 | S–M (½–1 day) |
| P0 | Terms, Privacy, Refund, Shipping and Contact pages; footer links; fill in brand contact and GSTIN | LEG-01 | M (1–2 days incl. text) |
| P0 | Confirm no `@threadly.dev` users in prod; block or delete them; rotate any shared passwords | SEC-01 | S (15 min) |
| P0 | Confirm the Render DB plan and backups; take one `pg_dump` now | DB-03 | S (1 h) |
| P0 | Delete or deactivate test product "jk" | DATA-01 | S (2 min) |
| **P0: before the Play Store** | Upload keystore and fail-closed signing; https-only release base | MOB-01, MOB-02 | S (½ day) |
| P0 (Play) | Account deletion (in-app and web page) | PRIV-01 | M (1 day) |
| **P1: first 2 weeks** | IP plus email login throttle; no DB write per failure | SEC-02 | S |
| P1 | Coins only after first delivered order | SEC-03 | S |
| P1 | Per-step try/catch in the cron runner | REL-02 | S |
| P1 | Sentry (web and app) and uptime alert; always-on instance plus Render cron | REL-01, REL-03 | S–M |
| P1 | CI workflow, `engines`, `render.yaml` | OPS-01 | S |
| P1 | Role-guard and `placeOrder` asserts; Flutter `Api` tests | TEST-01 | M |
| P1 | `push` instead of `unshift`; analytics table | DB-02 | S–M |
| P1 | App: decode errors, secure session, logout cache clearing; commit the api.dart 401 fix | MOB-03, PRIV-02 | S |
| P1 | Font and hero preloads, static asset cache headers | PERF-01 | S |
| P1 | Fix product-page COD and free-delivery copy, footer links | FE-01 | S |
| P1 | Commit the WhatsApp after-hours fix | INT-01 | S |
| **P2: next month** | Razorpay integration with webhook-verified payment | PAY-01 | L (3–5 days) |
| P2 | SMS OTP provider (MSG91/Twilio, DLT) | AUTH-01 | M |
| P2 | Dirty-set diffing; plan per-row tables for orders and messages | DB-01 | M–L |
| P2 | HSTS, CSP (report-only first), `poweredByHeader:false`; Next patch for postcss | SEC-04, SEC-08 | S |
| P2 | Privacy notice for Pixel; backup docs to `pg_dump` | PRIV-03, PRIV-04 | S |
| P2 | iOS usage strings; cart drawer focus; developer message; Hindi or hide the switcher | MOB-04, FE-02 | S–M |
| **P3: backlog** | Google link-by-email hardening; PG CA pinning; cron Bearer-only; Cloudinary timeout | SEC-05/06/07, REL-04 | S each |
| P3 | Remove `mysql2` and MySQL docs, `views++` outside mutate, namespace, split large Flutter screens | CQ-01, INT-02 | M |

---

# Part H: Go-live checklist

**Before taking real orders:**
- [ ] Only COD is selectable on web and app; the server rejects other methods (PAY-01)
- [ ] OTP tab and OTP recovery are hidden, or SMS is wired (AUTH-01)
- [ ] `/terms`, `/privacy`, `/refund-policy`, `/shipping-policy` and `/contact` are live and linked; no `href="#"` remains (LEG-01)
- [ ] Brand contact email, phone, address, GSTIN and grievance officer are filled in (LEG-01)
- [ ] No `@threadly.dev` accounts in prod; `DEMO_DATA=false` on Render (SEC-01)
- [ ] `NODE_ENV=production`, `SESSION_SECRET` (>=16 chars), `APP_URL=https://…` and `CRON_SECRET` are set on Render (CRON_SECRET VERIFIED by the 401)
- [ ] Postgres plan has automatic backups; one manual `pg_dump` is stored offsite; a restore has been tried once (DB-03)
- [ ] The test product is removed (DATA-01)
- [ ] An uptime alert is configured on `/api/health` (REL-03)

**Before the Play Store:**
- [ ] Release keystore created and backed up; build fails without it (MOB-01)
- [ ] App built with `--dart-define-from-file=env.json` (https); release refuses http (MOB-02)
- [ ] Account deletion in-app plus a public URL; privacy policy URL in the Play Console (PRIV-01, LEG-01)
- [ ] Data-safety form matches reality: Meta Pixel/CAPI, phone and email collection
- [ ] `versionCode` bumped; target SDK confirmed >= 35 (`flutter build appbundle` output)

---

# Part I: Open questions (need the owner or the Render dashboard)

1. **Render plan:** is the web service free or paid? Which Postgres plan, and are backups or PITR on? (DB-03, REL-01)
2. **Demo accounts:** do `admin@threadly.dev`, `demo@threadly.dev` or `rider@threadly.dev` exist in the production database? (SEC-01)
3. **Render env:** is `NODE_ENV=production` set (Render sets it for Node by default), and is `DEMO_DATA=false` set? Is `SESSION_SECRET` set, as opposed to relying on the DB-stored fallback?
4. **GitHub secret:** is `CRON_SECRET` set as a repository secret? If not, the cron step in keep-alive is skipped and queued WhatsApp messages and scheduled posts never run. (`gh` was not authenticated here.)
5. **Payments:** is Razorpay (or another gateway) planned, and will the store run COD-only until then?
6. **SMS:** which provider (MSG91 or Twilio), and is DLT registration done?
7. **Policy text:** who writes the legal text, and who is the grievance officer to list?
8. **Repo visibility:** is the public repo intentional? It is fine with no secrets inside, but it publishes the demo credentials and the full admin surface.
9. **iOS:** is iOS in scope for launch? If not, MOB-04 can wait.
