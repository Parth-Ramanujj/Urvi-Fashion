import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../widgets.dart';
import 'common.dart';
import 'retention.dart' show jsonCopy, kpiRows, numField, textField;

/// Paid membership plans and members (website Admin → Membership).
class AdminMembership extends StatefulWidget {
  const AdminMembership({super.key});
  @override
  State<AdminMembership> createState() => _AdminMembershipState();
}

class _AdminMembershipState extends State<AdminMembership> {
  late Future<dynamic> _f = Api.get('admin/membership');
  void _reload() => setState(() { _f = Api.get('admin/membership'); });

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Membership')),
        body: RefreshIndicator(
          onRefresh: () async => _reload(),
          child: Loader(
            future: _f,
            onRetry: _reload,
            builder: (d) {
              final t = Theme.of(context).textTheme;
              final plans = d['plans'] as List, members = d['members'] as List;
              final byPlan = (d['activeByPlan'] as List)
                  .map((p) => '${p['name']}: ${p['n']}')
                  .join(' · ');
              return ListView(padding: const EdgeInsets.all(16), children: [
                kpiRows([
                  Kpi(Icons.group_outlined, 'Active members',
                      '${d['activeCount']}',
                      sub: byPlan.isEmpty ? 'No plans' : byPlan),
                  Kpi(Icons.currency_rupee, 'Revenue · all time',
                      rupee(d['revenue']),
                      sub: '${d['purchases']} purchases'),
                  Kpi(Icons.workspace_premium_outlined, 'Revenue · 30 days',
                      rupee(d['revenue30']),
                      sub: '${d['purchases30']} purchases'),
                  Kpi(Icons.repeat, 'Renewals', '${d['renewals']}',
                      sub: 'members who bought more than once'),
                ]),
                const SizedBox(height: 4),
                Section(
                  title: 'Plans & perks',
                  trailing: TextButton.icon(
                    onPressed: () async {
                      if (await push<bool>(
                              context,
                              _PlansEditor(
                                  d['enabled'] == true, jsonCopy(plans), [
                                for (final id in d['sold'] as List) '$id'
                              ])) ==
                          true) _reload();
                    },
                    icon: const Icon(Icons.edit_outlined),
                    label: const Text('Edit'),
                  ),
                  children: [
                    Text(
                        d['enabled'] == true
                            ? 'Program is on'
                            : 'Program is off — the membership page is hidden',
                        style: t.bodySmall),
                    if (plans.isEmpty)
                      Text('No plans yet.', style: t.bodySmall),
                    for (final p in plans)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: Icon(Icons.workspace_premium,
                            color: hexColorOf('${p['color']}')),
                        title: Text(
                            '${p['name']} · ${rupee(p['price'])} / ${p['days']} days'),
                        subtitle: Text(
                            '${p['discountPct']}% off · ${p['coinMultiplier']}× coins${p['freeDelivery'] == true ? ' · free delivery' : ''}'
                            '${'${p['tagline'] ?? ''}'.isEmpty ? '' : '\n${p['tagline']}'}'),
                        trailing: p['active'] == true
                            ? const Pill('Active', Color(0xFF15803D))
                            : const Pill('Inactive', Colors.grey),
                      ),
                  ],
                ),
                Section(title: 'Members (${members.length})', children: [
                  if (members.isEmpty)
                    Text('No members yet.', style: t.bodySmall),
                  for (final m in members)
                    Opacity(
                      opacity: m['active'] == true ? 1 : 0.6,
                      child: ListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Row(children: [
                          Flexible(
                              child: Text('${m['name']}',
                                  overflow: TextOverflow.ellipsis)),
                          const SizedBox(width: 6),
                          Pill('${m['planName']}',
                              hexColorOf('${m['planColor']}')),
                        ]),
                        subtitle: Text('${m['contact']}\n'
                            '${fmtDate(m['since'])} → ${fmtDate(m['expiresAt'])} · '
                            '${m['active'] == true ? '${m['daysLeft']} days left' : 'Expired'} · paid ${rupee(m['paid'])}'),
                        isThreeLine: true,
                        trailing: PopupMenuButton<String>(
                          onSelected: (v) async {
                            if (v == 'extend') {
                              if (await act(
                                  context,
                                  () => Api.post(
                                      'admin/extendMembership', [m['id'], 30]),
                                  'Extended by 30 days')) _reload();
                            } else if (await confirm(
                                    context, 'End this membership now?') &&
                                context.mounted &&
                                await act(
                                    context,
                                    () => Api.post(
                                        'admin/cancelMembership', [m['id']]),
                                    'Membership cancelled')) {
                              _reload();
                            }
                          },
                          itemBuilder: (_) => [
                            const PopupMenuItem(
                                value: 'extend', child: Text('+30 days')),
                            if (m['active'] == true)
                              const PopupMenuItem(
                                  value: 'cancel',
                                  child: Text('Cancel membership')),
                          ],
                        ),
                      ),
                    ),
                ]),
              ]);
            },
          ),
        ),
      );
}

