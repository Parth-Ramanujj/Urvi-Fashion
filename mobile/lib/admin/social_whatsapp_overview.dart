part of 'social_whatsapp.dart';

const _qualityText = {
  'GREEN': (_green, 'Good: offers can go out'),
  'YELLOW': (_amber, 'Warning: offers paused to protect the number'),
  'RED': (_red, 'Low: offers paused. Check WhatsApp Manager'),
};

/// Overview: what needs you, setup checklist, number health, opt-in link, results.
class _Overview extends StatefulWidget {
  final _Wa w;
  final VoidCallback reload;
  const _Overview(this.w, this.reload);
  @override
  State<_Overview> createState() => _OverviewState();
}

class _OverviewState extends State<_Overview> with _Busy, AutomaticKeepAliveClientMixin {
  @override
  bool get wantKeepAlive => true;
  var _range = 'week';

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final w = widget.w, t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final hub = w.hub, crm = w.crm;
    final s = _m(_m(w.wa['stats'])[_range]);
    final q = _qualityText[w.quality] ?? (_grey, 'Not checked yet');

    // Things waiting for the owner (website: "Needs you").
    final unread = _l(crm['conversations']).fold<int>(0, (n, c) => n + ((c['unread'] as num?)?.toInt() ?? 0));
    final handoff = _l(hub['leads'])
        .where((l) => l['platform'] == 'whatsapp' && l['handoff'] == true && l['status'] == 'new')
        .length;
    final todo = <(String, VoidCallback)>[
      if (handoff > 0) ('$handoff chat${handoff > 1 ? 's' : ''} need a person', () => _openCrm(context, 'leads')),
      if (unread > 0) ('$unread unread message${unread > 1 ? 's' : ''}', () => _openCrm(context, 'inbox')),
      if (w.alerts > 0) ('${w.alerts} template${w.alerts > 1 ? 's' : ''} paused or rejected', () => _goTab(context, 3)),
    ];

    final steps = <(bool, String, int?)>[
      (w.configured, 'Connect your WhatsApp number (CRM → Settings)', null),
      (w.crmSettings['lastWebhookAt'] != null, 'Receive a test message (webhook works)', null),
      (w.templates.isNotEmpty, 'Have at least one approved template', 3),
      (_s(w.agent['knowledgeBase']).trim().length > 20, 'Fill the knowledge base so the AI answers correctly', null),
      (((w.settings['priceMarketing'] as num?) ?? 0) > 0, "Enter Meta's price per offer message", 5),
      (w.telegram, 'Get alerts on Telegram (TELEGRAM_BOT_TOKEN on the server)', null),
      (w.consents.any((c) => c['marketing'] == true), 'Collect your first opt-in (share the link below)', null),
    ];
    final left = steps.where((x) => !x.$1).toList();

    final sent = (s['sent'] as num?) ?? 0, inbound = (s['inbound'] as num?) ?? 0;
    final active = sent + inbound + ((s['failed'] as num?) ?? 0) + ((s['blocked'] as num?) ?? 0) > 0;
    final campaigns = _l(s['campaigns']);
    final report = [
      'WhatsApp report: last ${s['days']} days',
      'Messages sent: ${s['sent']} · delivered ${s['deliveredPct']}% · read ${s['readPct']}%',
      'Failed: ${s['failed']} · stopped by safety rules: ${s['blocked']}',
      'Customer messages: ${s['inbound']} from ${s['chats']} people · median first reply ${s['medianReplyMin'] ?? '—'} min',
      'New opt-ins: ${s['optIns']} · opt-outs: ${s['optOuts']}',
      for (final c in campaigns)
        'Offer ${c['id']}: ${c['sent']} sent, ${c['read']} read, ${c['replied']} replied, ${c['failed']} not sent',
    ].join('\n');
    String pairs(dynamic m) => _m(m).entries.map((e) => '${e.key} ${e.value}').join(' · ');

