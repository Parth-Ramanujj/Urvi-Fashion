import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';

import '../api.dart';
import '../state.dart';
import '../widgets.dart';
import 'account.dart';

// Account sub-pages that mirror the website: profile, password, rewards, membership, support, tracking, notifications.

/// Small wrapper: run an API call, show its error as a toast, return true on success.
Future<bool> _run(BuildContext context, Future<dynamic> Function() call,
    [String? success]) async {
  try {
    await call();
    if (success != null && context.mounted) toast(context, success);
    return true;
  } catch (e) {
    if (context.mounted) toast(context, '$e');
    return false;
  }
}

// ---------------------------------------------------------------- Profile
class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});
  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  final c = <String, TextEditingController>{
    for (final k in [
      'name',
      'phone',
      'dob',
      'anniversary',
      'evLabel',
      'evDate',
      'height',
      'chest',
      'waist',
      'hips',
      'inseam'
    ])
      k: TextEditingController()
  };
  String fit = '';
  bool dobLocked = false, loaded = false, busy = false;
  String email = '';

  @override
  void initState() {
    super.initState();
    Api.get('me').then((me) {
      final u = me['user'], m = u['measurements'] ?? {};
      c['name']!.text = u['name'] ?? '';
      c['phone']!.text = u['phone'] ?? '';
      c['dob']!.text = u['dob'] ?? '';
      c['anniversary']!.text = u['anniversary'] ?? '';
      c['evLabel']!.text = u['specialEvent']?['label'] ?? '';
      c['evDate']!.text = u['specialEvent']?['date'] ?? '';
      for (final k in ['height', 'chest', 'waist', 'hips', 'inseam']) {
        c[k]!.text = m[k] == null ? '' : '${m[k]}';
      }
      fit = m['fit'] ?? '';
      dobLocked = (u['dob'] ?? '').isNotEmpty;
      email = u['email'] ?? '';
      if (mounted) setState(() => loaded = true);
    }).catchError((e) {
      if (mounted) toast(context, '$e');
    });
  }

  Future<void> _pickDate(String key, {DateTime? last}) async {
    final now = DateTime.now();
    final d = await showDatePicker(
      context: context,
      firstDate: DateTime(1940),
      lastDate: last ?? DateTime(now.year + 2),
      initialDate: DateTime.tryParse(c[key]!.text) ?? (last ?? now),
    );
    if (d != null)
      setState(() => c[key]!.text = d.toIso8601String().substring(0, 10));
  }

  Future<void> _save() async {
    setState(() => busy = true);
    final m = <String, dynamic>{
      for (final k in ['height', 'chest', 'waist', 'hips', 'inseam'])
        if (num.tryParse(c[k]!.text) != null) k: num.parse(c[k]!.text)
    };
    if (fit.isNotEmpty) m['fit'] = fit;
    final ok = await _run(
        context,
        () => Api.post('updateProfile', [
              {
                'name': c['name']!.text,
                'phone': c['phone']!.text,
                'measurements': m,
                'dob': c['dob']!.text,
                'anniversary': c['anniversary']!.text,
                if (c['evLabel']!.text.isNotEmpty &&
                    c['evDate']!.text.isNotEmpty)
                  'specialEvent': {
                    'label': c['evLabel']!.text,
                    'date': c['evDate']!.text
                  },
              }
            ]),
        'Profile saved');
    if (ok) app.refresh();
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    Widget field(String k, String label,
            {TextInputType? type,
            bool date = false,
            DateTime? last,
            bool enabled = true,
            String? help}) =>
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: TextField(
            controller: c[k],
            enabled: enabled,
            readOnly: date,
            keyboardType: type,
            onTap: date && enabled ? () => _pickDate(k, last: last) : null,
            decoration: InputDecoration(
                labelText: label,
                helperText: help,
                suffixIcon: date
                    ? const Icon(Icons.calendar_today_outlined, size: 18)
                    : null),
          ),
        );
    return Scaffold(
      appBar: AppBar(title: const Text('Profile & measurements')),
      body: !loaded
          ? const SkeletonList(images: false)
          : ListView(padding: const EdgeInsets.all(16), children: [
              Section(title: 'Personal details', children: [
                field('name', 'Full name'),
                field('phone', 'Mobile', type: TextInputType.phone),
                TextField(
                    enabled: false,
                    controller: TextEditingController(
                        text: email.isEmpty ? '—' : email),
                    decoration: const InputDecoration(labelText: 'Email')),
                const SizedBox(height: 12),
                field('dob', 'Birthday 🎂',
                    date: true,
                    enabled: !dobLocked,
                    last:
                        DateTime.now().subtract(const Duration(days: 5 * 365)),
                    help: dobLocked
                        ? 'Saved — watch for a gift in your birthday month.'
                        : 'Add it once to get a birthday gift every year.'),
                field('anniversary', 'Anniversary 💍', date: true),
                field('evLabel', 'Other event name 🎉 (e.g. Kid\'s birthday)'),
                field('evDate', 'Other event date', date: true),
              ]),
              Section(title: 'Measurement profile', children: [
                Text(
                    'We use these to recommend your best size on every product.',
                    style: t.bodySmall),
                const SizedBox(height: 12),
                Row(children: [
                  Expanded(
                      child: field('height', 'Height (cm)',
                          type: TextInputType.number)),
                  const SizedBox(width: 10),
                  Expanded(
                      child: field('chest', 'Chest (cm)',
                          type: TextInputType.number)),
                ]),
                Row(children: [
                  Expanded(
                      child: field('waist', 'Waist (cm)',
                          type: TextInputType.number)),
                  const SizedBox(width: 10),
                  Expanded(
                      child: field('hips', 'Hips (cm)',
                          type: TextInputType.number)),
                ]),
                field('inseam', 'Inseam (cm)', type: TextInputType.number),
                Text('Preferred fit', style: t.titleSmall),
                const SizedBox(height: 8),
                Wrap(spacing: 8, children: [
                  for (final f in const [
                    ['', 'No preference'],
                    ['slim', 'Slim'],
                    ['regular', 'Regular'],
                    ['relaxed', 'Relaxed']
                  ])
                    ChoiceChip(
                      label: Text(f[1]),
                      selected: fit == f[0],
                      labelStyle: TextStyle(
                          color: fit == f[0]
                              ? Theme.of(context).colorScheme.surface
                              : null),
                      onSelected: (_) => setState(() => fit = f[0]),
                    ),
                ]),
              ]),
              FilledButton(
                  onPressed: busy ? null : _save,
                  child: Text(busy ? 'Saving…' : 'Save changes')),
            ]),
    );
  }
}

