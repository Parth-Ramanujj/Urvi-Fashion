import 'dart:async';

import 'package:flutter/material.dart';

import '../api.dart';
import '../widgets.dart';
import 'orders.dart';
import 'people.dart';
import 'products.dart';

/// Admin search across orders, customers and products (the website's Ctrl+K search, `adminSearch`).
class AdminSearch extends StatefulWidget {
  const AdminSearch({super.key});
  @override
  State<AdminSearch> createState() => _AdminSearchState();
}

class _AdminSearchState extends State<AdminSearch> {
  final _c = TextEditingController();
  Timer? _debounce;
  String _q = '';
  Future<dynamic>? _f;

  static const _groups = [
    ('order', 'Orders', Icons.receipt_long_outlined),
    ('customer', 'Customers', Icons.person_outline),
    ('product', 'Products', Icons.checkroom_outlined),
  ];

  @override
  void dispose() {
    _debounce?.cancel();
    _c.dispose();
    super.dispose();
  }

  void _changed(String v) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () {
      final q = v.trim();
      if (q == _q || !mounted) return;
      setState(() {
        _q = q;
        _f = q.length < 2 ? null : Api.post('admin/adminSearch', [q]);
      });
    });
  }

  /// Website hrefs → the matching app screen.
  void _open(Map hit) {
    final href = '${hit['href']}';
    final uri = Uri.parse(href);
    final id = uri.pathSegments.isEmpty ? '' : uri.pathSegments.last;
    switch (hit['type']) {
      case 'order':
        push(context,
            AdminOrders(query: uri.queryParameters['q'] ?? '${hit['title']}'));
      case 'customer':
        push(context, AdminCustomer(id: id));
      case 'product':
        push(context, AdminProductEditor(id: id));
    }
  }

  Widget _hint(IconData icon, String text) => ListView(children: [
        const SizedBox(height: 120),
        Icon(icon, size: 52, color: Theme.of(context).colorScheme.outline),
        const SizedBox(height: 12),
        Text(text,
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.bodyLarge),
      ]);

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(
        title: TextField(
          controller: _c,
          autofocus: true,
          textInputAction: TextInputAction.search,
          onChanged: _changed,
          decoration: InputDecoration(
            hintText: 'Order ref, name, phone, product, SKU',
            isDense: true,
            prefixIcon: const Icon(Icons.search),
            suffixIcon: ListenableBuilder(
              listenable: _c,
              builder: (_, __) => _c.text.isEmpty
                  ? const SizedBox.shrink()
                  : IconButton(
                      tooltip: 'Clear',
                      icon: const Icon(Icons.close),
                      onPressed: () {
                        _c.clear();
                        _changed('');
                      }),
            ),
          ),
        ),
      ),
      body: _f == null
          ? _hint(Icons.manage_search,
              'Type at least 2 letters to search\norders, customers and products')
          : FutureBuilder<dynamic>(
              future: _f,
              builder: (context, s) {
                if (s.hasError) {
                  return ErrorView('${s.error}',
                      onRetry: () => setState(
                          () => _f = Api.post('admin/adminSearch', [_q])));
                }
                if (!s.hasData) {
                  return s.connectionState == ConnectionState.done
                      ? _hint(Icons.search_off, 'Nothing found for "$_q"')
                      : const SkeletonList(images: false);
                }
                final hits = (s.data as List).cast<Map>();
                if (hits.isEmpty) {
                  return _hint(Icons.search_off, 'Nothing found for "$_q"');
                }
                return ListView(
                  keyboardDismissBehavior:
                      ScrollViewKeyboardDismissBehavior.onDrag,
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  children: [
                    for (final (type, label, icon) in _groups)
                      if (hits.any((h) => h['type'] == type)) ...[
                        Padding(
                          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                          child: Text(label.toUpperCase(),
                              style: t.labelMedium?.copyWith(
                                  color: cs.onSurfaceVariant,
                                  letterSpacing: 0.8)),
                        ),
                        for (final h in hits.where((h) => h['type'] == type))
                          ListTile(
                            leading: CircleAvatar(
                                backgroundColor: cs.primaryContainer,
                                foregroundColor: cs.onPrimaryContainer,
                                child: Icon(icon, size: 20)),
                            title: Text('${h['title']}',
                                maxLines: 1, overflow: TextOverflow.ellipsis),
                            subtitle: '${h['sub'] ?? ''}'.isEmpty
                                ? null
                                : Text('${h['sub']}',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis),
                            trailing: const Icon(Icons.chevron_right),
                            onTap: () => _open(h),
                          ),
                      ],
                  ],
                );
              },
            ),
    );
  }
}
