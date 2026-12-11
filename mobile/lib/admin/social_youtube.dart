import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';

import '../api.dart';
import '../widgets.dart';
import 'common.dart';

part 'social_youtube_planner.dart';
part 'social_youtube_create.dart';
part 'social_youtube_upload.dart';
part 'social_youtube_engage.dart';

/// Social media → YouTube (website app/admin/social/YouTube*.tsx): connect the store's channel, then audit,
/// planner, create (script → chapters → SEO → thumbnail), upload, comments, analytics and settings.
/// Every action is a server action called as `admin/<fn>`; Google tokens never reach the phone.
class YouTubeTab extends StatefulWidget {
  const YouTubeTab(
      {super.key, required this.hub, required this.crm, required this.reload});

  /// GET admin/social (app/admin/social/data.ts HubData) and GET admin/crm (app/admin/crm/data.ts).
  final Map hub;
  final Map crm;
  final VoidCallback reload;

  @override
  State<YouTubeTab> createState() => _YouTubeTabState();
}

/* ---------------- Shared helpers ---------------- */

Map _m(dynamic v) => v is Map ? v : const {};
List _l(dynamic v) => v is List ? v : const [];
String _s(dynamic v) => v == null ? '' : '$v';
int _i(dynamic v) => v is num ? v.round() : 0;

/// Indian digit grouping (12,34,567); null → "—".
String _num(dynamic v) {
  if (v is! num) return '—';
  final n = v.round().abs().toString();
  final last3 = n.length > 3 ? n.substring(n.length - 3) : n;
  var rest = n.length > 3 ? n.substring(0, n.length - 3) : '';
  final parts = <String>[];
  while (rest.length > 2) {
    parts.insert(0, rest.substring(rest.length - 2));
    rest = rest.substring(0, rest.length - 2);
  }
  if (rest.isNotEmpty) parts.insert(0, rest);
  return '${v < 0 ? '-' : ''}${[...parts, last3].join(',')}';
}

String _mb(num n) => '${(n / (1024 * 1024)).toStringAsFixed(n < 1024 * 1024 * 1024 ? 0 : 1)} MB';

String _ago(dynamic ms) {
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

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const _weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
String _pad(int n) => n.toString().padLeft(2, '0');
String _ymd(DateTime d) => '${d.year}-${_pad(d.month)}-${_pad(d.day)}';

/// "2026-12-11" → "Fri, 11 Dec".
String _dayLabel(String date, {bool weekday = true}) {
  final d = DateTime.tryParse(date);
  if (d == null) return date;
  return '${weekday ? '${_weekdays[d.weekday - 1]}, ' : ''}${d.day} ${_months[d.month - 1]}';
}

const _green = Color(0xFF15803D),
    _amber = Color(0xFFD97706),
    _red = Color(0xFFDC2626),
    _blue = Color(0xFF2563EB),
    _violet = Color(0xFF7C3AED),
    _grey = Color(0xFF71717A),
    _ytRed = Color(0xFFFF0000);

/// Scopes per feature (lib/yt-core.ts YT_SCOPES).
const _scopes = {
  'read': [
    'https://www.googleapis.com/auth/youtube.readonly',
    'https://www.googleapis.com/auth/yt-analytics.readonly'
  ],
  'upload': ['https://www.googleapis.com/auth/youtube.upload'],
  'manage': ['https://www.googleapis.com/auth/youtube.force-ssl'],
  'revenue': ['https://www.googleapis.com/auth/yt-analytics-monetary.readonly'],
};
bool _hasScopes(Map y, String f) =>
    (_scopes[f] ?? const []).every(_l(y['scopes']).contains);

/// Runs `admin/<fn>`. Toasts [ok] (or the server error), then reloads the hub. [then] gets the result.
Future<bool> _run(BuildContext context, String fn, List args, VoidCallback reload,
    {String? ok, void Function(dynamic data)? then, bool refresh = true}) async {
  dynamic r;
  // AI and YouTube calls can take a while: say so, so a tap never feels ignored.
  final slow = Timer(const Duration(milliseconds: 1200), () {
    if (context.mounted) toast(context, 'Working on it… please wait');
  });
  final done = await act(context, () async => r = await Api.post('admin/$fn', args));
  slow.cancel();
  if (!done) return false;
  if (context.mounted) {
    if (ok != null) {
      toast(context, ok);
    } else {
      ScaffoldMessenger.of(context).hideCurrentSnackBar();
    }
  }
  then?.call(r);
  if (refresh) reload();
  return true;
}

/// Google sign-in runs on the website (it needs the admin's website session), so it opens in the browser.
Future<void> _openConnect(BuildContext context, [String? add]) async {
  final go = await confirm(
      context,
      add == null ? 'Connect with Google' : 'Allow more access',
      'Your browser opens the store website. If it asks, sign in with your admin account — '
          'you will land on Social media → YouTube; press "${add == null ? 'Connect with Google' : 'Allow'}" there and pick your channel.\n\n'
          'Then come back here; this screen updates by itself.',
      'Open browser');
  if (!go || !context.mounted) return;
  await openUrl(context,
      '$apiBase/api/integrations/youtube/connect${add == null ? '' : '?add=$add'}');
}

Future<void> _openWebsiteAdmin(BuildContext context) =>
    openUrl(context, '$apiBase/admin/social?p=youtube');

/// Coloured message strip (website <Note>).
class _Note extends StatelessWidget {
  final String text;
  final String tone; // ok | warn | error | info
  final Widget? action;
  const _Note(this.text, {this.tone = 'info', this.action});
  @override
  Widget build(BuildContext context) {
    final c = switch (tone) {
      'ok' => _green,
      'warn' => _amber,
      'error' => _red,
      _ => _blue,
    };
    final icon = switch (tone) {
      'ok' => Icons.check_circle_outline,
      'warn' => Icons.warning_amber_rounded,
      'error' => Icons.error_outline,
      _ => Icons.info_outline,
    };
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.fromLTRB(12, 10, 8, 10),
      decoration: BoxDecoration(
          color: c.withValues(alpha: 0.08),
          border: Border.all(color: c.withValues(alpha: 0.3)),
          borderRadius: BorderRadius.circular(12)),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(
            padding: const EdgeInsets.only(top: 1),
            child: Icon(icon, size: 18, color: c)),
        const SizedBox(width: 8),
        Expanded(
            child: Text(text, style: Theme.of(context).textTheme.bodySmall)),
        if (action != null) ...[const SizedBox(width: 4), action!],
      ]),
    );
  }
}