class PasswordScreen extends StatefulWidget {
  const PasswordScreen({super.key});
  @override
  State<PasswordScreen> createState() => _PasswordScreenState();
}

class _PasswordScreenState extends State<PasswordScreen> {
  final cur = TextEditingController(),
      next = TextEditingController(),
      confirm = TextEditingController();
  bool busy = false;

  @override
  Widget build(BuildContext context) {
    final has = app.user?['hasPassword'] != false;
    return Scaffold(
      appBar: AppBar(title: Text(has ? 'Change password' : 'Set a password')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        if (has) ...[
          TextField(
              controller: cur,
              obscureText: true,
              decoration: const InputDecoration(labelText: 'Current password')),
          const SizedBox(height: 12)
        ],
        TextField(
            controller: next,
            obscureText: true,
            decoration: const InputDecoration(labelText: 'New password')),
        const SizedBox(height: 12),
        TextField(
            controller: confirm,
            obscureText: true,
            decoration:
                const InputDecoration(labelText: 'Confirm new password')),
        const SizedBox(height: 8),
        Text('8+ characters with letters and numbers.',
            style: Theme.of(context).textTheme.bodySmall),
        const SizedBox(height: 16),
        FilledButton(
          onPressed: busy
              ? null
              : () async {
                  if (next.text != confirm.text)
                    return toast(context, "New passwords don't match");
                  setState(() => busy = true);
                  final ok = await _run(
                      context,
                      () => Api.post('changePassword', [
                            {'current': cur.text, 'next': next.text}
                          ]),
                      has
                          ? 'Password changed'
                          : 'Password set — you can now log in with email');
                  if (mounted) setState(() => busy = false);
                  if (ok && context.mounted) {
                    app.refresh();
                    Navigator.pop(context);
                  }
                },
          child: Text(
              busy ? 'Saving…' : (has ? 'Change password' : 'Set password')),
        ),
      ]),
    );
  }
}

// ---------------------------------------------------------------- Rewards
class RewardsScreen extends StatefulWidget {
  const RewardsScreen({super.key});
  @override
  State<RewardsScreen> createState() => _RewardsScreenState();
}

class _RewardsScreenState extends State<RewardsScreen> {
  late Future<dynamic> _f = Api.get('rewards');
  void _reload() => setState(() { _f = Api.get('rewards'); });

