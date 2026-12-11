part of 'social_whatsapp.dart';

/// Contacts: opt-in records (search, filter, add, export, erase) and the WhatsApp activity log.
class _Contacts extends StatefulWidget {
  final _Wa w;
  final VoidCallback reload;
  const _Contacts(this.w, this.reload);
  @override
  State<_Contacts> createState() => _ContactsState();
}

class _ContactsState extends State<_Contacts> with _Busy, AutomaticKeepAliveClientMixin {
  @override
  bool get wantKeepAlive => true;
  var _q = '', _show = 'all';
  var _limit = 50;

  static const _filters = {'all': 'All', 'offers': 'Get offers', 'updates': 'Updates only', 'stopped': 'Stopped'};
  static String _kind(dynamic c) =>
      c['optedOutAt'] != null ? 'stopped' : (c['marketing'] == true ? 'offers' : 'updates');

  Future<void> _erase(dynamic c) async {
    final phone = _s(c['id']);
    final who = _s(c['name']).isEmpty ? '+$phone' : '${c['name']} (+$phone)';
    final ok = await confirm(
      context,
      'Erase all data of $who?',
      'Deletes their WhatsApp chats, consent record and lead (DPDP Act request). This cannot be undone.',
      'Erase',
    );
    if (!ok || !mounted) return;
    final r = await run('erase:$phone', 'eraseWaContact', [phone]);
    if (r == null || !mounted) return;
    final n = (_m(r)['removed'] as num?) ?? 0;
    toast(context, 'Contact data erased${n > 0 ? ' · $n messages deleted' : ''}');
    widget.reload();
  }

  Future<void> _export() async {
    String cell(dynamic v) => '"${_s(v).replaceAll('"', '""')}"';
    String date(dynamic ms) =>
        ms is num ? DateTime.fromMillisecondsSinceEpoch(ms.toInt()).toUtc().toIso8601String() : '';
    final rows = [
      ['Phone', 'Name', 'Offers', 'Source', 'Wording', 'Agreed at', 'Recorded by', 'Opted out'].map(cell).join(','),
      for (final c in widget.w.consents)
        [c['id'], c['name'], c['marketing'] == true ? 'yes' : 'no', c['source'], c['wording'], date(c['at']), c['by'], date(c['optedOutAt'])]
            .map(cell)
            .join(','),
    ];
    final name = 'whatsapp-consents-${_todayIst()}.csv';
    await act(
        context,
        () => SharePlus.instance.share(ShareParams(
            files: [XFile.fromData(utf8.encode(rows.join('\n')), mimeType: 'text/csv', name: name)],
            fileNameOverrides: [name])));
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final w = widget.w, t = Theme.of(context).textTheme;
    final all = w.consents;
    int count(String k) => all.where((c) => k == 'all' || _kind(c) == k).length;
    final digits = _q.replaceAll(RegExp(r'\D'), '');
    final list = all
        .where((c) => _show == 'all' || _kind(c) == _show)
        .where((c) =>
            _q.isEmpty ||
            (digits.isNotEmpty && _s(c['id']).contains(digits)) ||
            _s(c['name']).toLowerCase().contains(_q.toLowerCase()))
        .toList();
    final log = _l(w.hub['auditLog']).where((a) => a['platform'] == 'whatsapp').take(40).toList();

    return _page(widget.reload, [
      Section(
        title: 'Opt-in records',
        trailing: IconButton(
          tooltip: 'Export CSV',
          onPressed: all.isEmpty ? null : _export,
          icon: const Icon(Icons.ios_share),
        ),
        children: [
          Row(children: [
            Expanded(
              child: TextField(
                decoration: const InputDecoration(
                    prefixIcon: Icon(Icons.search), hintText: 'Search number or name', isDense: true),
                onChanged: (v) => setState(() {
                  _q = v.trim();
                  _limit = 50;
                }),
              ),
            ),
            const SizedBox(width: 8),
            _btn('Add', Icons.person_add_alt, () async {
              if (await _addConsent(context) && mounted) widget.reload();
            }),
          ]),
          const SizedBox(height: 10),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(children: [
              for (final e in _filters.entries)
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: FilterChip(
                    label: Text('${e.value} ${count(e.key)}'),
                    selected: _show == e.key,
                    onSelected: (_) => setState(() {
                      _show = e.key;
                      _limit = 50;
                    }),
                  ),
                ),
            ]),
          ),
          const SizedBox(height: 4),
          if (list.isEmpty)
            all.isEmpty
                ? _Empty(Icons.how_to_reg_outlined, 'No opt-ins yet',
                    'Share your opt-in link from Overview, or add a consent given in your shop.',
                    action: _btn('Get the link', Icons.link, () => _goTab(context, 0)))
                : const _Empty(Icons.search_off, 'Nobody matches', 'Try another name, number or filter.')
          else ...[
            for (final c in list.take(_limit))
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(_s(c['name']).isEmpty ? '+${c['id']}' : _s(c['name'])),
                subtitle: Text(
                  '${_s(c['name']).isEmpty ? '' : '+${c['id']} · '}${c['source']} · ${_ago(c['at'])}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                onTap: () => _details(context, c),
                trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                  switch (_kind(c)) {
                    'stopped' => const Pill('Stopped', _red),
                    'offers' => const Pill('Offers', _green),
                    _ => const Pill('Updates', _grey),
                  },
                  busy('erase:${c['id']}')
                      ? const Padding(
                          padding: EdgeInsets.all(12),
                          child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)),
                        )
                      : IconButton(
                          tooltip: 'Erase data',
                          onPressed: working ? null : () => _erase(c),
                          icon: const Icon(Icons.delete_outline),
                        ),
                ]),
              ),
            if (list.length > _limit)
              Center(
                child: TextButton(
                  onPressed: () => setState(() => _limit += 50),
                  child: Text('Show more (${list.length - _limit} left)'),
                ),
              ),
          ],
        ],
      ),
      Section(title: 'Activity', children: [
        if (log.isEmpty)
          Text('Nothing yet. Changes, erasures and stopped messages appear here.', style: t.bodySmall)
        else
          for (final a in log)
            ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              leading: Icon(
                a['mode'] == 'blocked' ? Icons.block : (a['mode'] == 'dry-run' ? Icons.science_outlined : Icons.history),
                color: a['mode'] == 'blocked' ? _amber : _grey,
                size: 20,
              ),
              title: Text([_s(a['action']), _s(a['target'])].where((x) => x.isNotEmpty).join(' · ')),
              subtitle: Text([
                _ago(a['at']),
                'by ${a['actor']}',
                if (a['mode'] == 'blocked') 'Stopped: ${a['reason']}',
                if (a['mode'] == 'dry-run') 'Practice',
              ].join(' · ')),
            ),
      ]),
    ]);
  }
}

