part of 'social_whatsapp.dart';

const _ready = [
  (
    'new_arrivals',
    'MARKETING',
    'Hi {{1}}! New arrivals are here at {{brand}} ✨ See the latest collection: {{2}}',
    ['Priya', 'https://example.com/shop']
  ),
  (
    'festive_offer',
    'MARKETING',
    'Hi {{1}}, our festive collection at {{brand}} is live with {{2}} off. Shop here: {{3}}',
    ['Priya', '10%', 'https://example.com/shop']
  ),
  (
    'order_update',
    'UTILITY',
    'Hi {{1}}, your order {{2}} is {{3}}. Track it here: {{4}}',
    ['Priya', 'ORD123', 'shipped', 'https://example.com/account/orders']
  ),
];

/// Templates: live status from Meta, and a new-template form with ready examples and an AI draft.
class _Templates extends StatefulWidget {
  final _Wa w;
  final VoidCallback reload;
  const _Templates(this.w, this.reload);
  @override
  State<_Templates> createState() => _TemplatesState();
}

class _TemplatesState extends State<_Templates> with _Busy, AutomaticKeepAliveClientMixin {
  @override
  bool get wantKeepAlive => true;

  List? _list;
  Map _alerts = const {};
  String _err = '', _sent = '';
  var _loading = false;

  final _idea = TextEditingController(), _name = TextEditingController(), _body = TextEditingController();
  var _category = 'MARKETING', _language = 'en';
  var _examples = <String>[];
  var _gen = 0; // bumps when the form is filled from outside, so example fields pick up new values

  @override
  void initState() {
    super.initState();
    if (widget.w.configured) _load();
  }

  @override
  void dispose() {
    for (final c in [_idea, _name, _body]) {
      c.dispose();
    }
    super.dispose();
  }

