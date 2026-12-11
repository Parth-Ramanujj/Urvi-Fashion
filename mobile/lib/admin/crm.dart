import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';

import '../api.dart';
import '../state.dart';
import '../widgets.dart';
import 'common.dart';
import 'people.dart' show AdminCustomer;
import 'social.dart' show AdminSocial;
import 'social_instagram.dart' show SocialLeads;

part 'crm_customers.dart';
part 'crm_inbox.dart';
part 'crm_automation.dart';
part 'crm_ads.dart';
part 'crm_settings.dart';

/// CRM & WhatsApp (website Admin → CRM): customers and conversations. Four simple places: Home,
/// Customers, Inbox and More (automations, ads and settings open as their own pages; posts live in Social media).
class AdminCrm extends StatefulWidget {
  /// 'home' | 'customers' | 'leads' (customers → Leads from DMs) | 'inbox' | 'more'.
  final String initialTab;
  /// Inbox channel filter: 'whatsapp' | 'instagram' | 'facebook' (null = all).
  final String? channel;
  const AdminCrm({super.key, this.initialTab = 'home', this.channel});
  @override
  State<AdminCrm> createState() => _AdminCrmState();
}

class _AdminCrmState extends State<AdminCrm> {
  late var _tab = switch (widget.initialTab) {
    'customers' || 'leads' => 1,
    'inbox' => 2,
    'more' => 3,
    _ => 0,
  };
  late Future<dynamic> _f = Api.get('admin/crm');
  void _reload() => setState(() { _f = Api.get('admin/crm'); });

  static const _titles = ['CRM & WhatsApp', 'Customers', 'Inbox', 'More'];

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: Text(_titles[_tab]),
          actions: [
            IconButton(
                tooltip: 'Refresh', onPressed: _reload, icon: const Icon(Icons.refresh))
          ],
        ),
        body: Loader(
          future: _f,
          onRetry: _reload,
          builder: (d) {
            final errors = _l(d['errors']);
            return Column(children: [
              if (errors.isNotEmpty && _tab == 0)
                Card(
                  color: const Color(0xFFFFFBEB),
                  margin: const EdgeInsets.fromLTRB(12, 8, 12, 0),
                  child: ExpansionTile(
                    dense: true,
                    leading: const Icon(Icons.warning_amber_rounded, color: _amber),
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
                child: IndexedStack(index: _tab, children: [
                  _Overview(d, _reload, (i) => setState(() => _tab = i)),
                  _Customers(d, _reload, dms: widget.initialTab == 'leads'),
                  _Inbox(d, _reload, channel: widget.channel),
                  _More(d, _reload),
                ]),
              ),
            ]);
          },
        ),
        bottomNavigationBar: NavigationBar(
          selectedIndex: _tab,
          onDestinationSelected: (i) => setState(() => _tab = i),
          destinations: const [
            NavigationDestination(
                icon: Icon(Icons.home_outlined),
                selectedIcon: Icon(Icons.home),
                label: 'Home'),
            NavigationDestination(
                icon: Icon(Icons.people_outline),
                selectedIcon: Icon(Icons.people),
                label: 'Customers'),
            NavigationDestination(
                icon: Icon(Icons.chat_bubble_outline),
                selectedIcon: Icon(Icons.chat_bubble),
                label: 'Inbox'),
            NavigationDestination(
                icon: Icon(Icons.grid_view_outlined),
                selectedIcon: Icon(Icons.grid_view),
                label: 'More'),
          ],
        ),
      );
}

/// A CRM tool on its own page. Starts from the data already loaded; reloads only itself,
/// and tells the CRM home to refresh when it closes if anything changed.
class _CrmScreen extends StatefulWidget {
  final String title;
  final dynamic d;
  final Widget Function(dynamic d, VoidCallback reload) body;
  final VoidCallback onChanged;
  const _CrmScreen(this.title, this.d, this.body, this.onChanged);
  @override
  State<_CrmScreen> createState() => _CrmScreenState();
}

class _CrmScreenState extends State<_CrmScreen> {
  late Future<dynamic> _f = Future.value(widget.d);
  void _reload() {
    widget.onChanged();
    setState(() { _f = Api.get('admin/crm'); });
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.title)),
        body: Loader(
            future: _f, initial: widget.d, onRetry: _reload, builder: (d) => widget.body(d, _reload)),
      );
}

typedef _Tool = (IconData, String, String, Widget Function(dynamic, VoidCallback));

