import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api.dart';
import '../state.dart' show rupee;
import '../widgets.dart';
import 'common.dart';
import 'crm.dart' show AdminCrm;

part 'social_whatsapp_overview.dart';
part 'social_whatsapp_offers.dart';
part 'social_whatsapp_contacts.dart';
part 'social_whatsapp_templates.dart';
part 'social_whatsapp_status.dart';
part 'social_whatsapp_settings.dart';

/// Social media → WhatsApp (website app/admin/social/WhatsAppPanels.tsx): overview, offers, contacts,
/// templates, Status planner and settings. Inbox, leads and automations stay in the CRM screen.
class WhatsAppTab extends StatelessWidget {
  const WhatsAppTab({super.key, required this.hub, required this.crm, required this.reload});

  /// GET admin/social (app/admin/social/data.ts HubData) and GET admin/crm (app/admin/crm/data.ts).
  final Map hub;
  final Map crm;
  final VoidCallback reload;

  static const _tabs = [
    (Icons.dashboard_outlined, 'Overview'),
    (Icons.campaign_outlined, 'Offers'),
    (Icons.people_outline, 'Contacts'),
    (Icons.description_outlined, 'Templates'),
    (Icons.calendar_month_outlined, 'Status'),
    (Icons.settings_outlined, 'Settings'),
  ];

  @override
  Widget build(BuildContext context) {
    final w = _Wa(hub, crm);
    return DefaultTabController(
      length: _tabs.length,
      child: Builder(builder: (context) {
        final alerts = w.alerts;
        return Column(children: [
          TabBar(
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            tabs: [
              for (final (i, t) in _tabs.indexed)
                Tab(
                  icon: i == 3 && alerts > 0
                      ? Badge(label: Text('$alerts'), child: Icon(t.$1))
                      : Icon(t.$1),
                  text: t.$2,
                  iconMargin: const EdgeInsets.only(bottom: 2),
                ),
            ],
          ),
          Expanded(
            child: TabBarView(children: [
              _Overview(w, reload),
              _Offers(w, reload),
              _Contacts(w, reload),
              _Templates(w, reload),
              _Status(w, reload),
              _Settings(w, reload),
            ]),
          ),
        ]);
      }),
    );
  }
}

/// Typed-ish view over the two JSON maps, so every tab reads the same fields the same way.
class _Wa {
  final Map hub, crm;
  _Wa(this.hub, this.crm);
  Map get wa => _m(hub['wa']);
  Map get settings => _m(wa['settings']);
  Map get agent => _m(hub['agent']);
  List get consents => _l(wa['consents']);
  List get templates => _l(crm['templates']);
  Map get crmSettings => _m(crm['settings']);
  bool get configured => _m(crmSettings['whatsapp'])['configured'] == true;
  bool get ai => hub['ai'] == true;
  bool get telegram => hub['telegram'] == true;
  String get brand => _s(wa['brand']);
  String get link => _s(wa['link']);
  String get quality => _s(settings['quality']);
  bool get badQuality => quality == 'YELLOW' || quality == 'RED';
  int get alerts => _m(settings['templateAlerts']).length;
  bool get paused => hub['envPaused'] == true || agent['paused'] == true;
  bool get practice => agent['dryRun'] == true;
  int get optedIn => consents.where((c) => c['marketing'] == true && c['optedOutAt'] == null).length;
  int intOf(String k) => (settings[k] is num) ? (settings[k] as num).toInt() : 0;
}

// ---- shared helpers (used by the social_whatsapp_*.dart parts) ----

List _l(dynamic v) => v is List ? v : const [];
Map _m(dynamic v) => v is Map ? v : const {};
String _s(dynamic v) => v == null ? '' : '$v';
String _n(dynamic v) => v is num ? rupee(v).substring(1) : '—';

String _ago(dynamic ms) {
  if (ms is! num) return '—';
  final m = DateTime.now().difference(DateTime.fromMillisecondsSinceEpoch(ms.toInt())).inMinutes;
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

/// Today's date in India (yyyy-mm-dd), the day the server plans Status posts for.
String _todayIst() => DateTime.now().toUtc().add(const Duration(minutes: 330)).toIso8601String().substring(0, 10);

Future<void> _copy(BuildContext context, String text, String what) async {
  await Clipboard.setData(ClipboardData(text: text));
  if (context.mounted) toast(context, '$what copied');
}

Future<void> _share(String text) => SharePlus.instance.share(ShareParams(text: text));

Future<void> _open(BuildContext context, String url) async {
  if (!await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication) && context.mounted) {
    toast(context, 'Could not open the link');
  }
}

void _goTab(BuildContext context, int i) => DefaultTabController.of(context).animateTo(i);

/// Opens the CRM screen (inbox, leads, automations live there), optionally on a tab:
/// 'inbox' (filtered to WhatsApp) or 'leads'.
void _openCrm(BuildContext context, [String tab = 'home']) =>
    push(context, AdminCrm(initialTab: tab, channel: 'whatsapp'));

/// Which button is working, so only that button spins. Calls go through [act] (toasts + no double submit).
mixin _Busy<T extends StatefulWidget> on State<T> {
  String _busy = '';
  bool busy(String k) => _busy == k;
  bool get working => _busy.isNotEmpty;

  /// Returns the action's data (or true when it returned nothing); null when it failed.
  Future<dynamic> run(String key, String fn, List args, {String? ok}) async {
    if (working) return null;
    setState(() => _busy = key);
    dynamic r;
    final good = await act(context, () async => r = await Api.post('admin/$fn', args), ok);
    if (mounted) setState(() => _busy = '');
    return good ? (r ?? true) : null;
  }
}

