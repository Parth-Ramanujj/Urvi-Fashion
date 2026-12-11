part of 'social_youtube.dart';

// Planner (website YouTubePlanner.tsx): content calendar, research and rival channels.

const _goals = ['Reach new viewers', 'Get subscribers', 'Sell products', 'Answer viewer questions', 'Build watch time'];
const _types = {
  'long': ('Long video', _blue, Icons.smart_display_outlined),
  'short': ('Short', _red, Icons.bolt_outlined),
  'community': ('Community post', _violet, Icons.forum_outlined),
};
const _statuses = {'idea': 'Idea', 'planned': 'Planned', 'done': 'Done'};

/// Festival lines "MM-DD Name" or "YYYY-MM-DD Name" (lib/ig-core.ts parseEvents).
List<(String, String)> _parseEvents(String text, int year) => [
      for (final line in text.split('\n'))
        if (RegExp(r'^(?:(\d{4})-)?(\d{2})-(\d{2})\s+(.+)$').firstMatch(line.trim()) case final m?)
          if (m.group(1) == null || int.parse(m.group(1)!) == year)
            ('$year-${m.group(2)}-${m.group(3)}', m.group(4)!.trim()),
    ];

class _Planner extends StatelessWidget {
  final Map y;
  final VoidCallback reload;
  const _Planner({required this.y, required this.reload});
  @override
  Widget build(BuildContext context) => _page(reload, [
        _Calendar(y: y, reload: reload),
        _Research(y: y, reload: reload),
        _Rivals(y: y, reload: reload),
      ]);
}

class _Calendar extends StatefulWidget {
  final Map y;
  final VoidCallback reload;
  const _Calendar({required this.y, required this.reload});
  @override
  State<_Calendar> createState() => _CalendarState();
}

class _CalendarState extends State<_Calendar> {
  DateTime first = DateTime(DateTime.now().year, DateTime.now().month);
  final cad = {'long': 1, 'shorts': 3, 'community': 1};

  String get month => '${first.year}-${_pad(first.month)}';

  Future<void> _planMonth(int ideas) async {
    if (ideas > 0 &&
        !await confirm(context, 'Plan the month again?',
            'This replaces the $ideas unplanned ideas of this month. Planned and done items stay.', 'Replace ideas')) {
      return;
    }
    if (!mounted) return;
    await _run(context, 'planYtMonth', [
      {'month': month, ...cad}
    ], widget.reload, ok: 'Month planned');
  }

