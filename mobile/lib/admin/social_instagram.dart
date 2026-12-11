import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';

import '../api.dart';
import '../widgets.dart';
import 'common.dart';
import 'people.dart' show AdminCustomer;
import 'social.dart';
import 'social_posts.dart';

// Instagram and Facebook inside Admin → Social media (website app/admin/social/SocialHub.tsx + Panels.tsx).

/// One Meta account: "Needs you" strip, the agent mode bar and its own tabs.
class MetaTab extends StatefulWidget {
  final String platform, profileUrl;
  final Map hub, crm;
  final Future<void> Function() reload;
  const MetaTab(
      {super.key,
      required this.platform,
      required this.hub,
      required this.crm,
      required this.reload,
      this.profileUrl = ''});
  @override
  State<MetaTab> createState() => _MetaTabState();
}

const _tabInfo = {
  'overview': ('Overview', Icons.dashboard_outlined),
  'posts': ('Posts', Icons.calendar_month_outlined),
  'inbox': ('Inbox', Icons.chat_bubble_outline),
  'leads': ('Leads', Icons.people_outline),
  'reports': ('Reports', Icons.bar_chart),
  'settings': ('Settings', Icons.smart_toy_outlined),
};

class _MetaTabState extends State<MetaTab> with SingleTickerProviderStateMixin {
  late final bool _ig = widget.platform == 'instagram';
  late final List<String> _ids = _ig
      ? ['overview', 'posts', 'inbox', 'leads', 'reports', 'settings']
      : ['posts', 'inbox', 'leads', 'settings'];
  late final TabController _tc = TabController(
      length: _ids.length, vsync: this, initialIndex: _ig ? 0 : 1);

  @override
  void dispose() {
    _tc.dispose();
    super.dispose();
  }

  void _go(String id) => _tc.animateTo(_ids.indexOf(id));

  @override
  Widget build(BuildContext context) {
    final p = widget.platform, hub = widget.hub, crm = widget.crm;
    final review =
        socList(hub['review']).where((m) => m['channel'] == p).length;
    final complaints = socList(hub['comments'])
        .where((c) =>
            c['channel'] == p && c['label'] == 'complaint' && c['replied'] != true)
        .length;
    final waiting = socList(crm['posts'])
        .where((x) => x['platform'] == p && x['status'] == 'pending')
        .length;
    final chats = socList(crm['threads'])
        .where((t) => t['platform'] == p && socNum(t['unread']) > 0)
        .length;
    final hot = socList(hub['leads'])
        .where((l) => l['platform'] == p && l['hot'] == true && l['status'] == 'new')
        .length;
    String n(int c, String one, [String? many]) =>
        '$c ${c == 1 ? one : many ?? '${one}s'}';
    // What is waiting for the owner right now; each chip jumps to the tab where it is handled.
    final todo = <(String, String, IconData)>[
      if (review > 0)
        ('${n(review, 'reply', 'replies')} to approve', 'inbox', Icons.rate_review_outlined),
      if (waiting > 0) ('${n(waiting, 'post')} to approve', 'posts', Icons.check_circle_outline),
      if (complaints > 0)
        ('${n(complaints, 'complaint')} to answer', 'inbox', Icons.report_outlined),
      if (chats > 0) (n(chats, 'unread chat'), 'inbox', Icons.mark_chat_unread_outlined),
      if (hot > 0) (n(hot, 'hot lead'), 'leads', Icons.local_fire_department_outlined),
    ];
    final counts = {
      'posts': waiting,
      'inbox': review + complaints,
      'leads': hot,
    };
    final cs = Theme.of(context).colorScheme;

    return NestedScrollView(
      headerSliverBuilder: (context, _) => [
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 4, 12, 0),
            child: Column(children: [
              Card(
                margin: const EdgeInsets.only(bottom: 8),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(12, 6, 4, 6),
                  child: Row(children: [
                    Expanded(
                      child: todo.isEmpty
                          ? const Row(children: [
                              Icon(Icons.check_circle, color: socGreen, size: 20),
                              SizedBox(width: 8),
                              Expanded(
                                  child: Text('All caught up. Nothing is waiting for you.',
                                      style: TextStyle(
                                          color: socGreen,
                                          fontWeight: FontWeight.w600))),
                            ])
                          : SingleChildScrollView(
                              scrollDirection: Axis.horizontal,
                              child: Row(children: [
                                const Text('Needs you',
                                    style: TextStyle(fontWeight: FontWeight.w800)),
                                for (final (label, to, icon) in todo)
                                  Padding(
                                    padding: const EdgeInsets.only(left: 8),
                                    child: ActionChip(
                                      avatar: Icon(icon, size: 18, color: cs.primary),
                                      label: Text(label),
                                      onPressed: () => _go(to),
                                    ),
                                  ),
                              ]),
                            ),
                    ),
                    if (widget.profileUrl.isNotEmpty)
                      IconButton(
                          tooltip: 'Open profile',
                          onPressed: () => openUrl(context, widget.profileUrl),
                          icon: const Icon(Icons.open_in_new, size: 20)),
                  ]),
                ),
              ),
              SafetyBar(hub: hub, reload: widget.reload),
            ]),
          ),
        ),
        SliverAppBar(
          pinned: true,
          primary: false,
          automaticallyImplyLeading: false,
          toolbarHeight: 0,
          bottom: TabBar(
            controller: _tc,
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            tabs: [
              for (final id in _ids)
                Tab(
                  height: 46,
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    Icon(_tabInfo[id]!.$2, size: 18),
                    const SizedBox(width: 6),
                    Text(_tabInfo[id]!.$1),
                    if ((counts[id] ?? 0) > 0) ...[
                      const SizedBox(width: 6),
                      Badge(label: Text('${counts[id]}')),
                    ],
                  ]),
                ),
            ],
          ),
        ),
      ],
      body: TabBarView(controller: _tc, children: [
        for (final id in _ids)
          switch (id) {
            'overview' => _Overview(hub: hub, reload: widget.reload),
            'posts' => PostsTab(
                platform: p, hub: hub, crm: crm, reload: widget.reload),
            'inbox' => _Inbox(
                platform: p, hub: hub, crm: crm, reload: widget.reload),
            'leads' => SocialLeads(
                platform: p, hub: hub, reload: widget.reload),
            'reports' => _Reports(hub: hub, reload: widget.reload),
            _ => _AgentSettings(
                key: ValueKey(jsonEncode(Map.of(socMap(hub['agent']))..remove('paused')..remove('dryRun')..remove('insightsAt'))),
                hub: hub,
                reload: widget.reload),
          },
      ]),
    );
  }
}

