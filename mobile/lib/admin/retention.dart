import 'dart:convert';

import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../widgets.dart';
import 'common.dart';
import 'products.dart';

/// Loyalty, segments, abandoned bags, back-in-stock and program settings (website Admin → Retention).
class AdminRetention extends StatefulWidget {
  const AdminRetention({super.key});
  @override
  State<AdminRetention> createState() => _AdminRetentionState();
}

const _presets = {
  'new': (
    'Your next favourite is waiting ✨',
    'Thanks for your first order! Here\'s 10% off your second.',
    'percent',
    10,
    999,
    300
  ),
  'active': (
    'A little thank-you 💛',
    'You keep coming back — enjoy ₹250 off your next order.',
    'flat',
    250,
    1999,
    0
  ),
  'vip': (
    'VIP early access 👑',
    'As one of our best customers, take 15% off anything this week.',
    'percent',
    15,
    0,
    1500
  ),
  'at_risk': (
    'We miss you!',
    'It\'s been a while — here\'s 20% off to come back and see what\'s new.',
    'percent',
    20,
    999,
    800
  ),
  'churned': (
    'Come back for 25% off',
    'A lot has changed since your last visit. Here\'s 25% off on us.',
    'percent',
    25,
    999,
    1000
  ),
  'never': (
    'Your first order, on us 🎁',
    'Still browsing? Get ₹300 off your very first order.',
    'flat',
    300,
    1499,
    0
  ),
};

/// Two KPI tiles per row.
Widget kpiRows(List<Widget> tiles) => Column(children: [
      for (var i = 0; i < tiles.length; i += 2)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: IntrinsicHeight(
            child:
                Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Expanded(child: tiles[i]),
              const SizedBox(width: 8),
              Expanded(
                  child:
                      i + 1 < tiles.length ? tiles[i + 1] : const SizedBox()),
            ]),
          ),
        ),
    ]);

/// Deep copy of API JSON so editing never touches the cached response.
dynamic jsonCopy(dynamic v) => jsonDecode(jsonEncode(v));

/// Number field bound to `m[k]`.
Widget numField(Map m, String k, String label, {bool dec = false}) => Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: TextFormField(
        initialValue: '${m[k] ?? 0}',
        keyboardType: TextInputType.numberWithOptions(decimal: dec),
        decoration: InputDecoration(labelText: label, isDense: true),
        onChanged: (v) => m[k] = num.tryParse(v.trim()) ?? 0,
      ),
    );

/// Text field bound to `m[k]`.
Widget textField(Map m, String k, String label, {String? hint}) => Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: TextFormField(
        initialValue: '${m[k] ?? ''}',
        decoration:
            InputDecoration(labelText: label, hintText: hint, isDense: true),
        onChanged: (v) => m[k] = v,
      ),
    );

class _AdminRetentionState extends State<AdminRetention> {
  late Future<dynamic> _f = Api.get('admin/retention');
  void _reload() => setState(() { _f = Api.get('admin/retention'); });
  final _sel = <String>{};
  String _code = '';

