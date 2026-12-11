import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../widgets.dart';
import 'common.dart';
import 'analytics.dart';
import 'crm.dart';
import 'database.dart';
import 'membership.dart';
import 'offers.dart';
import 'retention.dart';
import 'orders.dart';
import 'people.dart';
import 'products.dart';
import 'reviews.dart';
import 'search.dart';
import 'social.dart';
import 'store.dart';

const _ranges = [
  ('today', 'Today'),
  ('7d', '7 days'),
  ('30d', '30 days'),
  ('90d', '90 days')
];
const _green = Color(0xFF15803D),
    _red = Color(0xFFDC2626),
    _amber = Color(0xFFD97706),
    _sky = Color(0xFF0284C7);
const _payLabel = {
  'upi': 'UPI',
  'card': 'Card',
  'netbanking': 'Net banking',
  'wallet': 'Wallet',
  'cod': 'Cash on delivery'
};
const _segmentTone = {
  'vip': Color(0xFFF59E0B),
  'active': Color(0xFF10B981),
  'new': Color(0xFF0EA5E9),
  'at_risk': Color(0xFFF97316),
  'churned': Color(0xFFF43F5E),
  'never': Color(0xFFA1A1AA),
};
const _weekdays = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday'
];
const _monthsLong = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

/// Percent change for a KPI; null when there is nothing to compare with (same as change() in app/admin/dashboard.ts).
int? _change(Map k) {
  final v = k['value'] as num, p = k['prev'] as num;
  if (p != 0) return ((v - p) / p * 100).round();
  return v != 0 ? null : 0;
}

/// Admin panel home: the website dashboard (app/admin/page.tsx) for a date range + section shortcuts.
class AdminHome extends StatefulWidget {
  const AdminHome({super.key});
  @override
  State<AdminHome> createState() => _AdminHomeState();
}

class _AdminHomeState extends State<AdminHome> {
  String range = '7d';
  late Future<dynamic> _f = _load();
  // Segments live in the retention data (the dashboard API doesn't send them); they don't depend on the range.
  late Future<dynamic> _seg = Api.get('admin/retention');
  Future<dynamic> _load() => Api.get('admin/dashboard', {'range': range});
  void _reload() => setState(() {
        _f = _load();
        _seg = Api.get('admin/retention');
      });

  /// Opens a screen, then refreshes the numbers (something may have changed there).
  Future<void> _go(Widget screen) async {
    await push(context, screen);
    if (mounted) _reload();
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final now = DateTime.now();
    final greeting = now.hour < 12
        ? 'Good morning'
        : now.hour < 17
            ? 'Good afternoon'
            : 'Good evening';
    final first = '${app.user?['name'] ?? ''}'.split(' ').first;
    return Scaffold(
      appBar: AppBar(title: const Text('Admin panel'), actions: [
        IconButton(
            tooltip: 'Search orders, customers, products',
            onPressed: () => _go(const AdminSearch()),
            icon: const Icon(Icons.search)),
        IconButton(
            tooltip: 'Refresh',
            onPressed: _reload,
            icon: const Icon(Icons.refresh)),
      ]),
      body: RefreshIndicator(
        onRefresh: () async {
          _reload();
          await _f.catchError((_) => null);
        },
        child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
            children: [
              Text(first.isEmpty ? greeting : '$greeting, $first',
                  style: t.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
              Text(
                  '${_weekdays[now.weekday - 1]}, ${now.day} ${_monthsLong[now.month - 1]}',
                  style: t.bodyMedium?.copyWith(color: cs.onSurfaceVariant)),
              const SizedBox(height: 14),
              SegmentedButton<String>(
                showSelectedIcon: false,
                segments: [
                  for (final (k, label) in _ranges)
                    ButtonSegment(value: k, label: Text(label)),
                ],
                selected: {range},
                onSelectionChanged: (v) {
                  range = v.first;
                  _reload();
                },
              ),
              const SizedBox(height: 14),
              Loader(
                future: _f,
                onRetry: _reload,
                skeleton: const _DashSkeleton(),
                builder: (d) => _Top(d, range: range, go: _go),
              ),
              const SizedBox(height: 4),
              _Sections(go: _go),
              const SizedBox(height: 4),
              FutureBuilder<dynamic>(
                future: _f,
                initialData: Api.initialOf(_f),
                builder: (_, s) => s.hasData
                    ? _Details(s.data,
                        range: range, segments: _seg, go: _go, onChanged: _reload)
                    : const SizedBox.shrink(),
              ),
            ]),
      ),
    );
  }
}

