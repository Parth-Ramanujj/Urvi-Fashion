part of 'social_whatsapp.dart';

const _ruleKeys = ['welcome', 'welcomeText', 'per2Days', 'perMonth', 'quietFrom', 'quietTo', 'hoursFrom', 'hoursTo', 'afterHoursText', 'priceMarketing', 'priceUtility'];

/// Settings: chat rules, hours, prices, and the WhatsApp business profile.
class _Settings extends StatefulWidget {
  final _Wa w;
  final VoidCallback reload;
  const _Settings(this.w, this.reload);
  @override
  State<_Settings> createState() => _SettingsState();
}

class _SettingsState extends State<_Settings> with _Busy, AutomaticKeepAliveClientMixin {
  @override
  bool get wantKeepAlive => true;

  late Map<String, dynamic> _f = _saved();
  late final _welcomeText = TextEditingController(text: _s(_f['welcomeText']));
  late final _afterText = TextEditingController(text: _s(_f['afterHoursText']));
  late final _priceM = TextEditingController(text: _price(_f['priceMarketing']));
  late final _priceU = TextEditingController(text: _price(_f['priceUtility']));

  // Business profile (loaded from Meta on demand).
  Map<String, TextEditingController>? _p;
  var _vertical = 'APPAREL';
  String _pErr = '';

  static String _price(dynamic v) => v is num && v > 0 ? '$v' : '';

  Map<String, dynamic> _saved([_Wa? w]) => {
        for (final k in _ruleKeys)
          k: switch ((w ?? widget.w).settings[k]) {
            num n => n,
            bool b => b,
            final v => _s(v),
          },
      };

  bool get _dirty {
    final s = _saved();
    return _ruleKeys.any((k) => _f[k] != s[k]);
  }

  void _resetFields() {
    _f = _saved();
    _welcomeText.text = _s(_f['welcomeText']);
    _afterText.text = _s(_f['afterHoursText']);
    _priceM.text = _price(_f['priceMarketing']);
    _priceU.text = _price(_f['priceUtility']);
  }

  void _undo() => setState(_resetFields);

  @override
  void didUpdateWidget(_Settings old) {
    super.didUpdateWidget(old);
    // Fresh server values and nothing typed since the last ones: show them.
    final before = _saved(old.w);
    if (_ruleKeys.every((k) => _f[k] == before[k])) _resetFields();
  }

  @override
  void dispose() {
    for (final c in [_welcomeText, _afterText, _priceM, _priceU, ...?_p?.values]) {
      c.dispose();
    }
    super.dispose();
  }

  void _set(String k, dynamic v) => setState(() => _f[k] = v);

  Future<void> _saveRules() async {
    FocusScope.of(context).unfocus();
    if (_s(_f['welcomeText']).trim().isEmpty || _s(_f['afterHoursText']).trim().isEmpty) {
      toast(context, 'Write both the welcome and the closed-hours message');
      return;
    }
    for (final k in ['priceMarketing', 'priceUtility']) {
      final v = _f[k];
      if (v is! num || v < 0 || v >= 100) {
        toast(context, 'Price must be 0–100 rupees');
        return;
      }
    }
    if (await run('rules', 'saveWaSettings', [_f], ok: 'Saved') != null) widget.reload();
  }

  Future<void> _loadProfile() async {
    setState(() => _pErr = '');
    final r = await run('load', 'loadWaProfile', []);
    if (!mounted) return;
    if (r == null) {
      setState(() => _pErr = 'Could not load the profile from WhatsApp.');
      return;
    }
    final p = _m(r);
    setState(() {
      _p = {
        'about': TextEditingController(text: _s(p['about'])),
        'description': TextEditingController(text: _s(p['description'])),
        'address': TextEditingController(text: _s(p['address'])),
        'email': TextEditingController(text: _s(p['email'])),
        'website': TextEditingController(text: _l(p['websites']).isEmpty ? '' : _s(_l(p['websites']).first)),
      };
      final v = _s(p['vertical']);
      _vertical = const ['APPAREL', 'RETAIL', 'BEAUTY', 'OTHER'].contains(v) ? v : 'APPAREL';
    });
  }

  Future<void> _saveProfile() async {
    final p = _p!;
    FocusScope.of(context).unfocus();
    final ok = await confirm(context, 'Update your WhatsApp profile?',
        'Customers see this right away when they tap your business name in WhatsApp.', 'Update');
    if (!ok || !mounted) return;
    await run('profile', 'updateWaProfile', [
      {for (final e in p.entries) e.key: e.value.text.trim(), 'vertical': _vertical}
    ], ok: 'Profile updated');
  }

  Widget _hour(String k, String label) => _drop<int>(
        label,
        (_f[k] as num?)?.toInt() ?? 0,
        {for (var h = 0; h < 24; h++) h: '${'$h'.padLeft(2, '0')}:00'},
        (v) => _set(k, v),
      );

