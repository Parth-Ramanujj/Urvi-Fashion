import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../widgets.dart';
import 'common.dart';

/// Coupons, flash sales and notification campaigns (website Admin → Marketing).
class AdminOffers extends StatefulWidget {
  const AdminOffers({super.key});
  @override
  State<AdminOffers> createState() => _AdminOffersState();
}

class _AdminOffersState extends State<AdminOffers> {
  late Future<dynamic> _f = Api.get('admin/offers');
  void _reload() => setState(() { _f = Api.get('admin/offers'); });

  Future<void> _newCoupon() async {
    String type = 'percent';
    final f = {
      for (final k in [
        'code',
        'value',
        'minOrder',
        'maxDiscount',
        'days',
        'description'
      ])
        k: TextEditingController()
    };
    f['value']!.text = '10';
    f['minOrder']!.text = '0';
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
                  Text('New coupon', style: Theme.of(s).textTheme.titleLarge),
                  const SizedBox(height: 12),
                  AdminField(
                      f['code']!, 'Code (4–20 letters/numbers, e.g. DIWALI20)'),
                  SegmentedButton<String>(
                    showSelectedIcon: false,
                    segments: const [
                      ButtonSegment(value: 'percent', label: Text('% off')),
                      ButtonSegment(value: 'flat', label: Text('₹ off'))
                    ],
                    selected: {type},
                    onSelectionChanged: (v) => set(() => type = v.first),
                  ),
                  const SizedBox(height: 12),
                  AdminField(f['value']!,
                      type == 'percent' ? 'Percent off (max 90)' : 'Rupees off',
                      number: true),
                  AdminField(f['minOrder']!, 'Minimum order ₹', number: true),
                  if (type == 'percent')
                    AdminField(f['maxDiscount']!, 'Max discount ₹ (optional)',
                        number: true),
                  AdminField(f['days']!, 'Expires after days (optional)',
                      number: true),
                  AdminField(
                      f['description']!, 'Description shown to shoppers'),
                  FilledButton(
                      onPressed: () => Navigator.pop(s, true),
                      child: const Text('Create coupon')),
                ]),
          ),
        ),
      ),
    );
    if (ok != true || !mounted) return;
    final days = int.tryParse(f['days']!.text);
    if (await act(
        context,
        () => Api.post('admin/saveCoupon', [
              {
                'code': f['code']!.text.trim().toUpperCase(),
                'type': type,
                'value': int.tryParse(f['value']!.text) ?? 0,
                'minOrder': int.tryParse(f['minOrder']!.text) ?? 0,
                if (int.tryParse(f['maxDiscount']!.text) != null)
                  'maxDiscount': int.parse(f['maxDiscount']!.text),
                if (days != null && days > 0)
                  'expiresAt': DateTime.now()
                      .add(Duration(days: days))
                      .millisecondsSinceEpoch,
                'description': f['description']!.text.trim(),
                'active': true,
              }
            ]),
        'Coupon created')) {
      _reload();
    }
  }

  Future<void> _flashSale(List products) async {
    final picked = <String>{};
    final pct = TextEditingController(text: '20'),
        hours = TextEditingController(text: '24');
    String search = '';
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (s) => StatefulBuilder(
        builder: (s, set) {
          final shown = products
              .where((p) => '${p['name']}'.toLowerCase().contains(search))
              .toList();
          return DraggableScrollableSheet(
            expand: false,
            initialChildSize: 0.9,
            builder: (s, scroll) => Padding(
              padding: EdgeInsets.fromLTRB(
                  20, 0, 20, MediaQuery.of(s).viewInsets.bottom + 12),
              child: Column(children: [
                Text('Start flash sale',
                    style: Theme.of(s).textTheme.titleLarge),
                const SizedBox(height: 10),
                Row(children: [
                  Expanded(
                      child: AdminField(pct, '% off (5–80)', number: true)),
                  const SizedBox(width: 10),
                  Expanded(
                      child: AdminField(hours, 'Runs for hours', number: true)),
                ]),
                TextField(
                    decoration: const InputDecoration(
                        hintText: 'Search products',
                        prefixIcon: Icon(Icons.search),
                        isDense: true),
                    onChanged: (v) => set(() => search = v.toLowerCase())),
                Row(children: [
                  Text('${picked.length} selected'),
                  const Spacer(),
                  TextButton(
                      onPressed: () => set(
                          () => picked.addAll(shown.map((p) => '${p['id']}'))),
                      child: const Text('Select all shown')),
                ]),
                Expanded(
                  child: ListView(controller: scroll, children: [
                    for (final p in shown)
                      CheckboxListTile(
                        contentPadding: EdgeInsets.zero,
                        value: picked.contains(p['id']),
                        onChanged: (v) => set(() => v == true
                            ? picked.add(p['id'])
                            : picked.remove(p['id'])),
                        secondary: ClipRRect(
                            borderRadius: BorderRadius.circular(6),
                            child: SizedBox(
                                width: 36,
                                height: 45,
                                child: NetImg(p['image']))),
                        title: Text('${p['name']}',
                            maxLines: 1, overflow: TextOverflow.ellipsis),
                        subtitle: Text(rupee(p['price'])),
                      ),
                  ]),
                ),
                SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                        onPressed: picked.isEmpty
                            ? null
                            : () => Navigator.pop(s, true),
                        child: const Text('Start sale'))),
              ]),
            ),
          );
        },
      ),
    );
    if (ok != true || !mounted) return;
    final ends = DateTime.now()
        .add(Duration(hours: int.tryParse(hours.text) ?? 24))
        .millisecondsSinceEpoch;
    if (await act(
        context,
        () => Api.post('admin/createFlashSale',
            [picked.toList(), int.tryParse(pct.text) ?? 0, ends]),
        'Flash sale is live')) _reload();
  }

  Future<void> _campaign() async {
    final title = TextEditingController(),
        body = TextEditingController(),
        href = TextEditingController(text: '/shop');
    String audience = 'all';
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
                  Text('Send notification',
                      style: Theme.of(s).textTheme.titleLarge),
                  const SizedBox(height: 4),
                  Text(
                      'Shows in every shopper\'s notifications (🔔) in the app and website.',
                      style: Theme.of(s).textTheme.bodySmall),
                  const SizedBox(height: 12),
                  AdminField(title, 'Title (3–80)'),
                  AdminField(body, 'Message (3–240)', lines: 3),
                  AdminField(href, 'Opens link (e.g. /shop?sale=flash)'),
                  SegmentedButton<String>(
                    showSelectedIcon: false,
                    segments: const [
                      ButtonSegment(value: 'all', label: Text('Everyone')),
                      ButtonSegment(
                          value: 'customers',
                          label: Text('Customers with orders'))
                    ],
                    selected: {audience},
                    onSelectionChanged: (v) => set(() => audience = v.first),
                  ),
                  const SizedBox(height: 12),
                  FilledButton(
                      onPressed: () => Navigator.pop(s, true),
                      child: const Text('Send')),
                ]),
          ),
        ),
      ),
    );
    if (ok != true || !mounted) return;
    try {
      final r = await Api.post('admin/sendCampaign', [
        {
          'title': title.text,
          'body': body.text,
          'href': href.text,
          'audience': audience
        }
      ]);
      if (mounted) toast(context, 'Sent to ${r?['reach'] ?? 0} people');
      _reload();
    } catch (e) {
      if (mounted) toast(context, '$e');
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Offers & marketing')),
        body: RefreshIndicator(
          onRefresh: () async => _reload(),
          child: Loader(
            future: _f,
            onRetry: _reload,
            builder: (d) {
              final t = Theme.of(context).textTheme;
              return ListView(padding: const EdgeInsets.all(16), children: [
                Row(children: [
                  Expanded(
                      child: FilledButton.tonalIcon(
                          onPressed: _newCoupon,
                          icon: const Icon(Icons.add),
                          label: const Text('Coupon'))),
                  const SizedBox(width: 8),
                  Expanded(
                      child: FilledButton.tonalIcon(
                          onPressed: () => _flashSale(d['products']),
                          icon: const Icon(Icons.bolt),
                          label: const Text('Flash sale'))),
                ]),
                const SizedBox(height: 8),
                FilledButton.tonalIcon(
                    onPressed: _campaign,
                    icon: const Icon(Icons.campaign_outlined),
                    label: const Text('Send notification to shoppers')),
                const SizedBox(height: 12),
                Section(
                  title: 'Live flash sales',
                  trailing: (d['flash'] as List).isEmpty
                      ? null
                      : TextButton(
                          onPressed: () async {
                            if (await confirm(
                                    context, 'End all flash sales?') &&
                                context.mounted &&
                                await act(
                                    context,
                                    () => Api.post('admin/endFlashSale'),
                                    'All sales ended')) _reload();
                          },
                          child: const Text('End all'),
                        ),
                  children: [
                    if ((d['flash'] as List).isEmpty)
                      Text('No flash sale running.', style: t.bodySmall),
                    for (final p in d['flash'] as List)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: ClipRRect(
                            borderRadius: BorderRadius.circular(6),
                            child: SizedBox(
                                width: 36,
                                height: 45,
                                child: NetImg(p['image']))),
                        title: Text('${p['name']}',
                            maxLines: 1, overflow: TextOverflow.ellipsis),
                        subtitle: Text(
                            '${p['percent']}% off · ends ${fmtDateTime(p['endsAt'])}'),
                        trailing: IconButton(
                          icon: const Icon(Icons.stop_circle_outlined),
                          onPressed: () async {
                            if (await act(
                                context,
                                () => Api.post('admin/endFlashSale', [p['id']]),
                                'Sale ended')) _reload();
                          },
                        ),
                      ),
                  ],
                ),
                Section(title: 'Coupons', children: [
                  for (final c in d['coupons'] as List)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(
                          '${c['code']}${c['personal'] == true ? ' · personal' : ''}',
                          style:
                              t.titleSmall?.copyWith(fontFamily: 'monospace')),
                      subtitle: Text(
                          '${c['type'] == 'percent' ? '${c['value']}% off' : '${rupee(c['value'])} off'} · min ${rupee(c['minOrder'])} · used ${c['used'] ?? 0}'
                          '${c['expiresAt'] != null ? ' · till ${fmtDate(c['expiresAt'])}' : ''}\n${c['description'] ?? ''}'),
                      isThreeLine: true,
                      trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                        Switch(
                          value: c['active'] == true,
                          onChanged: (v) async {
                            if (await act(
                                context,
                                () => Api.post(
                                    'admin/setCouponActive', [c['code'], v])))
                              _reload();
                          },
                        ),
                        IconButton(
                          icon: const Icon(Icons.delete_outline),
                          onPressed: () async {
                            if (await confirm(
                                    context, 'Delete ${c['code']}?') &&
                                context.mounted &&
                                await act(
                                    context,
                                    () => Api.post(
                                        'admin/deleteCoupon', [c['code']]),
                                    'Deleted')) _reload();
                          },
                        ),
                      ]),
                    ),
                ]),
                Section(title: 'Notification history', children: [
                  if ((d['campaigns'] as List? ?? []).isEmpty)
                    Text('No campaigns sent yet.', style: t.bodySmall),
                  for (final c in d['campaigns'] as List? ?? [])
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text('${c['title']}'),
                      subtitle: Text(
                          '${c['body'] ?? ''}\n${fmtDateTime(c['sentAt'])} · ${c['audience']} · ${c['reach']} reached'),
                      isThreeLine: true,
                    ),
                ]),
              ]);
            },
          ),
        ),
      );
}
