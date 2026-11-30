import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../widgets.dart';

/// Delivery partner's run (website /delivery): stats, assigned orders with next step, open orders to claim.
class DeliveryScreen extends StatefulWidget {
  const DeliveryScreen({super.key});
  @override
  State<DeliveryScreen> createState() => _DeliveryScreenState();
}

class _DeliveryScreenState extends State<DeliveryScreen> {
  late Future<dynamic> _f = Api.get('deliveries');
  void _reload() => setState(() { _f = Api.get('deliveries'); });

  Future<void> _act(Future<dynamic> Function() call, String done) async {
    try {
      await call();
      if (mounted) toast(context, done);
      _reload();
    } catch (e) {
      if (mounted) toast(context, '$e');
    }
  }

  Future<void> _update(dynamic o, String action) async {
    String? note;
    if (action == 'attempt_failed') {
      final c = TextEditingController();
      note = await showDialog<String>(
        context: context,
        builder: (d) => AlertDialog(
          title: const Text('Delivery attempt failed'),
          content: TextField(
              controller: c,
              decoration: const InputDecoration(
                  labelText: 'Reason (e.g. customer not home)')),
          actions: [
            TextButton(
                onPressed: () => Navigator.pop(d), child: const Text('Back')),
            FilledButton(
                onPressed: () => Navigator.pop(d, c.text),
                child: const Text('Save')),
          ],
        ),
      );
      if (note == null) return;
    }
    await _act(
        () => Api.post('deliveryUpdate', [o['id'], action, note]), 'Updated');
  }