  @override
  Widget build(BuildContext context) {
    final coin = app.brand?['coinName'] ?? 'coins';
    return Scaffold(
      appBar: AppBar(title: const Text('Rewards')),
      body: RefreshIndicator(
        onRefresh: () async => _reload(),
        child: Loader(
          future: _f,
          onRetry: _reload,
          builder: (r) {
            final t = Theme.of(context).textTheme,
                cs = Theme.of(context).colorScheme;
            final tier = r['tier'], next = r['next'], loyalty = r['loyalty'];
            final coinsOn = loyalty['enabled'] == true;
            final spend = (r['spend'] as num),
                pct = next == null
                    ? 1.0
                    : ((spend - tier['minSpend']) /
                            (next['minSpend'] - tier['minSpend']))
                        .clamp(0.0, 1.0);
            final ref = r['referral'], social = r['social'];
            final refReward = ref == null
                ? ''
                : (ref['rewardType'] == 'coupon'
                    ? 'a ₹${ref['referrerCoins']} coupon'
                    : '${ref['referrerCoins']} $coin');
            return ListView(padding: const EdgeInsets.all(16), children: [
              if (coinsOn)
              Container(
                padding: const EdgeInsets.all(20),
                margin: const EdgeInsets.only(bottom: 12),
                decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(18),
                    gradient: const LinearGradient(
                        colors: [Color(0xFFFBBF24), Color(0xFFF97316)])),
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                          '${'$coin'[0].toUpperCase()}${'$coin'.substring(1)} balance',
                          style: const TextStyle(color: Colors.white70)),
                      Text('${r['coins']}',
                          style: t.headlineLarge?.copyWith(
                              color: Colors.white,
                              fontSize: 44,
                              fontWeight: FontWeight.w800)),
                      Text('Worth ${rupee(r['coins'])} · 1 = ₹1',
                          style: const TextStyle(color: Colors.white)),
                      const SizedBox(height: 8),
                      Text(
                          'Use up to ${loyalty['maxRedeemPct']}% of any order at checkout.',
                          style: const TextStyle(
                              color: Colors.white70, fontSize: 12)),
                    ]),
              ),
              if (coinsOn)
              Section(title: 'Your tier', children: [
                Row(children: [
                  CircleAvatar(
                      backgroundColor: hexColor(tier['color']),
                      child: const Icon(Icons.star, color: Colors.white)),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('${tier['name']}',
                              style: t.titleLarge
                                  ?.copyWith(color: hexColor(tier['color']))),
                          Text(
                              'You earn ${tier['multiplier']}× $coin on every order'),
                        ]),
                  ),
                ]),
                const SizedBox(height: 12),
                ClipRRect(
                  borderRadius: BorderRadius.circular(6),
                  child: LinearProgressIndicator(
                      value: pct,
                      minHeight: 8,
                      color: hexColor((next ?? tier)['color']),
                      backgroundColor: cs.surfaceContainer),
                ),
                const SizedBox(height: 6),
                Text(
                    next == null
                        ? "You're at our highest tier — thank you! 💛"
                        : 'Spend ${rupee(next['minSpend'] - spend)} more to reach ${next['name']} (${next['multiplier']}× $coin)',
                    style: t.bodySmall),
              ]),
              if (coinsOn || ref != null)
              Section(title: 'How to earn', children: [
                if (coinsOn)
                ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(Icons.shopping_bag_outlined),
                    title: const Text('Shop'),
                    subtitle: Text(
                        '${loyalty['earnPer100']} $coin per ₹100 on delivered orders')),
                if (ref != null) ...[
                  ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: const Icon(Icons.group_add_outlined),
                      title: const Text('Refer friends'),
                      subtitle: Text(
                          '$refReward when a friend gets their first order')),
                  ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: const Icon(Icons.redeem),
                      title: const Text('Friends get'),
                      subtitle: Text(
                          '${ref['refereeCoins']} bonus $coin when they join')),
                ],
              ]),
              if (ref != null)
                Section(title: 'Refer & earn 🎁', children: [
                  Text(
                      'Your friend gets ${ref['refereeCoins']} $coin on joining; you get $refReward when their first order arrives.'),
                  const SizedBox(height: 12),
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                    decoration: BoxDecoration(
                        border:
                            Border.all(color: cs.outlineVariant, width: 1.5),
                        borderRadius: BorderRadius.circular(12)),
                    child: Row(children: [
                      Expanded(
                          child: Text('${ref['code']}',
                              style: t.titleLarge?.copyWith(
                                  letterSpacing: 2, fontFamily: 'monospace'))),
                      IconButton(
                          icon: const Icon(Icons.copy),
                          onPressed: () {
                            Clipboard.setData(
                                ClipboardData(text: '${ref['code']}'));
                            toast(context, 'Code copied');
                          }),
                    ]),
                  ),
                  const SizedBox(height: 10),
                  FilledButton.icon(
                    onPressed: () => SharePlus.instance.share(ShareParams(
                        text:
                            'Shop at ${app.brand?['name']} and get ${ref['refereeCoins']} $coin free! Use my code ${ref['code']} when you sign up: $apiBase/login?ref=${ref['code']}')),
                    icon: const Icon(Icons.share),
                    label: const Text('Share with friends'),
                  ),
                  const SizedBox(height: 8),
                  Text(
                      '${ref['joined']} friends joined · ${ref['rewarded']} rewarded',
                      style: t.bodySmall),
                ]),
              if ((r['coupons'] as List).isNotEmpty)
                Section(title: 'Your personal coupons 🎟️', children: [
                  for (final c in r['coupons'] as List)
                    Container(
                      width: double.infinity,
                      margin: const EdgeInsets.only(bottom: 8),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                          border: Border.all(
                              color: const Color(0xFFA78BFA), width: 1.5),
                          borderRadius: BorderRadius.circular(12)),
                      child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('${c['code']}',
                                style: t.titleMedium
                                    ?.copyWith(fontFamily: 'monospace')),
                            Text(
                                '${c['description']}${c['expiresAt'] != null ? ' · valid till ${fmtDate(c['expiresAt'])}' : ''}',
                                style: t.bodySmall),
                          ]),
                    ),
                ]),
              if (social != null && (social['links'] as List).isNotEmpty)
                Section(title: 'Follow us, earn $coin 📲', children: [
                  Text(
                      'Get ${social['coins']} $coin for each platform you follow.',
                      style: t.bodySmall),
                  const SizedBox(height: 10),
                  for (final l in social['links'] as List)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: ListTile(
                        shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(12),
                            side: BorderSide(color: cs.outlineVariant)),
                        leading: const Icon(Icons.open_in_new),
                        title: Text('${l['label']}'),
                        trailing: (social['claimed'] as List).contains(l['id'])
                            ? const Pill('Followed ✓', Color(0xFF15803D))
                            : Pill('+${social['coins']} 🪙',
                                const Color(0xFFD97706)),
                        onTap: () async {
                          await openUrl(context, l['url']);
                          if ((social['claimed'] as List).contains(l['id']) ||
                              !context.mounted) return;
                          if (await _run(
                              context,
                              () => Api.post('claimSocial', [l['id']]),
                              '+${social['coins']} $coin — thanks for following!')) {
                            app.refresh();
                            _reload();
                          }
                        },
                      ),
                    ),
                ]),
              if (coinsOn)
              Section(title: 'Coin history', children: [
                if ((r['ledger'] as List).isEmpty)
                  const Text('No coin activity yet.'),
                for (final e in r['ledger'] as List)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text('${e['reason']}'),
                    subtitle: Text(fmtDate(e['at'])),
                    trailing: Text(
                        '${e['amount'] > 0 ? '+' : ''}${e['amount']}',
                        style: TextStyle(
                            fontWeight: FontWeight.w700,
                            color: e['amount'] > 0
                                ? const Color(0xFF15803D)
                                : const Color(0xFFDC2626))),
                  ),
              ]),
            ]);
          },
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------- Membership
class MembershipScreen extends StatefulWidget {
  const MembershipScreen({super.key});
  @override
  State<MembershipScreen> createState() => _MembershipScreenState();
}