    return _page(widget.reload, [
      if (todo.isNotEmpty)
        Card(
          color: _amber.withValues(alpha: 0.08),
          margin: const EdgeInsets.only(bottom: 12),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Needs you', style: t.titleSmall),
              const SizedBox(height: 8),
              Wrap(spacing: 8, runSpacing: 8, children: [
                for (final x in todo)
                  ActionChip(
                    avatar: const Icon(Icons.chevron_right, size: 18),
                    label: Text(x.$1),
                    onPressed: x.$2,
                  ),
              ]),
            ]),
          ),
        ),
      if (w.badQuality)
        _Note.error('Number quality ${w.quality}: offers are paused automatically. Replies and order updates still work.'),
      if (w.configured && w.crmSettings['lastWebhookAt'] == null)
        const _Note.warn(
            'No message has reached the store yet, so replies, delivery ticks and STOP cannot work. '
            'Check the webhook in CRM → Settings, then send "hi" to your number.'),

      if (left.isNotEmpty)
        Section(
          title: 'Get set up',
          trailing: Text('${steps.length - left.length} of ${steps.length} done', style: t.bodySmall),
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: LinearProgressIndicator(
                value: (steps.length - left.length) / steps.length,
                minHeight: 6,
                color: _green,
                backgroundColor: cs.surfaceContainerHighest,
              ),
            ),
            const SizedBox(height: 8),
            for (final (i, x) in left.indexed)
              ListTile(
                dense: true,
                contentPadding: const EdgeInsets.symmetric(horizontal: 4),
                leading: Icon(Icons.radio_button_unchecked, color: i == 0 ? cs.primary : _grey),
                title: Text(x.$2, style: TextStyle(fontWeight: i == 0 ? FontWeight.w600 : null)),
                trailing: x.$3 == null ? null : const Icon(Icons.chevron_right),
                onTap: x.$3 == null ? null : () => _goTab(context, x.$3!),
              ),
          ],
        ),

      Section(title: 'Number health', children: [
        Row(children: [
          Pill(w.quality.isEmpty ? 'Unknown' : w.quality, q.$1),
          const SizedBox(width: 10),
          Expanded(child: Text(q.$2)),
        ]),
        if (_s(w.settings['limit']).isNotEmpty)
          _hint(context, 'Daily limit: ${_s(w.settings['limit']).replaceAll('TIER_', '')} people'),
        if (w.settings['qualityAt'] != null) _hint(context, 'Checked ${_ago(w.settings['qualityAt'])}'),
        const SizedBox(height: 10),
        _btn('Check now', Icons.refresh, !w.configured ? null : () async {
          if (await run('health', 'checkWaHealth', [], ok: 'Checked with Meta') != null) widget.reload();
        }, busy: busy('health'), busyLabel: 'Checking…'),
        if (!w.configured) _hint(context, 'Connect WhatsApp first (CRM → Settings).'),
      ]),

      Section(title: 'Opt-in link', children: [
        if (w.link.isEmpty)
          const _Empty(Icons.qr_code_2, 'No link yet', 'Connect WhatsApp to get your opt-in link.')
        else ...[
          const Text('Put this link on your counter, bags and Instagram bio. Customers send START '
              'and are saved as opted in, with proof.'),
          const SizedBox(height: 10),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            decoration: BoxDecoration(
                color: cs.surfaceContainerHighest, borderRadius: BorderRadius.circular(10)),
            child: SelectableText(w.link, style: const TextStyle(fontFamily: 'monospace', fontSize: 13)),
          ),
          const SizedBox(height: 10),
          Wrap(spacing: 8, runSpacing: 8, children: [
            _btn('Copy', Icons.copy, () => _copy(context, w.link, 'Link')),
            _btn('Share', Icons.share_outlined, () => _share(w.link)),
            _btn('Open', Icons.open_in_new, () => _open(context, w.link)),
          ]),
          _hint(context, 'The QR code is on the website (Admin → Social media → WhatsApp) if you want to print it.'),
        ],
        _hint(context, 'Customers can also tick "Send me offers on WhatsApp" in their account on your website.'),
      ]),

      Section(
        title: 'Results',
        trailing: SegmentedButton<String>(
          showSelectedIcon: false,
          style: const ButtonStyle(visualDensity: VisualDensity.compact),
          segments: const [
            ButtonSegment(value: 'week', label: Text('7 days')),
            ButtonSegment(value: 'month', label: Text('30 days')),
          ],
          selected: {_range},
          onSelectionChanged: (v) => setState(() => _range = v.first),
        ),
        children: [
          if (!active)
            _Empty(
              Icons.insights_outlined,
              'No WhatsApp messages in the last ${s['days'] ?? (_range == 'week' ? 7 : 30)} days',
              _range == 'week' &&
                      (((_m(_m(w.wa['stats'])['month'])['sent'] as num?) ?? 0) +
                              ((_m(_m(w.wa['stats'])['month'])['inbound'] as num?) ?? 0)) >
                          0
                  ? 'Try 30 days.'
                  : 'Share your opt-in link to get started.',
            )
          else ...[
            _grid([
              _Stat('Sent', _n(s['sent'])),
              _Stat('Delivered', '${s['deliveredPct'] ?? 0}%'),
              _Stat('Read', '${s['readPct'] ?? 0}%'),
              _Stat('Failed', _n(s['failed']), color: ((s['failed'] as num?) ?? 0) > 0 ? _red : null),
              _Stat('Customer messages', _n(s['inbound'])),
              _Stat('First reply', s['medianReplyMin'] == null ? '—' : '${s['medianReplyMin']} min'),
              _Stat('New opt-ins', _n(s['optIns']), color: _green),
              _Stat('Opt-outs', _n(s['optOuts'])),
            ]),
            if (((s['blocked'] as num?) ?? 0) > 0)
              _hint(context,
                  '${s['blocked']} messages were stopped by the safety rules (no opt-in, limits, 24-hour window). See Contacts → Activity.'),
            if (_m(s['bySource']).isNotEmpty) _hint(context, 'Opt-ins by source: ${pairs(s['bySource'])}'),
            if (_m(s['ads']).isNotEmpty) _hint(context, 'Chats from ads: ${pairs(s['ads'])}'),
            if (campaigns.isNotEmpty) ...[
              const SizedBox(height: 12),
              Text('Offers', style: t.titleSmall),
              for (final c in campaigns)
                ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.campaign_outlined),
                  title: Text(_s(c['id']), style: const TextStyle(fontFamily: 'monospace')),
                  subtitle: Text(
                      '${c['sent']} sent · ${c['read']} read · ${c['replied']} replied · ${c['failed']} not sent'),
                ),
            ],
          ],
          const SizedBox(height: 10),
          Wrap(spacing: 8, runSpacing: 8, children: [
            _btn('Copy report', Icons.copy, () => _copy(context, report, 'Report')),
            _btn('Share', Icons.share_outlined, () => _share(report)),
            if (w.telegram)
              _btn('Send to Telegram', Icons.send_outlined,
                  () => run('tg', 'sendReportToTelegram', [report], ok: 'Sent to Telegram'),
                  busy: busy('tg'), busyLabel: 'Sending…'),
          ]),
          _hint(context,
              'Counted from your own message log. Delivered and read need the webhook to be connected.'),
        ],
      ),

      Card(
        margin: EdgeInsets.zero,
        child: ListTile(
          leading: const Icon(Icons.forum_outlined),
          title: const Text('Inbox, leads and automations'),
          subtitle: const Text('Reply to chats and set auto-replies in CRM & WhatsApp'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => _openCrm(context, 'inbox'),
        ),
      ),
    ]);
  }
}
