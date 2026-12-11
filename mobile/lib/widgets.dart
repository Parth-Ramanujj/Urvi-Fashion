import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';
import 'screens/product.dart';
import 'screens/shop.dart';
import 'state.dart';

/// Product/banner image. Downloaded images stay on the phone (offline). "art:kind:hex" = built-in placeholder art.
class NetImg extends StatelessWidget {
  final String? src;
  final BoxFit fit;
  final Alignment alignment;

  /// Grey box while loading; off for cut-out images that sit on a coloured banner.
  final bool background;
  const NetImg(this.src,
      {super.key,
      this.fit = BoxFit.cover,
      this.alignment = Alignment.topCenter,
      this.background = true});

  @override
  Widget build(BuildContext context) {
    final bg = background
        ? Theme.of(context).colorScheme.surfaceContainerHighest
        : Colors.transparent;
    final s = src ?? '';
    if (s.isEmpty || s.startsWith('art:')) {
      final hex = s.split(':').length > 2
          ? '#${s.split(':')[2].replaceAll('#', '')}'
          : null;
      return Container(
          color: hexColor(hex, bg).withValues(alpha: .35),
          child: const Center(child: Icon(Icons.checkroom, size: 40)));
    }
    // Decode at the size it is shown (not the full 1200×1500 file): much less memory and smoother scrolling.
    return LayoutBuilder(builder: (context, box) {
      final dpr = MediaQuery.devicePixelRatioOf(context);
      final w = box.maxWidth.isFinite ? (box.maxWidth * dpr).round() : null;
      return CachedNetworkImage(
        imageUrl: Api.img(s),
        fit: fit,
        alignment: alignment,
        memCacheWidth: w,
        fadeInDuration: const Duration(milliseconds: 150),
        width: double.infinity,
        height: double.infinity,
        placeholder: (_, __) => Container(color: bg),
        errorWidget: (_, __, ___) => Container(
            color: bg, child: const Icon(Icons.image_not_supported_outlined)),
      );
    });
  }
}

class PriceRow extends StatelessWidget {
  final dynamic price, mrp, off;
  final double size;
  const PriceRow(
      {super.key, required this.price, this.mrp, this.off, this.size = 14});

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Wrap(
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 6,
        children: [
          Text(rupee(price),
              style: TextStyle(
                  fontWeight: FontWeight.w700,
                  fontSize: size,
                  color: cs.onSurface)),
          if (mrp != null && mrp > price)
            Text(rupee(mrp),
                style: TextStyle(
                    decoration: TextDecoration.lineThrough,
                    color: cs.onSurfaceVariant,
                    fontSize: size - 2)),
          if (off != null && off > 0)
            Text('$off% off',
                style: TextStyle(
                    color: const Color(0xFF15803D),
                    fontWeight: FontWeight.w700,
                    fontSize: size - 2)),
        ]);
  }
}

void openProduct(BuildContext context, String slug) =>
    push(context, ProductScreen(slug: slug));

/// Follows a store link from a banner (e.g. "/shop?category=x", "/product/slug").
void openHref(BuildContext context, String? href) {
  if (href == null || href.isEmpty) return;
  final u = Uri.parse(href);
  if (u.pathSegments.length == 2 && u.pathSegments.first == 'product')
    return openProduct(context, u.pathSegments[1]);
  push(context, ShopScreen(filters: u.queryParameters));
}

/// Product photos are 4:5 (1200×1500); cards use the same shape so nothing is cut off.
const photoRatio = 4 / 5;

class ProductCard extends StatelessWidget {
  final Map card;
  const ProductCard(this.card, {super.key});

