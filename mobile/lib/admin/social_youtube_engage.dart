part of 'social_youtube.dart';

// Comments and Analytics (website YouTubeEngage.tsx). The agent sorts and drafts; a person sends.

const _kinds = {
  'complaint': ('Complaint', _red),
  'lead': ('Wants to buy', _green),
  'question': ('Question', _blue),
  'compliment': ('Praise', _grey),
  'other': ('Comment', _grey),
  'spam': ('Spam', _amber),
  'abusive': ('Abusive', _red),
};

/// Comments that need the owner, most important first (lib/yt-core.ts toAnswer).
List<Map> _toAnswer(List<Map> list) {
  const rank = {'complaint': 0, 'lead': 1, 'question': 2};
  return list
      .where((c) => c['status'] == 'new' && c['held'] != true && c['kind'] != 'spam' && c['kind'] != 'abusive')
      .toList()
    ..sort((a, b) {
      final r = (rank[a['kind']] ?? 3).compareTo(rank[b['kind']] ?? 3);
      return r != 0 ? r : _i(b['at']).compareTo(_i(a['at']));
    });
}

class _Comments extends StatefulWidget {
  final Map y;
  final VoidCallback reload;
  const _Comments({required this.y, required this.reload});
  @override
  State<_Comments> createState() => _CommentsState();
}

class _CommentsState extends State<_Comments> {
  String view = 'answer';

  @override
  Widget build(BuildContext context) {
    final y = widget.y;
    final t = Theme.of(context).textTheme;
    if (y['canEdit'] != true) {
      return _page(widget.reload, [
        _Empty(Icons.forum_outlined, 'Answer comments from here',
            'Reading and answering comments needs the "Manage comments & edit videos" permission.',
            action: FilledButton.icon(
                onPressed: () => _openConnect(context, 'manage'),
                icon: const Icon(Icons.lock_open),
                label: const Text('Allow'))),
      ]);
    }
    final cm = _m(y['comments']);
    final list = _l(cm['list']).map(_m).toList();
    final groups = {
      'answer': _toAnswer(list),
      'held': list.where((c) => c['held'] == true && c['status'] != 'hidden').toList(),
      'spam': list
          .where((c) => (c['kind'] == 'spam' || c['kind'] == 'abusive') && c['status'] == 'new' && c['held'] != true)
          .toList(),
      'all': list,
    };
    const names = {'answer': 'To answer', 'held': 'Held for review', 'spam': 'Spam & abuse', 'all': 'All'};
    final shown = groups[view]!;
    void sync() => _run(context, 'syncYtComments', [], widget.reload, ok: 'Comments checked');
    return _page(widget.reload, [
      Row(children: [
        Expanded(
            child: Text(cm.isEmpty ? 'Not checked yet' : 'Checked ${_ago(cm['at'])}',
                style: t.bodySmall)),
        FilledButton.tonalIcon(onPressed: sync, icon: const Icon(Icons.refresh, size: 18), label: const Text('Check for new')),
      ]),
      const SizedBox(height: 8),
      SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(children: [
          for (final k in names.keys)
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: ChoiceChip(
                selected: view == k,
                label: Text('${names[k]} ${groups[k]!.length}'),
                onSelected: (_) => setState(() => view = k),
              ),
            ),
        ]),
      ),
      const SizedBox(height: 8),
      if (view == 'held')
        _hint(context, 'YouTube held these for you to check. Approve shows them on the video; Hide keeps them hidden.'),
      if (shown.isEmpty)
        list.isEmpty
            ? _Empty(Icons.mark_chat_unread_outlined, 'No comments loaded',
                'Read the latest comments on your videos (2 of 10,000 daily units). The agent sorts them into questions, buyers and complaints.',
                action: FilledButton.icon(onPressed: sync, icon: const Icon(Icons.refresh), label: const Text('Check for new')))
            : const _Empty(Icons.task_alt, 'All caught up', 'Nothing in this list right now.'),
      for (final c in shown.take(60))
        _CommentCard(
            key: ValueKey('${c['id']}${c['draft']}${c['status']}'),
            c: c,
            ai: y['ai'] == true,
            live: y['mode'] == 'live',
            reload: widget.reload),
      _hint(context,
          'Replies are only sent when you press Send, as your channel, on your own videos. Hide never deletes; YouTube keeps hidden comments in Studio.'),
    ]);
  }
}

