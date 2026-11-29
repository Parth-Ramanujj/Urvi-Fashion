# Store app (Flutter, white-label)

Native Android/iOS shopping app for the Next.js store in the folder above. One codebase → a separate app for each client.

## What is dynamic (changes live from the website's Admin, no new app build)
- Store name, logo, brand colour, fonts (Admin → Branding), light/dark default, announcement bar
- Categories, home banners, products, prices, flash sales, stock, coupons, delivery fees per city
- Home rails: Picked for you, Flash sale, New arrivals, Trending, Top rated, Buy again

## Offline
- Every page the shopper has opened (home, categories, product pages, orders) is saved on the phone and shown when there is no internet, with an "Offline" bar.
- Product photos are cached on the phone.
- Bag and wishlist are stored on the phone and work fully offline. Checkout needs internet (prices and stock are checked live).

## Run it for the first time
1. Install Flutter (latest stable): https://docs.flutter.dev/get-started/install/windows/mobile, then `flutter doctor`.
2. Start the website: `npm run dev` in the folder above.
3. In this folder:
   ```powershell
   .\setup.ps1 -Name "Threadly" -AppId "com.threadly.app" -Api "http://10.0.2.2:3000"
   flutter run --dart-define-from-file=env.json
   ```
   `10.0.2.2` = your PC as seen from the Android emulator. On a real phone, use your PC's Wi-Fi IP (e.g. `http://192.168.1.5:3000`).

## Test on your own phone over USB (no Wi-Fi setup)
1. Phone: Developer options → USB debugging ON, connect the cable, tap **Allow**.
2. Laptop: `npm run dev` in the website folder, then:
   ```powershell
   adb reverse tcp:3000 tcp:3000
   flutter run --release --dart-define-from-file=env.usb.json
   ```
   `adb reverse` lets the phone reach the laptop's site at `localhost:3000`. Run it again after re-plugging the cable.

## Admin panel in the app
Log in with an **admin** account → Account → **Admin panel**: dashboard, orders, products (with photos and stock),
categories, banners, customers, offers (coupons, flash sales, notifications), support tickets, delivery riders and branding.
Everything saves to the same store as the website admin. Delivery-partner accounts get **My deliveries** instead.

## Make an app for a new client (white-label)
1. Deploy a copy of the website for the client and set their brand in Admin → Branding.
2. Copy this `mobile` folder, then:
   ```powershell
   .\setup.ps1 -Name "Client Store" -AppId "com.clientstore.app" -Api "https://clientstore.com"
   ```
3. Replace the app icon (optional): put a 1024×1024 PNG in place of Android `android/app/src/main/res/mipmap-*` icons, or use the `flutter_launcher_icons` package.
4. Release signing (once per client): create an upload key and `android/key.properties`
   (both are git-ignored — keep backups, Play Store needs the same key forever):
   ```powershell
   keytool -genkey -v -keystore android/upload-keystore.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload
   ```
   `android/key.properties`:
   ```
   storePassword=…
   keyPassword=…
   keyAlias=upload
   storeFile=../upload-keystore.jks
   ```
   Without this file, release builds use the debug key (fine for testing, not accepted by Play Store).
5. Build: `flutter build appbundle --dart-define-from-file=env.json` → upload `build/app/outputs/bundle/release/app-release.aab` to Play Console.

## Before going live (checklist)
- The store URL in `env.json` must be **https** (the app blocks plain http except localhost/emulator).
- Change the admin password (demo seed uses `Admin@123`) and set `SESSION_SECRET` on the server.
- Payments are simulated on the website and app: connect a real gateway (e.g. Razorpay) before taking orders.

## How it talks to the store
`/api/app/<name>` on the website (`app/api/app/[fn]/route.ts`):
- GET `config`, `products`, `product?slug=`, `me`, `orders`
- POST `login`, `register`, `sendOtp`, `verifyOtp`, `quote`, `placeOrder`, `cancelOrder`, `requestReturn`, `saveAddress`, … — the same server actions the website uses, so rules and prices are identical.
- Admin: `/api/app/admin/<name>` (`app/api/app/admin/[fn]/route.ts`), admins only.
- Guards (`lib/app-api.ts`): JSON-only POSTs, same-origin check, body size caps (12 MB shopper, 40 MB admin).

## Double-tap safety
Every screen opens through one helper that ignores a second tap within 600 ms; identical requests already on their way
are never sent twice (orders, payments, cancels); admin actions run one at a time; add-to-bag and wishlist ignore repeat taps.
