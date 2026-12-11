part of 'social_whatsapp.dart';

/// Status planner. WhatsApp has no Status API, so the owner plans here and posts from the phone.
class _Status extends StatefulWidget {
  final _Wa w;
  final VoidCallback reload;
  const _Status(this.w, this.reload);
  @override
  State<_Status> createState() => _StatusState();
}

class _StatusState extends State<_Status> with _Busy, AutomaticKeepAliveClientMixin {
  @override
  bool get wantKeepAlive => true;

  late List<Map<String, dynamic>> _plan = _saved();
  final _focus = TextEditingController();
  var _gen = 0; // bumps on undo so text fields show the restored values

  List<Map<String, dynamic>> _saved([_Wa? w]) {
    final today = _todayIst();
    return [
      for (final p in _l((w ?? widget.w).settings['statusPlan']))
        if (_s(p['date']).compareTo(today) >= 0) {'date': _s(p['date']), 'text': _s(p['text']), 'done': p['done'] == true},
    ];
  }

  bool get _dirty => jsonEncode(_plan) != jsonEncode(_saved());

  @override
  void didUpdateWidget(_Status old) {
    super.didUpdateWidget(old);
    // Fresh data after a save: adopt it unless the user is mid-edit.
    if (jsonEncode(_plan) == jsonEncode(_saved(old.w))) {
      _plan = _saved();
      _gen++;
    }
  }

  @override
  void dispose() {
    _focus.dispose();
    super.dispose();
  }

  static String _iso(DateTime d) => d.toIso8601String().substring(0, 10);

  void _addDays(List<String> texts) {
    final used = _plan.map((p) => p['date']).toSet();
    var d = DateTime.parse('${_todayIst()}T00:00:00Z');
    setState(() {
      for (final text in texts) {
        while (used.contains(_iso(d))) {
          d = d.add(const Duration(days: 1));
        }
        used.add(_iso(d));
        _plan.add({'date': _iso(d), 'text': text, 'done': false});
      }
      _plan.sort((a, b) => '${a['date']}'.compareTo('${b['date']}'));
    });
  }

  Future<void> _pickDate(Map<String, dynamic> p) async {
    final today = DateTime.parse('${_todayIst()}T00:00:00Z');
    final picked = await showDatePicker(
      context: context,
      initialDate: DateTime.parse('${p['date']}T00:00:00Z'),
      firstDate: today,
      lastDate: today.add(const Duration(days: 60)),
    );
    if (picked == null || !mounted) return;
    final iso = _iso(DateTime.utc(picked.year, picked.month, picked.day));
    if (iso == p['date']) return;
    if (_plan.any((x) => x['date'] == iso)) {
      toast(context, 'That day already has a Status');
      return;
    }
    setState(() {
      p['date'] = iso;
      _plan.sort((a, b) => '${a['date']}'.compareTo('${b['date']}'));
    });
  }

  Future<void> _ai() async {
    FocusScope.of(context).unfocus();
    final r = await run('ai', 'aiStatusIdeas', [
      {'days': 7, 'focus': _focus.text.trim()}
    ]);
    if (r is! List || !mounted) return;
    _addDays([for (final x in r) '$x']);
    toast(context, r.isEmpty ? 'No ideas came back. Try another focus.' : '${r.length} ideas added: edit, then Save');
  }

