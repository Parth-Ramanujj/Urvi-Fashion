part of 'crm.dart';

const _leadColor = {
  'hot': Color(0xFFE11D48),
  'warm': _amber,
  'cold': Color(0xFF0284C7),
};

/// Phone numbers found in pasted text / CSV (Indian mobiles, optional +91).
List<String> _phones(String text) => {
      for (final m in RegExp(r'(?:\+?91)?[6-9]\d{9}').allMatches(text)) m[0]!
    }.toList();

class _Customers extends StatefulWidget {
  final dynamic d;
  final VoidCallback reload;
  const _Customers(this.d, this.reload);
  @override
  State<_Customers> createState() => _CustomersState();
}

class _CustomersState extends State<_Customers> {
  String _q = '', _lead = 'all', _segment = 'all';

  List get _all => _l(widget.d['customers']);
  List get _products => _l(widget.d['products']);
  int _count(String l) =>
      l == 'all' ? _all.length : _all.where((c) => c['leadTemp'] == l).length;

  List get _filtered => _all.where((c) {
        if (_lead != 'all' && c['leadTemp'] != _lead) return false;
        if (_segment != 'all' && c['segment'] != _segment) return false;
        final hay =
            '${c['name']} ${c['email'] ?? ''} ${c['phone'] ?? ''} ${_l(c['tags']).join(' ')}'
                .toLowerCase();
        return hay.contains(_q.toLowerCase());
      }).toList();

  Future<void> _exportCsv() async {
    String q(dynamic v) => '"${_s(v).replaceAll('"', '""')}"';
    final rows = [
      'Name,Phone,Email,Lead,Segment,Orders,Spend,WhatsApp Opt-in',
      for (final c in _filtered)
        [
          q(c['name']),
          _s(c['phone']),
          _s(c['email']),
          c['leadTemp'],
          c['segment'],
          c['orders'],
          c['spend'],
          c['whatsappOptIn'] == true ? 'Yes' : 'No'
        ].join(','),
    ];
    await SharePlus.instance.share(ShareParams(
      files: [
        XFile.fromData(utf8.encode(rows.join('\n')), mimeType: 'text/csv')
      ],
      fileNameOverrides: ['customers-$_lead.csv'],
    ));
  }

  Future<void> _compose(Map c) async {
    final text = TextEditingController();
    if (!await _sheet(context, 'WhatsApp · ${c['name']}', 'Queue WhatsApp message',
        (set) => [AdminField(text, 'Message', lines: 5)],
        help:
            'Sends from your connected WhatsApp session. Use {{first}} or {{brand}} for personalisation.') ||
        !mounted ||
        text.text.trim().isEmpty) {
      return;
    }
    await _run(context, 'sendWhatsAppToCustomer', [c['id'], text.text],
        widget.reload, 'Message queued');
  }

  Future<void> _segmentCampaign() async {
    var segment = 'vip', ok = false;
    final msg = TextEditingController(
        text:
            'Hi {{first}}! A little something from {{brand}}: use code STYLE20 for 20% off your next order. {{link}}');
    if (!await _sheet(
            context,
            'WhatsApp campaign by segment',
            'Queue campaign',
            (set) => [
                  _drop('Segment', segment, _segments, (v) => set(() => segment = v)),
                  AdminField(msg, 'Message', lines: 4),
                  _check(
                      'I understand this sends a real WhatsApp message to every opted-in customer in this segment.',
                      ok,
                      (v) => set(() => ok = v)),
                ],
            help:
                'Only customers with a phone number and WhatsApp opt-in receive it. Max 500 per send.',
            canSubmit: () => ok) ||
        !mounted) {
      return;
    }
    await _run(
        context,
        'sendSegmentWhatsApp',
        [
          {'segment': segment, 'message': msg.text, 'confirm': ok}
        ],
        widget.reload,
        (r) => 'Queued for ${r?['sent']} customers');
  }

