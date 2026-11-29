import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';

import '../api.dart';
import '../state.dart';
import '../widgets.dart';
import 'common.dart';

// Categories, home banners and branding. Each list is saved as a whole (same as the website editors).

// ---------------------------------------------------------------- Categories
class AdminCategories extends StatefulWidget {
  const AdminCategories({super.key});
  @override
  State<AdminCategories> createState() => _AdminCategoriesState();
}

class _AdminCategoriesState extends State<AdminCategories> {
  List<Map<String, dynamic>>? cats;
  final newImages = <String, XFile>{};
  bool busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = await Api.get('admin/categories');
      setState(() =>
          cats = [for (final x in d as List) Map<String, dynamic>.from(x)]);
    } catch (e) {
      if (mounted) toast(context, '$e');
    }
  }

  Future<void> _edit([Map<String, dynamic>? c]) async {
    final isNew = c == null;
    final label = TextEditingController(text: c?['label'] ?? ''),
        tagline = TextEditingController(text: c?['tagline'] ?? '');
    final slug = TextEditingController(text: c?['slug'] ?? '');
    bool active = c?['active'] ?? true;
    XFile? img = c == null ? null : newImages[c['slug']];
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (s) => StatefulBuilder(
        builder: (s, set) => Padding(
          padding: EdgeInsets.fromLTRB(
              20, 0, 20, MediaQuery.of(s).viewInsets.bottom + 20),
          child: SingleChildScrollView(
            child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(isNew ? 'New category' : 'Edit category',
                      style: Theme.of(s).textTheme.titleLarge),
                  const SizedBox(height: 12),
                  AdminField(label, 'Name shown to shoppers'),
                  if (isNew)
                    AdminField(slug, 'Link name (lowercase-with-dashes)',
                        help:
                            'Used in links, e.g. party-wear. Cannot be changed later.'),
                  AdminField(tagline, 'Tagline (optional)'),
                  SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      value: active,
                      onChanged: (v) => set(() => active = v),
                      title: const Text('Visible in store')),
                  Row(children: [
                    ClipRRect(
                      borderRadius: BorderRadius.circular(10),
                      child: SizedBox(
                          width: 64,
                          height: 80,
                          child: img != null
                              ? Image.file(File(img!.path), fit: BoxFit.cover)
                              : NetImg(c?['image'] ?? c?['fallback'])),
                    ),
                    const SizedBox(width: 12),
                    OutlinedButton.icon(
                      onPressed: () async {
                        final f = await pickPhoto();
                        if (f != null) set(() => img = f);
                      },
                      icon: const Icon(Icons.photo_outlined),
                      label: const Text('Cover photo'),
                    ),
                  ]),
                  const SizedBox(height: 16),
                  FilledButton(
                      onPressed: () => Navigator.pop(s, true),
                      child: const Text('Done')),
                ]),
          ),
        ),
      ),
    );
    if (ok != true) return;
    setState(() {
      final row = c ??
          <String, dynamic>{
            'slug': slug.text
                .trim()
                .toLowerCase()
                .replaceAll(RegExp(r'[^a-z0-9]+'), '-')
                .replaceAll(RegExp(r'^-|-$'), '')
          };
      row['label'] = label.text.trim();
      row['tagline'] = tagline.text.trim();
      row['active'] = active;
      if (img != null) newImages[row['slug']] = img!;
      if (isNew) cats!.add(row);
    });
  }

  Future<void> _save() async {
    setState(() => busy = true);
    final data = [
      for (final c in cats!)
        {
          'slug': c['slug'],
          'label': c['label'],
          'tagline': c['tagline'] ?? '',
          'image': c['image'],
          'active': c['active'] == true
        }
    ];
    final files = {
      for (final e in newImages.entries)
        'image-${e.key}': [await dataUrl(e.value)]
    };
    if (!mounted) return;
    if (await act(
        context,
        () => Api.post('admin/saveCategories', [
              {
                'fields': {'data': jsonEncode(data)},
                'files': files
              }
            ]),
        'Categories saved')) {
      newImages.clear();
      app.refresh();
      await _load();
    }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Categories'), actions: [
          IconButton(onPressed: () => _edit(), icon: const Icon(Icons.add))
        ]),
        body: cats == null
            ? const SkeletonList(images: false)
            : ReorderableListView(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 100),
                header: Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Text(
                      'Drag ☰ to change the order shoppers see. Tap to edit. Then press Save.',
                      style: Theme.of(context).textTheme.bodySmall),
                ),
                onReorder: (a, b) => setState(() {
                  if (b > a) b--;
                  cats!.insert(b, cats!.removeAt(a));
                }),
                children: [
                  for (final c in cats!)
                    Card(
                      key: ValueKey(c['slug']),
                      margin: const EdgeInsets.only(bottom: 8),
                      child: ListTile(
                        onTap: () => _edit(c),
                        leading: ClipRRect(
                          borderRadius: BorderRadius.circular(8),
                          child: SizedBox(
                              width: 44,
                              height: 56,
                              child: newImages[c['slug']] != null
                                  ? Image.file(File(newImages[c['slug']]!.path),
                                      fit: BoxFit.cover)
                                  : NetImg(c['image'] ?? c['fallback'])),
                        ),
                        title: Text('${c['label']}'),
                        subtitle: Text(
                            '${c['count'] ?? 0} products${c['active'] == true ? '' : ' · hidden'}'),
                        trailing: const Icon(Icons.drag_handle),
                      ),
                    ),
                ],
              ),
        bottomNavigationBar: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: FilledButton(
                onPressed: busy || cats == null ? null : _save,
                child: Text(busy ? 'Saving…' : 'Save categories')),
          ),
        ),
      );
}

