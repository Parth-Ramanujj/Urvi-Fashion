import 'dart:convert';

import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../widgets.dart';
import 'common.dart';
import 'orders.dart';

// ---------------------------------------------------------------- Customers
class AdminCustomers extends StatefulWidget {
  const AdminCustomers({super.key});
  @override
  State<AdminCustomers> createState() => _AdminCustomersState();
}

class _AdminCustomersState extends State<AdminCustomers> {
  String q = '', role = '';
  late Future<dynamic> _f = _load();
  Future<dynamic> _load() => Api.get('admin/customers', {'q': q, 'role': role});
  void _reload() => setState(() { _f = _load(); });

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(
        title: TextField(
          decoration: const InputDecoration(
              hintText: 'Search name, email, phone',
              prefixIcon: Icon(Icons.search),
              isDense: true),
          textInputAction: TextInputAction.search,
          onSubmitted: (v) {
            q = v.trim();
            _reload();
          },
        ),
        actions: [
          IconButton(
              tooltip: 'Export CSV',
              onPressed: () => shareCsv(
                  context, '/admin/customers/export.csv', 'customers'),
              icon: const Icon(Icons.file_download_outlined)),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(52),
          child: SizedBox(
            height: 52,
            child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 12),
                children: [
                  for (final r in const [
                    ['', 'All'],
                    ['customer', 'Customers'],
                    ['delivery', 'Riders'],
                    ['admin', 'Admins'],
                    ['blocked', 'Blocked']
                  ])
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: Text(r[1]),
                        selected: role == r[0],
                        labelStyle: TextStyle(
                            color: role == r[0] ? cs.surface : cs.onSurface,
                            fontWeight: FontWeight.w600),
                        onSelected: (_) {
                          role = r[0];
                          _reload();
                        },
                      ),
                    ),
                ]),
          ),
        ),
      ),
      body: RefreshIndicator(
        onRefresh: () async => _reload(),
        child: Loader(
          future: _f,
          onRetry: _reload,
          builder: (list) => (list as List).isEmpty
              ? ListView(children: const [
                  SizedBox(height: 140),
                  Icon(Icons.person_search_outlined, size: 48),
                  SizedBox(height: 12),
                  Center(child: Text('No people match this search')),
                ])
              : ListView.separated(
            itemCount: list.length,
            separatorBuilder: (_, __) => const Divider(height: 1),
            itemBuilder: (_, i) {
              final u = list[i];
              return ListTile(
                leading: CircleAvatar(
                    child: Text('${u['name']}'.isEmpty
                        ? '?'
                        : '${u['name']}'[0].toUpperCase())),
                title: Text(
                    '${u['name']}${u['blocked'] == true ? ' · blocked' : ''}'),
                subtitle: Text(
                    '${u['phone'] ?? u['email'] ?? ''}\n${u['orders']} orders · ${rupee(u['spend'])}${u['tier'] != null ? ' · ${u['tier']}' : ''}'),
                isThreeLine: true,
                trailing: u['role'] == 'customer'
                    ? null
                    : Pill('${u['role']}', const Color(0xFF7C3AED)),
                onTap: () async {
                  await push(context, AdminCustomer(id: u['id']));
                  _reload();
                },
              );
            },
          ),
        ),
      ),
    );
  }
}

class AdminCustomer extends StatefulWidget {
  final String id;
  const AdminCustomer({super.key, required this.id});
  @override
  State<AdminCustomer> createState() => _AdminCustomerState();
}

class _AdminCustomerState extends State<AdminCustomer> {
  late Future<dynamic> _f = Api.get('admin/customer', {'id': widget.id});
  void _reload() =>
      setState(() { _f = Api.get('admin/customer', {'id': widget.id}); });

  Future<void> _coins() async {
    final amt = await askText(context, 'Add or remove coins',
        label: 'Amount (use - to remove, e.g. -50)', number: true);
    if (amt == null || int.tryParse(amt) == null || !mounted) return;
    final why = await askText(context, 'Reason',
        label: 'Shown in the customer\'s coin history');
    if (why == null || why.isEmpty || !mounted) return;
    if (await act(
        context,
        () => Api.post('admin/adjustCoins', [widget.id, int.parse(amt), why]),
        'Coins updated')) _reload();
  }

