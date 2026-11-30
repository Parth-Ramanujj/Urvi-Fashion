# Code review — 2026-11-30

Scope: the whole website (Next.js app, `lib/`, API routes). The Flutter app in `mobile/` was not reviewed.
Method: four parallel reviews (data layer & auth, storefront, admin & app API, CRM integrations). Each finding was checked against the code path and its callers before it was fixed.

Status legend: ✅ fixed in this pass · 📝 noted, not fixed (needs a decision or a larger change)

## What was already solid

- Money is re-priced on the server (`priceLines`). Client prices are never trusted, and quantity is clamped to 1–10.
- Stock is re-checked inside `mutate()` in `placeOrder`, so concurrent orders cannot oversell.
- Order, invoice and ticket access is scoped to the owner. Riders can only update orders assigned to them.
- Every `"use server"` admin export calls `requireUser("admin")`. The `[fn]` API routes dispatch only from fixed allow-lists.
- Cookies are httpOnly, SameSite=Lax and Secure in production. HMAC and password compares are timing-safe. SQL is parameterised.
- File serving blocks path traversal. Uploads are limited by type and size. JSON-LD escapes `<`. The CSV export neutralises formula injection.

## Critical / High

| # | Area | Issue | Status |
|---|------|-------|--------|
| 1 | Admin | Every admin page relied only on `app/admin/layout.tsx` for its auth check. Next.js does not re-run a layout on client-side navigation, so a partial-render request could fetch an admin page's data (all customers, orders, addresses) without the role check. | ✅ every `app/admin/**/page.tsx` now calls `pageUser(..., "admin")` |
| 2 | Data | `loadSql` read the version **after** the tables. A commit landing in between left old rows tagged with the new version, and the next write overwrote the other server's commit (lost stock or coins). Multi-server PostgreSQL only. | ✅ version is read first |
| 3 | Data | `/api/analytics` (public, no limit) took the global write lock for **every** page view, so checkout and login queued behind analytics. | ✅ events are buffered and written in one batch every 5s, with a capped buffer |
| 4 | CRM | WhatsApp queue: a slow batch passed the 120s reclaim window and a second worker re-sent the same messages. The idempotency key was random, and there was no attempt limit. | see CRM section |

## Medium

| # | Area | Issue | Status |
|---|------|-------|--------|
| 5 | Admin | `saveCoupon` with no `type` stored a **percent** coupon without the 90% cap, so a 100%-off coupon was possible via the admin API. | ✅ |
| 6 | Admin | CSV import turned an explicit stock of `0` into `10`, so sold-out items came back in stock. | ✅ |
| 7 | Storefront | Login `?next=/%09/evil.com` redirected to an external site after sign-in (browsers strip tabs, making `//evil.com`). | ✅ `next` is resolved with `URL` and must be same-origin |
| 8 | Storefront | Unlimited reviews per user per product (rating manipulation, upload abuse); reviews were allowed on hidden products. | ✅ one review per product, live products only (checked again inside the write lock) |
| 9 | Storefront | One-per-user coupons (BDAY, REF, …) were only checked on a snapshot, so two parallel checkouts could both redeem one. | ✅ re-checked inside `mutate` |
| 10 | Data | `/api/health` (public) ran the full admin diagnostics: `COUNT(*)` on every table plus 24 orphan joins. | ✅ new cheap `ping()` (`SELECT 1`) |
| 11 | Data | Password checks used `scryptSync` on the login path, so about 20 wrong-password requests per second stalled the whole Node process. | ✅ `verifyPasswordAsync` on login and change-password |
| 12 | Data | The login rate-limit map was never pruned, so spraying random emails grew memory forever. | ✅ expired entries are swept |
| 13 | Data | After a failed `mutate`, the rollback restored un-migrated data. | ✅ `migrate()` re-applied after rollback |
| 14 | Admin | Retention segments and the customers list were O(customers × orders) and ran on every page load. Segments also run inside the write lock. | ✅ one pass via `spendByUser()` |
| 15 | Auth | Google sign-in links to any existing account with the same email, and email/password sign-up never verifies the email. An attacker can pre-register a victim's email and keep password access after the victim signs in with Google. | 📝 needs a product decision (email verification, or ask for the password on first Google link) |
| 16 | Data | `mutate()` edits the live in-memory store before `COMMIT`, so concurrent readers can briefly see data that is later rolled back. | 📝 fixing it means cloning the store per write, which is O(store); do it as part of the scaling work below |

## Low