  @override
  Widget build(BuildContext context) {
    final y = widget.y;
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final items = _l(y['plan']).map(_m).where((p) => _s(p['date']).startsWith(month)).toList();
    final festivals = _parseEvents(_s(y['events']), first.year).where((e) => e.$1.startsWith(month)).toList();
    final dates = {...items.map((i) => _s(i['date'])), ...festivals.map((f) => f.$1)}.toList()..sort();
    final ideas = items.where((i) => i['status'] == 'idea').length;
    final ai = y['ai'] == true;
    return Section(children: [
      Row(children: [
        Icon(Icons.calendar_month_outlined, color: cs.primary),
        const SizedBox(width: 8),
        Expanded(child: Text('Content calendar', style: t.titleMedium)),
        IconButton(
            tooltip: 'Previous month',
            onPressed: () => setState(() => first = DateTime(first.year, first.month - 1)),
            icon: const Icon(Icons.chevron_left)),
        Text('${_months[first.month - 1]} ${first.year}', style: t.titleSmall),
        IconButton(
            tooltip: 'Next month',
            onPressed: () => setState(() => first = DateTime(first.year, first.month + 1)),
            icon: const Icon(Icons.chevron_right)),
      ]),
      const SizedBox(height: 8),
      Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
            color: cs.surfaceContainerHighest.withValues(alpha: 0.5), borderRadius: BorderRadius.circular(14)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          for (final (k, label, max) in [
            ('long', 'Long videos a week', 3),
            ('shorts', 'Shorts a week', 7),
            ('community', 'Community posts a week', 3),
          ])
            Row(children: [
              Expanded(child: Text(label, style: t.bodyMedium)),
              IconButton(
                  visualDensity: VisualDensity.compact,
                  onPressed: cad[k]! > 0 ? () => setState(() => cad[k] = cad[k]! - 1) : null,
                  icon: const Icon(Icons.remove_circle_outline)),
              SizedBox(width: 24, child: Text('${cad[k]}', textAlign: TextAlign.center, style: t.titleSmall)),
              IconButton(
                  visualDensity: VisualDensity.compact,
                  onPressed: cad[k]! < max ? () => setState(() => cad[k] = cad[k]! + 1) : null,
                  icon: const Icon(Icons.add_circle_outline)),
            ]),
          const SizedBox(height: 6),
          FilledButton.icon(
              onPressed: ai ? () => _planMonth(ideas) : null,
              icon: const Icon(Icons.auto_awesome),
              label: const Text('Plan this month with AI')),
          _hint(
              context,
              ai
                  ? 'Dates come from your weekly numbers; the AI picks topics from your search terms, viewer questions, festivals and best videos.'
                  : 'AI planning needs ANTHROPIC_API_KEY on the server. You can still add items by hand.'),
        ]),
      ),
      const SizedBox(height: 12),
      if (dates.isEmpty)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 20),
          child: Column(children: [
            Icon(Icons.event_note_outlined, size: 36, color: cs.outline),
            const SizedBox(height: 6),
            Text('Nothing planned for this month yet.', style: t.bodySmall),
          ]),
        ),
      for (final date in dates) ...[
        Padding(
          padding: const EdgeInsets.only(top: 8, bottom: 6),
          child: Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
            Text(_dayLabel(date), style: t.labelLarge?.copyWith(color: cs.onSurfaceVariant)),
            for (final f in festivals.where((f) => f.$1 == date)) Pill(f.$2, _amber),
          ]),
        ),
        for (final i in items.where((i) => i['date'] == date)) _PlanRow(item: i, reload: widget.reload),
      ],
      const SizedBox(height: 4),
      OutlinedButton.icon(
          onPressed: () => _planForm(context, widget.reload, {
                'date': '$month-${_pad(DateTime.now().day.clamp(1, 28))}',
                'type': 'long',
                'title': '',
                'idea': '',
                'goal': _goals.first,
                'status': 'planned',
              }),
          icon: const Icon(Icons.add),
          label: const Text('Add by hand')),
      _hint(context,
          "Community posts cannot be published through YouTube's API: post them yourself in the YouTube app, then mark them done."),
    ]);
  }
}

