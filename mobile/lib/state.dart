import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import 'api.dart';

/// App-wide state: store config (brand, categories, banners, rails), signed-in user, bag and wishlist.
/// Bag and wishlist live on the phone, so they work offline.
class AppState extends ChangeNotifier {
  Map<String, dynamic>? config;
  String? error;
  List<Map<String, dynamic>> cart = [];
  Map<String, dynamic> wish = {};

  /// Selected bottom tab. Separate from the app-wide notifier so switching tabs doesn't rebuild the whole app.
  final tab = ValueNotifier<int>(0);
  final _themes = <String, ThemeData>{};

  Map<String, dynamic>? get brand => config?['brand'];
  Map<String, dynamic>? get user => config?['user'];
  List get categories => config?['categories'] ?? const [];
  /// Admin on/off switch for a shopper feature (coins, referral, rewards, backInStock…); on when the server doesn't say.
  bool feature(String k) => config?['features']?[k] != false;
  int get cartCount => cart.fold(0, (s, l) => s + (l['qty'] as num).toInt());

  Future<void> load() async {
    cart = List<Map<String, dynamic>>.from(
        jsonDecode(Api.prefs.getString('cart') ?? '[]'));
    wish = Map<String, dynamic>.from(
        jsonDecode(Api.prefs.getString('wish') ?? '{}'));
    // Open instantly with the last saved store data; fresh data replaces it when it arrives.
    final saved = Api.cached('config');
    if (saved != null) {
      config = Map<String, dynamic>.from(saved);
      notifyListeners();
      refresh();
    } else {
      await refresh();
    }
  }

  Future<void> refresh() async {
    try {
      final fresh = Map<String, dynamic>.from(await Api.get('config'));
      // Only rebuild the screens when something actually changed (the 30 s check usually finds nothing new).
      final changed = config == null ||
          jsonEncode({...fresh, 'version': 0}) !=
              jsonEncode({...config!, 'version': 0});
      config = fresh;
      final hadError = error != null;
      error = null;
      if (changed || hadError) notifyListeners();
    } catch (e) {
      if (error == '$e') return;
      error = '$e';
      notifyListeners();
    }
  }

  void goTab(int i) => tab.value = i;

  // ---------- Bag ----------
  void addToCart(Map<String, dynamic> line) {
    if (tooSoon(
        'cart:${line['productId']}|${line['color']}|${line['size']}', 700))
      return;
    final i = cart.indexWhere((l) =>
        l['productId'] == line['productId'] &&
        l['color'] == line['color'] &&
        l['size'] == line['size']);
    if (i >= 0) {
      cart[i]['qty'] = ((cart[i]['qty'] as num) + 1).clamp(1, 10);
    } else {
      cart.add({...line, 'qty': 1});
    }
    _saveCart();
  }

  void setQty(int i, int qty) {
    if (tooSoon('qty:$i', 250)) return;
    if (qty <= 0) {
      cart.removeAt(i);
    } else {
      cart[i]['qty'] = qty.clamp(1, 10);
    }
    _saveCart();
  }

  void clearCart() {
    cart = [];
    _saveCart();
  }

  void _saveCart() {
    Api.prefs.setString('cart', jsonEncode(cart));
    notifyListeners();
    // Server keeps a copy for abandoned-bag reminders; failure (offline) is fine.
    if (user != null) Api.post('syncCart', [cart]).catchError((_) => null);
  }

  // ---------- Wishlist ----------
  bool wished(String id) => wish.containsKey(id);
  void toggleWish(Map card) {
    if (tooSoon('wish:${card['id']}')) return;
    if (wished(card['id'])) {
      wish.remove(card['id']);
    } else {
      wish[card['id']] = card;
    }
    Api.prefs.setString('wish', jsonEncode(wish));
    notifyListeners();
  }

  /// Saved cards go stale (price, sale, stock): reload them, like the website does. Products no longer sold drop out.
  Future<void> refreshWish() async {
    if (wish.isEmpty) return;
    try {
      final fresh = await Api.post('productsByIds', [wish.keys.toList()]) as List;
      final byId = {for (final p in fresh) (p as Map)['id']: p};
      wish = {for (final id in wish.keys) if (byId[id] != null) id: byId[id]}; // keep the saved order
      Api.prefs.setString('wish', jsonEncode(wish));
      notifyListeners();
    } catch (_) {} // offline: keep the saved copies
  }

