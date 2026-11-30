part of 'crm.dart';

/// Connect the store's own Meta accounts (WhatsApp Cloud API, Facebook Page + Instagram), the Meta webhook,
/// automation switches, Pixel/Ads and a test WhatsApp. Secrets are never sent to the app: blank token fields keep the saved value.
class _Settings extends StatefulWidget {
  final dynamic d;
  final VoidCallback reload;
  const _Settings(this.d, this.reload, {super.key});
  @override
  State<_Settings> createState() => _SettingsState();
}

class _SettingsState extends State<_Settings> {
  late final Map _s0 = _m(widget.d['settings']);
  late final Map _wa = _m(_s0['whatsapp']), _social = _m(_s0['social']), _meta = _m(_s0['meta']);
  late bool _waOn = _wa['enabled'] == true,
      _waAuto = _wa['autoReply'] == true,
      _socialOn = _social['enabled'] == true,
      _socialAuto = _social['autoReply'] == true,
      _metaOn = _meta['enabled'] == true;
  late final _c = {
    'phoneNumberId': TextEditingController(text: _s(_wa['phoneNumberId'])),
    'businessAccountId': TextEditingController(text: _s(_wa['businessAccountId'])),
    'accessToken': TextEditingController(),
    'socialPageId': TextEditingController(text: _s(_social['pageId'])),
    'pageToken': TextEditingController(),
    'appSecret': TextEditingController(),
    'defaultCountryCode': TextEditingController(text: _s(_wa['defaultCountryCode'])),
    'defaultReply': TextEditingController(text: _s(_social['defaultReply'])),
    'pixelId': TextEditingController(text: _s(_meta['pixelId'])),
    'capiToken': TextEditingController(),
    'adsToken': TextEditingController(),
    'adAccountId': TextEditingController(text: _s(_meta['adAccountId'])),
    'pageId': TextEditingController(text: _s(_meta['pageId'])),
    'testEventCode': TextEditingController(text: _s(_meta['testEventCode'])),
    'testPhone': TextEditingController(),
    'testText': TextEditingController(),
  };

  @override
  void dispose() {
    for (final c in _c.values) {
      c.dispose();
    }
    super.dispose();
  }

  String _v(String k) => _c[k]!.text.trim();

  Future<void> _save() => _run(
      context,
      'saveIntegrationSettings',
      [
        {
          'whatsapp': {
            'enabled': _waOn,
            'autoReply': _waAuto,
            'defaultCountryCode': _v('defaultCountryCode'),
            'rules': _wa['rules'] ?? [],
          },
          'social': {
            'enabled': _socialOn,
            'autoReply': _socialAuto,
            'defaultReply': _c['defaultReply']!.text,
          },
          'meta': {
            'enabled': _metaOn,
            'pixelId': _v('pixelId'),
            'adAccountId': _v('adAccountId'),
            'pageId': _v('pageId'),
            'testEventCode': _v('testEventCode'),
            if (_v('capiToken').isNotEmpty) 'capiToken': _v('capiToken'),
            if (_v('adsToken').isNotEmpty) 'adsToken': _v('adsToken'),
          },
          'automations': _s0['automations'] ?? [],
        }
      ],
      widget.reload,
      'Integration settings saved');

