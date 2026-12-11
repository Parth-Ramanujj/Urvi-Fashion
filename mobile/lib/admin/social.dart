import 'dart:async';

import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart' show rupee;
import '../widgets.dart';
import 'common.dart';
import 'crm.dart' show AdminCrm;
import 'social_instagram.dart';
import 'social_whatsapp.dart';
import 'social_youtube.dart';

// Website Admin → Social media (app/admin/social): one section per account. Pick the platform on top,
// then work inside its own tabs. Data: GET admin/social (HubData) + GET admin/crm (CrmData).

List socList(dynamic v) => v is List ? v : const [];
Map socMap(dynamic v) => v is Map ? v : const {};
String socStr(dynamic v) => v == null ? '' : '$v';
num socNum(dynamic v) => v is num ? v : 0;

/// "12,345" with Indian grouping, "—" when Meta has no number.
String socFmt(dynamic v) => v is num ? rupee(v).substring(1) : '—';

String socAgo(dynamic ms) {
  if (ms is! num) return '—';
  final m = DateTime.now()
      .difference(DateTime.fromMillisecondsSinceEpoch(ms.toInt()))
      .inMinutes;
  return m < 1
      ? 'just now'
      : m < 60
          ? '${m}m ago'
          : m < 1440
              ? '${m ~/ 60}h ago'
              : '${m ~/ 1440}d ago';
}

const socGreen = Color(0xFF15803D),
    socAmber = Color(0xFFD97706),
    socRed = Color(0xFFDC2626),
    socGrey = Color(0xFF71717A),
    socSky = Color(0xFF0284C7),
    socViolet = Color(0xFF7C3AED);

/// Calls `admin/<fn>`, says "Working on it… please wait" when it is slow, toasts [msg] (text, or a function of
/// the result), hands the result to [done] and reloads. True when it worked.
Future<bool> socRun(BuildContext context, String fn, List args,
    {Future<void> Function()? reload,
    Object? msg,
    void Function(dynamic r)? done}) async {
  dynamic r;
  final slow = Timer(const Duration(milliseconds: 900), () {
    if (context.mounted) toast(context, 'Working on it… please wait');
  });
  final ok =
      await act(context, () async => r = await Api.post('admin/$fn', args));
  slow.cancel();
  if (!ok) return false;
  if (msg != null && context.mounted) {
    toast(context, msg is String Function(dynamic) ? msg(r) : '$msg');
  }
  done?.call(r);
  reload?.call();
  return true;
}

/// Pull-to-refresh list page used by every tab.
Widget socPage(Future<void> Function() reload, List<Widget> children) =>
    RefreshIndicator(
      onRefresh: reload,
      child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
          children: children),
    );

/// Friendly empty state: icon, title, one line of help.
class SocEmpty extends StatelessWidget {
  final IconData icon;
  final String title, text;
  final Widget? action;
  const SocEmpty(this.icon, this.title, this.text, {super.key, this.action});
  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme, t = Theme.of(context).textTheme;
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 28),
        child: Column(children: [
          CircleAvatar(
              radius: 26,
              backgroundColor: cs.primary.withValues(alpha: .1),
              child: Icon(icon, color: cs.primary)),
          const SizedBox(height: 12),
          Text(title, style: t.titleSmall, textAlign: TextAlign.center),
          const SizedBox(height: 4),
          Text(text,
              style: t.bodySmall?.copyWith(color: cs.onSurfaceVariant),
              textAlign: TextAlign.center),
          if (action != null) ...[const SizedBox(height: 12), action!],
        ]),
      ),
    );
  }
}

/// Small grey help line under a heading.
Widget socHelp(BuildContext context, String text) => Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Text(text,
          style: Theme.of(context).textTheme.bodySmall?.copyWith(
              color: Theme.of(context).colorScheme.onSurfaceVariant)),
    );

/// Section heading with optional help and trailing action (outside a card).
class SocHeading extends StatelessWidget {
  final String title;
  final String? help;
  final Widget? trailing;
  const SocHeading(this.title, {super.key, this.help, this.trailing});
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 8, bottom: 8),
        child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Expanded(
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: Theme.of(context).textTheme.titleMedium),
              if (help != null) ...[
                const SizedBox(height: 2),
                Text(help!,
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: Theme.of(context).colorScheme.onSurfaceVariant)),
              ],
            ]),
          ),
          if (trailing != null) ...[const SizedBox(width: 8), trailing!],
        ]),
      );
}