/// Scrollable page with pull-to-refresh.
Widget _page(VoidCallback reload, List<Widget> children) => RefreshIndicator(
      onRefresh: () async => reload(),
      child: ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 32), children: children),
    );

/// One coloured line telling the user the state they are in and what to do.
class _Note extends StatelessWidget {
  final String text;
  final Color color;
  final IconData icon;
  final Widget? action;
  const _Note.warn(this.text, {this.action})
      : color = _amber,
        icon = Icons.warning_amber_rounded;
  const _Note.error(this.text, {this.action})
      : color = _red,
        icon = Icons.error_outline;
  const _Note.ok(this.text)
      : action = null,
        color = _green,
        icon = Icons.check_circle_outline;

  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.fromLTRB(12, 10, 8, 10),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.09),
          borderRadius: BorderRadius.circular(14),
        ),
        child: Row(children: [
          Icon(icon, size: 20, color: color),
          const SizedBox(width: 10),
          Expanded(child: Text(text, style: const TextStyle(fontSize: 13, height: 1.35))),
          if (action != null) ...[const SizedBox(width: 4), action!],
        ]),
      );
}

/// Centered empty state with an icon and an optional button.
class _Empty extends StatelessWidget {
  final IconData icon;
  final String title, text;
  final Widget? action;
  const _Empty(this.icon, this.title, this.text, {this.action});
  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme, t = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 28, horizontal: 16),
      child: Column(children: [
        CircleAvatar(
          radius: 28,
          backgroundColor: cs.primaryContainer,
          child: Icon(icon, color: cs.onPrimaryContainer),
        ),
        const SizedBox(height: 12),
        Text(title, style: t.titleMedium, textAlign: TextAlign.center),
        const SizedBox(height: 4),
        Text(text,
            style: t.bodySmall?.copyWith(color: cs.onSurfaceVariant), textAlign: TextAlign.center),
        if (action != null) ...[const SizedBox(height: 12), action!],
      ]),
    );
  }
}

/// Button that shows a spinner while its action runs.
Widget _btn(String label, IconData? icon, VoidCallback? onPressed,
    {bool busy = false, bool filled = false, String? busyLabel}) {
  final child = Text(busy ? (busyLabel ?? label) : label);
  final ic = busy
      ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
      : (icon == null ? null : Icon(icon, size: 18));
  final press = busy ? null : onPressed;
  if (filled) {
    return ic == null
        ? FilledButton(onPressed: press, child: child)
        : FilledButton.icon(onPressed: press, icon: ic, label: child);
  }
  return ic == null
      ? OutlinedButton(onPressed: press, child: child)
      : OutlinedButton.icon(onPressed: press, icon: ic, label: child);
}

/// Small grey caption.
Widget _hint(BuildContext context, String text, {Color? color}) => Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Text(text,
          style: Theme.of(context)
              .textTheme
              .bodySmall
              ?.copyWith(color: color ?? Theme.of(context).colorScheme.onSurfaceVariant)),
    );

/// Number tile: big value over a small label.
class _Stat extends StatelessWidget {
  final String label, value;
  final Color? color;
  const _Stat(this.label, this.value, {this.color});
  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: (color ?? cs.onSurface).withValues(alpha: 0.05),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: color)),
        const SizedBox(height: 2),
        Text(label, style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant)),
      ]),
    );
  }
}

/// Tiles laid out [cols] per row.
Widget _grid(List<Widget> tiles, {int cols = 2}) => Column(children: [
      for (var i = 0; i < tiles.length; i += cols)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              for (var j = i; j < i + cols; j++) ...[
                if (j > i) const SizedBox(width: 8),
                Expanded(child: j < tiles.length ? tiles[j] : const SizedBox()),
              ],
            ]),
          ),
        ),
    ]);

/// "Save / Unsaved changes / Undo" bar for forms.
Widget _saveBar(BuildContext context,
        {required bool dirty, required bool busy, required VoidCallback onSave, required VoidCallback onUndo}) =>
    Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Row(children: [
        _btn('Save', Icons.save_outlined, dirty ? onSave : null, busy: busy, filled: true, busyLabel: 'Saving…'),
        const SizedBox(width: 12),
        if (dirty) ...[
          const Pill('Unsaved changes', _amber),
          TextButton(onPressed: busy ? null : onUndo, child: const Text('Undo')),
        ] else ...[
          const Icon(Icons.check_circle, size: 16, color: _green),
          const SizedBox(width: 4),
          Text('All saved', style: Theme.of(context).textTheme.bodySmall),
        ],
      ]),
    );

/// Labelled dropdown over value → label pairs.
Widget _drop<T>(String label, T value, Map<T, String> options, ValueChanged<T> onChanged) => Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: DropdownButtonFormField<T>(
        key: ValueKey('$label$value'),
        initialValue: options.containsKey(value) ? value : null,
        isExpanded: true,
        decoration: InputDecoration(labelText: label),
        items: [
          for (final e in options.entries)
            DropdownMenuItem(value: e.key, child: Text(e.value, overflow: TextOverflow.ellipsis)),
        ],
        onChanged: (v) => v == null ? null : onChanged(v),
      ),
    );