class _MembershipScreenState extends State<MembershipScreen> {
  late Future<dynamic> _f = Api.get('membership');
  void _reload() => setState(() { _f = Api.get('membership'); });

  Future<void> _buy(dynamic plan, bool renew) async {
    // No payment gateway yet: the server switch turns memberships off (missing key = old server = allowed).
    if (!app.feature('onlinePay')) {
      toast(context,
          "Online payment is coming soon, so memberships can't be bought yet.");
      return;
    }
    if (app.user == null) {
      final ok = await push<bool>(context, const LoginScreen());
      if (ok != true) return;
    }
    if (!mounted) return;
    String method = 'upi';
    final go = await showModalBottomSheet<bool>(
      context: context,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
          child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('${renew ? 'Renew' : 'Join'} ${plan['name']}',
                    style: Theme.of(c).textTheme.titleLarge),
                const SizedBox(height: 12),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  for (final m in const [
                    ['upi', 'UPI'],
                    ['card', 'Card'],
                    ['netbanking', 'Net banking'],
                    ['wallet', 'Wallet']
                  ])
                    ChoiceChip(
                      label: Text(m[1]),
                      selected: method == m[0],
                      labelStyle: TextStyle(
                          color: method == m[0]
                              ? Theme.of(c).colorScheme.surface
                              : null),
                      onSelected: (_) => set(() => method = m[0]),
                    ),
                ]),
                const SizedBox(height: 16),
                SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                        onPressed: () => Navigator.pop(c, true),
                        child: Text('Pay ${rupee(plan['price'])}'))),
                const SizedBox(height: 6),
                Center(
                    child: Text('Demo payment — no money is charged.',
                        style: Theme.of(c).textTheme.labelSmall)),
              ]),
        ),
      ),
    );
    if (go != true || !mounted) return;
    if (await _run(
        context,
        () => Api.post('buyMembership', [plan['id'], method]),
        renew ? 'Membership extended 👑' : 'Welcome to ${plan['name']}! 👑')) {
      app.refresh();
      _reload();
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Membership')),
        body: Loader(
          future: _f,
          onRetry: _reload,
          builder: (m) {
            final t = Theme.of(context).textTheme;
            final plans = m['plans'] as List, cur = m['current'];
            if (m['enabled'] != true || plans.isEmpty)
              return const Center(child: Text('Memberships are coming soon'));
            final best = plans
                .map((p) => p['discountPct'] as num)
                .reduce((a, b) => a > b ? a : b);
            return ListView(padding: const EdgeInsets.all(16), children: [
              Container(
                padding: const EdgeInsets.all(24),
                margin: const EdgeInsets.only(bottom: 12),
                decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(18),
                    gradient: LinearGradient(
                        colors: [app.primary, const Color(0xFFF59E0B)],
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight)),
                child: Column(children: [
                  const Icon(Icons.workspace_premium,
                      color: Colors.white, size: 44),
                  Text('${m['program']}',
                      style: t.headlineMedium?.copyWith(color: Colors.white),
                      textAlign: TextAlign.center),
                  const SizedBox(height: 6),
                  const Text(
                      'Members save on every order — extra discount, free delivery and faster coins.',
                      style: TextStyle(color: Colors.white),
                      textAlign: TextAlign.center),
                  if (cur != null) ...[
                    const SizedBox(height: 12),
                    Pill('👑 ${cur['name']} until ${fmtDate(cur['expiresAt'])}',
                        Colors.white),
                  ],
                ]),
              ),
              Section(children: [
                ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(Icons.percent),
                    title: Text('Up to $best% off'),
                    subtitle: const Text('On top of sale prices and coupons')),
                const ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(Icons.local_shipping_outlined),
                    title: Text('Free delivery'),
                    subtitle: Text('Standard and express, every order')),
                const ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(Icons.toll_outlined),
                    title: Text('Faster coins'),
                    subtitle: Text('Earn more coins on delivered orders')),
              ]),
              for (final p in plans)
                Card(
                  margin: const EdgeInsets.only(bottom: 12),
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14),
                      side: BorderSide(
                          color: hexColor(p['color']),
                          width: cur?['planId'] == p['id'] ? 2 : 1)),
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('${p['tagline'] ?? ''}',
                              style: TextStyle(
                                  color: hexColor(p['color']),
                                  fontWeight: FontWeight.w600)),
                          Text('${p['name']}', style: t.headlineSmall),
                          const SizedBox(height: 6),
                          Text.rich(TextSpan(children: [
                            TextSpan(
                                text: rupee(p['price']),
                                style: t.headlineMedium
                                    ?.copyWith(fontWeight: FontWeight.w800)),
                            TextSpan(
                                text:
                                    ' / ${(p['days'] as num) >= 360 ? 'year' : '${p['days']} days'}'),
                          ])),
                          const SizedBox(height: 8),
                          Text('✓ ${p['discountPct']}% extra off every order'),
                          if (p['freeDelivery'] == true)
                            const Text('✓ Free delivery — standard & express'),
                          Text(
                              '✓ ${p['coinMultiplier']}× coins on delivered orders'),
                          const SizedBox(height: 14),
                          SizedBox(
                            width: double.infinity,
                            child: FilledButton(
                              style: FilledButton.styleFrom(
                                  backgroundColor: hexColor(p['color']),
                                  foregroundColor: Colors.white),
                              onPressed: () =>
                                  _buy(p, cur?['planId'] == p['id']),
                              child: Text(cur?['planId'] == p['id']
                                  ? 'Renew & extend'
                                  : 'Join for ${rupee(p['price'])}'),
                            ),
                          ),
                        ]),
                  ),
                ),
              Text(
                  'Renewing the same plan extends it from your current expiry date.',
                  style: t.bodySmall,
                  textAlign: TextAlign.center),
            ]);
          },
        ),
      );
}

