import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:share_plus/share_plus.dart';

import '../api.dart';
import '../state.dart';
import '../widgets.dart';
import 'account.dart';
import 'extras.dart';

class ProductScreen extends StatefulWidget {
  final String slug;
  const ProductScreen({super.key, required this.slug});
  @override
  State<ProductScreen> createState() => _ProductScreenState();
}

class _ProductScreenState extends State<ProductScreen> {
  late Future<dynamic> _future = Api.get('product', {'slug': widget.slug});
  String? color, size;
  int _photo = 0;

  Future<void> _notifyMe(String productId, String s) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (d) => AlertDialog(
        title: Text('Size $s is sold out'),
        content: const Text("We'll notify you as soon as it's back in stock."),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(d, false),
              child: const Text('Cancel')),
          FilledButton(
              onPressed: () => Navigator.pop(d, true),
              child: const Text('Notify me')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    if (app.user == null) {
      final logged = await push<bool>(context, const LoginScreen());
      if (logged != true || !mounted) return;
    }
    try {
      await Api.post('joinWaitlist', [productId, color, s]);
      if (mounted) toast(context, "Done! We'll notify you when $s is back.");
    } catch (e) {
      if (mounted) toast(context, '$e');
    }
  }

  /// Body-measurement chart from the website; tap a row to pick that size.
  void _sizeGuide(dynamic data, void Function(String) pick,
      bool Function(String) available) {
    final chart = data['sizeChart'], rec = data['recommended'];
    final cols = (chart['cols'] as List).cast<String>(),
        rows = Map<String, dynamic>.from(chart['rows']);
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (c) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
        child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Size guide', style: Theme.of(c).textTheme.titleLarge),
              Text('Body measurements in cm. Tap a row to select that size.',
                  style: Theme.of(c).textTheme.bodySmall),
              const SizedBox(height: 12),
              Table(
                border: TableBorder(
                    horizontalInside: BorderSide(
                        color: Theme.of(c).colorScheme.outlineVariant)),
                children: [
                  TableRow(children: [
                    for (final h in ['Size', ...cols])
                      Padding(
                          padding: const EdgeInsets.all(8),
                          child: Text(h,
                              style: const TextStyle(
                                  fontWeight: FontWeight.w700))),
                  ]),
                  for (final e in rows.entries)
                    TableRow(
                      decoration: BoxDecoration(
                          color: e.key == rec ? const Color(0xFFDCFCE7) : null),
                      children: [
                        for (final cell in [
                          '${e.key}${e.key == rec ? ' ✓' : ''}',
                          ...(e.value as List).map((x) => '$x')
                        ])
                          InkWell(
                            onTap: available(e.key)
                                ? () {
                                    pick(e.key);
                                    Navigator.pop(c);
                                  }
                                : null,
                            child: Padding(
                              padding: const EdgeInsets.all(8),
                              child: Text(cell,
                                  style: TextStyle(
                                      color: e.key == rec
                                          ? const Color(0xFF14532D)
                                          : (available(e.key)
                                              ? null
                                              : Colors.grey))),
                            ),
                          ),
                      ],
                    ),
                ],
              ),
              if (rec == null) ...[
                const SizedBox(height: 12),
                TextButton(
                  onPressed: () {
                    Navigator.pop(c);
                    push(context, const ProfileScreen());
                  },
                  child: const Text(
                      'Add your measurements for a personal size pick →'),
                ),
              ],
            ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        body: Loader(
          future: _future,
          skeleton: const SkeletonProduct(),
          onRetry: () => setState(
              () => _future = Api.get('product', {'slug': widget.slug})),
          builder: (data) => _body(context, data),
        ),
      );