/* ---------------- Numbers ---------------- */

const _kpis = [
  ('followers', 'Followers', '', Icons.people_alt_outlined),
  ('reach', 'Reach', '', Icons.visibility_outlined),
  ('views', 'Views', '', Icons.play_circle_outline),
  ('interactions', 'Likes, comments, shares, saves', '', Icons.favorite_border),
  ('engagement', 'Engagement rate', '%', Icons.trending_up),
  ('posts', 'Posts', '', Icons.grid_on),
];

/// KPI tile: number and change against the period before.
class _KpiTile extends StatelessWidget {
  final String label, suffix;
  final IconData icon;
  final Map kpi;
  const _KpiTile(this.icon, this.label, this.kpi, [this.suffix = '']);
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final v = kpi['value'], ch = kpi['changePct'];
    final up = ch is num && ch >= 0;
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 20, color: cs.primary),
          const SizedBox(height: 6),
          Text('${socFmt(v)}${v is num ? suffix : ''}',
              style: t.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
          Text(label,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: t.labelMedium?.copyWith(color: cs.onSurfaceVariant)),
          const SizedBox(height: 2),
          Text(
              ch is! num
                  ? 'No earlier data'
                  : '${up ? '▲' : '▼'} ${ch.abs()}% vs before',
              style: t.labelSmall?.copyWith(
                  color: ch is! num
                      ? cs.onSurfaceVariant
                      : up
                          ? socGreen
                          : socRed)),
        ]),
      ),
    );
  }
}

/// Two tiles per row, equal heights.
Widget _grid(List<Widget> tiles) => Column(children: [
      for (var i = 0; i < tiles.length; i += 2)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Expanded(child: tiles[i]),
              const SizedBox(width: 8),
              Expanded(child: i + 1 < tiles.length ? tiles[i + 1] : const SizedBox()),
            ]),
          ),
        ),
    ]);

Widget _kpiGrid(Map report) {
  final k = socMap(report['kpis']);
  return _grid([
    for (final (key, label, suffix, icon) in _kpis)
      _KpiTile(icon, label, socMap(k[key]), suffix)
  ]);
}

num? _engagement(Map m) {
  final reach = m['reach'];
  if (reach is! num || reach == 0) return null;
  final acts = m['total_interactions'] ??
      socNum(m['likes']) + socNum(m['comments']) + socNum(m['shares']) + socNum(m['saved']);
  return ((acts as num) / reach * 1000).round() / 10;
}

const _sorts = {
  'timestamp': 'Newest',
  'reach': 'Reach',
  'likes': 'Likes',
  'shares': 'Shares',
  'saved': 'Saves',
  'follows': 'Follows',
};

class _Overview extends StatefulWidget {
  final Map hub;
  final Future<void> Function() reload;
  const _Overview({required this.hub, required this.reload});
  @override
  State<_Overview> createState() => _OverviewState();
}

class _OverviewState extends State<_Overview> {
  String _sort = 'timestamp';
  bool _syncing = false;

  Future<void> _sync() async {
    setState(() => _syncing = true);
    await socRun(context, 'syncInstagramNow', const [],
        reload: widget.reload,
        msg: (r) => 'Updated: ${socMap(r)['media'] ?? 0} posts refreshed');
    if (mounted) setState(() => _syncing = false);
  }

  @override
  Widget build(BuildContext context) {
    final hub = widget.hub, t = Theme.of(context).textTheme;
    final cs = Theme.of(context).colorScheme;
    final daily = socList(hub['daily']).take(30).toList().reversed.toList();
    final media = [...socList(hub['media'])]..sort((a, b) => _sort == 'timestamp'
        ? socNum(b['timestamp']).compareTo(socNum(a['timestamp']))
        : ((socMap(b['metrics'])[_sort] ?? -1) as num)
            .compareTo((socMap(a['metrics'])[_sort] ?? -1) as num));
    final at = socMap(hub['agent'])['insightsAt'];
    final followers = [for (final d in daily) socNum(d['followers'])];
    final lo = followers.isEmpty ? 0 : followers.reduce((a, b) => a < b ? a : b),
        hi = followers.isEmpty ? 0 : followers.reduce((a, b) => a > b ? a : b);

    return socPage(widget.reload, [
      Row(children: [
        Expanded(
          child: socHelp(
              context,
              '${at is num ? 'Updated ${socAgo(at)} · last 30 days.' : 'No numbers loaded yet.'} '
              'Instagram needs up to 48 hours to finish counting a new post.'),
        ),
        const SizedBox(width: 8),
        FilledButton.tonalIcon(
          onPressed: _syncing ? null : _sync,
          icon: _syncing
              ? const SizedBox.square(
                  dimension: 16, child: CircularProgressIndicator(strokeWidth: 2))
              : const Icon(Icons.sync, size: 18),
          label: Text(_syncing ? 'Updating…' : 'Update now'),
        ),
      ]),
      if (daily.isEmpty && media.isEmpty)
        const SocEmpty(Icons.insights_outlined, 'No numbers yet',
            'Tap “Update now” to load your followers and post numbers from Instagram. After that they refresh on their own.')
      else ...[
        _kpiGrid(socMap(hub['report'])),
        if (daily.length > 1)
          Section(title: 'Followers, day by day', children: [
            SizedBox(
              height: 110,
              child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                for (final d in daily)
                  Expanded(
                    child: Tooltip(
                      message: '${d['date']}: ${socFmt(d['followers'])} followers',
                      child: Container(
                        margin: const EdgeInsets.symmetric(horizontal: 1),
                        height: 110 *
                            (.2 +
                                .8 *
                                    (socNum(d['followers']) - lo) /
                                    (hi - lo == 0 ? 1 : hi - lo)),
                        decoration: BoxDecoration(
                            color: cs.primary.withValues(alpha: .8),
                            borderRadius: const BorderRadius.vertical(
                                top: Radius.circular(3))),
                      ),
                    ),
                  ),
              ]),
            ),
            const SizedBox(height: 8),
            Row(children: [
              Text('${daily.first['date']}: ${socFmt(daily.first['followers'])}',
                  style: t.labelSmall),
              const Spacer(),
              Text('${daily.last['date']}: ${socFmt(daily.last['followers'])}',
                  style: t.labelSmall),
            ]),
          ]),
        SocHeading('Your posts',
            help: '“—” means Instagram has no number for it (follows are not counted for reels).',
            trailing: PopupMenuButton<String>(
              initialValue: _sort,
              onSelected: (v) => setState(() => _sort = v),
              itemBuilder: (_) => [
                for (final e in _sorts.entries)
                  PopupMenuItem(value: e.key, child: Text(e.value))
              ],
              child: Chip(
                avatar: const Icon(Icons.sort, size: 18),
                label: Text(_sorts[_sort]!),
              ),
            )),
        for (final m in media.take(25)) _MediaCard(m),
      ],
      _Engaged(socList(hub['engaged'])),
    ]);
  }
}