/// Small "Allow" button that asks Google for one more permission.
Widget _allow(BuildContext context, String feature) => TextButton(
    onPressed: () => _openConnect(context, feature), child: const Text('Allow'));

/// Big friendly empty state with one clear next step.
class _Empty extends StatelessWidget {
  final IconData icon;
  final String title, body;
  final Widget? action;
  const _Empty(this.icon, this.title, this.body, {this.action});
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
        child: Column(children: [
          CircleAvatar(
              radius: 28,
              backgroundColor: cs.primaryContainer,
              child: Icon(icon, size: 28, color: cs.onPrimaryContainer)),
          const SizedBox(height: 12),
          Text(title, style: t.titleMedium, textAlign: TextAlign.center),
          const SizedBox(height: 6),
          Text(body,
              style: t.bodySmall?.copyWith(color: cs.onSurfaceVariant),
              textAlign: TextAlign.center),
          if (action != null) ...[const SizedBox(height: 16), action!],
        ]),
      ),
    );
  }
}

/// Grey label + bold value tile.
class _Stat extends StatelessWidget {
  final String label, value;
  final Widget? sub;
  const _Stat(this.label, this.value, {this.sub});
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
          color: cs.surfaceContainerHighest.withValues(alpha: 0.5),
          borderRadius: BorderRadius.circular(12)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label,
            style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant),
            maxLines: 1,
            overflow: TextOverflow.ellipsis),
        const SizedBox(height: 2),
        Text(value,
            style: t.titleMedium?.copyWith(fontWeight: FontWeight.w800),
            maxLines: 1,
            overflow: TextOverflow.ellipsis),
        if (sub != null) sub!,
      ]),
    );
  }
}

/// Tiles in a grid of [cols] columns.
Widget _grid(List<Widget> tiles, {int cols = 2}) => LayoutBuilder(
      builder: (_, c) {
        final w = (c.maxWidth - 8 * (cols - 1)) / cols;
        return Wrap(spacing: 8, runSpacing: 8, children: [
          for (final t in tiles) SizedBox(width: w, child: t),
        ]);
      },
    );

Widget _hint(BuildContext context, String text) => Padding(
      padding: const EdgeInsets.only(top: 4, bottom: 4),
      child: Text(text,
          style: Theme.of(context).textTheme.labelSmall?.copyWith(
              color: Theme.of(context).colorScheme.onSurfaceVariant)),
    );

Widget _page(VoidCallback reload, List<Widget> children) => RefreshIndicator(
      onRefresh: () async => reload(),
      child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
          children: children),
    );

void _watch(BuildContext context, String id) =>
    openUrl(context, 'https://www.youtube.com/watch?v=$id');

/* ---------------- The tab ---------------- */

