import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../widgets.dart';
import 'common.dart';

// Mirrors the website's Admin → Analytics. All counting happens on the server (app/admin/analytics/data.ts);
// every filter change is a new request.

const _ranges = [
  ['24h', 'Last 24h'],
  ['7d', '7 Days'],
  ['30d', '30 Days'],
  ['all', 'All Time'],
];

Color _groupColor(String? g, String? kind) => kind == 'login_failed' ||
        kind == 'order_cancel'
    ? const Color(0xFFDC2626)
    : switch (g) {
        'auth' => const Color(0xFF4F46E5),
        'browse' => const Color(0xFF0284C7),
        'bag' => const Color(0xFF059669),
        'orders' => const Color(0xFF7C3AED),
        _ => Colors.grey,
      };

String _ago(dynamic ms) {
  final s = DateTime.now()
      .difference(DateTime.fromMillisecondsSinceEpoch((ms as num).toInt()))
      .inSeconds;
  if (s < 60) return 'just now';
  if (s < 3600) return '${s ~/ 60}m ago';
  if (s < 86400) return '${s ~/ 3600}h ago';
  return '${s ~/ 86400}d ago';
}

String _pct(num a, num b) => b == 0 ? '—' : '${(a / b * 100).round()}%';

class AdminAnalytics extends StatefulWidget {
  const AdminAnalytics({super.key});
  @override
  State<AdminAnalytics> createState() => _AdminAnalyticsState();
}

class _AdminAnalyticsState extends State<AdminAnalytics> {
  String range = '7d', group = 'all', q = '', user = '', userName = '';
  late Future<dynamic> _f = _load();
  Future<dynamic> _load() => Api.get('admin/analytics',
      {'range': range, 'group': group, 'q': q, 'user': user});
  void _reload() => setState(() { _f = _load(); });

  void _pickUser(String key, String name) {
    final same = user == key;
    user = same ? '' : key;
    userName = same ? '' : name;
    _reload();
  }