// ---------------------------------------------------------------- Support
class SupportScreen extends StatefulWidget {
  final String? orderRef;
  const SupportScreen({super.key, this.orderRef});
  @override
  State<SupportScreen> createState() => _SupportScreenState();
}

class _SupportScreenState extends State<SupportScreen> {
  late Future<dynamic> _f = Api.get('tickets');
  void _reload() => setState(() { _f = Api.get('tickets'); });
  static const _faq = [
    [
      'How do I return an item?',
      'Open the order under My orders and tap Return or Exchange size within 14 days of delivery. We pick it up for free.'
    ],
    [
      'When will I get my refund?',
      'Refunds reach your original payment method within 5–7 business days after pickup. COD orders are refunded to your bank/UPI.'
    ],
    [
      'Can I change my delivery address?',
      'You can cancel an order before it ships and place it again with the new address.'
    ],
  ];

  Future<void> _newTicket(List refs) async {
    final subject = TextEditingController(), message = TextEditingController();
    String ref = widget.orderRef ?? '';
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => Padding(
          padding: EdgeInsets.fromLTRB(
              20, 0, 20, MediaQuery.of(c).viewInsets.bottom + 20),
          child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('New ticket', style: Theme.of(c).textTheme.titleLarge),
                const SizedBox(height: 12),
                TextField(
                    controller: subject,
                    decoration: const InputDecoration(labelText: 'Subject')),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  initialValue: ref,
                  decoration: const InputDecoration(
                      labelText: 'Related order (optional)'),
                  items: [
                    const DropdownMenuItem(value: '', child: Text('None')),
                    for (final r in refs)
                      DropdownMenuItem(value: '$r', child: Text('$r'))
                  ],
                  onChanged: (v) => set(() => ref = v ?? ''),
                ),
                const SizedBox(height: 10),
                TextField(
                    controller: message,
                    maxLines: 4,
                    decoration:
                        const InputDecoration(labelText: 'How can we help?')),
                const SizedBox(height: 14),
                FilledButton(
                    onPressed: () => Navigator.pop(c, true),
                    child: const Text('Send')),
              ]),
        ),
      ),
    );
    if (ok != true || !mounted) return;
    if (await _run(
        context,
        () => Api.post('createTicket', [
              {
                'subject': subject.text,
                'message': message.text,
                'orderRef': ref
              }
            ]),
        "We've got your message — we usually reply within a few hours")) {
      _reload();
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Help & support')),
        body: Loader(
          future: _f,
          onRetry: _reload,
          builder: (d) {
            final tickets = d['tickets'] as List;
            final t = Theme.of(context).textTheme;
            return ListView(padding: const EdgeInsets.all(16), children: [
              Section(
                  title: 'FAQ',
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
                  children: [
                    for (final f in _faq)
                      ExpansionTile(
                        tilePadding: EdgeInsets.zero,
                        shape: const Border(),
                        title: Text(f[0], style: t.titleSmall),
                        childrenPadding: const EdgeInsets.only(bottom: 12),
                        children: [Text(f[1])],
                      ),
                  ]),
              Row(children: [
                Expanded(child: Text('Your tickets', style: t.titleMedium)),
                FilledButton.tonalIcon(
                    onPressed: () => _newTicket(d['orderRefs']),
                    icon: const Icon(Icons.add),
                    label: const Text('New ticket')),
              ]),
              const SizedBox(height: 10),
              if (tickets.isEmpty)
                const Padding(
                    padding: EdgeInsets.all(24),
                    child: Center(child: Text('No tickets yet'))),
              for (final tk in tickets)
                Card(
                  margin: const EdgeInsets.only(bottom: 10),
                  child: ListTile(
                    leading: const Icon(Icons.chat_bubble_outline),
                    title: Text('${tk['subject']}'),
                    subtitle: Text(
                        '${tk['orderRef'] != null && tk['orderRef'] != '' ? '${tk['orderRef']} · ' : ''}${(tk['messages'] as List).length} messages'),
                    trailing: Pill(
                        '${tk['status']}',
                        tk['status'] == 'open'
                            ? const Color(0xFFD97706)
                            : const Color(0xFF15803D)),
                    onTap: () async {
                      await push(context, _TicketScreen(ticket: tk));
                      _reload();
                    },
                  ),
                ),
            ]);
          },
        ),
      );
}