class _MediaCard extends StatelessWidget {
  final Map m;
  const _MediaCard(this.m);
  @override
  Widget build(BuildContext context) {
    final metrics = socMap(m['metrics']), rate = _engagement(metrics);
    final t = Theme.of(context).textTheme;
    final link = socStr(m['permalink']);
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: link.isEmpty ? null : () => openUrl(context, link),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Pill(
                  m['product'] == 'REELS'
                      ? 'Reel'
                      : m['product'] == 'STORY'
                          ? 'Story'
                          : 'Post',
                  socGrey),
              const SizedBox(width: 8),
              if (m['timestamp'] is num) Text(fmtDate(m['timestamp']), style: t.labelSmall),
              const Spacer(),
              if (link.isNotEmpty) const Icon(Icons.open_in_new, size: 16),
            ]),
            const SizedBox(height: 6),
            Text(socStr(m['caption']).isEmpty ? 'No caption' : socStr(m['caption']),
                maxLines: 2, overflow: TextOverflow.ellipsis),
            const SizedBox(height: 8),
            Wrap(spacing: 12, runSpacing: 4, children: [
              for (final (k, l) in const [
                ('reach', 'Reach'),
                ('views', 'Views'),
                ('likes', 'Likes'),
                ('shares', 'Shares'),
                ('saved', 'Saves'),
                ('follows', 'Follows')
              ])
                Text.rich(TextSpan(children: [
                  TextSpan(text: '$l ', style: t.labelSmall),
                  TextSpan(
                      text: socFmt(metrics[k]),
                      style: const TextStyle(fontWeight: FontWeight.w700)),
                ])),
              Text.rich(TextSpan(children: [
                TextSpan(text: 'Engagement ', style: t.labelSmall),
                TextSpan(
                    text: rate == null ? '—' : '$rate%',
                    style: const TextStyle(fontWeight: FontWeight.w700)),
              ])),
            ]),
          ]),
        ),
      ),
    );
  }
}

/// Per-customer Instagram activity, matched by the username they gave for the follow reward.
class _Engaged extends StatelessWidget {
  final List rows;
  const _Engaged(this.rows);
  @override
  Widget build(BuildContext context) => Section(
        title: 'Your customers on Instagram',
        children: [
          socHelp(context,
              'Customers who gave their username. “Follows” is known once they DM you (Instagram does not share likes or follower lists).'),
          if (rows.isEmpty)
            socHelp(context,
                'No customer has given an Instagram username yet. They add it when they claim the follow reward in their account.'),
          for (final r in rows)
            ListTile(
              contentPadding: EdgeInsets.zero,
              onTap: () => push(context, AdminCustomer(id: socStr(r['id']))),
              leading: CircleAvatar(
                  child: Text(socStr(r['name']).isEmpty
                      ? '?'
                      : socStr(r['name'])[0].toUpperCase())),
              title: Text('${r['name']} · @${r['handle']}',
                  maxLines: 1, overflow: TextOverflow.ellipsis),
              subtitle: Text(
                  '${r['comments'] ?? 0} comments · ${r['dms'] ?? 0} DMs · ${r['mentions'] ?? 0} mentions · ${socAgo(r['lastAt'])}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis),
              trailing: r['follows'] is Map
                  ? Pill(r['follows']['ok'] == true ? 'Follows' : 'Not following',
                      r['follows']['ok'] == true ? socGreen : socRed)
                  : Pill(r['claimed'] == true ? 'Says yes' : 'Unknown', socGrey),
            ),
        ],
      );
}

/* ---------------- Reports ---------------- */

class _Reports extends StatefulWidget {
  final Map hub;
  final Future<void> Function() reload;
  const _Reports({required this.hub, required this.reload});
  @override
  State<_Reports> createState() => _ReportsState();
}

class _ReportsState extends State<_Reports> {
  int _days = 7;
  late final Map<int, Map> _reports = {30: socMap(widget.hub['report'])};
  final Map<int, String> _summary = {};
  String _busy = '';
  bool _loading = false;
  final _rival = TextEditingController();
  final List<Map> _rivals = [];

  @override
  void initState() {
    super.initState();
    _load(7);
  }

  @override
  void dispose() {
    _rival.dispose();
    super.dispose();
  }