  Future<void> _coupon() async {
    String type = 'percent';
    final value = TextEditingController(text: '10'),
        days = TextEditingController(text: '14'),
        min = TextEditingController(text: '0'),
        msg = TextEditingController();
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (s) => StatefulBuilder(
        builder: (s, set) => Padding(
          padding: EdgeInsets.fromLTRB(
              20, 0, 20, MediaQuery.of(s).viewInsets.bottom + 20),
          child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('Send personal coupon',
                    style: Theme.of(s).textTheme.titleLarge),
                const SizedBox(height: 12),
                SegmentedButton<String>(
                  showSelectedIcon: false,
                  segments: const [
                    ButtonSegment(value: 'percent', label: Text('% off')),
                    ButtonSegment(value: 'flat', label: Text('₹ off'))
                  ],
                  selected: {type},
                  onSelectionChanged: (v) => set(() => type = v.first),
                ),
                const SizedBox(height: 12),
                AdminField(value,
                    type == 'percent' ? 'Percent off (1–90)' : 'Rupees off',
                    number: true),
                AdminField(days, 'Valid for days (1–90)', number: true),
                AdminField(min, 'Minimum order ₹', number: true),
                AdminField(msg, 'Message (optional)', lines: 2),
                FilledButton(
                    onPressed: () => Navigator.pop(s, true),
                    child: const Text('Send coupon')),
              ]),
        ),
      ),
    );
    if (ok != true || !mounted) return;
    await act(
        context,
        () => Api.post('admin/sendPersonalCoupon', [
              widget.id,
              {
                'type': type,
                'value': int.tryParse(value.text) ?? 0,
                'days': int.tryParse(days.text) ?? 0,
                'minOrder': int.tryParse(min.text) ?? 0,
                'message': msg.text
              }
            ]),
        'Coupon sent — it appears in their notifications');
  }

  Future<void> _crmEdit(Map crm) async {
    bool optIn = crm['whatsappOptIn'] != false;
    String lead = '${crm['leadTemp'] ?? ''}';
    final tags = TextEditingController(
            text: ((crm['tags'] as List?) ?? const []).join(', ')),
        source = TextEditingController(text: '${crm['source'] ?? ''}'),
        note = TextEditingController();
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (s) => StatefulBuilder(
        builder: (s, set) => Padding(
          padding: EdgeInsets.fromLTRB(
              20, 0, 20, MediaQuery.of(s).viewInsets.bottom + 20),
          child: SingleChildScrollView(
            child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text('CRM profile', style: Theme.of(s).textTheme.titleLarge),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    value: optIn,
                    title: const Text('WhatsApp opt-in'),
                    subtitle: const Text(
                        'Off blocks every automatic and manual WhatsApp send'),
                    onChanged: (v) => set(() => optIn = v),
                  ),
                  DropdownButtonFormField<String>(
                    initialValue: lead,
                    decoration: const InputDecoration(labelText: 'Lead'),
                    items: const [
                      DropdownMenuItem(value: '', child: Text('—')),
                      DropdownMenuItem(value: 'hot', child: Text('Hot')),
                      DropdownMenuItem(value: 'warm', child: Text('Warm')),
                      DropdownMenuItem(value: 'cold', child: Text('Cold')),
                    ],
                    onChanged: (v) => lead = v ?? '',
                  ),
                  const SizedBox(height: 12),
                  AdminField(tags, 'Tags (comma separated)',
                      help: 'e.g. vip, wholesale, festive'),
                  AdminField(source, 'Source (optional)'),
                  AdminField(note, 'Add an internal note', lines: 3),
                  FilledButton(
                      onPressed: () => Navigator.pop(s, true),
                      child: const Text('Save profile')),
                ]),
          ),
        ),
      ),
    );
    if (ok != true || !mounted) return;
    if (await act(
        context,
        () => Api.post('admin/updateCrmProfile', [
              widget.id,
              {
                'whatsappOptIn': optIn,
                'leadTemp': lead,
                'tags': tags.text
                    .split(',')
                    .map((t) => t.trim())
                    .where((t) => t.isNotEmpty)
                    .toList(),
                'note': note.text.trim(),
                'source': source.text.trim(),
              }
            ]),
        'CRM profile saved')) {
      _reload();
    }
  }

  Future<void> _whatsApp(String name) async {
    final text = await askText(context, 'Send WhatsApp',
        label: 'Message', initial: 'Hi ${name.split(' ').first}! ', lines: 4);
    if (text == null || text.isEmpty || !mounted) return;
    if (await act(
        context,
        () => Api.post('admin/sendWhatsAppToCustomer', [widget.id, text]),
        'WhatsApp message queued')) {
      _reload();
    }
  }

  Widget _crm(Map u, TextTheme t) {
    final crm = (u['crm'] as Map?) ?? const {};
    final optIn = crm['whatsappOptIn'] != false;
    final tags = (crm['tags'] as List?) ?? const [];
    final notes = (crm['notes'] as List?) ?? const [];
    return Section(title: 'WhatsApp CRM', children: [
      Text(
          [
            optIn ? 'Opted in' : 'Opted out — WhatsApp sends are blocked',
            if (crm['leadTemp'] != null) '${crm['leadTemp']} lead',
            if (crm['source'] != null && '${crm['source']}'.isNotEmpty)
              'from ${crm['source']}',
            if (crm['lastContactedAt'] != null)
              'last contacted ${fmtDateTime(crm['lastContactedAt'])}',
            if (crm['lastInboundAt'] != null)
              'last replied ${fmtDateTime(crm['lastInboundAt'])}',
          ].join(' · '),
          style: t.bodySmall),
      if (tags.isNotEmpty) ...[
        const SizedBox(height: 6),
        Wrap(spacing: 6, runSpacing: 6, children: [
          for (final g in tags) Pill('$g', const Color(0xFF7C3AED)),
        ]),
      ],
      const SizedBox(height: 8),
      Row(children: [
        Expanded(
            child: OutlinedButton.icon(
                onPressed: () => _crmEdit(crm),
                icon: const Icon(Icons.edit_note),
                label: const Text('Edit profile'))),
        const SizedBox(width: 8),
        Expanded(
            child: FilledButton.icon(
                onPressed: u['phone'] == null || !optIn
                    ? null
                    : () => _whatsApp('${u['name']}'),
                icon: const Icon(Icons.send),
                label: const Text('Send WhatsApp'))),
      ]),
      if (u['phone'] == null)
        Text('Add a phone number before sending WhatsApp.', style: t.bodySmall),
      for (final n in notes.take(5))
        ListTile(
          dense: true,
          contentPadding: EdgeInsets.zero,
          title: Text('${n['body']}'),
          subtitle: Text('${n['by']} · ${fmtDateTime(n['at'])}'),
        ),
    ]);
  }

  Future<void> _mark(String linkId, bool? ok) async {
    if (await act(
        context,
        () => Api.post('admin/setFollowCheck', [widget.id, linkId, ok]),
        ok == null
            ? 'Check cleared'
            : ok
                ? 'Marked as following'
                : 'Marked as not following')) _reload();
  }

  /// Does this customer follow us? Instagram/Facebook give no API for it, so: their claim, Instagram's own answer
  /// (from their DMs) and a check by hand per link — same as the website's FollowCard.
  Widget _follow(Map f, TextTheme t) {
    final cs = Theme.of(context).colorScheme;
    const green = Color(0xFF15803D), red = Color(0xFFDC2626), amber = Color(0xFFD97706);
    final handle = f['handle'] as String?, eng = f['eng'] as Map?;
    final rows = (f['rows'] as List?) ?? const [];
    final ig = eng?['follows'] as Map? ??
        (f['official'] == null
            ? null
            : {'ok': f['official']['follows'], 'at': f['official']['at']});
    Widget stat(String label, String value) => Expanded(
          child: Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
                color: cs.surfaceContainerHighest.withValues(alpha: 0.5),
                borderRadius: BorderRadius.circular(12)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(label,
                  style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis),
              Text(value, style: t.titleSmall),
            ]),
          ),
        );
    return Section(
      title: 'Follows us?',
      trailing: handle == null
          ? Text('No Instagram username', style: t.labelSmall)
          : TextButton.icon(
              onPressed: () =>
                  openUrl(context, 'https://www.instagram.com/$handle/'),
              icon: const Icon(Icons.open_in_new, size: 16),
              label: Text('@$handle')),
      children: [
        if (eng != null) ...[
          Row(children: [
            stat('Comments', '${eng['comments']}'),
            const SizedBox(width: 6),
            stat('DMs', '${eng['dms']}'),
            const SizedBox(width: 6),
            stat('Mentions', '${eng['mentions']}'),
            const SizedBox(width: 6),
            stat('Last active',
                eng['lastAt'] == null ? '—' : fmtDate(eng['lastAt'])),
          ]),
          const SizedBox(height: 10),
        ],
        if (ig != null) ...[
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
                color: (ig['ok'] == true ? green : red).withValues(alpha: 0.1),
                borderRadius: BorderRadius.circular(12)),
            child: Row(children: [
              Icon(ig['ok'] == true ? Icons.verified : Icons.person_off_outlined,
                  size: 18, color: ig['ok'] == true ? green : red),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                    'Instagram says: ${ig['ok'] == true ? 'follows you' : 'does not follow you'} (checked ${fmtDate(ig['at'])} when they sent a DM)',
                    style: t.bodySmall
                        ?.copyWith(color: ig['ok'] == true ? green : red)),
              ),
            ]),
          ),
          const SizedBox(height: 6),
        ],
        if (rows.isEmpty)
          Text('No social links set up. Add them in Retention → Follow reward.',
              style: t.bodyMedium?.copyWith(color: cs.onSurfaceVariant)),
        for (final r in rows) ...[
          const Divider(height: 16),
          Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${r['label']}', style: t.titleSmall),
                const SizedBox(height: 4),
                r['check'] != null
                    ? Pill(
                        '${r['check']['ok'] == true ? 'Follows ✓' : 'Not following'} · ${fmtDate(r['check']['at'])} by ${r['check']['by']}',
                        r['check']['ok'] == true ? green : red)
                    : r['claimed'] == true
                        ? const Pill('Says followed · not checked', amber)
                        : Pill('Not claimed', cs.onSurfaceVariant),
              ]),
            ),
            if ('${r['url'] ?? ''}'.isNotEmpty)
              IconButton(
                  tooltip: 'Open ${r['label']}',
                  onPressed: () => openUrl(context, '${r['url']}'),
                  icon: const Icon(Icons.open_in_new, size: 20)),
          ]),
          const SizedBox(height: 6),
          r['check'] != null
              ? Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton.icon(
                      onPressed: () => _mark('${r['id']}', null),
                      icon: const Icon(Icons.undo, size: 18),
                      label: const Text('Clear check')),
                )
              : Row(children: [
                  Expanded(
                      child: OutlinedButton.icon(
                          onPressed: () => _mark('${r['id']}', true),
                          icon: const Icon(Icons.check, color: green, size: 18),
                          label: const Text('Following'))),
                  const SizedBox(width: 8),
                  Expanded(
                      child: OutlinedButton.icon(
                          onPressed: () => _mark('${r['id']}', false),
                          icon: const Icon(Icons.close, color: red, size: 18),
                          label: const Text('Not following'))),
                ]),
        ],
        const SizedBox(height: 10),
        Text(
            'Instagram tells us if someone follows you only after they DM you. For everyone else, open the profile, check in the app, then mark it here.',
            style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant)),
      ],
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Customer')),
        body: Loader(
          future: _f,
          onRetry: _reload,
          builder: (d) {
            final u = d['user'],
                s = d['stats'],
                t = Theme.of(context).textTheme;
            final me = app.user?['id'] == u['id'];
            return RefreshIndicator(
              onRefresh: () async => _reload(),
              child: ListView(padding: const EdgeInsets.all(16), children: [
                Section(children: [
                  Row(children: [
                    Expanded(child: Text('${u['name']}', style: t.titleLarge)),
                    Pill('${d['tier']['name']}', hexColor(d['tier']['color'])),
                  ]),
                  if (u['email'] != null) Text('${u['email']}'),
                  if (u['phone'] != null) Text('${u['phone']}'),
                  Text(
                      'Joined ${fmtDate(u['createdAt'])}${u['lastActiveAt'] != null ? ' · last active ${fmtDate(u['lastActiveAt'])}' : ''}',
                      style: t.bodySmall),
                  if (u['member'] != null)
                    Text('👑 ${u['member']} member', style: t.bodySmall),
                  const SizedBox(height: 8),
                  Wrap(spacing: 8, children: [
                    if (u['phone'] != null)
                      ActionChip(
                          avatar: const Icon(Icons.call, size: 18),
                          label: const Text('Call'),
                          onPressed: () =>
                              openUrl(context, 'tel:+91${u['phone']}')),
                    if (u['phone'] != null)
                      ActionChip(
                          avatar: const Icon(Icons.chat, size: 18),
                          label: const Text('WhatsApp'),
                          onPressed: () => openUrl(
                              context, 'https://wa.me/91${u['phone']}')),
                  ]),
                ]),
                Row(children: [
                  Expanded(
                      child: Kpi(
                          Icons.receipt_outlined, 'Orders', '${s['orders']}')),
                  const SizedBox(width: 8),
                  Expanded(
                      child: Kpi(
                          Icons.currency_rupee, 'Spend', rupee(s['spend']))),
                ]),
                const SizedBox(height: 8),
                Row(children: [
                  Expanded(
                      child: Kpi(Icons.analytics_outlined, 'Avg order',
                          rupee(s['aov']))),
                  const SizedBox(width: 8),
                  Expanded(
                      child:
                          Kpi(Icons.toll_outlined, 'Coins', '${u['coins']}')),
                ]),
                const SizedBox(height: 12),
                if (u['role'] == 'customer')
                  Section(title: 'Rewards', children: [
                    Row(children: [
                      Expanded(
                          child: OutlinedButton.icon(
                              onPressed: _coins,
                              icon: const Icon(Icons.toll_outlined),
                              label: const Text('Adjust coins'))),
                      const SizedBox(width: 8),
                      Expanded(
                          child: OutlinedButton.icon(
                              onPressed: _coupon,
                              icon: const Icon(Icons.local_offer_outlined),
                              label: const Text('Send coupon'))),
                    ]),
                  ]),
                if (u['role'] == 'customer') _crm(u, t),
                if (d['follow'] != null) _follow(d['follow'], t),
                if (!me)
                  Section(title: 'Account', children: [
                    DropdownButtonFormField<String>(
                      initialValue: '${u['role']}',
                      decoration: const InputDecoration(labelText: 'Role'),
                      items: const [
                        DropdownMenuItem(
                            value: 'customer', child: Text('Customer')),
                        DropdownMenuItem(
                            value: 'delivery', child: Text('Delivery partner')),
                        DropdownMenuItem(value: 'admin', child: Text('Admin')),
                      ],
                      onChanged: (v) async {
                        if (v == null || v == u['role']) return;
                        if (!await confirm(
                                context,
                                'Make ${u['name']} a $v?',
                                v == 'admin'
                                    ? 'Admins can change everything in the store.'
                                    : null) ||
                            !context.mounted) return;
                        if (await act(
                            context,
                            () => Api.post('admin/setUserRole', [u['id'], v]),
                            'Role changed')) _reload();
                      },
                    ),
                    if (u['role'] != 'admin')
                      SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        value: u['blocked'] == true,
                        title: const Text('Blocked'),
                        subtitle:
                            const Text('Blocked users cannot log in or order'),
                        onChanged: (v) async {
                          if (await act(
                              context,
                              () => Api.post(
                                  'admin/setUserBlocked', [u['id'], v]),
                              v ? 'User blocked' : 'User unblocked')) _reload();
                        },
                      ),
                  ]),
                if ((d['orders'] as List).isNotEmpty)
                  Section(title: 'Orders', children: [
                    for (final o in d['orders'] as List)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text(
                            '${o['ref']} · ${rupee(o['totals']['total'])}'),
                        subtitle: Text(fmtDateTime(o['createdAt'])),
                        trailing: Pill(
                            '${o['statusLabel']}', statusColor(o['status'])),
                        onTap: () => push(context, AdminOrderDetail(order: o)),
                      ),
                  ]),
                if ((u['addresses'] as List? ?? const []).isNotEmpty)
                  Section(title: 'Addresses', children: [
                    for (final a in u['addresses'] as List)
                      Text(
                          '• ${a['line1']}, ${a['city']} ${a['pincode']} (${a['phone']})',
                          style: t.bodySmall),
                  ]),
                if ((d['ledger'] as List).isNotEmpty)
                  Section(title: 'Coin history', children: [
                    for (final e in d['ledger'] as List)
                      ListTile(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        title: Text('${e['reason']}'),
                        subtitle: Text(fmtDate(e['at'])),
                        trailing: Text(
                            '${e['amount'] > 0 ? '+' : ''}${e['amount']}',
                            style: TextStyle(
                                fontWeight: FontWeight.w700,
                                color: e['amount'] > 0
                                    ? const Color(0xFF15803D)
                                    : const Color(0xFFDC2626))),
                      ),
                  ]),
              ]),
            );
          },
        ),
      );
}