class _TicketScreen extends StatefulWidget {
  final dynamic ticket;
  const _TicketScreen({required this.ticket});
  @override
  State<_TicketScreen> createState() => _TicketScreenState();
}

class _TicketScreenState extends State<_TicketScreen> {
  late dynamic tk = widget.ticket;
  final reply = TextEditingController();
  bool busy = false;

  Future<void> _send() async {
    if (reply.text.trim().isEmpty) return;
    setState(() => busy = true);
    if (await _run(
        context, () => Api.post('replyTicket', [tk['id'], reply.text]))) {
      reply.clear();
      final d = await Api.get('tickets');
      tk = (d['tickets'] as List)
          .firstWhere((x) => x['id'] == tk['id'], orElse: () => tk);
    }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(title: Text('${tk['subject']}')),
      body: Column(children: [
        Expanded(
          child: ListView(padding: const EdgeInsets.all(16), children: [
            for (final m in tk['messages'] as List)
              Align(
                alignment: m['from'] == 'customer'
                    ? Alignment.centerRight
                    : Alignment.centerLeft,
                child: Container(
                  constraints: BoxConstraints(
                      maxWidth: MediaQuery.of(context).size.width * 0.8),
                  margin: const EdgeInsets.only(bottom: 10),
                  padding:
                      const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  decoration: BoxDecoration(
                    color: m['from'] == 'customer'
                        ? cs.onSurface
                        : cs.surfaceContainer,
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        if (m['from'] == 'admin')
                          Text('${app.brand?['name']} Support',
                              style: TextStyle(
                                  color: cs.primary,
                                  fontWeight: FontWeight.w700,
                                  fontSize: 12)),
                        Text('${m['body']}',
                            style: TextStyle(
                                color: m['from'] == 'customer'
                                    ? cs.surface
                                    : cs.onSurface)),
                        const SizedBox(height: 4),
                        Text(fmtDateTime(m['at']),
                            style: TextStyle(
                                fontSize: 10,
                                color: (m['from'] == 'customer'
                                        ? cs.surface
                                        : cs.onSurface)
                                    .withValues(alpha: 0.6))),
                      ]),
                ),
              ),
          ]),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 4, 12, 12),
            child: Row(children: [
              Expanded(
                  child: TextField(
                      controller: reply,
                      decoration:
                          const InputDecoration(hintText: 'Write a reply…'))),
              const SizedBox(width: 8),
              IconButton.filled(
                  onPressed: busy ? null : _send, icon: const Icon(Icons.send)),
            ]),
          ),
        ),
      ]),
    );
  }
}

