import 'dart:convert';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import '../api.dart';
import '../widgets.dart';
import 'common.dart';
import 'social.dart';

// Posts tab of Instagram / Facebook (website app/admin/crm/SocialPanel.tsx + app/admin/social/Planner.tsx):
// post list with approval, the content calendar, keyword auto-reply rules and the 4-step post composer.

const _typeLabel = {'IMAGE': 'Post', 'CAROUSEL': 'Carousel', 'REELS': 'Reel', 'STORIES': 'Story'};
const _postStatus = {
  'published': ('Published', socGreen),
  'failed': ('Failed', socRed),
  'pending': ('Needs approval', socAmber),
  'scheduled': ('Scheduled', socSky),
  'publishing': ('Publishing', socSky),
  'draft': ('Draft', socGrey),
};
const _result = {
  'published': 'Published!',
  'processing': 'Instagram is preparing the video. It goes live in a minute or two.',
  'dry-run': 'Practice mode is on: saved as a draft, not published.',
  'pending': 'Sent for approval',
  'scheduled': 'Post scheduled',
  'draft': 'Draft saved',
};

String _two(int n) => n.toString().padLeft(2, '0');
String _dayKey(DateTime d) => '${d.year}-${_two(d.month)}-${_two(d.day)}';
const _monthNames = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

class PostsTab extends StatelessWidget {
  final String platform;
  final Map hub, crm;
  final Future<void> Function() reload;
  const PostsTab({super.key, required this.platform, required this.hub, required this.crm, required this.reload});

  bool get _ig => platform == 'instagram';
  String get _name => _ig ? 'Instagram' : 'Facebook';

  Future<void> _compose(BuildContext context, {Map? post, String? topic, DateTime? when}) async {
    final done = await push<bool>(
        context,
        PostComposer(
          platform: platform,
          products: socList(crm['products']),
          ai: hub['ai'] == true,
          requireApproval: socMap(hub['agent'])['requireApproval'] == true,
          bestHour: socMap(hub['report'])['bestHour'] is num ? (socMap(hub['report'])['bestHour'] as num).toInt() : null,
          post: post,
          topic: topic,
          when: when,
        ));
    if (done == true) reload();
  }

  Future<void> _approve(BuildContext context, Map p) async {
    final at = p['scheduledAt'];
    final later = at is num && at > DateTime.now().millisecondsSinceEpoch;
    if (!await confirm(context, 'Approve this post?',
            later ? 'It will be published on ${fmtDateTime(at)}.' : 'It is published on $_name right away.', 'Approve') ||
        !context.mounted) {
      return;
    }
    await socRun(context, 'approveSocialPost', [p['id']],
        reload: reload, msg: (r) => _result[socMap(r)['result']] ?? 'Approved');
  }

  @override
  Widget build(BuildContext context) {
    final posts = socList(crm['posts']).where((p) => p['platform'] == platform).toList();
    final rules = socList(crm['rules']).where((r) => r['platform'] == 'all' || r['platform'] == platform).toList();
    final approval = socMap(hub['agent'])['requireApproval'] == true;
    final t = Theme.of(context).textTheme;
    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: FloatingActionButton.extended(
        heroTag: 'social-create-$platform',
        onPressed: () => _compose(context),
        icon: const Icon(Icons.add),
        label: const Text('Create post'),
      ),
      body: socPage(reload, [
        SocHeading('$_name posts',
            help: approval
                ? 'Every post waits for your approval before it is published.'
                : 'Publish now, schedule for later, or save a draft.'),
        if (posts.isEmpty)
          SocEmpty(Icons.photo_library_outlined, 'No posts yet', 'Make your first one in four easy steps.',
              action: FilledButton.icon(
                  onPressed: () => _compose(context), icon: const Icon(Icons.add), label: const Text('Create post'))),
        for (final p in posts.take(30))
          Card(
            margin: const EdgeInsets.only(bottom: 10),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 12, 4, 6),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  if (socStr(p['mediaUrl']).isNotEmpty && p['mediaType'] != 'REELS')
                    Padding(
                      padding: const EdgeInsets.only(right: 12),
                      child: ClipRRect(
                          borderRadius: BorderRadius.circular(10),
                          child: SizedBox.square(dimension: 56, child: NetImg(socStr(p['mediaUrl'])))),
                    ),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Wrap(spacing: 6, runSpacing: 4, children: [
                        if (_ig) Pill(_typeLabel[p['mediaType'] ?? 'IMAGE'] ?? 'Post', socGrey),
                        Pill(_postStatus[p['status']]?.$1 ?? socStr(p['status']),
                            _postStatus[p['status']]?.$2 ?? socGrey),
                      ]),
                      const SizedBox(height: 6),
                      Text(socStr(p['caption']).isEmpty ? '(no caption)' : socStr(p['caption']),
                          maxLines: 2, overflow: TextOverflow.ellipsis),
                      if (socStr(p['error']).isNotEmpty)
                        Text(socStr(p['error']), style: t.bodySmall?.copyWith(color: socRed)),
                      const SizedBox(height: 2),
                      Text(
                          p['publishedAt'] is num
                              ? 'Published ${socAgo(p['publishedAt'])}'
                              : p['scheduledAt'] is num
                                  ? 'For ${fmtDateTime(p['scheduledAt'])}'
                                  : 'Not scheduled',
                          style: t.labelSmall),
                    ]),
                  ),
                ]),
                Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                  if (p['status'] != 'published' && p['status'] != 'publishing')
                    TextButton.icon(
                        onPressed: () => _compose(context, post: p),
                        icon: const Icon(Icons.edit_outlined, size: 18),
                        label: const Text('Edit')),
                  IconButton(
                    tooltip: 'Delete post',
                    icon: const Icon(Icons.delete_outline, color: socRed),
                    onPressed: () async {
                      if (await confirm(context, 'Remove this post from the list?',
                              p['status'] == 'published' ? 'It stays on $_name; only the app forgets it.' : null, 'Remove') &&
                          context.mounted) {
                        await socRun(context, 'removeSocialPost', [p['id']], reload: reload, msg: 'Post removed');
                      }
                    },
                  ),
                  if (p['status'] == 'pending')
                    Padding(
                      padding: const EdgeInsets.only(left: 4, right: 8),
                      child: FilledButton.icon(
                          onPressed: () => _approve(context, p),
                          icon: const Icon(Icons.check, size: 18),
                          label: const Text('Approve')),
                    ),
                ]),
              ]),
            ),
          ),
        if (_ig)
          _Planner(
            posts: posts,
            events: socStr(socMap(hub['agent'])['events']),
            ai: hub['ai'] == true,
            onUse: (topic, when) => _compose(context, topic: topic, when: when),
          ),
        _Rules(platform: platform, rules: rules, reload: reload),
      ]),
    );
  }
}

