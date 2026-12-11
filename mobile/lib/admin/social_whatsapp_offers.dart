part of 'social_whatsapp.dart';

const _audiences = {
  'all': 'Everyone opted in',
  'hot': 'Hot leads',
  'warm': 'Warm leads',
  'cold': 'Cold leads',
  'segment': 'A segment',
  'numbers': 'Paste numbers',
};
const _segmentNames = {
  'new': 'New',
  'active': 'Active',
  'vip': 'VIP',
  'at_risk': 'At risk',
  'churned': 'Churned',
  'never': 'Never ordered',
};

/// Sensible fill-ins for {{1}}, {{2}}, {{3}}: name first, link last.
const _fill = ['', '{{first}}', '{{first}}, {{link}}', '{{first}}, {{brand}}, {{link}}', '{{first}}, {{brand}}, {{link}}, {{link}}'];

/// Offers: 4 steps (who, message, test, check and send). Nothing is sent before the last confirm.
class _Offers extends StatefulWidget {
  final _Wa w;
  final VoidCallback reload;
  const _Offers(this.w, this.reload);
  @override
  State<_Offers> createState() => _OffersState();
}

class _OffersState extends State<_Offers> with _Busy, AutomaticKeepAliveClientMixin {
  @override
  bool get wantKeepAlive => true;

  var _audience = 'all', _segment = 'vip', _tplKey = '';
  final _numbers = TextEditingController(), _title = TextEditingController();
  final _params = TextEditingController(), _phone = TextEditingController();
  Map? _check;
  var _confirmed = false;
  String? _testedHere; // template tested in this session, before the reload arrives

  @override
  void dispose() {
    for (final c in [_numbers, _title, _params, _phone]) {
      c.dispose();
    }
    super.dispose();
  }

  void _reset() => setState(() {
        _check = null;
        _confirmed = false;
      });

  Map? get _picked {
    for (final t in widget.w.templates) {
      if ('${t['name']}|${t['language']}' == _tplKey) return t;
    }
    return null;
  }

  Map<String, dynamic> _tpl() {
    final p = _picked;
    return p == null
        ? {}
        : {'templateName': p['name'], 'templateLang': p['language'], 'templateParams': _params.text.trim()};
  }

  Map<String, dynamic> _input() => {
        'audience': _audience,
        'segment': _segment,
        'numbers': _numbers.text,
        'message': _s(_picked?['body']).isNotEmpty
            ? _s(_picked?['body'])
            : (_title.text.trim().isEmpty ? 'Offer' : _title.text.trim()),
        ..._tpl(),
      };

  bool get _tested {
    final p = _picked;
    if (p == null) return false;
    if (_testedHere == p['name']) return true;
    final last = _m(widget.w.settings['lastTest']);
    final at = last['at'];
    return last['template'] == p['name'] &&
        at is num &&
        DateTime.now().millisecondsSinceEpoch - at < 86400000;
  }

  /// Template text with the fill-ins shown as sample values (what the customer sees).
  String? _preview() {
    final p = _picked;
    if (p == null) return null;
    final sample = {
      '{{first}}': 'Priya',
      '{{name}}': 'Priya Shah',
      '{{brand}}': widget.w.brand.isEmpty ? 'Your store' : widget.w.brand,
      '{{link}}': 'yourstore.com/shop',
    };
    final fills = _params.text.split(',').map((x) => x.trim()).toList();
    return _s(p['body']).replaceAllMapped(RegExp(r'\{\{(\d+)\}\}'), (m) {
      final i = int.parse(m[1]!) - 1;
      if (i >= fills.length || fills[i].isEmpty) return m[0]!;
      return sample[fills[i]] ?? fills[i];
    });
  }

