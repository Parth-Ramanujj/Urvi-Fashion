import 'dart:async';

import 'package:flutter/material.dart';

import '../state.dart';
import '../widgets.dart';
import 'extras.dart';
import 'shop.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final b = app.brand!, c = app.config!;
    final cs = Theme.of(context).colorScheme, t = Theme.of(context).textTheme;
    void shop(Map<String, String> f) => push(context, ShopScreen(filters: f));
    final free = c['freeAbove'] ?? 0;
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 12,
        toolbarHeight: 68,
        title: (b['logo'] ?? '').isNotEmpty
            ? SizedBox(
                height: 54,
                width: 200,
                child: NetImg(b['logo'],
                    fit: BoxFit.contain,
                    alignment: Alignment.centerLeft,
                    background: false))
            : Text(b['name'], style: t.headlineSmall),
        actions: [
          IconButton(
              icon: const Icon(Icons.notifications_none),
              onPressed: () => app.user == null
                  ? app.goTab(4)
                  : push(context, const NotificationsScreen())),
          IconButton(
              icon: const Icon(Icons.favorite_border),
              onPressed: () => app.goTab(2)),
          IconButton(
            icon: Badge(
                isLabelVisible: app.cartCount > 0,
                label: Text('${app.cartCount}'),
                child: const Icon(Icons.shopping_bag_outlined)),
            onPressed: () => app.goTab(3),
          ),
          const SizedBox(width: 4),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(60),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
            child: InkWell(
              borderRadius: BorderRadius.circular(14),
              onTap: () => shop({'focus': '1'}),
              child: Ink(
                height: 48,
                decoration: BoxDecoration(
                    color: cs.surfaceContainer,
                    borderRadius: BorderRadius.circular(14)),
                child: Row(children: [
                  const SizedBox(width: 14),
                  Icon(Icons.search, color: cs.onSurfaceVariant),
                  const SizedBox(width: 10),
                  Text(
                      'Search for ${app.categories.isNotEmpty ? app.categories.first['label'] : 'styles'}…',
                      style:
                          t.bodyMedium?.copyWith(color: cs.onSurfaceVariant)),
                ]),
              ),
            ),
          ),
        ),
      ),
      body: RefreshIndicator(
        onRefresh: app.refresh,
        child: ListView(padding: const EdgeInsets.only(bottom: 32), children: [
          if ((b['announcement'] ?? '').isNotEmpty)
            Container(
              color: cs.onSurface,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 9),
              child: Text(b['announcement'],
                  textAlign: TextAlign.center,
                  style: t.labelMedium
                      ?.copyWith(color: cs.surface, letterSpacing: 0.2)),
            ),
          if ((c['banners'] as List).isNotEmpty) _Banners(c['banners']),
          if (app.categories.isNotEmpty) ...[
            _Heading('Shop by category'),
            SizedBox(
              height:
                  152 / photoRatio + 52, // same card size as the product rails
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                itemCount: app.categories.length,
                separatorBuilder: (_, __) => const SizedBox(width: 12),
                itemBuilder: (_, i) {
                  final cat = app.categories[i];
                  return InkWell(
                    borderRadius: BorderRadius.circular(14),
                    onTap: () => shop({'category': cat['slug']}),
                    child: SizedBox(
                      width: 152,
                      child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            ClipRRect(
                                borderRadius: BorderRadius.circular(14),
                                child: AspectRatio(
                                    aspectRatio: 4 / 5,
                                    child: NetImg(cat['image']))),
                            const SizedBox(height: 8),
                            Text(cat['label'],
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: t.titleSmall),
                            Text('${cat['count']} styles',
                                style: t.labelSmall
                                    ?.copyWith(color: cs.onSurfaceVariant)),
                          ]),
                    ),
                  );
                },
              ),
            ),
          ],
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 24, 16, 0),
            child: Container(
              padding: const EdgeInsets.symmetric(vertical: 14),
              decoration: BoxDecoration(
                  color: cs.surfaceContainerLow,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: cs.outlineVariant)),
              child: Row(children: [
                _Promise(
                    Icons.local_shipping_outlined,
                    free > 0 ? 'Free delivery' : 'Fast delivery',
                    free > 0 ? 'Above ${rupee(free)}' : 'To your door'),
                _Promise(Icons.replay_outlined, 'Easy returns',
                    '${c['returnDays'] ?? 14}-day window'),
                const _Promise(Icons.payments_outlined, 'Cash on delivery',
                    'Pay at your door'),
              ]),
            ),
          ),
          if (c['membership'] == true && app.user?['member'] == null)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
              child: InkWell(
                borderRadius: BorderRadius.circular(14),
                onTap: () => push(context, const MembershipScreen()),
                child: Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(14),
                    gradient: const LinearGradient(
                        colors: [Color(0xFF7C3AED), Color(0xFFDB2777)]),
                  ),
                  child: Row(children: [
                    const Icon(Icons.workspace_premium,
                        color: Colors.white, size: 32),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                                'Join ${b['name']} ${b['membershipName'] ?? 'Plus'}',
                                style: t.titleMedium
                                    ?.copyWith(color: Colors.white)),
                            const Text(
                                'Extra discount + free delivery on every order',
                                style: TextStyle(
                                    color: Colors.white70, fontSize: 12)),
                          ]),
                    ),
                    const Icon(Icons.chevron_right, color: Colors.white),
                  ]),
                ),
              ),
            ),
          for (final r in c['rails'] as List) ...[
            _Heading(r['title'],
                onMore: () => shop({
                      'sort': r['sort'] ?? '',
                      if (r['sale'] != null) 'sale': r['sale']
                    })),
            Rail(items: r['items']),
          ],
        ]),
      ),
    );
  }
}