// ---------------------------------------------------------------- Banners
class AdminBanners extends StatefulWidget {
  const AdminBanners({super.key});
  @override
  State<AdminBanners> createState() => _AdminBannersState();
}

class _AdminBannersState extends State<AdminBanners> {
  List<Map<String, dynamic>>? banners;
  List categories = [];
  final newImages = <String, XFile>{};
  bool busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = await Api.get('admin/banners');
      setState(() {
        banners = [
          for (final x in d['banners'] as List) Map<String, dynamic>.from(x)
        ];
        categories = d['categories'];
      });
    } catch (e) {
      if (mounted) toast(context, '$e');
    }
  }

  Future<void> _edit([Map<String, dynamic>? b]) async {
    final isNew = b == null;
    final row = b ??
        <String, dynamic>{
          'id': 'b${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}',
          'eyebrow': '',
          'title': '',
          'subtitle': '',
          'cta': 'Shop now',
          'href': '/shop',
          'from': '#f4f1ec',
          'to': '#efe7dc',
          'art': {'kind': 'dress', 'hex': '#e8708f'},
          'active': true,
        };
    final f = {
      for (final k in ['eyebrow', 'title', 'subtitle', 'cta', 'href', 'badge'])
        k: TextEditingController(text: '${row[k] ?? ''}')
    };
    bool fullImage = row['fullImage'] == true, active = row['active'] != false;
    XFile? img = newImages[row['id']];
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (s) => StatefulBuilder(
        builder: (s, set) => Padding(
          padding: EdgeInsets.fromLTRB(
              20, 0, 20, MediaQuery.of(s).viewInsets.bottom + 20),
          child: SingleChildScrollView(
            child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(isNew ? 'New banner' : 'Edit banner',
                      style: Theme.of(s).textTheme.titleLarge),
                  const SizedBox(height: 12),
                  Row(children: [
                    ClipRRect(
                      borderRadius: BorderRadius.circular(10),
                      child: SizedBox(
                          width: 80,
                          height: 96,
                          child: img != null
                              ? Image.file(File(img!.path), fit: BoxFit.cover)
                              : NetImg(row['image'])),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () async {
                          final p = await pickPhoto();
                          if (p != null) set(() => img = p);
                        },
                        icon: const Icon(Icons.photo_outlined),
                        label: const Text('Banner photo (portrait works best)'),
                      ),
                    ),
                  ]),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    value: fullImage,
                    onChanged: (v) => set(() => fullImage = v),
                    title: const Text('Photo only (no text)'),
                  ),
                  AdminField(
                      f['eyebrow']!, 'Small heading (e.g. THE FESTIVE EDIT)'),
                  AdminField(f['title']!, 'Title'),
                  AdminField(f['subtitle']!, 'Subtitle', lines: 2),
                  AdminField(f['badge']!, 'Badge (e.g. Up to 40% off)'),
                  AdminField(f['cta']!, 'Button text'),
                  DropdownButtonFormField<String>(
                    initialValue: null,
                    hint: Text('Link: ${f['href']!.text}'),
                    decoration:
                        const InputDecoration(labelText: 'Button opens'),
                    items: [
                      const DropdownMenuItem(
                          value: '/shop', child: Text('All products')),
                      const DropdownMenuItem(
                          value: '/shop?sort=new', child: Text('New arrivals')),
                      const DropdownMenuItem(
                          value: '/shop?sale=flash', child: Text('Flash sale')),
                      for (final c in categories)
                        DropdownMenuItem(
                            value: '/shop?category=${c['slug']}',
                            child: Text('${c['label']}')),
                    ],
                    onChanged: (v) =>
                        set(() => f['href']!.text = v ?? f['href']!.text),
                  ),
                  SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      value: active,
                      onChanged: (v) => set(() => active = v),
                      title: const Text('Show on home screen')),
                  const SizedBox(height: 8),
                  FilledButton(
                      onPressed: () => Navigator.pop(s, true),
                      child: const Text('Done')),
                ]),
          ),
        ),
      ),
    );
    if (ok != true) return;
    setState(() {
      for (final e in f.entries) {
        row[e.key] = e.value.text.trim();
      }
      row['fullImage'] = fullImage;
      row['active'] = active;
      if (img != null) newImages[row['id']] = img!;
      if (isNew) banners!.add(row);
    });
  }

  Future<void> _save() async {
    setState(() => busy = true);
    final files = {
      for (final e in newImages.entries)
        'image-${e.key}': [await dataUrl(e.value)]
    };
    if (!mounted) return;
    if (await act(
        context,
        () => Api.post('admin/saveBanners', [
              {
                'fields': {'data': jsonEncode(banners)},
                'files': files
              }
            ]),
        'Banners saved')) {
      newImages.clear();
      app.refresh();
      await _load();
    }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: const Text('Home banners'),
          actions: [
            if ((banners?.length ?? 8) < 8)
              IconButton(onPressed: () => _edit(), icon: const Icon(Icons.add))
          ],
        ),
        body: banners == null
            ? const SkeletonList(images: false)
            : ReorderableListView(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 100),
                header: Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Text(
                      'Up to 8 banners. Drag ☰ to reorder, tap to edit, then Save.',
                      style: Theme.of(context).textTheme.bodySmall),
                ),
                onReorder: (a, b) => setState(() {
                  if (b > a) b--;
                  banners!.insert(b, banners!.removeAt(a));
                }),
                children: [
                  for (final b in banners!)
                    Card(
                      key: ValueKey(b['id']),
                      margin: const EdgeInsets.only(bottom: 8),
                      child: ListTile(
                        onTap: () => _edit(b),
                        leading: ClipRRect(
                          borderRadius: BorderRadius.circular(8),
                          child: SizedBox(
                              width: 48,
                              height: 60,
                              child: newImages[b['id']] != null
                                  ? Image.file(File(newImages[b['id']]!.path),
                                      fit: BoxFit.cover)
                                  : NetImg(b['image'])),
                        ),
                        title: Text(
                            '${b['title']}'.replaceAll('\n', ' ').isEmpty
                                ? '(photo only)'
                                : '${b['title']}'.replaceAll('\n', ' '),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis),
                        subtitle: Text(
                            '${b['href']}${b['active'] == false ? ' · hidden' : ''}'),
                        trailing:
                            Row(mainAxisSize: MainAxisSize.min, children: [
                          IconButton(
                              icon: const Icon(Icons.delete_outline),
                              onPressed: () =>
                                  setState(() => banners!.remove(b))),
                          const Icon(Icons.drag_handle),
                        ]),
                      ),
                    ),
                ],
              ),
        bottomNavigationBar: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: FilledButton(
                onPressed: busy || banners == null ? null : _save,
                child: Text(busy ? 'Saving…' : 'Save banners')),
          ),
        ),
      );
}