String _rangeLabel(String r) => _ranges.firstWhere((x) => x.$1 == r).$2;

// ------------------------------------------------------------ Setup, KPIs, work queue

class _Top extends StatelessWidget {
  final dynamic d;
  final String range;
  final Future<void> Function(Widget) go;
  const _Top(this.d, {required this.range, required this.go});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final k = d['kpis'], todo = d['todo'];
    final vs = range == 'today'
        ? 'vs yesterday'
        : 'vs previous ${_rangeLabel(range).toLowerCase()}';
    final setup = (d['setup'] as List).cast<Map>();
    final setupDone = setup.where((x) => x['done'] == true).length;

    final queue = <(IconData, String, String, num, Widget, {bool money})>[
      (Icons.inventory_2_outlined, 'Orders to pack', 'New orders waiting',
          todo['toPack'], const AdminOrders(initial: 'placed'), money: false),
      (Icons.local_shipping_outlined, 'Ready to ship', 'Packed, assign a rider',
          todo['toShip'], const AdminOrders(initial: 'packed'), money: false),
      (Icons.route_outlined, 'In transit', 'Shipped or out for delivery',
          todo['inTransit'], const AdminOrders(initial: 'shipped'), money: false),
      (Icons.assignment_return_outlined, 'Returns to review',
          'Approve or reject', todo['returns'],
          const AdminOrders(initial: 'returns'), money: false),
      (Icons.support_agent, 'Open support tickets',
          'Customers waiting for a reply', todo['tickets'],
          const AdminSupport(), money: false),
      (Icons.inventory_outlined, 'Stock alerts',
          '${todo['outOfStock']} sold out · ${todo['lowStock']} running low',
          (todo['outOfStock'] as num) + (todo['lowStock'] as num),
          AdminProducts(status: (todo['outOfStock'] as num) > 0 ? 'out' : 'low'),
          money: false),
      (Icons.shopping_bag_outlined, 'Abandoned bags',
          'Worth ${rupee(todo['bagsValue'])} · send a reminder', todo['bags'],
          const AdminRetention(), money: false),
      (Icons.payments_outlined, 'Cash on delivery to collect',
          'Pending COD on open orders', todo['codToCollect'],
          const AdminOrders(), money: true),
    ];
    // Same count as the website header: things the admin has to act on.
    final pending = [
      todo['toPack'],
      todo['toShip'],
      todo['returns'],
      todo['tickets'],
      (todo['outOfStock'] as num) + (todo['lowStock'] as num),
      todo['bags']
    ].where((n) => (n as num) > 0).length;

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (setupDone < setup.length)
        Section(
          title: 'Finish setting up your store',
          trailing: Text('$setupDone of ${setup.length} done',
              style: t.labelMedium?.copyWith(color: cs.onSurfaceVariant)),
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: LinearProgressIndicator(
                  value: setupDone / setup.length, minHeight: 8),
            ),
            const SizedBox(height: 6),
            for (final x in setup)
              ListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                leading: Icon(
                    x['done'] == true
                        ? Icons.check_circle
                        : Icons.radio_button_unchecked,
                    color: x['done'] == true ? _green : cs.outline),
                title: Text('${x['label']}',
                    style: x['done'] == true
                        ? TextStyle(
                            color: cs.onSurfaceVariant,
                            decoration: TextDecoration.lineThrough)
                        : const TextStyle(fontWeight: FontWeight.w600)),
                trailing: x['done'] == true || _setupScreen(x['href']) == null
                    ? null
                    : const Icon(Icons.chevron_right),
                onTap: x['done'] == true || _setupScreen(x['href']) == null
                    ? null
                    : () => go(_setupScreen(x['href'])!),
              ),
          ],
        ),
      GridView.count(
        crossAxisCount: 2,
        shrinkWrap: true,
        physics: const NeverScrollableScrollPhysics(),
        mainAxisSpacing: 8,
        crossAxisSpacing: 8,
        childAspectRatio: 1.45,
        children: [
          _KpiCard('Revenue', rupee(k['revenue']['value']), Icons.currency_rupee,
              _green, k['revenue'], vs),
          _KpiCard('Orders', '${k['orders']['value']}',
              Icons.shopping_cart_outlined, _sky, k['orders'], vs),
          _KpiCard('Avg. order value', rupee(k['aov']['value']),
              Icons.receipt_outlined, const Color(0xFF7C3AED), k['aov'], vs),
          _KpiCard('New customers', '${k['newCustomers']['value']}',
              Icons.person_add_alt, _amber, k['newCustomers'], vs),
        ],
      ),
      const SizedBox(height: 12),
      Section(
        title: 'Needs your attention',
        trailing: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(pending > 0 ? Icons.warning_amber_rounded : Icons.check_circle,
              size: 18, color: pending > 0 ? _amber : _green),
          const SizedBox(width: 4),
          Text(pending > 0 ? '$pending to do' : 'All caught up',
              style: t.labelMedium),
        ]),
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
        children: [
          for (final q in queue)
            _QueueTile(
                icon: q.$1,
                label: q.$2,
                hint: q.$3,
                n: q.$4,
                money: q.money,
                onTap: () => go(q.$5)),
        ],
      ),
    ]);
  }

  /// Website setup-checklist hrefs → app screens (null for the storefront link).
  static Widget? _setupScreen(dynamic href) => switch ('$href') {
        '/admin/products/new' => const AdminProductEditor(id: 'new'),
        '/admin/branding' => const AdminBranding(),
        '/admin/banners' => const AdminBanners(),
        '/admin/marketing' => const AdminOffers(),
        '/admin/crm' => const AdminCrm(),
        _ => null,
      };
}