  Future<void> _bulkNumbers() async {
    var ok = false;
    final numbers = TextEditingController(),
        msg = TextEditingController(
            text: 'Hi! Check out our latest collection at {{brand}} ✨ {{link}}');
    if (!await _sheet(
            context,
            'Upload / paste phone numbers',
            'Send to uploaded numbers',
            (set) => [
                  Align(
                    alignment: Alignment.centerLeft,
                    child: TextButton.icon(
                      icon: const Icon(Icons.content_paste),
                      label: const Text('Paste numbers / CSV from clipboard'),
                      onPressed: () async {
                        final clip = await Clipboard.getData('text/plain');
                        final found = _phones(clip?.text ?? '');
                        set(() => numbers.text = found.join('\n'));
                        if (mounted) toast(context, 'Loaded ${found.length} phone numbers');
                      },
                    ),
                  ),
                  AdminField(numbers, 'Phone numbers (one per line or comma separated)',
                      lines: 4),
                  AdminField(msg, 'Message', lines: 4),
                  _check('I understand this sends WhatsApp messages to all listed numbers.',
                      ok, (v) => set(() => ok = v)),
                ],
            canSubmit: () => ok) ||
        !mounted) {
      return;
    }
    await _run(
        context,
        'sendBulkNumbersWhatsApp',
        [
          {'numbers': numbers.text, 'message': msg.text, 'confirm': ok}
        ],
        widget.reload,
        (r) => 'Queued for ${r?['sent']} numbers');
  }

