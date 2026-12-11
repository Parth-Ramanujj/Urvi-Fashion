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

Future<void> _segmentCampaign(BuildContext context, dynamic d, VoidCallback reload) async {
  var segment = 'vip', ok = false;
  final tpl = _Tpl(d);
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
                ...tpl.fields(context, set),
                _check(
                    'I understand this sends a real WhatsApp message to every opted-in customer in this segment.',
                    ok,
                    (v) => set(() => ok = v)),
              ],
          help:
              'Only customers with a phone number and WhatsApp opt-in receive it. Max 500 per send.',
          canSubmit: () => ok) ||
      !context.mounted) {
    return;
  }
  await _run(
      context,
      'sendSegmentWhatsApp',
      [
        {'segment': segment, 'message': msg.text, 'confirm': ok, ...tpl.payload}
      ],
      reload,
      (r) => 'Queued for ${r?['sent']} customers');
}

Future<void> _bulkNumbers(BuildContext context, dynamic d, VoidCallback reload) async {
  var ok = false;
  final tpl = _Tpl(d);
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
                      if (context.mounted) toast(context, 'Loaded ${found.length} phone numbers');
                    },
                  ),
                ),
                AdminField(numbers, 'Phone numbers (one per line or comma separated)',
                    lines: 4),
                AdminField(msg, 'Message', lines: 4),
                ...tpl.fields(context, set),
                _check('I understand this sends WhatsApp messages to all listed numbers.',
                    ok, (v) => set(() => ok = v)),
              ],
          canSubmit: () => ok) ||
      !context.mounted) {
    return;
  }
  await _run(
      context,
      'sendBulkNumbersWhatsApp',
      [
        {'numbers': numbers.text, 'message': msg.text, 'confirm': ok, ...tpl.payload}
      ],
      reload,
      (r) => 'Queued for ${r?['sent']} numbers');
}

Future<void> _productCampaign(BuildContext context, dynamic d, VoidCallback reload) async {
  final products = _l(d['products']), all = _l(d['customers']);
  int count(String l) => l == 'all' ? all.length : all.where((c) => c['leadTemp'] == l).length;
  final picked = products.take(2).map((p) => '${p['id']}').toSet();
  var audience = 'hot', ok = false;
  final tpl = _Tpl(d);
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
                      'hot': 'Hot leads (${count('hot')})',
                      'warm': 'Warm leads (${count('warm')})',
                      'cold': 'Cold leads (${count('cold')})',
                      'all': 'All opted-in customers (${count('all')})',
                      'numbers': 'Custom / uploaded phone numbers',
                    },
                    (v) => set(() => audience = v)),
                if (audience == 'numbers')
                  AdminField(numbers, 'Phone numbers (one per line or comma separated)',
                      lines: 3),
                AdminField(msg, 'WhatsApp message', lines: 4),
                ...tpl.fields(context, set),
                _check('Confirm sending this product alert via WhatsApp.', ok,
                    (v) => set(() => ok = v)),
              ],
          canSubmit: () => ok) ||
      !context.mounted) {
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
          ...tpl.payload,
        }
      ],
      reload,
      (r) => 'Sent product alert to ${r?['sent']} recipients!');
}

/// One entry point for every outgoing WhatsApp campaign.
Future<void> _sendMenu(BuildContext context, dynamic d, VoidCallback reload) async {
  final pick = await showModalBottomSheet<int>(
    context: context,
    showDragHandle: true,
    builder: (s) => SafeArea(
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Text('Send a WhatsApp', style: Theme.of(s).textTheme.titleLarge),
        const SizedBox(height: 8),
        for (final (i, icon, title, sub) in const [
          (0, Icons.groups_outlined, 'Offer to a customer group', 'VIP, new, at-risk… only opted-in customers'),
          (1, Icons.inventory_2_outlined, 'New stock alert', 'Pick products, send to hot / warm / cold leads'),
          (2, Icons.content_paste, 'Paste phone numbers', 'Send to any list of numbers'),
        ])
          ListTile(
            leading: _IconBubble(icon, _green),
            title: Text(title),
            subtitle: Text(sub),
            onTap: () => Navigator.pop(s, i),
          ),
        const SizedBox(height: 8),
      ]),
    ),
  );
  if (!context.mounted) return;
  switch (pick) {
    case 0: await _segmentCampaign(context, d, reload);
    case 1: await _productCampaign(context, d, reload);
    case 2: await _bulkNumbers(context, d, reload);
  }
}

class _Customers extends StatefulWidget {
  final dynamic d;
  final VoidCallback reload;
  final bool dms;
  const _Customers(this.d, this.reload, {this.dms = false});
  @override
  State<_Customers> createState() => _CustomersState();
}

class _CustomersState extends State<_Customers> {
  String _q = '', _lead = 'all', _segment = 'all';
  late bool _dms = widget.dms;