class _CommentCard extends StatefulWidget {
  final Map c;
  final bool ai, live;
  final VoidCallback reload;
  const _CommentCard({super.key, required this.c, required this.ai, required this.live, required this.reload});
  @override
  State<_CommentCard> createState() => _CommentCardState();
}

class _CommentCardState extends State<_CommentCard> {
  late final text = TextEditingController(text: _s(widget.c['draft']));
  late bool open = _s(widget.c['draft']).isNotEmpty;

  @override
  void dispose() {
    text.dispose();
    super.dispose();
  }

  Future<void> _hide() async {
    final c = widget.c;
    final bad = c['kind'] == 'spam' || c['kind'] == 'abusive';
    var ban = false;
    final go = await showDialog<bool>(
      context: context,
      builder: (d) => StatefulBuilder(
        builder: (d, set) => AlertDialog(
          title: Text('Hide this comment from ${_s(c['author'])}?'),
          content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(widget.live ? 'It is hidden on YouTube, not deleted.' : 'Practice mode: only written in the activity log.'),
            if (bad)
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                value: ban,
                onChanged: (v) => set(() => ban = v == true),
                title: Text('Also ban ${_s(c['author'])}'),
                subtitle: const Text('Their future comments on your channel are hidden too.'),
              ),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.pop(d, false), child: const Text('Cancel')),
            FilledButton(
                style: FilledButton.styleFrom(backgroundColor: ban ? _red : null),
                onPressed: () => Navigator.pop(d, true),
                child: Text(ban ? 'Hide and ban' : 'Hide')),
          ],
        ),
      ),
    );
    if (go != true || !mounted) return;
    await _run(context, 'moderateYtComment', [c['id'], 'rejected', ban], widget.reload,
        ok: widget.live ? (ban ? 'Comment hidden and author banned' : 'Comment hidden') : 'Practice: written in the log');
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.c;
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final k = _kinds[_s(c['kind'])] ?? _kinds['other']!;
    final bad = c['kind'] == 'spam' || c['kind'] == 'abusive';
    final meta = [
      _ago(c['at']),
      if (_i(c['likes']) > 0) '${c['likes']} likes',
      if (_i(c['replies']) > 0) '${c['replies']} replies',
    ].join(' · ');
    void draft() => _run(context, 'draftYtReply', [c['id']], widget.reload, ok: 'Draft ready');
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 12, 6, 8),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(
              child: Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Text(_s(c['author']), style: t.titleSmall),
                Pill(k.$1, k.$2),
                if (c['status'] != 'new') Pill(_s(c['status']), _grey),
              ]),
            ),
            IconButton(
                tooltip: 'Open on YouTube',
                onPressed: () => openUrl(context, 'https://www.youtube.com/watch?v=${c['videoId']}&lc=${c['id']}'),
                icon: const Icon(Icons.open_in_new, size: 18)),
          ]),
          Text(meta, style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant)),
          const SizedBox(height: 6),
          Padding(padding: const EdgeInsets.only(right: 8), child: Text(_s(c['text']))),
          if (open) ...[
            const SizedBox(height: 8),
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: TextField(
                controller: text,
                maxLength: 2000,
                maxLines: 4,
                minLines: 2,
                decoration: const InputDecoration(hintText: 'Write your reply'),
              ),
            ),
            ListenableBuilder(
              listenable: text,
              builder: (context, _) => Wrap(spacing: 8, children: [
                FilledButton.icon(
                    onPressed: text.text.trim().isEmpty
                        ? null
                        : () => _run(context, 'sendYtReply', [c['id'], text.text.trim()], widget.reload,
                            ok: widget.live ? 'Reply sent' : 'Practice: written in the log, not sent'),
                    icon: const Icon(Icons.send, size: 18),
                    label: Text(widget.live ? 'Send reply' : 'Send (practice)')),
                if (widget.ai)
                  TextButton.icon(onPressed: draft, icon: const Icon(Icons.auto_awesome, size: 18), label: const Text('Write again')),
              ]),
            ),
          ],
          Wrap(spacing: 4, children: [
            if (!open && !bad)
              TextButton.icon(
                  onPressed: () => setState(() => open = true),
                  icon: const Icon(Icons.reply, size: 18),
                  label: const Text('Reply')),
            if (!open && !bad && widget.ai)
              TextButton.icon(onPressed: draft, icon: const Icon(Icons.auto_awesome, size: 18), label: const Text('Draft with AI')),
            if (c['held'] == true)
              TextButton.icon(
                  onPressed: () => _run(context, 'moderateYtComment', [c['id'], 'published', false], widget.reload,
                      ok: widget.live ? 'Comment approved' : 'Practice: written in the log'),
                  icon: const Icon(Icons.check, size: 18),
                  label: const Text('Approve')),
            if (c['status'] != 'hidden')
              TextButton.icon(
                  onPressed: _hide,
                  style: TextButton.styleFrom(foregroundColor: bad ? _red : null),
                  icon: const Icon(Icons.visibility_off_outlined, size: 18),
                  label: const Text('Hide')),
            if (c['status'] == 'new')
              TextButton(
                  onPressed: () => _run(context, 'markYtComment', [c['id'], 'done'], widget.reload, ok: 'Marked as done'),
                  child: const Text('No reply needed')),
          ]),
        ]),
      ),
    );
  }
}