  @override
  Widget build(BuildContext context) {
    final colors = (card['colors'] as List?) ?? const [];
    final image = colors.isNotEmpty ? colors.first['image'] : card['image'];
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final rated = (card['ratingCount'] ?? 0) > 0;
    return GestureDetector(
      onTap: () => openProduct(context, card['slug']),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        AspectRatio(
          aspectRatio: photoRatio,
          child: ClipRRect(
            borderRadius: BorderRadius.circular(14),
            child: Stack(fit: StackFit.expand, children: [
              NetImg(image),
              if (card['flash'] == true || card['isNew'] == true)
                Positioned(
                  left: 8,
                  top: 8,
                  child: _Tag(
                      card['flash'] == true ? 'SALE' : 'NEW',
                      card['flash'] == true
                          ? const Color(0xFFDC2626)
                          : const Color(0xFF18181B)),
                ),
              if (card['stock'] == 0)
                Positioned.fill(
                  child: ColoredBox(
                    color: Colors.white54,
                    child: Center(
                        child: _Tag('SOLD OUT', const Color(0xFF52525B))),
                  ),
                ),
              Positioned(
                  right: 6, top: 6, child: WishButton(card, small: true)),
              if (colors.length > 1)
                Positioned(
                  left: 8,
                  bottom: 8,
                  child: Row(children: [
                    for (final c in colors.take(4))
                      Container(
                        width: 12,
                        height: 12,
                        margin: const EdgeInsets.only(right: 4),
                        decoration: BoxDecoration(
                            color: hexColor(c['hex']),
                            shape: BoxShape.circle,
                            border:
                                Border.all(color: Colors.white, width: 1.5)),
                      ),
                  ]),
                ),
            ]),
          ),
        ),
        const SizedBox(height: 8),
        Text('${card['brand']}'.toUpperCase(),
            style: t.labelSmall?.copyWith(
                color: cs.onSurfaceVariant,
                letterSpacing: 0.8,
                fontWeight: FontWeight.w600),
            maxLines: 1),
        const SizedBox(height: 2),
        Text('${card['name']}',
            style: t.bodyMedium?.copyWith(height: 1.25),
            maxLines: 1,
            overflow: TextOverflow.ellipsis),
        const SizedBox(height: 4),
        Row(children: [
          // One line, shrunk if needed: home rails have a fixed height, so a wrapped second line overflows.
          Expanded(
              child: FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: PriceRow(
                      price: card['price'],
                      mrp: card['mrp'],
                      off: card['off'],
                      size: 14))),
          if (rated) ...[
            const Icon(Icons.star_rounded, size: 14, color: Color(0xFFF59E0B)),
            Text('${card['rating']}', style: t.labelSmall),
          ],
        ]),
      ]),
    );
  }
}

class _Tag extends StatelessWidget {
  final String text;
  final Color color;
  const _Tag(this.text, this.color);
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
        decoration:
            BoxDecoration(color: color, borderRadius: BorderRadius.circular(6)),
        child: Text(text,
            style: const TextStyle(
                color: Colors.white,
                fontSize: 10,
                fontWeight: FontWeight.w800,
                letterSpacing: 0.6)),
      );
}

class WishButton extends StatelessWidget {
  final Map card;
  final bool small;
  const WishButton(this.card, {super.key, this.small = false});
  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: app,
        builder: (_, __) {
          final on = app.wished(card['id']);
          return Material(
            color: Colors.white.withValues(alpha: 0.92),
            shape: const CircleBorder(),
            child: InkWell(
              customBorder: const CircleBorder(),
              onTap: () => app.toggleWish(card),
              child: Padding(
                padding: EdgeInsets.all(small ? 6 : 9),
                child: Icon(on ? Icons.favorite : Icons.favorite_border,
                    color:
                        on ? const Color(0xFFE11D48) : const Color(0xFF18181B),
                    size: small ? 17 : 21),
              ),
            ),
          );
        },
      );
}

class ProductGrid extends StatelessWidget {
  final List items;
  const ProductGrid(this.items, {super.key});
  @override
  Widget build(BuildContext context) => SliverPadding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        sliver: SliverLayoutBuilder(builder: (context, c) {
          final cols = (c.crossAxisExtent / 200).ceil().clamp(2, 6);
          final w = (c.crossAxisExtent - 12 * (cols - 1)) / cols;
          return SliverGrid.builder(
            // Card = 4:5 photo + fixed text block, so the grid never leaves gaps or clips text.
            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: cols,
                mainAxisExtent: w / photoRatio + 72,
                crossAxisSpacing: 12,
                mainAxisSpacing: 20),
            itemCount: items.length,
            itemBuilder: (_, i) => ProductCard(items[i]),
          );
        }),
      );
}