// ---------------------------------------------------------------- Track
class TrackScreen extends StatefulWidget {
  const TrackScreen({super.key});
  @override
  State<TrackScreen> createState() => _TrackScreenState();
}

class _TrackScreenState extends State<TrackScreen> {
  final q = TextEditingController();
  Future<dynamic>? _f;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Track your order')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Text('Enter your order reference (e.g. TH…) or tracking code (TRK-…).',
            style: t.bodySmall),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(
            child: TextField(
              controller: q,
              textInputAction: TextInputAction.search,
              textCapitalization: TextCapitalization.characters,
              onSubmitted: (_) =>
                  setState(() { _f = Api.get('track', {'q': q.text.trim()}); }),
              decoration: const InputDecoration(
                  hintText: 'Order ref or TRK-XXXXXX',
                  prefixIcon: Icon(Icons.search)),
            ),
          ),
          const SizedBox(width: 8),
          FilledButton(
              onPressed: () =>
                  setState(() { _f = Api.get('track', {'q': q.text.trim()}); }),
              child: const Text('Track')),
        ]),
        const SizedBox(height: 16),
        if (_f != null)
          FutureBuilder(
            future: _f,
            builder: (context, s) {
              if (s.hasError)
                return Padding(
                    padding: const EdgeInsets.all(24),
                    child: Center(child: Text('${s.error}')));
              if (!s.hasData)
                return const Padding(
                    padding: EdgeInsets.all(24),
                    child: Center(child: CircularProgressIndicator()));
              final o = s.data;
              final flow = (o['flow'] as List).cast<String>(),
                  labels = o['labels'],
                  timeline = o['timeline'] as List;
              int reached = flow.indexOf(o['status']);
              if (reached < 0)
                reached =
                    timeline.any((x) => x['status'] == 'delivered') ? 4 : 0;
              dynamic at(String st) =>
                  timeline.lastWhere((x) => x['status'] == st,
                      orElse: () => null)?['at'];
              return Section(children: [
                Row(children: [
                  Expanded(child: Text('${o['ref']}', style: t.titleLarge)),
                  Pill('${o['statusLabel']}', statusColor(o['status']))
                ]),
                Text(
                    '${o['trackingCode'] != null ? 'Tracking ID: ${o['trackingCode']} · ' : ''}${o['courierName']} · To ${o['city']}',
                    style: t.bodySmall),
                if (o['status'] != 'cancelled' && reached < 4)
                  Text('ETA ${fmtDate(o['eta'])}',
                      style:
                          t.bodySmall?.copyWith(fontWeight: FontWeight.w600)),
                const Divider(),
                if (o['status'] == 'cancelled')
                  const Text('This order was cancelled.',
                      style: TextStyle(color: Color(0xFFDC2626)))
                else
                  for (var i = 0; i < flow.length; i++)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      dense: true,
                      leading: Icon(
                          i <= reached
                              ? Icons.check_circle
                              : Icons.radio_button_unchecked,
                          color: i <= reached
                              ? const Color(0xFF16A34A)
                              : cs.outlineVariant),
                      title: Text('${labels[flow[i]]}',
                          style: TextStyle(
                              color:
                                  i <= reached ? null : cs.onSurfaceVariant)),
                      trailing: at(flow[i]) == null
                          ? null
                          : Text(fmtDateTime(at(flow[i])), style: t.labelSmall),
                    ),
                if (o['rider'] != null) Text('Delivery partner: ${o['rider']}'),
                if ((o['trackingUrl'] ?? '').isNotEmpty)
                  TextButton.icon(
                      onPressed: () => openUrl(context, o['trackingUrl']),
                      icon: const Icon(Icons.open_in_new),
                      label: const Text('Courier tracking')),
                for (final l in (o['trackingLogs'] as List).reversed)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    dense: true,
                    leading: const Icon(Icons.place_outlined,
                        color: Color(0xFF16A34A)),
                    title: Text(
                        '${l['title']}${l['location'] != null ? ' · ${l['location']}' : ''}'),
                    subtitle: l['note'] == null ? null : Text('${l['note']}'),
                    trailing: Text(fmtDateTime(l['at']), style: t.labelSmall),
                  ),
              ]);
            },
          ),
      ]),
    );
  }
}

