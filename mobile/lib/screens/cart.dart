import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../widgets.dart';
import 'account.dart';

List<Map<String, dynamic>> _lines() => [
      for (final l in app.cart)
        {
          'productId': l['productId'],
          'color': l['color'],
          'size': l['size'],
          'qty': l['qty']
        }
    ];

/// Bag: lines from the phone, prices re-checked by the server (quote) when online.
class CartScreen extends StatefulWidget {
  const CartScreen({super.key});
  @override
  State<CartScreen> createState() => _CartScreenState();
}

class _CartScreenState extends State<CartScreen> {
  String coupon = '';
  String _key = '';
  Future<dynamic>? _quote;

  Future<dynamic> _get() {
    final key = '${app.cart}|$coupon|${app.user?['id']}';
    if (key != _key || _quote == null) {
      _key = key;
      _quote = Api.post('quote', [_lines(), coupon])
          .catchError((_) => null); // offline: show local prices
    }
    return _quote!;
  }

  Future<void> _coupon() async {
    final c = TextEditingController(text: coupon);
    final v = await showDialog<String>(
      context: context,
      builder: (_) => AlertDialog(
        title: const Text('Apply coupon'),
        content: TextField(
            controller: c,
            textCapitalization: TextCapitalization.characters,
            decoration: const InputDecoration(hintText: 'Code')),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context, ''),
              child: const Text('Remove')),
          FilledButton(
              onPressed: () =>
                  Navigator.pop(context, c.text.trim().toUpperCase()),
              child: const Text('Apply')),
        ],
      ),
    );
    if (v != null) setState(() => coupon = v);
  }

  @override
  Widget build(BuildContext context) {
    if (app.cart.isEmpty) {
      return Scaffold(
        appBar: AppBar(title: const Text('Bag')),
        body: Center(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Icon(Icons.shopping_bag_outlined, size: 56),
            const SizedBox(height: 12),
            const Text('Your bag is empty'),
            const SizedBox(height: 12),
            FilledButton(
                onPressed: () => app.goTab(1),
                child: const Text('Start shopping')),
          ]),
        ),
      );
    }
    return Scaffold(
      appBar: AppBar(title: Text('Bag (${app.cartCount})')),
      body: FutureBuilder(
        future: _get(),
        builder: (context, s) {
          final q = s.data;
          final lines = q?['lines'] as List?;
          final local =
              app.cart.fold<num>(0, (t, l) => t + l['price'] * l['qty']);
          return ListView(padding: const EdgeInsets.all(12), children: [
            for (var i = 0; i < app.cart.length; i++)
              _line(i, lines != null && i < lines.length ? lines[i] : null),
            const SizedBox(height: 8),
            ListTile(
              leading: const Icon(Icons.local_offer_outlined),
              title: Text(q?['coupon'] != null
                  ? 'Coupon ${q['coupon']['code']} applied'
                  : 'Apply coupon'),
              subtitle: q?['couponError'] != null
                  ? Text(q['couponError'],
                      style: const TextStyle(color: Colors.red))
                  : (q?['coupons'] as List?)?.isNotEmpty == true
                      ? Text(
                          'Try ${(q['coupons'] as List).map((c) => c['code']).take(3).join(', ')}')
                      : null,
              trailing: const Icon(Icons.chevron_right),
              onTap: _coupon,
            ),
            const Divider(),
            if (q == null)
              ListTile(
                  title: const Text('Estimated total'),
                  trailing: Text(rupee(local)),
                  subtitle:
                      const Text('Final price is checked when you are online'))
            else
              Totals(q['totals']),
          ]);
        },
      ),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: FilledButton(
            style:
                FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            onPressed: () async {
              if (app.user == null) {
                final ok = await push<bool>(context, const LoginScreen());
                if (ok != true || !context.mounted) return;
              }
              push(context, CheckoutScreen(coupon: coupon));
            },
            child: const Text('Checkout'),
          ),
        ),
      ),
    );
  }

  Widget _line(int i, dynamic server) {
    final l = app.cart[i];
    final unavailable = server != null && server['available'] == false;
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.all(8),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(
              width: 80,
              height: 106,
              child: ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: NetImg(l['image']))),
          const SizedBox(width: 12),
          Expanded(
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${l['name']}',
                  maxLines: 2, overflow: TextOverflow.ellipsis),
              Text('${l['color']} · Size ${l['size']}',
                  style: const TextStyle(fontSize: 12)),
              const SizedBox(height: 4),
              PriceRow(
                  price: server?['price'] ?? l['price'],
                  mrp: server?['mrp'] ?? l['mrp']),
              if (unavailable)
                const Text('Not available in this quantity',
                    style: TextStyle(color: Colors.red, fontSize: 12)),
              Row(children: [
                IconButton(
                    onPressed: () => app.setQty(i, l['qty'] - 1),
                    icon: const Icon(Icons.remove_circle_outline)),
                Text('${l['qty']}'),
                IconButton(
                    onPressed: () => app.setQty(i, l['qty'] + 1),
                    icon: const Icon(Icons.add_circle_outline)),
                const Spacer(),
                IconButton(
                    onPressed: () => app.setQty(i, 0),
                    icon: const Icon(Icons.delete_outline)),
              ]),
            ]),
          ),
        ]),
      ),
    );
  }
}