/// Horizontal product row.
class Rail extends StatelessWidget {
  final List items;
  const Rail({super.key, required this.items});
  static const _w = 152.0;

  @override
  Widget build(BuildContext context) => SizedBox(
        height: _w / photoRatio + 74,
        child: ListView.separated(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 16),
          itemCount: items.length,
          separatorBuilder: (_, __) => const SizedBox(width: 12),
          itemBuilder: (_, i) =>
              SizedBox(width: _w, child: ProductCard(items[i])),
        ),
      );
}

/// Loading / error / offline wrapper around an API call.
/// Loading / error / offline wrapper around an API call. Shows the last saved copy instantly (when the future came
/// from [Api.get]), then the fresh data; a skeleton of the page while there is nothing yet.
class Loader<T> extends StatelessWidget {
  final Future<T> future;
  final Widget Function(T data) builder;
  final VoidCallback? onRetry;
  final Widget skeleton;
  final T? initial;
  const Loader(
      {super.key,
      required this.future,
      required this.builder,
      this.onRetry,
      this.skeleton = const SkeletonList(),
      this.initial});

  @override
  Widget build(BuildContext context) => FutureBuilder<T>(
        future: future,
        initialData: initial ?? Api.initialOf(future) as T?,
        builder: (context, s) {
          if (s.hasError) return ErrorView('${s.error}', onRetry: onRetry);
          if (!s.hasData) return skeleton;
          return builder(s.data as T);
        },
      );
}

/// Soft shine that sweeps across skeleton shapes.
class Shimmer extends StatefulWidget {
  final Widget child;
  const Shimmer({super.key, required this.child});
  @override
  State<Shimmer> createState() => _ShimmerState();
}

class _ShimmerState extends State<Shimmer> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(
      vsync: this, duration: const Duration(milliseconds: 1300))
    ..repeat();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final base = Theme.of(context).colorScheme.surfaceContainerHighest;
    final light = Color.lerp(base, Colors.white, 0.55)!;
    return AnimatedBuilder(
      animation: _c,
      child: widget.child,
      builder: (_, child) => ShaderMask(
        blendMode: BlendMode.srcATop,
        shaderCallback: (r) => LinearGradient(
          begin: Alignment(-1.5 + 3 * _c.value, -0.3),
          end: Alignment(-0.5 + 3 * _c.value, 0.3),
          colors: [base, light, base],
        ).createShader(r),
        child: child,
      ),
    );
  }
}

/// One grey placeholder shape.
class Bone extends StatelessWidget {
  final double? width, height;
  final double radius;
  const Bone({super.key, this.width, this.height = 14, this.radius = 8});
  @override
  Widget build(BuildContext context) => Container(
        width: width,
        height: height,
        decoration: BoxDecoration(
            color: Theme.of(context).colorScheme.surfaceContainerHighest,
            borderRadius: BorderRadius.circular(radius)),
      );
}

/// Skeleton of a product card (4:5 photo + text lines).
class SkeletonCard extends StatelessWidget {
  const SkeletonCard({super.key});
  @override
  Widget build(BuildContext context) =>
      const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        AspectRatio(
            aspectRatio: photoRatio, child: Bone(height: null, radius: 14)),
        SizedBox(height: 10),
        Bone(width: 50, height: 10),
        SizedBox(height: 6),
        Bone(width: 120),
        SizedBox(height: 6),
        Bone(width: 80),
      ]);
}

/// Skeleton for product grids (Shop, Wishlist).
class SkeletonGrid extends StatelessWidget {
  const SkeletonGrid({super.key});
  @override
  Widget build(BuildContext context) => Shimmer(
        child: GridView.builder(
          physics: const NeverScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
          gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 2,
              mainAxisExtent:
                  (MediaQuery.of(context).size.width - 44) / 2 / photoRatio +
                      72,
              crossAxisSpacing: 12,
              mainAxisSpacing: 20),
          itemCount: 6,
          itemBuilder: (_, __) => const SkeletonCard(),
        ),
      );
}