// ---------------------------------------------------------------- Support
class AdminSupport extends StatefulWidget {
  const AdminSupport({super.key});
  @override
  State<AdminSupport> createState() => _AdminSupportState();
}

class _AdminSupportState extends State<AdminSupport> {
  String status = 'open';
  late Future<dynamic> _f = _load();
  Future<dynamic> _load() => Api.get('admin/tickets', {'status': status});
  void _reload() => setState(() { _f = _load(); });

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: const Text('Support tickets'),
          bottom: PreferredSize(
            preferredSize: const Size.fromHeight(56),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
              child: SegmentedButton<String>(
                showSelectedIcon: false,
                segments: const [
                  ButtonSegment(value: 'open', label: Text('Open')),
                  ButtonSegment(value: 'resolved', label: Text('Resolved'))
                ],
                selected: {status},
                onSelectionChanged: (v) {
                  status = v.first;
                  _reload();
                },
              ),
            ),
          ),
        ),
        body: RefreshIndicator(
          onRefresh: () async => _reload(),
          child: Loader(
            future: _f,
            onRetry: _reload,
            builder: (list) => (list as List).isEmpty
                ? ListView(children: const [
                    SizedBox(height: 160),
                    Center(child: Text('No tickets'))
                  ])
                : ListView.separated(
                    itemCount: list.length,
                    separatorBuilder: (_, __) => const Divider(height: 1),
                    itemBuilder: (_, i) {
                      final tk = list[i];
                      final last = (tk['messages'] as List).last;
                      return ListTile(
                        leading: Icon(
                            last['from'] == 'customer'
                                ? Icons.mark_chat_unread_outlined
                                : Icons.chat_bubble_outline,
                            color: last['from'] == 'customer'
                                ? app.primary
                                : null),
                        title: Text('${tk['subject']}'),
                        subtitle: Text(
                            '${tk['customer']}${(tk['orderRef'] ?? '') != '' ? ' · ${tk['orderRef']}' : ''}\n${last['body']}',
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis),
                        isThreeLine: true,
                        onTap: () async {
                          await push(context, _AdminTicket(ticket: tk));
                          _reload();
                        },
                      );
                    },
                  ),
          ),
        ),
      );
}