  Future<void> _disconnect(String which, String label) async {
    if (await confirm(context, 'Disconnect $label?') && mounted) {
      await _run(context, 'disconnectAccount', [which], widget.reload, '$label disconnected');
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final webhookUrl = _s(_s0['webhookUrl']);
    final verifyToken = _s(_meta['verifyToken']);
    final waToken = _s(_wa['tokenMasked']), pageToken = _s(_social['pageTokenMasked']);
    Widget sw(String label, bool v, ValueChanged<bool> on) => SwitchListTile(
        contentPadding: EdgeInsets.zero, dense: true, title: Text(label), value: v, onChanged: (x) => setState(() => on(x)));
    Widget hint(String text) => Text(text, style: t.bodySmall?.copyWith(color: _grey));
    Widget copy(String label, String value) => ListTile(
          contentPadding: EdgeInsets.zero,
          dense: true,
          title: Text(label),
          subtitle: SelectableText(value.isEmpty ? '—' : value, style: const TextStyle(fontSize: 12)),
          trailing: IconButton(
            icon: const Icon(Icons.copy),
            onPressed: () async {
              await Clipboard.setData(ClipboardData(text: value));
              if (context.mounted) toast(context, '$label copied');
            },
          ),
        );
    Widget secret(String k, String label, String? help) => Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: TextField(
              controller: _c[k],
              obscureText: true,
              decoration: InputDecoration(labelText: label, helperText: help, helperMaxLines: 2)),
        );
    Widget status(bool on) => on ? const Pill('connected', _green) : const Pill('not connected', _amber);
    return _page(widget.reload, [
      _SetupGuide(_l(widget.d['guide'])),
      Text('Connect accounts', style: t.titleMedium),
      const SizedBox(height: 8),
      Section(title: 'WhatsApp', trailing: status(_wa['configured'] == true), children: [
        hint('Meta for Developers → your app → WhatsApp → API Setup. If the same token also has your Facebook Page, Instagram & Facebook connect automatically.'),
        if (_wa['configured'] == true)
          ListTile(
            contentPadding: EdgeInsets.zero,
            dense: true,
            leading: const Icon(Icons.check_circle, color: _green),
            title: Text(_show(_wa['displayPhone'])),
            subtitle: Text([_s(_wa['verifiedName']), if (_wa['checkedAt'] != null) 'checked ${_ago(_wa['checkedAt'])}']
                .where((x) => x.isNotEmpty)
                .join(' · ')),
            trailing: TextButton(
                onPressed: () => _disconnect('whatsapp', 'WhatsApp'), child: const Text('Disconnect')),
          ),
        AdminField(_c['phoneNumberId']!, 'Phone number ID', number: true),
        AdminField(_c['businessAccountId']!, 'WhatsApp Business Account ID', number: true),
        secret('accessToken', waToken.isEmpty ? 'Access token' : 'Access token ($waToken)',
            waToken.isEmpty ? null : 'Leave blank to keep current token'),
        FilledButton(
          onPressed: () => _run(
              context,
              'connectWhatsApp',
              [
                {
                  'phoneNumberId': _v('phoneNumberId'),
                  'businessAccountId': _v('businessAccountId'),
                  'accessToken': _v('accessToken'),
                }
              ],
              widget.reload,
              _waConnectedText),
          child: const Text('Save & test'),
        ),
        const SizedBox(height: 8),
        AdminField(_c['defaultCountryCode']!, 'Country code', number: true),
        sw('WhatsApp enabled', _waOn, (x) => _waOn = x),
        sw('Auto-reply', _waAuto, (x) => _waAuto = x),
      ]),
      Section(title: 'Instagram & Facebook', trailing: status(_social['configured'] == true), children: [
        hint('Meta Business Suite → Settings → Page (ID); token from Graph API Explorer with page permissions.'),
        if (_social['configured'] == true)
          ListTile(
            contentPadding: EdgeInsets.zero,
            dense: true,
            leading: const Icon(Icons.check_circle, color: _green),
            title: Text(_show(_social['pageName'])),
            subtitle: _s(_social['igUsername']).isNotEmpty
                ? Text('@${_social['igUsername']}')
                : const Text('No Instagram business account linked to this Page',
                    style: TextStyle(color: _amber)),
            trailing: TextButton(
                onPressed: () => _disconnect('social', 'Instagram & Facebook'),
                child: const Text('Disconnect')),
          ),
        AdminField(_c['socialPageId']!, 'Page ID', number: true),
        secret('pageToken', pageToken.isEmpty ? 'Page access token' : 'Page access token ($pageToken)',
            pageToken.isNotEmpty
                ? 'Leave blank to keep current token'
                : _wa['configured'] == true
                    ? 'Leave blank to use the WhatsApp token'
                    : null),
        FilledButton(
          onPressed: () => _run(
              context,
              'connectSocial',
              [
                {'pageId': _v('socialPageId'), 'pageToken': _v('pageToken')}
              ],
              widget.reload,
              (r) => '✅ Connected: ${_s(r?['pageName'])}${_s(r?['igUsername']).isEmpty ? '' : ' · Instagram @${r?['igUsername']}'}'),
          child: const Text('Save & test'),
        ),
        const SizedBox(height: 8),
        sw('Social automation enabled', _socialOn, (x) => _socialOn = x),
        sw('Fallback auto-reply', _socialAuto, (x) => _socialAuto = x),
        AdminField(_c['defaultReply']!, 'Fallback reply', lines: 2),
      ]),
      Section(
        title: 'Meta webhook',
        trailing: _meta['appSecretSet'] == true ? const Pill('secret saved', _green) : null,
        children: [
          hint('Meta for Developers → your app → Webhooks: paste the Callback URL and Verify token.'),
          copy('Callback URL', webhookUrl),
          copy('Verify token', verifyToken),
          if (!webhookUrl.startsWith('https'))
            const Text('Meta only calls https URLs. Set APP_URL to your public https site URL.',
                style: TextStyle(fontSize: 12, color: _amber)),
          secret('appSecret', 'App secret',
              _meta['appSecretSet'] == true ? 'Leave blank to keep current secret' : 'App settings → Basic'),
          FilledButton(
            onPressed: () => _run(
                context,
                'saveWebhookSettings',
                [
                  {if (_v('appSecret').isNotEmpty) 'appSecret': _v('appSecret')}
                ],
                widget.reload,
                'Webhook settings saved'),
            child: const Text('Save'),
          ),
          const SizedBox(height: 8),
          Text(
              _s0['lastWebhookAt'] is num
                  ? 'Last event: ${_ago(_s0['lastWebhookAt'])}'
                  : 'No event received yet',
              style: t.bodySmall),
          hint('Subscribe to — WhatsApp: messages · Page: messages, feed · Instagram: messages, comments'),
        ],
      ),
      Section(
        title: 'Meta Pixel & Ads',
        trailing: _meta['capiConfigured'] == true
            ? const Pill('pixel ready', _green)
            : const Pill('pixel not set', _grey),
        children: [
          _empty(context, 'Purchase events use the Conversions API; campaign creation is always paused.'),
          sw('Meta tracking enabled', _metaOn, (x) => _metaOn = x),
          AdminField(_c['pixelId']!, 'Pixel id'),
          AdminField(_c['capiToken']!,
              _meta['capiConfigured'] == true ? 'Conversions API token (set)' : 'Conversions API token',
              help: _meta['capiConfigured'] == true ? 'Leave blank to keep current token' : null),
          AdminField(_c['adsToken']!, _meta['adsConfigured'] == true ? 'Ads token (set)' : 'Ads token',
              help: _meta['adsConfigured'] == true ? 'Leave blank to keep current token' : null),
          AdminField(_c['adAccountId']!, 'Ad account id (act_…)'),
          AdminField(_c['pageId']!, 'Facebook Page id'),
          AdminField(_c['testEventCode']!, 'Test event code (optional)'),
        ],
      ),
      FilledButton(onPressed: _save, child: const Text('Save integration settings')),
      const SizedBox(height: 8),
      OutlinedButton.icon(
          icon: const Icon(Icons.schedule, size: 18),
          label: const Text('Send queued now'),
          onPressed: () => _run(context, 'runCronNow', [], widget.reload,
              (r) => '${r?['sent']} sent · ${r?['failed']} failed · ${r?['abandoned']} reminders queued')),
      const SizedBox(height: 16),
      Section(title: 'Send a test WhatsApp', children: [
        _empty(context, "Leave the message empty to send Meta's hello_world template (works before anyone has messaged you)."),
        AdminField(_c['testPhone']!, 'Phone (e.g. 9876543210)', number: true),
        AdminField(_c['testText']!, 'Message (optional)'),
        FilledButton.icon(
          icon: const Icon(Icons.send),
          label: const Text('Send'),
          onPressed: () async {
            if (_v('testPhone').isEmpty) return;
            if (await _run(context, 'sendWhatsAppTest', [_v('testPhone'), _v('testText')], widget.reload,
                'Test message sent')) {
              _c['testText']!.clear();
            }
          },
        ),
      ]),
    ]);
  }
}