class _KpiCard extends StatelessWidget {
  final String label, value, vs;
  final IconData icon;
  final Color color;
  final Map delta;
  const _KpiCard(
      this.label, this.value, this.icon, this.color, this.delta, this.vs);

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final pct = _change(delta);
    final Widget trend;
    if (pct == 0) {
      trend = Text('No change $vs',
          style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant),
          maxLines: 1,
          overflow: TextOverflow.ellipsis);
    } else if (pct == null) {
      trend = Text('New $vs',
          style: t.labelSmall
              ?.copyWith(color: _green, fontWeight: FontWeight.w600),
          maxLines: 1,
          overflow: TextOverflow.ellipsis);
    } else {
      final up = pct > 0, c = up ? _green : _red;
      trend = Row(children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
          decoration: BoxDecoration(
              color: c.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(20)),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Icon(up ? Icons.arrow_upward : Icons.arrow_downward,
                size: 12, color: c),
            Text('${pct.abs()}%',
                style: TextStyle(
                    color: c, fontSize: 11, fontWeight: FontWeight.w700)),
          ]),
        ),
        const SizedBox(width: 4),
        Expanded(
            child: Text(vs,
                style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant),
                maxLines: 1,
                overflow: TextOverflow.ellipsis)),
      ]);
    }
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(
                child: Text(label.toUpperCase(),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: t.labelSmall?.copyWith(
                        color: cs.onSurfaceVariant,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.5))),
            CircleAvatar(
                radius: 14,
                backgroundColor: color.withValues(alpha: 0.14),
                child: Icon(icon, size: 16, color: color)),
          ]),
          const Spacer(),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(value,
                style: t.headlineSmall?.copyWith(
                    fontFamily: t.bodyMedium?.fontFamily,
                    fontWeight: FontWeight.w800)),
          ),
          const SizedBox(height: 4),
          trend,
        ]),
      ),
    );
  }
}