class Totals extends StatelessWidget {
  final dynamic t;
  const Totals(this.t, {super.key});
  @override
  Widget build(BuildContext context) {
    Widget row(String k, dynamic v, {bool minus = false, bool bold = false}) =>
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 3, horizontal: 8),
          child: Row(children: [
            Expanded(
                child: Text(k,
                    style:
                        TextStyle(fontWeight: bold ? FontWeight.bold : null))),
            Text(
                v == 0 && k == 'Delivery'
                    ? 'FREE'
                    : '${minus ? '−' : ''}${rupee(v)}',
                style: TextStyle(fontWeight: bold ? FontWeight.bold : null)),
          ]),
        );
    return Column(children: [
      row('Total MRP', t['mrp']),
      if (t['discount'] > 0) row('Discount', t['discount'], minus: true),
      if (t['coupon'] > 0) row('Coupon', t['coupon'], minus: true),
      if ((t['member'] ?? 0) > 0)
        row('Member discount', t['member'], minus: true),
      if ((t['coins'] ?? 0) > 0) row('Coins used', t['coins'], minus: true),
      row('Delivery', t['delivery']),
      row('GST', t['tax']),
      const Divider(),
      row('Total', t['total'], bold: true),
    ]);
  }
}

class CheckoutScreen extends StatefulWidget {
  final String coupon;
  const CheckoutScreen({super.key, this.coupon = ''});
  @override
  State<CheckoutScreen> createState() => _CheckoutScreenState();
}

class _CheckoutScreenState extends State<CheckoutScreen> {
  List addresses = [];
  String? addressId;
  String speed = 'standard', method = 'cod';
  bool useCoins = false, busy = false;
  dynamic q;
  String? error;

  @override
  void initState() {
    super.initState();
    _loadAddresses();
  }

  Future<void> _loadAddresses() async {
    try {
      final me = await Api.get('me');
      addresses = me['addresses'] ?? [];
      addressId ??= (addresses.firstWhere((a) => a['isDefault'] == true,
          orElse: () => addresses.firstOrNull))?['id'];
    } catch (e) {
      error = '$e';
    }
    await _quote();
  }

  Future<void> _quote() async {
    try {
      q = await Api.post(
          'quote', [_lines(), widget.coupon, speed, useCoins, addressId]);
      error = null;
    } catch (e) {
      error = '$e';
    }
    if (mounted) setState(() {});
  }

