import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'api.dart';
import 'screens/account.dart';
import 'screens/cart.dart';
import 'screens/home.dart';
import 'screens/shop.dart';
import 'screens/wishlist.dart';
import 'state.dart';
import 'widgets.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Shop layouts are designed for portrait (like most shopping apps).
  SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
  await Api.init();
  app.load();
  runApp(const StoreApp());
}

class StoreApp extends StatelessWidget {
  const StoreApp({super.key});

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: app,
        builder: (_, __) => MaterialApp(
          debugShowCheckedModeBanner: false,
          title: app.brand?['name'] ?? '',
          theme: app.theme(Brightness.light),
          darkTheme: app.theme(Brightness.dark),
          themeMode: app.themeMode,
          // Respect the phone's font size, but cap it so big system fonts don't break layouts.
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(
                textScaler: MediaQuery.of(context)
                    .textScaler
                    .clamp(maxScaleFactor: 1.15)),
            child: child!,
          ),
          home: app.config != null
              ? const Shell()
              : Scaffold(
                  body: app.error != null
                      ? ErrorView(app.error!, onRetry: app.refresh)
                      : const SafeArea(child: SkeletonHome()),
                ),
        ),
      );
}

/// Bottom-tab shell. Each tab is built once (on first visit) and kept alive; switching tabs only flips the
/// visible index, so it never rebuilds the other screens. Each screen still refreshes when app data changes.
class Shell extends StatefulWidget {
  const Shell({super.key});
  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> with WidgetsBindingObserver {
  Timer? _poll;

  // Admin changes (brand, logo, banners, categories, prices) show up without restarting the app:
  // re-check when the app comes back to the front, and every 30 s while it is open.
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _poll = Timer.periodic(const Duration(seconds: 30), (_) {
      if (WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed)
        app.refresh();
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) app.refresh();
  }

  @override
  void dispose() {
    _poll?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  static Widget _live(Widget Function() page) => RepaintBoundary(
      child: ListenableBuilder(listenable: app, builder: (_, __) => page()));

  // Not const on purpose: a new instance per data change makes the screen rebuild with fresh app data.
  // ignore: prefer_const_constructors
  final _pages = [
    _live(() => HomeScreen()),
    _live(() => ShopScreen()),
    _live(() => WishlistScreen()),
    _live(() => CartScreen()),
    _live(() => AccountScreen()),
  ];
  final _visited = <int>{0};

  @override
  Widget build(BuildContext context) => ValueListenableBuilder<int>(
        valueListenable: app.tab,
        builder: (context, tab, _) {
          _visited.add(tab);
          return Scaffold(
            body: Column(children: [
              ListenableBuilder(
                listenable: app,
                builder: (_, __) => !Api.offline
                    ? const SizedBox.shrink()
                    : Material(
                        color: Colors.amber.shade700,
                        child: SafeArea(
                          bottom: false,
                          child: Padding(
                            padding: const EdgeInsets.symmetric(vertical: 4),
                            child: Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  const Text('Offline — showing saved products',
                                      style: TextStyle(
                                          color: Colors.white, fontSize: 12)),
                                  TextButton(
                                      onPressed: app.refresh,
                                      child: const Text('Retry',
                                          style:
                                              TextStyle(color: Colors.white))),
                                ]),
                          ),
                        ),
                      ),
              ),
              Expanded(
                child: ListenableBuilder(
                  listenable: app,
                  builder: (context, _) => MediaQuery.removePadding(
                    context: context,
                    removeTop: Api.offline,
                    child: IndexedStack(
                      index: tab,
                      children: [
                        for (var i = 0; i < _pages.length; i++)
                          _visited.contains(i)
                              ? _pages[i]
                              : const SizedBox.shrink()
                      ],
                    ),
                  ),
                ),
              ),
            ]),
            bottomNavigationBar: ListenableBuilder(
              listenable: app,
              builder: (_, __) => NavigationBar(
                selectedIndex: tab,
                onDestinationSelected: app.goTab,
                animationDuration: const Duration(milliseconds: 250),
                destinations: [
                  const NavigationDestination(
                      icon: Icon(Icons.home_outlined),
                      selectedIcon: Icon(Icons.home),
                      label: 'Home'),
                  const NavigationDestination(
                      icon: Icon(Icons.grid_view_outlined),
                      selectedIcon: Icon(Icons.grid_view),
                      label: 'Shop'),
                  NavigationDestination(
                      icon: Badge(
                          isLabelVisible: app.wish.isNotEmpty,
                          label: Text('${app.wish.length}'),
                          child: const Icon(Icons.favorite_border)),
                      label: 'Wishlist'),
                  NavigationDestination(
                      icon: Badge(
                          isLabelVisible: app.cartCount > 0,
                          label: Text('${app.cartCount}'),
                          child: const Icon(Icons.shopping_bag_outlined)),
                      label: 'Bag'),
                  const NavigationDestination(
                      icon: Icon(Icons.person_outline),
                      selectedIcon: Icon(Icons.person),
                      label: 'Account'),
                ],
              ),
            ),
          );
        },
      );
}
