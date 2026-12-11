part of 'crm.dart';

/// WhatsApp chats + Instagram/Facebook threads in one list, with replies and a social broadcast.
class _Inbox extends StatefulWidget {
  final dynamic d;
  final VoidCallback reload;
  final String? channel;
  const _Inbox(this.d, this.reload, {this.channel});
  @override
  State<_Inbox> createState() => _InboxState();
}

class _InboxState extends State<_Inbox> {
  late String _channel = widget.channel ?? 'all';
  String _q = '';

  Future<void> _broadcast() async {
    var platform = 'instagram', ok = false;
    final text = TextEditingController();
    if (!await _sheet(
            context,
            'Message everyone on Instagram / Facebook',
            'Send broadcast',
            (set) => [
                  _drop('Platform', platform,
                      const {'instagram': 'Instagram', 'facebook': 'Facebook'},
                      (v) => set(() => platform = v)),
                  AdminField(text, 'Message (e.g. Diwali offer: 20% off today only!)', lines: 3),
                  _check('I understand this messages every eligible contact.', ok,
                      (v) => set(() => ok = v)),
                ],
            help: 'Reaches people who messaged you in the last 24 hours (Meta rule).',
            canSubmit: () => ok) ||
        !mounted ||
        text.text.trim().isEmpty) {
      return;
    }
    await _run(
        context,
        'broadcastSocialMessages',
        [
          {'platform': platform, 'text': text.text, 'confirm': ok}
        ],
        widget.reload,
        (r) => '${r?['sent'] ?? 0} sent · ${r?['failed'] ?? 0} failed');
  }

  Future<void> _reply(Map item) async {
    final text = TextEditingController();
    final wa = item['channel'] == 'whatsapp';
    if (!await _sheet(
            context,
            '${wa ? 'WhatsApp' : item['channel'] == 'facebook' ? 'Facebook' : 'Instagram'} · ${item['name']}',
            wa ? 'Send WhatsApp' : 'Send reply',
            (set) => [AdminField(text, 'Write a reply…', lines: 4)],
            help: '${wa ? 'To: +${item['to']}\n' : ''}Replies only go through within 24 hours of the customer’s last message.') ||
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
              if (_s(item['accountId']).isNotEmpty) 'accountId': item['accountId'],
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
          'name': pickStr([c['contactName']], '+${_s(c['phone'])}'),
          'preview': pickStr([c['lastMessage']], '—'),
          'to': _s(c['phone']),
          'updatedAt': c['updatedAt'],
          'unread': c['unread'],
        },
      for (final t in threads)
        {
          'channel': t['platform'] == 'facebook' ? 'facebook' : 'instagram',
          'name': pickStr([t['name']], t['platform'] == 'facebook' ? 'Facebook user' : 'Instagram user'),
          'preview': pickStr([t['lastMessage']], '—'),
          'accountId': _s(t['accountId']),
          'threadId': _s(t['threadId']),
          'updatedAt': t['updatedAt'],
          'unread': t['unread'],
        },
    ].where((i) {
      if (_channel != 'all' && i['channel'] != _channel) return false;
      final q = _q.trim().toLowerCase();
      return q.isEmpty || '${i['name']} ${i['preview']}'.toLowerCase().contains(q);
    }).toList()
      ..sort((a, b) => ((b['updatedAt'] ?? 0) as num).compareTo((a['updatedAt'] ?? 0) as num));

    bool canReply(Map i) => i['channel'] == 'whatsapp'
        ? _s(i['to']).isNotEmpty
        : _s(i['threadId']).isNotEmpty;
    const names = {'all': 'All', 'whatsapp': 'WhatsApp', 'instagram': 'Instagram', 'facebook': 'Facebook'};

    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: FloatingActionButton.extended(
        heroTag: 'crm-broadcast',
        onPressed: _broadcast,
        icon: const Icon(Icons.campaign_outlined),
        label: const Text('Broadcast'),
      ),
      body: _page(widget.reload, [
        TextField(
          decoration: const InputDecoration(
              hintText: 'Search chats', prefixIcon: Icon(Icons.search), isDense: true),
          onChanged: (v) => setState(() => _q = v),
        ),
        const SizedBox(height: 10),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(children: [
            for (final e in names.entries)
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(
                  label: Text(e.key == 'all' ? 'All ${convs.length + threads.length}' : e.value),
                  selected: _channel == e.key,
                  onSelected: (_) => setState(() => _channel = e.key),
                ),
              ),
          ]),
        ),
        const SizedBox(height: 12),
        if (unified.isEmpty)
          _empty(context,
              'No chats here yet. Connect WhatsApp or Instagram from More → Settings.'),
        for (final i in unified)
          Card(
            margin: const EdgeInsets.only(bottom: 8),
            child: ListTile(
              enabled: canReply(i),
              onTap: () => _reply(i),
              leading: _IconBubble(
                  i['channel'] == 'whatsapp'
                      ? Icons.chat_outlined
                      : i['channel'] == 'facebook'
                          ? Icons.thumb_up_outlined
                          : Icons.camera_alt_outlined,
                  i['channel'] == 'whatsapp'
                      ? _green
                      : i['channel'] == 'facebook'
                          ? const Color(0xFF2563EB)
                          : const Color(0xFFDB2777)),
              title: Text(_s(i['name']), maxLines: 1, overflow: TextOverflow.ellipsis),
              subtitle: Text('${_s(i['preview'])} · ${_ago(i['updatedAt'])}',
                  maxLines: 1, overflow: TextOverflow.ellipsis),
              trailing: (i['unread'] ?? 0) is num && (i['unread'] ?? 0) > 0
                  ? Badge(label: Text('${i['unread']}'))
                  : const Icon(Icons.reply, size: 20),
            ),
          ),
        const SizedBox(height: 72), // room for the Broadcast button
      ]),
    );
  }
}