/* ---------------- Content calendar ---------------- */

class _Planner extends StatefulWidget {
  final List posts;
  final String events;
  final bool ai;
  final void Function(String topic, DateTime when) onUse;
  const _Planner({required this.posts, required this.events, required this.ai, required this.onUse});
  @override
  State<_Planner> createState() => _PlannerState();
}

class _PlannerState extends State<_Planner> {
  DateTime _first = DateTime(DateTime.now().year, DateTime.now().month);
  final List<Map> _ideas = [];
  bool _busy = false;

  String get _month => '${_first.year}-${_two(_first.month)}';

  /// "MM-DD Name" (every year) or "YYYY-MM-DD Name" lines → dated events of one year (same rule as the website).
  List<(String, String)> _eventsOf(int year) => [
        for (final line in widget.events.split('\n'))
          if (RegExp(r'^(?:(\d{4})-)?(\d{2})-(\d{2})\s+(.+)$').firstMatch(line.trim()) case final m?)
            if (m[1] == null || int.parse(m[1]!) == year) ('$year-${m[2]}-${m[3]}', m[4]!.trim()),
      ];

  Future<void> _suggest() async {
    if (!widget.ai) return toast(context, 'AI ideas are not set up yet (the server needs ANTHROPIC_API_KEY).');
    setState(() => _busy = true);
    await socRun(context, 'generateIdeas', [_month], done: (r) {
      final list = socList(r).map(socMap).toList();
      _ideas
        ..removeWhere((i) => socStr(i['date']).startsWith(_month))
        ..addAll(list);
      toast(context, '${list.length} ideas added to the calendar');
    });
    if (mounted) setState(() => _busy = false);
  }

  List _postsOn(String day) => widget.posts.where((p) {
        final at = p['publishedAt'] ?? p['scheduledAt'];
        return at is num && _dayKey(DateTime.fromMillisecondsSinceEpoch(at.toInt())) == day;
      }).toList();

  void _openDay(String day, List<(String, String)> events) {
    final posts = _postsOn(day), ideas = _ideas.where((x) => x['date'] == day).toList();
    final d = DateTime.parse(day);
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (s) => SafeArea(
        child: ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(16, 0, 16, 16), children: [
          Text('${d.day} ${_monthNames[d.month - 1]}', style: Theme.of(s).textTheme.titleLarge),
          const SizedBox(height: 8),
          if (events.isEmpty && posts.isEmpty && ideas.isEmpty)
            Text('Nothing planned for this day yet.', style: Theme.of(s).textTheme.bodySmall),
          for (final e in events)
            ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.celebration_outlined, color: socAmber),
                title: Text(e.$2),
                subtitle: const Text('Special day')),
          for (final p in posts)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: Icon(Icons.circle, size: 12, color: _postStatus[p['status']]?.$2 ?? socGrey),
              title: Text(socStr(p['caption']).isEmpty ? 'Story' : socStr(p['caption']),
                  maxLines: 2, overflow: TextOverflow.ellipsis),
              subtitle: Text(_postStatus[p['status']]?.$1 ?? socStr(p['status'])),
            ),
          for (final x in ideas)
            Card(
              color: socViolet.withValues(alpha: .08),
              child: ListTile(
                leading: const Icon(Icons.lightbulb_outline, color: socViolet),
                title: Text(socStr(x['topic'])),
                subtitle: Text('${x['format']} · ${x['hook']}'),
                trailing: const Icon(Icons.arrow_forward),
                onTap: () {
                  Navigator.pop(s);
                  widget.onUse('${x['topic']} (${x['format']})', DateTime(d.year, d.month, d.day, 10));
                },
              ),
            ),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme, t = Theme.of(context).textTheme;
    final days = DateTime(_first.year, _first.month + 1, 0).day;
    final lead = _first.weekday % 7; // Sunday first, like the website
    final events = _eventsOf(_first.year);
    final today = _dayKey(DateTime.now());
    Widget dot(Color c) => Container(
        width: 6, height: 6, margin: const EdgeInsets.all(1), decoration: BoxDecoration(color: c, shape: BoxShape.circle));

    return Section(
      title: 'Content calendar',
      trailing: FilledButton.tonalIcon(
        onPressed: _busy ? null : _suggest,
        icon: _busy
            ? const SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2))
            : const Icon(Icons.auto_awesome, size: 18),
        label: Text(_busy ? 'Thinking…' : 'Suggest ideas'),
      ),
      children: [
        socHelp(context, 'Your posts and special days in one view. Tap a day to see it; tap an idea to turn it into a post.'),
        Row(children: [
          IconButton(
              tooltip: 'Previous month',
              onPressed: () => setState(() => _first = DateTime(_first.year, _first.month - 1)),
              icon: const Icon(Icons.chevron_left)),
          Expanded(
              child: Text('${_monthNames[_first.month - 1]} ${_first.year}',
                  textAlign: TextAlign.center, style: t.titleSmall)),
          IconButton(
              tooltip: 'Next month',
              onPressed: () => setState(() => _first = DateTime(_first.year, _first.month + 1)),
              icon: const Icon(Icons.chevron_right)),
        ]),
        Row(children: [
          for (final d in const ['S', 'M', 'T', 'W', 'T', 'F', 'S'])
            Expanded(
                child: Text(d,
                    textAlign: TextAlign.center,
                    style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant, fontWeight: FontWeight.w700))),
        ]),
        const SizedBox(height: 4),
        GridView.count(
          crossAxisCount: 7,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 4,
          crossAxisSpacing: 4,
          childAspectRatio: .85,
          children: [
            for (var i = 0; i < lead; i++) const SizedBox(),
            for (var day = 1; day <= days; day++)
              () {
                final key = '$_month-${_two(day)}';
                final ev = events.where((e) => e.$1 == key).toList();
                final posts = _postsOn(key);
                final ideas = _ideas.where((x) => x['date'] == key).length;
                final isToday = key == today;
                return Material(
                  color: isToday ? cs.primaryContainer.withValues(alpha: .5) : cs.surfaceContainerLow,
                  borderRadius: BorderRadius.circular(8),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(8),
                    onTap: () => _openDay(key, ev),
                    child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                      Text('$day',
                          style: t.labelMedium?.copyWith(fontWeight: isToday ? FontWeight.w800 : FontWeight.w500)),
                      const SizedBox(height: 2),
                      Wrap(alignment: WrapAlignment.center, children: [
                        if (ev.isNotEmpty) dot(socAmber),
                        for (final p in posts.take(3)) dot(_postStatus[p['status']]?.$2 ?? socGrey),
                        if (ideas > 0) dot(socViolet),
                      ]),
                    ]),
                  ),
                );
              }(),
          ],
        ),
        const SizedBox(height: 10),
        Wrap(spacing: 12, runSpacing: 4, children: [
          for (final (c, l) in const [
            (socAmber, 'Special day'),
            (socSky, 'Scheduled'),
            (socGreen, 'Published'),
            (socViolet, 'AI idea'),
          ])
            Row(mainAxisSize: MainAxisSize.min, children: [dot(c), const SizedBox(width: 4), Text(l, style: t.labelSmall)]),
        ]),
      ],
    );
  }
}