  Future<void> _load(int days) async {
    setState(() => _days = days);
    if (_reports.containsKey(days)) return;
    setState(() => _loading = true);
    try {
      final r = await Api.post('admin/instagramReport', [
        {'days': days}
      ]);
      _reports[days] = socMap(socMap(r)['report']);
    } catch (e) {
      if (mounted) toast(context, '$e');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _text(Map report) {
    final k = socMap(report['kpis']);
    return [
      'Instagram report · last $_days days (${report['from']} to ${report['to']})',
      for (final (key, label, suffix, _) in _kpis)
        () {
          final v = socMap(k[key]), ch = v['changePct'];
          return '$label: ${socFmt(v['value'])}${v['value'] is num ? suffix : ''}${ch is num ? ' (${ch >= 0 ? '+' : ''}$ch%)' : ''}';
        }(),
      if ((_summary[_days] ?? '').isNotEmpty) '\n${_summary[_days]}',
    ].join('\n');
  }

  Future<void> _write() async {
    if (widget.hub['ai'] != true) {
      return toast(context,
          'AI summaries are not set up yet (the server needs ANTHROPIC_API_KEY).');
    }
    setState(() => _busy = 'ai');
    await socRun(context, 'instagramReport', [
      {'days': _days, 'ai': true}
    ], done: (r) {
      final text = socStr(socMap(r)['text']);
      if (text.isEmpty) {
        toast(context, socStr(socMap(r)['note']).isEmpty
            ? 'No summary was written. Try again.'
            : socStr(socMap(r)['note']));
      } else {
        _summary[_days] = text;
      }
    });
    if (mounted) setState(() => _busy = '');
  }

  Future<void> _telegram(Map report) async {
    setState(() => _busy = 'tg');
    await socRun(context, 'sendReportToTelegram', [_text(report)],
        msg: 'Report sent to Telegram');
    if (mounted) setState(() => _busy = '');
  }

  Future<void> _compare() async {
    final u = _rival.text.trim();
    if (u.isEmpty) return toast(context, 'Type an Instagram username first');
    FocusScope.of(context).unfocus();
    setState(() => _busy = 'rival');
    await socRun(context, 'compareCompetitor', [u], done: (r) {
      final m = socMap(r);
      _rivals
        ..removeWhere((x) => x['username'] == m['username'])
        ..insert(0, m);
      _rival.clear();
    });
    if (mounted) setState(() => _busy = '');
  }

  @override
  Widget build(BuildContext context) {
    final report = _reports[_days];
    final t = Theme.of(context).textTheme;
    final summary = _summary[_days] ?? '';
    final top = socMap(report?['top']);
    final hour = report?['bestHour'];
    return socPage(widget.reload, [
      SegmentedButton<int>(
        segments: const [
          ButtonSegment(value: 7, label: Text('Weekly'), icon: Icon(Icons.date_range)),
          ButtonSegment(value: 30, label: Text('Monthly'), icon: Icon(Icons.calendar_month)),
        ],
        selected: {_days},
        onSelectionChanged: (s) => _load(s.first),
      ),
      const SizedBox(height: 12),
      if (_loading || report == null)
        const SizedBox(height: 300, child: SkeletonList(images: false))
      else ...[
        Text('${_days == 7 ? 'Weekly' : 'Monthly'} Instagram report', style: t.titleMedium),
        socHelp(context,
            '${report['from']} to ${report['to']}, compared with the $_days days before.'),
        Wrap(spacing: 8, runSpacing: 8, children: [
          FilledButton.icon(
            onPressed: _busy.isNotEmpty ? null : _write,
            icon: _busy == 'ai'
                ? const SizedBox.square(
                    dimension: 16,
                    child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                : const Icon(Icons.auto_awesome, size: 18),
            label: Text(_busy == 'ai' ? 'Writing…' : 'Write summary with AI'),
          ),
          OutlinedButton.icon(
            onPressed: _busy.isNotEmpty ? null : () => _telegram(report),
            icon: const Icon(Icons.send_outlined, size: 18),
            label: Text(_busy == 'tg' ? 'Sending…' : 'Send to Telegram'),
          ),
          OutlinedButton.icon(
            onPressed: () => SharePlus.instance.share(ShareParams(text: _text(report))),
            icon: const Icon(Icons.ios_share, size: 18),
            label: const Text('Share'),
          ),
        ]),
        const SizedBox(height: 12),
        _kpiGrid(report),
        if (summary.isNotEmpty)
          Section(title: 'Summary', children: [
            Text(summary),
            const SizedBox(height: 8),
            socHelp(context, 'Written by AI. Every number in it was checked against your data.'),
          ]),
        Section(title: 'When and what to post', children: [
          for (final (label, value) in [
            (
              'Best content type',
              report['bestType'] == 'REELS'
                  ? 'Reels'
                  : report['bestType'] == 'FEED'
                      ? 'Posts'
                      : 'Not enough data'
            ),
            ('Best day to post', socStr(report['bestDay']).isEmpty ? 'Not enough data' : socStr(report['bestDay'])),
            (
              'Best time to post (India time)',
              hour is num ? '${hour.toInt().toString().padLeft(2, '0')}:00' : 'Not enough data'
            ),
          ])
            ListTile(
              contentPadding: EdgeInsets.zero,
              dense: true,
              title: Text(label),
              trailing: Text(value, style: const TextStyle(fontWeight: FontWeight.w700)),
            ),
        ]),
        for (final (key, title) in const [
          ('reach', 'Most reach'),
          ('likes', 'Most likes'),
          ('shares', 'Most shares'),
          ('saved', 'Most saves'),
          ('follows', 'Most new follows'),
        ])
          Section(title: title, children: [
            if (socList(top[key]).isEmpty)
              socHelp(context, 'No posts with this number in the period.'),
            for (final (i, p) in socList(top[key]).indexed)
              ListTile(
                contentPadding: EdgeInsets.zero,
                dense: true,
                onTap: socStr(p['permalink']).isEmpty
                    ? null
                    : () => openUrl(context, socStr(p['permalink'])),
                leading: CircleAvatar(radius: 12, child: Text('${i + 1}', style: t.labelSmall)),
                title: Text(socStr(p['caption']).isEmpty ? 'Open on Instagram' : socStr(p['caption']),
                    maxLines: 1, overflow: TextOverflow.ellipsis),
                trailing: Text(socFmt(p['value']),
                    style: const TextStyle(fontWeight: FontWeight.w700)),
              ),
          ]),
      ],
      Section(title: 'Compare with another shop', children: [
        socHelp(context,
            "Public numbers of any Business or Creator account, through Instagram's official API."),
        Row(children: [
          Expanded(
            child: TextField(
              controller: _rival,
              textInputAction: TextInputAction.search,
              onSubmitted: (_) => _compare(),
              decoration: const InputDecoration(
                  hintText: '@their_username', prefixIcon: Icon(Icons.alternate_email), isDense: true),
            ),
          ),
          const SizedBox(width: 8),
          FilledButton(
              onPressed: _busy.isNotEmpty ? null : _compare,
              child: Text(_busy == 'rival' ? 'Checking…' : 'Compare')),
        ]),
        for (final r in _rivals)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.storefront_outlined),
            title: Text('@${r['username']}'),
            subtitle: Text(
                '${socFmt(r['followers'])} followers · ${socFmt(r['mediaCount'])} posts\n'
                '${socFmt(r['avgLikes'])} likes · ${socFmt(r['avgComments'])} comments per post'),
            isThreeLine: true,
          ),
      ]),
    ]);
  }
}

/* ---------------- Inbox: AI drafts, chats, comments ---------------- */

const _labels = {
  'complaint': ('Complaint', socRed),
  'abusive': ('Abusive', socRed),
  'spam': ('Spam', socAmber),
  'lead': ('Wants to buy', socGreen),
  'question': ('Question', socGrey),
  'compliment': ('Compliment', socGrey),
};

class _Inbox extends StatefulWidget {
  final String platform;
  final Map hub, crm;
  final Future<void> Function() reload;
  const _Inbox(
      {required this.platform, required this.hub, required this.crm, required this.reload});
  @override
  State<_Inbox> createState() => _InboxState();
}

class _InboxState extends State<_Inbox> {
  final Map<String, TextEditingController> _edits = {};
  String _q = '';

  @override
  void dispose() {
    for (final c in _edits.values) {
      c.dispose();
    }
    super.dispose();
  }

  String get _name => widget.platform == 'facebook' ? 'Facebook' : 'Instagram';