  Future<void> _send(int n) async {
    final ok = await confirm(
      context,
      'Send this offer to $n ${n == 1 ? 'person' : 'people'}?',
      'These are real WhatsApp messages to customers. Once sent they cannot be taken back.',
      'Send now',
    );
    if (!ok || !mounted) return;
    final r = await run('send', 'sendWaCampaign', [
      {..._input(), 'title': _title.text.trim(), 'confirm': true}
    ]);
    if (r == null || !mounted) return;
    final m = _m(r), skipped = (m['skipped'] as num?) ?? 0;
    toast(context, 'Sending to ${m['sent'] ?? n}${skipped > 0 ? ' · $skipped skipped' : ''}');
    _reset();
    widget.reload();
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final w = widget.w, cs = Theme.of(context).colorScheme;
    if (!w.configured) {
      return _page(widget.reload, [
        _Empty(Icons.campaign_outlined, 'Connect WhatsApp to send offers',
            'Add your WhatsApp number in CRM → Settings → Connect accounts.',
            action: _btn('Open CRM', Icons.open_in_new, () => _openCrm(context))),
      ]);
    }
    final picked = _picked;
    final templates = [...w.templates]
      ..sort((a, b) => (b['category'] == 'MARKETING' ? 1 : 0) - (a['category'] == 'MARKETING' ? 1 : 0));
    final params = (picked?['params'] as num?)?.toInt() ?? 0;
    final tested = _tested;
    final done1 = _audience != 'numbers' || _numbers.text.trim().length > 9;
    final blocked = w.paused || w.practice;
    final preview = _preview();
    final check = _check;
    final okCount = (check?['ok'] as num?)?.toInt() ?? 0;

    return _page(widget.reload, [
      if (w.paused)
        const _Note.error('Everything is paused. You can prepare and check an offer, but it can be sent only after you switch to Live.')
      else if (w.practice)
        const _Note.warn('Practice mode is on. You can prepare, test on your phone and check an offer; switch to Live to send it to customers.'),
      if (w.badQuality)
        _Note.error('Your number quality is ${w.quality}. Offers are paused automatically to protect the number.'),
      if (w.optedIn == 0)
        _Note.warn('Nobody has agreed to get offers yet, so no one can receive one.',
            action: TextButton(onPressed: () => _goTab(context, 0), child: const Text('Get opt-ins'))),

      _Step(1, 'Who gets it', done: done1, children: [
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final e in _audiences.entries)
            ChoiceChip(
              label: Text(e.value),
              selected: _audience == e.key,
              onSelected: (_) {
                _audience = e.key;
                _reset();
              },
            ),
        ]),
        if (_audience == 'segment') ...[
          const SizedBox(height: 12),
          _drop('Segment', _segment, _segmentNames, (v) {
            _segment = v;
            _reset();
          }),
        ],
        if (_audience == 'numbers') ...[
          const SizedBox(height: 12),
          TextField(
            controller: _numbers,
            maxLines: 4,
            minLines: 3,
            keyboardType: TextInputType.multiline,
            style: const TextStyle(fontFamily: 'monospace', fontSize: 13),
            decoration: const InputDecoration(labelText: 'Phone numbers', hintText: '9876543210\n9825012345'),
            onChanged: (_) => _reset(),
          ),
          _hint(context, 'Only numbers with an opt-in record get it. Bought or copied lists are never messaged.',
              color: _amber),
        ],
        _hint(context, '${w.optedIn} ${w.optedIn == 1 ? 'person has' : 'people have'} agreed to get offers.'),
      ]),