  Future<void> _offer(Map seg) async {
    final p = _presets[seg['id']]!;
    final f = {
      'title': TextEditingController(text: p.$1),
      'body': TextEditingController(text: p.$2),
      'value': TextEditingController(text: '${p.$4}'),
      'minOrder': TextEditingController(text: '${p.$5}'),
      'maxDiscount': TextEditingController(text: '${p.$6}'),
      'validDays': TextEditingController(text: '14'),
    };
    String type = p.$3;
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
                  Text('Offer to ${seg['label']} (${seg['count']})',
                      style: Theme.of(s).textTheme.titleLarge),
                  const SizedBox(height: 4),
                  Text(
                      'Creates a one-time personal coupon for everyone in the segment and notifies them.',
                      style: Theme.of(s).textTheme.bodySmall),
                  const SizedBox(height: 12),
                  AdminField(f['title']!, 'Title (max 80)'),
                  AdminField(f['body']!, 'Message (max 240)', lines: 2),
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
                      type == 'percent' ? 'Percent off' : 'Rupees off',
                      number: true),
                  AdminField(f['minOrder']!, 'Min order ₹', number: true),
                  if (type == 'percent')
                    AdminField(f['maxDiscount']!, 'Max discount ₹ (0 = none)',
                        number: true),
                  AdminField(f['validDays']!, 'Valid days (1–90)',
                      number: true),
                  FilledButton(
                      onPressed: () => Navigator.pop(s, true),
                      child: Text('Send to ${seg['count']} customers')),
                ]),
          ),
        ),
      ),
    );
    if (ok != true || !mounted) return;
    final maxD = int.tryParse(f['maxDiscount']!.text) ?? 0;
    try {
      final r = await Api.post('admin/sendSegmentOffer', [
        {
          'segment': seg['id'],
          'title': f['title']!.text,
          'body': f['body']!.text,
          'discountType': type,
          'value': int.tryParse(f['value']!.text) ?? 0,
          'minOrder': int.tryParse(f['minOrder']!.text) ?? 0,
          'validDays': int.tryParse(f['validDays']!.text) ?? 14,
          if (type == 'percent' && maxD > 0) 'maxDiscount': maxD,
        }
      ]);
      if (mounted)
        toast(context,
            'Sent to ${r?['reach'] ?? 0} customers · code ${r?['code'] ?? ''}');
      _reload();
    } catch (e) {
      if (mounted) toast(context, '$e');
    }
  }

  Future<void> _remind(List<String> ids) async {
    try {
      final r = await Api.post(
          'admin/remindAbandonedCarts', [ids, if (_code.isNotEmpty) _code]);
      final n = r?['count'] ?? 0;
      if (mounted)
        toast(context, 'Reminder sent to $n shopper${n == 1 ? '' : 's'}');
      _sel.clear();
      _reload();
    } catch (e) {
      if (mounted) toast(context, '$e');
    }
  }

  Future<void> _adjust(Map c) async {
    final amount = TextEditingController(text: '100'),
        reason = TextEditingController(text: 'Goodwill credit');
    final ok = await showDialog<bool>(
      context: context,
      builder: (d) => AlertDialog(
        title: Text('Adjust coins · ${c['name']}'),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(
              controller: amount,
              keyboardType: const TextInputType.numberWithOptions(signed: true),
              decoration: const InputDecoration(
                  labelText: 'Coins (negative to deduct)')),
          TextField(
              controller: reason,
              maxLength: 120,
              decoration: const InputDecoration(
                  labelText: 'Reason (visible to customer)')),
        ]),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(d), child: const Text('Cancel')),
          FilledButton(
              onPressed: () => Navigator.pop(d, true),
              child: const Text('Save')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    if (await act(
        context,
        () => Api.post('admin/adjustCoins', [
              c['id'],
              int.tryParse(amount.text.trim()) ?? 0,
              reason.text.trim()
            ]),
        'Coins updated')) _reload();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Retention')),
        body: RefreshIndicator(
          onRefresh: () async => _reload(),
          child: Loader(
            future: _f,
            onRetry: _reload,
            builder: (d) {
              final t = Theme.of(context).textTheme;
              final cs = Theme.of(context).colorScheme;
              final s = d['settings'];
              final bags = d['bags'] as List;
              final notReminded = [
                for (final b in bags)
                  if (b['reminded'] != true) '${b['id']}'
              ];
              _sel.retainWhere((id) => bags.any((b) => b['id'] == id));
              if (!(d['coupons'] as List).contains(_code)) _code = '';
              final customers = (d['customers'] as num?) ?? 0;
              return ListView(padding: const EdgeInsets.all(16), children: [
                kpiRows([
                  Kpi(Icons.repeat, 'Repeat purchase rate',
                      '${d['repeatRate']}%',
                      sub: '${d['repeaters']} of ${d['buyers']} buyers'),
                  Kpi(Icons.toll_outlined, 'Coins outstanding',
                      rupee(d['outstanding']),
                      sub: '${d['outstanding']} coins (liability)'),
                  Kpi(Icons.card_giftcard, 'Redeemed · 30 days',
                      rupee(d['redeemed30']),
                      sub: '${d['redeemed30']} coins'),
                  Kpi(Icons.group_outlined, 'Referral sign-ups',
                      '${d['referred']}',
                      sub:
                          '${d['referralsConverted']} converted to a delivered order'),
                  Kpi(Icons.notifications_active_outlined,
                      'Back-in-stock alerts', '${d['waiting']}',
                      sub: '${d['notified']} already notified'),
                  Kpi(Icons.shopping_bag_outlined, 'Abandoned bags',
                      '${bags.length}',
                      sub:
                          '${rupee(bags.fold<num>(0, (a, b) => a + (b['value'] as num)))} waiting'),
                ]),
                const SizedBox(height: 4),
                Section(title: 'Customer segments', children: [
                  for (final g in d['segments'] as List)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: CircleAvatar(child: Text('${g['count']}')),
                      title: Text('${g['label']}'),
                      subtitle: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                                '${g['hint']} · avg spend ${rupee(g['avgSpend'])}'),
                            const SizedBox(height: 4),
                            LinearProgressIndicator(
                                value: (g['share'] as num).toDouble()),
                          ]),
                      trailing: TextButton(
                          onPressed: g['count'] == 0 ? null : () => _offer(g),
                          child: const Text('Send offer')),
                    ),
                  const SizedBox(height: 8),
                  Text(
                      'At risk = no order in ${s['segments']['atRiskDays']}–${s['segments']['churnDays']} days · Churned = over ${s['segments']['churnDays']} days · VIP = ${s['segments']['vipOrders']}+ orders. Offers create a one-time personal coupon for everyone in the segment.',
                      style: t.bodySmall),
                ]),
                Section(title: 'Abandoned bags', children: [
                  Text(
                      'Logged-in shoppers whose bag has been untouched for ${s['abandonedCart']['afterHours']}h+.${s['abandonedCart']['enabled'] == true ? '' : ' Reminders are switched off in settings.'}',
                      style: t.bodySmall),
                  const SizedBox(height: 8),
                  if (bags.isEmpty)
                    Text('No abandoned bags right now.', style: t.bodySmall)
                  else ...[
                    DropdownButtonFormField<String>(
                      initialValue: _code,
                      decoration: const InputDecoration(
                          labelText: 'Coupon to include', isDense: true),
                      items: [
                        const DropdownMenuItem(
                            value: '', child: Text('No coupon')),
                        for (final c in d['coupons'] as List)
                          DropdownMenuItem(value: '$c', child: Text('$c')),
                      ],
                      onChanged: (v) => setState(() => _code = v ?? ''),
                    ),
                    const SizedBox(height: 8),
                    Wrap(spacing: 8, runSpacing: 8, children: [
                      FilledButton.tonal(
                          onPressed: _sel.isEmpty
                              ? null
                              : () => _remind(_sel.toList()),
                          child: Text('Remind selected (${_sel.length})')),
                      OutlinedButton(
                          onPressed: notReminded.isEmpty
                              ? null
                              : () => _remind(notReminded),
                          child: Text(
                              'Remind all not yet reminded (${notReminded.length})')),
                    ]),
                    CheckboxListTile(
                      contentPadding: EdgeInsets.zero,
                      controlAffinity: ListTileControlAffinity.leading,
                      title: const Text('Select all'),
                      value: _sel.length == bags.length,
                      onChanged: (v) => setState(() => v == true
                          ? _sel.addAll(bags.map((b) => '${b['id']}'))
                          : _sel.clear()),
                    ),
                    for (final b in bags)
                      CheckboxListTile(
                        contentPadding: EdgeInsets.zero,
                        controlAffinity: ListTileControlAffinity.leading,
                        value: _sel.contains(b['id']),
                        onChanged: (v) => setState(() => v == true
                            ? _sel.add('${b['id']}')
                            : _sel.remove(b['id'])),
                        title: Text('${b['name']} · ${rupee(b['value'])}'),
                        subtitle: Text(
                            '${b['contact']} · idle ${b['age']}\n${(b['items'] as List).join(', ')}'),
                        isThreeLine: true,
                        secondary: b['reminded'] == true
                            ? const Pill('Reminded', Color(0xFF15803D))
                            : TextButton(
                                onPressed: () => _remind(['${b['id']}']),
                                child: const Text('Remind')),
                      ),
                  ],
                ]),
                Section(title: 'Back-in-stock demand', children: [
                  Text(
                      'Restocking a variant automatically notifies everyone waiting for it.',
                      style: t.bodySmall),
                  const SizedBox(height: 8),
                  if ((d['demand'] as List).isEmpty)
                    Text('No one is waiting on a sold-out size.',
                        style: t.bodySmall),
                  for (final e in d['demand'] as List)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: ClipRRect(
                          borderRadius: BorderRadius.circular(6),
                          child: SizedBox(
                              width: 36,
                              height: 45,
                              child: NetImg(e['image']))),
                      title: Text('${e['name'] ?? 'Deleted product'}',
                          maxLines: 1, overflow: TextOverflow.ellipsis),
                      subtitle: Text(
                          '${e['color']} · ${e['size']} · stock ${e['stock']}'),
                      trailing: Pill(
                          '${e['waiting']} waiting', const Color(0xFFD97706)),
                      onTap: e['name'] == null
                          ? null
                          : () => push(context,
                                  AdminProductEditor(id: '${e['productId']}'))
                              .then((_) => _reload()),
                    ),
                ]),
                Section(title: 'Loyalty tiers', children: [
                  for (final tier in d['tiers'] as List)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(children: [
                              Icon(Icons.circle,
                                  size: 12,
                                  color: hexColorOf('${tier['color']}')),
                              const SizedBox(width: 6),
                              Expanded(
                                  child: Text(
                                      '${tier['name']} · from ${rupee(tier['minSpend'])} · ${tier['multiplier']}× coins')),
                              Text('${tier['n']}'),
                            ]),
                            const SizedBox(height: 4),
                            LinearProgressIndicator(
                                value: customers == 0
                                    ? 0
                                    : (tier['n'] as num) / customers,
                                color: hexColorOf('${tier['color']}'),
                                backgroundColor: cs.surfaceContainerHighest),
                          ]),
                    ),
                ]),
                Section(title: 'Top coin holders', children: [
                  for (final c in d['topHolders'] as List)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text('${c['name']}'),
                      subtitle: Text('${c['tier']}',
                          style: TextStyle(
                              color: hexColorOf('${c['tierColor']}'))),
                      trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                        Text('🪙 ${c['coins']}',
                            style:
                                const TextStyle(fontWeight: FontWeight.w700)),
                        TextButton(
                            onPressed: () => _adjust(c),
                            child: const Text('Adjust')),
                      ]),
                    ),
                ]),
                FilledButton.tonalIcon(
                  onPressed: () async {
                    if (await push<bool>(
                            context, _RetentionSettings(jsonCopy(s))) ==
                        true) _reload();
                  },
                  icon: const Icon(Icons.tune),
                  label: const Text('Program settings'),
                ),
              ]);
            },
          ),
        ),
      );
}