  Future<void> _review(Map m, bool approve) async {
    final c = _edits[m['id']];
    if (!await confirm(
            context,
            approve ? 'Send this reply?' : 'Discard this draft?',
            approve ? 'It goes to the customer right away.' : 'The AI draft is thrown away. The customer gets nothing.',
            approve ? 'Send' : 'Discard') ||
        !mounted) {
      return;
    }
    await socRun(
        context,
        'reviewReply',
        [
          {'id': m['id'], 'approve': approve, if (approve) 'text': c?.text ?? m['body']}
        ],
        reload: widget.reload,
        msg: approve ? 'Reply sent' : 'Draft discarded');
  }

  Future<void> _replyComment(Map c) async {
    final text = TextEditingController();
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (s) => Padding(
        padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.of(s).viewInsets.bottom + 20),
        child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('Reply to ${socStr(c['contactName']).isEmpty ? 'comment' : c['contactName']}',
                  style: Theme.of(s).textTheme.titleLarge),
              const SizedBox(height: 12),
              Card(
                margin: EdgeInsets.zero,
                color: Theme.of(s).colorScheme.surfaceContainerHighest,
                child: Padding(padding: const EdgeInsets.all(12), child: Text(socStr(c['body']))),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: text,
                autofocus: true,
                minLines: 2,
                maxLines: 5,
                decoration: const InputDecoration(
                    labelText: 'Public reply', helperText: 'Everyone can see this reply under your post.'),
              ),
              const SizedBox(height: 12),
              ListenableBuilder(
                listenable: text,
                builder: (_, __) => FilledButton.icon(
                  onPressed: text.text.trim().isEmpty ? null : () => Navigator.pop(s, true),
                  icon: const Icon(Icons.send),
                  label: const Text('Post reply'),
                ),
              ),
            ]),
      ),
    );
    if (ok != true || !mounted) return;
    await socRun(
        context,
        'replyComment',
        [
          {'platform': widget.platform, 'commentId': socStr(c['threadId']), 'text': text.text.trim()}
        ],
        reload: widget.reload,
        msg: 'Reply posted');
  }

  Future<void> _broadcast() async {
    final text = TextEditingController();
    var sure = false;
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (s) => StatefulBuilder(
        builder: (s, set) => Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.of(s).viewInsets.bottom + 20),
          child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('Message everyone on $_name', style: Theme.of(s).textTheme.titleLarge),
                const SizedBox(height: 4),
                Text('Reaches people who wrote to you in the last 24 hours (Meta rule).',
                    style: Theme.of(s).textTheme.bodySmall),
                const SizedBox(height: 12),
                TextField(
                  controller: text,
                  minLines: 3,
                  maxLines: 5,
                  onChanged: (_) => set(() {}),
                  decoration: const InputDecoration(
                      labelText: 'Message', hintText: 'Diwali offer: 20% off today only!'),
                ),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  value: sure,
                  onChanged: (v) => set(() => sure = v == true),
                  title: const Text('I understand this messages every eligible contact.'),
                ),
                FilledButton.icon(
                  onPressed: sure && text.text.trim().isNotEmpty ? () => Navigator.pop(s, true) : null,
                  icon: const Icon(Icons.campaign_outlined),
                  label: const Text('Send broadcast'),
                ),
              ]),
        ),
      ),
    );
    if (ok != true || !mounted) return;
    await socRun(
        context,
        'broadcastSocialMessages',
        [
          {'platform': widget.platform, 'text': text.text.trim(), 'confirm': true}
        ],
        reload: widget.reload,
        msg: (r) => 'Broadcast: ${socMap(r)['sent'] ?? 0} sent · ${socMap(r)['failed'] ?? 0} failed');
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.platform;
    final review = socList(widget.hub['review']).where((m) => m['channel'] == p).toList();
    final q = _q.trim().toLowerCase();
    final threads = socList(widget.crm['threads'])
        .where((t) =>
            t['platform'] == p &&
            (q.isEmpty || '${t['name']} ${t['lastMessage']}'.toLowerCase().contains(q)))
        .toList()
      ..sort((a, b) => socNum(b['updatedAt']).compareTo(socNum(a['updatedAt'])));
    final comments = socList(widget.hub['comments']).where((c) => c['channel'] == p).toList();
    final cs = Theme.of(context).colorScheme;

    return socPage(widget.reload, [
      if (review.isNotEmpty) ...[
        SocHeading('Replies waiting for you (${review.length})',
            help:
                'These customers wrote about something sensitive (a complaint, refund, health or legal topic), so the AI only prepared a draft. Edit it, then send or discard.'),
        for (final m in review)
          Card(
            margin: const EdgeInsets.only(bottom: 10),
            shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
                side: BorderSide(color: socAmber.withValues(alpha: .5))),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text('Chat ${socStr(m['to'])} · ${socAgo(m['createdAt'])}',
                    style: Theme.of(context).textTheme.labelSmall),
                const SizedBox(height: 8),
                TextField(
                  controller: _edits.putIfAbsent(
                      socStr(m['id']), () => TextEditingController(text: socStr(m['body']))),
                  minLines: 2,
                  maxLines: 6,
                  decoration: const InputDecoration(labelText: 'Reply draft'),
                ),
                const SizedBox(height: 8),
                Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                  TextButton(onPressed: () => _review(m, false), child: const Text('Discard')),
                  const SizedBox(width: 8),
                  FilledButton.icon(
                      onPressed: () => _review(m, true),
                      icon: const Icon(Icons.send, size: 18),
                      label: const Text('Send reply')),
                ]),
              ]),
            ),
          ),
      ],
      SocHeading('Messages',
          help: "You can reply within 24 hours of the customer's last message (Meta rule).",
          trailing: TextButton.icon(
              onPressed: _broadcast,
              icon: const Icon(Icons.campaign_outlined, size: 18),
              label: const Text('Broadcast'))),
      TextField(
        decoration: const InputDecoration(
            hintText: 'Search chats', prefixIcon: Icon(Icons.search), isDense: true),
        onChanged: (v) => setState(() => _q = v),
      ),
      const SizedBox(height: 8),
      if (threads.isEmpty)
        SocEmpty(Icons.forum_outlined, q.isEmpty ? 'No chats yet' : 'No chats match',
            q.isEmpty ? 'They appear as soon as a customer writes to you on $_name.' : 'Try another name or word.'),
      for (final t in threads)
        Card(
          margin: const EdgeInsets.only(bottom: 8),
          child: ListTile(
            onTap: () => push(
                context,
                _Chat(platform: p, thread: t, messages: socList(widget.crm['messages']), reload: widget.reload)),
            leading: SocialBrandIcon(p, size: 36),
            title: Text(socStr(t['name']).isEmpty ? '$_name user' : socStr(t['name']),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontWeight: socNum(t['unread']) > 0 ? FontWeight.w800 : null)),
            subtitle: Text('${socStr(t['lastMessage']).isEmpty ? '—' : t['lastMessage']} · ${socAgo(t['updatedAt'])}',
                maxLines: 1, overflow: TextOverflow.ellipsis),
            trailing: socNum(t['unread']) > 0
                ? Badge(label: Text('${t['unread']}'))
                : const Icon(Icons.chevron_right),
          ),
        ),
      const SocHeading('Comments on your posts',
          help: 'Spam and abuse are hidden (never deleted). Complaints are never answered automatically: reply to them yourself.'),
      if (comments.isEmpty)
        const SocEmpty(Icons.mode_comment_outlined, 'No comments yet', 'New comments appear here as they arrive.'),
      for (final c in comments)
        Card(
          margin: const EdgeInsets.only(bottom: 8),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(14, 10, 8, 10),
            child: Row(children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text.rich(TextSpan(children: [
                    TextSpan(
                        text: '${[c['contactName'], c['from']].map(socStr).firstWhere((v) => v.isNotEmpty, orElse: () => 'Someone')} ',
                        style: const TextStyle(fontWeight: FontWeight.w700)),
                    TextSpan(text: socStr(c['body'])),
                  ])),
                  const SizedBox(height: 6),
                  Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                    Text(socAgo(c['createdAt']), style: Theme.of(context).textTheme.labelSmall),
                    if (_labels[c['label']] case (final l, final color)) Pill(l, color),
                    if (c['hidden'] == true)
                      const Pill('Hidden', socGrey)
                    else if (c['replied'] == true)
                      const Pill('Replied', socGreen),
                  ]),
                ]),
              ),
              if (c['hidden'] != true && c['replied'] != true)
                c['label'] == 'complaint'
                    ? FilledButton(onPressed: () => _replyComment(c), child: const Text('Reply'))
                    : TextButton(onPressed: () => _replyComment(c), child: const Text('Reply')),
            ]),
          ),
        ),
      Padding(
        padding: const EdgeInsets.only(top: 4),
        child: Text('Tip: pull down to check for new messages.',
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.labelSmall?.copyWith(color: cs.onSurfaceVariant)),
      ),
    ]);
  }
}