  Future<void> _place() async {
    if (addressId == null) return toast(context, 'Add a delivery address');
    setState(() => busy = true);
    try {
      final r = await Api.post('placeOrder', [
        {
          'lines': _lines(),
          'addressId': addressId,
          'speed': speed,
          'method': method,
          'couponCode': widget.coupon,
          'useCoins': useCoins
        }
      ]);
      app.clearCart();
      app.refresh();
      if (!mounted) return;
      Navigator.pushReplacement(
          context,
          MaterialPageRoute(
              builder: (_) => OrderDetailScreen(id: r['id'], placed: true)));
    } catch (e) {
      if (mounted) toast(context, '$e');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final dq = q?['delivery'];
    return Scaffold(
      appBar: AppBar(title: const Text('Checkout')),
      body: q == null
          ? (error != null
              ? ErrorView(error!, onRetry: _loadAddresses)
              : const SkeletonList(images: false))
          : ListView(padding: const EdgeInsets.all(12), children: [
              Text('Deliver to', style: t.titleMedium),
              RadioGroup<String>(
                groupValue: addressId,
                onChanged: (v) {
                  addressId = v;
                  _quote();
                },
                child: Column(children: [
                  for (final a in addresses)
                    RadioListTile<String>(
                      value: a['id'],
                      title: Text('${a['name']} · ${a['label']}'),
                      subtitle: Text(
                          '${a['line1']}, ${a['city']}, ${a['state']} ${a['pincode']}\n${a['phone']}'),
                    ),
                ]),
              ),
              TextButton.icon(
                onPressed: () async {
                  final saved = await editAddress(context);
                  if (saved != null) {
                    addressId = saved['id'];
                    _loadAddresses();
                  }
                },
                icon: const Icon(Icons.add),
                label: const Text('Add new address'),
              ),
              if (dq != null && dq['serviceable'] == false)
                const Text('Sorry, we do not deliver to this city yet',
                    style: TextStyle(color: Colors.red)),
              const Divider(),
              Text('Delivery speed', style: t.titleMedium),
              RadioGroup<String>(
                groupValue: speed,
                onChanged: (v) {
                  speed = v!;
                  _quote();
                },
                child: Column(children: [
                  for (final s in ['standard', 'express'])
                    if (dq?['options']?[s]?['available'] != false)
                      RadioListTile<String>(
                        value: s,
                        title: Text(s == 'standard' ? 'Standard' : 'Express'),
                        subtitle: Text(
                            '${dq['options'][s]['days'][0]}–${dq['options'][s]['days'][1]} days · '
                            '${dq['options'][s]['fee'] == 0 ? 'Free' : rupee(dq['options'][s]['fee'])}'),
                      ),
                ]),
              ),
              const Divider(),
              Text('Payment', style: t.titleMedium),
              RadioGroup<String>(
                groupValue: method,
                onChanged: (v) => setState(() => method = v!),
                child: Column(children: [
                  if (dq?['cod'] != false)
                    const RadioListTile<String>(
                        value: 'cod', title: Text('Cash on delivery')),
                  // Online payment is simulated until a gateway exists; the server switch decides (missing = old server = shown).
                  if (app.feature('onlinePay')) ...const [
                    RadioListTile<String>(value: 'upi', title: Text('UPI')),
                    RadioListTile<String>(
                        value: 'card', title: Text('Credit / Debit card')),
                  ],
                ]),
              ),
              if (q['coins'] != null && q['coins']['usable'] > 0)
                SwitchListTile(
                  value: useCoins,
                  title: Text(
                      'Use ${q['coins']['usable']} ${app.brand?['coinName'] ?? 'coins'}'),
                  subtitle: Text('Balance: ${q['coins']['balance']}'),
                  onChanged: (v) {
                    useCoins = v;
                    _quote();
                  },
                ),
              const Divider(),
              Totals(q['totals']),
            ]),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: FilledButton(
            style:
                FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            onPressed: busy || q == null ? null : _place,
            child: Text(busy
                ? 'Placing order…'
                : 'Place order${q == null ? '' : ' · ${rupee(q['totals']['total'])}'}'),
          ),
        ),
      ),
    );
  }
}