/* ---------------- Keyword auto-reply rules ---------------- */

class _Rules extends StatelessWidget {
  final String platform;
  final List rules;
  final Future<void> Function() reload;
  const _Rules({required this.platform, required this.rules, required this.reload});

  String get _name => platform == 'instagram' ? 'Instagram' : 'Facebook';

  Future<void> _form(BuildContext context, [Map? r]) async {
    r ??= const {};
    final rule = r;
    var plat = socStr(r['platform'] ?? platform),
        appliesTo = socStr(r['appliesTo'] ?? 'both'),
        matchType = socStr(r['matchType'] ?? 'contains');
    var autoLike = r['autoLike'] == true, autoDm = r['autoDm'] ?? true;
    final name = TextEditingController(text: socStr(r['name'])),
        keywords = TextEditingController(
            text: r.isEmpty ? 'price, cost, how much, link' : socList(r['keywords']).join(', ')),
        replies = TextEditingController(
            text: r.isEmpty ? "We've sent you the details in DM ✨" : socList(r['replyTemplates']).join('\n')),
        dm = TextEditingController(text: r.isEmpty ? 'Here is the link: {{link}}' : socStr(r['autoDmTemplate']));
    Widget drop(String label, String value, Map<String, String> opts, ValueChanged<String> on) => Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: DropdownButtonFormField<String>(
            initialValue: opts.containsKey(value) ? value : null,
            isExpanded: true,
            decoration: InputDecoration(labelText: label),
            items: [for (final e in opts.entries) DropdownMenuItem(value: e.key, child: Text(e.value))],
            onChanged: (v) => v == null ? null : on(v),
          ),
        );
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (s) => StatefulBuilder(
        builder: (s, set) => Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.of(s).viewInsets.bottom + 20),
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(rule.isEmpty ? 'New $_name auto-reply rule' : 'Edit auto-reply rule',
                  style: Theme.of(s).textTheme.titleLarge),
              const SizedBox(height: 12),
              AdminField(name, 'Name (e.g. Price question)'),
              drop('Platform', plat, const {'all': 'Instagram & Facebook', 'instagram': 'Instagram', 'facebook': 'Facebook'},
                  (v) => set(() => plat = v)),
              drop('Applies to', appliesTo, const {'both': 'Comments & DMs', 'comments': 'Comments only', 'dms': 'DMs only'},
                  (v) => set(() => appliesTo = v)),
              drop('Match', matchType,
                  const {'contains': 'Contains a keyword', 'exact': 'Exact keyword', 'all': 'Every message'},
                  (v) => set(() => matchType = v)),
              if (matchType != 'all') AdminField(keywords, 'Keywords (comma separated)'),
              AdminField(replies, 'Reply messages (one per line, picked at random)', lines: 3),
              SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  value: autoDm == true,
                  onChanged: (v) => set(() => autoDm = v),
                  title: const Text('Also send a DM to people who comment')),
              if (autoDm == true) AdminField(dm, 'DM text ({{link}} = your shop link)', lines: 2),
              SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  value: autoLike,
                  onChanged: (v) => set(() => autoLike = v),
                  title: const Text('Auto-like the comment'),
                  subtitle: const Text("Facebook only: Instagram's API does not allow liking comments.")),
              const SizedBox(height: 8),
              ListenableBuilder(
                listenable: name,
                builder: (_, __) => FilledButton(
                    onPressed: name.text.trim().isEmpty ? null : () => Navigator.pop(s, true),
                    child: Text(rule.isEmpty ? 'Create rule' : 'Save rule')),
              ),
            ]),
          ),
        ),
      ),
    );
    if (ok != true || !context.mounted) return;
    List<String> split(String s, Pattern p) => s.split(p).map((k) => k.trim()).where((k) => k.isNotEmpty).toList();
    await socRun(
        context,
        'saveSocialRule',
        [
          {
            if (r['id'] != null) 'id': r['id'],
            'name': name.text.trim(),
            'platform': plat,
            'appliesTo': appliesTo,
            'matchType': matchType,
            'keywords': split(keywords.text, ','),
            'replyTemplates': split(replies.text, '\n'),
            'autoLike': autoLike,
            'autoDm': autoDm,
            'autoDmTemplate': dm.text,
            'enabled': r['enabled'] ?? true,
          }
        ],
        reload: reload,
        msg: r.isEmpty ? 'Rule created' : 'Rule saved');
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        SocHeading('Auto-reply rules',
            help: 'Reply to $_name comments and DMs that contain a keyword (e.g. “price”, “link”), and send the link in a DM.',
            trailing: IconButton.filledTonal(
                tooltip: 'New rule', onPressed: () => _form(context), icon: const Icon(Icons.add))),
        if (platform == 'instagram')
          Align(
            alignment: Alignment.centerLeft,
            child: ActionChip(
              avatar: const Icon(Icons.bolt, size: 18),
              label: const Text('Add the price-comment preset'),
              onPressed: () => socRun(
                  context,
                  'saveSocialRule',
                  [
                    {
                      'name': 'IG Comment Price → Auto DM',
                      'platform': 'instagram',
                      'appliesTo': 'comments',
                      'matchType': 'contains',
                      'keywords': ['price', 'pp', 'rate', 'link', 'details'],
                      'replyTemplates': ['Sent you the price & link in DM! Check your inbox ✨'],
                      'autoLike': false,
                      'autoDm': true,
                      'autoDmTemplate': 'Thanks for commenting ❤️ Here is our collection link: {{link}}',
                      'enabled': true,
                    }
                  ],
                  reload: reload,
                  msg: 'Instagram comment auto-reply created'),
            ),
          ),
        const SizedBox(height: 8),
        if (rules.isEmpty)
          const SocEmpty(Icons.quickreply_outlined, 'No auto-reply rules yet',
              'Answer “price?” and “link?” comments automatically. Add a rule or the preset above.'),
        for (final r in rules)
          Card(
            margin: const EdgeInsets.only(bottom: 8),
            child: ListTile(
              onTap: () => _form(context, r),
              contentPadding: const EdgeInsets.only(left: 4, right: 4),
              leading: Switch(
                value: r['enabled'] != false,
                onChanged: (v) =>
                    socRun(context, 'toggleSocialRule', [r['id'], v], reload: reload, msg: v ? 'Rule enabled' : 'Rule disabled'),
              ),
              title: Text(socStr(r['name']), maxLines: 1, overflow: TextOverflow.ellipsis),
              subtitle: Text(
                  '${r['matchType'] == 'all' ? 'Every message' : socList(r['keywords']).join(', ')} → '
                  '${socList(r['replyTemplates']).isEmpty ? '—' : socList(r['replyTemplates']).first}\n'
                  '${r['appliesTo'] == 'both' ? 'Comments & DMs' : r['appliesTo']} · used ${r['triggerCount'] ?? 0}×',
                  maxLines: 3,
                  overflow: TextOverflow.ellipsis),
              isThreeLine: true,
              trailing: IconButton(
                tooltip: 'Delete rule',
                icon: const Icon(Icons.delete_outline, color: socRed),
                onPressed: () async {
                  if (await confirm(context, 'Delete rule “${r['name']}”?', null, 'Delete') && context.mounted) {
                    await socRun(context, 'removeSocialRule', [r['id']], reload: reload, msg: 'Rule deleted');
                  }
                },
              ),
            ),
          ),
      ]);
}

