part of 'crm.dart';

/// Integration settings (Artha WhatsApp, social fallback, Meta), the inbound webhook and a test WhatsApp.
/// Secrets are never sent to the app: blank key/token fields keep the saved value.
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
    'baseUrl': TextEditingController(text: _s(_wa['baseUrl'])),
    'sessionId': TextEditingController(text: _s(_wa['sessionId'])),
    'apiKey': TextEditingController(),
    'webhookSecret': TextEditingController(),
    'defaultCountryCode': TextEditingController(text: _s(_wa['defaultCountryCode'])),
    'defaultReply': TextEditingController(text: _s(_social['defaultReply'])),
    'pixelId': TextEditingController(text: _s(_meta['pixelId'])),
    'capiToken': TextEditingController(),
    'adsToken': TextEditingController(),
    'adAccountId': TextEditingController(text: _s(_meta['adAccountId'])),
    'pageId': TextEditingController(text: _s(_meta['pageId'])),
    'testEventCode': TextEditingController(text: _s(_meta['testEventCode'])),
    'testPhone': TextEditingController(),
    'testText': TextEditingController(text: 'Hi! This is a test message from the store admin.'),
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
            'baseUrl': _v('baseUrl'),
            'apiKey': _v('apiKey'),
            'sessionId': _v('sessionId'),
            'webhookSecret': _v('webhookSecret'),
            'autoReply': _waAuto,
            'defaultCountryCode': _v('defaultCountryCode'),
            'rules': _wa['rules'] ?? [],
          },
          'social': {
            ..._social,
            'enabled': _socialOn,
            'autoReply': _socialAuto,
            'defaultReply': _c['defaultReply']!.text,
          },
          'meta': {
            'enabled': _metaOn,
            'pixelId': _v('pixelId'),
            'capiToken': _v('capiToken'),
            'adsToken': _v('adsToken'),
            'adAccountId': _v('adAccountId'),
            'pageId': _v('pageId'),
            'testEventCode': _v('testEventCode'),
          },
          'automations': _s0['automations'] ?? [],
        }
      ],
      widget.reload,
      'Integration settings saved');

  @override
  Widget build(BuildContext context) {
    final webhookUrl = _s(_s0['webhookUrl']);
    final webhooks = _l(widget.d['webhooks']);
    final masked = _s(_wa['apiKeyMasked']);
    Widget sw(String label, bool v, ValueChanged<bool> on) => SwitchListTile(
        contentPadding: EdgeInsets.zero, dense: true, title: Text(label), value: v, onChanged: (x) => setState(() => on(x)));
    return _page(widget.reload, [
      Section(
        title: 'WhatsApp · Artha',
        trailing: _wa['configured'] == true
            ? const Pill('configured', _green)
            : const Pill('not configured', _amber),
        children: [
          _empty(context, 'API key and session id stay on the server; the app only sees a mask.'),
          AdminField(_c['baseUrl']!, 'Base URL'),
          AdminField(_c['sessionId']!, 'Session id'),
          AdminField(_c['apiKey']!, masked.isEmpty ? 'API key' : 'API key ($masked)',
              help: masked.isEmpty ? null : 'Leave blank to keep current key'),
          AdminField(_c['webhookSecret']!,
              _wa['webhookSecretSet'] == true ? 'Webhook secret (set)' : 'Webhook secret (optional HMAC)',
              help: _wa['webhookSecretSet'] == true ? 'Leave blank to keep current secret' : null),
          AdminField(_c['defaultCountryCode']!, 'Country code', number: true),
          sw('WhatsApp enabled', _waOn, (x) => _waOn = x),
          sw('Auto-reply', _waAuto, (x) => _waAuto = x),
          Wrap(spacing: 8, children: [
            OutlinedButton(
                onPressed: () => _run(context, 'testArthaConnection', [], widget.reload,
                    (r) => '${r?['count']} session${r?['count'] == 1 ? '' : 's'} found'),
                child: const Text('Test connection')),
            TextButton.icon(
                onPressed: () => openUrl(context, 'https://artha-qniz.onrender.com/api/docs'),
                icon: const Icon(Icons.open_in_new, size: 16),
                label: const Text('Artha API docs')),
          ]),
        ],
      ),
      Section(title: 'Social automation', children: [
        _empty(context,
            'Artha already answers Instagram/Facebook comments and DMs. These switches only control the store admin’s own default DM fallback.'),
        sw('Social enabled', _socialOn, (x) => _socialOn = x),
        sw('Fallback auto-reply', _socialAuto, (x) => _socialAuto = x),
        AdminField(_c['defaultReply']!, 'Fallback reply', lines: 2),
      ]),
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
      const SizedBox(height: 16),
      Section(
        title: 'Inbound webhook',
        trailing: TextButton(
            onPressed: () =>
                _run(context, 'registerArthaWebhook', [], widget.reload, 'Webhook registered'),
            child: const Text('Register')),
        children: [
          _empty(context, 'Artha calls this URL for inbound messages so auto-replies and CRM logs work.'),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.link),
            title: SelectableText(webhookUrl, style: const TextStyle(fontSize: 12)),
            trailing: IconButton(
              icon: const Icon(Icons.copy),
              onPressed: () async {
                await Clipboard.setData(ClipboardData(text: webhookUrl));
                if (context.mounted) toast(context, 'Webhook URL copied');
              },
            ),
          ),
          if (!webhookUrl.startsWith('http'))
            const Text(
                'Set APP_URL in the environment to your public site URL, otherwise Artha cannot reach localhost.',
                style: TextStyle(fontSize: 12, color: _amber)),
          for (final w in webhooks)
            ListTile(
              contentPadding: EdgeInsets.zero,
              dense: true,
              title: Text(_s(w['url']), maxLines: 1, overflow: TextOverflow.ellipsis),
              subtitle: Text(w['active'] == false ? 'inactive' : 'active'),
              trailing: IconButton(
                icon: const Icon(Icons.delete_outline),
                onPressed: () async {
                  if (await confirm(context, 'Remove this webhook?') && context.mounted) {
                    await _run(context, 'removeArthaWebhook', [w['id']], widget.reload, 'Webhook removed');
                  }
                },
              ),
            ),
        ],
      ),
      Section(title: 'Send a test WhatsApp', children: [
        _empty(context, 'Sends immediately through the configured Artha session and logs it in the CRM.'),
        AdminField(_c['testPhone']!, 'Phone (e.g. 9876543210)', number: true),
        AdminField(_c['testText']!, 'Message'),
        FilledButton.icon(
          icon: const Icon(Icons.send),
          label: const Text('Send'),
          onPressed: () async {
            if (_v('testPhone').isEmpty || _v('testText').isEmpty) return;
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
