import 'dart:convert';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';

import '../api.dart';
import '../state.dart';
import '../widgets.dart';
import 'common.dart';
import 'people.dart' show AdminCustomer;

part 'crm_customers.dart';
part 'crm_inbox.dart';
part 'crm_automation.dart';
part 'crm_social.dart';
part 'crm_ads.dart';
part 'crm_settings.dart';

/// CRM & WhatsApp (website Admin → CRM): leads, one inbox, automations, social, Meta ads and integration settings.
class AdminCrm extends StatefulWidget {
  const AdminCrm({super.key});
  @override
  State<AdminCrm> createState() => _AdminCrmState();
}

class _AdminCrmState extends State<AdminCrm> {
  late Future<dynamic> _f = Api.get('admin/crm');
  void _reload() => setState(() { _f = Api.get('admin/crm'); });

  static const _tabs = [
    (Icons.dashboard_outlined, 'Overview'),
    (Icons.people_outline, 'Leads & Customers'),
    (Icons.chat_outlined, 'One Inbox'),
    (Icons.bolt_outlined, 'Automations'),
    (Icons.camera_alt_outlined, 'Social & AI Studio'),
    (Icons.campaign_outlined, 'Ads'),
    (Icons.settings_outlined, 'Settings'),
  ];

  @override
  Widget build(BuildContext context) => DefaultTabController(
        length: _tabs.length,
        child: Scaffold(
          appBar: AppBar(
            title: const Text('CRM & WhatsApp'),
            actions: [
              IconButton(onPressed: _reload, icon: const Icon(Icons.refresh))
            ],
            bottom: TabBar(
              isScrollable: true,
              tabAlignment: TabAlignment.start,
              tabs: [
                for (final (icon, label) in _tabs)
                  Tab(
                      child: Row(mainAxisSize: MainAxisSize.min, children: [
                    Icon(icon, size: 18),
                    const SizedBox(width: 6),
                    Text(label),
                  ])),
              ],
            ),
          ),
          body: Loader(
            future: _f,
            onRetry: _reload,
            builder: (d) {
              final errors = _l(d['errors']);
              return Column(children: [
                if (errors.isNotEmpty)
                  Card(
                    color: const Color(0xFFFFFBEB),
                    margin: const EdgeInsets.fromLTRB(12, 8, 12, 0),
                    child: ExpansionTile(
                      dense: true,
                      leading: const Icon(Icons.warning_amber_rounded,
                          color: Color(0xFFD97706)),
                      title: const Text('Some live data could not be loaded',
                          style: TextStyle(fontSize: 13)),
                      childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                      expandedCrossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        for (final e in errors.take(6))
                          Text('• $e', style: const TextStyle(fontSize: 12)),
                      ],
                    ),
                  ),
                Expanded(
                  child: TabBarView(children: [
                    _Overview(d, _reload),
                    _Customers(d, _reload),
                    _Inbox(d, _reload),
                    _Automations(d, _reload),
                    _Social(d, _reload),
                    _Ads(d, _reload),
                    _Settings(d, _reload,
                        key: ValueKey(d['settings']?['updatedAt'])),
                  ]),
                ),
              ]);
            },
          ),
        ),
      );
}

// ---- shared helpers (used by the crm_*.dart parts) ----

List _l(dynamic v) => v is List ? v : const [];
Map _m(dynamic v) => v is Map ? v : const {};
String _s(dynamic v) => v == null ? '' : '$v';

/// Number with Indian grouping, a non-empty string as-is, else "—".
String _show(dynamic v) => v is num
    ? rupee(v).substring(1)
    : (v is String && v.isNotEmpty ? v : '—');

String _ago(dynamic ms) {
  if (ms is! num) return '—';
  final m =
      DateTime.now().difference(DateTime.fromMillisecondsSinceEpoch(ms.toInt())).inMinutes;
  return m < 1
      ? 'just now'
      : m < 60
          ? '${m}m ago'
          : m < 1440
              ? '${m ~/ 60}h ago'
              : '${m ~/ 1440}d ago';
}

const _green = Color(0xFF15803D),
    _amber = Color(0xFFD97706),
    _red = Color(0xFFDC2626),
    _grey = Color(0xFF71717A);

Color _msgColor(String? s) => switch (s) {
      'sent' => _green,
      'failed' => _red,
      'queued' || 'sending' => _amber,
      _ => _grey,
    };

/// Calls an admin action, toasts [msg] (a String, or a function of the result) and reloads the CRM data.
Future<bool> _run(
    BuildContext context, String fn, List args, VoidCallback reload,
    [Object? msg]) async {
  dynamic r;
  final ok = await act(context, () async => r = await Api.post('admin/$fn', args));
  if (!ok) return false;
  if (msg != null && context.mounted) {
    toast(context, msg is String Function(dynamic) ? msg(r) : '$msg');
  }
  reload();
  return true;
}