/// Skeleton for lists (orders, customers, tickets, rewards…).
class SkeletonList extends StatelessWidget {
  final bool images;
  const SkeletonList({super.key, this.images = true});
  @override
  Widget build(BuildContext context) => Shimmer(
        child: ListView.separated(
          physics: const NeverScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16),
          itemCount: 7,
          separatorBuilder: (_, __) => const SizedBox(height: 18),
          itemBuilder: (_, i) => Row(children: [
            if (images) ...[
              const Bone(width: 56, height: 70, radius: 10),
              const SizedBox(width: 14)
            ],
            Expanded(
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Bone(width: i.isEven ? 180 : 140),
                    const SizedBox(height: 8),
                    const Bone(width: 220, height: 11),
                    const SizedBox(height: 8),
                    const Bone(width: 90, height: 11),
                  ]),
            ),
          ]),
        ),
      );
}

/// Skeleton for the product page (big photo, title, price, sizes).
class SkeletonProduct extends StatelessWidget {
  const SkeletonProduct({super.key});
  @override
  Widget build(BuildContext context) => Shimmer(
        child: ListView(
            physics: const NeverScrollableScrollPhysics(),
            padding: EdgeInsets.zero,
            children: [
              AspectRatio(
                  aspectRatio: photoRatio,
                  child: Container(
                      color: Theme.of(context)
                          .colorScheme
                          .surfaceContainerHighest)),
              Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Bone(width: 70, height: 10),
                      const SizedBox(height: 10),
                      const Bone(width: 260, height: 22),
                      const SizedBox(height: 12),
                      const Bone(width: 150, height: 18),
                      const SizedBox(height: 24),
                      const Bone(width: 90),
                      const SizedBox(height: 12),
                      Row(children: [
                        for (var i = 0; i < 5; i++)
                          const Padding(
                              padding: EdgeInsets.only(right: 10),
                              child: Bone(width: 52, height: 44, radius: 12))
                      ]),
                    ]),
              ),
            ]),
      );
}

/// Skeleton for the home screen while the store loads the very first time.
class SkeletonHome extends StatelessWidget {
  const SkeletonHome({super.key});
  @override
  Widget build(BuildContext context) => Shimmer(
        child: ListView(
            physics: const NeverScrollableScrollPhysics(),
            padding: const EdgeInsets.all(16),
            children: [
              const Row(children: [
                Bone(width: 130, height: 26),
                Spacer(),
                Bone(width: 26, height: 26, radius: 13),
                SizedBox(width: 16),
                Bone(width: 26, height: 26, radius: 13)
              ]),
              const SizedBox(height: 16),
              const Bone(height: 48, radius: 14),
              const SizedBox(height: 16),
              const AspectRatio(
                  aspectRatio: 0.85, child: Bone(height: null, radius: 18)),
              const SizedBox(height: 24),
              const Bone(width: 170, height: 20),
              const SizedBox(height: 14),
              SizedBox(
                height: 152 / photoRatio + 74,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  physics: const NeverScrollableScrollPhysics(),
                  children: [
                    for (var i = 0; i < 3; i++)
                      const Padding(
                          padding: EdgeInsets.only(right: 12),
                          child: SizedBox(width: 152, child: SkeletonCard()))
                  ],
                ),
              ),
            ]),
      );
}

class ErrorView extends StatelessWidget {
  final String message;
  final VoidCallback? onRetry;
  const ErrorView(this.message, {super.key, this.onRetry});
  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Icon(Icons.wifi_off_rounded, size: 48),
            const SizedBox(height: 12),
            Text(message, textAlign: TextAlign.center),
            if (onRetry != null) ...[
              const SizedBox(height: 12),
              FilledButton(onPressed: onRetry, child: const Text('Try again'))
            ],
          ]),
        ),
      );
}

