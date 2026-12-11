# Audit running notes (2026-12-12)

Read-only audit. No project code, config or data was changed; only files under `audit/` were created.
Audited commit: HEAD `31c3e0c`. Uncommitted working-copy changes from the other session were noted, not judged as final: `lib/wa-agent.ts`, `lib/crm/yt-actions.ts`, `app/admin/social/*`, `mobile/lib/api.dart`, `mobile/lib/admin/social_youtube.dart`.

## Commands run (all local or plain GET)
| Command | Result |
|---|---|
| `npx tsc --noEmit` | exit 0 |
| `npm run check` | "selfcheck: all passed" (warning only: no "type": "module") |
| `npm audit --omit=dev` | 2 vulns (1 high, 1 moderate): postcss <=8.5.22 bundled inside next 15.5.29 (GHSA-qx2v-qp2m-jg93, GHSA-6g55-p6wh-862q, GHSA-fxqj-rqcc-2cmp, GHSA-r28c-9q8g-f849). npm's suggested fix is next@16 (a breaking change). |
| gitleaks / semgrep | not installed; nothing was installed globally. Manual grep for keys in tracked files and `git log -S'sk-ant'`: nothing found. `.env*` and `/data/` are git-ignored; `mobile/env.usb.json` (localhost only) is tracked. |
| `GET /api/health` (prod) | 200 `{"ok":true,"mode":"postgres"}`, 0.48 s |
| `HEAD /` (prod) | security headers present: XFO, nosniff, referrer, permissions. **Missing: HSTS, CSP.** `x-powered-by: Next.js` is present. 9 font preloads and 3 hero image preloads. |
| `GET /api/integrations/cron` (prod, no token) | 401, so CRON_SECRET is set on Render |
| `GET /api/app/admin/dashboard` (prod, no cookie) | 403 |
| `GET /api/auth/google` (prod) | 302 to `/login?error=google_not_configured` |
| `GET /api/app/config` (prod) | brand.contact email/phone/address/whatsapp are all empty |
| `GET /api/app/products` (prod) | first product is named **"jk"** (brand "jk", ₹1207): a test item on the live catalog |
| `GET /login` (prod) | 2× `href="#"`; demo logins not shown; Phone OTP tab shown |
| `GET /products/banner-festive.webp` (prod) | `Cache-Control: public, max-age=0` |
| GitHub `Parth-Ramanujj/Urvi-Fashion` | **public** repository (HTTP 200 without auth) |
| Store-diff micro-benchmark (scratchpad script, pure function, local) | see below |

No load test was run: the dev server (JSON-file mode, unoptimised dev build) would not represent production, and another session was using this folder. The pure write-path benchmark below replaces it.

### Write-path benchmark (lib/store-diff.ts `diff()`; every `mutate()` runs it)
| orders | store JSON | 1-field edit | unshift 1 message | rows upserted by the unshift | heap |
|---|---|---|---|---|---|
| 2,000 | 2.0 MB | 11 ms | 12 ms | 2,001 | 23 MB |
| 20,000 | 17.7 MB | 97 ms | 130 ms | 2,001 | 151 MB |
| 60,000 | 52.6 MB | 295 ms | 231 ms | 2,001 | 439 MB |
Every write blocks the event loop for that long, and writes are serialized.

## Verified prior-session claims
- Simulated payments mark orders and memberships paid: yes (`lib/actions.ts:390-397`, `:544-553`).
- No Google button and no GOOGLE_* env: yes (prod 302 `google_not_configured`; no link to `/api/auth/google` in app/components).
- Terms/Privacy `href="#"`: yes (`app/(shop)/login/page.tsx:133`; live).
- Size guide goes to /shop: yes (`app/(shop)/layout.tsx:29`).
- YouTube autoPublish never read: yes at HEAD (only written: `lib/types.ts:435`, `automation-core.ts:156`). The working copy is removing it.
- WhatsApp after-hours reply skipped with AI on and no key: yes at HEAD. The working copy adds `llmConfigured()` (`lib/wa-agent.ts`).
- App FormatException on HTML pages: yes (`mobile/lib/api.dart:53`, both HEAD and working copy).
- OTP only logged: yes (`lib/actions.ts:135-137`).
- integrationMessages unshift rewrites the list: yes, measured at 2,001 upserts per new message.
- Keep-alive/cron needs CRON_SECRET: yes. Prod returns 401 without it, so the secret exists on Render; whether the GitHub secret exists is unknown (gh not authenticated).
- No Play signing key: yes (`mobile/android/key.properties` absent; `build.gradle.kts:51` falls back to debug).

## Things checked and fine
- Every exported action in the modules spread into `/api/app/admin/[fn]` checks `requireUser("admin")`. The 3 campaign wrappers delegate to `sendWaCampaign`, which checks it. Delivery actions check `requireUser("delivery")` plus ownership.
- `/api/app/*` POST CSRF: exact JSON content type plus Origin host check (`lib/app-api.ts`). YouTube upload checks admin and Origin.
- Session cookie: HMAC-signed, httpOnly, SameSite=Lax, secure in prod, tokenVersion revocation; scrypt passwords; timing-safe compares.
- `/api/files/[name]`: strict name regex, so no path traversal. Uploads are type- and size-checked; prod uses Cloudinary.
- Meta webhook: HMAC-SHA256 over the raw body, rejects everything without an app secret, 512 KB cap.
- JSON-LD is escaped (`<` replaced with `<`); the Pixel id is regex-validated; CSV export neutralises formula prefixes.
- Coupon and stock re-checked inside the write lock; last-admin protection; open-redirect guard `safeNext`.
- YouTube refresh token sealed with AES-256-GCM.
- Error pages exist (error, global-error, not-found, loading).

Subagent reports (Flutter app; storefront/SEO/perf) were spot-checked: api.dart:8-9 and :53, build.gradle.kts:51, network_security_config, Info.plist (0 UsageDescription keys), Checkout.tsx:167 demo-card hint, layout.tsx font declarations, static asset cache header.