/// Rounded brand mark (Material has no brand logos; colours follow each brand).
class SocialBrandIcon extends StatelessWidget {
  final String id;
  final double size;
  const SocialBrandIcon(this.id, {super.key, this.size = 36});
  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(size / 4),
          color: switch (id) {
            'facebook' => const Color(0xFF1877F2),
            'whatsapp' => const Color(0xFF25D366),
            'youtube' => const Color(0xFFFF0000),
            _ => null,
          },
          gradient: id == 'instagram'
              ? const LinearGradient(
                  begin: Alignment.bottomLeft,
                  end: Alignment.topRight,
                  colors: [
                      Color(0xFFFDC468),
                      Color(0xFFFD5949),
                      Color(0xFFD6249F),
                      Color(0xFF285AEB)
                    ])
              : null,
        ),
        child: Icon(
            switch (id) {
              'facebook' => Icons.facebook,
              'whatsapp' => Icons.chat_rounded,
              'youtube' => Icons.play_arrow_rounded,
              _ => Icons.camera_alt_outlined,
            },
            color: Colors.white,
            size: size * .58),
      );
}

const socPlatformNames = {
  'instagram': 'Instagram',
  'facebook': 'Facebook',
  'whatsapp': 'WhatsApp',
  'youtube': 'YouTube'
};

class AdminSocial extends StatefulWidget {
  const AdminSocial({super.key});
  @override
  State<AdminSocial> createState() => _AdminSocialState();
}

class _AdminSocialState extends State<AdminSocial> {
  String _p = 'instagram';
  late Future<List> _f = _load();

  Future<List> _load() =>
      Future.wait([Api.get('admin/social'), Api.get('admin/crm')]);

  /// Keeps showing the current data while the fresh copy loads; finishes when it has arrived.
  Future<void> _reload() {
    final f = _load();
    setState(() => _f = f);
    return f.then((_) {}, onError: (_) {});
  }

  @override
  Widget build(BuildContext context) {
    final h = Api.cached('admin/social'), c = Api.cached('admin/crm');
    return Scaffold(
      appBar: AppBar(title: const Text('Social media'), actions: [
        IconButton(
            tooltip: 'Refresh',
            onPressed: _reload,
            icon: const Icon(Icons.refresh)),
      ]),
      body: Loader<List>(
        future: _f,
        initial: h != null && c != null ? [h, c] : null,
        onRetry: _reload,
        skeleton: const SkeletonList(images: false),
        builder: (d) => _body(socMap(d[0]), socMap(d[1])),
      ),
    );
  }

  Widget _body(Map hub, Map crm) {
    final s = socMap(crm['settings']),
        so = socMap(s['social']),
        wa = socMap(s['whatsapp']),
        yt = socMap(hub['yt']);
    final ig = socStr(so['igUsername']);
    final accounts = <String, (bool, String, String)>{
      'instagram': (
        so['configured'] == true && socStr(so['igUserId']).isNotEmpty,
        ig.isEmpty ? '' : '@$ig',
        ig.isEmpty ? '' : 'https://www.instagram.com/$ig/'
      ),
      'facebook': (
        so['configured'] == true,
        socStr(so['pageName']),
        socStr(so['pageId']).isEmpty
            ? ''
            : 'https://www.facebook.com/${so['pageId']}'
      ),
      'whatsapp': (
        wa['configured'] == true,
        [wa['displayPhone'], wa['verifiedName']]
            .map(socStr)
            .firstWhere((v) => v.isNotEmpty, orElse: () => ''),
        ''
      ),
      'youtube': (
        yt['connected'] == true,
        [socMap(yt['channel'])['handle'], socMap(yt['channel'])['title']]
            .map(socStr)
            .firstWhere((v) => v.isNotEmpty, orElse: () => ''),
        ''
      ),
    };
    int unread(String p) => p == 'youtube'
        ? 0
        : (p == 'whatsapp'
                ? socList(crm['conversations'])
                : socList(crm['threads']).where((t) => t['platform'] == p))
            .fold<int>(0, (n, c) => n + socNum(c['unread']).toInt());
    final a = accounts[_p]!;

    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
        child: Row(children: [
          for (final e in accounts.entries)
            Expanded(
              child: _PlatformCard(
                id: e.key,
                connected: e.value.$1,
                handle: e.value.$2,
                unread: unread(e.key),
                selected: e.key == _p,
                onTap: () => setState(() => _p = e.key),
              ),
            ),
        ]),
      ),
      Expanded(
        child: AnimatedSwitcher(
          duration: const Duration(milliseconds: 200),
          child: KeyedSubtree(
            key: ValueKey(_p),
            child: _p == 'youtube'
                ? YouTubeTab(hub: hub, crm: crm, reload: _reload)
                : !a.$1
                    ? _NotConnected(_p, _reload)
                    : _p == 'whatsapp'
                        ? Column(children: [
                            Padding(
                              padding: const EdgeInsets.fromLTRB(12, 4, 12, 0),
                              child: SafetyBar(
                                  hub: hub, reload: _reload, whatsapp: true),
                            ),
                            Expanded(
                                child: WhatsAppTab(
                                    hub: hub, crm: crm, reload: _reload)),
                          ])
                        : MetaTab(
                            platform: _p,
                            hub: hub,
                            crm: crm,
                            reload: _reload,
                            profileUrl: a.$3),
          ),
        ),
      ),
    ]);
  }
}

