import 'dart:async';

import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../widgets.dart';

/// Catalog with search suggestions, category, sort and the full website filter set
/// (?category=&q=&sort=&size=&color=&fabric=&brand=&min=&max=&discount=&rating=&sale=).
class ShopScreen extends StatefulWidget {
  final Map<String, String> filters;
  const ShopScreen({super.key, this.filters = const {}});
  @override
  State<ShopScreen> createState() => _ShopScreenState();
}

class _ShopScreenState extends State<ShopScreen> {
  late Map<String, String> f = Map.of(widget.filters)..remove('focus');
  late Future<dynamic> _future = _load();
  final _q = TextEditingController();
  final _focus = FocusNode();
  Timer? _debounce;
  dynamic _suggest;
  dynamic _facets;

  Future<dynamic> _load() => Api.get('products', Map.of(f));

  void _apply(Map<String, String?> changes) => setState(() {
        changes
            .forEach((k, v) => v == null || v.isEmpty ? f.remove(k) : f[k] = v);
        _future = _load();
      });

  void _set(String k, String? v) => _apply({k: v});

  @override
  void initState() {
    super.initState();
    _q.text = f['q'] ?? '';
    _focus.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _focus.dispose();
    super.dispose();
  }

  void _typing(String v) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 250), () async {
      if (v.trim().length < 2) return setState(() => _suggest = null);
      try {
        final s = await Api.post('suggest', [v]);
        if (mounted) setState(() => _suggest = s);
      } catch (_) {}
    });
  }

  void _search(String v) {
    _focus.unfocus();
    _suggest = null;
    _set('q', v.trim());
  }

  int get _activeFilters => [
        'size',
        'color',
        'fabric',
        'brand',
        'min',
        'max',
        'discount',
        'rating'
      ].where(f.containsKey).length;

  Future<void> _openFilters() async {
    final fc = _facets;
    if (fc == null) return;
    final draft = Map<String, String>.from(f);
    List<String> list(String k) =>
        (draft[k] ?? '').split(',').where((x) => x.isNotEmpty).toList();
    void toggle(String k, String v) {
      final l = list(k);
      l.contains(v) ? l.remove(v) : l.add(v);
      l.isEmpty ? draft.remove(k) : draft[k] = l.join(',');
    }

    final maxPrice = ((fc['maxPrice'] as num?) ?? 0).toDouble();
    final applied = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (c) => StatefulBuilder(builder: (c, set) {
        final t = Theme.of(c).textTheme, cs = Theme.of(c).colorScheme;
        Widget chips(String k, List values) =>
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final v in values)
                FilterChip(
                  label: Text('$v'),
                  selected: list(k).contains('$v'),
                  labelStyle: TextStyle(
                      color: list(k).contains('$v') ? cs.surface : null),
                  onSelected: (_) => set(() => toggle(k, '$v')),
                ),
            ]);
        Widget head(String s) => Padding(
            padding: const EdgeInsets.fromLTRB(0, 18, 0, 10),
            child: Text(s, style: t.titleSmall));
        final lo = double.tryParse(draft['min'] ?? '') ?? 0,
            hi = double.tryParse(draft['max'] ?? '') ?? maxPrice;
        return DraggableScrollableSheet(
          expand: false,
          initialChildSize: 0.85,
          maxChildSize: 0.95,
          builder: (c, scroll) => Column(children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: Row(children: [
                Expanded(child: Text('Filters', style: t.titleLarge)),
                TextButton(
                    onPressed: () => set(() {
                          for (final k in [
                            'size',
                            'color',
                            'fabric',
                            'brand',
                            'min',
                            'max',
                            'discount',
                            'rating'
                          ]) {
                            draft.remove(k);
                          }
                        }),
                    child: const Text('Clear all')),
              ]),
            ),
            Expanded(
              child: ListView(
                  controller: scroll,
                  padding: const EdgeInsets.symmetric(horizontal: 20),
                  children: [
                    if ((fc['sizes'] as List).isNotEmpty) ...[
                      head('Size'),
                      chips('size', fc['sizes'])
                    ],
                    if ((fc['colors'] as List).isNotEmpty) ...[
                      head('Colour'),
                      Wrap(spacing: 8, runSpacing: 8, children: [
                        for (final col in fc['colors'] as List)
                          FilterChip(
                            avatar: CircleAvatar(
                                backgroundColor: hexColor(col['hex'])),
                            label: Text('${col['name']}'),
                            selected: list('color').contains(col['name']),
                            labelStyle: TextStyle(
                                color: list('color').contains(col['name'])
                                    ? cs.surface
                                    : null),
                            onSelected: (_) =>
                                set(() => toggle('color', col['name'])),
                          ),
                      ]),
                    ],
                    if (maxPrice > 0) ...[
                      head('Price: ${rupee(lo)} – ${rupee(hi)}'),
                      RangeSlider(
                        values: RangeValues(
                            lo.clamp(0, maxPrice), hi.clamp(0, maxPrice)),
                        max: maxPrice,
                        divisions: 20,
                        onChanged: (r) => set(() {
                          r.start <= 0
                              ? draft.remove('min')
                              : draft['min'] = '${r.start.round()}';
                          r.end >= maxPrice
                              ? draft.remove('max')
                              : draft['max'] = '${r.end.round()}';
                        }),
                      ),
                    ],
                    head('Discount'),
                    Wrap(spacing: 8, children: [
                      for (final d in ['10', '20', '30', '40', '50'])
                        ChoiceChip(
                          label: Text('$d%+'),
                          selected: draft['discount'] == d,
                          labelStyle: TextStyle(
                              color:
                                  draft['discount'] == d ? cs.surface : null),
                          onSelected: (on) => set(() => on
                              ? draft['discount'] = d
                              : draft.remove('discount')),
                        ),
                    ]),
                    head('Customer rating'),
                    Wrap(spacing: 8, children: [
                      for (final r in ['4', '3'])
                        ChoiceChip(
                          label: Text('$r★ & above'),
                          selected: draft['rating'] == r,
                          labelStyle: TextStyle(
                              color: draft['rating'] == r ? cs.surface : null),
                          onSelected: (on) => set(() => on
                              ? draft['rating'] = r
                              : draft.remove('rating')),
                        ),
                    ]),
                    if ((fc['fabrics'] as List).isNotEmpty) ...[
                      head('Fabric'),
                      chips('fabric', fc['fabrics'])
                    ],
                    if ((fc['brands'] as List).length > 1) ...[
                      head('Brand'),
                      chips('brand', fc['brands'])
                    ],
                    const SizedBox(height: 24),
                  ]),
            ),
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 12),
                child: SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                        onPressed: () => Navigator.pop(c, true),
                        child: const Text('Show results'))),
              ),
            ),
          ]),
        );
      }),
    );
    if (applied == true) {
      setState(() {
        f = draft;
        _future = _load();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final sorts = Map<String, dynamic>.from(app.config?['sorts'] ?? {});
    final cs = Theme.of(context).colorScheme, t = Theme.of(context).textTheme;
    final showSuggest = _focus.hasFocus &&
        _suggest != null &&
        ((_suggest['products'] as List).isNotEmpty ||
            (_suggest['terms'] as List).isNotEmpty);
    return Scaffold(
      appBar: AppBar(
        title: TextField(
          controller: _q,
          focusNode: _focus,
          autofocus: widget.filters['focus'] == '1',
          textInputAction: TextInputAction.search,
          decoration: InputDecoration(
            hintText: 'Search products',
            prefixIcon: const Icon(Icons.search),
            isDense: true,
            suffixIcon: _q.text.isEmpty
                ? null
                : IconButton(
                    icon: const Icon(Icons.close),
                    onPressed: () {
                      _q.clear();
                      _search('');
                    }),
          ),
          onChanged: _typing,
          onSubmitted: _search,
        ),
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(104),
          child: Column(children: [
            SizedBox(
              height: 52,
              child: ListView(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  children: [
                    for (final dynamic c in <dynamic>[
                      {'slug': '', 'label': 'All'},
                      ...app.categories,
                    ])
                      Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: ChoiceChip(
                          label: Text(c['label']),
                          labelStyle: TextStyle(
                              fontWeight: FontWeight.w600,
                              color: (f['category'] ?? '') == c['slug']
                                  ? cs.surface
                                  : cs.onSurface),
                          selected: (f['category'] ?? '') == c['slug'],
                          onSelected: (_) => _set('category', c['slug']),
                        ),
                      ),
                  ]),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
              child: Row(children: [
                Expanded(
                  child: OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                        minimumSize: const Size(0, 42)),
                    onPressed: _openFilters,
                    icon: const Icon(Icons.tune, size: 18),
                    label: Text(_activeFilters > 0
                        ? 'Filters ($_activeFilters)'
                        : 'Filters'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: PopupMenuButton<String>(
                    initialValue: f['sort'] ?? 'popular',
                    onSelected: (v) => _set('sort', v),
                    itemBuilder: (_) => [
                      for (final e in sorts.entries)
                        PopupMenuItem(value: e.key, child: Text('${e.value}'))
                    ],
                    child: Container(
                      height: 42,
                      decoration: BoxDecoration(
                          border: Border.all(color: cs.outlineVariant),
                          borderRadius: BorderRadius.circular(14)),
                      child: Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            const Icon(Icons.swap_vert, size: 18),
                            const SizedBox(width: 6),
                            Flexible(
                                child: Text(
                                    '${sorts[f['sort'] ?? 'popular'] ?? 'Sort'}',
                                    overflow: TextOverflow.ellipsis,
                                    style: t.labelLarge)),
                          ]),
                    ),
                  ),
                ),
              ]),
            ),
          ]),
        ),
      ),
      body: Stack(children: [
        RefreshIndicator(
          onRefresh: () async => setState(() { _future = _load(); }),
          child: Loader(
            future: _future,
            onRetry: () => setState(() { _future = _load(); }),
            skeleton: const SkeletonGrid(),
            builder: (data) {
              _facets = data['facets'];
              final items = data['items'] as List;
              return CustomScrollView(slivers: [
                SliverToBoxAdapter(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                    child: Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Text('${items.length} products',
                              style: t.labelLarge
                                  ?.copyWith(color: cs.onSurfaceVariant)),
                          if (f['sale'] == 'flash')
                            InputChip(
                                label: const Text('Flash sale'),
                                onDeleted: () => _set('sale', null)),
                          if ((f['q'] ?? '').isNotEmpty)
                            InputChip(
                                label: Text('"${f['q']}"'),
                                onDeleted: () => _search('')),
                          if (_activeFilters > 0)
                            ActionChip(
                                label: const Text('Clear filters'),
                                onPressed: () => _apply({
                                      for (final k in [
                                        'size',
                                        'color',
                                        'fabric',
                                        'brand',
                                        'min',
                                        'max',
                                        'discount',
                                        'rating'
                                      ])
                                        k: null
                                    })),
                        ]),
                  ),
                ),
                if (items.isEmpty)
                  const SliverFillRemaining(
                      hasScrollBody: false,
                      child: Center(
                          child: Text('No products match — try fewer filters')))
                else
                  ProductGrid(items),
              ]);
            },
          ),
        ),
        if (showSuggest)
          Material(
            elevation: 4,
            color: cs.surface,
            child: ListView(shrinkWrap: true, children: [
              for (final term in _suggest['terms'] as List)
                ListTile(
                  leading: const Icon(Icons.search),
                  title: Text('$term'),
                  onTap: () {
                    _q.text = '$term';
                    _search('$term');
                  },
                ),
              for (final p in _suggest['products'] as List)
                ListTile(
                  leading: ClipRRect(
                      borderRadius: BorderRadius.circular(8),
                      child: SizedBox(
                          width: 40, height: 50, child: NetImg(p['image']))),
                  title: Text('${p['name']}',
                      maxLines: 1, overflow: TextOverflow.ellipsis),
                  subtitle: Text(rupee(p['price'])),
                  onTap: () {
                    _focus.unfocus();
                    openProduct(context, p['slug']);
                  },
                ),
            ]),
          ),
      ]),
    );
  }
}