class _AdminTicket extends StatefulWidget {
  final dynamic ticket;
  const _AdminTicket({required this.ticket});
  @override
  State<_AdminTicket> createState() => _AdminTicketState();
}

class _AdminTicketState extends State<_AdminTicket> {
  late dynamic tk = widget.ticket;
  final reply = TextEditingController();
  bool busy = false;

  Future<void> _send(bool resolve) async {
    setState(() => busy = true);
    if (await act(
        context,
        () =>
            Api.post('admin/adminReplyTicket', [tk['id'], reply.text, resolve]),
        resolve ? 'Ticket resolved' : null)) {
      reply.clear();
      if (resolve && mounted) return Navigator.pop(context);
      final list = await Api.get('admin/tickets', {'status': ''});
      tk = (list as List)
          .firstWhere((x) => x['id'] == tk['id'], orElse: () => tk);
    }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(title: Text('${tk['subject']}'), actions: [
        if (tk['status'] == 'open')
          TextButton(
              onPressed: busy ? null : () => _send(true),
              child: const Text('Resolve')),
      ]),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: Text(
              '${tk['customer']}${(tk['orderRef'] ?? '') != '' ? ' · Order ${tk['orderRef']}' : ''}',
              style: Theme.of(context).textTheme.bodySmall),
        ),
        Expanded(
          child: ListView(padding: const EdgeInsets.all(16), children: [
            for (final m in tk['messages'] as List)
              Align(
                alignment: m['from'] == 'admin'
                    ? Alignment.centerRight
                    : Alignment.centerLeft,
                child: Container(
                  constraints: BoxConstraints(
                      maxWidth: MediaQuery.of(context).size.width * 0.8),
                  margin: const EdgeInsets.only(bottom: 10),
                  padding:
                      const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  decoration: BoxDecoration(
                      color: m['from'] == 'admin'
                          ? cs.primary
                          : cs.surfaceContainer,
                      borderRadius: BorderRadius.circular(16)),
                  child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('${m['body']}',
                            style: TextStyle(
                                color: m['from'] == 'admin'
                                    ? cs.onPrimary
                                    : cs.onSurface)),
                        const SizedBox(height: 4),
                        Text(fmtDateTime(m['at']),
                            style: TextStyle(
                                fontSize: 10,
                                color: (m['from'] == 'admin'
                                        ? cs.onPrimary
                                        : cs.onSurface)
                                    .withValues(alpha: 0.6))),
                      ]),
                ),
              ),
          ]),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 4, 12, 12),
            child: Row(children: [
              Expanded(
                  child: TextField(
                      controller: reply,
                      minLines: 1,
                      maxLines: 4,
                      decoration: const InputDecoration(
                          hintText: 'Reply to customer…'))),
              const SizedBox(width: 8),
              IconButton.filled(
                  onPressed: busy
                      ? null
                      : () => reply.text.trim().isEmpty ? null : _send(false),
                  icon: const Icon(Icons.send)),
            ]),
          ),
        ),
      ]),
    );
  }
}