/* ---------------- Analytics ---------------- */

const _traffic = {
  'YT_SEARCH': 'YouTube search', 'SUGGESTED': 'Suggested videos', 'BROWSE': 'Home & browse', 'SHORTS': 'Shorts feed',
  'EXT_URL': 'Other websites', 'NO_LINK_OTHER': 'Direct or unknown', 'PLAYLIST': 'Playlists', 'YT_CHANNEL': 'Your channel page',
  'SUBSCRIBER': 'Subscriptions', 'NOTIFICATION': 'Notifications', 'YT_OTHER_PAGE': 'Other YouTube pages',
  'END_SCREEN': 'End screens', 'HASHTAGS': 'Hashtag pages', 'RELATED_VIDEO': 'Related videos',
};
const _contentTypes = {'SHORTS': 'Shorts', 'VIDEO_ON_DEMAND': 'Long videos', 'LIVE_STREAM': 'Live', 'STORY': 'Stories'};

class _Analytics extends StatelessWidget {
  final Map y;
  final VoidCallback reload;
  const _Analytics({required this.y, required this.reload});

  Widget _change(BuildContext context, num cur, num prev) {
    if (prev <= 0) return const SizedBox.shrink();
    final p = ((cur - prev) / prev * 100).round();
    final up = p >= 0;
    return Row(mainAxisSize: MainAxisSize.min, children: [
      Icon(up ? Icons.north_east : Icons.south_east, size: 13, color: up ? _green : _red),
      Text(' ${p.abs()}%',
          style: Theme.of(context).textTheme.labelSmall?.copyWith(color: up ? _green : _red, fontWeight: FontWeight.w700)),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final a = _m(y['analytics']);
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    void load() => _run(context, 'loadYtAnalytics', [], reload, ok: 'Analytics updated');
    if (a.isEmpty) {
      return _page(reload, [
        _Empty(Icons.insights_outlined, 'See how your channel is doing',
            'Views, watch time, subscribers, your best videos and where viewers come from — last 28 days. Uses YouTube Analytics, not your daily upload quota.',
            action: FilledButton.icon(onPressed: load, icon: const Icon(Icons.download), label: const Text('Load analytics'))),
        _report(context, t),
      ]);
    }
    final c = _m(a['cur']), p = _m(a['prev']);
    num n(Map m, String k) => m[k] is num ? m[k] as num : 0;
    final daily = _l(a['daily']).map(_m).toList();
    final hi = daily.fold<num>(1, (h, d) => n(d, 'views') > h ? n(d, 'views') : h);
    final types = _l(a['types']).map(_m).toList();
    final totalType = types.fold<num>(0, (s, x) => s + n(x, 'views'));
    final net = n(c, 'subsGained') - n(c, 'subsLost');
    final avg = n(c, 'avgViewSeconds');
    return _page(reload, [
      Section(
        title: 'Last 28 days',
        trailing: IconButton(tooltip: 'Update', onPressed: load, icon: const Icon(Icons.refresh)),
        children: [
          _hint(context, '${_s(a['from'])} to ${_s(a['to'])} · updated ${_ago(a['at'])} · arrows compare with the 28 days before'),
          const SizedBox(height: 6),
          _grid([
            _Stat('Views', _num(n(c, 'views')), sub: _change(context, n(c, 'views'), n(p, 'views'))),
            _Stat('Watch time (hours)', _num(n(c, 'minutes') / 60), sub: _change(context, n(c, 'minutes'), n(p, 'minutes'))),
            _Stat('Subscribers', '${net >= 0 ? '+' : ''}${_num(net)}',
                sub: _change(context, n(c, 'subsGained'), n(p, 'subsGained'))),
            _Stat('Average view', '${avg ~/ 60}:${_pad((avg % 60).round())}',
                sub: _change(context, avg, n(p, 'avgViewSeconds'))),
          ]),
          const SizedBox(height: 8),
          Text(
              '${_num(n(c, 'likes'))} likes · ${_num(n(c, 'comments'))} comments · ${_num(n(c, 'shares'))} shares · ${_num(n(c, 'subsLost'))} unsubscribed',
              style: t.bodySmall),
          if (daily.length > 1) ...[
            const SizedBox(height: 14),
            Text('Views per day', style: t.labelLarge),
            const SizedBox(height: 6),
            Semantics(
              label: 'Views per day, highest ${_num(hi)}',
              child: SizedBox(
                height: 96,
                child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                  for (final d in daily)
                    Expanded(
                      child: Tooltip(
                        message: '${_s(d['day'])}: ${_num(n(d, 'views'))} views',
                        child: Container(
                          margin: const EdgeInsets.symmetric(horizontal: 1),
                          height: 96 * (n(d, 'views') / hi).clamp(0.02, 1.0),
                          decoration: BoxDecoration(
                              color: _ytRed.withValues(alpha: 0.75),
                              borderRadius: const BorderRadius.vertical(top: Radius.circular(3))),
                        ),
                      ),
                    ),
                ]),
              ),
            ),
          ],
        ],
      ),
      Section(title: 'Best videos', children: [
        if (_l(a['top']).isEmpty) Text('No views in this period.', style: t.bodySmall),
        for (final (i, v) in _l(a['top']).map(_m).indexed)
          ListTile(
            contentPadding: EdgeInsets.zero,
            dense: true,
            leading: CircleAvatar(radius: 13, child: Text('${i + 1}', style: t.labelSmall)),
            title: Text(_s(v['title']), maxLines: 2, overflow: TextOverflow.ellipsis),
            subtitle: Text('${_num(n(v, 'views'))} views · ${n(v, 'avgPct').round()}% watched'),
            onTap: () => _watch(context, _s(v['id'])),
          ),
      ]),
      Section(title: 'Where viewers come from', children: [
        for (final s in _l(a['sources']).map(_m))
          Builder(builder: (context) {
            final share = n(c, 'views') > 0 ? n(s, 'views') / n(c, 'views') : 0.0;
            return Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text(_traffic[s['source']] ?? _s(s['source']), style: t.bodySmall)),
                  Text('${_num(n(s, 'views'))} · ${(share * 100).round()}%', style: t.labelSmall),
                ]),
                const SizedBox(height: 4),
                ClipRRect(
                  borderRadius: BorderRadius.circular(4),
                  child: LinearProgressIndicator(
                      value: share.clamp(0.0, 1.0).toDouble(),
                      minHeight: 6,
                      color: _ytRed.withValues(alpha: 0.75),
                      backgroundColor: cs.surfaceContainerHighest),
                ),
              ]),
            );
          }),
        if (types.length > 1 && totalType > 0)
          _hint(
              context,
              '${types.map((x) => '${_contentTypes[x['type']] ?? _s(x['type'])} ${(100 * n(x, 'views') / totalType).round()}%').join(' · ')} of views'),
      ]),
      _report(context, t),
      _hint(context,
          "YouTube does not share impressions or click-through rate with apps; see those in YouTube Studio. Analytics are deleted here after 30 days, as YouTube's rules require."),
    ]);
  }

  Widget _report(BuildContext context, TextTheme t) => Section(title: 'Weekly report on Telegram', children: [
        Text(
            y['telegram'] == true
                ? 'Sent every week with views, watch time, subscribers and comments waiting.${y['reportAt'] != null ? ' Last sent ${_ago(y['reportAt'])}.' : ''}'
                : 'Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID on the server to get it.',
            style: t.bodySmall),
        const SizedBox(height: 8),
        OutlinedButton.icon(
            onPressed: y['telegram'] == true
                ? () => _run(context, 'sendYtReportNow', [], reload, ok: 'Report sent to Telegram')
                : null,
            icon: const Icon(Icons.send, size: 18),
            label: const Text('Send now')),
      ]);
}