/// Replaces any visible toast; longer messages (setup help, errors) stay up long enough to read.
void toast(BuildContext context, String msg) => ScaffoldMessenger.of(context)
  ..hideCurrentSnackBar()
  ..showSnackBar(SnackBar(
      content: Text(msg),
      behavior: SnackBarBehavior.floating,
      duration: Duration(milliseconds: (3000 + msg.length * 40).clamp(3000, 10000))));

const _months = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
];
String fmtDate(dynamic ms) {
  final d = DateTime.fromMillisecondsSinceEpoch((ms as num).toInt());
  return '${d.day} ${_months[d.month - 1]} ${d.year}';
}

String fmtDateTime(dynamic ms) {
  final d = DateTime.fromMillisecondsSinceEpoch((ms as num).toInt());
  final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
  return '${d.day} ${_months[d.month - 1]}, $h:${d.minute.toString().padLeft(2, '0')} ${d.hour < 12 ? 'AM' : 'PM'}';
}

/// Opens a web link, phone number (tel:), WhatsApp or map in the right app.
Future<void> openUrl(BuildContext context, String url) async {
  final ok =
      await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication)
          .catchError((_) => false);
  if (!ok && context.mounted) toast(context, 'Could not open $url');
}

/// Store policies (Play Store needs privacy + terms reachable in the app). Opens the website's pages, so the text
/// is always the one the owner keeps in Admin → Branding; nothing to update in the app.
class PolicyLinks extends StatelessWidget {
  const PolicyLinks({super.key});
  static const _pages = [
    (Icons.local_shipping_outlined, 'Returns, refunds & shipping', 'returns'),
    (Icons.straighten, 'Size guide', 'size-guide'),
    (Icons.contact_support_outlined, 'Contact us', 'contact'),
    (Icons.description_outlined, 'Terms of use', 'terms'),
    (Icons.privacy_tip_outlined, 'Privacy policy', 'privacy'),
  ];

  @override
  Widget build(BuildContext context) => Column(children: [
        for (final (icon, label, path) in _pages)
          ListTile(
            leading: Icon(icon),
            title: Text(label, style: Theme.of(context).textTheme.titleSmall),
            trailing: const Icon(Icons.open_in_new, size: 18),
            onTap: () => openUrl(context, '$apiBase/$path'),
          ),
      ]);
}

/// White rounded block with an optional title, used to group content on detail screens.
class Section extends StatelessWidget {
  final String? title;
  final Widget? trailing;
  final List<Widget> children;
  final EdgeInsets padding;
  const Section(
      {super.key,
      this.title,
      this.trailing,
      required this.children,
      this.padding = const EdgeInsets.all(16)});

  @override
  Widget build(BuildContext context) => Card(
        margin: const EdgeInsets.only(bottom: 12),
        child: Padding(
          padding: padding,
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (title != null) ...[
              Row(children: [
                Expanded(
                    child: Text(title!,
                        style: Theme.of(context).textTheme.titleMedium)),
                if (trailing != null) trailing!
              ]),
              const SizedBox(height: 12),
            ],
            ...children,
          ]),
        ),
      );
}

/// Small coloured pill (order status, ticket status, tier).
class Pill extends StatelessWidget {
  final String text;
  final Color color;
  const Pill(this.text, this.color, {super.key});
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(
            color: color.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(20)),
        child: Text(text,
            style: TextStyle(
                color: color, fontWeight: FontWeight.w700, fontSize: 12)),
      );
}

Color statusColor(String? s) => switch (s) {
      'delivered' || 'exchanged' => const Color(0xFF15803D),
      'cancelled' || 'returned' || 'return_rejected' => const Color(0xFFDC2626),
      'return_requested' || 'exchange_requested' => const Color(0xFFD97706),
      _ => const Color(0xFF2563EB),
    };

DateTime _lastNav = DateTime(0);

/// Opens a screen. A second tap within 600 ms is ignored, so a double-tap never opens the same page twice.
Future<T?> push<T>(BuildContext context, Widget screen) {
  final now = DateTime.now();
  if (now.difference(_lastNav) < const Duration(milliseconds: 600))
    return Future<T?>.value();
  _lastNav = now;
  return Navigator.push<T>(context, MaterialPageRoute(builder: (_) => screen));
}
