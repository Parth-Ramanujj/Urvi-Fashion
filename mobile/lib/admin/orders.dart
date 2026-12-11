import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../widgets.dart';
import '../screens/cart.dart';
import 'common.dart';

const _tabs = [
  ['', 'All'],
  ['placed', 'To pack'],
  ['packed', 'Packed'],
  ['shipped', 'Shipped'],
  ['delivered', 'Delivered'],
  ['returns', 'Returns'],
  ['cancelled', 'Cancelled'],
];

class AdminOrders extends StatefulWidget {
  final String initial;

  /// Pre-filled search (e.g. an order ref opened from admin search).
  final String query;
  const AdminOrders({super.key, this.initial = '', this.query = ''});
  @override
  State<AdminOrders> createState() => _AdminOrdersState();
}

class _AdminOrdersState extends State<AdminOrders> {
  late String tab = widget.initial;
  late String q = widget.query;
  late final _search = TextEditingController(text: widget.query);
  late Future<dynamic> _f = _load();
  Future<dynamic> _load() => Api.get('admin/orders', {'status': tab, 'q': q});
  void _reload() => setState(() { _f = _load(); });

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _export() async {
    final days = await showModalBottomSheet<int>(
      context: context,
      showDragHandle: true,
      builder: (s) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 4),
            child: Text('Export orders as CSV',
                style: Theme.of(s).textTheme.titleLarge),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
            child: Text(
                'One row per order with items, GST, payment and tracking — for accounts and GST filing.',
                textAlign: TextAlign.center,
                style: Theme.of(s).textTheme.bodySmall),
          ),
          for (final (d, label) in const [
            (7, 'Last 7 days'),
            (30, 'Last 30 days'),
            (90, 'Last 90 days'),
            (0, 'All orders'),
          ])
            ListTile(
              leading: Icon(d == 0 ? Icons.all_inclusive : Icons.date_range),
              title: Text(label),
              trailing: const Icon(Icons.download_outlined),
              onTap: () => Navigator.pop(s, d),
            ),
          const SizedBox(height: 8),
        ]),
      ),
    );
    if (days == null || !mounted) return;
    await shareCsv(context, '/admin/orders/export.csv${days > 0 ? '?days=$days' : ''}',
        days > 0 ? 'orders-last-${days}d' : 'orders-all');
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(
        title: TextField(
          controller: _search,
          decoration: const InputDecoration(
              hintText: 'Search ref, name, phone',
              prefixIcon: Icon(Icons.search),
              isDense: true),
          textInputAction: TextInputAction.search,
          onSubmitted: (v) {
            q = v.trim();
            _reload();
          },
        ),
        actions: [
          IconButton(
              tooltip: 'Export CSV',
              onPressed: _export,
              icon: const Icon(Icons.file_download_outlined)),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(52),
          child: SizedBox(
            height: 52,
            child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 12),
                children: [
                  for (final x in _tabs)
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: Text(x[1]),
                        selected: tab == x[0],
                        labelStyle: TextStyle(
                            color: tab == x[0] ? cs.surface : cs.onSurface,
                            fontWeight: FontWeight.w600),
                        onSelected: (_) {
                          tab = x[0];
                          _reload();
                        },
                      ),
                    ),
                ]),
          ),
        ),
      ),
      body: RefreshIndicator(
        onRefresh: () async => _reload(),
        child: Loader(
          future: _f,
          onRetry: _reload,
          builder: (d) {
            final list = d['orders'] as List;
            if (list.isEmpty)
              return ListView(children: const [
                SizedBox(height: 160),
                Center(child: Text('No orders here'))
              ]);
            return ListView.builder(
              padding: const EdgeInsets.all(16),
              itemCount: list.length,
              itemBuilder: (_, i) {
                final o = list[i];
                final items = o['items'] as List;
                return Card(
                  margin: const EdgeInsets.only(bottom: 10),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(14),
                    onTap: () async {
                      await push(context,
                          AdminOrderDetail(order: o, riders: d['riders']));
                      _reload();
                    },
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Row(children: [
                        ClipRRect(
                            borderRadius: BorderRadius.circular(8),
                            child: SizedBox(
                                width: 52,
                                height: 66,
                                child: NetImg(items.first['image']))),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(children: [
                                  Expanded(
                                      child: Text('${o['ref']}',
                                          style: Theme.of(context)
                                              .textTheme
                                              .titleSmall)),
                                  Pill('${o['statusLabel']}',
                                      statusColor(o['status'])),
                                ]),
                                Text(
                                    '${o['customer']} · ${o['address']['city']} · ${items.length} item${items.length > 1 ? 's' : ''}'),
                                Text(
                                  '${rupee(o['totals']['total'])} · ${'${o['payment']['method']}'.toUpperCase()} ${o['payment']['status']}'
                                  '${o['deliverySpeed'] == 'express' ? ' · EXPRESS' : ''} · ${fmtDateTime(o['createdAt'])}',
                                  style: Theme.of(context).textTheme.labelSmall,
                                ),
                              ]),
                        ),
                      ]),
                    ),
                  ),
                );
              },
            );
          },
        ),
      ),
    );
  }
}