  Widget _body(BuildContext context, dynamic data) {
    final p = data['product'];
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final colors = p['colors'] as List, variants = p['variants'] as List;
    color ??= colors.first['name'];
    final c = colors.firstWhere((x) => x['name'] == color,
        orElse: () => colors.first);
    final images = (c['images'] as List).isEmpty ? [null] : c['images'] as List;
    dynamic variant(String s) =>
        variants.firstWhere((v) => v['color'] == color && v['size'] == s,
            orElse: () => null);
    final v = size == null ? null : variant(size!);
    final price = v?['price'] ?? p['price'];
    final width = MediaQuery.of(context).size.width;
    final card = {
      'id': p['id'],
      'slug': p['slug'],
      'name': p['name'],
      'brand': p['brand'],
      'price': p['price'],
      'mrp': p['mrp'],
      'off': p['off'],
      'colors': [
        for (final x in colors)
          {
            'name': x['name'],
            'hex': x['hex'],
            'image': (x['images'] as List).firstOrNull
          }
      ],
    };

    void add() {
      if (size == null) return toast(context, 'Please select a size');
      if ((v?['stock'] ?? 0) <= 0)
        return toast(context, 'This size is sold out');
      app.addToCart({
        'productId': p['id'],
        'slug': p['slug'],
        'name': p['name'],
        'brand': p['brand'],
        'image': images.first ?? '',
        'color': color,
        'size': size,
        'sku': v['sku'],
        'price': price,
        'mrp': p['mrp'],
      });
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: const Text('Added to bag'),
        action: SnackBarAction(
            label: 'VIEW BAG',
            onPressed: () {
              Navigator.popUntil(context, (r) => r.isFirst);
              app.goTab(3);
            }),
      ));
    }

    Widget section(String title, List<Widget> children) => Padding(
          padding: const EdgeInsets.only(top: 24),
          child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: t.titleMedium),
                const SizedBox(height: 12),
                ...children
              ]),
        );

    return Column(children: [
      Expanded(
        child: CustomScrollView(slivers: [
          SliverAppBar(
            expandedHeight: width / photoRatio,
            pinned: true,
            backgroundColor: cs.surface,
            leading: Padding(
              padding: const EdgeInsets.all(6),
              child: IconButton.filled(
                style: IconButton.styleFrom(
                    backgroundColor: Colors.white.withValues(alpha: 0.92),
                    foregroundColor: Colors.black),
                onPressed: () => Navigator.pop(context),
                icon: const Icon(Icons.arrow_back),
              ),
            ),
            actions: [
              Material(
                color: Colors.white.withValues(alpha: 0.92),
                shape: const CircleBorder(),
                child: IconButton(
                  icon: const Icon(Icons.share_outlined, color: Colors.black),
                  onPressed: () => SharePlus.instance.share(ShareParams(
                      text:
                          '${p['name']} — ${rupee(price)}\n$apiBase/product/${p['slug']}')),
                ),
              ),
              const SizedBox(width: 8),
              Padding(
                  padding: const EdgeInsets.only(right: 10),
                  child: WishButton(card))
            ],
            flexibleSpace: FlexibleSpaceBar(
              background: Stack(children: [
                PageView(
                  onPageChanged: (i) => setState(() => _photo = i),
                  children: [for (final img in images) NetImg(img)],
                ),
                if (images.length > 1)
                  Positioned(
                    bottom: 14,
                    left: 0,
                    right: 0,
                    child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          for (var k = 0; k < images.length; k++)
                            AnimatedContainer(
                              duration: const Duration(milliseconds: 200),
                              margin: const EdgeInsets.symmetric(horizontal: 3),
                              width: k == _photo ? 18 : 6,
                              height: 6,
                              decoration: BoxDecoration(
                                  color: k == _photo
                                      ? Colors.black87
                                      : Colors.black26,
                                  borderRadius: BorderRadius.circular(3)),
                            ),
                        ]),
                  ),
              ]),
            ),
          ),
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(16, 18, 16, 8),
            sliver: SliverList.list(children: [
              Text('${p['brand']}'.toUpperCase(),
                  style: t.labelMedium?.copyWith(
                      color: cs.onSurfaceVariant, letterSpacing: 1.2)),
              const SizedBox(height: 4),
              Text('${p['name']}', style: t.headlineSmall),
              const SizedBox(height: 10),
              Row(children: [
                Expanded(
                    child: PriceRow(
                        price: price, mrp: p['mrp'], off: p['off'], size: 20)),
                if ((p['ratingCount'] ?? 0) > 0)
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(
                        color: const Color(0xFF15803D),
                        borderRadius: BorderRadius.circular(8)),
                    child: Text('${p['rating']} ★  ·  ${p['ratingCount']}',
                        style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.w700,
                            fontSize: 12)),
                  ),
              ]),
              const SizedBox(height: 2),
              Text('Inclusive of all taxes',
                  style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant)),
              section('Colour · $color', [
                Wrap(spacing: 12, runSpacing: 12, children: [
                  for (final x in colors)
                    GestureDetector(
                      onTap: () => setState(() {
                        color = x['name'];
                        size = null;
                        _photo = 0;
                      }),
                      child: Container(
                        padding: const EdgeInsets.all(3),
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(
                              color: x['name'] == color
                                  ? cs.onSurface
                                  : cs.outlineVariant,
                              width: x['name'] == color ? 2 : 1),
                        ),
                        child: ClipRRect(
                          borderRadius: BorderRadius.circular(9),
                          child: SizedBox(
                              width: 52,
                              height: 65,
                              child: NetImg((x['images'] as List).firstOrNull)),
                        ),
                      ),
                    ),
                ]),
              ]),
              section('Select size', [
                Wrap(spacing: 10, runSpacing: 10, children: [
                  for (final s in p['sizes'] as List)
                    Builder(builder: (_) {
                      final stock = variant(s)?['stock'] ?? 0;
                      final on = size == s;
                      return GestureDetector(
                        // Sold-out size: offer a back-in-stock alert (website "Notify me").
                        onTap: stock > 0
                            ? () => setState(() => size = s)
                            : app.feature('backInStock')
                                ? () => _notifyMe(p['id'], '$s')
                                : null,
                        child: Container(
                          constraints: const BoxConstraints(minWidth: 56),
                          padding: const EdgeInsets.symmetric(
                              horizontal: 14, vertical: 12),
                          decoration: BoxDecoration(
                            color: on ? cs.onSurface : null,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(
                                color: on ? cs.onSurface : cs.outlineVariant),
                          ),
                          child: Text('$s',
                              textAlign: TextAlign.center,
                              style: t.labelLarge?.copyWith(
                                color: on
                                    ? cs.surface
                                    : (stock > 0
                                        ? cs.onSurface
                                        : cs.onSurfaceVariant
                                            .withValues(alpha: 0.5)),
                                decoration: stock > 0
                                    ? null
                                    : TextDecoration.lineThrough,
                              )),
                        ),
                      );
                    }),
                ]),
                if (data['recommended'] != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 10),
                    child: Text(
                        '✓ Size ${data['recommended']} recommended from your measurements',
                        style: t.labelLarge
                            ?.copyWith(color: const Color(0xFF15803D))),
                  ),
                if (data['sizeChart'] != null)
                  TextButton.icon(
                    style: TextButton.styleFrom(padding: EdgeInsets.zero),
                    onPressed: () => _sizeGuide(
                        data,
                        (s) => setState(() => size = s),
                        (s) => (variant(s)?['stock'] ?? 0) > 0),
                    icon: const Icon(Icons.straighten, size: 18),
                    label: const Text('Size guide'),
                  ),
                if (v != null && v['stock'] > 0 && v['stock'] <= 3)
                  Padding(
                    padding: const EdgeInsets.only(top: 10),
                    child: Text('Hurry, only ${v['stock']} left!',
                        style: t.labelLarge
                            ?.copyWith(color: const Color(0xFFDC2626))),
                  ),
              ]),
              section('Product details', [
                Text('${p['description']}', style: t.bodyMedium),
                const SizedBox(height: 10),
                for (final d in [
                  if ((p['fabric'] ?? '').isNotEmpty) 'Fabric: ${p['fabric']}',
                  ...(p['details'] as List? ?? const [])
                ])
                  Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Padding(
                              padding: const EdgeInsets.only(top: 7, right: 10),
                              child: CircleAvatar(
                                  radius: 2.5,
                                  backgroundColor: cs.onSurfaceVariant)),
                          Expanded(child: Text('$d', style: t.bodyMedium)),
                        ]),
                  ),
              ]),
              section(
                  'Reviews${(p['ratingCount'] ?? 0) > 0 ? ' · ${p['rating']}★ (${p['ratingCount']})' : ''}',
                  [
                    OutlinedButton.icon(
                      onPressed: () async {
                        if (await writeReview(context, p['id'], p['name']) ==
                            true) {
                          setState(() => _future =
                              Api.get('product', {'slug': widget.slug}));
                        }
                      },
                      icon: const Icon(Icons.rate_review_outlined),
                      label: const Text('Write a review'),
                    ),
                    const SizedBox(height: 12),
                    if ((data['reviews'] as List).isEmpty)
                      Text('No reviews yet — be the first!',
                          style: t.bodySmall),
                    for (final r in (data['reviews'] as List).take(10))
                      Padding(
                        padding: const EdgeInsets.only(bottom: 16),
                        child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                  '${'★' * (r['rating'] as num).toInt()}  ${r['title']}',
                                  style: t.titleSmall),
                              const SizedBox(height: 4),
                              Text('${r['body']}', style: t.bodyMedium),
                              if ((r['photos'] as List? ?? const []).isNotEmpty)
                                Padding(
                                  padding:
                                      const EdgeInsets.symmetric(vertical: 8),
                                  child: Wrap(spacing: 8, children: [
                                    for (final ph in r['photos'] as List)
                                      GestureDetector(
                                        onTap: () => showDialog(
                                            context: context,
                                            builder: (_) => Dialog(
                                                child: NetImg(ph,
                                                    fit: BoxFit.contain))),
                                        child: ClipRRect(
                                            borderRadius:
                                                BorderRadius.circular(10),
                                            child: SizedBox(
                                                width: 72,
                                                height: 72,
                                                child: NetImg(ph))),
                                      ),
                                  ]),
                                ),
                              Text(
                                  '${r['name']}${r['verified'] == true ? ' · Verified buyer' : ''}',
                                  style: t.labelSmall
                                      ?.copyWith(color: cs.onSurfaceVariant)),
                            ]),
                      ),
                  ]),
            ]),
          ),
          if ((data['similar'] as List).isNotEmpty) ...[
            SliverToBoxAdapter(
                child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 20, 16, 12),
                    child: Text('You may also like', style: t.titleLarge))),
            SliverToBoxAdapter(
                child: Padding(
                    padding: const EdgeInsets.only(bottom: 24),
                    child: Rail(items: data['similar']))),
          ],
        ]),
      ),
      Material(
        color: cs.surface,
        shape: Border(top: BorderSide(color: cs.outlineVariant)),
        child: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
            child: Row(children: [
              Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(rupee(price),
                        style: t.titleLarge?.copyWith(
                            fontFamily: t.bodyMedium?.fontFamily,
                            fontWeight: FontWeight.w800)),
                    Text(size == null ? 'Select a size' : 'Size $size · $color',
                        style:
                            t.labelSmall?.copyWith(color: cs.onSurfaceVariant)),
                  ]),
              const SizedBox(width: 16),
              Expanded(
                child: FilledButton.icon(
                  onPressed: add,
                  icon: const Icon(Icons.shopping_bag_outlined, size: 20),
                  label: const Text('Add to bag'),
                ),
              ),
            ]),
          ),
        ),
      ),
    ]);
  }
}

