part of 'crm.dart';

/// WhatsApp chats + Instagram/Facebook threads in one list, with replies and a social broadcast.
class _Inbox extends StatefulWidget {
  final dynamic d;
  final VoidCallback reload;
  const _Inbox(this.d, this.reload);
  @override
  State<_Inbox> createState() => _InboxState();
}

class _InboxState extends State<_Inbox> {
  String _channel = 'all', _q = '';
  String _platform = 'instagram';
  bool _confirm = false;
  final _broadcast = TextEditingController();

  @override
  void dispose() {
    _broadcast.dispose();
    super.dispose();
  }

  Future<void> _reply(Map item) async {
    final text = TextEditingController();
    final wa = item['channel'] == 'whatsapp';
    if (!await _sheet(
            context,
            '${wa ? 'WhatsApp' : item['channel'] == 'facebook' ? 'Facebook' : 'Instagram'} · ${item['name']}',
            wa ? 'Send WhatsApp' : 'Send reply',
            (set) => [AdminField(text, 'Write a reply…', lines: 4)],
            help: wa ? 'To: ${item['to']}' : 'Replying inside Meta’s 24-hour messaging window.') ||
        !mounted ||
        text.text.trim().isEmpty) {
      return;
    }
    if (wa) {
      await _run(context, 'sendWhatsAppChat', [item['to'], text.text], widget.reload,
          'Message sent');
    } else {
      await _run(
          context,
          'replySocialMessage',
          [
            {
              'accountId': item['accountId'],
              'threadId': item['threadId'],
              'platform': item['channel'],
              'text': text.text,
            }
          ],
          widget.reload,
          'Reply sent');
    }
  }

  @override
  Widget build(BuildContext context) {
    final convs = _l(widget.d['conversations']), threads = _l(widget.d['threads']);
    String pickStr(List vals, String fallback) =>
        vals.map(_s).firstWhere((v) => v.isNotEmpty, orElse: () => fallback);
    final unified = [
      for (final c in convs)
        {
          'channel': 'whatsapp',
          'name': pickStr([c['contactName'], c['phone'], c['chatId']], 'Unknown'),
          'preview': pickStr([c['lastMessage'], c['status']], '—'),
          'to': pickStr([c['chatId'], c['phone']], ''),
        },
      for (final t in threads)
        {
          'channel': t['platform'] == 'facebook' ? 'facebook' : 'instagram',
          'name': pickStr([t['name'], t['username'], t['threadId']], 'Thread'),
          'preview': pickStr([t['lastMessage'], t['platform']], '—'),
          'accountId': _s(t['accountId']),
          'threadId': pickStr([t['threadId'], t['id']], ''),
        },
    ].where((i) {
      if (_channel != 'all' && i['channel'] != _channel) return false;
      final q = _q.trim().toLowerCase();
      return q.isEmpty || '${i['name']} ${i['preview']}'.toLowerCase().contains(q);
    }).toList();

    return _page(widget.reload, [
      Wrap(spacing: 8, runSpacing: 4, children: [
        for (final ch in ['all', 'whatsapp', 'instagram', 'facebook'])
          ChoiceChip(
            label: Text(ch == 'all'
                ? 'All (${convs.length + threads.length})'
                : '${ch[0].toUpperCase()}${ch.substring(1)}'),
            selected: _channel == ch,
            onSelected: (_) => setState(() => _channel = ch),
          ),
      ]),
      const SizedBox(height: 8),
      TextField(
        decoration: const InputDecoration(
            hintText: 'Search unified inbox…',
            prefixIcon: Icon(Icons.search),
            isDense: true),
        onChanged: (v) => setState(() => _q = v),
      ),
      const SizedBox(height: 12),
      Section(children: [
        if (unified.isEmpty)
          _empty(context,
              'No conversations match this filter. Connect WhatsApp or Instagram in Settings / Social.'),
        for (final i in unified)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: CircleAvatar(
              backgroundColor: (i['channel'] == 'whatsapp'
                      ? _green
                      : i['channel'] == 'facebook'
                          ? const Color(0xFF2563EB)
                          : const Color(0xFFDB2777))
                  .withValues(alpha: 0.12),
              child: Icon(
                  i['channel'] == 'whatsapp'
                      ? Icons.chat_outlined
                      : i['channel'] == 'facebook'
                          ? Icons.thumb_up_outlined
                          : Icons.camera_alt_outlined,
                  size: 18),
            ),
            title: Text(_s(i['name']), maxLines: 1, overflow: TextOverflow.ellipsis),
            subtitle: Text('${i['channel']} · ${i['preview']}',
                maxLines: 1, overflow: TextOverflow.ellipsis),
            trailing: TextButton(
              onPressed: (i['channel'] == 'whatsapp'
                      ? _s(i['to']).isEmpty
                      : _s(i['accountId']).isEmpty || _s(i['threadId']).isEmpty)
                  ? null
                  : () => _reply(i),
              child: const Text('Reply'),
            ),
          ),
      ]),
      Section(title: 'Broadcast to social inbox', children: [
        _empty(context,
            'Message every Instagram or Facebook customer inside Meta’s 24-hour window.'),
        _drop('Platform', _platform, const {'instagram': 'Instagram', 'facebook': 'Facebook'},
            (v) => setState(() => _platform = v)),
        AdminField(_broadcast, 'Message (e.g. Diwali offer: 20% off today only!)', lines: 2),
        _check('I understand this messages every eligible social contact.', _confirm,
            (v) => setState(() => _confirm = v)),
        SizedBox(
          width: double.infinity,
          child: FilledButton(
            onPressed: !_confirm
                ? null
                : () async {
                    if (_broadcast.text.trim().isEmpty) return;
                    if (await _run(
                        context,
                        'broadcastSocialMessages',
                        [
                          {'platform': _platform, 'text': _broadcast.text, 'confirm': _confirm}
                        ],
                        widget.reload,
                        'Broadcast queued')) {
                      _broadcast.clear();
                      if (mounted) setState(() => _confirm = false);
                    }
                  },
            child: const Text('Broadcast'),
          ),
        ),
      ]),
    ]);
  }
}