/// Bottom-sheet form. [body] is rebuilt on every `set`; the submit button is enabled while [canSubmit] is true.
Future<bool> _sheet(BuildContext context, String title, String submit,
        List<Widget> Function(StateSetter set) body,
        {String? help, bool Function()? canSubmit}) async =>
    await showModalBottomSheet<bool>(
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
                Text(title, style: Theme.of(s).textTheme.titleLarge),
                if (help != null) ...[
                  const SizedBox(height: 4),
                  Text(help, style: Theme.of(s).textTheme.bodySmall),
                ],
                const SizedBox(height: 12),
                ...body(set),
                FilledButton(
                    onPressed: canSubmit == null || canSubmit()
                        ? () => Navigator.pop(s, true)
                        : null,
                    child: Text(submit)),
              ],
            ),
          ),
        ),
      ),
    ) ==
    true;

/// Labelled dropdown over value → label pairs.
Widget _drop(String label, String value, Map<String, String> options,
        ValueChanged<String> onChanged) =>
    Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: DropdownButtonFormField<String>(
        key: ValueKey('$label$value'),
        initialValue: options.containsKey(value) ? value : null,
        isExpanded: true,
        decoration: InputDecoration(labelText: label),
        items: [
          for (final e in options.entries)
            DropdownMenuItem(
                value: e.key,
                child: Text(e.value, overflow: TextOverflow.ellipsis)),
        ],
        onChanged: (v) => v == null ? null : onChanged(v),
      ),
    );

Widget _check(String label, bool value, ValueChanged<bool> onChanged) =>
    CheckboxListTile(
      contentPadding: EdgeInsets.zero,
      dense: true,
      controlAffinity: ListTileControlAffinity.leading,
      value: value,
      onChanged: (v) => onChanged(v == true),
      title: Text(label),
    );

Widget _page(VoidCallback reload, List<Widget> children) => RefreshIndicator(
      onRefresh: () async => reload(),
      child: ListView(padding: const EdgeInsets.all(16), children: children),
    );

Widget _empty(BuildContext context, String text) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Text(text, style: Theme.of(context).textTheme.bodySmall),
    );

/// Two KPI tiles per row.
Widget _kpiGrid(List<Widget> tiles) => Column(children: [
      for (var i = 0; i < tiles.length; i += 2)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Expanded(child: tiles[i]),
              const SizedBox(width: 8),
              Expanded(
                  child: i + 1 < tiles.length ? tiles[i + 1] : const SizedBox()),
            ]),
          ),
        ),
    ]);

const _segments = {
  'new': 'New',
  'active': 'Active',
  'vip': 'VIP',
  'at_risk': 'At risk',
  'churned': 'Churned',
  'never': 'Never ordered',
};

// ---- Overview ----

class _Overview extends StatelessWidget {
  final dynamic d;
  final VoidCallback reload;
  const _Overview(this.d, this.reload);

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final settings = _m(d['settings']);
    final wa = _m(settings['whatsapp']);
    final messages = _l(d['messages']);
    final customers = _l(d['customers']);
    final sessions = _l(d['sessions']);
    final webhooks = _l(d['webhooks']);
    final meta = _m(d['meta']);
    final out = messages.where((m) => m['direction'] == 'out');
    final since = DateTime.now().millisecondsSinceEpoch - 30 * 86400000;
    final sent30 = out
        .where((m) => m['status'] == 'sent' && (m['createdAt'] ?? 0) >= since)
        .length;
    final queued =
        out.where((m) => m['status'] == 'queued' || m['status'] == 'sending').length;
    final failed = out.where((m) => m['status'] == 'failed').length;
    int lead(String l) => customers.where((c) => c['leadTemp'] == l).length;
    final ready = sessions.cast<Map?>().firstWhere(
        (s) => s?['status'] == 'ready',
        orElse: () => null);
    final wallet = _m(d['wallet']);
    final metaSpend = _m(meta['insight'])['spend'];
    final configured = meta['configured'] == true;
    final sessionId = _s(wa['sessionId']);
    final settingsLine = wa['configured'] == true
        ? 'session ${sessionId.substring(0, sessionId.length < 8 ? sessionId.length : 8)}…'
        : 'add API key + session';
    void tab(int i) => DefaultTabController.of(context).animateTo(i);
    Widget quick(IconData icon, String label, VoidCallback onTap) =>
        ActionChip(avatar: Icon(icon, size: 16), label: Text(label), onPressed: onTap);