class _QueueTile extends StatelessWidget {
  final IconData icon;
  final String label, hint;
  final num n;
  final bool money;
  final VoidCallback onTap;
  const _QueueTile(
      {required this.icon,
      required this.label,
      required this.hint,
      required this.n,
      required this.money,
      required this.onTap});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final on = n > 0;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Material(
        color: on ? _amber.withValues(alpha: 0.08) : Colors.transparent,
        shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
            side: BorderSide(
                color: on ? _amber.withValues(alpha: 0.35) : cs.outlineVariant)),
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(10),
            child: Row(children: [
              CircleAvatar(
                radius: 18,
                backgroundColor: on ? _amber : cs.surfaceContainerHighest,
                child: Icon(icon,
                    size: 19, color: on ? Colors.white : cs.onSurfaceVariant),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(label, style: t.titleSmall),
                      Text(on ? hint : 'Nothing pending',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: t.labelSmall
                              ?.copyWith(color: cs.onSurfaceVariant)),
                    ]),
              ),
              const SizedBox(width: 8),
              Text(money ? rupee(n) : '$n',
                  style: t.titleLarge?.copyWith(
                      fontWeight: FontWeight.w800,
                      color: on ? null : cs.outline)),
            ]),
          ),
        ),
      ),
    );
  }
}

// ------------------------------------------------------------ Section shortcuts

class _Sections extends StatelessWidget {
  final Future<void> Function(Widget) go;
  const _Sections({required this.go});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final sections = <(IconData, String, Widget)>[
      (Icons.receipt_long_outlined, 'Orders', const AdminOrders()),
      (Icons.checkroom_outlined, 'Products', const AdminProducts()),
      (Icons.people_outline, 'Customers', const AdminCustomers()),
      (Icons.support_agent, 'Support', const AdminSupport()),
      (Icons.star_outline_rounded, 'Reviews', const AdminReviews()),
      (Icons.local_offer_outlined, 'Marketing', const AdminOffers()),
      (Icons.loyalty_outlined, 'Retention', const AdminRetention()),
      (Icons.workspace_premium_outlined, 'Membership', const AdminMembership()),
      (Icons.insights_outlined, 'Analytics', const AdminAnalytics()),
      (Icons.forum_outlined, 'CRM', const AdminCrm()),
      (Icons.campaign_outlined, 'Social media', const AdminSocial()),
      (Icons.delivery_dining_outlined, 'Riders', const AdminRiders()),
      (Icons.category_outlined, 'Categories', const AdminCategories()),
      (Icons.view_carousel_outlined, 'Banners', const AdminBanners()),
      (Icons.palette_outlined, 'Branding', const AdminBranding()),
      (Icons.storage_outlined, 'Database', const AdminDatabase()),
    ];
    return Section(
      title: 'Manage your store',
      padding: const EdgeInsets.fromLTRB(8, 16, 8, 8),
      children: [
        GridView.count(
          crossAxisCount: 4,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          childAspectRatio: 0.92,
          children: [
            for (final s in sections)
              InkWell(
                borderRadius: BorderRadius.circular(14),
                onTap: () => go(s.$3),
                child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Container(
                        width: 46,
                        height: 46,
                        decoration: BoxDecoration(
                            color: cs.primaryContainer,
                            borderRadius: BorderRadius.circular(14)),
                        child: Icon(s.$1, color: cs.onPrimaryContainer),
                      ),
                      const SizedBox(height: 6),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 2),
                        child: Text(s.$2,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            textAlign: TextAlign.center,
                            style: t.labelSmall
                                ?.copyWith(fontWeight: FontWeight.w600)),
                      ),
                    ]),
              ),
          ],
        ),
      ],
    );
  }
}