/// One DM chat: recent messages as bubbles, and a reply box (Meta's 24-hour window is shown up front).
class _Chat extends StatefulWidget {
  final String platform;
  final Map thread;
  final List messages;
  final Future<void> Function() reload;
  const _Chat({required this.platform, required this.thread, required this.messages, required this.reload});
  @override
  State<_Chat> createState() => _ChatState();
}

class _ChatState extends State<_Chat> {
  final _text = TextEditingController();
  final List<Map> _sent = [];
  bool _sending = false;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final text = _text.text.trim();
    if (text.isEmpty) return;
    setState(() => _sending = true);
    final t = widget.thread;
    final ok = await socRun(
        context,
        'replySocialMessage',
        [
          {
            if (socStr(t['accountId']).isNotEmpty) 'accountId': t['accountId'],
            'threadId': t['threadId'],
            'platform': widget.platform,
            'text': text,
          }
        ],
        reload: widget.reload,
        msg: 'Reply sent');
    if (!mounted) return;
    setState(() {
      _sending = false;
      if (ok) {
        _sent.add({'direction': 'out', 'body': text, 'createdAt': DateTime.now().millisecondsSinceEpoch, 'status': 'sent'});
        _text.clear();
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final id = socStr(widget.thread['threadId']);
    final msgs = [
      ...widget.messages.where((m) =>
          m['channel'] == widget.platform &&
          m['automation'] != 'comment' &&
          (m['threadId'] == id || m['to'] == id || m['from'] == id)),
      ..._sent,
    ]..sort((a, b) => socNum(a['createdAt']).compareTo(socNum(b['createdAt'])));
    final lastIn = msgs.lastWhere((m) => m['direction'] == 'in', orElse: () => const {});
    final closed = lastIn['createdAt'] is num &&
        DateTime.now().millisecondsSinceEpoch - (lastIn['createdAt'] as num) >= 86400000;
    final cs = Theme.of(context).colorScheme;
    final name = socStr(widget.thread['name']).isEmpty ? 'Customer' : socStr(widget.thread['name']);

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: Row(children: [
          SocialBrandIcon(widget.platform, size: 30),
          const SizedBox(width: 10),
          Expanded(child: Text(name, overflow: TextOverflow.ellipsis)),
        ]),
      ),
      body: Column(children: [
        if (closed)
          Container(
            width: double.infinity,
            color: const Color(0xFFFFFBEB),
            padding: const EdgeInsets.all(12),
            child: const Row(children: [
              Icon(Icons.schedule, color: socAmber),
              SizedBox(width: 10),
              Expanded(
                  child: Text(
                      'This customer last wrote more than 24 hours ago. Meta allows a reply only after they message you again.',
                      style: TextStyle(color: Color(0xFF78350F)))),
            ]),
          ),
        Expanded(
          child: msgs.isEmpty
              ? Center(
                  child: Padding(
                  padding: const EdgeInsets.all(32),
                  child: Text('Only the latest messages are kept on the phone. Write a reply below.',
                      textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodySmall),
                ))
              : ListView.builder(
                  reverse: true,
                  padding: const EdgeInsets.all(12),
                  itemCount: msgs.length,
                  itemBuilder: (_, i) {
                    final m = msgs[msgs.length - 1 - i];
                    final out = m['direction'] == 'out';
                    return Align(
                      alignment: out ? Alignment.centerRight : Alignment.centerLeft,
                      child: Container(
                        constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .78),
                        margin: const EdgeInsets.only(bottom: 8),
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        decoration: BoxDecoration(
                          color: out ? cs.primaryContainer : cs.surfaceContainerHighest,
                          borderRadius: BorderRadius.only(
                            topLeft: const Radius.circular(16),
                            topRight: const Radius.circular(16),
                            bottomLeft: Radius.circular(out ? 16 : 4),
                            bottomRight: Radius.circular(out ? 4 : 16),
                          ),
                        ),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                          Text(socStr(m['body']), style: TextStyle(color: out ? cs.onPrimaryContainer : null)),
                          const SizedBox(height: 2),
                          Text(
                              '${m['createdAt'] is num ? fmtDateTime(m['createdAt']) : ''}'
                              '${out && m['status'] != 'sent' && m['status'] != null ? ' · ${m['status']}' : ''}'
                              '${socStr(m['automation']).isNotEmpty ? ' · auto' : ''}',
                              style: Theme.of(context).textTheme.labelSmall),
                        ]),
                      ),
                    );
                  },
                ),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 4, 8, 8),
            child: Row(children: [
              Expanded(
                child: TextField(
                  controller: _text,
                  enabled: !closed,
                  minLines: 1,
                  maxLines: 4,
                  textCapitalization: TextCapitalization.sentences,
                  decoration: InputDecoration(
                      hintText: closed ? 'Reply window closed' : 'Write a reply…', isDense: true),
                ),
              ),
              const SizedBox(width: 4),
              ListenableBuilder(
                listenable: _text,
                builder: (_, __) => IconButton.filled(
                  tooltip: 'Send',
                  onPressed: closed || _sending || _text.text.trim().isEmpty ? null : _send,
                  icon: _sending
                      ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
                      : const Icon(Icons.send),
                ),
              ),
            ]),
          ),
        ),
      ]),
    );
  }
}