// ---------------------------------------------------------------- Branding
class AdminBranding extends StatefulWidget {
  const AdminBranding({super.key});
  @override
  State<AdminBranding> createState() => _AdminBrandingState();
}

class _AdminBrandingState extends State<AdminBranding> {
  Map<String, dynamic>? brand;
  Map fonts = {};
  final c = <String, TextEditingController>{};
  XFile? logo, icon;
  bool removeLogo = false, removeIcon = false, busy = false;

  static const _top = [
    'name',
    'shortName',
    'tagline',
    'description',
    'footerAbout',
    'orderPrefix',
    'membershipName',
    'coinName'
  ];
  static const _contact = ['email', 'phone', 'whatsapp', 'address'];
  static const _legal = ['company', 'gstin', 'address', 'invoiceNote'];

  @override
  void initState() {
    super.initState();
    Api.get('admin/brand').then((d) {
      final b = Map<String, dynamic>.from(d['brand']);
      for (final k in _top) {
        c[k] = TextEditingController(text: '${b[k] ?? ''}');
      }
      for (final k in _contact) {
        c['contact.$k'] =
            TextEditingController(text: '${b['contact']?[k] ?? ''}');
      }
      for (final k in _legal) {
        c['legal.$k'] = TextEditingController(text: '${b['legal']?[k] ?? ''}');
      }
      c['announcement'] =
          TextEditingController(text: '${b['announcement']?['text'] ?? ''}');
      setState(() {
        brand = b;
        fonts = d['fonts'];
      });
    }).catchError((e) {
      if (mounted) toast(context, '$e');
    });
  }