class _PlatformCard extends StatelessWidget {
  final String id, handle;
  final bool connected, selected;
  final int unread;
  final VoidCallback onTap;
  const _PlatformCard(
      {required this.id,
      required this.connected,
      required this.handle,
      required this.unread,
      required this.selected,
      required this.onTap});
  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme, t = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 3),
      child: Material(
        color: selected ? cs.primaryContainer.withValues(alpha: .45) : cs.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(
              color: selected ? cs.primary : cs.outlineVariant,
              width: selected ? 2 : 1),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Semantics(
            selected: selected,
            button: true,
            label:
                '${socPlatformNames[id]}, ${connected ? 'connected' : 'not connected'}${unread > 0 ? ', $unread new' : ''}',
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
              child: Column(children: [
                Badge(
                  isLabelVisible: unread > 0,
                  label: Text('$unread'),
                  child: SocialBrandIcon(id, size: 30),
                ),
                const SizedBox(height: 4),
                Text(socPlatformNames[id]!,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: t.labelMedium?.copyWith(fontWeight: FontWeight.w700)),
                Text(connected ? (handle.isEmpty ? 'Connected' : handle) : 'Not connected',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: t.labelSmall?.copyWith(
                        color: connected ? cs.onSurfaceVariant : socAmber)),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

class _NotConnected extends StatelessWidget {
  final String id;
  final Future<void> Function() reload;
  const _NotConnected(this.id, this.reload);
  @override
  Widget build(BuildContext context) {
    final name = socPlatformNames[id]!;
    return socPage(reload, [
      const SizedBox(height: 24),
      Center(child: SocialBrandIcon(id, size: 64)),
      const SizedBox(height: 16),
      Text('$name is not connected yet',
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.titleMedium),
      const SizedBox(height: 6),
      Text(
          id == 'instagram'
              ? 'Connect your Facebook Page with its linked Instagram business account. The step-by-step guide is in CRM → More → Settings & connection.'
              : 'Connect your $name account once. The step-by-step guide is in CRM → More → Settings & connection.',
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.bodySmall),
      const SizedBox(height: 20),
      Center(
        child: FilledButton.icon(
          onPressed: () =>
              push(context, const AdminCrm()).then((_) => reload()),
          icon: const Icon(Icons.link),
          label: Text('Connect $name'),
        ),
      ),
    ]);
  }
}

/* ---------------- Practice / Live / Paused (shared by every platform but YouTube) ---------------- */

const _modes = [
  ('practice', 'Practice', socAmber, Icons.science_outlined,
      'The agent only notes what it would send. Nothing reaches customers.'),
  ('live', 'Live', socGreen, Icons.bolt,
      'Auto-replies and approved posts are really sent.'),
  ('paused', 'Paused', socRed, Icons.pause_circle_outline,
      'Nothing is sent or published automatically. Incoming messages are still saved.'),
];

/// One control for the whole agent: practice (dry run), live, or the kill switch. Tap to change.
class SafetyBar extends StatelessWidget {
  final Map hub;
  final Future<void> Function() reload;
  final bool whatsapp;
  const SafetyBar(
      {super.key,
      required this.hub,
      required this.reload,
      this.whatsapp = false});

  String get _mode {
    final a = socMap(hub['agent']);
    return a['paused'] == true || hub['envPaused'] == true
        ? 'paused'
        : a['dryRun'] == true
            ? 'practice'
            : 'live';
  }

  Future<void> _pick(BuildContext context, String m) async {
    final a = socMap(hub['agent']);
    if (m == _mode) return;
    if (m == 'live' &&
        !await confirm(context, 'Go live?',
            'From now on auto-replies and approved posts are really sent to customers.',
            'Go live')) {
      return;
    }
    if (!context.mounted) return;
    final pause = m == 'paused';
    // Send only what changes, so the activity log gets one honest line.
    await socRun(
        context,
        'setAgentMode',
        [
          {
            if (a['paused'] != pause) 'paused': pause,
            if (!pause && (a['dryRun'] == true) != (m == 'practice'))
              'dryRun': m == 'practice',
          }
        ],
        reload: reload,
        msg: pause
            ? 'Everything is paused'
            : m == 'live'
                ? 'The agent is live'
                : 'Practice mode is on');
  }

  Future<void> _sheet(BuildContext context) async {
    final env = hub['envPaused'] == true;
    final m = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (s) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Text('How should the agent work?',
                style: Theme.of(s).textTheme.titleMedium),
            const SizedBox(height: 4),
            Text('Applies to Instagram, Facebook and WhatsApp.',
                style: Theme.of(s).textTheme.bodySmall),
            const SizedBox(height: 12),
            if (env)
              const Card(
                color: Color(0xFFFEF2F2),
                child: ListTile(
                  leading: Icon(Icons.lock_outline, color: socRed),
                  title: Text('Paused on the server'),
                  subtitle: Text(
                      'AGENT_PAUSED=true is set on the server. Remove it there to resume.'),
                ),
              ),
            for (final (id, label, color, icon, help) in _modes)
              Card(
                margin: const EdgeInsets.only(bottom: 8),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                  side: BorderSide(
                      color: _mode == id ? color : Colors.transparent,
                      width: 2),
                ),
                child: ListTile(
                  enabled: !env,
                  onTap: () => Navigator.pop(s, id),
                  leading: CircleAvatar(
                      backgroundColor: color.withValues(alpha: .12),
                      child: Icon(icon, color: color)),
                  title: Text(label,
                      style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text(help),
                  trailing: _mode == id
                      ? Icon(Icons.check_circle, color: color)
                      : null,
                ),
              ),
          ]),
        ),
      ),
    );
    if (m != null && context.mounted) await _pick(context, m);
  }

  @override
  Widget build(BuildContext context) {
    final a = socMap(hub['agent']), w = socMap(hub['wa']);
    final today = socMap(w['today']), sent = socMap(hub['sentToday']);
    final (_, label, color, icon, help) =
        _modes.firstWhere((x) => x.$1 == _mode);
    final counts = whatsapp
        ? 'Today: ${today['sent'] ?? 0} sent · ${today['blocked'] ?? 0} stopped by safety rules${socNum(w['queued']) > 0 ? ' · ${w['queued']} waiting' : ''}'
        : 'Today: ${sent['dm'] ?? 0}/${a['dmCap'] ?? '—'} auto DMs · ${sent['reply'] ?? 0}/${a['replyCap'] ?? '—'} comment replies';
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      color: color.withValues(alpha: .08),
      shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(color: color.withValues(alpha: .35))),
      child: ListTile(
        dense: true,
        onTap: () => _sheet(context),
        leading: Icon(icon, color: color),
        title: Text.rich(TextSpan(children: [
          TextSpan(
              text: '$label mode  ',
              style: TextStyle(color: color, fontWeight: FontWeight.w800)),
          TextSpan(
              text: hub['envPaused'] == true
                  ? 'Paused on the server (AGENT_PAUSED=true).'
                  : help,
              style: const TextStyle(fontWeight: FontWeight.w400)),
        ]), maxLines: 2, overflow: TextOverflow.ellipsis),
        subtitle: Text(counts, maxLines: 1, overflow: TextOverflow.ellipsis),
        trailing: const Icon(Icons.expand_more),
      ),
    );
  }
}