class _YouTubeTabState extends State<YouTubeTab>
    with WidgetsBindingObserver, SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 7, vsync: this);

  /// Plan item picked in Create, shared with Upload.
  String? itemId;
  bool _awayInBrowser = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _tabs.dispose();
    super.dispose();
  }

  // Back from Google sign-in in the browser: fetch the new state.
  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.paused) _awayInBrowser = true;
    if (s == AppLifecycleState.resumed && _awayInBrowser) {
      _awayInBrowser = false;
      widget.reload();
    }
  }

  Map get y => _m(widget.hub['yt']);

  @override
  Widget build(BuildContext context) {
    final y = this.y;
    if (y.isEmpty) {
      return _page(widget.reload, [
        const _Empty(Icons.smart_display_outlined, 'YouTube is not available',
            'The server did not send YouTube details. Update the website, then pull to refresh.'),
      ]);
    }
    if (y['connected'] != true) return _Setup(y: y, reload: widget.reload);
    final globalPaused =
        _m(widget.hub['agent'])['paused'] == true || widget.hub['envPaused'] == true;
    return Column(children: [
      _Header(y: y, globalPaused: globalPaused, reload: widget.reload),
      TabBar(
        controller: _tabs,
        isScrollable: true,
        tabAlignment: TabAlignment.start,
        tabs: const [
          Tab(icon: Icon(Icons.fact_check_outlined, size: 20), text: 'Audit'),
          Tab(icon: Icon(Icons.calendar_month_outlined, size: 20), text: 'Planner'),
          Tab(icon: Icon(Icons.movie_creation_outlined, size: 20), text: 'Create'),
          Tab(icon: Icon(Icons.cloud_upload_outlined, size: 20), text: 'Upload'),
          Tab(icon: Icon(Icons.forum_outlined, size: 20), text: 'Comments'),
          Tab(icon: Icon(Icons.insights_outlined, size: 20), text: 'Analytics'),
          Tab(icon: Icon(Icons.settings_outlined, size: 20), text: 'Settings'),
        ],
      ),
      Expanded(
        child: TabBarView(controller: _tabs, children: [
          _Audit(y: y, reload: widget.reload),
          _Planner(y: y, reload: widget.reload),
          _Create(
              y: y,
              reload: widget.reload,
              itemId: itemId,
              onPick: (id) => setState(() => itemId = id),
              toPlanner: () => _tabs.animateTo(1)),
          _UploadTab(
              y: y,
              reload: widget.reload,
              itemId: itemId,
              onPick: (id) => setState(() => itemId = id),
              toPlanner: () => _tabs.animateTo(1),
              toCreate: () => _tabs.animateTo(2)),
          _Comments(y: y, reload: widget.reload),
          _Analytics(y: y, reload: widget.reload),
          _Settings(y: y, reload: widget.reload),
        ]),
      ),
    ]);
  }
}

/* ---------------- Not connected: setup ---------------- */

class _Setup extends StatelessWidget {
  final Map y;
  final VoidCallback reload;
  const _Setup({required this.y, required this.reload});

  @override
  Widget build(BuildContext context) {
    final r = _m(y['ready']);
    final ready = r['clientId'] == true && r['clientSecret'] == true && r['tokenKey'] == true;
    final missing = [
      if (r['clientId'] != true) 'GOOGLE_CLIENT_ID',
      if (r['clientSecret'] != true) 'GOOGLE_CLIENT_SECRET',
      if (r['tokenKey'] != true) 'SESSION_SECRET',
    ];
    final callback = _s(y['callbackUrl']).startsWith('/')
        ? '$apiBase${y['callbackUrl']}'
        : _s(y['callbackUrl']);
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final steps = <(String, String, bool)>[
      ('Create a Google Cloud project',
          'Open console.cloud.google.com and make a project for your store (or use the one for Google sign-in).', false),
      ('Turn on two APIs',
          'In APIs & Services → Library, enable "YouTube Data API v3" and "YouTube Analytics API".', false),
      ('OAuth consent screen',
          'Choose External, add your store name, support email and privacy policy link. While it is in Testing, add your own Gmail under Test users.', false),
      ('Create the OAuth client',
          'Credentials → Create credentials → OAuth client ID → Web application. Add this as an authorised redirect URI:', false),
      ('Put the keys on the server',
          'Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (same as Google sign-in) and a long random SESSION_SECRET in your hosting settings. Redeploy.', ready),
    ];
    return _page(reload, [
      if (_s(y['error']).isNotEmpty) _Note(_s(y['error']), tone: 'error'),
      Card(
        margin: const EdgeInsets.only(bottom: 12),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              const CircleAvatar(
                  radius: 24,
                  backgroundColor: _ytRed,
                  child: Icon(Icons.play_arrow_rounded, color: Colors.white, size: 30)),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('Connect your YouTube channel', style: t.titleMedium),
                  Text("Uses Google's official YouTube API only. You can remove access any time.",
                      style: t.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
                ]),
              ),
            ]),
            const SizedBox(height: 16),
            for (final (i, s) in steps.indexed)
              Padding(
                padding: const EdgeInsets.only(bottom: 14),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  CircleAvatar(
                    radius: 12,
                    backgroundColor: s.$3 ? _green : cs.surfaceContainerHighest,
                    child: s.$3
                        ? const Icon(Icons.check, size: 14, color: Colors.white)
                        : Text('${i + 1}', style: t.labelSmall),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(s.$1, style: t.titleSmall),
                      Text(s.$2, style: t.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
                      if (i == 3)
                        Container(
                          margin: const EdgeInsets.only(top: 6),
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                          decoration: BoxDecoration(
                              color: cs.surfaceContainerHighest,
                              borderRadius: BorderRadius.circular(8)),
                          child: SelectableText(callback,
                              style: t.bodySmall?.copyWith(fontFamily: 'monospace')),
                        ),
                      if (i == 4 && !ready)
                        Padding(
                          padding: const EdgeInsets.only(top: 4),
                          child: Text('Missing on the server: ${missing.join(', ')}',
                              style: t.bodySmall?.copyWith(color: _amber)),
                        ),
                    ]),
                  ),
                ]),
              ),
            SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                onPressed: ready ? () => _openConnect(context) : null,
                icon: const Icon(Icons.play_circle_outline),
                label: const Text('Connect with Google'),
              ),
            ),
            const SizedBox(height: 8),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                onPressed: () => _openWebsiteAdmin(context),
                icon: const Icon(Icons.open_in_browser),
                label: const Text('Open website admin'),
              ),
            ),
            const SizedBox(height: 8),
            _hint(context,
                'Google sign-in happens on your website, so it opens in the browser. We first ask only to read your channel and analytics; upload and comment access are asked for later. The channel starts in Practice mode.'),
          ]),
        ),
      ),
    ]);
  }
}

