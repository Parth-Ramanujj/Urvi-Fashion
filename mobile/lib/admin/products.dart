import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';

import '../api.dart';
import '../state.dart';
import '../widgets.dart';
import 'common.dart';

class AdminProducts extends StatefulWidget {
  /// Starting filter: '', 'active', 'low', 'out' or 'archived'.
  final String status;
  const AdminProducts({super.key, this.status = ''});
  @override
  State<AdminProducts> createState() => _AdminProductsState();
}

class _AdminProductsState extends State<AdminProducts> {
  String q = '', category = '';
  late String status = widget.status;
  late Future<dynamic> _f = _load();
  Future<dynamic> _load() => Api.get(
      'admin/products', {'q': q, 'category': category, 'status': status});
  void _reload() => setState(() { _f = _load(); });

  Future<void> _open(String id) async {
    await push(context, AdminProductEditor(id: id));
    _reload();
  }

  Future<void> _import() async {
    // shortcut: paste only — no file-picker dependency for .csv files; add file_picker if admins need uploads.
    final csv = await askText(context, 'Paste CSV (header row first)',
        label: 'name, brand, category, subcategory, kind, fabric, mrp, price, sizes, colors, stock, description, image_url',
        lines: 10);
    if (csv == null || csv.isEmpty || !mounted) return;
    dynamic r;
    if (!await act(context,
        () async => r = await Api.post('admin/bulkImportProducts', [csv]))) {
      return;
    }
    _reload();
    final errs = (r?['errors'] as List?) ?? const [];
    if (!mounted) return;
    if (errs.isEmpty) return toast(context, 'Imported ${r?['imported']} products');
    await showDialog(
      context: context,
      builder: (d) => AlertDialog(
        title: Text('Imported ${r?['imported']} · some rows skipped'),
        content: SingleChildScrollView(child: Text(errs.join('\n'))),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(d), child: const Text('OK'))
        ],
      ),
    );
  }

  Future<void> _export() async {
    List<int>? bytes;
    if (!await act(context, () async =>
        bytes = await Api.download('/admin/products/marketplace.csv')) ||
        bytes == null) {
      return;
    }
    await SharePlus.instance.share(ShareParams(files: [
      XFile.fromData(Uint8List.fromList(bytes!),
          mimeType: 'text/csv',
          name:
              'marketplace-catalog-${DateTime.now().toIso8601String().substring(0, 10)}.csv')
    ]));
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    Widget chip(String label, String value) => Padding(
          padding: const EdgeInsets.only(right: 8),
          child: ChoiceChip(
            label: Text(label),
            selected: status == value,
            labelStyle: TextStyle(
                color: status == value ? cs.surface : cs.onSurface,
                fontWeight: FontWeight.w600),
            onSelected: (_) {
              status = value;
              _reload();
            },
          ),
        );
    return Scaffold(
      appBar: AppBar(
        title: TextField(
          decoration: const InputDecoration(
              hintText: 'Search products',
              prefixIcon: Icon(Icons.search),
              isDense: true),
          textInputAction: TextInputAction.search,
          onSubmitted: (v) {
            q = v.trim();
            _reload();
          },
        ),
        actions: [
          PopupMenuButton<String>(
            tooltip: 'CSV',
            onSelected: (v) => v == 'import' ? _import() : _export(),
            itemBuilder: (_) => const [
              PopupMenuItem(value: 'import', child: Text('Bulk import CSV')),
              PopupMenuItem(
                  value: 'export', child: Text('Export marketplace CSV')),
            ],
          ),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(52),
          child: SizedBox(
            height: 52,
            child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 12),
                children: [
                  chip('All', ''),
                  chip('Active', 'active'),
                  chip('Low stock', 'low'),
                  chip('Out of stock', 'out'),
                  chip('Archived', 'archived'),
                ]),
          ),
        ),
      ),
      floatingActionButton: FloatingActionButton.extended(
          onPressed: () => _open('new'),
          icon: const Icon(Icons.add),
          label: const Text('Add product')),
      body: RefreshIndicator(
        onRefresh: () async => _reload(),
        child: Loader(
          future: _f,
          onRetry: _reload,
          builder: (d) {
            final list = d['products'] as List;
            return ListView(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
                children: [
                  DropdownButtonFormField<String>(
                    initialValue: category,
                    decoration: const InputDecoration(
                        labelText: 'Category', isDense: true),
                    items: [
                      const DropdownMenuItem(
                          value: '', child: Text('All categories')),
                      for (final c in d['categories'] as List)
                        DropdownMenuItem(
                            value: '${c['slug']}',
                            child: Text('${c['label']}')),
                    ],
                    onChanged: (v) {
                      category = v ?? '';
                      _reload();
                    },
                  ),
                  const SizedBox(height: 8),
                  Text('${list.length} products',
                      style: Theme.of(context).textTheme.labelLarge),
                  const SizedBox(height: 8),
                  for (final p in list)
                    Card(
                      margin: const EdgeInsets.only(bottom: 10),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(14),
                        onTap: () => _open(p['id']),
                        child: Padding(
                          padding: const EdgeInsets.all(10),
                          child: Row(children: [
                            ClipRRect(
                                borderRadius: BorderRadius.circular(8),
                                child: SizedBox(
                                    width: 56,
                                    height: 70,
                                    child: NetImg(p['image']))),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text('${p['name']}',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: Theme.of(context)
                                            .textTheme
                                            .titleSmall),
                                    Text(
                                        '${p['brand']} · ${p['colors']} colours · ${(p['sizes'] as List).join(', ')}',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis),
                                    const SizedBox(height: 4),
                                    Wrap(
                                        spacing: 6,
                                        runSpacing: 4,
                                        crossAxisAlignment:
                                            WrapCrossAlignment.center,
                                        children: [
                                          Text(rupee(p['price']),
                                              style: const TextStyle(
                                                  fontWeight: FontWeight.w700)),
                                          if (p['flash'] != null)
                                            Pill(
                                                'Flash ${p['flash']['percent']}%',
                                                const Color(0xFFDC2626)),
                                          Pill(
                                              'Stock ${p['stock']}',
                                              p['stock'] == 0
                                                  ? const Color(0xFFDC2626)
                                                  : (p['low'] > 0
                                                      ? const Color(0xFFD97706)
                                                      : const Color(
                                                          0xFF15803D))),
                                          if (p['active'] != true)
                                            const Pill(
                                                'Archived', Color(0xFF71717A)),
                                          Text('${p['sold']} sold',
                                              style: Theme.of(context)
                                                  .textTheme
                                                  .labelSmall),
                                        ]),
                                  ]),
                            ),
                          ]),
                        ),
                      ),
                    ),
                ]);
          },
        ),
      ),
    );
  }
}

