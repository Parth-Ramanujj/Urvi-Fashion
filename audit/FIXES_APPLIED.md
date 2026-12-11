# Fixes applied after the audit (2026-12-12, uncommitted)

Built on top of the other session's uncommitted work: the Terms, Privacy and Size-guide pages, footer and login links, and the app's HTML-error handling in api.dart.

## What changed

| Audit ID | Change | Files | Fallback / how to undo |
|---|---|---|---|
| PAY-01 | Online payment (UPI/card/netbanking/wallet) and membership purchase are **off in production** and on in local dev. The server rejects non-COD orders with "Online payment is coming soon. Please choose Cash on Delivery." Web checkout and the app show only COD. Membership shows "Online payment coming soon". Homepage says "Cash on Delivery". | `lib/retention-core.ts` (`envSwitch`, `features().onlinePay`), `lib/actions.ts`, `app/(shop)/checkout/Checkout.tsx`, `app/(shop)/membership/BuyPlan.tsx`, `app/(shop)/page.tsx`, `mobile/lib/screens/cart.dart` | Set `ONLINE_PAYMENTS=true` on Render to get the old simulated checkout back. Old app builds still show UPI, but the server refuses with a clear message; COD keeps working. |
| AUTH-01 | Phone OTP is **off in production**: the web tab and the app's "Forgot password? Use OTP" are hidden, and `sendOtp` refuses. Email + password login is unchanged. | same `envSwitch` (`features().otp`), `lib/actions.ts`, `app/(shop)/login/page.tsx`, `mobile/lib/screens/account.dart` | `OTP_LOGIN=true` brings it back. |
| LEG-01 | New public pages `/returns` (shipping, returns, refunds, cancellations, built from the admin delivery settings) and `/contact` (seller details, GSTIN, grievance officer, built from Admin → Branding). Footer links updated; both are in the sitemap. | `app/(shop)/returns/page.tsx`, `app/(shop)/contact/page.tsx`, `app/(shop)/layout.tsx`, `app/sitemap.ts` | The text is a template: **owner must review it** and fill contact details and GSTIN in Admin → Branding. |
| PRIV-01 | **Delete my account** for customers on the web account page and in the app. The account is emptied (name becomes "Deleted user"; email, phone, password, addresses and profile removed), blocked and signed out everywhere. Orders and reviews stay for tax records; the review name becomes "Customer". Queued messages, waitlist entries and WhatsApp consent are removed. Admins and riders don't see the button. Logged as "Deleted account" in analytics. | `lib/actions.ts` (`deleteAccount`), `app/(shop)/account/DeleteAccount.tsx`, `app/(shop)/account/page.tsx`, `app/api/app/[fn]/route.ts`, `mobile/lib/screens/account.dart`, `lib/types.ts`, `app/admin/analytics/*` | It can't be undone for that customer (by design). Nothing else changes. |
| SEC-02 | Login throttle is now per **IP + email** (10 failures / 15 min), per IP (50) and per email (100). A stranger can no longer lock the owner out with 10 wrong tries. | `lib/actions.ts` | n/a |
| SEC-04 | `Strict-Transport-Security` header; `x-powered-by` removed. | `next.config.ts` | n/a |
| PERF-01 | Fonts no longer all preloaded (9 preloads to 0; only the active preset downloads). Hero slides after the first lazy-load. `/products/*` and `/cloths/*` cached 1 day. | `app/layout.tsx`, `components/HeroCarousel.tsx`, `next.config.ts` | n/a |
| FE-01 / FE-02 | Product page: free-delivery threshold comes from admin settings, COD says "on eligible addresses". Homepage return days come from `RETURN_WINDOW_DAYS`. The Google error no longer tells customers to edit `.env.local`. | `components/pdp/ProductView.tsx`, `app/(shop)/product/[slug]/page.tsx`, `app/(shop)/page.tsx`, `app/(shop)/login/page.tsx` | n/a |
| REL-02 | The cron runner runs every step even if one fails. It still answers 500 (so GitHub shows red) and lists `failedSteps`. Admin "Run now" reports which steps failed. | `lib/integrations.ts`, `app/api/integrations/cron/route.ts`, `lib/crm/settings-actions.ts` | n/a |
| REL-04 | Cloudinary upload times out after 60 s instead of hanging. | `lib/server-utils.ts` | n/a |
| OPS-01 | New CI workflow: `tsc`, `npm run check` and `next build` on every push / PR (does not deploy, does not touch production). | `.github/workflows/ci.yml` | Delete the file. |
| PRIV-02 | App: logout now clears every cached page except the public catalog. `allowBackup="false"` keeps the login cookie out of Android cloud backups. | `mobile/lib/api.dart`, `mobile/android/app/src/main/AndroidManifest.xml` | With backup off, a reinstall starts logged out (expected). |
| LEG-01 (app) | App account screen has a "Policies" card: Returns, Size guide, Contact, Terms, Privacy. The login screen shows "By continuing you agree to our Terms & Privacy policy" with links, so logged-out users can reach them too. Links open the website pages, so the text stays the same as the web and Admin → Branding. | `mobile/lib/widgets.dart` (`PolicyLinks`), `mobile/lib/screens/account.dart` | n/a |
| PAY-01 (app) | App membership "Join/Renew" shows "Online payment is coming soon…" instead of the fake payment sheet when the server switch is off. | `mobile/lib/screens/extras.dart` | Follows `ONLINE_PAYMENTS`; an older server (no switch) keeps the old sheet. |
| docs | `.env.example` documents `ONLINE_PAYMENTS` and `OTP_LOGIN`; selfcheck asserts the switch. | `.env.example`, `scripts/selfcheck.ts` | n/a |

## Verified
- `npx tsc --noEmit`: clean.
- `npm run check`: all passed, including the new switch asserts.
- `npm run build`: OK.
- The production build was run locally (`npm run start`, local JSON data, never production):
  - Headers: HSTS present, no `x-powered-by`, 0 font preloads, 1-day image cache.
  - `/contact`, `/returns`, `/terms`, `/privacy`, `/size-guide`, `/login`, `/membership` and `/track` return 200; no `href="#"`; no OTP tab; homepage says "Cash on Delivery".
  - API flow with a fresh test account: register → address → **UPI order refused** → **COD order placed** → OTP refused → delete with a wrong confirm word refused → delete OK → session gone → login with the old password refused. The order is still in the data, with the user emptied and blocked.
  - No console errors.
- Side effect: the local `data/db.json` gained one test COD order (1 stock unit used) and one "Deleted user".

## Not verified
- The Flutter changes: no Flutter SDK on this PC, so not compiled. Run `flutter analyze` before the next app build.
- The CI workflow has not run on GitHub yet.

## Deliberately not changed (would change behaviour or needs you)
- SEC-01: check prod for `@threadly.dev` users (an Admin task).
- DB-03: Render backups (dashboard).
- DATA-01: delete the "jk" product (Admin → Products).
- SEC-03: coins after first delivery (a business rule).
- DB-01/02: write-path redesign (big change; the current size is fine).
- MOB-01/02: signing key and fail-closed release builds. These would break your current release/USB build commands until a keystore exists.
- MOB-04: iOS strings.
- SEC-05/06/07: low risk. The cron `?token=` is kept in case an external pinger uses it.
- CSP: could block Pixel/YouTube.
- Razorpay and SMS integrations: need accounts.