  // ---------- Auth ----------
  Future<void> afterLogin() async {
    // Config and bag sync don't depend on each other: run them together instead of one after another.
    await Future.wait([refresh(), _syncCart()]);
  }

  Future<void> _syncCart() async {
    if (cart.isNotEmpty) return _saveCart();
    // Empty bag on this phone: bring back the bag saved on the account (website does the same).
    try {
      final saved = await Api.post('savedCart');
      if (saved is List && saved.isNotEmpty) {
        cart = [for (final l in saved) Map<String, dynamic>.from(l)];
        Api.prefs.setString('cart', jsonEncode(cart));
        notifyListeners();
      }
    } catch (_) {}
  }

  Future<void> logout() async {
    // Don't wait for the server: the request already carries the session cookie, so sign out locally right away.
    Api.post('logout').catchError((_) => null);
    await Api.clearPrivateCache();
    await refresh();
  }

  // ---------- Theme (from Admin → Branding) ----------
  Color get primary => hexColor(brand?['primary'], const Color(0xFFF45D17));

  ThemeMode get themeMode => switch (brand?['defaultTheme']) {
        'light' => ThemeMode.light,
        'dark' => ThemeMode.dark,
        _ => ThemeMode.system
      };

  /// Theme is cached per brand colour/font: building Google-font text themes is costly and the app rebuilds often.
  ThemeData theme(Brightness b) => _themes.putIfAbsent(
      '${brand?['primary']}|${brand?['font']}|$b', () => _buildTheme(b));