  List get _all => _l(widget.d['customers']);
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
    final tpl = _Tpl(widget.d);
    if (!await _sheet(context, 'WhatsApp · ${c['name']}', 'Queue WhatsApp message',
        (set) => [AdminField(text, 'Message', lines: 5), ...tpl.fields(context, set)],
        help:
            'Sends from your connected WhatsApp number. Use {{first}} or {{brand}} for personalisation.') ||
        !mounted ||
        (text.text.trim().isEmpty && tpl.payload.isEmpty)) {
      return;
    }
    await _run(context, 'sendWhatsAppToCustomer', [c['id'], text.text, tpl.payload],
        widget.reload, 'Message queued');
  }

  void _setLead(Map c, String v) => _run(context, 'updateCrmProfile', [
        c['id'],
        {'leadTemp': v}
      ], widget.reload, 'Lead status updated');

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final shown = _filtered;
    Widget chip(String id, String label) => Padding(
          padding: const EdgeInsets.only(right: 8),
          child: ChoiceChip(
            label: Text('$label ${_count(id)}'),
            selected: _lead == id,
            onSelected: (_) => setState(() => _lead = id),
          ),
        );
    final dmLeads = _l(widget.d['socialLeads']);
    final newDms = dmLeads.where((l) => l['status'] == 'new').length;
    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: _dms
          ? null
          : FloatingActionButton.extended(
              heroTag: 'crm-send',
              onPressed: () => _sendMenu(context, widget.d, widget.reload),
              icon: const Icon(Icons.send),
              label: const Text('Send WhatsApp'),
            ),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
          child: SizedBox(
            width: double.infinity,
            child: SegmentedButton<bool>(
              segments: [
                ButtonSegment(
                    value: false,
                    icon: const Icon(Icons.people_outline),
                    label: Text('Customers ${_all.length}')),
                ButtonSegment(
                    value: true,
                    icon: const Icon(Icons.forum_outlined),
                    label: Text(newDms > 0 ? 'Leads from DMs · $newDms new' : 'Leads from DMs')),
              ],
              selected: {_dms},
              showSelectedIcon: false,
              onSelectionChanged: (v) => setState(() => _dms = v.first),
            ),
          ),
        ),
        Expanded(
          child: _dms
              ? SocialLeads(hub: {'leads': dmLeads}, reload: () async => widget.reload())
              : _customerList(cs, shown, chip),
        ),
      ]),
    );
  }

  Widget _customerList(ColorScheme cs, List shown, Widget Function(String, String) chip) =>
      _page(widget.reload, [
        Row(children: [
          Expanded(
            child: TextField(
              decoration: const InputDecoration(
                  hintText: 'Search name, phone or tag',
                  prefixIcon: Icon(Icons.search),
                  isDense: true),
              onChanged: (v) => setState(() => _q = v),
            ),
          ),
          PopupMenuButton<String>(
            tooltip: 'Filter by segment',
            icon: Icon(Icons.filter_list, color: _segment == 'all' ? null : cs.primary),
            initialValue: _segment,
            onSelected: (v) => setState(() => _segment = v),
            itemBuilder: (_) => [
              for (final e in {'all': 'All segments', ..._segments}.entries)
                PopupMenuItem(value: e.key, child: Text(e.value)),
            ],
          ),
          IconButton(
              tooltip: 'Export CSV',
              onPressed: shown.isEmpty ? null : _exportCsv,
              icon: const Icon(Icons.download_outlined)),
        ]),
        const SizedBox(height: 10),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(children: [
            chip('all', 'All'),
            chip('hot', 'Hot'),
            chip('warm', 'Warm'),
            chip('cold', 'Cold'),
            if (_segment != 'all')
              InputChip(
                label: Text(_segments[_segment] ?? _segment),
                onDeleted: () => setState(() => _segment = 'all'),
              ),
          ]),
        ),
        const SizedBox(height: 12),
        if (shown.isEmpty) _empty(context, 'No customers match this filter.'),
        for (final c in shown) _row(c),
        const SizedBox(height: 72), // room for the Send button
      ]);

  Widget _row(Map c) {
    final color = _leadColor[c['leadTemp']] ?? _grey;
    final name = _s(c['name']);
    final optIn = c['whatsappOptIn'] == true;
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: ListTile(
        contentPadding: const EdgeInsets.only(left: 12, right: 4),
        onTap: () => push(context, AdminCustomer(id: c['id'])),
        leading: CircleAvatar(
          backgroundColor: color.withValues(alpha: 0.15),
          child: Text(name.isEmpty ? '?' : name[0].toUpperCase(),
              style: TextStyle(color: color, fontWeight: FontWeight.w700)),
        ),
        title: Text(name, maxLines: 1, overflow: TextOverflow.ellipsis),
        subtitle: Text(
            [
              if (_s(c['leadTemp']).isNotEmpty)
                '${_s(c['leadTemp'])[0].toUpperCase()}${_s(c['leadTemp']).substring(1)}',
              _segments[c['segment']] ?? _s(c['segment']),
              '${c['orders'] ?? 0} orders',
              rupee(c['spend'] ?? 0),
              if (!optIn) 'no WhatsApp',
            ].where((x) => x.isNotEmpty).join(' · '),
            maxLines: 1,
            overflow: TextOverflow.ellipsis),
        trailing: Row(mainAxisSize: MainAxisSize.min, children: [
          IconButton(
            tooltip: 'WhatsApp',
            color: _green,
            onPressed: c['phone'] == null ? null : () => _compose(c),
            icon: const Icon(Icons.chat_outlined),
          ),
          PopupMenuButton<String>(
            tooltip: 'More',
            onSelected: (v) => v == 'optin'
                ? _run(context, 'updateCrmProfile', [
                    c['id'],
                    {'whatsappOptIn': !optIn}
                  ], widget.reload, optIn ? 'WhatsApp turned off' : 'WhatsApp turned on')
                : _setLead(c, v),
            itemBuilder: (_) => [
              const PopupMenuItem(value: 'hot', child: Text('Mark as Hot lead')),
              const PopupMenuItem(value: 'warm', child: Text('Mark as Warm lead')),
              const PopupMenuItem(value: 'cold', child: Text('Mark as Cold lead')),
              PopupMenuItem(
                  value: '',
                  enabled: c['isManualLead'] == true,
                  child: const Text('Set lead automatically')),
              const PopupMenuDivider(),
              PopupMenuItem(
                  value: 'optin',
                  child: Text(optIn ? 'Stop WhatsApp messages' : 'Allow WhatsApp messages')),
            ],
          ),
        ]),
      ),
    );
  }
}