  /// Loads straight from Meta. Errors stay on screen (with Try again) instead of a passing toast.
  Future<void> _load() async {
    setState(() {
      _loading = true;
      _err = '';
    });
    try {
      final r = _m(await Api.post('admin/loadWaTemplates', []));
      if (mounted) {
        setState(() {
          _list = _l(r['list']);
          _alerts = _m(r['alerts']);
        });
      }
    } catch (e) {
      if (mounted) setState(() => _err = '$e');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  List<String> get _vars =>
      RegExp(r'\{\{\d+\}\}').allMatches(_body.text).map((m) => m[0]!).toSet().toList();

  void _fillForm(String name, String category, String body, List examples) => setState(() {
        _name.text = name;
        _category = category;
        _body.text = body;
        _examples = examples.map((e) => '$e').toList();
        _sent = '';
        _gen++;
      });

  Future<void> _draft() async {
    FocusScope.of(context).unfocus();
    final r = await run('ai', 'draftWaTemplate', [
      {'idea': _idea.text.trim(), 'category': _category}
    ], ok: 'Draft ready: check it, then submit');
    if (r is Map && mounted) _fillForm(_s(r['name']), _category, _s(r['body']), _l(r['examples']));
  }

  Future<void> _submit() async {
    final vars = _vars;
    if (_examples.length < vars.length || _examples.take(vars.length).any((e) => e.trim().isEmpty)) {
      toast(context, 'Give an example value for every ${vars.join(', ')}');
      return;
    }
    final ok = await confirm(
      context,
      'Submit "${_name.text.trim()}" to Meta?',
      'Meta reviews every template; approval takes minutes to a day. A submitted template cannot be edited, '
          'only deleted in WhatsApp Manager.',
      'Submit',
    );
    if (!ok || !mounted) return;
    final r = await run('submit', 'submitWaTemplate', [
      {
        'name': _name.text.trim(),
        'category': _category,
        'language': _language,
        'body': _body.text.trim(),
        'examples': _examples.take(vars.length).map((e) => e.trim()).toList(),
      }
    ]);
    if (r is! Map || !mounted) return;
    setState(() {
      _sent = '${r['name']} (${_s(r['status']).toLowerCase()})';
      _name.clear();
      _body.clear();
      _examples = [];
      _gen++;
    });
    _load();
    widget.reload();
  }

  static Color _tone(String s) =>
      s == 'APPROVED' ? _green : (RegExp('PENDING|IN_APPEAL').hasMatch(s) ? _amber : _red);

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final w = widget.w, cs = Theme.of(context).colorScheme, t = Theme.of(context).textTheme;
    final vars = _vars;
    final list = _list;
    final canSubmit = w.configured && _name.text.trim().isNotEmpty && _body.text.trim().length >= 10;

    return _page(() {
      if (w.configured) _load();
      widget.reload();
    }, [
      Section(
        title: 'Your templates',
        trailing: !w.configured
            ? null
            : IconButton(
                tooltip: 'Refresh from Meta',
                onPressed: _loading ? null : _load,
                icon: _loading
                    ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.refresh),
              ),
        children: [
          if (!w.configured)
            const _Empty(Icons.link_off, 'WhatsApp not connected', 'Connect WhatsApp in CRM → Settings to see your templates.')
          else if (_err.isNotEmpty)
            _Note.error(_err, action: TextButton(onPressed: _load, child: const Text('Try again')))
          else if (list == null)
            for (var i = 0; i < 3; i++)
              const Padding(padding: EdgeInsets.only(bottom: 8), child: Bone(height: 64))
          else if (list.isEmpty)
            const _Empty(Icons.description_outlined, 'No templates yet', 'Create your first one below.')
          else
            for (final tp in list)
              Container(
                width: double.infinity,
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                    color: cs.surfaceContainerHighest.withValues(alpha: 0.6), borderRadius: BorderRadius.circular(14)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Expanded(
                      child: Text(_s(tp['name']),
                          style: const TextStyle(fontFamily: 'monospace', fontWeight: FontWeight.w700)),
                    ),
                    Pill(_s(tp['status']).toLowerCase(), _tone(_s(tp['status']))),
                  ]),
                  Text('${tp['language']} · ${_s(tp['category']).toLowerCase()}', style: t.bodySmall),
                  const SizedBox(height: 6),
                  Text(_s(tp['body']), style: const TextStyle(fontSize: 13)),
                  if (_alerts[tp['name']] != null) _hint(context, 'Meta: ${_alerts[tp['name']]}', color: _red),
                ]),
              ),
        ],
      ),

      Section(title: 'New template', children: [
        Text('Start from an example', style: t.labelLarge),
        const SizedBox(height: 6),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final r in _ready)
            ActionChip(
              label: Text(r.$1.replaceAll('_', ' ')),
              onPressed: () => _fillForm(r.$1, r.$2, r.$3.replaceAll('{{brand}}', w.brand.isEmpty ? 'our store' : w.brand), r.$4),
            ),
        ]),
        const SizedBox(height: 14),
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: TextField(
              controller: _idea,
              decoration: const InputDecoration(
                  labelText: 'Or describe it', hintText: 'e.g. tell customers new lehengas arrived'),
              onChanged: (_) => setState(() {}),
            ),
          ),
          const SizedBox(width: 8),
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: _btn('AI draft', Icons.auto_awesome,
                w.ai && _idea.text.trim().length >= 5 ? _draft : null,
                busy: busy('ai'), busyLabel: 'Writing…'),
          ),
        ]),
        if (!w.ai) _hint(context, 'AI drafts need ANTHROPIC_API_KEY on the server.'),
        const SizedBox(height: 14),
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            flex: 3,
            child: TextField(
              controller: _name,
              style: const TextStyle(fontFamily: 'monospace'),
              decoration: const InputDecoration(labelText: 'Name', hintText: 'new_arrivals'),
              onChanged: (_) => setState(() {}),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            flex: 2,
            child: _drop('Language', _language, const {'en': 'English', 'gu': 'Gujarati', 'hi': 'Hindi'},
                (v) => setState(() => _language = v)),
          ),
        ]),
        SizedBox(
          width: double.infinity,
          child: SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'MARKETING', icon: Icon(Icons.campaign_outlined), label: Text('Offer / news')),
              ButtonSegment(value: 'UTILITY', icon: Icon(Icons.local_shipping_outlined), label: Text('Order update')),
            ],
            selected: {_category},
            onSelectionChanged: (v) => setState(() => _category = v.first),
          ),
        ),
        _hint(context,
            _category == 'MARKETING' ? 'Promotions. Only reaches people who opted in.' : 'Only about an order. No promotion at all.'),
        const SizedBox(height: 12),
        TextField(
          controller: _body,
          maxLines: 6,
          minLines: 4,
          maxLength: 1024,
          keyboardType: TextInputType.multiline,
          decoration: const InputDecoration(
              labelText: 'Message', hintText: 'Hi {{1}}! …', helperText: 'Use {{1}} for the first name, {{2}}, {{3}} for other values.'),
          onChanged: (_) => setState(() {}),
        ),
        for (final (i, v) in vars.indexed)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: TextFormField(
              key: ValueKey('ex$_gen-$i'),
              initialValue: i < _examples.length ? _examples[i] : '',
              decoration: InputDecoration(labelText: 'Example for $v', isDense: true),
              onChanged: (x) => setState(() {
                while (_examples.length <= i) {
                  _examples.add('');
                }
                _examples[i] = x;
              }),
            ),
          ),
        if (_category == 'MARKETING')
          _hint(context,
              '"Reply STOP to unsubscribe" is added at the bottom automatically. Must include "${w.brand.isEmpty ? 'your business name' : w.brand}".'),
        const SizedBox(height: 8),
        if (_body.text.trim().isNotEmpty) ...[
          _Bubble(
            _body.text.replaceAllMapped(RegExp(r'\{\{(\d+)\}\}'), (m) {
              final i = int.parse(m[1]!) - 1;
              return i < _examples.length && _examples[i].trim().isNotEmpty ? _examples[i] : m[0]!;
            }),
            stop: _category == 'MARKETING',
          ),
          const SizedBox(height: 12),
        ],
        if (_sent.isNotEmpty)
          _Note.ok('Sent to Meta for review: $_sent. Approval usually takes minutes to a day; it shows above when approved.'),
        SizedBox(
          width: double.infinity,
          child: _btn('Submit to Meta for review', Icons.send, canSubmit ? _submit : null,
              busy: busy('submit'), busyLabel: 'Submitting…', filled: true),
        ),
      ]),
    ]);
  }
}