  ThemeData _buildTheme(Brightness b) {
    final on = ThemeData.estimateBrightnessForColor(primary) == Brightness.dark
        ? Colors.white
        : Colors.black;
    final dark = b == Brightness.dark;
    // Neutral surfaces like the website (white / zinc); brand colour only on actions, so photos read true-to-colour.
    final scheme = ColorScheme.fromSeed(
            seedColor: primary,
            brightness: b,
            dynamicSchemeVariant: DynamicSchemeVariant.neutral)
        .copyWith(
      primary: primary,
      onPrimary: on,
      surface: dark ? const Color(0xFF0B0B0D) : Colors.white,
      onSurface: dark ? const Color(0xFFF4F4F5) : const Color(0xFF18181B),
      onSurfaceVariant:
          dark ? const Color(0xFFA1A1AA) : const Color(0xFF71717A),
      surfaceContainerLow:
          dark ? const Color(0xFF131316) : const Color(0xFFFAFAFA),
      surfaceContainer:
          dark ? const Color(0xFF18181B) : const Color(0xFFF4F4F5),
      surfaceContainerHighest:
          dark ? const Color(0xFF27272A) : const Color(0xFFF1F0EE),
      outlineVariant: dark ? const Color(0xFF27272A) : const Color(0xFFE4E4E7),
    );
    final base = ThemeData(colorScheme: scheme, useMaterial3: true);
    final radius = BorderRadius.circular(14);
    const fonts = {
      'classic': ['Fraunces', 'Inter'],
      'modern': ['Poppins', 'Inter'],
      'elegant': ['Playfair Display', 'DM Sans'],
      'minimal': ['Inter', 'Inter'],
    };
    final f = fonts[brand?['font']] ?? fonts['classic']!;
    final body = GoogleFonts.getTextTheme(f[1], base.textTheme);
    TextStyle? h(TextStyle? s, double size) => GoogleFonts.getFont(f[0],
        textStyle: s?.copyWith(
            fontSize: size,
            fontWeight: FontWeight.w600,
            letterSpacing: -0.3,
            height: 1.15));
    final text = body
        .copyWith(
          headlineLarge: h(body.headlineLarge, 30),
          headlineMedium: h(body.headlineMedium, 26),
          headlineSmall: h(body.headlineSmall, 22),
          titleLarge: h(body.titleLarge, 20),
          titleMedium: body.titleMedium
              ?.copyWith(fontWeight: FontWeight.w600, fontSize: 16),
          titleSmall: body.titleSmall
              ?.copyWith(fontWeight: FontWeight.w600, fontSize: 14),
          bodyMedium: body.bodyMedium?.copyWith(fontSize: 14, height: 1.45),
          labelLarge: body.labelLarge
              ?.copyWith(fontWeight: FontWeight.w600, letterSpacing: 0.2),
        )
        .apply(bodyColor: scheme.onSurface, displayColor: scheme.onSurface);
    return base.copyWith(
      textTheme: text,
      scaffoldBackgroundColor: scheme.surface,
      appBarTheme: AppBarTheme(
        centerTitle: false,
        elevation: 0,
        scrolledUnderElevation: 0.5,
        backgroundColor: scheme.surface,
        surfaceTintColor: Colors.transparent,
        titleTextStyle: text.titleLarge,
      ),
      dividerTheme: DividerThemeData(
          color: scheme.outlineVariant, thickness: 1, space: 24),
      cardTheme: CardThemeData(
        elevation: 0,
        color: scheme.surface,
        surfaceTintColor: Colors.transparent,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
            borderRadius: radius,
            side: BorderSide(color: scheme.outlineVariant)),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          minimumSize: const Size(64, 52),
          shape: RoundedRectangleBorder(borderRadius: radius),
          textStyle: text.labelLarge?.copyWith(fontSize: 15),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(64, 52),
          shape: RoundedRectangleBorder(borderRadius: radius),
          side: BorderSide(color: scheme.outlineVariant),
          foregroundColor: scheme.onSurface,
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: scheme.surfaceContainer,
        contentPadding:
            const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
        border: OutlineInputBorder(
            borderRadius: radius, borderSide: BorderSide.none),
        enabledBorder: OutlineInputBorder(
            borderRadius: radius, borderSide: BorderSide.none),
        focusedBorder: OutlineInputBorder(
            borderRadius: radius,
            borderSide: BorderSide(color: primary, width: 1.5)),
      ),
      chipTheme: ChipThemeData(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        side: BorderSide(color: scheme.outlineVariant),
        selectedColor: scheme.onSurface,
        secondaryLabelStyle:
            TextStyle(color: scheme.surface, fontWeight: FontWeight.w600),
        // Selected chips are filled with onSurface, so their label must flip to surface to stay readable.
        labelStyle: text.labelLarge?.copyWith(
            color: WidgetStateColor.resolveWith((s) =>
                s.contains(WidgetState.selected) ? scheme.surface : scheme.onSurface)),
        showCheckmark: false,
        backgroundColor: scheme.surface,
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: scheme.surface,
        surfaceTintColor: Colors.transparent,
        indicatorColor: primary.withValues(alpha: 0.12),
        height: 66,
        elevation: 0,
        labelTextStyle: WidgetStateProperty.resolveWith((s) => text.labelSmall
            ?.copyWith(
                fontWeight: s.contains(WidgetState.selected)
                    ? FontWeight.w700
                    : FontWeight.w500,
                color: s.contains(WidgetState.selected)
                    ? scheme.onSurface
                    : scheme.onSurfaceVariant)),
        iconTheme: WidgetStateProperty.resolveWith((s) => IconThemeData(
            color: s.contains(WidgetState.selected)
                ? primary
                : scheme.onSurfaceVariant)),
      ),
      snackBarTheme: SnackBarThemeData(
          behavior: SnackBarBehavior.floating,
          shape: RoundedRectangleBorder(borderRadius: radius)),
      bottomSheetTheme: const BottomSheetThemeData(
          showDragHandle: true, surfaceTintColor: Colors.transparent),
    );
  }
}

final app = AppState();

final _lastTap = <String, DateTime>{};

/// True if the same action ([key]) already ran within [ms] — used to swallow accidental double taps.
bool tooSoon(String key, [int ms = 500]) {
  final now = DateTime.now(), last = _lastTap[key];
  _lastTap[key] = now;
  return last != null && now.difference(last).inMilliseconds < ms;
}

Color hexColor(dynamic h, [Color fallback = Colors.grey]) {
  if (h is! String || !RegExp(r'^#[0-9a-fA-F]{6}$').hasMatch(h))
    return fallback;
  return Color(int.parse(h.substring(1), radix: 16) | 0xFF000000);
}

String rupee(dynamic v) {
  final s = (v as num).round().toString();
  // Indian grouping: 1,23,456
  if (s.length <= 3) return '₹$s';
  final head = s.substring(0, s.length - 3), tail = s.substring(s.length - 3);
  return '₹${head.replaceAllMapped(RegExp(r'\B(?=(\d{2})+$)'), (_) => ',')},$tail';
}