// ---------------------------------------------------------------- Notifications
class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});
  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  late Future<dynamic> _f = Api.post('myNotifications');

  @override
  void initState() {
    super.initState();
    Api.post('markNotificationsRead').catchError((_) => null);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Notifications')),
        body: Loader(
          future: _f,
          onRetry: () => setState(() { _f = Api.post('myNotifications'); }),
          builder: (list) => (list as List).isEmpty
              ? const Center(child: Text("You're all caught up"))
              : ListView.separated(
                  itemCount: list.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (_, i) {
                    final n = list[i];
                    return ListTile(
                      leading: CircleAvatar(
                          backgroundColor: n['read'] == true
                              ? Theme.of(context).colorScheme.surfaceContainer
                              : app.primary.withValues(alpha: 0.15),
                          child: Icon(Icons.notifications_none,
                              color: app.primary)),
                      title: Text('${n['title']}',
                          style: TextStyle(
                              fontWeight: n['read'] == true
                                  ? FontWeight.w500
                                  : FontWeight.w700)),
                      subtitle:
                          Text('${n['body']}\n${fmtDateTime(n['createdAt'])}'),
                      isThreeLine: true,
                      onTap: () {
                        final href = '${n['href'] ?? ''}';
                        final m =
                            RegExp(r'^/account/orders/(.+)$').firstMatch(href);
                        if (m != null) {
                          push(context, OrderDetailScreen(id: m.group(1)!));
                        } else if (href == '/membership') {
                          push(context, const MembershipScreen());
                        } else if (href.startsWith('/account/rewards')) {
                          push(context, const RewardsScreen());
                        } else if (href.startsWith('/product/') ||
                            href.startsWith('/shop')) {
                          openHref(context, href);
                        }
                      },
                    );
                  },
                ),
        ),
      );
}