final List<_Tool> _tools = [
  (Icons.bolt_outlined, 'Automations', 'Order updates, cart reminders and keyword auto-replies',
      (d, r) => _Automations(d, r)),
  (Icons.campaign_outlined, 'Meta Ads', 'Spend, clicks and paused campaigns',
      (d, r) => _Ads(d, r)),
  (Icons.settings_outlined, 'Settings & connection', 'Connect WhatsApp, Instagram, Facebook and webhook',
      (d, r) => _Settings(d, r, key: ValueKey(d['settings']?['updatedAt']))),
];

void _openTool(BuildContext context, _Tool tool, dynamic d, VoidCallback reload) {
  var changed = false;
  push(context, _CrmScreen(tool.$2, d, tool.$4, () => changed = true))
      .then((_) { if (changed) reload(); });
}

class _More extends StatelessWidget {
  final dynamic d;
  final VoidCallback reload;
  const _More(this.d, this.reload);
  @override
  Widget build(BuildContext context) => ListView(
        padding: const EdgeInsets.all(16),
        children: [
          for (final tool in _tools)
            Card(
              margin: const EdgeInsets.only(bottom: 10),
              child: ListTile(
                contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                leading: _IconBubble(tool.$1, Theme.of(context).colorScheme.primary),
                title: Text(tool.$2),
                subtitle: Text(tool.$3),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => _openTool(context, tool, d, reload),
              ),
            ),
          Card(
            margin: const EdgeInsets.only(bottom: 10),
            child: ListTile(
              contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
              leading: _IconBubble(Icons.auto_awesome_outlined, Theme.of(context).colorScheme.primary),
              title: const Text('Social media'),
              subtitle: const Text('Posts, comments and AI agents for Instagram, Facebook, WhatsApp, YouTube'),
              trailing: const Icon(Icons.open_in_new),
              onTap: () => push(context, const AdminSocial()),
            ),
          ),
        ],
      );
}

class _IconBubble extends StatelessWidget {
  final IconData icon;
  final Color color;
  const _IconBubble(this.icon, this.color);
  @override
  Widget build(BuildContext context) => CircleAvatar(
        radius: 20,
        backgroundColor: color.withValues(alpha: 0.12),
        child: Icon(icon, size: 20, color: color),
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
  // Slow calls (Meta checks, campaigns) show "please wait" so a tap never feels ignored.
  final slow = Timer(const Duration(milliseconds: 900), () {
    if (context.mounted) toast(context, 'Working on it… please wait');
  });
  final ok = await act(context, () async => r = await Api.post('admin/$fn', args));
  slow.cancel();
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

/// Optional approved WhatsApp template for a message form (Meta needs one outside the 24-hour window).
class _Tpl {
  final List templates;
  String key; // "name|language", '' = plain text
  final TextEditingController params;
  _Tpl(dynamic d, [Map? init])
      : templates = _l(d['templates']),
        key = _s(init?['templateName']).isEmpty ? '' : '${init!['templateName']}|${_s(init['templateLang'])}',
        params = TextEditingController(text: _s(init?['templateParams']));

  Map? get _t => templates.cast<Map?>()
      .firstWhere((t) => '${t?['name']}|${t?['language']}' == key, orElse: () => null);

  Map<String, String> get payload => _t == null
      ? {}
      : {'templateName': _s(_t!['name']), 'templateLang': _s(_t!['language']), 'templateParams': params.text.trim()};

  List<Widget> fields(BuildContext context, StateSetter set) => [
        if (templates.isEmpty)
          _empty(context, 'No approved templates — create one in WhatsApp Manager.')
        else
          _drop('Approved template', _t == null ? '' : key, {
            '': 'None (plain text)',
            for (final t in templates) '${t['name']}|${t['language']}': '${t['name']} · ${t['language']}',
          }, (v) => set(() => key = v)),
        if (_t != null) ...[
          Text(_s(_t!['body']), style: Theme.of(context).textTheme.bodySmall),
          const SizedBox(height: 8),
          AdminField(params, 'Template values',
              help: 'Comma-separated, in order of {{1}}, {{2}}… e.g. {{first}}, {{orderRef}}'),
        ],
        _empty(context, "Needed when the customer hasn't messaged you in 24 hours (Meta rule)."),
      ];
}

const _segments = {
  'new': 'New',
  'active': 'Active',
  'vip': 'VIP',
  'at_risk': 'At risk',
  'churned': 'Churned',
  'never': 'Never ordered',
};

// ---- Home ----

class _Overview extends StatelessWidget {
  final dynamic d;
  final VoidCallback reload;
  final ValueChanged<int> goTo;
  const _Overview(this.d, this.reload, this.goTo);

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final messages = _l(d['messages']);
    final customers = _l(d['customers']);
    final wa = _m(_m(d['settings'])['whatsapp']);
    final ready = wa['configured'] == true;
    final out = messages.where((m) => m['direction'] == 'out');
    final since = DateTime.now().millisecondsSinceEpoch - 30 * 86400000;
    final sent30 = out
        .where((m) => m['status'] == 'sent' && (m['createdAt'] ?? 0) >= since)
        .length;
    final queued =
        out.where((m) => m['status'] == 'queued' || m['status'] == 'sending').length;
    final failed = out.where((m) => m['status'] == 'failed').length;
    int lead(String l) => customers.where((c) => c['leadTemp'] == l).length;
    final optedIn = customers.where((c) => c['whatsappOptIn'] == true).length;
    final settingsTool = _tools.last;

    Widget action(IconData icon, String label, Color color, VoidCallback onTap) => Card(
          margin: EdgeInsets.zero,
          child: InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: onTap,
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Row(children: [
                _IconBubble(icon, color),
                const SizedBox(width: 10),
                Expanded(child: Text(label, style: t.titleSmall)),
              ]),
            ),
          ),
        );