/// Write-a-review sheet (stars, title, text, up to 4 photos). Returns true when posted.
Future<bool?> writeReview(
    BuildContext context, String productId, String name) async {
  if (app.user == null) {
    final ok = await push<bool>(context, const LoginScreen());
    if (ok != true || !context.mounted) return false;
  }
  int rating = 0;
  final title = TextEditingController(), body = TextEditingController();
  final photos = <XFile>[];
  bool busy = false;
  return showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    builder: (c) => StatefulBuilder(
      builder: (c, set) => Padding(
        padding: EdgeInsets.fromLTRB(
            20, 0, 20, MediaQuery.of(c).viewInsets.bottom + 20),
        child: SingleChildScrollView(
          child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('Rate & review', style: Theme.of(c).textTheme.titleLarge),
                Text(name, style: Theme.of(c).textTheme.bodySmall),
                const SizedBox(height: 12),
                Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                  for (var i = 1; i <= 5; i++)
                    IconButton(
                      iconSize: 36,
                      onPressed: () => set(() => rating = i),
                      icon: Icon(
                          i <= rating
                              ? Icons.star_rounded
                              : Icons.star_outline_rounded,
                          color: const Color(0xFFF59E0B)),
                    ),
                ]),
                TextField(
                    controller: title,
                    decoration:
                        const InputDecoration(labelText: 'Title (optional)')),
                const SizedBox(height: 10),
                TextField(
                    controller: body,
                    maxLines: 4,
                    decoration: const InputDecoration(
                        labelText:
                            'Tell others about fit, fabric and quality')),
                const SizedBox(height: 10),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  for (final f in photos)
                    Chip(
                        label: Text(f.name, overflow: TextOverflow.ellipsis),
                        onDeleted: () => set(() => photos.remove(f))),
                  if (photos.length < 4)
                    ActionChip(
                      avatar: const Icon(Icons.add_a_photo_outlined, size: 18),
                      label: const Text('Add photos'),
                      onPressed: () async {
                        final picked = await ImagePicker().pickMultiImage(
                            maxWidth: 1600,
                            imageQuality: 80,
                            limit: 4 - photos.length);
                        set(() =>
                            photos.addAll(picked.take(4 - photos.length)));
                      },
                    ),
                ]),
                const SizedBox(height: 14),
                FilledButton(
                  onPressed: busy
                      ? null
                      : () async {
                          if (rating == 0)
                            return toast(c, 'Please choose a star rating');
                          set(() => busy = true);
                          try {
                            final data = [
                              for (final f in photos)
                                'data:image/${f.path.toLowerCase().endsWith('.png') ? 'png' : 'jpeg'};base64,${base64Encode(await f.readAsBytes())}'
                            ];
                            await Api.post('addReview', [
                              {
                                'productId': productId,
                                'rating': rating,
                                'title': title.text,
                                'body': body.text,
                                'photos': data
                              }
                            ]);
                            if (c.mounted) Navigator.pop(c, true);
                            if (context.mounted)
                              toast(context, 'Thanks for your review!');
                          } catch (e) {
                            if (c.mounted) toast(c, '$e');
                            set(() => busy = false);
                          }
                        },
                  child: Text(busy ? 'Posting…' : 'Post review'),
                ),
              ]),
        ),
      ),
    ),
  );
}