/// A colour being edited: kept photo URLs + newly picked phone photos.
class _ColorRow {
  final TextEditingController name;
  String hex;
  final List<String> images;
  final List<XFile> added = [];
  _ColorRow(String n, this.hex, this.images)
      : name = TextEditingController(text: n);
}

/// Create / edit a product — the same fields and rules as the website's product form.
class AdminProductEditor extends StatefulWidget {
  final String id;
  const AdminProductEditor({super.key, required this.id});
  @override
  State<AdminProductEditor> createState() => _AdminProductEditorState();
}

class _AdminProductEditorState extends State<AdminProductEditor> {
  bool loaded = false, busy = false, active = true;
  final c = {
    for (final k in [
      'name',
      'brand',
      'subcategory',
      'fabric',
      'description',
      'details',
      'mrp',
      'price',
      'video'
    ])
      k: TextEditingController()
  };
  String category = '', kind = 'dress';
  List categories = [], kinds = [], allSizes = [];
  final sizes = <String>{};
  final colors = <_ColorRow>[];

  /// Stock per "colourIndex|size"; keyed by index so renaming a colour keeps its stock.
  final stock = <String, TextEditingController>{};
  final variantPrice = <String, dynamic>{};
  dynamic original;

  bool get isNew => widget.id == 'new';

  @override
  void initState() {
    super.initState();
    Api.get('admin/product', {'id': widget.id}).then((d) {
      categories = d['categories'];
      kinds = d['kinds'];
      allSizes = d['sizes'];
      final p = d['product'];
      original = p;
      if (p != null) {
        for (final k in [
          'name',
          'brand',
          'subcategory',
          'fabric',
          'description',
          'mrp',
          'price',
          'video'
        ]) {
          c[k]!.text = '${p[k] ?? ''}';
        }
        c['details']!.text = (p['details'] as List? ?? const []).join('\n');
        category = p['category'];
        kind = p['kind'];
        active = p['active'] == true;
        sizes.addAll((p['sizes'] as List).map((s) => '$s'));
        for (final col in p['colors'] as List) {
          colors.add(_ColorRow(col['name'], col['hex'], [
            for (final i in col['images'] as List)
              if (!'$i'.startsWith('art:')) '$i'
          ]));
        }
        for (final v in p['variants'] as List) {
          final i = colors.indexWhere((x) => x.name.text == v['color']);
          if (i >= 0) {
            stock['$i|${v['size']}'] =
                TextEditingController(text: '${v['stock']}');
            if (v['price'] != null)
              variantPrice['$i|${v['size']}'] = v['price'];
          }
        }
      } else {
        category = categories.isNotEmpty ? categories.first['slug'] : '';
        c['brand']!.text = '';
        colors.add(_ColorRow('', '#e8708f', []));
      }
      if (mounted) setState(() => loaded = true);
    }).catchError((e) {
      if (mounted) toast(context, '$e');
    });
  }