/// One order: move it along the flow, assign a rider, set courier/tracking, add checkpoints, approve/reject returns.
class AdminOrderDetail extends StatefulWidget {
  final dynamic order;
  final List? riders;
  const AdminOrderDetail({super.key, required this.order, this.riders});
  @override
  State<AdminOrderDetail> createState() => _AdminOrderDetailState();
}

class _AdminOrderDetailState extends State<AdminOrderDetail> {
  late dynamic o = widget.order;
  List riders = const [];
  static const flow = [
    'placed',
    'packed',
    'shipped',
    'out_for_delivery',
    'delivered'
  ];
  static const labels = {
    'placed': 'Placed',
    'packed': 'Packed',
    'shipped': 'Shipped',
    'out_for_delivery': 'Out for delivery',
    'delivered': 'Delivered'
  };
  late final code = TextEditingController(text: o['trackingCode'] ?? ''),
      courier = TextEditingController(text: o['courierName'] ?? '');
  late final url = TextEditingController(text: o['trackingUrl'] ?? '');

  @override
  void initState() {
    super.initState();
    riders = widget.riders ?? const [];
    _refresh();
  }

  /// Reload this order (and the rider list) after any change.
  Future<void> _refresh() async {
    try {
      final d = await Api.get('admin/orders', {'q': '${o['ref']}'});
      final fresh = (d['orders'] as List)
          .firstWhere((x) => x['id'] == o['id'], orElse: () => o);
      if (mounted)
        setState(() {
          o = fresh;
          riders = d['riders'];
        });
    } catch (_) {}
  }