// ---------------------------------------------------------------- Delivery partners
class AdminRiders extends StatefulWidget {
  const AdminRiders({super.key});
  @override
  State<AdminRiders> createState() => _AdminRidersState();
}

class _AdminRidersState extends State<AdminRiders> {
  late Future<dynamic> _f = Api.get('admin/riders');
  void _reload() => setState(() { _f = Api.get('admin/riders'); });

  Future<void> _add() async {
    final f = {
      for (final k in ['name', 'email', 'phone', 'password', 'city'])
        k: TextEditingController()
    };
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (s) => Padding(
        padding: EdgeInsets.fromLTRB(
            20, 0, 20, MediaQuery.of(s).viewInsets.bottom + 20),
        child: SingleChildScrollView(
          child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('New delivery partner',
                    style: Theme.of(s).textTheme.titleLarge),
                const SizedBox(height: 12),
                AdminField(f['name']!, 'Full name'),
                AdminField(f['email']!, 'Email (for login)'),
                AdminField(f['phone']!, 'Mobile number', number: true),
                AdminField(f['password']!, 'Password (8+ letters and numbers)'),
                AdminField(
                    f['city']!, 'City (optional — sees orders from this city)'),
                FilledButton(
                    onPressed: () => Navigator.pop(s, true),
                    child: const Text('Create')),
              ]),
        ),
      ),
    );
    if (ok != true || !mounted) return;
    if (await act(
        context,
        () => Api.post('admin/createDeliveryPartner', [
              {for (final e in f.entries) e.key: e.value.text.trim()}
            ]),
        'Delivery partner created')) _reload();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Delivery partners'), actions: [
          IconButton(
              tooltip: 'Cities & fees',
              icon: const Icon(Icons.local_shipping_outlined),
              onPressed: () => push(context, const AdminDelivery())),
        ]),
        floatingActionButton: FloatingActionButton.extended(
            onPressed: _add,
            icon: const Icon(Icons.person_add_alt),
            label: const Text('Add rider')),
        body: Loader(
          future: _f,
          onRetry: _reload,
          builder: (list) => (list as List).isEmpty
              ? const Center(child: Text('No delivery partners yet'))
              : ListView(
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
                  children: [
                      for (final r in list)
                        Card(
                          margin: const EdgeInsets.only(bottom: 10),
                          child: ListTile(
                            leading: const CircleAvatar(
                                child: Icon(Icons.delivery_dining)),
                            title: Text(
                                '${r['name']}${r['blocked'] == true ? ' · blocked' : ''}'),
                            subtitle: Text(
                                '${r['phone'] ?? ''} · ${'${r['city']}'.isEmpty ? 'All cities' : r['city']}\n${r['active']} active · ${r['delivered']} delivered'),
                            isThreeLine: true,
                            trailing: IconButton(
                              tooltip: 'Set city',
                              icon: const Icon(Icons.location_city_outlined),
                              onPressed: () async {
                                final city = await askText(
                                    context, 'City for ${r['name']}',
                                    label: 'Leave empty for all cities',
                                    initial: '${r['city']}');
                                if (city == null || !context.mounted) return;
                                if (await act(
                                    context,
                                    () => Api.post(
                                        'admin/setRiderCity', [r['id'], city]),
                                    'City saved')) _reload();
                              },
                            ),
                          ),
                        ),
                    ]),
        ),
      );
}