  Widget _pair(Widget a, Widget b) => Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(child: a),
        const SizedBox(width: 10),
        Expanded(child: b),
      ]);

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final w = widget.w, t = Theme.of(context).textTheme;
    final dirty = _dirty, p = _p;

    return _page(widget.reload, [
      Section(title: 'Chat rules', children: [
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          value: _f['welcome'] == true,
          onChanged: (v) => _set('welcome', v),
          title: const Text('Welcome new contacts'),
          subtitle: const Text('And ask if they want offers (Yes / No buttons)'),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _welcomeText,
          maxLines: 3,
          minLines: 2,
          maxLength: 600,
          decoration: const InputDecoration(labelText: 'Welcome message'),
          onChanged: (v) => _set('welcomeText', v),
        ),
        const SizedBox(height: 8),
        Text('Opening hours (India time)', style: t.labelLarge),
        const SizedBox(height: 8),
        _pair(_hour('hoursFrom', 'Open from'), _hour('hoursTo', 'Open until')),
        TextField(
          controller: _afterText,
          maxLines: 3,
          minLines: 2,
          maxLength: 600,
          decoration: const InputDecoration(
              labelText: 'Message when closed', helperText: 'Sent once a day per customer'),
          onChanged: (v) => _set('afterHoursText', v),
        ),
        const SizedBox(height: 12),
        Text('Offers', style: t.labelLarge),
        const SizedBox(height: 8),
        _pair(_hour('quietFrom', 'No offers after'), _hour('quietTo', 'No offers before')),
        _pair(
          _drop<int>('Per 2 days', (_f['per2Days'] as num?)?.toInt() ?? 0, const {0: '0 (off)', 1: '1'},
              (v) => _set('per2Days', v)),
          _drop<int>('Per month', (_f['perMonth'] as num?)?.toInt() ?? 0,
              {for (var i = 0; i <= 4; i++) i: i == 0 ? '0 (off)' : '$i'}, (v) => _set('perMonth', v)),
        ),
        _hint(context, 'Never more than 1 offer per 2 days and 4 per month per person, to protect your number.'),
        const SizedBox(height: 12),
        Text('Meta prices (for cost estimates)', style: t.labelLarge),
        const SizedBox(height: 8),
        _pair(
          TextField(
            controller: _priceM,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: const InputDecoration(labelText: 'Per offer message', prefixText: '₹ '),
            onChanged: (v) => _set('priceMarketing', double.tryParse(v.trim().isEmpty ? '0' : v.trim()) ?? v),
          ),
          TextField(
            controller: _priceU,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: const InputDecoration(labelText: 'Per order update', prefixText: '₹ '),
            onChanged: (v) => _set('priceUtility', double.tryParse(v.trim().isEmpty ? '0' : v.trim()) ?? v),
          ),
        ),
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton.icon(
            onPressed: () => _open(context, 'https://developers.facebook.com/docs/whatsapp/pricing'),
            icon: const Icon(Icons.open_in_new, size: 16),
            label: const Text("India's rates on Meta's pricing page"),
          ),
        ),
        _hint(context, 'AI answers use the knowledge base in Instagram → Settings (shared by all channels).'),
        const SizedBox(height: 8),
        _saveBar(context, dirty: dirty, busy: busy('rules'), onSave: _saveRules, onUndo: _undo),
      ]),

      Section(
        title: 'Business profile',
        trailing: p == null || !w.configured
            ? null
            : IconButton(
                tooltip: 'Reload from WhatsApp',
                onPressed: working ? null : _loadProfile,
                icon: const Icon(Icons.refresh),
              ),
        children: [
          if (!w.configured)
            const _Empty(Icons.storefront_outlined, 'WhatsApp not connected',
                'Connect WhatsApp in CRM → Settings to edit your business profile.')
          else if (p == null) ...[
            if (_pErr.isNotEmpty) _Note.error(_pErr),
            Text('What customers see when they tap your name in WhatsApp.', style: t.bodyMedium),
            const SizedBox(height: 10),
            _btn(_pErr.isEmpty ? 'Load from WhatsApp' : 'Try again', Icons.download_outlined, _loadProfile,
                busy: busy('load'), busyLabel: 'Loading…'),
          ] else ...[
            TextField(
              controller: p['about'],
              maxLength: 139,
              decoration: const InputDecoration(labelText: 'About', helperText: 'One short line, required'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: p['description'],
              maxLines: 4,
              minLines: 2,
              maxLength: 512,
              decoration: const InputDecoration(labelText: 'Description'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: p['address'],
              maxLength: 256,
              decoration: const InputDecoration(labelText: 'Address'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: p['email'],
              keyboardType: TextInputType.emailAddress,
              decoration: const InputDecoration(labelText: 'Email'),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: p['website'],
              keyboardType: TextInputType.url,
              decoration: const InputDecoration(labelText: 'Website', hintText: 'https://'),
            ),
            const SizedBox(height: 12),
            _drop('Category', _vertical, const {
              'APPAREL': 'Clothing and apparel',
              'RETAIL': 'Shopping and retail',
              'BEAUTY': 'Beauty',
              'OTHER': 'Other',
            }, (v) => setState(() => _vertical = v)),
            _btn('Save profile', Icons.save_outlined, _saveProfile,
                busy: busy('profile'), busyLabel: 'Saving…', filled: true),
          ],
        ],
      ),

      Card(
        margin: EdgeInsets.zero,
        child: ListTile(
          leading: const Icon(Icons.bolt_outlined),
          title: const Text('Automations'),
          subtitle: const Text('Order updates, cart reminders and keyword auto-replies: CRM → More → Automations'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => _openCrm(context),
        ),
      ),
    ]);
  }
}