  TextEditingController _stock(int i, String s) =>
      stock.putIfAbsent('$i|$s', () => TextEditingController(text: '0'));

  Future<void> _save() async {
    setState(() => busy = true);
    final data = {
      if (!isNew) 'id': widget.id,
      'name': c['name']!.text,
      'brand': c['brand']!.text,
      'category': category,
      'subcategory': c['subcategory']!.text,
      'kind': kind,
      'fabric': c['fabric']!.text,
      'description': c['description']!.text,
      'details': c['details']!
          .text
          .split('\n')
          .map((x) => x.trim())
          .where((x) => x.isNotEmpty)
          .toList(),
      'mrp': int.tryParse(c['mrp']!.text) ?? 0,
      'price': int.tryParse(c['price']!.text) ?? 0,
      'sizes': allSizes.where((s) => sizes.contains('$s')).toList(),
      'colors': [
        for (final col in colors)
          {'name': col.name.text.trim(), 'hex': col.hex, 'images': col.images}
      ],
      'variants': [
        for (var i = 0; i < colors.length; i++)
          for (final s in sizes)
            {
              'color': colors[i].name.text.trim(),
              'size': s,
              'stock': int.tryParse(_stock(i, s).text) ?? 0,
              'price': variantPrice['$i|$s']
            }
      ],
      'video': c['video']!.text,
      'active': active,
    };
    final files = <String, List<String>>{
      for (var i = 0; i < colors.length; i++)
        if (colors[i].added.isNotEmpty)
          'img$i': [for (final f in colors[i].added) await dataUrl(f)]
    };
    if (!mounted) return;
    final ok = await act(
        context,
        () => Api.post('admin/saveProduct', [
              {
                'fields': {'data': jsonEncode(data)},
                'files': files
              }
            ]),
        isNew ? 'Product added' : 'Product saved');
    if (mounted) setState(() => busy = false);
    if (ok && mounted) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    if (!loaded)
      return Scaffold(
          appBar: AppBar(), body: const SkeletonList(images: false));
    return Scaffold(
      appBar: AppBar(
        title: Text(isNew ? 'Add product' : 'Edit product'),
        actions: [
          if (!isNew)
            IconButton(
              tooltip: 'Delete',
              icon: const Icon(Icons.delete_outline),
              onPressed: () async {
                if (!await confirm(
                        context,
                        'Delete this product?',
                        'Products that are in past orders are archived instead of deleted.',
                        'Delete') ||
                    !context.mounted) return;
                if (await act(
                        context,
                        () => Api.post('admin/deleteProduct', [widget.id]),
                        'Done') &&
                    context.mounted) Navigator.pop(context);
              },
            ),
        ],
      ),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Section(title: 'Basics', children: [
          AdminField(c['name']!, 'Product name'),
          AdminField(c['brand']!, 'Brand'),
          DropdownButtonFormField<String>(
            initialValue:
                categories.any((x) => x['slug'] == category) ? category : null,
            decoration: const InputDecoration(labelText: 'Category'),
            items: [
              for (final x in categories)
                DropdownMenuItem(
                    value: '${x['slug']}', child: Text('${x['label']}'))
            ],
            onChanged: (v) => setState(() => category = v ?? category),
          ),
          const SizedBox(height: 12),
          AdminField(c['subcategory']!, 'Sub-category (e.g. Plazo Sets)'),
          DropdownButtonFormField<String>(
            initialValue: kinds.contains(kind) ? kind : null,
            decoration: const InputDecoration(
                labelText: 'Garment type (for size chart)'),
            items: [
              for (final k in kinds)
                DropdownMenuItem(value: '$k', child: Text('$k'))
            ],
            onChanged: (v) => setState(() => kind = v ?? kind),
          ),
          const SizedBox(height: 12),
          AdminField(c['fabric']!, 'Fabric'),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: active,
            onChanged: (v) => setState(() => active = v),
            title: const Text('Visible in store'),
            subtitle: Text(
                active ? 'Shoppers can see and buy it' : 'Hidden (archived)'),
          ),
        ]),
        Section(title: 'Price', children: [
          Row(children: [
            Expanded(child: AdminField(c['mrp']!, 'MRP ₹', number: true)),
            const SizedBox(width: 10),
            Expanded(
                child:
                    AdminField(c['price']!, 'Selling price ₹', number: true)),
          ]),
          Text('Selling price must be less than or equal to MRP.',
              style: t.labelSmall),
        ]),
        Section(title: 'Description', children: [
          AdminField(c['description']!, 'Description', lines: 4),
          AdminField(c['details']!, 'Details (one per line)', lines: 5),
          AdminField(c['video']!, 'Video link (optional, https://…)'),
        ]),
        Section(title: 'Sizes', children: [
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final s in allSizes)
              FilterChip(
                label: Text('$s'),
                selected: sizes.contains('$s'),
                labelStyle:
                    TextStyle(color: sizes.contains('$s') ? cs.surface : null),
                onSelected: (on) =>
                    setState(() => on ? sizes.add('$s') : sizes.remove('$s')),
              ),
          ]),
        ]),
        for (var i = 0; i < colors.length; i++) _colorCard(i, t, cs),
        OutlinedButton.icon(
          onPressed: colors.length >= 12
              ? null
              : () => setState(() => colors.add(_ColorRow('', '#18181b', []))),
          icon: const Icon(Icons.add),
          label: const Text('Add colour'),
        ),
        const SizedBox(height: 16),
        FilledButton(
            onPressed: busy ? null : _save,
            child: Text(
                busy ? 'Saving…' : (isNew ? 'Add product' : 'Save changes'))),
        const SizedBox(height: 24),
      ]),
    );
  }

  Widget _colorCard(int i, TextTheme t, ColorScheme cs) {
    final col = colors[i];
    return Section(
      title: 'Colour ${i + 1}',
      trailing: colors.length > 1
          ? IconButton(
              icon: const Icon(Icons.delete_outline),
              onPressed: () => setState(() {
                colors.removeAt(i);
                // Re-key stock so later colours keep their numbers.
                final old = Map.of(stock);
                stock.clear();
                old.forEach((k, v) {
                  final idx = int.parse(k.split('|')[0]);
                  if (idx < i) stock[k] = v;
                  if (idx > i) stock['${idx - 1}|${k.split('|')[1]}'] = v;
                });
              }),
            )
          : null,
      children: [
        AdminField(col.name, 'Colour name (e.g. Pink)'),
        ColorPick(
            value: col.hex, onChanged: (v) => setState(() => col.hex = v)),
        const SizedBox(height: 12),
        Text('Photos', style: t.titleSmall),
        const SizedBox(height: 8),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final img in col.images)
            _thumb(NetImg(img), () => setState(() => col.images.remove(img))),
          for (final f in col.added)
            _thumb(Image.file(File(f.path), fit: BoxFit.cover),
                () => setState(() => col.added.remove(f))),
          if (col.images.length + col.added.length < 10)
            InkWell(
              onTap: () async {
                final picked = await pickPhotos(
                    max: 10 - col.images.length - col.added.length);
                setState(() => col.added.addAll(picked));
              },
              child: Container(
                width: 72,
                height: 90,
                decoration: BoxDecoration(
                    border: Border.all(color: cs.outlineVariant),
                    borderRadius: BorderRadius.circular(10)),
                child: const Icon(Icons.add_a_photo_outlined),
              ),
            ),
        ]),
        if (sizes.isNotEmpty) ...[
          const SizedBox(height: 12),
          Text('Stock per size', style: t.titleSmall),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final s in allSizes.where((s) => sizes.contains('$s')))
              SizedBox(
                width: 84,
                child: TextField(
                  controller: _stock(i, '$s'),
                  keyboardType: TextInputType.number,
                  decoration: InputDecoration(labelText: '$s', isDense: true),
                ),
              ),
          ]),
        ],
      ],
    );
  }

  Widget _thumb(Widget img, VoidCallback remove) => Stack(children: [
        ClipRRect(
            borderRadius: BorderRadius.circular(10),
            child: SizedBox(width: 72, height: 90, child: img)),
        Positioned(
          right: 2,
          top: 2,
          child: InkWell(
            onTap: remove,
            child: const CircleAvatar(
                radius: 11,
                backgroundColor: Colors.black54,
                child: Icon(Icons.close, size: 14, color: Colors.white)),
          ),
        ),
      ]);
}