class _PlanRow extends StatelessWidget {
  final Map item;
  final VoidCallback reload;
  const _PlanRow({required this.item, required this.reload});
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final type = _types[_s(item['type'])] ?? _types['long']!;
    final done = item['status'] == 'done';
    Map<String, dynamic> base() => {
          for (final k in ['id', 'date', 'type', 'title', 'idea', 'goal', 'status']) k: item[k] ?? '',
        };
    return Opacity(
      opacity: done ? 0.6 : 1,
      child: Card(
        margin: const EdgeInsets.only(bottom: 8),
        elevation: 0,
        shape: RoundedRectangleBorder(
            side: BorderSide(color: cs.outlineVariant), borderRadius: BorderRadius.circular(12)),
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: () => _planForm(context, reload, base()),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 10, 4, 10),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(type.$3, color: type.$2, size: 22),
              const SizedBox(width: 10),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(_s(item['title']),
                      style: t.titleSmall?.copyWith(decoration: done ? TextDecoration.lineThrough : null)),
                  if (_s(item['idea']).isNotEmpty)
                    Text(_s(item['idea']), style: t.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
                  const SizedBox(height: 4),
                  Wrap(spacing: 6, runSpacing: 4, children: [
                    Pill(type.$1, type.$2),
                    Pill(_statuses[_s(item['status'])] ?? _s(item['status']),
                        done ? _green : (item['status'] == 'idea' ? _grey : _blue)),
                  ]),
                  const SizedBox(height: 2),
                  Text('Goal: ${_s(item['goal'])}${_s(item['source']).isEmpty ? '' : ' · ${_s(item['source'])}'}',
                      style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant)),
                ]),
              ),
              PopupMenuButton<String>(
                tooltip: 'More',
                onSelected: (v) async {
                  if (v == 'edit') return _planForm(context, reload, base());
                  if (v == 'delete') {
                    if (!await confirm(context, 'Delete this item?', _s(item['title']), 'Delete')) return;
                    if (!context.mounted) return;
                    await _run(context, 'deleteYtPlanItem', [item['id']], reload, ok: 'Deleted');
                    return;
                  }
                  await _run(context, 'saveYtPlanItem', [
                    {...base(), 'status': v}
                  ], reload, ok: v == 'done' ? 'Marked done' : 'Updated');
                },
                itemBuilder: (_) => [
                  for (final e in _statuses.entries)
                    if (e.key != item['status'])
                      PopupMenuItem(value: e.key, child: Text('Mark as ${e.value.toLowerCase()}')),
                  const PopupMenuDivider(),
                  const PopupMenuItem(value: 'edit', child: Text('Edit')),
                  const PopupMenuItem(value: 'delete', child: Text('Delete', style: TextStyle(color: _red))),
                ],
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

/// Add or edit a calendar item in a bottom sheet.
Future<void> _planForm(BuildContext context, VoidCallback reload, Map<String, dynamic> init) async {
  final f = Map<String, dynamic>.of(init);
  final title = TextEditingController(text: _s(f['title']));
  final idea = TextEditingController(text: _s(f['idea']));
  final saved = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (s) => StatefulBuilder(
      builder: (s, set) => Padding(
        padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.of(s).viewInsets.bottom + 20),
        child: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(f['id'] == null || f['id'] == '' ? 'Add to the calendar' : 'Edit item',
                style: Theme.of(s).textTheme.titleLarge),
            const SizedBox(height: 16),
            SegmentedButton<String>(
              segments: [
                for (final e in _types.entries)
                  ButtonSegment(value: e.key, label: Text(e.value.$1.split(' ').first), icon: Icon(e.value.$3)),
              ],
              selected: {_s(f['type'])},
              onSelectionChanged: (v) => set(() => f['type'] = v.first),
            ),
            const SizedBox(height: 12),
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.event),
              title: Text(_dayLabel(_s(f['date']))),
              subtitle: const Text('Date'),
              trailing: const Icon(Icons.edit_calendar_outlined),
              onTap: () async {
                final d = await showDatePicker(
                    context: s,
                    initialDate: DateTime.tryParse(_s(f['date'])) ?? DateTime.now(),
                    firstDate: DateTime(2020),
                    lastDate: DateTime(2100));
                if (d != null) set(() => f['date'] = _ymd(d));
              },
            ),
            DropdownButtonFormField<String>(
              initialValue: _goals.contains(f['goal']) ? f['goal'] : _goals.first,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Goal'),
              items: [for (final g in _goals) DropdownMenuItem(value: g, child: Text(g))],
              onChanged: (v) => f['goal'] = v ?? _goals.first,
            ),
            const SizedBox(height: 12),
            TextField(
              controller: title,
              maxLength: 100,
              onChanged: (_) => set(() {}),
              decoration: const InputDecoration(labelText: 'Title', helperText: 'Up to 70 characters show fully in search'),
            ),
            TextField(
              controller: idea,
              maxLength: 400,
              maxLines: 3,
              minLines: 2,
              decoration: const InputDecoration(labelText: 'What to show'),
            ),
            const SizedBox(height: 8),
            FilledButton(
                onPressed: title.text.trim().isEmpty ? null : () => Navigator.pop(s, true),
                child: const Text('Save')),
          ]),
        ),
      ),
    ),
  );
  if (saved != true || !context.mounted) return;
  await _run(context, 'saveYtPlanItem', [
    {
      ...f,
      if (f['id'] == null || f['id'] == '') 'id': null,
      'title': title.text.trim(),
      'idea': idea.text.trim(),
      'status': f['status'] == 'idea' ? 'planned' : f['status'],
    }..removeWhere((k, v) => v == null)
  ], reload, ok: 'Saved');
}

/* ---------------- Research ---------------- */

class _Research extends StatefulWidget {
  final Map y;
  final VoidCallback reload;
  const _Research({required this.y, required this.reload});
  @override
  State<_Research> createState() => _ResearchState();
}

