part of 'crm.dart';

/// WhatsApp automations (templates + delays) and keyword auto-reply rules.
class _Automations extends StatelessWidget {
  final dynamic d;
  final VoidCallback reload;
  const _Automations(this.d, this.reload);

  Future<void> _ruleForm(BuildContext context, [Map? rule]) async {
    final name = TextEditingController(text: _s(rule?['name'])),
        id = TextEditingController(text: _s(rule?['id'])),
        keywords = TextEditingController(text: _l(rule?['keywords']).join(', ')),
        reply = TextEditingController(text: _s(rule?['reply']));
    var enabled = rule?['enabled'] ?? true, once = rule?['oncePerDay'] ?? true;
    if (!await _sheet(
            context,
            rule == null ? 'New auto-reply rule' : 'Edit · ${rule['name']}',
            'Save rule',
            (set) => [
                  AdminField(name, 'Name (e.g. Price enquiry)'),
                  AdminField(id, 'Rule id (auto from name)'),
                  AdminField(keywords, 'Keywords (comma separated, e.g. price, rate, kitna)'),
                  AdminField(reply, 'Reply (Hi {{first}}! …)', lines: 4),
                  _check('Enabled', enabled == true, (v) => set(() => enabled = v)),
                  _check('Once per customer per day', once == true, (v) => set(() => once = v)),
                ]) ||
        !context.mounted) {
      return;
    }
    final ruleId = id.text.trim().isNotEmpty
        ? id.text.trim()
        : name.text
            .toLowerCase()
            .replaceAll(RegExp(r'[^a-z0-9]+'), '-')
            .replaceAll(RegExp(r'(^-|-$)'), '');
    await _run(
        context,
        'saveAutoReplyRule',
        [
          {
            'id': ruleId.length > 30 ? ruleId.substring(0, 30) : ruleId,
            'name': name.text.trim(),
            'enabled': enabled,
            'keywords': keywords.text
                .split(',')
                .map((k) => k.trim())
                .where((k) => k.isNotEmpty)
                .toList(),
            'reply': reply.text,
            'oncePerDay': once,
          }
        ],
        reload,
        'Rule saved');
  }

  @override
  Widget build(BuildContext context) {
    final settings = _m(d['settings']);
    final rules = _l(_m(settings['whatsapp'])['rules']);
    return _page(reload, [
      Text('WhatsApp automations', style: Theme.of(context).textTheme.titleMedium),
      _empty(context, 'All automations are off by default — test one before enabling.'),
      for (final a in _l(settings['automations']))
        _AutomationCard(a, d, reload,
            key: ValueKey(
                '${a['key']}${a['enabled']}${a['template']}${a['delayMinutes']}${a['templateName']}${a['templateParams']}')),
      const SizedBox(height: 8),
      Section(
        title: 'WhatsApp auto-reply rules',
        children: [
          _empty(context,
              'Inbound WhatsApp messages matching a keyword get an instant reply (once per customer per day when enabled).'),
          Wrap(spacing: 8, children: [
            OutlinedButton(
              onPressed: () => _run(
                  context,
                  'saveAutoReplyRule',
                  [
                    {
                      'id': 'price-catalogue',
                      'name': 'Price & Catalogue',
                      'enabled': true,
                      'keywords': ['price', 'rate', 'cost', 'catalog', 'catalogue', 'link'],
                      'reply':
                          'Hi {{first}}! Check out our latest collection & prices here: {{link}} ✨',
                      'oncePerDay': true,
                    }
                  ],
                  reload,
                  'Price auto-reply added'),
              child: const Text('+ Price preset'),
            ),
            FilledButton.tonalIcon(
                onPressed: () => _ruleForm(context),
                icon: const Icon(Icons.add),
                label: const Text('New rule')),
          ]),
          if (rules.isEmpty)
            _empty(context,
                'No rules yet. Add a keyword rule to answer price, delivery or size questions automatically.'),
          for (final r in rules)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: Switch(
                value: r['enabled'] == true,
                onChanged: (v) => _run(context, 'saveAutoReplyRule', [
                  {...r, 'enabled': v}
                ], reload, v ? 'Rule enabled' : 'Rule disabled'),
              ),
              title: Text(_s(r['name'])),
              subtitle: Text('${_l(r['keywords']).join(', ')} → ${r['reply']}',
                  maxLines: 2, overflow: TextOverflow.ellipsis),
              onTap: () => _ruleForm(context, r),
              trailing: IconButton(
                icon: const Icon(Icons.delete_outline),
                onPressed: () async {
                  if (await confirm(context, 'Delete ${r['name']}?') && context.mounted) {
                    await _run(context, 'removeAutoReplyRule', [r['id']], reload, 'Rule deleted');
                  }
                },
              ),
            ),
        ],
      ),
    ]);
  }
}

class _AutomationCard extends StatefulWidget {
  final Map a;
  final dynamic d;
  final VoidCallback reload;
  const _AutomationCard(this.a, this.d, this.reload, {super.key});
  @override
  State<_AutomationCard> createState() => _AutomationCardState();
}

class _AutomationCardState extends State<_AutomationCard> {
  late bool _on = widget.a['enabled'] == true;
  late final _template = TextEditingController(text: _s(widget.a['template']));
  late final _delay = TextEditingController(text: _s(widget.a['delayMinutes'] ?? 0));
  late final _tpl = _Tpl(widget.d, widget.a);

  @override
  void dispose() {
    _template.dispose();
    _delay.dispose();
    _tpl.params.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final a = widget.a;
    return Section(
      title: _s(a['name']),
      trailing: Switch(value: _on, onChanged: (v) => setState(() => _on = v)),
      children: [
        Text(
            '${_s(a['key']).replaceAll('_', ' ')}${(a['sent'] ?? 0) > 0 ? ' · ${a['sent']} sent' : ''}',
            style: Theme.of(context).textTheme.bodySmall),
        const SizedBox(height: 8),
        AdminField(_template, 'Template', lines: 3,
            help:
                'Placeholders: {{first}}, {{name}}, {{brand}}, {{orderRef}}, {{orderTotal}}, {{status}}, {{product}}, {{size}}, {{color}}, {{link}}'),
        ..._tpl.fields(context, setState),
        Row(children: [
          SizedBox(width: 130, child: AdminField(_delay, 'Delay (min)', number: true)),
          const Spacer(),
          FilledButton.icon(
            icon: const Icon(Icons.save_outlined, size: 18),
            label: const Text('Save'),
            onPressed: () => _run(
                context,
                'saveAutomation',
                [
                  {
                    'key': a['key'],
                    'enabled': _on,
                    'delayMinutes': int.tryParse(_delay.text) ?? 0,
                    'template': _template.text,
                    // blank values clear a previously chosen template
                    'templateName': '', 'templateLang': '', 'templateParams': '',
                    ..._tpl.payload,
                  }
                ],
                widget.reload,
                'Automation saved'),
          ),
        ]),
      ],
    );
  }
}