/* ---------------- Post composer: 1 type · 2 photo · 3 caption · 4 when ---------------- */

/// Pops `true` when something was saved.
class PostComposer extends StatefulWidget {
  final String platform;
  final List products;
  final bool ai, requireApproval;
  final int? bestHour;
  final Map? post;
  final String? topic;
  final DateTime? when;
  const PostComposer(
      {super.key,
      required this.platform,
      required this.products,
      required this.ai,
      required this.requireApproval,
      this.bestHour,
      this.post,
      this.topic,
      this.when});
  @override
  State<PostComposer> createState() => _PostComposerState();
}

const _types = [
  ('IMAGE', 'Post', '1 photo in feed', Icons.image_outlined),
  ('CAROUSEL', 'Carousel', '2–20 photos, swipe', Icons.collections_outlined),
  ('REELS', 'Reel', 'Short video', Icons.movie_outlined),
  ('STORIES', 'Story', 'Gone in 24 hours', Icons.donut_large_outlined),
];
const _tones = [('trendy', 'Trendy'), ('festive', 'Festive'), ('gujarati', 'ગુજરાતી'), ('minimal', 'Simple')];

class _PostComposerState extends State<PostComposer> {
  late final Map _old = widget.post ?? const {};
  late String _type = socStr(_old['mediaType']).isEmpty ? 'IMAGE' : socStr(_old['mediaType']);
  late String _media = socStr(_old['mediaUrl']);
  late List<String> _more = socList(_old['mediaUrls']).map(socStr).toList();
  late final _caption = TextEditingController(text: socStr(_old['caption'])),
      _alt = TextEditingController(text: socStr(_old['altText'])),
      _link = TextEditingController(text: socStr(_old['mediaUrl'])),
      _topic = TextEditingController(text: widget.topic ?? '');
  late DateTime? _at = _old['scheduledAt'] is num && _old['scheduledAt'] > DateTime.now().millisecondsSinceEpoch
      ? DateTime.fromMillisecondsSinceEpoch((_old['scheduledAt'] as num).toInt())
      : widget.when;
  late String _when = _at != null ? 'schedule' : 'draft';
  String _prodId = '', _tone = '', _busy = '';
  Map? _aiResult;
  bool _saved = false;

  bool get _ig => widget.platform == 'instagram';
  String get _type2 => _ig ? _type : 'IMAGE';
  List<String> get _images => [_media, if (_type2 == 'CAROUSEL') ..._more].where((u) => u.isNotEmpty).toList();
  Map? get _prod => widget.products.cast<Map?>().firstWhere((p) => socStr(p?['id']) == _prodId, orElse: () => null);
  bool get _dirty => _caption.text.isNotEmpty || _media.isNotEmpty;

  @override
  void dispose() {
    for (final c in [_caption, _alt, _link, _topic]) {
      c.dispose();
    }
    super.dispose();
  }

  int _off(Map? p) {
    if (p == null) return 0;
    final mrp = socNum(p['mrp']), price = socNum(p['price']);
    return mrp > price ? ((mrp - price) / mrp * 100).round() : 0;
  }

  Future<String?> _upload(String data) async {
    try {
      final r = await Api.post('admin/uploadPostMedia', [
        {
          'fields': <String, String>{},
          'files': {
            'file': [await jpegDataUrl(data)]
          }
        }
      ]);
      final url = socStr(socMap(r)['url']);
      return url.isEmpty ? null : url;
    } catch (e) {
      if (mounted) toast(context, '$e');
      return null;
    }
  }