/* ---------------- Connected: header + safety mode ---------------- */

const _modes = {
  'practice': ('Practice', _amber,
      'Uploads, edits and replies are only written in the activity log. Nothing changes on YouTube.'),
  'live': ('Live', _green,
      'Approved changes are really made on YouTube. New videos stay private or scheduled until you approve them.'),
  'paused': ('Paused', _red, 'Nothing is changed on YouTube. Reading numbers still works.'),
};

class _Header extends StatelessWidget {
  final Map y;
  final bool globalPaused;
  final VoidCallback reload;
  const _Header({required this.y, required this.globalPaused, required this.reload});

  Future<void> _pickMode(BuildContext context) async {
    final current = _s(y['mode']);
    final picked = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (s) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
            child: Text('YouTube safety mode', style: Theme.of(s).textTheme.titleMedium),
          ),
          if (globalPaused)
            const Padding(
              padding: EdgeInsets.symmetric(horizontal: 16),
              child: _Note(
                  'Paused for every channel (kill switch in Instagram settings, or AGENT_PAUSED=true on the server). Lift it there first.',
                  tone: 'warn'),
            ),
          for (final e in _modes.entries)
            ListTile(
              enabled: !globalPaused,
              leading: Icon(e.key == current ? Icons.radio_button_checked : Icons.radio_button_off,
                  color: e.value.$2),
              title: Text(e.value.$1, style: const TextStyle(fontWeight: FontWeight.w600)),
              subtitle: Text(e.value.$3),
              onTap: () => Navigator.pop(s, e.key),
            ),
          const SizedBox(height: 8),
        ]),
      ),
    );
    if (picked == null || picked == current || !context.mounted) return;
    if (picked == 'live' &&
        !await confirm(context, 'Go live?',
            'Approved uploads and changes will really be made on your YouTube channel.', 'Go live')) {
      return;
    }
    if (!context.mounted) return;
    await _run(context, 'setYtMode', [picked], reload,
        ok: picked == 'live'
            ? 'YouTube is live'
            : picked == 'paused'
                ? 'YouTube is paused'
                : 'Practice mode is on');
  }

  @override
  Widget build(BuildContext context) {
    final c = _m(y['channel']);
    final mode = globalPaused ? 'paused' : _s(y['mode']);
    final m = _modes[mode] ?? _modes['practice']!;
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final thumb = _s(c['thumb']);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 10, 8, 2),
      child: Row(children: [
        CircleAvatar(
          radius: 20,
          backgroundColor: _ytRed,
          backgroundImage: thumb.isEmpty ? null : NetworkImage(thumb),
          child: thumb.isEmpty
              ? const Icon(Icons.play_arrow_rounded, color: Colors.white)
              : null,
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(_s(c['title']).isEmpty ? 'Your channel' : _s(c['title']),
                style: t.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis),
            Text(
                [
                  if (_s(c['handle']).isNotEmpty) _s(c['handle']),
                  if (c['fetchedAt'] != null) 'updated ${_ago(c['fetchedAt'])}',
                ].join(' · '),
                style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant),
                maxLines: 1,
                overflow: TextOverflow.ellipsis),
          ]),
        ),
        Tooltip(
          message: m.$3,
          child: ActionChip(
            avatar: Icon(Icons.shield_outlined, size: 16, color: m.$2),
            label: Text(m.$1, style: TextStyle(color: m.$2, fontWeight: FontWeight.w700)),
            side: BorderSide(color: m.$2.withValues(alpha: 0.4)),
            backgroundColor: m.$2.withValues(alpha: 0.08),
            onPressed: () => _pickMode(context),
          ),
        ),
        PopupMenuButton<String>(
          tooltip: 'Channel',
          onSelected: (v) => v == 'refresh'
              ? _run(context, 'refreshYtChannel', [], reload, ok: 'Channel updated')
              : v == 'open'
                  ? openUrl(context, 'https://www.youtube.com/channel/${c['id']}')
                  : _openWebsiteAdmin(context),
          itemBuilder: (_) => [
            const PopupMenuItem(
                value: 'refresh',
                child: ListTile(leading: Icon(Icons.refresh), title: Text('Update channel numbers'))),
            if (_s(c['id']).isNotEmpty)
              const PopupMenuItem(
                  value: 'open',
                  child: ListTile(leading: Icon(Icons.open_in_new), title: Text('Open on YouTube'))),
            const PopupMenuItem(
                value: 'web',
                child: ListTile(leading: Icon(Icons.open_in_browser), title: Text('Open website admin'))),
          ],
        ),
      ]),
    );
  }
}