/* ---------------- Leads (also fits WhatsApp: platform "whatsapp") ---------------- */

const _leadStatus = {'new': 'New', 'contacted': 'Contacted', 'converted': 'Converted', 'lost': 'Lost'};

/// People who shared their details or asked for a person in chat.
class SocialLeads extends StatelessWidget {
  final String platform;
  final Map hub;
  final Future<void> Function() reload;
  const SocialLeads({super.key, required this.platform, required this.hub, required this.reload});

  Future<void> _export(BuildContext context, List list) async {
    String cell(dynamic v) => '"${socStr(v).replaceAll('"', '""')}"';
    final rows = [
      'Name,Phone,Requirement,Status,Hot,Chat id,Updated',
      for (final l in list)
        [
          l['name'], l['phone'], l['requirement'], l['status'], l['hot'] == true ? 'Yes' : 'No', l['threadId'],
          l['updatedAt'] is num
              ? DateTime.fromMillisecondsSinceEpoch((l['updatedAt'] as num).toInt()).toIso8601String().substring(0, 10)
              : '',
        ].map(cell).join(','),
    ];
    await act(context, () async {
      await SharePlus.instance.share(ShareParams(
        files: [XFile.fromData(utf8.encode('﻿${rows.join('\n')}'), mimeType: 'text/csv')],
        fileNameOverrides: ['$platform-leads.csv'],
      ));
    });
  }

  @override
  Widget build(BuildContext context) {
    final list = socList(hub['leads']).where((l) => l['platform'] == platform).toList();
    final t = Theme.of(context).textTheme;
    return socPage(reload, [
      SocHeading('Leads from DMs',
          help: 'People who shared their details or asked for a person in chat. Only what they told you is stored.',
          trailing: list.isEmpty
              ? null
              : TextButton.icon(
                  onPressed: () => _export(context, list),
                  icon: const Icon(Icons.download, size: 18),
                  label: const Text('Export CSV'))),
      if (list.isEmpty)
        const SocEmpty(Icons.person_search_outlined, 'No leads yet',
            'When the AI agent is on, it collects name, phone and requirement from interested customers.'),
      for (final l in list)
        Card(
          margin: const EdgeInsets.only(bottom: 10),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(14, 12, 6, 8),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Expanded(
                  child: Text(
                      socStr(l['name']).isNotEmpty
                          ? socStr(l['name'])
                          : 'Chat ${socStr(l['threadId']).length > 6 ? socStr(l['threadId']).substring(socStr(l['threadId']).length - 6) : l['threadId']}',
                      style: t.titleSmall),
                ),
                if (l['hot'] == true) const Pill('🔥 Hot', socRed),
                IconButton(
                  tooltip: 'Delete customer data',
                  icon: const Icon(Icons.delete_outline, color: socRed),
                  onPressed: () async {
                    if (await confirm(context, 'Delete this person’s data?',
                            'Their details and all stored messages of this chat are deleted. This cannot be undone.', 'Delete') &&
                        context.mounted) {
                      await socRun(context, 'deleteLead', [l['id']], reload: reload, msg: 'Customer data deleted');
                    }
                  },
                ),
              ]),
              Text(socAgo(l['updatedAt']), style: t.labelSmall),
              if (socStr(l['requirement']).isNotEmpty) ...[
                const SizedBox(height: 6),
                Text(socStr(l['requirement'])),
              ],
              const SizedBox(height: 4),
              Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                if (socStr(l['phone']).isNotEmpty)
                  ActionChip(
                    avatar: const Icon(Icons.call, size: 18),
                    label: Text(socStr(l['phone'])),
                    onPressed: () => openUrl(context, 'tel:${l['phone']}'),
                  ),
                PopupMenuButton<String>(
                  tooltip: 'Lead status',
                  initialValue: socStr(l['status']),
                  onSelected: (v) => socRun(context, 'saveLead', [
                    {'id': l['id'], 'status': v}
                  ], reload: reload, msg: 'Lead updated'),
                  itemBuilder: (_) => [
                    for (final e in _leadStatus.entries) PopupMenuItem(value: e.key, child: Text(e.value))
                  ],
                  child: Chip(
                    avatar: const Icon(Icons.flag_outlined, size: 18),
                    label: Text(_leadStatus[l['status']] ?? socStr(l['status'])),
                  ),
                ),
                if (l['optedOut'] == true)
                  const Pill('Asked to stop', socGrey)
                else if (l['handoff'] == true)
                  ActionChip(
                    avatar: const Icon(Icons.smart_toy_outlined, size: 18),
                    label: const Text('You took over · hand back'),
                    tooltip: 'A person is handling this chat. Tap to let the agent answer again.',
                    onPressed: () => socRun(context, 'saveLead', [
                      {'id': l['id'], 'handoff': false}
                    ], reload: reload, msg: 'The agent answers this chat again'),
                  )
                else
                  const Pill('Agent answering', socGreen),
              ]),
            ]),
          ),
        ),
    ]);
  }
}

/* ---------------- Agent settings, checklist and activity log ---------------- */

class _AgentSettings extends StatefulWidget {
  final Map hub;
  final Future<void> Function() reload;
  const _AgentSettings({super.key, required this.hub, required this.reload});
  @override
  State<_AgentSettings> createState() => _AgentSettingsState();
}