  Future<void> _pick() async {
    final files = _type2 == 'CAROUSEL'
        ? await pickPhotos(max: 20 - _images.length)
        : [if (await pickPhoto() case final f?) f];
    if (files.isEmpty || !mounted) return;
    final urls = <String>[];
    for (final (i, f) in files.indexed) {
      setState(() => _busy = files.length > 1 ? 'Uploading ${i + 1} of ${files.length}…' : 'Uploading…');
      final u = await _upload(await dataUrl(f));
      if (u != null) urls.add(u);
    }
    if (!mounted) return;
    setState(() {
      _busy = '';
      if (urls.isEmpty) return;
      final all = [..._images, ...urls];
      if (_type2 == 'CAROUSEL') {
        _media = all.first;
        _more = all.skip(1).take(19).toList();
      } else {
        _media = urls.first;
      }
      _link.text = _media;
    });
    if (urls.isNotEmpty) toast(context, urls.length == 1 ? 'Photo added' : '${urls.length} photos added');
  }

  void _remove(int i) => setState(() {
        final rest = [..._images]..removeAt(i);
        _media = rest.isEmpty ? '' : rest.first;
        _more = rest.skip(1).toList();
        _link.text = _media;
      });

  /// 1080×1080 promo poster, same layout as the website's canvas.
  Future<void> _poster() async {
    setState(() => _busy = 'Making the promo image…');
    final p = _prod, off = _off(p);
    final rec = ui.PictureRecorder();
    final c = Canvas(rec);
    c.drawRect(
        const Rect.fromLTWH(0, 0, 1080, 1080),
        Paint()
          ..shader = ui.Gradient.linear(const Offset(0, 0), const Offset(1080, 1080),
              const [Color(0xFF18181B), Color(0xFF3F1D38), Color(0xFF7C2D12)], const [0, 0.5, 1]));
    c.drawRect(const Rect.fromLTWH(70, 70, 940, 940), Paint()..color = const Color(0x14FFFFFF));
    void text(String s, double baseline, double size, Color color, {bool bold = true}) {
      final tp = TextPainter(
        text: TextSpan(
            text: s, style: TextStyle(fontSize: size, color: color, fontWeight: bold ? FontWeight.bold : FontWeight.normal)),
        textAlign: TextAlign.center,
        textDirection: TextDirection.ltr,
        maxLines: 1,
      )..layout(maxWidth: 1000);
      tp.paint(c, Offset(540 - tp.width / 2, baseline - tp.computeDistanceToActualBaseline(TextBaseline.alphabetic)));
    }

    text(p?['isNew'] == true ? 'NEW ARRIVAL' : 'FEATURED STYLE', 220, 36, const Color(0xFFFBBF24));
    final name = p != null ? socStr(p['name']) : (_topic.text.trim().isEmpty ? 'New Collection' : _topic.text.trim());
    text(name.length > 26 ? name.substring(0, 26) : name, 440, 68, Colors.white);
    if (p != null) {
      text('₹${p['price']}', 580, 86, const Color(0xFF34D399));
      if (off > 0) {
        c.drawRect(const Rect.fromLTWH(390, 640, 300, 76), Paint()..color = const Color(0xFFF43F5E));
        text('$off% OFF', 692, 40, Colors.white);
      }
    }
    text("Comment 'PRICE' to get the link in DM!", 880, 34, const Color(0xBFFFFFFF), bold: false);
    final img = await rec.endRecording().toImage(1080, 1080);
    final bytes = await img.toByteData(format: ui.ImageByteFormat.png);
    final url = await _upload('data:image/png;base64,${base64Encode(bytes!.buffer.asUint8List())}');
    if (!mounted) return;
    setState(() {
      _busy = '';
      if (url != null) _media = _link.text = url;
    });
    if (url != null) toast(context, 'Promo image attached');
  }

  Future<void> _writeWithAi() async {
    if (!widget.ai) {
      return toast(context, 'AI writing is not set up yet (the server needs ANTHROPIC_API_KEY). Use a ready template for now.');
    }
    if (_topic.text.trim().isEmpty && _prod == null) return toast(context, 'Say what the post is about, or pick a product');
    FocusScope.of(context).unfocus();
    setState(() => _busy = 'ai');
    await socRun(context, 'generateCaptions', [
      {
        'topic': _topic.text.trim(),
        if (_prodId.isNotEmpty) 'productId': _prodId,
        'format': _type2 == 'REELS' ? 'reel' : _type2 == 'STORIES' ? 'story' : 'post',
      }
    ], done: (r) {
      final m = socMap(r), caps = socList(m['captions']);
      _aiResult = m;
      if (caps.isNotEmpty) _caption.text = socStr(caps.first);
      if (_alt.text.isEmpty) _alt.text = socStr(m['altText']);
      toast(context, '${caps.length} captions ready: pick the one you like');
    });
    if (mounted) setState(() => _busy = '');
  }

  void _template(String tone) {
    final p = _prod, off = _off(p);
    final title = p != null ? socStr(p['name']) : (_topic.text.trim().isEmpty ? 'New Arrival Collection' : _topic.text.trim());
    final price = p != null ? '₹${p['price']}${off > 0 ? ' ($off% OFF!)' : ''}' : 'Special Launch Offer';
    setState(() {
      _tone = tone;
      _caption.text = switch (tone) {
        'trendy' =>
          '✨ NEW DROP ALERT ✨\n\nUpgrade your wardrobe with $title — now at $price!\n\n💬 Comment "LINK" or "PRICE" below & we\'ll DM you directly!\n\n#NewArrival #FashionIndia #TrendingStyle #ShopNow #OOTD',
        'festive' =>
          '🪔 FESTIVE SPECIAL 🪔\n\nShine bright this season with $title ✨\nSpecial Price: $price\n\nLimited stock! Comment "PRICE" to grab yours before it\'s gone 🛍️\n\n#FestiveWear #EthnicFashion #IndianWear #SaleAlert',
        'gujarati' =>
          '🌟 નવું કલેક્શન આવી ગયું છે! 🌟\n\n$title — માત્ર $price માં!\n\nઓર્ડર કરવા માટે નીચે "PRICE" કોમેન્ટ કરો અથવા DM કરો 📩\n\n#NewCollection #GujaratFashion #ShopLocal #Trending',
        _ => '$title.\nAvailable now for $price.\n\nComment "LINK" for direct checkout.',
      };
    });
  }