class _ResearchState extends State<_Research> {
  final q = TextEditingController();
  Map? topic;

  @override
  void dispose() {
    q.dispose();
    super.dispose();
  }

  void _check() {
    if (q.text.trim().length < 3) return;
    FocusScope.of(context).unfocus();
    _run(context, 'checkYtTopic', [q.text.trim()], widget.reload,
        refresh: false, then: (d) => setState(() => topic = _m(d)));
  }

  @override
  Widget build(BuildContext context) {
    final r = _m(widget.y['research']);
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final terms = _l(r['searchTerms']).map(_m).take(15).toList();
    final questions = _l(r['questions']).map(_m).take(10).toList();
    final videos = _l(topic?['videos']).map(_m).toList();
    return Section(
      title: 'Research',
      trailing: TextButton.icon(
          onPressed: () => _run(context, 'runYtResearch', [], widget.reload, ok: 'Research collected'),
          icon: const Icon(Icons.refresh, size: 18),
          label: Text(r.isEmpty ? 'Collect' : 'Collect again')),
      children: [
        if (r.isEmpty)
          Text(
              'Finds the words people searched on YouTube to reach your videos (last 90 days) and the questions viewers ask in your comments. Uses 1–2 quota units.',
              style: t.bodySmall)
        else ...[
          _hint(context, 'Collected ${_ago(r['at'])}'),
          Text('Search words that brought viewers', style: t.titleSmall),
          const SizedBox(height: 4),
          if (terms.isEmpty)
            Text('No search data yet. It appears once people find your videos through YouTube search.',
                style: t.bodySmall),
          for (final x in terms)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 2),
              child: Row(children: [
                Expanded(child: Text(_s(x['term']), overflow: TextOverflow.ellipsis)),
                Text('${_num(x['views'])} views', style: t.labelSmall),
              ]),
            ),
          const SizedBox(height: 12),
          Text('Viewers are asking', style: t.titleSmall),
          const SizedBox(height: 4),
          if (r['commentsAllowed'] != true)
            _Note('Reading comments needs the "Manage comments" permission.',
                tone: 'warn', action: _allow(context, 'manage'))
          else if (questions.isEmpty)
            Text('No questions in your latest 100 comments.', style: t.bodySmall),
          for (final x in questions)
            ListTile(
              contentPadding: EdgeInsets.zero,
              dense: true,
              leading: const Icon(Icons.help_outline, size: 20),
              title: Text('“${_s(x['text'])}”'),
              onTap: () => _watch(context, _s(x['videoId'])),
            ),
        ],
        const Divider(height: 24),
        Text('Is a topic popular?', style: t.titleSmall),
        const SizedBox(height: 8),
        ListenableBuilder(
          listenable: q,
          builder: (context, _) => TextField(
            controller: q,
            maxLength: 100,
            textInputAction: TextInputAction.search,
            onSubmitted: (_) => _check(),
            decoration: InputDecoration(
              hintText: 'e.g. navratri chaniya choli for girls',
              counterText: '',
              suffixIcon: IconButton(
                  tooltip: 'Check',
                  onPressed: q.text.trim().length >= 3 ? _check : null,
                  icon: const Icon(Icons.search)),
            ),
          ),
        ),
        _hint(context, 'Top videos in India from the last year. Uses 1 of your 100 daily searches; results are not saved.'),
        if (topic != null) ...[
          const SizedBox(height: 6),
          if (videos.isEmpty)
            Text('No videos found for “${_s(topic!['query'])}”.', style: t.bodySmall)
          else ...[
            Text('Typical views of the top ${videos.length}: ${_num(topic!['medianViews'])}',
                style: t.labelMedium?.copyWith(color: cs.primary)),
            for (final v in videos)
              ListTile(
                contentPadding: EdgeInsets.zero,
                dense: true,
                title: Text(_s(v['title']), maxLines: 2, overflow: TextOverflow.ellipsis),
                subtitle: Text(_s(v['channel'])),
                trailing: Text(_num(v['views']), style: t.labelSmall),
                onTap: () => _watch(context, _s(v['id'])),
              ),
          ],
        ],
      ],
    );
  }
}