  Future<void> _checkpoint(dynamic o) async {
    final title = TextEditingController(), loc = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (d) => AlertDialog(
        title: const Text('Add tracking update'),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(
              controller: title,
              decoration: const InputDecoration(
                  labelText: 'Update (e.g. Reached hub)')),
          const SizedBox(height: 10),
          TextField(
              controller: loc,
              decoration:
                  const InputDecoration(labelText: 'Location (optional)')),
        ]),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(d, false),
              child: const Text('Back')),
          FilledButton(
              onPressed: () => Navigator.pop(d, true),
              child: const Text('Add')),
        ],
      ),
    );
    if (ok == true) {
      await _act(
          () => Api.post('addTrackingCheckpoint', [
                o['id'],
                {'title': title.text, 'location': loc.text}
              ]),
          'Tracking updated');
    }
  }

  Widget _order(BuildContext context, dynamic o, {bool claim = false}) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final a = o['address'];
    final next = switch (o['status']) {
      'placed' || 'packed' => ['shipped', 'Picked up'],
      'shipped' => ['out_for_delivery', 'Start delivery'],
      'out_for_delivery' => [
          'delivered',
          o['codDue'] == true
              ? 'Delivered · collected ${rupee(o['total'])}'
              : 'Mark delivered'
        ],
      _ => null,
    };
    return Section(children: [
      Row(children: [
        Expanded(child: Text('${o['ref']}', style: t.titleMedium)),
        Pill('${o['statusLabel']}', statusColor(o['status'])),
      ]),
      Text(
          '${(o['items'] as List).fold<num>(0, (s, i) => s + i['qty'])} items · ${o['speed'] == 'express' ? 'Express' : 'Standard'} · ETA ${fmtDate(o['eta'])}',
          style: t.bodySmall),
      const SizedBox(height: 8),
      o['codDue'] == true
          ? Pill('Collect ${rupee(o['total'])} cash', const Color(0xFFD97706))
          : const Pill('Prepaid', Color(0xFF15803D)),
      const SizedBox(height: 10),
      Container(
        width: double.infinity,
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
            color: cs.surfaceContainer,
            borderRadius: BorderRadius.circular(12)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${a['name']} (${o['customer']})', style: t.titleSmall),
          Text(
              '${a['line1']}${(a['line2'] ?? '').isNotEmpty ? ', ${a['line2']}' : ''}, ${a['city']}, ${a['state']} ${a['pincode']}'),
          const SizedBox(height: 8),
          Wrap(spacing: 8, children: [
            ActionChip(
                avatar: const Icon(Icons.call, size: 18),
                label: Text('${a['phone']}'),
                onPressed: () => openUrl(context, 'tel:+91${a['phone']}')),
            ActionChip(
                avatar: const Icon(Icons.directions, size: 18),
                label: const Text('Directions'),
                onPressed: () => openUrl(context,
                    'https://www.google.com/maps/search/?api=1&query=${Uri.encodeComponent('${a['line1']} ${a['city']} ${a['pincode']}')}')),
          ]),
        ]),
      ),
      const SizedBox(height: 8),
      Text(
          (o['items'] as List)
              .map((i) =>
                  '${i['name']} (${i['color']}, ${i['size']}) ×${i['qty']}')
              .join('\n'),
          style: t.bodySmall),
      const SizedBox(height: 12),
      if (claim)
        FilledButton(
            onPressed: () => _act(
                () => Api.post('claimDeliveryOrder', [o['id']]),
                'Order assigned to you'),
            child: const Text('Claim this order'))
      else ...[
        if (next != null)
          FilledButton(
              onPressed: () => _update(o, next[0]), child: Text(next[1])),
        const SizedBox(height: 8),
        Row(children: [
          if (['shipped', 'out_for_delivery'].contains(o['status']))
            Expanded(
                child: OutlinedButton(
                    onPressed: () => _update(o, 'attempt_failed'),
                    child: const Text('Attempt failed'))),
          if (['shipped', 'out_for_delivery'].contains(o['status']))
            const SizedBox(width: 8),
          Expanded(
              child: OutlinedButton(
                  onPressed: () => _checkpoint(o),
                  child: const Text('Add update'))),
        ]),
      ],
    ]);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('My deliveries'), actions: [
          IconButton(onPressed: _reload, icon: const Icon(Icons.refresh))
        ]),
        body: RefreshIndicator(
          onRefresh: () async => _reload(),
          child: Loader(
            future: _f,
            onRetry: _reload,
            builder: (d) {
              final s = d['stats'], t = Theme.of(context).textTheme;
              Widget stat(IconData i, String v, String l) => Expanded(
                    child: Card(
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Icon(i, size: 18),
                              const SizedBox(height: 6),
                              Text(v, style: t.titleLarge),
                              Text(l, style: t.labelSmall)
                            ]),
                      ),
                    ),
                  );
              return ListView(padding: const EdgeInsets.all(16), children: [
                Text('Hi ${'${d['name']}'.split(' ').first} 👋',
                    style: t.headlineSmall),
                Text(
                    'Your delivery run${(d['city'] ?? '').isNotEmpty ? ' · ${d['city']}' : ''}',
                    style: t.bodySmall),
                const SizedBox(height: 12),
                Row(children: [
                  stat(Icons.inventory_2_outlined, '${s['pickup']}',
                      'Ready for pickup'),
                  const SizedBox(width: 8),
                  stat(Icons.local_shipping_outlined, '${s['road']}',
                      'On the road')
                ]),
                const SizedBox(height: 8),
                Row(children: [
                  stat(Icons.place_outlined, '${s['doneToday']}',
                      'Delivered today'),
                  const SizedBox(width: 8),
                  stat(
                      Icons.account_balance_wallet_outlined,
                      rupee(s['codDue']),
                      'COD to collect · ${rupee(s['codCollected'])} collected'),
                ]),
                const SizedBox(height: 16),
                Text('Assigned orders (${(d['active'] as List).length})',
                    style: t.titleMedium),
                const SizedBox(height: 8),
                if ((d['active'] as List).isEmpty)
                  const Padding(
                      padding: EdgeInsets.all(24),
                      child: Center(
                          child: Text(
                              'No pending deliveries assigned right now.'))),
                for (final o in d['active'] as List) _order(context, o),
                if ((d['available'] as List).isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text('Open orders near you', style: t.titleMedium),
                  const SizedBox(height: 8),
                  for (final o in d['available'] as List)
                    _order(context, o, claim: true),
                ],
              ]);
            },
          ),
        ),
      );
}