  Future<void> _update(Map<String, dynamic> input, String done) async {
    if (await act(
        context, () => Api.post('admin/updateOrder', [o['id'], input]), done))
      _refresh();
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final a = o['address'];
    final at = flow.indexOf(o['status']);
    final canMove = at >= 0 && o['status'] != 'delivered';
    final rr = o['returnRequest'];
    final cityRiders = [...riders]..sort((x, y) =>
        ('${x['city']}'.toLowerCase() == '${a['city']}'.toLowerCase() ? 0 : 1) -
        ('${y['city']}'.toLowerCase() == '${a['city']}'.toLowerCase() ? 0 : 1));
    return Scaffold(
      appBar: AppBar(title: Text('${o['ref']}')),
      body: RefreshIndicator(
        onRefresh: _refresh,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          Section(children: [
            Row(children: [
              Expanded(child: Text('${o['customer']}', style: t.titleMedium)),
              Pill('${o['statusLabel']}', statusColor(o['status'])),
            ]),
            Text(
                'Placed ${fmtDateTime(o['createdAt'])} · ${o['deliverySpeed'] == 'express' ? 'Express' : 'Standard'} · ETA ${fmtDate(o['eta'])}',
                style: t.bodySmall),
            Text(
                '${'${o['payment']['method']}'.toUpperCase()} · ${o['payment']['status']}${o['couponCode'] != null ? ' · Coupon ${o['couponCode']}' : ''}',
                style: t.bodySmall),
          ]),
          if (canMove)
            Section(title: 'Update status', children: [
              Wrap(spacing: 8, runSpacing: 8, children: [
                for (var i = at + 1; i < flow.length; i++)
                  if (i == at + 1)
                    FilledButton(
                        onPressed: () => _update(
                            {'status': flow[i]}, 'Marked ${labels[flow[i]]}'),
                        child: Text('→ ${labels[flow[i]]}'))
                  else
                    OutlinedButton(
                        onPressed: () => _update(
                            {'status': flow[i]}, 'Marked ${labels[flow[i]]}'),
                        child: Text('→ ${labels[flow[i]]}')),
              ]),
              const SizedBox(height: 8),
              TextButton.icon(
                style: TextButton.styleFrom(
                    foregroundColor: const Color(0xFFDC2626)),
                onPressed: () async {
                  if (await confirm(
                      context,
                      'Cancel this order?',
                      'Stock is restored and a prepaid amount is marked refunded.',
                      'Cancel order')) {
                    _update({'status': 'cancelled'}, 'Order cancelled');
                  }
                },
                icon: const Icon(Icons.cancel_outlined),
                label: const Text('Cancel order'),
              ),
            ]),
          if (rr != null &&
              ['return_requested', 'exchange_requested'].contains(o['status']))
            Section(
                title:
                    '${rr['type'] == 'exchange' ? 'Exchange' : 'Return'} request',
                children: [
                  Text('Reason: ${rr['reason']}'),
                  if (rr['exchangeSize'] != null)
                    Text('New size: ${rr['exchangeSize']}'),
                  const SizedBox(height: 10),
                  Row(children: [
                    Expanded(
                      child: FilledButton(
                        onPressed: () async {
                          if (await act(
                              context,
                              () => Api.post(
                                  'admin/resolveReturn', [o['id'], true]),
                              'Approved')) _refresh();
                        },
                        child: const Text('Approve'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: OutlinedButton(
                        onPressed: () async {
                          if (await act(
                              context,
                              () => Api.post(
                                  'admin/resolveReturn', [o['id'], false]),
                              'Rejected')) _refresh();
                        },
                        child: const Text('Reject'),
                      ),
                    ),
                  ]),
                ]),
          Section(title: 'Delivery', children: [
            DropdownButtonFormField<String>(
              initialValue: riders.any((r) => r['id'] == o['deliveryPartnerId'])
                  ? o['deliveryPartnerId']
                  : '',
              decoration: const InputDecoration(labelText: 'Delivery partner'),
              items: [
                const DropdownMenuItem(value: '', child: Text('Not assigned')),
                for (final r in cityRiders)
                  DropdownMenuItem(
                      value: '${r['id']}',
                      child: Text(
                          '${r['name']}${'${r['city']}'.isNotEmpty ? ' · ${r['city']}' : ''}')),
              ],
              onChanged: (v) => _update({'deliveryPartnerId': v ?? ''},
                  v == '' ? 'Rider removed' : 'Rider assigned'),
            ),
            if (o['riderName'] != null)
              Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child:
                      Text('Assigned: ${o['riderName']}', style: t.bodySmall)),
            const SizedBox(height: 12),
            AdminField(courier, 'Courier name'),
            AdminField(code, 'Tracking code'),
            AdminField(url, 'Courier tracking link (https://…)'),
            Row(children: [
              Expanded(
                child: OutlinedButton(
                  onPressed: () => _update({
                    'courierName': courier.text,
                    'trackingCode': code.text,
                    'trackingUrl': url.text
                  }, 'Tracking saved'),
                  child: const Text('Save tracking'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OutlinedButton(
                  onPressed: () async {
                    final title = await askText(context, 'Add tracking update',
                        label: 'e.g. Reached Ahmedabad hub');
                    if (title == null || title.isEmpty || !context.mounted)
                      return;
                    if (await act(
                        context,
                        () => Api.post('admin/addTrackingCheckpoint', [
                              o['id'],
                              {'title': title}
                            ]),
                        'Update added')) _refresh();
                  },
                  child: const Text('Add update'),
                ),
              ),
            ]),
            if ((o['trackingLogs'] as List? ?? const []).isNotEmpty) ...[
              const Divider(),
              for (final l in (o['trackingLogs'] as List).reversed.take(6))
                ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.place_outlined, size: 18),
                  title: Text(
                      '${l['title']}${l['location'] != null ? ' · ${l['location']}' : ''}'),
                  subtitle: Text(
                      '${fmtDateTime(l['at'])}${l['by'] != null ? ' · ${l['by']}' : ''}'),
                ),
            ],
          ]),
          Section(title: 'Customer & address', children: [
            Text('${a['name']} · ${a['phone']}', style: t.titleSmall),
            Text(
                '${a['line1']}${(a['line2'] ?? '').isNotEmpty ? ', ${a['line2']}' : ''}, ${a['city']}, ${a['state']} ${a['pincode']}'),
            const SizedBox(height: 8),
            Wrap(spacing: 8, children: [
              ActionChip(
                  avatar: const Icon(Icons.call, size: 18),
                  label: const Text('Call'),
                  onPressed: () => openUrl(context, 'tel:+91${a['phone']}')),
              ActionChip(
                  avatar: const Icon(Icons.chat, size: 18),
                  label: const Text('WhatsApp'),
                  onPressed: () =>
                      openUrl(context, 'https://wa.me/91${a['phone']}')),
            ]),
          ]),
          Section(title: 'Items', children: [
            for (final it in o['items'] as List)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: SizedBox(
                        width: 44, height: 56, child: NetImg(it['image']))),
                title: Text('${it['name']}'),
                subtitle: Text(
                    '${it['color']} · ${it['size']} · ×${it['qty']} · ${it['sku']}'),
                trailing: Text(rupee(it['price'] * it['qty'])),
              ),
            const Divider(),
            Totals(o['totals']),
          ]),
          if (o['timeline'] != null)
            Section(title: 'History', children: [
              for (final h in (o['timeline'] as List).reversed)
                Text(
                    '• ${h['status']} — ${fmtDateTime(h['at'])}${h['note'] != null ? ' (${h['note']})' : ''}',
                    style: t.bodySmall),
            ]),
          SizedBox(height: MediaQuery.of(context).padding.bottom + 8),
          Text('Customer gets a notification for every status change.',
              style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant),
              textAlign: TextAlign.center),
        ]),
      ),
    );
  }
}