/// Loyalty, referral, birthday, social, alerts, segment thresholds and tiers.
class _RetentionSettings extends StatefulWidget {
  final Map s;
  const _RetentionSettings(this.s);
  @override
  State<_RetentionSettings> createState() => _RetentionSettingsState();
}

class _RetentionSettingsState extends State<_RetentionSettings> {
  late final Map s = widget.s;

  Widget _toggle(Map m, String k, String label) => SwitchListTile(
        contentPadding: EdgeInsets.zero,
        title: Text(label, style: const TextStyle(fontWeight: FontWeight.w600)),
        value: m[k] == true,
        onChanged: (v) => setState(() => m[k] = v),
      );

  Widget _type(Map m, String k, List<(String, String)> opts) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: SegmentedButton<String>(
          showSelectedIcon: false,
          segments: [
            for (final o in opts) ButtonSegment(value: o.$1, label: Text(o.$2))
          ],
          selected: {'${m[k] ?? opts.first.$1}'},
          onSelectionChanged: (v) => setState(() => m[k] = v.first),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final loyalty = s['loyalty'] as Map, referral = s['referral'] as Map;
    final birthday = s['birthday'] as Map?, social = s['social'] as Map?;
    final tiers = s['tiers'] as List;
    return Scaffold(
      appBar: AppBar(title: const Text('Program settings')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Section(children: [
          _toggle(loyalty, 'enabled', 'Loyalty coins'),
          numField(loyalty, 'earnPer100', 'Coins per ₹100', dec: true),
          numField(loyalty, 'maxRedeemPct', 'Max redeem %'),
          numField(loyalty, 'welcomeCoins', 'Welcome coins'),
          Text(
              '1 coin = ₹1. Coins are credited when an order is delivered and taken back if it\'s returned.',
              style: t.bodySmall),
        ]),
        Section(children: [
          _toggle(referral, 'enabled', 'Refer & earn'),
          _type(referral, 'rewardType',
              [('coins', 'Coins'), ('coupon', '₹ coupon')]),
          numField(
              referral,
              'referrerCoins',
              referral['rewardType'] == 'coupon'
                  ? 'Referrer coupon ₹'
                  : 'Referrer gets (coins)'),
          numField(referral, 'refereeCoins', 'New member gets (coins)'),
          Text(
              'The referrer is rewarded once their friend\'s first order is delivered${referral['rewardType'] == 'coupon' ? ' — as a personal one-time ₹ coupon valid 60 days.' : '.'}',
              style: t.bodySmall),
        ]),
        if (birthday != null)
          Section(children: [
            _toggle(birthday, 'enabled', 'Birthday reward 🎂'),
            _type(birthday, 'type', [('percent', '% off'), ('flat', '₹ off')]),
            numField(birthday, 'value',
                birthday['type'] == 'flat' ? 'Discount ₹' : 'Discount %'),
            numField(birthday, 'validDays', 'Valid days'),
            Text(
                'Customers who saved a date of birth get a personal coupon once a year, in their birthday month.',
                style: t.bodySmall),
          ]),
        if (social != null)
          Section(children: [
            _toggle(social, 'enabled', 'Social follow reward'),
            numField(social, 'coins', 'Coins per platform'),
            for (final l in social['links'] as List)
              KeyedSubtree(
                key: ObjectKey(l),
                child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Column(children: [
                          Row(children: [
                            Expanded(child: textField(l, 'id', 'Id')),
                            const SizedBox(width: 8),
                            Expanded(child: textField(l, 'label', 'Label')),
                          ]),
                          textField(l, 'url', 'URL',
                              hint: 'https://instagram.com/yourshop'),
                        ]),
                      ),
                      IconButton(
                        icon:
                            const Icon(Icons.delete_outline, color: Colors.red),
                        tooltip: 'Remove ${l['label']}',
                        onPressed: () =>
                            setState(() => (social['links'] as List).remove(l)),
                      ),
                    ]),
              ),
            TextButton.icon(
              onPressed: (social['links'] as List).length >= 8
                  ? null
                  : () => setState(() => (social['links'] as List)
                      .add({'id': '', 'label': '', 'url': 'https://'})),
              icon: const Icon(Icons.add),
              label: const Text('Add platform'),
            ),
            Text(
                'Customers tap Follow in Rewards and get the coins once per platform. Follows can\'t be verified, so keep the reward small.',
                style: t.bodySmall),
          ]),
        Section(children: [
          _toggle(s['backInStock'], 'enabled', 'Back-in-stock alerts'),
          _toggle(s['abandonedCart'], 'enabled', 'Abandoned-bag reminders'),
          numField(s['abandonedCart'], 'afterHours',
              'Bag counts as abandoned after (hours)'),
        ]),
        Section(title: 'Segment thresholds', children: [
          numField(s['segments'], 'atRiskDays', 'At risk after (days)'),
          numField(s['segments'], 'churnDays', 'Churned after (days)'),
          numField(s['segments'], 'vipOrders', 'VIP from (orders)'),
        ]),
        Section(
          title: 'Tiers',
          trailing: TextButton.icon(
            onPressed: tiers.length >= 6
                ? null
                : () => setState(() => tiers.add({
                      'name': 'New tier',
                      'minSpend': ((tiers.isEmpty ? 0 : tiers.last['minSpend'])
                              as num) +
                          10000,
                      'multiplier': 1,
                      'color': '#71717a'
                    })),
            icon: const Icon(Icons.add),
            label: const Text('Add tier'),
          ),
          children: [
            for (final (i, tier) in tiers.indexed)
              KeyedSubtree(
                key: ObjectKey(tier),
                child: ExpansionTile(
                  tilePadding: EdgeInsets.zero,
                  leading:
                      Icon(Icons.circle, color: hexColorOf('${tier['color']}')),
                  title: Text('${tier['name']}'),
                  subtitle: Text(
                      'from ${rupee(i == 0 ? 0 : tier['minSpend'])} · ${tier['multiplier']}× coins'),
                  childrenPadding: const EdgeInsets.only(bottom: 12),
                  children: [
                    textField(tier, 'name', 'Name'),
                    if (i > 0) numField(tier, 'minSpend', 'Min spend ₹'),
                    numField(tier, 'multiplier', 'Coin ×', dec: true),
                    ColorPick(
                        value: '${tier['color']}',
                        onChanged: (v) => setState(() => tier['color'] = v)),
                    Align(
                      alignment: Alignment.centerRight,
                      child: TextButton.icon(
                        onPressed: tiers.length <= 1
                            ? null
                            : () => setState(() => tiers.remove(tier)),
                        icon: const Icon(Icons.delete_outline),
                        label: const Text('Remove tier'),
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ),
        FilledButton(
          onPressed: () async {
            if (await act(
                    context,
                    () => Api.post('admin/saveRetentionSettings', [s]),
                    'Retention settings saved') &&
                context.mounted) Navigator.pop(context, true);
          },
          child: const Text('Save settings'),
        ),
      ]),
    );
  }
}