class _PlansEditor extends StatefulWidget {
  final bool enabled;
  final List plans;
  final List<String> sold;
  const _PlansEditor(this.enabled, this.plans, this.sold);
  @override
  State<_PlansEditor> createState() => _PlansEditorState();
}

class _PlansEditorState extends State<_PlansEditor> {
  late bool enabled = widget.enabled;
  late final List plans = widget.plans;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Plans & perks')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Section(children: [
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Membership program',
                style: TextStyle(fontWeight: FontWeight.w600)),
            value: enabled,
            onChanged: (v) => setState(() => enabled = v),
          ),
          Text(
              'When off, the membership page is hidden and existing members lose perks until it\'s back on.',
              style: t.bodySmall),
        ]),
        for (final p in plans)
          KeyedSubtree(
            key: ObjectKey(p),
            child: Section(children: [
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(p['active'] == true ? 'Active' : 'Inactive',
                    style: const TextStyle(fontWeight: FontWeight.w600)),
                value: p['active'] == true,
                onChanged: (v) => setState(() => p['active'] = v),
              ),
              textField(p, 'name', 'Plan name'),
              textField(p, 'tagline', 'Tagline'),
              Row(children: [
                Expanded(child: numField(p, 'price', 'Price ₹')),
                const SizedBox(width: 8),
                Expanded(child: numField(p, 'days', 'Days')),
              ]),
              Row(children: [
                Expanded(child: numField(p, 'discountPct', 'Member % off')),
                const SizedBox(width: 8),
                Expanded(
                    child: numField(p, 'coinMultiplier', 'Coin ×', dec: true)),
              ]),
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                title: const Text(
                    'Free delivery on every order (standard & express)'),
                value: p['freeDelivery'] == true,
                onChanged: (v) => setState(() => p['freeDelivery'] = v == true),
              ),
              ColorPick(
                  value: '${p['color']}',
                  onChanged: (v) => setState(() => p['color'] = v)),
              const SizedBox(height: 8),
              if (widget.sold.contains(p['id']))
                Text(
                    'Has members — deactivate instead of removing. Price changes apply to new purchases only.',
                    style: t.bodySmall)
              else
                Align(
                  alignment: Alignment.centerRight,
                  child: TextButton.icon(
                    onPressed: () => setState(() => plans.remove(p)),
                    icon: const Icon(Icons.delete_outline),
                    label: const Text('Remove'),
                  ),
                ),
            ]),
          ),
        Row(children: [
          Expanded(
            child: OutlinedButton.icon(
              onPressed: plans.length >= 6
                  ? null
                  : () => setState(() => plans.add({
                        'id': '',
                        'name': 'New plan',
                        'price': 199,
                        'days': 90,
                        'discountPct': 5,
                        'freeDelivery': true,
                        'coinMultiplier': 1.5,
                        'color': '#0ea5e9',
                        'active': false,
                        'tagline': ''
                      })),
              icon: const Icon(Icons.add),
              label: const Text('Add plan'),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: FilledButton(
              onPressed: () async {
                if (await act(
                        context,
                        () =>
                            Api.post('admin/saveMembership', [enabled, plans]),
                        'Membership saved') &&
                    context.mounted) Navigator.pop(context, true);
              },
              child: const Text('Save membership'),
            ),
          ),
        ]),
      ]),
    );
  }
}