/* ---------------- Audit ---------------- */

const _priority = {
  'high': ('Fix first', _red),
  'medium': ('Soon', _amber),
  'low': ('Nice to have', _grey),
};

class _Audit extends StatelessWidget {
  final Map y;
  final VoidCallback reload;
  const _Audit({required this.y, required this.reload});

  @override
  Widget build(BuildContext context) {
    final c = _m(y['channel']);
    final la = _m(y['lastAudit']);
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    void run() => _run(context, 'runYtAudit', [], reload, ok: 'Audit finished');
    final channel = _grid([
      _Stat('Subscribers', c['hiddenSubscribers'] == true ? 'Hidden' : _num(c['subscribers'])),
      _Stat('Videos', _num(c['videos'])),
      _Stat('Views', _num(c['views'])),
    ], cols: 3);
    if (_s(y['error']).isNotEmpty || la.isEmpty) {
      return _page(reload, [
        if (_s(y['error']).isNotEmpty) _Note(_s(y['error']), tone: 'error'),
        Padding(padding: const EdgeInsets.only(bottom: 12), child: channel),
        if (la.isEmpty)
          _Empty(Icons.fact_check_outlined, 'Check your channel',
              "Reads your channel settings, playlists and last 50 videos, then lists what to fix first. Nothing on YouTube is changed. Uses about 4 of today's 10,000 quota units.",
              action: FilledButton.icon(
                  onPressed: run, icon: const Icon(Icons.fact_check_outlined), label: const Text('Run audit'))),
        if (la.isNotEmpty) ..._body(context, la, run, t, cs),
      ]);
    }
    return _page(reload, [
      Padding(padding: const EdgeInsets.only(bottom: 12), child: channel),
      ..._body(context, la, run, t, cs),
    ]);
  }