/// Full consent record (the proof): who, when, where and the exact words.
void _details(BuildContext context, dynamic c) => showModalBottomSheet(
      context: context,
      showDragHandle: true,
      builder: (s) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(_s(c['name']).isEmpty ? '+${c['id']}' : _s(c['name']), style: Theme.of(s).textTheme.titleLarge),
            Text('+${c['id']}', style: Theme.of(s).textTheme.bodySmall),
            const SizedBox(height: 12),
            for (final (k, v) in [
              ('Gets offers', c['marketing'] == true ? 'Yes' : 'No, order updates only'),
              ('Where', _s(c['source'])),
              ('Agreed', c['at'] is num ? fmtDateTime(c['at']) : '—'),
              ('Recorded by', _s(c['by'])),
              if (c['optedOutAt'] != null) ('Stopped', fmtDateTime(c['optedOutAt'])),
            ])
              Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  SizedBox(width: 110, child: Text(k, style: Theme.of(s).textTheme.bodySmall)),
                  Expanded(child: Text(v)),
                ]),
              ),
            const SizedBox(height: 6),
            Text('Exact words', style: Theme.of(s).textTheme.bodySmall),
            const SizedBox(height: 2),
            Text('"${c['wording']}"', style: const TextStyle(fontStyle: FontStyle.italic)),
          ]),
        ),
      ),
    );

/// "Add consent given in person" form. Stays open on errors so nothing typed is lost. True when saved.
Future<bool> _addConsent(BuildContext context) async =>
    await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => const _ConsentForm(),
    ) ==
    true;

class _ConsentForm extends StatefulWidget {
  const _ConsentForm();
  @override
  State<_ConsentForm> createState() => _ConsentFormState();
}

class _ConsentFormState extends State<_ConsentForm> with _Busy {
  final _phone = TextEditingController(), _name = TextEditingController();
  final _source = TextEditingController(text: 'in store');
  final _wording = TextEditingController(
      text: 'Customer agreed at the shop counter to get offers on WhatsApp and was told they can reply STOP anytime.');
  var _marketing = true;

  @override
  void dispose() {
    for (final c in [_phone, _name, _source, _wording]) {
      c.dispose();
    }
    super.dispose();
  }

  bool get _valid => _phone.text.replaceAll(RegExp(r'\D'), '').length >= 10 && _wording.text.trim().length >= 15;

  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.of(context).viewInsets.bottom + 20),
        child: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text('Add consent given in person', style: Theme.of(context).textTheme.titleLarge),
            _hint(context, 'Record who agreed, where, and the exact words, as proof for WhatsApp and the DPDP Act.'),
            const SizedBox(height: 16),
            TextField(
              controller: _phone,
              autofocus: true,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(labelText: 'WhatsApp number'),
              onChanged: (_) => setState(() {}),
            ),
            const SizedBox(height: 12),
            AdminField(_name, 'Name (optional)'),
            AdminField(_source, 'Where', help: 'e.g. in store, phone call, exhibition'),
            TextField(
              controller: _wording,
              maxLines: 4,
              minLines: 3,
              maxLength: 300,
              decoration: const InputDecoration(labelText: 'What they agreed to (exact words)'),
              onChanged: (_) => setState(() {}),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              value: _marketing,
              onChanged: (v) => setState(() => _marketing = v),
              title: const Text('Agreed to get offers'),
              subtitle: const Text('Off = order updates only'),
            ),
            const SizedBox(height: 8),
            _btn('Save consent', Icons.check, !_valid
                ? null
                : () async {
                    final r = await run('save', 'addWaConsent', [
                      {
                        'phone': _phone.text.trim(),
                        'name': _name.text.trim(),
                        'marketing': _marketing,
                        'source': _source.text.trim(),
                        'wording': _wording.text.trim(),
                      }
                    ], ok: 'Consent saved');
                    if (r != null && context.mounted) Navigator.pop(context, true);
                  }, busy: busy('save'), busyLabel: 'Saving…', filled: true),
          ]),
        ),
      );
}