  Future<void> _save() async {
    final b = Map<String, dynamic>.from(brand!)
      ..remove('logo')
      ..remove('icon');
    for (final k in _top) {
      b[k] = c[k]!.text.trim();
    }
    b['contact'] = {for (final k in _contact) k: c['contact.$k']!.text.trim()};
    b['legal'] = {for (final k in _legal) k: c['legal.$k']!.text.trim()};
    b['announcement'] = {
      'enabled': brand!['announcement']?['enabled'] == true,
      'text': c['announcement']!.text.trim()
    };
    setState(() => busy = true);
    final files = {
      if (logo != null) 'logo': [await dataUrl(logo!)],
      if (icon != null) 'icon': [await dataUrl(icon!)]
    };
    if (!mounted) return;
    final ok = await act(
        context,
        () => Api.post('admin/saveBrand', [
              {
                'fields': {
                  'data': jsonEncode(b),
                  if (removeLogo) 'removeLogo': '1',
                  if (removeIcon) 'removeIcon': '1'
                },
                'files': files
              }
            ]),
        icon != null || removeIcon
            ? 'Saved. Follow the steps below to update the app icon on phones.'
            : 'Branding saved — the app updates for everyone');
    if (ok && (icon != null || removeIcon)) {
      Api.prefs.setBool('appIconPending', true);
      icon = null;
      removeIcon = false;
    }
    if (mounted) setState(() => busy = false);
    if (ok) app.refresh();
  }