/// One friendly line that also says what happened to Instagram & Facebook.
String _waConnectedText(dynamic r) {
  final m = _m(r), s = _m(m['social']);
  final name = _s(m['verifiedName']);
  final wa = '✅ WhatsApp connected: ${_s(m['displayPhone'])}${name.isEmpty ? '' : ' ($name)'}.';
  final n = m['templates'] is num ? (m['templates'] as num).toInt() : 0;
  final tpl = n > 0 ? ' $n approved template${n == 1 ? '' : 's'} found.' : ' No approved templates yet.';
  return switch (s['status']) {
    'connected' =>
      '$wa Facebook Page "${_s(s['pageName'])}"${_s(s['igUsername']).isEmpty ? '' : ' and Instagram @${s['igUsername']}'} connected automatically too.$tpl',
    'already' => '$wa$tpl',
    _ => '$wa$tpl Instagram & Facebook were not connected automatically: ${_s(s['reason'])} Add your Page below.',
  };
}

/// Step-by-step Meta setup (same list as the website). Steps the CRM can check get a live tick.
class _SetupGuide extends StatelessWidget {
  final List steps;
  const _SetupGuide(this.steps);

  @override
  Widget build(BuildContext context) {
    if (steps.isEmpty) return const SizedBox();
    final t = Theme.of(context).textTheme;
    final checkable = steps.where((s) => s['done'] is bool).toList();
    final done = checkable.where((s) => s['done'] == true).length;
    final firstOpen = steps.indexWhere((s) => s['done'] == false);
    return Section(
      title: 'Setup guide',
      trailing: Pill('$done of ${checkable.length} done', _green),
      padding: const EdgeInsets.fromLTRB(8, 16, 8, 8),
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 8),
          child: Text(
              'Follow the steps in order to connect WhatsApp, Instagram and Facebook. Each step has Meta links, and the yellow box lists common problems with the fix.',
              style: t.bodySmall),
        ),
        for (var i = 0; i < steps.length; i++) _step(context, i, _m(steps[i]), i == firstOpen),
      ],
    );
  }

  Widget _step(BuildContext context, int i, Map s, bool open) {
    final t = Theme.of(context).textTheme;
    final problems = _l(s['problems']);
    return ExpansionTile(
      initiallyExpanded: open,
      tilePadding: const EdgeInsets.symmetric(horizontal: 8),
      childrenPadding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
      expandedCrossAxisAlignment: CrossAxisAlignment.start,
      leading: s['done'] == true
          ? const Icon(Icons.check_circle, color: _green)
          : CircleAvatar(radius: 12, child: Text('${i + 1}', style: const TextStyle(fontSize: 12))),
      title: Text(_s(s['title']), style: t.titleSmall),
      subtitle: Text(
          [if (_s(s['optional']).isNotEmpty) _s(s['optional']), _s(s['why'])].join('\n'),
          style: t.bodySmall),
      children: [
        for (final (n, line) in _l(s['steps']).indexed)
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: Text('${n + 1}. $line', style: t.bodyMedium),
          ),
        for (final c in _l(s['copy']))
          Card(
            margin: const EdgeInsets.only(bottom: 6),
            child: ListTile(
              dense: true,
              title: Text(_s(c['label'])),
              subtitle: SelectableText(_show(c['value']), style: const TextStyle(fontSize: 12)),
              trailing: IconButton(
                tooltip: 'Copy',
                icon: const Icon(Icons.copy),
                onPressed: _s(c['value']).isEmpty
                    ? null
                    : () async {
                        await Clipboard.setData(ClipboardData(text: _s(c['value'])));
                        if (context.mounted) toast(context, '${_s(c['label'])} copied ✓');
                      },
              ),
            ),
          ),
        Wrap(spacing: 8, runSpacing: 4, children: [
          for (final l in _l(s['links']))
            ActionChip(
              avatar: const Icon(Icons.open_in_new, size: 16),
              label: Text(_s(l['label'])),
              onPressed: () => openUrl(context, _s(l['url'])),
            ),
        ]),
        if (problems.isNotEmpty)
          Container(
            width: double.infinity,
            margin: const EdgeInsets.only(top: 8),
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
                color: _amber.withValues(alpha: 0.10), borderRadius: BorderRadius.circular(8)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Row(children: [
                Icon(Icons.warning_amber_rounded, size: 16, color: _amber),
                SizedBox(width: 6),
                Text('If something goes wrong', style: TextStyle(fontWeight: FontWeight.w700, color: _amber)),
              ]),
              for (final p in problems)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text.rich(TextSpan(children: [
                    TextSpan(text: '${_s(p['problem'])}: ', style: const TextStyle(fontWeight: FontWeight.w700)),
                    TextSpan(text: _s(p['fix'])),
                  ]), style: t.bodySmall),
                ),
            ]),
          ),
      ],
    );
  }
}