  Future<void> _save() async {
    final empty = _plan.where((p) => _s(p['text']).trim().isEmpty).length;
    if (empty > 0 &&
        !await confirm(context, 'Save without $empty empty ${empty == 1 ? 'day' : 'days'}?',
            'Days with no text are not saved.', 'Save')) {
      return;
    }
    if (!mounted) return;
    final plan = [
      for (final p in _plan)
        if (_s(p['text']).trim().isNotEmpty) {'date': p['date'], 'text': _s(p['text']).trim(), 'done': p['done'] == true},
    ];
    if (await run('save', 'saveStatusPlan', [plan], ok: 'Plan saved') != null) {
      setState(() => _plan = plan);
      widget.reload();
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final w = widget.w, t = Theme.of(context).textTheme;
    final today = _todayIst();
    final dirty = _dirty;
    String label(String iso) {
      final d = DateTime.parse('${iso}T00:00:00Z');
      const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return '${days[d.weekday - 1]}, ${d.day} ${months[d.month - 1]}';
    }

    return _page(widget.reload, [
        Section(children: [
          Text(
            'WhatsApp has no official way to post Status automatically, so plan here and post from your phone. '
            '${w.telegram ? 'You get a Telegram reminder each day.' : 'Set up Telegram to get a daily reminder.'}',
            style: t.bodyMedium,
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _focus,
            decoration: const InputDecoration(labelText: 'Focus (optional)', hintText: 'e.g. Navratri chaniya choli'),
          ),
          const SizedBox(height: 10),
          Wrap(spacing: 8, runSpacing: 8, children: [
            _btn('Plan 7 days with AI', Icons.auto_awesome, w.ai ? _ai : null,
                busy: busy('ai'), busyLabel: 'Writing…', filled: true),
            _btn('Add a day', Icons.add, () => _addDays([''])),
          ]),
          if (!w.ai) _hint(context, 'AI ideas need ANTHROPIC_API_KEY on the server.'),
        ]),
        if (_plan.isEmpty)
          const _Empty(Icons.calendar_month_outlined, 'Nothing planned yet', 'Add a day or let AI plan a week.')
        else ...[
          for (final p in _plan)
            Card(
              key: ValueKey('card${p['date']}'),
              margin: const EdgeInsets.only(bottom: 10),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(14, 8, 6, 8),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    InkWell(
                      borderRadius: BorderRadius.circular(8),
                      onTap: () => _pickDate(p),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 6),
                        child: Row(children: [
                          Text(label(p['date']), style: t.titleSmall),
                          const Icon(Icons.arrow_drop_down, size: 20),
                        ]),
                      ),
                    ),
                    if (p['date'] == today) ...[const SizedBox(width: 6), const Pill('Today', _amber)],
                    if (p['done'] == true) ...[const SizedBox(width: 6), const Pill('Posted', _green)],
                    const Spacer(),
                    IconButton(
                      tooltip: 'Copy text',
                      onPressed: _s(p['text']).trim().isEmpty ? null : () => _copy(context, _s(p['text']), 'Text'),
                      icon: const Icon(Icons.copy, size: 20),
                    ),
                    IconButton(
                      tooltip: 'Share to WhatsApp',
                      onPressed: _s(p['text']).trim().isEmpty ? null : () => _share(_s(p['text'])),
                      icon: const Icon(Icons.share_outlined, size: 20),
                    ),
                    IconButton(
                      tooltip: p['done'] == true ? 'Mark not posted' : 'Mark posted',
                      onPressed: () => setState(() => p['done'] = p['done'] != true),
                      icon: Icon(p['done'] == true ? Icons.check_circle : Icons.check_circle_outline,
                          size: 20, color: p['done'] == true ? _green : null),
                    ),
                    IconButton(
                      tooltip: 'Remove',
                      onPressed: () => setState(() => _plan.remove(p)),
                      icon: const Icon(Icons.delete_outline, size: 20),
                    ),
                  ]),
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: TextFormField(
                      key: ValueKey('${p['date']}-$_gen'),
                      initialValue: _s(p['text']),
                      maxLines: 4,
                      minLines: 2,
                      maxLength: 700,
                      decoration: const InputDecoration(hintText: 'What to post this day…', isDense: true),
                      onChanged: (v) => setState(() => p['text'] = v),
                    ),
                  ),
                ]),
              ),
            ),
        ],
        if (_plan.isNotEmpty || dirty)
          _saveBar(context,
              dirty: dirty,
              busy: busy('save'),
              onSave: _save,
              onUndo: () => setState(() {
                    _plan = _saved();
                    _gen++;
                  })),
    ]);
  }
}