  List<Widget> _body(BuildContext context, Map la, VoidCallback run, TextTheme t, ColorScheme cs) {
    final r = _m(la['result']), s = _m(r['stats']);
    final score = _i(r['score']);
    final tone = score >= 80 ? _green : (score >= 50 ? _amber : _red);
    final findings = _l(r['findings']);
    final ai = _m(la['ai']);
    String orDash(dynamic v, [String suffix = '']) => v == null ? '—' : '$v$suffix';
    final last = s['lastUploadDays'];
    return [
      Section(children: [
        Row(children: [
          SizedBox(
            width: 64,
            height: 64,
            child: Stack(alignment: Alignment.center, children: [
              SizedBox(
                  width: 64,
                  height: 64,
                  child: CircularProgressIndicator(
                      value: score / 100,
                      strokeWidth: 6,
                      color: tone,
                      backgroundColor: tone.withValues(alpha: 0.15))),
              Text('$score', style: t.titleLarge?.copyWith(fontWeight: FontWeight.w800, color: tone)),
            ]),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Channel health', style: t.titleMedium),
              Text('Checked ${_ago(la['at'])} · ${findings.length} things to improve',
                  style: t.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
            ]),
          ),
          IconButton(tooltip: 'Check again', onPressed: run, icon: const Icon(Icons.refresh)),
        ]),
        const SizedBox(height: 12),
        _grid([
          _Stat('Videos checked', orDash(s['videos'])),
          _Stat('Long / Shorts', '${orDash(s['long'])} / ${orDash(s['shorts'])}'),
          _Stat('Uploads a month', orDash(s['perMonth'])),
          _Stat('Last upload', last == null ? '—' : (last == 0 ? 'Today' : '$last days ago')),
          _Stat('Captions', orDash(s['captionsPct'], '%')),
          _Stat('Chapters', orDash(s['chaptersPct'], '%')),
          _Stat('Typical views', _num(s['medianViews'])),
        ], cols: 3),
        _hint(context,
            'Videos of 3 minutes or less are counted as Shorts. The audit is deleted after 30 days unless you check again (YouTube rule).'),
      ]),
      Section(title: 'What to fix', children: [
        if (findings.isEmpty)
          const _Note('Nothing to fix. Your channel follows the basics well.', tone: 'ok'),
        for (final f in findings.map(_m))
          Builder(builder: (context) {
            final p = _priority[_s(f['priority'])] ?? _priority['low']!;
            final vids = _l(f['videos']);
            final body = Text.rich(TextSpan(children: [
              TextSpan(text: '${_s(f['area'])}: ', style: const TextStyle(fontWeight: FontWeight.w700)),
              TextSpan(text: _s(f['text'])),
            ]));
            return Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Pill(p.$1, p.$2),
                const SizedBox(height: 4),
                body,
                if (vids.isNotEmpty)
                  Theme(
                    data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
                    child: ExpansionTile(
                      tilePadding: EdgeInsets.zero,
                      dense: true,
                      title: Text('Which videos (${vids.length})', style: t.labelMedium),
                      children: [
                        for (final v in vids)
                          Align(
                              alignment: Alignment.centerLeft,
                              child: Text('• $v', style: t.bodySmall)),
                      ],
                    ),
                  ),
              ]),
            );
          }),
      ]),
      Section(
        title: 'AI advice',
        trailing: y['ai'] == true
            ? TextButton.icon(
                onPressed: () => _run(context, 'ytAuditAdvice', [], reload, ok: 'AI advice ready'),
                icon: const Icon(Icons.auto_awesome, size: 18),
                label: Text(ai.isEmpty ? 'Get AI advice' : 'Ask again'))
            : null,
        children: [
          if (y['ai'] != true)
            const _Note('Add ANTHROPIC_API_KEY on the server to get AI advice. The checks above work without it.')
          else if (ai.isEmpty)
            Text('Get a short summary, extra ideas and a draft channel description. The AI only sees the numbers above.',
                style: t.bodySmall)
          else ...[
            Text(_s(ai['summary'])),
            const SizedBox(height: 8),
            for (final x in _l(ai['todo']))
              Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Padding(
                      padding: EdgeInsets.only(top: 2, right: 6),
                      child: Icon(Icons.check_circle_outline, size: 16, color: _green)),
                  Expanded(child: Text(_s(x))),
                ]),
              ),
            _hint(context, 'Written ${_ago(ai['at'])}. Every number was checked against your data.'),
          ],
        ],
      ),
      _VideoList('Doing best', _l(r['top']), 'Videos need to be at least a week old to be ranked.'),
      _VideoList('Doing worst', _l(r['bottom']), 'Not enough videos to compare yet.'),
      _ChannelText(
          key: ValueKey('${_m(la['branding'])['description']}|${_m(la['branding'])['keywords']}'),
          y: y,
          reload: reload),
    ];
  }
}

class _VideoList extends StatelessWidget {
  final String title, empty;
  final List rows;
  const _VideoList(this.title, this.rows, this.empty);
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Section(title: title, children: [
      _hint(context, 'By views per day since upload.'),
      if (rows.isEmpty) Padding(padding: const EdgeInsets.all(12), child: Text(empty, style: t.bodySmall)),
      for (final v in rows.map(_m))
        ListTile(
          contentPadding: EdgeInsets.zero,
          dense: true,
          onTap: () => _watch(context, _s(v['id'])),
          title: Text(_s(v['title']), maxLines: 2, overflow: TextOverflow.ellipsis),
          subtitle: v['short'] == true ? const Text('Short') : null,
          trailing: Text('${_num(v['views'])} views\n${_s(v['perDay'])}/day',
              textAlign: TextAlign.right, style: t.labelSmall),
        ),
    ]);
  }
}

/// YouTube keywords: space-separated, multi-word ones in quotes (lib/yt-core.ts parse/formatKeywords).
List<String> _parseKeywords(String s) => RegExp(r'"([^"]+)"|(\S+)')
    .allMatches(s)
    .map((m) => (m.group(1) ?? m.group(2)!).trim())
    .where((k) => k.isNotEmpty)
    .toList();
int _keywordsLength(String commaList) {
  final words = commaList.split(',').map((w) => w.trim().replaceAll('"', '')).where((w) => w.isNotEmpty);
  return words.map((w) => w.contains(' ') ? '"$w"' : w).join(' ').length;
}

/// Channel description + keywords: edit or take the AI draft, then approve sending it to YouTube.
class _ChannelText extends StatefulWidget {
  final Map y;
  final VoidCallback reload;
  const _ChannelText({super.key, required this.y, required this.reload});
  @override
  State<_ChannelText> createState() => _ChannelTextState();
}