/* ---------------- Rivals ---------------- */

class _Rivals extends StatefulWidget {
  final Map y;
  final VoidCallback reload;
  const _Rivals({required this.y, required this.reload});
  @override
  State<_Rivals> createState() => _RivalsState();
}

class _RivalsState extends State<_Rivals> {
  final handle = TextEditingController();

  @override
  void dispose() {
    handle.dispose();
    super.dispose();
  }

  void _add() {
    if (handle.text.trim().length < 3) return;
    FocusScope.of(context).unfocus();
    _run(context, 'addYtRival', [handle.text.trim()], widget.reload,
        ok: 'Channel added', then: (_) => handle.clear());
  }

  Widget _row(BuildContext context, String name, String sub, List<(String, String)> stats, {Widget? trailing, VoidCallback? onTap, bool you = false}) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    return Card(
      elevation: 0,
      margin: const EdgeInsets.only(bottom: 8),
      color: you ? cs.primaryContainer.withValues(alpha: 0.4) : null,
      shape: RoundedRectangleBorder(side: BorderSide(color: cs.outlineVariant), borderRadius: BorderRadius.circular(12)),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 4, 10),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(
                child: Text.rich(TextSpan(children: [
                  TextSpan(text: name, style: t.titleSmall),
                  if (sub.isNotEmpty) TextSpan(text: '  $sub', style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant)),
                ])),
              ),
              if (trailing != null) trailing,
            ]),
            const SizedBox(height: 6),
            Wrap(spacing: 14, runSpacing: 4, children: [
              for (final (l, v) in stats)
                Text.rich(TextSpan(children: [
                  TextSpan(text: '$l ', style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant)),
                  TextSpan(text: v, style: t.labelMedium?.copyWith(fontWeight: FontWeight.w700)),
                ])),
            ]),
          ]),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final y = widget.y, c = _m(y['channel']);
    final s = _m(_m(_m(y['lastAudit'])['result'])['stats']);
    final rivals = _l(y['rivals']).map(_m).toList();
    String days(dynamic d) => d == null ? '—' : '$d days';
    return Section(title: 'Compare with other channels', children: [
      ListenableBuilder(
        listenable: handle,
        builder: (context, _) => TextField(
          controller: handle,
          maxLength: 120,
          autocorrect: false,
          textInputAction: TextInputAction.done,
          onSubmitted: (_) => _add(),
          decoration: InputDecoration(
            hintText: '@channelhandle',
            counterText: '',
            prefixIcon: const Icon(Icons.alternate_email),
            suffixIcon: IconButton(
                tooltip: 'Add',
                onPressed: handle.text.trim().length >= 3 ? _add : null,
                icon: const Icon(Icons.add_circle)),
          ),
        ),
      ),
      _hint(context,
          "Public numbers from YouTube's official API only (about 3 quota units each). Up to 5 channels; numbers are deleted after 30 days unless refreshed."),
      const SizedBox(height: 8),
      if (rivals.isNotEmpty && c.isNotEmpty)
        _row(context, 'You', '', [
          ('Subs', c['hiddenSubscribers'] == true ? 'Hidden' : _num(c['subscribers'])),
          ('Videos', _num(c['videos'])),
          ('Typical views', _num(s['medianViews'])),
          ('Uploads/mo', _num(s['perMonth'])),
          ('Last upload', days(s['lastUploadDays'])),
        ], you: true),
      for (final r in rivals)
        _row(context, _s(r['title']), _s(r['handle']), [
          ('Subs', _num(r['subscribers'])),
          ('Videos', _num(r['videos'])),
          ('Typical views', _num(r['medianViews'])),
          ('Uploads/mo', _num(r['perMonth'])),
          ('Last upload', days(r['lastUploadDays'])),
        ],
            onTap: () => openUrl(context, 'https://www.youtube.com/channel/${r['id']}'),
            trailing: IconButton(
                tooltip: 'Remove',
                onPressed: () => _run(context, 'removeYtRival', [r['id']], widget.reload, ok: 'Removed'),
                icon: const Icon(Icons.close, size: 20))),
    ]);
  }
}