// ---------------------------------------------------------------- Delivery cities & fees
class AdminDelivery extends StatefulWidget {
  const AdminDelivery({super.key});
  @override
  State<AdminDelivery> createState() => _AdminDeliveryState();
}

class _AdminDeliveryState extends State<AdminDelivery> {
  late Future<dynamic> _f = Api.get('admin/delivery');
  Map? s; // editable copy of the settings; null until first load
  Object? _src; // the response [s] was copied from
  void _reload() => setState(() { _f = Api.get('admin/delivery'); });

  int _n(String v) => int.tryParse(v.trim()) ?? 0;

  Widget _num(String label, Map m, String k, {bool enabled = true}) =>
      TextFormField(
        key: ValueKey('${identityHashCode(m)}$k'), // fresh data → fresh field
        initialValue: '${m[k]}',
        enabled: enabled,
        keyboardType: TextInputType.number,
        decoration: InputDecoration(labelText: label, isDense: true),
        onChanged: (v) => m[k] = _n(v),
      );

  Widget _days(String label, Map c, String k) => Row(children: [
        Expanded(
            child: TextFormField(
                initialValue: '${c[k][0]}',
                keyboardType: TextInputType.number,
                decoration:
                    InputDecoration(labelText: '$label min', isDense: true),
                onChanged: (v) => c[k] = [_n(v), c[k][1]])),
        const SizedBox(width: 8),
        Expanded(
            child: TextFormField(
                initialValue: '${c[k][1]}',
                keyboardType: TextInputType.number,
                decoration:
                    InputDecoration(labelText: '$label max', isDense: true),
                onChanged: (v) => c[k] = [c[k][0], _n(v)])),
      ]);