// ------------------------------------------------------------ Charts and lists

class _Details extends StatelessWidget {
  final dynamic d;
  final String range;
  final Future<dynamic> segments;
  final Future<void> Function(Widget) go;
  final VoidCallback onChanged;
  const _Details(this.d,
      {required this.range,
      required this.segments,
      required this.go,
      required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final k = d['kpis'], todo = d['todo'], c = d['customers'];
    final rl = _rangeLabel(range).toLowerCase();
    final payments = d['payments'] as List, cities = d['cities'] as List;
    final funnel = d['funnel'] as List;
    final payTotal = payments.fold<num>(0, (a, p) => a + p['revenue']);
    final cityTop = cities.fold<num>(1, (a, x) => x['revenue'] > a ? x['revenue'] : a);
    final funnelTop = funnel.fold<num>(1, (a, x) => x['n'] > a ? x['n'] : a);
    Widget more(String label, Widget screen) => TextButton(
        style: TextButton.styleFrom(
            visualDensity: VisualDensity.compact,
            padding: const EdgeInsets.symmetric(horizontal: 8)),
        onPressed: () => go(screen),
        child: Text(label));
    Widget avatar(String name, {bool gold = false}) => CircleAvatar(
        radius: 18,
        backgroundColor: gold ? const Color(0xFFFBBF24) : cs.surfaceContainerHighest,
        foregroundColor: gold ? const Color(0xFF451A03) : cs.onSurface,
        child: Text(name.isEmpty ? '?' : name[0].toUpperCase(),
            style: const TextStyle(fontWeight: FontWeight.w700)));

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      // Revenue chart
      Section(
        title: 'Revenue · ${range == 'today' ? 'today by hour' : 'last $rl'}',
        children: [
          Text(
              '${rupee(k['revenue']['value'])} · ${k['orders']['value']} orders'
              '${(d['cancelled'] as num) > 0 ? ' · ${d['cancelled']} cancelled/returned' : ''}',
              style: t.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
          const SizedBox(height: 12),
          _RevenueChart(d['buckets'] as List, range: range),
          if (k['orders']['value'] == 0)
            const _Empty('No sales in this period yet.'),
        ],
      ),

      // Pipeline + payments
      Section(
        title: 'Order pipeline',
        trailing: more('View all', const AdminOrders()),
        children: [
          for (final (icon, label, n, tab) in [
            (Icons.inventory_2_outlined, 'New · to pack', todo['toPack'], 'placed'),
            (Icons.local_shipping_outlined, 'Packed · to ship', todo['toShip'], 'packed'),
            (Icons.route_outlined, 'On the way', todo['inTransit'], 'shipped'),
            (Icons.assignment_return_outlined, 'Return requests', todo['returns'], 'returns'),
          ])
            ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              leading: Icon(icon, color: cs.onSurfaceVariant),
              title: Text(label, style: t.bodyMedium),
              trailing: Text('$n', style: t.titleMedium),
              onTap: () => go(AdminOrders(initial: tab)),
            ),
          const Divider(height: 24),
          const _Caption('How customers paid'),
          if (payments.isEmpty) const _Empty('No payments in this period.'),
          for (final p in payments)
            _BarRow(
                label: _payLabel[p['key']] ?? '${p['key']}',
                value: '${p['orders']} · ${rupee(p['revenue'])}',
                share: payTotal == 0 ? 0 : p['revenue'] / payTotal,
                color: cs.onSurface),
        ],
      ),

      // Customers + segments
      Section(
        title: 'Customers',
        trailing: more('View all', const AdminCustomers()),
        children: [
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 8,
            crossAxisSpacing: 8,
            childAspectRatio: 2.3,
            children: [
              for (final (label, value) in [
                ('Total customers', '${c['total']}'),
                ('Active this week', '${c['activeNow']}'),
                ('Buyers · $rl', '${c['buyers']} (${c['returning']} returning)'),
                ('Repeat purchase rate', '${c['repeatRate']}%'),
              ])
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                      color: cs.surfaceContainerHighest.withValues(alpha: 0.5),
                      borderRadius: BorderRadius.circular(12)),
                  child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text(label,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: t.labelSmall
                                ?.copyWith(color: cs.onSurfaceVariant)),
                        const SizedBox(height: 2),
                        FittedBox(
                            fit: BoxFit.scaleDown,
                            alignment: Alignment.centerLeft,
                            child: Text(value, style: t.titleSmall)),
                      ]),
                ),
            ],
          ),
          FutureBuilder<dynamic>(
            future: segments,
            initialData: Api.initialOf(segments),
            builder: (_, s) {
              final segs = s.data is Map ? s.data['segments'] as List? : null;
              if (segs == null) return const SizedBox.shrink();
              return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const SizedBox(height: 16),
                    const _Caption('Segments'),
                    for (final g in segs)
                      _BarRow(
                          label: '${g['label']}',
                          value: '${g['count']}',
                          share: (g['share'] as num).toDouble(),
                          color: _segmentTone[g['id']] ?? cs.primary),
                  ]);
            },
          ),
        ],
      ),

      Section(
        title: 'Top customers',
        trailing: more('Win-back offers', const AdminRetention()),
        children: [
          if ((c['top'] as List).isEmpty)
            const _Empty('Your best customers will show here after the first order.'),
          for (final (i, x) in (c['top'] as List).indexed)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: avatar('${x['name']}', gold: i == 0),
              title: Text('${x['name']}',
                  maxLines: 1, overflow: TextOverflow.ellipsis),
              subtitle: Text(
                  '${x['orders']} order${x['orders'] == 1 ? '' : 's'} · last ${fmtDate(x['last'])}'),
              trailing: Text(rupee(x['spend']), style: t.titleSmall),
              onTap: () => go(AdminCustomer(id: '${x['id']}')),
            ),
        ],
      ),

      Section(
        title: 'New sign-ups',
        trailing: Text('${c['new']} in $rl',
            style: t.labelMedium?.copyWith(color: cs.onSurfaceVariant)),
        children: [
          if ((c['recent'] as List).isEmpty)
            const _Empty('No customers have signed up yet.'),
          for (final x in c['recent'] as List)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: avatar('${x['name']}'),
              title: Text('${x['name']}',
                  maxLines: 1, overflow: TextOverflow.ellipsis),
              subtitle: Text(
                  '${x['contact']}'.isEmpty ? 'No contact' : '${x['contact']}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis),
              trailing: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(fmtDate(x['createdAt']), style: t.labelSmall),
                    Text(
                        x['orders'] > 0
                            ? '${x['orders']} order${x['orders'] == 1 ? '' : 's'}'
                            : 'No order yet',
                        style: t.labelSmall?.copyWith(
                            fontWeight: FontWeight.w600,
                            color: x['orders'] > 0 ? _green : cs.onSurfaceVariant)),
                  ]),
              onTap: () => go(AdminCustomer(id: '${x['id']}')),
            ),
        ],
      ),

      Section(
        title: 'Shopping funnel',
        trailing: more('Analytics', const AdminAnalytics()),
        children: [
          for (final (i, f) in funnel.indexed)
            _BarRow(
                label: '${f['label']}',
                value: i > 0 && (funnel[i - 1]['n'] as num) > 0
                    ? '${f['n']}  (${((f['n'] / funnel[i - 1]['n']) * 100).round().clamp(0, 100)}%)'
                    : '${f['n']}',
                share: f['n'] / funnelTop,
                color: cs.primary),
          Text('Each % is the share that moved on from the step above it.',
              style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant)),
        ],
      ),

      Section(title: 'Top cities', children: [
        if (cities.isEmpty) const _Empty('No orders in this period.'),
        for (final x in cities)
          _BarRow(
              label: '${x['key']}',
              value: '${x['orders']} · ${rupee(x['revenue'])}',
              share: x['revenue'] / cityTop,
              color: _sky),
      ]),

      Section(
        title: 'Best sellers',
        trailing: more('View all', const AdminProducts()),
        children: [
          if ((d['topProducts'] as List).isEmpty)
            const _Empty('Nothing sold in this period.'),
          for (final p in d['topProducts'] as List)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: SizedBox(
                      width: 40, height: 50, child: NetImg(p['image']))),
              title: Text('${p['name']}',
                  maxLines: 1, overflow: TextOverflow.ellipsis),
              subtitle: Text('${p['qty']} sold'),
              trailing: Text(rupee(p['revenue']), style: t.titleSmall),
              onTap: () => go(AdminProductEditor(id: '${p['id']}')),
            ),
        ],
      ),

      Section(
        title: 'Quick restock',
        trailing: (d['low'] as List).isEmpty
            ? null
            : Pill('${(d['low'] as List).length}', _amber),
        children: [
          Text('Saving a restock also alerts customers waiting for it.',
              style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant)),
          if ((d['low'] as List).isEmpty)
            const _Empty('All variants are well stocked.'),
          for (final v in d['low'] as List)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: SizedBox(
                      width: 40, height: 50, child: NetImg(v['image']))),
              title: Text('${v['name']}',
                  maxLines: 1, overflow: TextOverflow.ellipsis),
              subtitle: Text(
                  '${v['color']} · ${v['size']} · ${v['stock'] == 0 ? 'sold out' : '${v['stock']} left'}',
                  style: TextStyle(
                      color: v['stock'] == 0 ? _red : _amber,
                      fontWeight: FontWeight.w600)),
              trailing: FilledButton.tonal(
                onPressed: () async {
                  final n = await askText(
                      context, 'Restock ${v['size']} / ${v['color']}',
                      label: 'New stock',
                      initial: '${v['stock']}',
                      number: true);
                  if (n == null || int.tryParse(n) == null || !context.mounted) {
                    return;
                  }
                  if (await act(
                      context,
                      () => Api.post('admin/updateStock',
                          [v['productId'], v['sku'], int.parse(n)]),
                      'Stock updated')) onChanged();
                },
                child: const Text('Restock'),
              ),
            ),
        ],
      ),

      Section(
        title: 'Recent orders',
        trailing: more('View all', const AdminOrders()),
        children: [
          if ((d['recent'] as List).isEmpty)
            const _Empty('Orders will appear here as soon as customers start buying.'),
          for (final o in d['recent'] as List)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text('${o['ref']} · ${rupee(o['totals']['total'])}',
                  style: t.titleSmall),
              subtitle: Text(
                  '${o['customer']} · ${o['address']?['city'] ?? ''}\n'
                  '${_payLabel[o['payment']['method']] ?? o['payment']['method']} ${o['payment']['status']} · ${fmtDateTime(o['createdAt'])}'),
              isThreeLine: true,
              trailing: Pill('${o['statusLabel']}', statusColor(o['status'])),
              onTap: () => go(AdminOrderDetail(order: o)),
            ),
        ],
      ),
    ]);
  }
}