      _Step(2, 'Pick the message', done: picked != null, children: [
        if (templates.isEmpty)
          _Empty(Icons.description_outlined, 'No approved templates',
              'Offers need a Meta-approved template: that is how WhatsApp allows messages to people who did not write first.',
              action: _btn('Create a template', Icons.add, () => _goTab(context, 3)))
        else ...[
          _drop<String>(
            'Template',
            _tplKey,
            {
              for (final t in templates)
                '${t['name']}|${t['language']}':
                    '${_s(t['name']).replaceAll('_', ' ')} · ${t['language']}${t['category'] == 'MARKETING' ? '' : ' · ${_s(t['category']).toLowerCase()} (not for offers)'}',
            },
            (v) {
              final t = templates.firstWhere((x) => '${x['name']}|${x['language']}' == v);
              _tplKey = v;
              _params.text = _fill[((t['params'] as num?)?.toInt() ?? 0).clamp(0, 4)];
              _reset();
            },
          ),
          if (picked != null && picked['category'] != 'MARKETING')
            _hint(context,
                'This is a ${_s(picked['category']).toLowerCase()} template. Offers must use a marketing template (Meta rule).',
                color: _red),
          if (picked != null && params > 0) ...[
            TextField(
              controller: _params,
              style: const TextStyle(fontFamily: 'monospace'),
              decoration: InputDecoration(
                labelText: 'Fill-ins for ${[for (var i = 1; i <= params; i++) '{{$i}}'].join(', ')}',
                helperText: 'Use {{first}} (first name), {{brand}}, {{link}} or plain words, separated by commas.',
                helperMaxLines: 2,
              ),
              onChanged: (_) => _reset(),
            ),
            const SizedBox(height: 12),
          ],
          TextField(
            controller: _title,
            maxLength: 80,
            decoration: const InputDecoration(
                labelText: 'Name for your records (optional)', hintText: 'e.g. Diwali kurti offer'),
          ),
        ],
        const SizedBox(height: 4),
        Text('Preview', style: Theme.of(context).textTheme.labelLarge),
        const SizedBox(height: 6),
        _Bubble(preview, stop: picked?['category'] == 'MARKETING'),
      ]),

      _Step(3, 'Test on your own phone', done: tested, locked: picked == null, children: [
        Row(children: [
          Expanded(
            child: TextField(
              controller: _phone,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(labelText: 'Your WhatsApp number'),
              onChanged: (_) => setState(() {}),
            ),
          ),
          const SizedBox(width: 8),
          _btn(
            'Send test',
            Icons.send_outlined,
            picked == null || _phone.text.replaceAll(RegExp(r'\D'), '').length < 10
                ? null
                : () async {
                    final r = await run('test', 'sendWaCampaignTest', [
                      {'phone': _phone.text.trim(), ..._tpl()}
                    ], ok: 'Test sent: check your WhatsApp');
                    if (r != null && mounted) {
                      setState(() => _testedHere = _s(picked['name']));
                      widget.reload();
                    }
                  },
            busy: busy('test'),
            busyLabel: 'Sending…',
          ),
        ]),
        _hint(
          context,
          tested
              ? 'Test sent. Check it looks right on your phone.'
              : 'See exactly what customers will get before anyone else does.',
          color: tested ? _green : null,
        ),
      ]),

