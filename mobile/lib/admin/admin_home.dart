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
import 'store.dart';

/// Admin panel home: section shortcuts + the website dashboard (sales, today, low stock, recent orders, top products).
class AdminHome extends StatefulWidget {
  const AdminHome({super.key});
  @override
  State<AdminHome> createState() => _AdminHomeState();
}

class _AdminHomeState extends State<AdminHome> {
  late Future<dynamic> _f = Api.get('admin/dashboard');
  void _reload() => setState(() => _f = Api.get('admin/dashboard'));

  @override
  Widget build(BuildContext context) {
    final sections = <(IconData, String, Widget)>[
      (Icons.receipt_long_outlined, 'Orders', const AdminOrders()),
      (Icons.checkroom_outlined, 'Products', const AdminProducts()),
      (Icons.category_outlined, 'Categories', const AdminCategories()),
      (Icons.view_carousel_outlined, 'Banners', const AdminBanners()),
      (Icons.people_outline, 'Customers', const AdminCustomers()),
      (Icons.local_offer_outlined, 'Marketing', const AdminOffers()),
      (Icons.loyalty_outlined, 'Retention', const AdminRetention()),
      (Icons.workspace_premium_outlined, 'Membership', const AdminMembership()),
      (Icons.insights_outlined, 'Analytics', const AdminAnalytics()),
      (Icons.storage_outlined, 'Database', const AdminDatabase()),
      (Icons.forum_outlined, 'CRM & WhatsApp', const AdminCrm()),
      (Icons.support_agent, 'Support', const AdminSupport()),
      (Icons.delivery_dining_outlined, 'Riders', const AdminRiders()),
      (Icons.palette_outlined, 'Branding', const AdminBranding()),
    ];
    return Scaffold(
      appBar: AppBar(title: const Text('Admin panel'), actions: [
        IconButton(onPressed: _reload, icon: const Icon(Icons.refresh))
      ]),
      body: RefreshIndicator(
        onRefresh: () async => _reload(),
        child: ListView(padding: const EdgeInsets.all(16), children: [
          GridView.count(
            crossAxisCount: 3,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 10,
            crossAxisSpacing: 10,
            childAspectRatio: 1.05,
            children: [
              for (final s in sections)
                Card(
                  child: InkWell(
                    borderRadius: BorderRadius.circular(14),
                    onTap: () async {
                      await push(context, s.$3);
                      _reload();
                    },
                    child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(s.$1, size: 28, color: app.primary),
                          const SizedBox(height: 8),
                          Text(s.$2,
                              style: Theme.of(context).textTheme.labelLarge),
                        ]),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 8),
          Loader(
              future: _f,
              onRetry: _reload,
              skeleton: const SizedBox(
                  height: 420, child: SkeletonList(images: false)),
              builder: (d) => _Dashboard(d, onChanged: _reload)),
        ]),
      ),
    );
  }
}

class _Dashboard extends StatelessWidget {
  final dynamic d;
  final VoidCallback onChanged;
  const _Dashboard(this.d, {required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final days = d['days'] as List;
    final maxRev = days.fold<num>(
        1, (m, x) => (x['revenue'] as num) > m ? x['revenue'] : m);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text('Today', style: t.titleMedium),
      const SizedBox(height: 8),
      Row(children: [
        Expanded(
            child: Kpi(Icons.shopping_bag_outlined, 'Orders today',
                '${d['today']['orders']}')),
        const SizedBox(width: 8),
        Expanded(
            child: Kpi(Icons.currency_rupee, 'Revenue today',
                rupee(d['today']['revenue']))),
      ]),
      const SizedBox(height: 8),
      Row(children: [
        Expanded(
          child: InkWell(
            onTap: () => push(context, const AdminOrders(initial: 'placed')),
            child: Kpi(Icons.inventory_2_outlined, 'To pack', '${d['toPack']}',
                color: const Color(0xFFD97706)),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: InkWell(
            onTap: () => push(context, const AdminOrders(initial: 'returns')),
            child: Kpi(
                Icons.undo, 'Returns to review', '${d['today']['returns']}',
                color: const Color(0xFFDC2626)),
          ),
        ),
      ]),
      const SizedBox(height: 16),
      Text('Overall', style: t.titleMedium),
      const SizedBox(height: 8),
      Row(children: [
        Expanded(
            child: Kpi(Icons.trending_up, 'Total sales', rupee(d['sales']))),
        const SizedBox(width: 8),
        Expanded(
            child:
                Kpi(Icons.receipt_outlined, 'Total orders', '${d['orders']}')),
      ]),
      const SizedBox(height: 8),
      Row(children: [
        Expanded(
            child: Kpi(Icons.people_outline, 'Active users (30d)',
                '${d['activeUsers']}',
                sub: 'of ${d['users']}')),
        const SizedBox(width: 8),
        Expanded(
          child: Kpi(
              Icons.analytics_outlined, 'Avg order value', rupee(d['aov']),
              sub: d['growth'] == null
                  ? null
                  : '${d['growth'] >= 0 ? '▲' : '▼'} ${d['growth']}% vs prev 14 days'),
        ),
      ]),
      const SizedBox(height: 12),
      Section(title: 'Revenue · last 14 days', children: [
        SizedBox(
          height: 120,
          child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
            for (final x in days)
              Expanded(
                child: Tooltip(
                  message:
                      '${fmtDate(x['day'])}: ${rupee(x['revenue'])} · ${x['orders']} orders',
                  child: Container(
                    margin: const EdgeInsets.symmetric(horizontal: 2),
                    height: 4 + 112 * (x['revenue'] as num) / maxRev,
                    decoration: BoxDecoration(
                        color: cs.primary,
                        borderRadius: BorderRadius.circular(4)),
                  ),
                ),
              ),
          ]),
        ),
        const SizedBox(height: 6),
        Row(children: [
          Text(fmtDate(days.first['day']), style: t.labelSmall),
          const Spacer(),
          Text('Today', style: t.labelSmall),
        ]),
      ]),
      if ((d['byStatus'] as List).isNotEmpty)
        Section(title: 'Orders by status', children: [
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final s in d['byStatus'] as List)
              Pill('${s['label']} · ${s['count']}', statusColor(s['status']))
          ]),
        ]),
      if ((d['lowStock'] as List).isNotEmpty)
        Section(title: 'Low stock', children: [
          for (final v in d['lowStock'] as List)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: SizedBox(
                      width: 40, height: 50, child: NetImg(v['image']))),
              title: Text('${v['name']}',
                  maxLines: 1, overflow: TextOverflow.ellipsis),
              subtitle: Text(
                  '${v['color']} · ${v['size']} · ${v['stock']} left',
                  style: TextStyle(
                      color: v['stock'] == 0 ? const Color(0xFFDC2626) : null)),
              trailing: TextButton(
                onPressed: () async {
                  final n = await askText(
                      context, 'Restock ${v['size']} / ${v['color']}',
                      label: 'New stock',
                      initial: '${v['stock']}',
                      number: true);
                  if (n == null || int.tryParse(n) == null || !context.mounted)
                    return;
                  if (await act(
                      context,
                      () => Api.post('admin/updateStock',
                          [v['productId'], v['sku'], int.parse(n)]),
                      'Stock updated')) onChanged();
                },
                child: const Text('Restock'),
              ),
            ),
        ]),
      Section(title: 'Recent orders', children: [
        for (final o in d['recent'] as List)
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text('${o['ref']} · ${rupee(o['totals']['total'])}'),
            subtitle: Text('${o['customer']} · ${fmtDateTime(o['createdAt'])}'),
            trailing: Pill('${o['statusLabel']}', statusColor(o['status'])),
            onTap: () => push(context, AdminOrderDetail(order: o)),
          ),
      ]),
      if ((d['top'] as List).isNotEmpty)
        Section(title: 'Top products', children: [
          for (final p in d['top'] as List)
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
            ),
        ]),
    ]);
  }
}