/// Bars from the dashboard buckets (hours for today, days up to 30 days, weeks for 90 days). Tap a bar for details.
class _RevenueChart extends StatelessWidget {
  final List buckets;
  final String range;
  const _RevenueChart(this.buckets, {required this.range});

  String _label(dynamic ms, {bool long = false}) {
    final d = DateTime.fromMillisecondsSinceEpoch((ms as num).toInt());
    if (range == 'today') {
      final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
      return '$h${d.hour < 12 ? 'am' : 'pm'}';
    }
    if (long || range == '90d') {
      return '${d.day} ${_monthsLong[d.month - 1].substring(0, 3)}';
    }
    return '${d.day}';
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final peak = buckets.fold<num>(1, (m, b) => b['revenue'] > m ? b['revenue'] : m);
    final every = (buckets.length / 6).ceil(); // at most ~6 axis labels on a phone
    final gap = buckets.length > 20 ? 1.0 : 3.0;
    return Column(children: [
      SizedBox(
        height: 150,
        child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          for (final b in buckets)
            Expanded(
              child: Tooltip(
                triggerMode: TooltipTriggerMode.tap,
                message:
                    '${_label(b['from'], long: true)} · ${rupee(b['revenue'])} · ${b['orders']} order${b['orders'] == 1 ? '' : 's'}',
                child: Container(
                  margin: EdgeInsets.symmetric(horizontal: gap / 2),
                  height: 150 * ((b['revenue'] as num) / peak).clamp(0.02, 1.0),
                  decoration: BoxDecoration(
                    borderRadius:
                        const BorderRadius.vertical(top: Radius.circular(4)),
                    color: (b['revenue'] as num) > 0
                        ? null
                        : cs.surfaceContainerHighest,
                    gradient: (b['revenue'] as num) > 0
                        ? LinearGradient(
                            begin: Alignment.bottomCenter,
                            end: Alignment.topCenter,
                            colors: [
                                cs.primary,
                                cs.primary.withValues(alpha: 0.65)
                              ])
                        : null,
                  ),
                ),
              ),
            ),
        ]),
      ),
      const SizedBox(height: 6),
      Row(children: [
        for (final (i, b) in buckets.indexed)
          Expanded(
            child: Text(i % every == 0 ? _label(b['from']) : '',
                maxLines: 1,
                softWrap: false,
                overflow: TextOverflow.visible,
                style: t.labelSmall?.copyWith(
                    fontSize: 10, color: cs.onSurfaceVariant)),
          ),
      ]),
    ]);
  }
}