  /// Next time at the best IST hour, at least an hour from now (website nextSlot).
  DateTime _bestSlot(int hour) {
    const ist = Duration(minutes: 330);
    final now = DateTime.now().toUtc(), n = now.add(ist);
    var t = DateTime.utc(n.year, n.month, n.day, hour).subtract(ist);
    while (t.isBefore(now.add(const Duration(hours: 1)))) {
      t = t.add(const Duration(days: 1));
    }
    return t.toLocal();
  }

  Future<void> _pickTime() async {
    final now = DateTime.now();
    final day = await showDatePicker(
        context: context,
        firstDate: now,
        lastDate: now.add(const Duration(days: 365)),
        initialDate: _at != null && _at!.isAfter(now) ? _at! : now);
    if (day == null || !mounted) return;
    final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(_at ?? now.add(const Duration(hours: 1))));
    if (time == null) return;
    setState(() => _at = DateTime(day.year, day.month, day.day, time.hour, time.minute));
  }

  Future<void> _submit() async {
    final type = _type2;
    if (_ig && _media.isEmpty) {
      return toast(context, type == 'REELS' ? 'Paste the public link of your reel video (MP4)' : 'Add a photo first (step 2)');
    }
    if (type == 'CAROUSEL' && _more.isEmpty) return toast(context, 'A carousel needs at least 2 photos');
    if (type != 'STORIES' && _caption.text.trim().isEmpty) return toast(context, 'Write a caption first (step ${_ig ? 3 : 2})');
    if (_when == 'schedule' && _at == null) return toast(context, 'Pick a date and time, or choose “Save as draft”');
    if (_when == 'schedule' && _at!.isBefore(DateTime.now())) return toast(context, 'That time has passed. Pick a later time.');
    if (_when == 'now' &&
        !widget.requireApproval &&
        !await confirm(context, 'Publish now?', 'It goes live on ${_ig ? 'Instagram' : 'Facebook'} right away.', 'Publish')) {
      return;
    }
    if (!mounted) return;
    setState(() => _busy = 'save');
    final ok = await socRun(
        context,
        'publishSocialPost',
        [
          {
            if (_old['id'] != null) 'id': _old['id'],
            'platform': widget.platform,
            'caption': _caption.text.trim(),
            if (_media.isNotEmpty) 'mediaUrl': _media,
            if (_ig) 'mediaType': type,
            'mediaUrls': _more,
            'altText': _alt.text.trim(),
            if (_when == 'schedule') 'scheduledAt': _at!.toUtc().toIso8601String(),
            'publishNow': _when == 'now',
          }
        ],
        msg: (r) => _result[socMap(r)['result']] ?? 'Saved');
    if (!mounted) return;
    setState(() => _busy = '');
    if (ok) {
      _saved = true;
      Navigator.pop(context, true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme, t = Theme.of(context).textTheme;
    final type = _type2, steps = _ig ? 4 : 3;
    int at(int n) => _ig ? n : n - 1;
    final caps = socList(_aiResult?['captions']);
    final reel = socMap(_aiResult?['reel']);
    final partnership = RegExp(r'influencer|sponsor|collab|paid partnership|brand ambassador|gifted|#ad\b', caseSensitive: false)
        .hasMatch('${_caption.text} ${_topic.text}');
    final working = _busy.isNotEmpty && _busy != 'ai';
    final cta = _busy == 'save'
        ? 'Saving…'
        : _when == 'draft'
            ? 'Save as draft'
            : widget.requireApproval
                ? 'Send for approval'
                : _when == 'now'
                    ? 'Publish now'
                    : 'Schedule post';
    Widget selectable(bool on, VoidCallback tap, Widget child) => Material(
          color: on ? cs.primary.withValues(alpha: .08) : cs.surface,
          shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
              side: BorderSide(color: on ? cs.primary : cs.outlineVariant, width: on ? 2 : 1)),
          child: InkWell(borderRadius: BorderRadius.circular(14), onTap: tap, child: child),
        );

    return PopScope(
      canPop: _saved || !_dirty,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        if (await confirm(context, 'Discard this post?', 'Your changes are not saved.', 'Discard') && context.mounted) {
          _saved = true;
          Navigator.pop(context);
        }
      },
      child: Scaffold(
        appBar: AppBar(
          title: Text('${_old.isEmpty ? 'Create' : 'Edit'} ${_ig ? 'Instagram' : 'Facebook'} post'),
          bottom: working
              ? const PreferredSize(preferredSize: Size.fromHeight(3), child: LinearProgressIndicator(minHeight: 3))
              : null,
        ),
        body: ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 24), children: [
          if (_ig)
            _Step(1, steps, 'What are you posting?', [
              for (var row = 0; row < 2; row++)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Row(children: [
                    for (final (id, label, hint, icon) in _types.skip(row * 2).take(2))
                      Expanded(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 4),
                          child: selectable(
                            type == id,
                            () => setState(() => _type = id),
                            Padding(
                              padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
                              child: Column(children: [
                                Icon(icon, color: type == id ? cs.primary : cs.onSurfaceVariant),
                                const SizedBox(height: 4),
                                Text(label, style: const TextStyle(fontWeight: FontWeight.w700)),
                                Text(hint, style: t.labelSmall, textAlign: TextAlign.center),
                              ]),
                            ),
                          ),
                        ),
                      ),
                  ]),
                ),
            ]),
          _Step(
              at(2),
              steps,
              type == 'REELS'
                  ? 'Add your video'
                  : type == 'CAROUSEL'
                      ? 'Add your photos'
                      : _ig
                          ? 'Add your photo'
                          : 'Add a photo (optional)',
              [
                if (type == 'REELS')
                  TextField(
                    controller: _link,
                    keyboardType: TextInputType.url,
                    onChanged: (v) => setState(() => _media = v.trim()),
                    decoration: const InputDecoration(
                        labelText: 'Video link',
                        hintText: 'https://…/reel.mp4',
                        helperText: 'Public link of your MP4 video (for example Cloudinary). Vertical 9:16 works best.',
                        helperMaxLines: 3),
                  )
                else ...[
                  if (_images.isNotEmpty)
                    GridView.count(
                      crossAxisCount: 3,
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      mainAxisSpacing: 8,
                      crossAxisSpacing: 8,
                      children: [
                        for (final (i, u) in _images.indexed)
                          ClipRRect(
                            borderRadius: BorderRadius.circular(12),
                            child: Stack(fit: StackFit.expand, children: [
                              NetImg(u),
                              if (type == 'CAROUSEL')
                                Positioned(
                                    left: 6,
                                    top: 6,
                                    child: CircleAvatar(
                                        radius: 11,
                                        backgroundColor: Colors.black54,
                                        child: Text('${i + 1}',
                                            style: const TextStyle(color: Colors.white, fontSize: 11)))),
                              Positioned(
                                right: 2,
                                top: 2,
                                child: IconButton.filled(
                                  tooltip: 'Remove photo ${i + 1}',
                                  style: IconButton.styleFrom(
                                      backgroundColor: Colors.black54, minimumSize: const Size(30, 30), padding: EdgeInsets.zero),
                                  iconSize: 16,
                                  onPressed: () => _remove(i),
                                  icon: const Icon(Icons.close, color: Colors.white),
                                ),
                              ),
                            ]),
                          ),
                      ],
                    ),
                  if (type == 'CAROUSEL' ? _images.length < 20 : _images.isEmpty) ...[
                    const SizedBox(height: 8),
                    selectable(
                      false,
                      working ? () {} : _pick,
                      Padding(
                        padding: const EdgeInsets.all(20),
                        child: Column(children: [
                          working
                              ? const SizedBox.square(dimension: 28, child: CircularProgressIndicator(strokeWidth: 3))
                              : Icon(Icons.add_photo_alternate_outlined, size: 32, color: cs.primary),
                          const SizedBox(height: 6),
                          Text(
                              working
                                  ? _busy
                                  : type == 'CAROUSEL'
                                      ? (_images.isEmpty ? 'Choose 2 to 20 photos' : 'Add more photos')
                                      : 'Choose a photo',
                              style: const TextStyle(fontWeight: FontWeight.w700)),
                          Text('From your gallery · square or 4:5 looks best', style: t.labelSmall),
                        ]),
                      ),
                    ),
                  ],
                  const SizedBox(height: 8),
                  if (_images.isEmpty)
                    OutlinedButton.icon(
                      onPressed: working ? null : _poster,
                      icon: const Icon(Icons.auto_fix_high, size: 18),
                      label: Text(_prod != null
                          ? 'Make a promo image of ${socStr(_prod!['name']).length > 24 ? socStr(_prod!['name']).substring(0, 24) : _prod!['name']}'
                          : 'Make a promo image'),
                    ),
                  ExpansionTile(
                    tilePadding: EdgeInsets.zero,
                    title: Text('Paste a link instead', style: t.bodySmall),
                    children: [
                      TextField(
                        controller: _link,
                        keyboardType: TextInputType.url,
                        onChanged: (v) => setState(() => _media = v.trim()),
                        decoration: const InputDecoration(labelText: 'Image link', hintText: 'https://…/photo.jpg', isDense: true),
                      ),
                      const SizedBox(height: 8),
                    ],
                  ),
                  if (_ig && type == 'IMAGE' && _images.isNotEmpty)
                    AdminField(_alt, 'Describe the photo (optional, helps blind users)',
                        help: 'e.g. A girl wearing a pink embroidered kurti'),
                ],
              ]),
          _Step(at(3), steps, type == 'STORIES' ? 'Story idea (optional)' : 'Write the caption', [
            Card(
              margin: EdgeInsets.zero,
              color: cs.surfaceContainerHighest.withValues(alpha: .5),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Row(children: [
                    Icon(Icons.auto_fix_high, size: 18, color: cs.primary),
                    const SizedBox(width: 6),
                    const Text('Get help writing it', style: TextStyle(fontWeight: FontWeight.w700)),
                  ]),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _topic,
                    maxLength: 300,
                    onChanged: (_) => setState(() {}),
                    decoration: const InputDecoration(
                        labelText: 'What is it about?', hintText: 'e.g. Diwali kurti collection', isDense: true, counterText: ''),
                  ),
                  const SizedBox(height: 10),
                  if (widget.products.isNotEmpty)
                    DropdownButtonFormField<String>(
                      initialValue: _prodId,
                      isExpanded: true,
                      decoration: const InputDecoration(labelText: 'Product (optional)', isDense: true),
                      items: [
                        const DropdownMenuItem(value: '', child: Text('No product')),
                        for (final p in widget.products)
                          DropdownMenuItem(
                              value: socStr(p['id']),
                              child: Text('${p['name']} (₹${p['price']})', overflow: TextOverflow.ellipsis)),
                      ],
                      onChanged: (v) => setState(() => _prodId = v ?? ''),
                    ),
                  const SizedBox(height: 10),
                  FilledButton.icon(
                    onPressed: _busy.isNotEmpty ? null : _writeWithAi,
                    icon: _busy == 'ai'
                        ? const SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2))
                        : const Icon(Icons.auto_awesome, size: 18),
                    label: Text(_busy == 'ai' ? 'Writing… please wait' : widget.ai ? 'Write 3 with AI' : 'Write 3 with AI (not set up)'),
                  ),
                  const SizedBox(height: 8),
                  Text('or a ready template:', style: t.labelSmall),
                  const SizedBox(height: 4),
                  Wrap(spacing: 8, runSpacing: 4, children: [
                    for (final (id, label) in _tones)
                      ChoiceChip(
                          label: Text(label),
                          selected: _tone == id && _caption.text.isNotEmpty,
                          onSelected: (_) => _template(id)),
                  ]),
                  if (caps.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    for (final (i, c) in caps.indexed)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: selectable(
                          _caption.text == socStr(c),
                          () => setState(() => _caption.text = socStr(c)),
                          Padding(
                            padding: const EdgeInsets.all(10),
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Row(children: [
                                if (_caption.text == socStr(c)) Icon(Icons.check_circle, size: 16, color: cs.primary),
                                if (_caption.text == socStr(c)) const SizedBox(width: 4),
                                Text('Option ${i + 1}', style: const TextStyle(fontWeight: FontWeight.w700)),
                              ]),
                              const SizedBox(height: 4),
                              Text(socStr(c), maxLines: 5, overflow: TextOverflow.ellipsis, style: t.bodySmall),
                            ]),
                          ),
                        ),
                      ),
                  ],
                  if (reel.isNotEmpty)
                    Card(
                      margin: const EdgeInsets.only(top: 4),
                      child: Padding(
                        padding: const EdgeInsets.all(10),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          const Text('Reel script', style: TextStyle(fontWeight: FontWeight.w700)),
                          const SizedBox(height: 4),
                          Text('Hook (first 3 seconds): ${reel['hook']}', style: t.bodySmall),
                          for (final (i, s) in socList(reel['scenes']).indexed) Text('${i + 1}. $s', style: t.bodySmall),
                          if (socList(reel['onScreen']).isNotEmpty)
                            Text('On-screen text: ${socList(reel['onScreen']).join(' · ')}', style: t.bodySmall),
                        ]),
                      ),
                    ),
                ]),
              ),
            ),
            if (type != 'STORIES') ...[
              const SizedBox(height: 12),
              TextField(
                controller: _caption,
                minLines: 5,
                maxLines: 12,
                maxLength: 2200,
                onChanged: (_) => setState(() {}),
                decoration: const InputDecoration(
                    labelText: 'Caption', hintText: 'Write your caption here, or use the help above', alignLabelWithHint: true),
              ),
            ],
            if (partnership)
              const Card(
                color: Color(0xFFFFFBEB),
                child: ListTile(
                  leading: Icon(Icons.handshake_outlined, color: socAmber),
                  title: Text('Looks like a sponsored post'),
                  subtitle: Text('Instagram requires the “Paid partnership” label: add it in the Instagram app after publishing.'),
                ),
              ),
          ]),
          _Step(at(4), steps, 'When should it go out?', [
            SegmentedButton<String>(
              showSelectedIcon: false,
              segments: const [
                ButtonSegment(value: 'draft', label: Text('Draft'), icon: Icon(Icons.edit_outlined)),
                ButtonSegment(value: 'schedule', label: Text('Schedule'), icon: Icon(Icons.event_outlined)),
                ButtonSegment(value: 'now', label: Text('Post now'), icon: Icon(Icons.send_outlined)),
              ],
              selected: {_when},
              onSelectionChanged: (s) => setState(() => _when = s.first),
            ),
            if (_when == 'schedule') ...[
              const SizedBox(height: 8),
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.schedule),
                title: Text(_at == null ? 'Pick a date and time' : fmtDateTime(_at!.millisecondsSinceEpoch)),
                trailing: TextButton(onPressed: _pickTime, child: Text(_at == null ? 'Pick' : 'Change')),
                onTap: _pickTime,
              ),
              if (widget.bestHour != null)
                Align(
                  alignment: Alignment.centerLeft,
                  child: ActionChip(
                    avatar: const Icon(Icons.bolt, size: 18),
                    label: Text('Best time: ${_two(widget.bestHour!)}:00'),
                    onPressed: () => setState(() => _at = _bestSlot(widget.bestHour!)),
                  ),
                ),
            ],
            if (_when != 'draft' && widget.requireApproval)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: socHelp(context, 'It waits for your Approve tap in the posts list before it goes out.'),
              ),
          ]),
          Text('PREVIEW', style: t.labelSmall?.copyWith(letterSpacing: 1.2, color: cs.onSurfaceVariant)),
          const SizedBox(height: 8),
          Center(child: _Preview(type: type, image: _images.isEmpty ? null : _images.first, count: _images.length, caption: _caption.text, ig: _ig)),
        ]),
        bottomNavigationBar: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
            child: FilledButton(
              style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)),
              onPressed: _busy.isNotEmpty ? null : _submit,
              child: _busy == 'save'
                  ? const Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                      SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2)),
                      SizedBox(width: 10),
                      Text('Working on it… please wait'),
                    ])
                  : Text(cta),
            ),
          ),
        ),
      ),
    );
  }
}