      _Step(4, 'Check and send', done: false, locked: !tested, children: [
        if (check == null)
          SizedBox(
            width: double.infinity,
            child: _btn('Check who gets it (sends nothing)', Icons.verified_user_outlined,
                !tested
                    ? null
                    : () async {
                        final r = await run('check', 'checkWaCampaign', [_input()]);
                        if (r is Map && mounted) setState(() => _check = r);
                      },
                busy: busy('check'), busyLabel: 'Checking…', filled: true),
          )
        else ...[
          _grid([
            _Stat('will get it', '$okCount', color: _green),
            _Stat('skipped', '${((check['total'] as num?) ?? 0) - okCount}'),
            _Stat(((check['price'] as num?) ?? 0) > 0 ? 'est. cost' : 'set price in Settings',
                ((check['price'] as num?) ?? 0) > 0 ? rupee((check['cost'] as num?) ?? 0) : '—'),
          ], cols: 3),
          if (((check['later'] as num?) ?? 0) > 0)
            _hint(context,
                '${check['later']} will get it at ${w.intOf('quietTo')}:00 (quiet hours now).'),
          for (final x in _l(check['skipped'])) _hint(context, '• ${x['n']} skipped: ${x['reason']}'),
          const SizedBox(height: 8),
          if (okCount > 0) ...[
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              controlAffinity: ListTileControlAffinity.leading,
              value: _confirmed,
              onChanged: (v) => setState(() => _confirmed = v == true),
              title: Text(
                  'I checked the test and want to send this offer to $okCount ${okCount == 1 ? 'person' : 'people'}.'),
            ),
            if (blocked)
              _hint(context, w.paused ? 'Paused: switch to Live to send.' : 'Practice mode: switch to Live to send.',
                  color: _amber),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(
                child: _btn('Send to $okCount', Icons.send,
                    _confirmed && !blocked ? () => _send(okCount) : null,
                    busy: busy('send'), busyLabel: 'Sending…', filled: true),
              ),
              const SizedBox(width: 8),
              TextButton(onPressed: working ? null : _reset, child: const Text('Change')),
            ]),
          ] else
            Row(children: [
              const Expanded(child: Text('Nobody can get it right now. Collect opt-ins with your link (Overview).')),
              TextButton(onPressed: _reset, child: const Text('Change')),
            ]),
        ],
      ]),

      Card(
        margin: EdgeInsets.zero,
        color: _green.withValues(alpha: 0.06),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: DefaultTextStyle.merge(
            style: TextStyle(fontSize: 13, color: cs.onSurfaceVariant, height: 1.5),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                const Icon(Icons.verified_user, color: _green, size: 20),
                const SizedBox(width: 8),
                Text('Safety is automatic', style: Theme.of(context).textTheme.titleSmall),
              ]),
              const SizedBox(height: 6),
              const Text('• Only people who opted in. STOP works at once.'),
              Text('• Max ${w.intOf('per2Days')} offer per 2 days, ${w.intOf('perMonth')} per month, per person.'),
              Text('• Nothing between ${w.intOf('quietFrom')}:00 and ${w.intOf('quietTo')}:00.'),
              const Text('• Stops by itself if quality drops or many sends fail.'),
              if (((w.wa['queued'] as num?) ?? 0) > 0)
                Text('${w.wa['queued']} messages waiting to send.',
                    style: TextStyle(fontWeight: FontWeight.w600, color: cs.onSurface)),
            ]),
          ),
        ),
      ),
    ]);
  }
}

/// Numbered step card; dimmed and not tappable until the step before it is done.
class _Step extends StatelessWidget {
  final int no;
  final String title;
  final bool done, locked;
  final List<Widget> children;
  const _Step(this.no, this.title, {required this.done, this.locked = false, required this.children});
  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Opacity(
      opacity: locked ? 0.5 : 1,
      child: IgnorePointer(
        ignoring: locked,
        child: Section(
          children: [
            Row(children: [
              done
                  ? const Icon(Icons.check_circle, color: _green, size: 26)
                  : CircleAvatar(
                      radius: 13,
                      backgroundColor: cs.primary,
                      child: Text('$no', style: TextStyle(fontSize: 13, color: cs.onPrimary)),
                    ),
              const SizedBox(width: 10),
              Expanded(child: Text(title, style: Theme.of(context).textTheme.titleMedium)),
            ]),
            const SizedBox(height: 12),
            ...children,
          ],
        ),
      ),
    );
  }
}

/// WhatsApp-style chat bubble preview.
class _Bubble extends StatelessWidget {
  final String? text;
  final bool stop;
  const _Bubble(this.text, {this.stop = false});
  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: dark ? const Color(0xFF0B141A) : const Color(0xFFEFEAE2),
        borderRadius: BorderRadius.circular(14),
      ),
      child: text == null
          ? Padding(
              padding: const EdgeInsets.symmetric(vertical: 16),
              child: Text('Pick a template to see it here.',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 12, color: dark ? Colors.white60 : Colors.black54)),
            )
          : Align(
              alignment: Alignment.centerRight,
              child: Container(
                constraints: const BoxConstraints(maxWidth: 320),
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(
                  color: dark ? const Color(0xFF005C4B) : const Color(0xFFD9FDD3),
                  borderRadius: const BorderRadius.only(
                    topLeft: Radius.circular(12),
                    topRight: Radius.circular(3),
                    bottomLeft: Radius.circular(12),
                    bottomRight: Radius.circular(12),
                  ),
                ),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(text!, style: TextStyle(fontSize: 14, color: dark ? Colors.white : Colors.black87)),
                  if (stop)
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text('Reply STOP to unsubscribe',
                          style: TextStyle(fontSize: 11, color: dark ? Colors.white54 : Colors.black45)),
                    ),
                ]),
              ),
            ),
    );
  }
}