  Future<void> _save() async {
    if (await act(context, () => Api.post('admin/saveDeliverySettings', [s]),
        'Delivery settings saved')) {
      _reload();
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Cities & fees')),
        body: Loader(
          future: _f,
          onRetry: _reload,
          builder: (d) {
            // Deep copy so edits never touch the loaded data; re-copy when the fresh reply replaces the cached one,
            // so a stale offline copy is never what gets saved.
            if (!identical(_src, d)) {
              _src = d;
              s = jsonDecode(jsonEncode(d['settings']));
            }
            final Map st = s!;
            final cities = st['cities'] as List;
            final t = Theme.of(context).textTheme;
            return ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Section(children: [
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      value: st['restrictToCities'] == true,
                      title: const Text('Only deliver to listed cities'),
                      subtitle: Text(st['restrictToCities'] == true
                          ? 'Checkout blocks addresses outside the active cities below.'
                          : 'Cities not listed use these default fees and 4–6 day standard / 1–2 day express delivery.'),
                      onChanged: (v) =>
                          setState(() => st['restrictToCities'] = v),
                    ),
                    Row(children: [
                      Expanded(child: _num('Standard ₹', st, 'standardFee')),
                      const SizedBox(width: 8),
                      Expanded(child: _num('Express ₹', st, 'expressFee')),
                      const SizedBox(width: 8),
                      Expanded(child: _num('Free over ₹', st, 'freeAbove')),
                    ]),
                  ]),
                  for (final c in cities)
                    Card(
                      key: ObjectKey(c),
                      margin: const EdgeInsets.only(bottom: 10),
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(children: [
                          Row(children: [
                            Expanded(
                                child: TextFormField(
                                    initialValue: '${c['name']}',
                                    decoration: const InputDecoration(
                                        labelText: 'City', isDense: true),
                                    onChanged: (v) => c['name'] = v)),
                            IconButton(
                                tooltip: 'Remove city',
                                icon: const Icon(Icons.delete_outline,
                                    color: Color(0xFFDC2626)),
                                onPressed: () =>
                                    setState(() => cities.remove(c))),
                          ]),
                          const SizedBox(height: 8),
                          Row(children: [
                            Expanded(
                                child: _num('Standard ₹', c, 'standardFee')),
                            const SizedBox(width: 8),
                            Expanded(
                                child: _num('Express ₹', c, 'expressFee',
                                    enabled: c['express'] == true)),
                          ]),
                          const SizedBox(height: 8),
                          _days('Std days', c, 'standardDays'),
                          const SizedBox(height: 8),
                          _days('Exp days', c, 'expressDays'),
                          Wrap(spacing: 8, children: [
                            for (final o in const [
                              ['active', 'Active'],
                              ['express', 'Express'],
                              ['cod', 'Cash on delivery']
                            ])
                              FilterChip(
                                  label: Text(o[1]),
                                  selected: c[o[0]] == true,
                                  onSelected: (v) =>
                                      setState(() => c[o[0]] = v)),
                          ]),
                        ]),
                      ),
                    ),
                  OutlinedButton.icon(
                    onPressed: () => setState(() => cities.add({
                          'id': '',
                          'name': '',
                          'active': true,
                          'standardFee': st['standardFee'],
                          'expressFee': st['expressFee'],
                          'standardDays': [2, 4],
                          'expressDays': [1, 2],
                          'express': true,
                          'cod': true
                        })),
                    icon: const Icon(Icons.add),
                    label: const Text('Add city'),
                  ),
                  const SizedBox(height: 8),
                  FilledButton.icon(
                      onPressed: _save,
                      icon: const Icon(Icons.save_outlined),
                      label: const Text('Save delivery settings')),
                  const SizedBox(height: 16),
                  Section(title: 'Orders by city', children: [
                    if ((d['cityStats'] as List).isEmpty)
                      const Text('No orders yet.'),
                    for (final r in d['cityStats'] as List)
                      ListTile(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        title: Text(
                            '${r['name']}${r['listed'] == true ? '' : ' · default fees'}'),
                        trailing: Text('${r['recent']} in 30 days · ${r['open']} open',
                            style: t.bodySmall),
                      ),
                  ]),
                ]);
          },
        ),
      );
}