class _Step extends StatelessWidget {
  final int n, of;
  final String title;
  final List<Widget> children;
  const _Step(this.n, this.of, this.title, this.children);
  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Semantics(
      container: true,
      label: 'Step $n of $of: $title',
      child: Padding(
        padding: const EdgeInsets.only(bottom: 24),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            CircleAvatar(
                radius: 13,
                backgroundColor: cs.onSurface,
                child: Text('$n', style: TextStyle(color: cs.surface, fontSize: 13, fontWeight: FontWeight.w700))),
            const SizedBox(width: 10),
            Expanded(child: Text(title, style: Theme.of(context).textTheme.titleSmall)),
          ]),
          const SizedBox(height: 10),
          ...children,
        ]),
      ),
    );
  }
}

/// How it will look in the feed: a quick check before publishing.
class _Preview extends StatelessWidget {
  final String type, caption;
  final String? image;
  final int count;
  final bool ig;
  const _Preview({required this.type, required this.image, required this.count, required this.caption, required this.ig});
  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final tall = type == 'REELS' || type == 'STORIES';
    return Container(
      width: tall ? 220 : 300,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
          color: cs.surface, borderRadius: BorderRadius.circular(16), border: Border.all(color: cs.outlineVariant)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.all(10),
          child: Row(children: [
            const SocialBrandIcon('instagram', size: 24),
            const SizedBox(width: 8),
            Text('Your ${ig ? 'account' : 'page'}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12)),
          ]),
        ),
        AspectRatio(
          aspectRatio: tall ? 9 / 16 : 1,
          child: Stack(fit: StackFit.expand, children: [
            image != null && type != 'REELS'
                ? NetImg(image)
                : Container(
                    color: cs.surfaceContainerHighest,
                    child: Icon(type == 'REELS' ? Icons.movie_outlined : Icons.image_outlined, size: 36, color: cs.onSurfaceVariant)),
            if (count > 1)
              Positioned(
                right: 8,
                top: 8,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: BoxDecoration(color: Colors.black54, borderRadius: BorderRadius.circular(10)),
                  child: Text('1/$count', style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700)),
                ),
              ),
          ]),
        ),
        if (type != 'STORIES')
          Padding(
            padding: const EdgeInsets.all(10),
            child: Text(caption.isEmpty ? 'Your caption shows here' : caption,
                maxLines: 4,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 12, color: caption.isEmpty ? cs.onSurfaceVariant : null)),
          ),
      ]),
    );
  }
}