class _Heading extends StatelessWidget {
  final String title;
  final VoidCallback? onMore;
  const _Heading(this.title, {this.onMore});
  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.fromLTRB(16, 28, onMore == null ? 16 : 4, 12),
        child: Row(children: [
          Expanded(
              child:
                  Text(title, style: Theme.of(context).textTheme.titleLarge)),
          if (onMore != null)
            TextButton(
                onPressed: onMore,
                child: const Row(mainAxisSize: MainAxisSize.min, children: [
                  Text('View all'),
                  Icon(Icons.chevron_right, size: 18)
                ])),
        ]),
      );
}

class _Promise extends StatelessWidget {
  final IconData icon;
  final String title, sub;
  const _Promise(this.icon, this.title, this.sub);
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    return Expanded(
      child: Column(children: [
        Icon(icon, color: cs.primary, size: 22),
        const SizedBox(height: 6),
        Text(title,
            style: t.labelMedium?.copyWith(fontWeight: FontWeight.w700),
            textAlign: TextAlign.center),
        Text(sub,
            style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant),
            textAlign: TextAlign.center),
      ]),
    );
  }
}

/// Same layout as the website's hero: text on the left, the whole photo on the right (never cropped).
/// Text colour follows the banner background so it always stays readable.
class _Banners extends StatefulWidget {
  final List banners;
  const _Banners(this.banners);
  @override
  State<_Banners> createState() => _BannersState();
}

class _BannersState extends State<_Banners> {
  final _page = PageController();
  Timer? _timer;
  int _i = 0;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 5), (_) {
      if (!_page.hasClients || widget.banners.length < 2) return;
      _page.animateToPage((_i + 1) % widget.banners.length,
          duration: const Duration(milliseconds: 600),
          curve: Curves.easeOutCubic);
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _page.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final n = widget.banners.length;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
      child: Column(children: [
        AspectRatio(
          aspectRatio:
              0.85, // portrait like the banner photos, so they fill the card
          child: ClipRRect(
            borderRadius: BorderRadius.circular(18),
            child: PageView.builder(
              controller: _page,
              itemCount: n,
              onPageChanged: (i) => setState(() => _i = i),
              itemBuilder: (_, i) => _Banner(widget.banners[i]),
            ),
          ),
        ),
        if (n > 1)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              for (var k = 0; k < n; k++)
                AnimatedContainer(
                  duration: const Duration(milliseconds: 250),
                  margin: const EdgeInsets.symmetric(horizontal: 3),
                  width: k == _i ? 22 : 7,
                  height: 7,
                  decoration: BoxDecoration(
                    color: k == _i
                        ? Theme.of(context).colorScheme.onSurface
                        : Theme.of(context).colorScheme.outlineVariant,
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
            ]),
          ),
      ]),
    );
  }
}