  /// The home-screen icon is built into the app, so a new icon needs an app update. Exact steps, with copy buttons.
  Widget _iconSteps(Map<String, dynamic> b) {
    final pending = Api.prefs.getBool('appIconPending') ?? false;
    final t = Theme.of(context).textTheme;
    final appId = '${b['android']?['packageName'] ?? ''}'.isNotEmpty
        ? '${b['android']['packageName']}'
        : 'com.${'${b['name']}'.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]'), '')}.app';
    Widget cmd(String text) => Container(
          margin: const EdgeInsets.only(top: 6),
          padding: const EdgeInsets.fromLTRB(12, 6, 4, 6),
          decoration: BoxDecoration(
              color: const Color(0xFF18181B),
              borderRadius: BorderRadius.circular(8)),
          child: Row(children: [
            Expanded(
                child: Text(text,
                    style: const TextStyle(
                        color: Colors.white,
                        fontFamily: 'monospace',
                        fontSize: 11))),
            IconButton(
              icon: const Icon(Icons.copy, size: 16, color: Colors.white),
              onPressed: () {
                Clipboard.setData(ClipboardData(text: text));
                toast(context, 'Copied');
              },
            ),
          ]),
        );
    Widget step(int n, String text, [String? command]) => Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            CircleAvatar(
                radius: 11,
                child: Text('$n', style: const TextStyle(fontSize: 11))),
            const SizedBox(width: 10),
            Expanded(
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                  Text(text, style: t.bodySmall),
                  if (command != null) cmd(command)
                ])),
          ]),
        );
    return Card(
      color: pending ? const Color(0xFFFFFBEB) : null,
      margin: const EdgeInsets.only(bottom: 12),
      shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(
              color: pending
                  ? const Color(0xFFFCD34D)
                  : Theme.of(context).colorScheme.outlineVariant)),
      child: ExpansionTile(
        initiallyExpanded: pending,
        shape: const Border(),
        leading: Icon(pending ? Icons.warning_amber_rounded : Icons.smartphone,
            color: pending ? const Color(0xFFD97706) : null),
        title: Text(
            pending
                ? 'App icon changed — update the app'
                : 'How to change the app icon',
            style: t.titleSmall
                ?.copyWith(color: pending ? const Color(0xFF92400E) : null)),
        childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        children: [
          Text(
              'Logo, colours, fonts, banners, products and prices update in the app automatically. Only the home-screen '
              'app icon is built into the app (Android/iOS rule), so a new icon needs an app update:',
              style: t.bodySmall),
          const SizedBox(height: 12),
          step(1,
              "On the laptop, open PowerShell in the project's mobile folder."),
          step(2,
              'Raise the version in mobile/pubspec.yaml (Play Store needs a higher number), e.g. 1.0.0+1 → 1.0.1+2.'),
          step(3, 'Download this icon into the app and make all icon sizes:',
              '.\\setup.ps1 -Name "${b['name']}" -AppId "$appId" -Api "$apiBase"'),
          step(4, 'Build the Play Store file:',
              'flutter build appbundle --dart-define-from-file=env.json'),
          step(5,
              'Play Console → your app → Production → Create new release → upload mobile/build/app/outputs/bundle/release/app-release.aab → roll out.'),
          step(6,
              'Customers see the new icon after the app updates on their phone.'),
          if (pending)
            Align(
              alignment: Alignment.centerLeft,
              child: FilledButton.icon(
                onPressed: () =>
                    setState(() => Api.prefs.remove('appIconPending')),
                icon: const Icon(Icons.check),
                label: const Text('Done — app updated'),
              ),
            ),
        ],
      ),
    );
  }

  Widget _imagePick(String label, String? current, XFile? picked, bool removed,
          void Function(XFile?) onPick, VoidCallback onRemove) =>
      Row(children: [
        Container(
          width: 72,
          height: 72,
          padding: const EdgeInsets.all(6),
          decoration: BoxDecoration(
              border: Border.all(
                  color: Theme.of(context).colorScheme.outlineVariant),
              borderRadius: BorderRadius.circular(12)),
          child: picked != null
              ? Image.file(File(picked.path), fit: BoxFit.contain)
              : (!removed && (current ?? '').isNotEmpty
                  ? NetImg(current, fit: BoxFit.contain, background: false)
                  : const Icon(Icons.image_outlined)),
        ),
        const SizedBox(width: 12),
        Expanded(child: Text(label)),
        IconButton(
            icon: const Icon(Icons.upload_outlined),
            onPressed: () async => onPick(await pickPhoto())),
        IconButton(icon: const Icon(Icons.delete_outline), onPressed: onRemove),
      ]);

  @override
  Widget build(BuildContext context) {
    final b = brand;
    if (b == null)
      return Scaffold(
          appBar: AppBar(), body: const SkeletonList(images: false));
    return Scaffold(
      appBar: AppBar(title: const Text('Branding')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        _iconSteps(b),
        Section(title: 'Logo & icon', children: [
          _imagePick(
              'Wide logo (header, invoice)',
              b['logo'],
              logo,
              removeLogo,
              (f) => setState(() {
                    logo = f ?? logo;
                    removeLogo = false;
                  }),
              () => setState(() {
                    logo = null;
                    removeLogo = true;
                  })),
          const SizedBox(height: 10),
          _imagePick(
              'Square app icon (PNG/JPG)',
              b['icon'],
              icon,
              removeIcon,
              (f) => setState(() {
                    icon = f ?? icon;
                    removeIcon = false;
                  }),
              () => setState(() {
                    icon = null;
                    removeIcon = true;
                  })),
        ]),
        Section(title: 'Store', children: [
          AdminField(c['name']!, 'Store name'),
          AdminField(c['shortName']!, 'Short name (max 12)'),
          AdminField(c['tagline']!, 'Tagline'),
          AdminField(c['description']!, 'Description', lines: 3),
          AdminField(c['footerAbout']!, 'About text (footer)', lines: 3),
        ]),
        Section(title: 'Look', children: [
          Text('Brand colour', style: Theme.of(context).textTheme.titleSmall),
          const SizedBox(height: 8),
          ColorPick(
              value: '${b['primary']}',
              onChanged: (v) => setState(() => b['primary'] = v)),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            initialValue: '${b['font']}',
            decoration: const InputDecoration(labelText: 'Fonts'),
            items: [
              for (final e in fonts.entries)
                DropdownMenuItem(value: '${e.key}', child: Text('${e.value}'))
            ],
            onChanged: (v) => setState(() => b['font'] = v),
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            initialValue: '${b['defaultTheme']}',
            decoration: const InputDecoration(labelText: 'Default theme'),
            items: const [
              DropdownMenuItem(value: 'system', child: Text('Follow phone')),
              DropdownMenuItem(value: 'light', child: Text('Light')),
              DropdownMenuItem(value: 'dark', child: Text('Dark')),
            ],
            onChanged: (v) => setState(() => b['defaultTheme'] = v),
          ),
        ]),
        Section(title: 'Announcement bar', children: [
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: b['announcement']?['enabled'] == true,
            onChanged: (v) => setState(() =>
                b['announcement'] = {...?b['announcement'], 'enabled': v}),
            title: const Text('Show announcement'),
          ),
          AdminField(c['announcement']!, 'Text', lines: 2),
        ]),
        Section(title: 'Contact', children: [
          AdminField(c['contact.email']!, 'Support email'),
          AdminField(c['contact.phone']!, 'Phone'),
          AdminField(c['contact.whatsapp']!,
              'WhatsApp number (with country code, e.g. 919876543210)'),
          AdminField(c['contact.address']!, 'Address', lines: 2),
        ]),
        Section(title: 'Invoice details', children: [
          AdminField(c['legal.company']!, 'Company name'),
          AdminField(c['legal.gstin']!, 'GSTIN (15 characters)'),
          AdminField(c['legal.address']!, 'Registered address', lines: 2),
          AdminField(c['legal.invoiceNote']!, 'Invoice note', lines: 2),
        ]),
        Section(title: 'Names', children: [
          AdminField(c['orderPrefix']!, 'Order number prefix (2–4 letters)'),
          AdminField(c['coinName']!, 'Reward coin name'),
          AdminField(c['membershipName']!, 'Membership name (e.g. Plus)'),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: b['showDemoLogins'] == true,
            onChanged: (v) => setState(() => b['showDemoLogins'] = v),
            title: const Text('Show demo logins on website login page'),
          ),
        ]),
        FilledButton(
            onPressed: busy ? null : _save,
            child: Text(busy ? 'Saving…' : 'Save branding')),
        const SizedBox(height: 24),
      ]),
    );
  }
}
