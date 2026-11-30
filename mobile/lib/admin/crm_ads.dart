part of 'crm.dart';

/// Meta Ads insights + paused campaign creation, and click-to-WhatsApp ad conversations from Artha.
class _Ads extends StatelessWidget {
  final dynamic d;
  final VoidCallback reload;
  const _Ads(this.d, this.reload);

  static dynamic _pick(Map o, List<String> keys) {
    for (final k in keys) {
      if (o[k] != null && o[k] != '') return o[k];
    }
    return null;
  }

  Future<void> _newCampaign(BuildContext context) async {
    var objective = 'OUTCOME_SALES';
    final name = TextEditingController(), budget = TextEditingController(text: '500');
    if (!await _sheet(
            context,
            'New Meta campaign',
            'Create paused campaign',
            (set) => [
                  AdminField(name, 'Campaign name (e.g. Festive sale)'),
                  _drop(
                      'Objective',
                      objective,
                      const {
                        'OUTCOME_SALES': 'Sales',
                        'OUTCOME_TRAFFIC': 'Traffic',
                        'OUTCOME_ENGAGEMENT': 'Engagement',
                        'OUTCOME_AWARENESS': 'Awareness'
                      },
                      (v) => set(() => objective = v)),
                  AdminField(budget, 'Daily budget ₹', number: true),
                  TextButton.icon(
                      onPressed: () => openUrl(context, 'https://adsmanager.facebook.com/'),
                      icon: const Icon(Icons.open_in_new, size: 16),
                      label: const Text('Open Meta Ads Manager')),
                ],
            help:
                'The campaign is created with status PAUSED. Add the ad set, creative and targeting in Meta Ads Manager, then publish.') ||
        !context.mounted ||
        name.text.trim().isEmpty) {
      return;
    }
    await _run(
        context,
        'createMetaCampaignAction',
        [
          {'name': name.text.trim(), 'objective': objective, 'dailyBudget': int.tryParse(budget.text) ?? 0}
        ],
        reload,
        'Paused campaign created');
  }

  @override
  Widget build(BuildContext context) {
    final meta = _m(d['meta']);
    final insight = _m(meta['insight']);
    final campaigns = _l(meta['campaigns']);
    final ads = _l(d['waAds']).map(_m).toList();
    String money(dynamic v) => v == null || v == '' ? '—' : '₹$v';
    return _page(reload, [
      Section(
        title: 'Meta Ads',
        trailing: TextButton(
            onPressed: () => _run(context, 'testMetaConnection', [], reload, 'Meta connection OK'),
            child: const Text('Test connection')),
        children: [
          _empty(context,
              'Pixel + Conversions API + paused campaign creation. Nothing spends until you review it in Ads Manager.'),
          if (meta['configured'] != true)
            _empty(context,
                'Meta is not configured. Add the Pixel id, Conversions API token, ads token and ad account id in the Settings tab.')
          else ...[
            _kpiGrid([
              Kpi(Icons.currency_rupee, 'Spend', money(insight['spend'])),
              Kpi(Icons.visibility_outlined, 'Impressions', _show(insight['impressions'])),
              Kpi(Icons.ads_click, 'Clicks', _show(insight['clicks'])),
              Kpi(Icons.percent, 'CTR', insight['ctr'] == null ? '—' : '${insight['ctr']}%'),
              Kpi(Icons.payments_outlined, 'CPC', money(insight['cpc'])),
            ]),
            Row(children: [
              Text('Campaigns', style: Theme.of(context).textTheme.titleSmall),
              const Spacer(),
              FilledButton.tonalIcon(
                  onPressed: () => _newCampaign(context),
                  icon: const Icon(Icons.add),
                  label: const Text('New paused campaign')),
            ]),
            if (campaigns.isEmpty) _empty(context, 'No campaigns yet.'),
            for (final c in campaigns)
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(_s(c['name'] ?? c['id'])),
                subtitle: Text(
                    '${_s(c['objective']).toLowerCase().replaceAll('_', ' ')} · daily ${c['daily_budget'] == null ? '—' : rupee((num.tryParse('${c['daily_budget']}') ?? 0) / 100)}'),
                trailing: Pill(_s(c['status'] ?? '—'), c['status'] == 'ACTIVE' ? _green : _grey),
              ),
          ],
        ],
      ),
      Section(title: 'Click-to-WhatsApp ads', children: [
        _empty(context, 'Conversations that started from WhatsApp ads, grouped by ad (from Artha).'),
        if (ads.isEmpty) _empty(context, 'No ad conversations found.'),
        for (final (i, a) in ads.take(12).indexed)
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            leading: const Icon(Icons.campaign_outlined),
            title: Text(_s(_pick(a, ['adName', 'name', 'title', 'ad_name', 'campaignName']) ?? 'Ad ${i + 1}')),
            subtitle: Text(
                '${_pick(a, ['chats', 'conversations', 'leads', 'count']) == null ? '—' : '${_pick(a, ['chats', 'conversations', 'leads', 'count'])} chats'} · '
                '${_pick(a, ['spend', 'cost', 'amount']) == null ? '—' : '₹${_pick(a, ['spend', 'cost', 'amount'])} spend'}'),
            children: [
              SelectableText(const JsonEncoder.withIndent(' ').convert(a),
                  style: const TextStyle(fontFamily: 'monospace', fontSize: 11)),
            ],
          ),
      ]),
    ]);
  }
}