    return _page(reload, [
      Card(
        margin: const EdgeInsets.only(bottom: 12),
        color: (ready ? _green : _amber).withValues(alpha: 0.08),
        child: ListTile(
          leading: Icon(ready ? Icons.check_circle : Icons.error_outline,
              color: ready ? _green : _amber),
          title: Text(ready ? 'WhatsApp connected' : 'WhatsApp not connected'),
          subtitle: Text(ready ? _show(wa['displayPhone']) : 'Tap to connect'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => _openTool(context, settingsTool, d, reload),
        ),
      ),
      _kpiGrid([
        Kpi(Icons.local_fire_department_outlined, 'Hot leads', '${lead('hot')}',
            sub: '${lead('warm')} warm · ${lead('cold')} cold', color: _leadColor['hot']),
        Kpi(Icons.people_outline, 'Customers', '${customers.length}',
            sub: '$optedIn on WhatsApp'),
        Kpi(Icons.send_outlined, 'Sent · 30 days', '$sent30',
            sub: queued > 0 ? '$queued waiting to send' : 'nothing waiting', color: _green),
        Kpi(Icons.error_outline, 'Failed', '$failed',
            sub: failed > 0 ? 'retry below' : 'all good', color: failed > 0 ? _red : _grey),
      ]),
      const SizedBox(height: 8),
      Text('What do you want to do?', style: t.titleMedium),
      const SizedBox(height: 10),
      _kpiGrid([
        action(Icons.send, 'Send WhatsApp', _green, () => _sendMenu(context, d, reload)),
        action(Icons.chat_bubble_outline, 'Reply to chats', const Color(0xFF2563EB), () => goTo(2)),
        action(Icons.people_outline, 'Find a customer', _amber, () => goTo(1)),
        action(Icons.auto_awesome_outlined, 'Create a post', const Color(0xFFDB2777),
            () => push(context, const AdminSocial())),
      ]),
      const SizedBox(height: 4),
      Section(
        title: 'Recent messages',
        children: [
          if (messages.isEmpty)
            _empty(context, 'No messages yet. Send one or turn on an automation.'),
          for (final m in messages.take(5))
            ListTile(
              contentPadding: EdgeInsets.zero,
              dense: true,
              title: Text(_s(m['body']), maxLines: 1, overflow: TextOverflow.ellipsis),
              subtitle: Text(
                  '${m['direction'] == 'in' ? 'From' : 'To'} ${_s(m['to'] ?? m['from']).isEmpty ? '—' : _s(m['to'] ?? m['from'])} · ${_ago(m['createdAt'])}'),
              trailing: m['status'] == 'failed'
                  ? TextButton(
                      onPressed: () => _run(context, 'retryIntegrationMessage',
                          [m['id']], reload, 'Queued for retry'),
                      child: const Text('Retry'))
                  : Pill(_s(m['status']), _msgColor(m['status'])),
            ),
        ],
      ),
    ]);
  }
}