/// Label + value + proportional bar: one list style for payments, cities, segments and the funnel.
class _BarRow extends StatelessWidget {
  final String label, value;
  final num share;
  final Color color;
  const _BarRow(
      {required this.label,
      required this.value,
      required this.share,
      required this.color});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final s = share.toDouble();
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(
              child: Text(label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: t.bodyMedium)),
          const SizedBox(width: 8),
          Text(value,
              style: t.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
        ]),
        const SizedBox(height: 6),
        ClipRRect(
          borderRadius: BorderRadius.circular(4),
          child: LinearProgressIndicator(
            value: s <= 0 ? 0 : s.clamp(0.03, 1.0),
            minHeight: 6,
            color: color,
            backgroundColor: cs.surfaceContainerHighest,
          ),
        ),
      ]),
    );
  }
}

class _Caption extends StatelessWidget {
  final String text;
  const _Caption(this.text);
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Text(text.toUpperCase(),
            style: Theme.of(context).textTheme.labelSmall?.copyWith(
                color: Theme.of(context).colorScheme.onSurfaceVariant,
                fontWeight: FontWeight.w700,
                letterSpacing: 0.6)),
      );
}

class _Empty extends StatelessWidget {
  final String text;
  const _Empty(this.text);
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 16),
        child: Center(
          child: Text(text,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: Theme.of(context).colorScheme.onSurfaceVariant)),
        ),
      );
}

/// Placeholder shaped like the KPI tiles and the work queue while the first numbers load.
class _DashSkeleton extends StatelessWidget {
  const _DashSkeleton();
  @override
  Widget build(BuildContext context) => Shimmer(
        child: Column(children: [
          for (var r = 0; r < 2; r++)
            const Padding(
              padding: EdgeInsets.only(bottom: 8),
              child: Row(children: [
                Expanded(child: Bone(height: 110, radius: 14)),
                SizedBox(width: 8),
                Expanded(child: Bone(height: 110, radius: 14)),
              ]),
            ),
          const SizedBox(height: 4),
          for (var i = 0; i < 5; i++)
            const Padding(
              padding: EdgeInsets.only(bottom: 8),
              child: Bone(height: 58, radius: 14),
            ),
        ]),
      );
}