class _Banner extends StatelessWidget {
  final dynamic bn;
  const _Banner(this.bn);

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final hasImg = (bn['image'] ?? '').isNotEmpty;
    final from = hexColor(bn['from'], Colors.black87),
        to = hexColor(bn['to'], from);
    void open() => openHref(context, bn['href']);

    // Admin chose "image only": show the photo alone.
    if (hasImg && bn['fullImage'] == true) {
      return GestureDetector(onTap: open, child: NetImg(bn['image']));
    }
    // Photo covers the whole card; a dark fade at the bottom keeps the white text readable on any photo.
    return GestureDetector(
      onTap: open,
      child: Stack(fit: StackFit.expand, children: [
        if (hasImg)
          NetImg(bn['image'], alignment: Alignment.topCenter)
        else
          DecoratedBox(
            decoration: BoxDecoration(
                gradient: LinearGradient(
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                    colors: [from, to])),
            child: NetImg('art:${bn['art']?['kind']}:${bn['art']?['hex']}',
                background: false),
          ),
        const DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              stops: [0.35, 0.7, 1],
              colors: [
                Colors.transparent,
                Color(0x99000000),
                Color(0xE6000000)
              ],
            ),
          ),
        ),
        Positioned(
          left: 20,
          right: 20,
          bottom: 34,
          child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                if ((bn['eyebrow'] ?? '').isNotEmpty)
                  Text('${bn['eyebrow']}'.toUpperCase(),
                      style: t.labelSmall?.copyWith(
                          color: Colors.white70,
                          letterSpacing: 1.8,
                          fontWeight: FontWeight.w700)),
                const SizedBox(height: 6),
                Text(bn['title'] ?? '',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: t.headlineMedium
                        ?.copyWith(color: Colors.white, height: 1.08)),
                if ((bn['subtitle'] ?? '').isNotEmpty) ...[
                  const SizedBox(height: 6),
                  Text(bn['subtitle'],
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: t.bodyMedium?.copyWith(
                          color: Colors.white.withValues(alpha: 0.85))),
                ],
                const SizedBox(height: 14),
                Row(children: [
                  if ((bn['cta'] ?? '').isNotEmpty)
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 18, vertical: 11),
                      decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(30)),
                      child: Row(mainAxisSize: MainAxisSize.min, children: [
                        Text(bn['cta'],
                            style: t.labelLarge?.copyWith(
                                color: const Color(0xFF18181B),
                                fontWeight: FontWeight.w700)),
                        const SizedBox(width: 6),
                        const Icon(Icons.arrow_forward,
                            size: 16, color: Color(0xFF18181B)),
                      ]),
                    ),
                  if ((bn['badge'] ?? '').isNotEmpty) ...[
                    const SizedBox(width: 12),
                    Flexible(
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 10, vertical: 6),
                        decoration: BoxDecoration(
                            color: Theme.of(context).colorScheme.primary,
                            borderRadius: BorderRadius.circular(8)),
                        child: Text(bn['badge'],
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: t.labelMedium?.copyWith(
                                color: Theme.of(context).colorScheme.onPrimary,
                                fontWeight: FontWeight.w800)),
                      ),
                    ),
                  ],
                ]),
              ]),
        ),
      ]),
    );
  }
}