class _ChannelTextState extends State<_ChannelText> {
  late final Map b = _m(_m(widget.y['lastAudit'])['branding']);
  late final String savedDesc = _s(b['description']);
  late final String savedKeys = _parseKeywords(_s(b['keywords'])).join(', ');
  late final desc = TextEditingController(text: savedDesc);
  late final keys = TextEditingController(text: savedKeys);

  @override
  void dispose() {
    desc.dispose();
    keys.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final live = widget.y['mode'] == 'live';
    if (!await confirm(
        context,
        live ? 'Update your channel on YouTube?' : 'Send in Practice mode?',
        live
            ? 'This changes your channel description and keywords on YouTube now.'
            : 'Practice mode: this is only written in the activity log, YouTube is not changed.',
        live ? 'Update' : 'Send')) {
      return;
    }
    if (!mounted) return;
    await _run(context, 'saveYtChannelText', [
      {'description': desc.text, 'keywords': keys.text}
    ], widget.reload,
        ok: live ? 'Channel updated on YouTube' : 'Noted in the activity log (Practice mode)');
  }

  @override
  Widget build(BuildContext context) {
    final y = widget.y;
    final ai = _m(_m(y['lastAudit'])['ai']);
    final aiKeys = _l(ai['keywords']).join(', ');
    final canEdit = y['canEdit'] == true;
    return ListenableBuilder(
      listenable: Listenable.merge([desc, keys]),
      builder: (context, _) {
        final dirty = desc.text != savedDesc || keys.text != savedKeys;
        final keyLen = _keywordsLength(keys.text);
        final ok = dirty && canEdit && desc.text.trim().length >= 30 && keyLen <= 500;
        return Section(title: 'Channel description & keywords', children: [
          if (ai.isNotEmpty && (desc.text != _s(ai['description']) || keys.text != aiKeys))
            _Note('The AI wrote a new description and keywords. Read them before you send.',
                action: TextButton(
                    onPressed: () {
                      desc.text = _s(ai['description']);
                      keys.text = aiKeys;
                    },
                    child: const Text('Use AI draft'))),
          TextField(
            controller: desc,
            maxLines: 8,
            minLines: 4,
            maxLength: 1000,
            decoration: const InputDecoration(
                labelText: 'Description', helperText: 'The first two lines show in search'),
          ),
          const SizedBox(height: 8),
          TextField(
            controller: keys,
            decoration: InputDecoration(
                labelText: 'Keywords, separated by commas',
                hintText: 'kurti, kids ethnic wear, Ahmedabad',
                helperText: '$keyLen / 500',
                errorText: keyLen > 500 ? 'Too long: YouTube allows 500 characters' : null),
          ),
          const SizedBox(height: 12),
          if (!canEdit)
            _Note('To change the channel, allow "Manage comments & edit videos".',
                tone: 'warn', action: _allow(context, 'manage')),
          Wrap(spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
            FilledButton.icon(
                onPressed: ok ? _send : null,
                icon: const Icon(Icons.send),
                label: Text(y['mode'] == 'live' ? 'Update on YouTube' : 'Send (practice)')),
            if (dirty)
              TextButton(
                  onPressed: () {
                    desc.text = savedDesc;
                    keys.text = savedKeys;
                  },
                  child: const Text('Undo')),
            Text(dirty ? 'Unsaved changes' : 'Same as on YouTube',
                style: Theme.of(context).textTheme.labelSmall?.copyWith(color: dirty ? _amber : null)),
          ]),
          _hint(context,
              'Banner, profile picture, channel name and links are changed in YouTube Studio. Country, language and trailer stay as they are.'),
        ]);
      },
    );
  }
}

/* ---------------- Settings ---------------- */

const _features = [
  ('read', 'Read channel & analytics', 'Channel details, videos, playlists, views and watch time.'),
  ('upload', 'Upload videos', 'Needed for uploads, thumbnails and captions.'),
  ('manage', 'Manage comments & edit videos', 'Reply to and hide comments, edit titles, playlists.'),
  ('revenue', 'Revenue numbers', 'Only if your channel earns money on YouTube.'),
];

class _Settings extends StatefulWidget {
  final Map y;
  final VoidCallback reload;
  const _Settings({required this.y, required this.reload});
  @override
  State<_Settings> createState() => _SettingsState();
}

class _SettingsState extends State<_Settings> {
  late String kids = _s(widget.y['madeForKids']);
  late bool autoPublish = widget.y['autoPublish'] == true;

  @override
  void didUpdateWidget(_Settings old) {
    super.didUpdateWidget(old);
    // Saved on the server: take the new values.
    if (old.y['madeForKids'] != widget.y['madeForKids'] || old.y['autoPublish'] != widget.y['autoPublish']) {
      kids = _s(widget.y['madeForKids']);
      autoPublish = widget.y['autoPublish'] == true;
    }
  }