class _AgentSettingsState extends State<_AgentSettings> {
  late final Map _a = socMap(widget.hub['agent']);
  late bool _aiReplies = _a['aiReplies'] == true,
      _approval = _a['requireApproval'] == true,
      _safety = _a['commentSafety'] == true;
  late String _language = socStr(_a['language']).isEmpty ? 'english' : socStr(_a['language']);
  late final _dmCap = TextEditingController(text: socStr(_a['dmCap'])),
      _replyCap = TextEditingController(text: socStr(_a['replyCap'])),
      _voice = TextEditingController(text: socStr(_a['brandVoice'])),
      _kb = TextEditingController(text: socStr(_a['knowledgeBase'])),
      _events = TextEditingController(text: socStr(_a['events']));
  String _log = 'all';
  bool _saving = false;

  @override
  void dispose() {
    for (final c in [_dmCap, _replyCap, _voice, _kb, _events]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    FocusScope.of(context).unfocus();
    setState(() => _saving = true);
    await socRun(
        context,
        'saveAgentSettings',
        [
          {
            'aiReplies': _aiReplies,
            'requireApproval': _approval,
            'commentSafety': _safety,
            'dmCap': int.tryParse(_dmCap.text.trim()) ?? 0,
            'replyCap': int.tryParse(_replyCap.text.trim()) ?? 0,
            'knowledgeBase': _kb.text,
            'brandVoice': _voice.text,
            'language': _language,
            'events': _events.text,
          }
        ],
        reload: widget.reload,
        msg: 'Settings saved');
    if (mounted) setState(() => _saving = false);
  }

  Widget _check(bool ok, String title, String text) => ListTile(
        contentPadding: EdgeInsets.zero,
        leading: Icon(ok ? Icons.check_circle : Icons.radio_button_unchecked, color: ok ? socGreen : socGrey),
        title: Text(title),
        subtitle: Text(text),
        trailing: Pill(ok ? 'Ready' : 'Not set', ok ? socGreen : socGrey),
      );

  @override
  Widget build(BuildContext context) {
    final hub = widget.hub, ai = hub['ai'] == true;
    final log = socList(hub['auditLog']).where((e) => _log == 'all' || e['mode'] == _log).take(60).toList();
    const modeInfo = {'live': ('Sent', socGreen), 'dry-run': ('Practice', socAmber), 'blocked': ('Blocked', socRed)};
    return socPage(widget.reload, [
      Section(title: 'How the agent behaves', children: [
        socHelp(context,
            'It only answers people who wrote or commented first, never invents prices or promises, and always hands over when someone asks for a person.'),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          value: _aiReplies,
          onChanged: ai ? (v) => setState(() => _aiReplies = v) : null,
          title: const Text('AI answers DMs'),
          subtitle: Text(ai
              ? 'Answers from your knowledge base and collects name, phone and requirement. Sensitive messages wait for you.'
              : 'Needs ANTHROPIC_API_KEY on the server.'),
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          value: _approval,
          onChanged: (v) => setState(() => _approval = v),
          title: const Text('Posts need approval'),
          subtitle: const Text('Nothing is scheduled or published until you tap Approve.'),
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          value: _safety,
          onChanged: (v) => setState(() => _safety = v),
          title: const Text('Protect my comments'),
          subtitle: const Text('Hide spam and abuse, and never auto-answer a complaint.'),
        ),
        const SizedBox(height: 8),
        DropdownButtonFormField<String>(
          initialValue: const ['gujlish', 'gujarati', 'hindi', 'english'].contains(_language) ? _language : null,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Reply language'),
          items: const [
            DropdownMenuItem(value: 'gujlish', child: Text('Gujarati in English letters')),
            DropdownMenuItem(value: 'gujarati', child: Text('ગુજરાતી')),
            DropdownMenuItem(value: 'hindi', child: Text('हिन्दी')),
            DropdownMenuItem(value: 'english', child: Text('English')),
          ],
          onChanged: (v) => setState(() => _language = v ?? _language),
        ),
        const SizedBox(height: 12),
        Row(children: [
          Expanded(child: AdminField(_dmCap, 'Auto DMs per day', number: true)),
          const SizedBox(width: 12),
          Expanded(child: AdminField(_replyCap, 'Auto comment replies per day', number: true)),
        ]),
        AdminField(_voice, 'Brand voice', help: 'e.g. Friendly, short, a little playful'),
        AdminField(_kb, 'Knowledge base: the only facts the AI may use',
            lines: 8,
            help: 'Write prices, delivery, return policy, sizes and common questions. Anything not written here is handed to you.'),
        AdminField(_events, 'Special days for the calendar (one per line)',
            lines: 5,
            help: 'MM-DD Name for every year, or YYYY-MM-DD Name for one year. Add festivals whose date changes (Diwali, Navratri, Holi) with this year’s date.'),
        SizedBox(
          width: double.infinity,
          child: FilledButton.icon(
            onPressed: _saving ? null : _save,
            icon: _saving
                ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.save_outlined),
            label: Text(_saving ? 'Saving…' : 'Save settings'),
          ),
        ),
      ]),
      Section(title: 'Setup checklist', children: [
        _check(hub['appSecret'] == true, 'App Secret',
            'Saved in CRM → Settings. Signs every Instagram call and verifies incoming webhooks.'),
        _check(ai, 'AI key', 'ANTHROPIC_API_KEY on the server: captions, ideas, report summaries and AI replies.'),
        _check(hub['telegram'] == true, 'Telegram alerts',
            'TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID: instant alert for complaints, hot leads and “talk to a person”.'),
      ]),
      const SocHeading('Activity log',
          help: 'Every reply, DM, hidden comment and post: who did it, when, and whether it was really sent.'),
      Wrap(spacing: 8, children: [
        for (final (id, label) in const [('all', 'All'), ('live', 'Sent'), ('dry-run', 'Practice'), ('blocked', 'Blocked')])
          ChoiceChip(label: Text(label), selected: _log == id, onSelected: (_) => setState(() => _log = id)),
      ]),
      const SizedBox(height: 8),
      if (log.isEmpty) const SocEmpty(Icons.history, 'Nothing here yet', 'Agent and admin actions show up here.'),
      for (final e in log)
        Card(
          margin: const EdgeInsets.only(bottom: 6),
          child: ListTile(
            dense: true,
            leading: Pill(modeInfo[e['mode']]?.$1 ?? socStr(e['mode']), modeInfo[e['mode']]?.$2 ?? socGrey),
            title: Text('${e['action']}${socStr(e['detail']).isEmpty ? '' : ' · ${e['detail']}'}',
                maxLines: 2, overflow: TextOverflow.ellipsis),
            subtitle: Text([
              if (socStr(e['reason']).isNotEmpty) socStr(e['reason']),
              '${e['actor']}${e['platform'] == 'all' ? '' : ' · ${e['platform']}'} · ${socAgo(e['at'])}',
            ].join('\n')),
          ),
        ),
    ]);
  }
}