  Future<void> _productCampaign() async {
    final products = _products;
    final picked = products.take(2).map((p) => '${p['id']}').toSet();
    var audience = 'hot', ok = false;
    final numbers = TextEditingController();
    final first = products.isEmpty ? null : products.first;
    final msg = TextEditingController(
        text: first != null
            ? 'Hi {{first}}! ✨ New Stock Alert from {{brand}}:\n*${first['name']}* now at ₹${first['price']}!\nShop now: {{link}}'
            : 'Hi {{first}}! ✨ New Stock just arrived at {{brand}}! Shop now: {{link}}');
    void pick(String id, bool on) {
      on ? picked.add(id) : picked.remove(id);
      final list = products
          .where((p) => picked.contains('${p['id']}'))
          .take(3)
          .map((p) => '• *${p['name']}* — ₹${p['price']}')
          .join('\n');
      if (list.isNotEmpty) {
        msg.text = 'Hi {{first}}! ✨ New Stock Alert from {{brand}}:\n$list\n\nShop now: {{link}}';
      }
    }

    if (!await _sheet(
            context,
            'New stock / product WhatsApp campaign',
            'Launch product WhatsApp alert',
            (set) => [
                  Text('Select products to promote',
                      style: Theme.of(context).textTheme.labelLarge),
                  SizedBox(
                    height: 220,
                    child: ListView(children: [
                      for (final p in products.take(30))
                        CheckboxListTile(
                          contentPadding: EdgeInsets.zero,
                          dense: true,
                          value: picked.contains('${p['id']}'),
                          onChanged: (v) => set(() => pick('${p['id']}', v == true)),
                          title: Text(
                              '${p['name']}${p['isNew'] == true ? ' · New' : ''}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis),
                          subtitle: Text(rupee(p['price'])),
                        ),
                    ]),
                  ),
                  const SizedBox(height: 8),
                  _drop(
                      'Target audience',
                      audience,
                      {
                        'hot': 'Hot leads (${_count('hot')})',
                        'warm': 'Warm leads (${_count('warm')})',
                        'cold': 'Cold leads (${_count('cold')})',
                        'all': 'All opted-in customers (${_count('all')})',
                        'numbers': 'Custom / uploaded phone numbers',
                      },
                      (v) => set(() => audience = v)),
                  if (audience == 'numbers')
                    AdminField(numbers, 'Phone numbers (one per line or comma separated)',
                        lines: 3),
                  AdminField(msg, 'WhatsApp message', lines: 4),
                  _check('Confirm sending this product alert via WhatsApp.', ok,
                      (v) => set(() => ok = v)),
                ],
            canSubmit: () => ok) ||
        !mounted) {
      return;
    }
    await _run(
        context,
        'sendProductCampaignWhatsApp',
        [
          {
            'productIds': picked.toList(),
            'audience': audience,
            'numbers': numbers.text,
            'message': msg.text,
            'confirm': ok,
          }
        ],
        widget.reload,
        (r) => 'Sent product alert to ${r?['sent']} recipients!');
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final shown = _filtered;
    Widget chip(String id, String label) => ChoiceChip(
          label: Text('$label (${_count(id)})'),
          selected: _lead == id,
          onSelected: (_) => setState(() => _lead = id),
        );
    return _page(widget.reload, [
      Wrap(spacing: 8, runSpacing: 4, children: [
        chip('all', 'All'),
        chip('hot', 'Hot'),
        chip('warm', 'Warm'),
        chip('cold', 'Cold'),
      ]),
      const SizedBox(height: 8),
      TextField(
        decoration: const InputDecoration(
            hintText: 'Search name, phone, email or tag',
            prefixIcon: Icon(Icons.search),
            isDense: true),
        onChanged: (v) => setState(() => _q = v),
      ),
      const SizedBox(height: 12),
      _drop('Segment', _segment, {'all': 'All segments', ..._segments},
          (v) => setState(() => _segment = v)),
      Wrap(spacing: 8, runSpacing: 8, children: [
        FilledButton.icon(
            onPressed: _segmentCampaign,
            icon: const Icon(Icons.send),
            label: const Text('Segment WhatsApp')),
        FilledButton.tonalIcon(
            onPressed: _productCampaign,
            icon: const Icon(Icons.inventory_2_outlined),
            label: const Text('New stock alert')),
        OutlinedButton.icon(
            onPressed: _bulkNumbers,
            icon: const Icon(Icons.upload_outlined),
            label: const Text('Upload numbers')),
        OutlinedButton.icon(
            onPressed: shown.isEmpty ? null : _exportCsv,
            icon: const Icon(Icons.download_outlined),
            label: const Text('Export CSV')),
      ]),
      const SizedBox(height: 12),
      if (shown.isEmpty) _empty(context, 'No customers match this filter.'),
      for (final c in shown)
        Card(
          margin: const EdgeInsets.only(bottom: 8),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(4, 4, 8, 8),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              ListTile(
                dense: true,
                onTap: () => push(context, AdminCustomer(id: c['id'])),
                title: Text(_s(c['name']), style: t.titleSmall),
                subtitle: Text(
                    '${c['phone'] != null ? '+91 ${c['phone']}' : (c['email'] ?? 'No contact')}'
                    '${(c['noteCount'] ?? 0) > 0 ? ' · ${c['noteCount']} note${c['noteCount'] == 1 ? '' : 's'}' : ''}\n'
                    '${_segments[c['segment']] ?? c['segment']} · ${c['orders']} orders · ${rupee(c['spend'] ?? 0)}'),
                isThreeLine: true,
              ),
              Row(children: [
                const SizedBox(width: 12),
                PopupMenuButton<String>(
                  tooltip: 'Lead status',
                  onSelected: (v) => _run(
                      context,
                      'updateCrmProfile',
                      [
                        c['id'],
                        {'leadTemp': v}
                      ],
                      widget.reload,
                      'Lead status updated'),
                  itemBuilder: (_) => [
                    const PopupMenuItem(value: '', child: Text('Auto')),
                    const PopupMenuItem(value: 'hot', child: Text('Hot')),
                    const PopupMenuItem(value: 'warm', child: Text('Warm')),
                    const PopupMenuItem(value: 'cold', child: Text('Cold')),
                  ],
                  child: Pill(
                      '${c['isManualLead'] == true ? '' : 'Auto · '}${_s(c['leadTemp']).toUpperCase()} ▾',
                      _leadColor[c['leadTemp']] ?? _grey),
                ),
                const SizedBox(width: 8),
                InkWell(
                  borderRadius: BorderRadius.circular(20),
                  onTap: () => _run(
                      context,
                      'updateCrmProfile',
                      [
                        c['id'],
                        {'whatsappOptIn': c['whatsappOptIn'] != true}
                      ],
                      widget.reload,
                      c['whatsappOptIn'] == true
                          ? 'WhatsApp opted out'
                          : 'WhatsApp opted in'),
                  child: Pill(
                      c['whatsappOptIn'] == true ? 'opted in' : 'opted out',
                      c['whatsappOptIn'] == true ? _green : _grey),
                ),
                const Spacer(),
                TextButton.icon(
                    onPressed: c['phone'] == null ? null : () => _compose(c),
                    icon: const Icon(Icons.chat_outlined, size: 18),
                    label: const Text('WhatsApp')),
              ]),
            ]),
          ),
        ),
    ]);
  }
}