    return _page(reload, [
      _kpiGrid([
        Kpi(Icons.chat_outlined, 'WhatsApp',
            _s(ready?['status'] ?? (sessions.isEmpty ? 'not connected' : sessions.first['status'])),
            sub: ready?['phone'] != null ? '+${'${ready!['phone']}'.replaceFirst('+', '')}' : settingsLine),
        Kpi(Icons.people_outline, 'Leads (Hot / Warm / Cold)',
            '${lead('hot')} / ${lead('warm')} / ${lead('cold')}',
            sub: '${customers.length} total customers'),
        Kpi(Icons.send_outlined, 'Messages sent · 30d', '$sent30',
            sub: '$queued queued · $failed failed'),
        Kpi(Icons.camera_alt_outlined, 'Social accounts',
            '${_l(d['accounts']).length + _l(_m(settings['social'])['accounts']).length}',
            sub: '${_l(d['rules']).length} auto-reply rules'),
        Kpi(Icons.account_balance_wallet_outlined, 'Wallet',
            _show(wallet['balance'] ?? wallet['balanceInr'] ?? wallet['amount']),
            sub: 'Artha message wallet'),
        Kpi(
            Icons.campaign_outlined,
            'Meta spend',
            metaSpend != null
                ? '₹$metaSpend'
                : (configured ? '—' : 'not configured'),
            sub: configured
                ? '${_l(meta['campaigns']).length} campaigns'
                : 'Add ads credentials in Settings'),
      ]),
      const SizedBox(height: 4),
      Wrap(spacing: 8, runSpacing: 8, children: [
        quick(Icons.inventory_2_outlined, 'New Stock WhatsApp', () => tab(1)),
        quick(Icons.chat_outlined, 'One Inbox', () => tab(2)),
        quick(Icons.auto_awesome_outlined, 'AI Content & IG', () => tab(4)),
        quick(Icons.wifi_tethering, 'Test connection',
            () => _run(context, 'testArthaConnection', [], reload,
                (r) => '${r?['count']} Artha session${r?['count'] == 1 ? '' : 's'} found')),
        quick(Icons.sync, 'Sync now',
            () => _run(context, 'syncArthaNow', [], reload,
                (r) => 'Synced: ${r?['accounts']} accounts · ${r?['rules']} rules · ${r?['threads']} chats')),
        quick(Icons.webhook_outlined, 'Register webhook',
            () => _run(context, 'registerArthaWebhook', [], reload, 'Webhook registered')),
        quick(Icons.schedule, 'Run cron',
            () => _run(context, 'runCronNow', [], reload,
                (r) => 'Cron: ${r?['sent']} sent · ${r?['failed']} failed · ${r?['abandoned']} reminders queued')),
      ]),
      const SizedBox(height: 12),
      Section(title: 'Sessions', children: [
        if (sessions.isEmpty)
          _empty(context, 'No sessions loaded. Check the API key in Settings.'),
        for (final s in sessions)
          ListTile(
            contentPadding: EdgeInsets.zero,
            dense: true,
            leading: Icon(Icons.circle,
                size: 12, color: s['status'] == 'ready' ? _green : _amber),
            title: Text(_s(s['name'] ?? s['id'])),
            subtitle: Text(s['phone'] != null
                ? '+${'${s['phone']}'.replaceFirst('+', '')}'
                : _s(s['engineType'] ?? 'WhatsApp')),
            trailing: Pill(_s(s['status'] ?? 'unknown'), _grey),
          ),
      ]),
      Section(title: 'Webhooks', children: [
        if (webhooks.isEmpty)
          _empty(context,
              'No webhook registered yet. Use “Register webhook” above (needs APP_URL).'),
        for (final w in webhooks)
          ListTile(
            contentPadding: EdgeInsets.zero,
            dense: true,
            title: Text(_s(w['url']), maxLines: 1, overflow: TextOverflow.ellipsis),
            subtitle: Text(
                '${_l(w['events']).isEmpty ? 'all events' : _l(w['events']).join(', ')} · ${w['active'] == false ? 'inactive' : 'active'}'),
          ),
      ]),
      Section(
        title: 'Recent messages',
        trailing: Text(
            'Last ${messages.length < 8 ? messages.length : 8} of ${messages.length}',
            style: t.labelSmall),
        children: [
          if (messages.isEmpty)
            _empty(context,
                'No CRM messages yet. Enable an automation or send a message.'),
          for (final m in messages.take(8))
            ListTile(
              contentPadding: EdgeInsets.zero,
              dense: true,
              title: Text(_s(m['body']), maxLines: 2, overflow: TextOverflow.ellipsis),
              subtitle: Text(
                  '${m['channel']} · ${m['direction'] == 'in' ? 'from' : 'to'} ${_s(m['to'] ?? m['from']).isEmpty ? '—' : _s(m['to'] ?? m['from'])} · ${_ago(m['createdAt'])}'),
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                Pill(_s(m['status']), _msgColor(m['status'])),
                if (m['status'] == 'failed')
                  TextButton(
                      onPressed: () => _run(context, 'retryIntegrationMessage',
                          [m['id']], reload, 'Queued for retry'),
                      child: const Text('Retry')),
              ]),
            ),
        ],
      ),
    ]);
  }
}