| # | Area | Issue | Status |
|---|------|-------|--------|
| 17 | Storefront | A failed `quote()` left the checkout button disabled forever with no message. | ✅ toast + `finally` |
| 18 | Storefront | Logout kept `th_cart` in localStorage. On a shared phone the next user inherited the bag, and it synced to their account. | ✅ bag cleared on sign-out |
| 19 | Storefront | `myNotifications()` opened a write transaction on **every** page load for shoppers with a birthday on file. | ✅ only in their birthday month, before the yearly reward |
| 20 | Storefront | No `loading.tsx` / `error.tsx` under `app/(shop)`, so errors replaced the whole layout. | ✅ added |
| 21 | Admin | `setCouponActive` stored non-booleans; `createFlashSale` accepted a string as `productIds` (substring matching). | ✅ |
| 22 | Admin | Two admins demoting each other at once could leave the store with no admin. | ✅ last-admin check inside the write lock |
| 23 | Storefront | `placeOrder` silently re-prices; the customer can be charged more than the amount shown if a price changes mid-checkout. | 📝 do this when a real payment gateway is wired (payment is simulated today) |
| 24 | Storefront | `claimDeliveryOrder` doesn't apply the page's city and `packed` filter. | 📝 |
| 25 | Storefront | `siteUrl()` trusts `X-Forwarded-Host` (by design, for white-label domains). | 📝 **deploy requirement:** the proxy/CDN must overwrite that header (Vercel does) |
| 26 | Auth | `SESSION_SECRET` is "required in production" but not enforced. Without it, the fallback secret lives in the DB and in backups. | 📝 set it in every production env; consider failing startup |
| 27 | Auth | Logout only deletes the cookie; the token stays valid for 30 days. | 📝 |
| 28 | App API | The public `product` GET does `p.views++` on the object returned by `db()` (bypasses `mutate`). | 📝 |
| 29 | Admin | The admin analytics page ships every order to the browser and aggregates client-side. Marketing ships coupon `userIds`. The customers and support lists have no pagination. | 📝 aggregate on the server and paginate |

## CRM / WhatsApp / Meta

Already solid: the cron secret uses a timing-safe compare and fails closed in production. The webhook HMAC is computed over the raw body. Outbound calls have 20s timeouts. Meta CAPI hashes email and phone.

| # | Issue | Status |
|---|-------|--------|
| 30 | **Duplicate WhatsApp sends**: a slow batch outlived the 120s reclaim and another worker re-sent it; the idempotency key was random; there was no attempt limit. | ✅ per-message key `crm-<id>`, claim token checked before every send and write, max 3 attempts |
| 31 | "Retry" re-queued a message that was mid-send. | ✅ only `failed` or stale `sending` |
| 32 | The 2000-entry log trim dropped **undelivered** queued messages during big campaigns. | ✅ only finished entries are trimmed |
| 33 | Saving any CRM setting copied env secrets (Artha key, Meta tokens) into the DB and backups; rotating the env key then had no effect. | ✅ writes use stored values only |
| 34 | Changing the Artha base URL kept the saved API key, so the key could be sent to any host. | ✅ the key must be re-entered |
| 35 | The webhook secret (also the HMAC key) was sent to the admin browser inside the webhook URL. | ✅ masked server-side |
| 36 | The social auto-reply answered every DM, so two bots could loop forever. | ✅ at most once per thread per 24h |
| 37 | Inbound WhatsApp sender parsing: an empty number matched the first user with no phone. | ✅ strict sender format, early return |
| 38 | `delayMinutes` was saved in the UI but never applied. | ✅ `sendAfter` is honoured by the queue |
| 39 | Webhooks have no replay protection (no timestamp check). | 📝 needs Artha's timestamp header |

**File split:** `lib/integration-actions.ts` (682 lines) became `lib/crm/{shared,settings-actions,whatsapp-actions,campaign-actions,social-actions,meta-actions}.ts`. `app/admin/crm/CrmUI.tsx` (515 lines) is now a 54-line tab shell, with `OverviewPanel`, `CustomersPanel`, `InboxPanel` and `ui-utils` beside it.

## Scalability: the real limits

The code is fine for a single store with thousands of orders. These three items are what stop it growing to hundreds of thousands:

1. **The whole store lives in memory, and every write is O(store).** `diff()` re-serialises every record on every `mutate()`, and memory is roughly 2× the data. Move the collections that keep growing (orders, analytics, notifications, integration messages, coin ledger) to row-level SQL. Keep only config and catalog in memory.
2. **One global write lock.** `SELECT … FOR UPDATE` on `store_meta` serialises every write across all servers. Use per-row transactions for hot paths, e.g. stock as `UPDATE … SET stock = stock - $1 WHERE stock >= $1`.
3. **Every write makes every other server reload every table** (within 3s). Use per-table versions or `LISTEN/NOTIFY` with changed ids.

These are architectural changes for a separate, planned project, not a review fix.

## Folder structure

The repo already follows a sensible Next.js layout: route groups `(shop)` / `admin`, colocated client components, `lib/` for server logic, and `components/` for shared UI. The files most in need of a split were `lib/integration-actions.ts` (682 lines) and `app/admin/crm/CrmUI.tsx` (515 lines); see the CRM section.