  @override
  Widget build(BuildContext context) {
    final y = widget.y, q = _m(y['quota']);
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final dirty = kids != _s(y['madeForKids']) || autoPublish != (y['autoPublish'] == true);
    final audit = _l(y['audit']);
    return _page(widget.reload, [
      Section(title: "Today's YouTube quota", children: [
        for (final (label, used, max) in [
          ('API units', _i(q['units']), 10000),
          ('Uploads', _i(q['uploads']), 100),
          ('Searches', _i(q['searches']), 100),
        ])
          Builder(builder: (context) {
            final pct = (used / max).clamp(0.0, 1.0);
            return Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text(label, style: t.bodySmall)),
                  Text('${_num(used)} / ${_num(max)}', style: t.labelSmall),
                ]),
                const SizedBox(height: 4),
                ClipRRect(
                  borderRadius: BorderRadius.circular(4),
                  child: LinearProgressIndicator(
                      value: pct,
                      minHeight: 8,
                      color: pct >= 0.85 ? _red : (pct >= 0.6 ? _amber : _green),
                      backgroundColor: cs.surfaceContainerHighest),
                ),
              ]),
            );
          }),
        _hint(context,
            'Resets at midnight US Pacific time (about 1 pm India time). Automatic jobs stop early so you always have some left.'),
      ]),
      Section(title: 'Permissions', children: [
        for (final (f, label, hint) in _features)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(_hasScopes(y, f) ? Icons.check_circle : Icons.radio_button_unchecked,
                color: _hasScopes(y, f) ? _green : cs.outline),
            title: Text(label),
            subtitle: Text(hint),
            trailing: _hasScopes(y, f) ? null : _allow(context, f),
          ),
        _hint(context, 'Only ask for what you use. You can remove access in your Google account any time.'),
      ]),
      Section(title: 'Upload rules', children: [
        DropdownButtonFormField<String>(
          key: ValueKey('kids$kids'),
          initialValue: const ['ask', 'no', 'yes'].contains(kids) ? kids : 'ask',
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Are your videos made for kids? (COPPA, required by law)'),
          items: const [
            DropdownMenuItem(value: 'ask', child: Text('Ask me on every upload')),
            DropdownMenuItem(value: 'no', child: Text('No, not made for kids')),
            DropdownMenuItem(value: 'yes', child: Text('Yes, made for kids')),
          ],
          onChanged: (v) => setState(() => kids = v ?? 'ask'),
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          value: autoPublish,
          onChanged: (v) => setState(() => autoPublish = v),
          title: const Text('Publish without my approval'),
          subtitle: const Text('Off is safer: every video waits as private or scheduled until you approve it.'),
        ),
        Row(children: [
          FilledButton(
              onPressed: dirty
                  ? () => _run(context, 'saveYtDefaults', [
                        {'madeForKids': kids, 'autoPublish': autoPublish}
                      ], widget.reload, ok: 'Upload rules saved')
                  : null,
              child: const Text('Save')),
          const SizedBox(width: 12),
          Text(dirty ? 'Unsaved changes' : 'All saved',
              style: t.labelSmall?.copyWith(color: dirty ? _amber : cs.onSurfaceVariant)),
        ]),
      ]),
      Section(title: 'Activity log', children: [
        if (audit.isEmpty)
          Padding(
              padding: const EdgeInsets.all(8),
              child: Text('Nothing yet. Every change to your channel will be listed here.', style: t.bodySmall)),
        for (final a in audit.map(_m))
          ListTile(
            contentPadding: EdgeInsets.zero,
            dense: true,
            title: Row(children: [
              Flexible(child: Text(_s(a['action']), style: const TextStyle(fontWeight: FontWeight.w600))),
              if (a['mode'] != 'live') ...[
                const SizedBox(width: 6),
                Pill(a['mode'] == 'dry-run' ? 'practice' : 'stopped', _amber),
              ],
            ]),
            subtitle: Text(
                [
                  '${_s(a['actor'])} · ${_ago(a['at'])}',
                  if (_s(a['detail']).isNotEmpty) _s(a['detail']),
                ].join('\n'),
                maxLines: 3,
                overflow: TextOverflow.ellipsis),
          ),
      ]),
      Section(children: [
        Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Disconnect YouTube', style: t.titleSmall),
              Text('Removes our access in Google and deletes every YouTube detail this store keeps. The activity log stays.',
                  style: t.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
            ]),
          ),
          const SizedBox(width: 8),
          OutlinedButton.icon(
            style: OutlinedButton.styleFrom(foregroundColor: _red),
            onPressed: () async {
              if (!await confirm(context, 'Disconnect YouTube?',
                  'Removes our Google access and deletes the YouTube data kept here. Your videos on YouTube are not touched.',
                  'Disconnect')) {
                return;
              }
              if (!context.mounted) return;
              await _run(context, 'disconnectYt', [], widget.reload, ok: 'YouTube disconnected');
            },
            icon: const Icon(Icons.logout, size: 18),
            label: const Text('Disconnect'),
          ),
        ]),
      ]),
    ]);
  }
}