  Widget _chips(List<List<String>> items, String selected,
      ValueChanged<String> onPick) {
    final cs = Theme.of(context).colorScheme;
    return SizedBox(
      height: 48,
      child: ListView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          children: [
            for (final x in items)
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(
                  label: Text(x[1]),
                  selected: selected == x[0],
                  labelStyle: TextStyle(
                      color: selected == x[0] ? cs.surface : cs.onSurface,
                      fontWeight: FontWeight.w600),
                  onSelected: (_) => onPick(x[0]),
                ),
              ),
          ]),
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: const Text('Live analytics'),
          actions: [
            IconButton(onPressed: _reload, icon: const Icon(Icons.refresh))
          ],
          bottom: PreferredSize(
            preferredSize: const Size.fromHeight(52),
            child: _chips(_ranges, range, (k) {
              range = k;
              _reload();
            }),
          ),
        ),
        body: RefreshIndicator(
          onRefresh: () async => _reload(),
          child: Loader(
            future: _f,
            onRetry: _reload,
            builder: (d) => ListView(
                padding: const EdgeInsets.all(16),
                children: _body(context, d)),
          ),
        ),
      );

  List<Widget> _body(BuildContext context, dynamic d) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final failed = d['failedLogins'] as num;
    final funnel = d['funnel'] as List;
    final maxFunnel =
        funnel.fold<num>(1, (m, f) => (f['count'] as num) > m ? f['count'] : m);
    final users = d['users'] as List, products = d['topProducts'] as List;
    final searches = d['topSearches'] as List, pages = d['topPages'] as List;
    final feed = d['feed'] as List;
    Widget kpiRow(Widget a, Widget b) => Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Row(children: [
            Expanded(child: a),
            const SizedBox(width: 8),
            Expanded(child: b)
          ]),
        );
    Widget empty(String s) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Text(s, style: TextStyle(color: cs.onSurfaceVariant)));

    return [
      if (failed > 0)
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Align(
              alignment: Alignment.centerLeft,
              child: Pill(
                  '$failed failed login attempt${failed > 1 ? 's' : ''}',
                  const Color(0xFFDC2626))),
        ),
      kpiRow(
        Kpi(Icons.login, 'Logins', '${d['logins']}', sub: '$failed failed'),
        Kpi(Icons.person_add_alt, 'New signups', '${d['signups']}',
            sub: '${d['activeUsers']} active users'),
      ),
      kpiRow(
        Kpi(Icons.visibility_outlined, 'Page views', '${d['pageViews']}',
            sub: '${d['productViews']} product views'),
        Kpi(Icons.shopping_bag_outlined, 'Added to bag', '${d['carts']}',
            sub: d['productViews'] == 0
                ? '—'
                : '${_pct(d['carts'], d['productViews'])} view → bag'),
      ),
      kpiRow(
        Kpi(Icons.shopping_cart_outlined, 'Orders placed',
            '${d['ordersCount']}',
            sub: rupee(d['revenue'])),
        Kpi(Icons.trending_up, 'Total events', '${d['totalEvents']}',
            sub: '${d['checkouts']} checkouts started'),
      ),
      const SizedBox(height: 4),
      Section(title: 'Shopping funnel', children: [
        for (final f in funnel) ...[
          Row(children: [
            Expanded(child: Text('${f['label']}')),
            Text('${f['count']}',
                style: const TextStyle(fontWeight: FontWeight.w700)),
          ]),
          const SizedBox(height: 4),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
                value: (f['count'] as num) / maxFunnel, minHeight: 8),
          ),
          const SizedBox(height: 10),
        ],
      ]),
      Section(title: 'User journeys', children: [
        Text('Tap a user to filter the activity feed to their timeline.',
            style: t.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
        if (users.isEmpty) empty('No user activity in this time range yet.'),
        for (final u in users)
          ListTile(
            contentPadding: EdgeInsets.zero,
            dense: true,
            selected: user == u['key'],
            leading: Icon(user == u['key']
                ? Icons.filter_alt
                : Icons.person_outline),
            title: Text('${u['name']}',
                style: const TextStyle(fontWeight: FontWeight.w600)),
            subtitle: Text(
                'Logins ${u['logins']} · Views ${u['views']} · Bag ${u['carts']} · Orders ${u['orders']}'),
            trailing: Text(_ago(u['lastAt']), style: t.labelSmall),
            onTap: () => _pickUser('${u['key']}', '${u['name']}'),
          ),
      ]),
      Section(title: 'Product interest', children: [
        if (products.isEmpty)
          empty('No product activity recorded in this period.'),
        for (final p in products)
          ListTile(
            contentPadding: EdgeInsets.zero,
            dense: true,
            title: Text('${p['name']}',
                style: const TextStyle(fontWeight: FontWeight.w600)),
            subtitle: Text(
                'Views ${p['views']} · Bag ${p['carts']} · Wishlist ${p['wishes']}'),
            trailing: Text(_pct(p['carts'], p['views']),
                style: t.labelLarge),
            onTap: '${p['slug']}'.isEmpty
                ? null
                : () => openProduct(context, '${p['slug']}'),
          ),
      ]),
      Section(title: 'Top searches', children: [
        if (searches.isEmpty) empty('No searches yet.'),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final s in searches) Pill('${s[0]}  ${s[1]}', cs.primary),
        ]),
      ]),
      Section(title: 'Most visited pages', children: [
        if (pages.isEmpty) empty('No page views yet.'),
        for (final p in pages)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 3),
            child: Row(children: [
              Expanded(
                  child: Text('${p[0]}',
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontFamily: 'monospace'))),
              Text('${p[1]}',
                  style: const TextStyle(fontWeight: FontWeight.w700)),
            ]),
          ),
      ]),
      Section(
        title: 'Live activity feed',
        trailing: user.isEmpty
            ? null
            : InputChip(
                label: Text('User: $userName'),
                onDeleted: () => _pickUser(user, ''),
              ),
        children: [
          TextFormField(
            initialValue: q,
            decoration: const InputDecoration(
                hintText: 'Filter by user, product, page...',
                prefixIcon: Icon(Icons.search),
                isDense: true),
            textInputAction: TextInputAction.search,
            onFieldSubmitted: (v) {
              q = v.trim();
              _reload();
            },
          ),
          const SizedBox(height: 8),
          _chips([
            for (final g in d['groups'] as List) ['${g['key']}', '${g['label']}']
          ], group, (k) {
            group = k;
            _reload();
          }),
          if (feed.isEmpty) empty('No matching activity found.'),
          for (final e in feed) _event(context, e),
        ],
      ),
    ];
  }

  Widget _event(BuildContext context, dynamic e) {
    final t = Theme.of(context).textTheme;
    final uid = '${e['userId'] ?? ''}';
    final name = '${e['userName'] ?? 'Guest'}';
    final slug = '${e['slug'] ?? ''}';
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(
          child: Wrap(
              spacing: 6,
              runSpacing: 4,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Pill('${e['label']}', _groupColor(e['group'], e['kind'])),
                GestureDetector(
                  onTap: () =>
                      _pickUser(uid.isEmpty ? 'guest:$name' : uid, name),
                  child: Text(name,
                      style: const TextStyle(fontWeight: FontWeight.w700)),
                ),
                if (e['productName'] != null)
                  GestureDetector(
                    onTap: slug.isEmpty ? null : () => openProduct(context, slug),
                    child: Text('${e['productName']}'),
                  ),
                if (e['meta'] != null)
                  Text('(${e['meta']})', style: t.bodySmall),
              ]),
        ),
        const SizedBox(width: 8),
        Text(_ago(e['at']), style: t.labelSmall),
      ]),
    );
  }
}
