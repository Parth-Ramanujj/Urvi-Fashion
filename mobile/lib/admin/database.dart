import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';

import '../api.dart';
import '../widgets.dart';
import 'common.dart';

// Mirrors the website's Admin → Database (app/admin/database/data.ts).

const _red = Color(0xFFDC2626), _amber = Color(0xFFD97706), _green = Color(0xFF15803D);

String _size(dynamic b) => (b as num) > 1048576
    ? '${(b / 1048576).toStringAsFixed(1)} MB'
    : '${(b / 1024).round().clamp(1, 1 << 30)} KB';

/// Fetches the website's /admin/backup (same login cookie) and hands the JSON file to the share sheet,
/// so it can be saved to Files/Drive. Not Api.get: that would cache the whole store (with secrets) on the phone.
Future<void> _backup(BuildContext context) async {
  if (!await confirm(
      context,
      'Download full backup?',
      'It contains password hashes and the login secret. Keep the file private.',
      'Download')) return;
  if (!context.mounted) return;
  await act(context, () async {
    final bytes = Uint8List.fromList(await Api.download('/admin/backup'));
    final name =
        'store-backup-${DateTime.now().toIso8601String().substring(0, 10)}.json';
    await SharePlus.instance.share(ShareParams(
        files: [XFile.fromData(bytes, mimeType: 'application/json', name: name)],
        fileNameOverrides: [name]));
  });
}

class AdminDatabase extends StatefulWidget {
  const AdminDatabase({super.key});
  @override
  State<AdminDatabase> createState() => _AdminDatabaseState();
}

class _AdminDatabaseState extends State<AdminDatabase> {
  late Future<dynamic> _f = Api.get('admin/database');
  void _reload() => setState(() { _f = Api.get('admin/database'); });

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Database'), actions: [
          IconButton(onPressed: _reload, icon: const Icon(Icons.refresh))
        ]),
        body: RefreshIndicator(
          onRefresh: () async => _reload(),
          child: Loader(
            future: _f,
            onRetry: _reload,
            builder: (d) => ListView(
                padding: const EdgeInsets.all(16),
                children: d['mode'] == 'file' ? _file(d) : _pg(d)),
          ),
        ),
      );

  Widget get _backupButton => FilledButton.icon(
      onPressed: () => _backup(context),
      icon: const Icon(Icons.download),
      label: const Text('Download full backup (JSON)'));

  Widget _warn(String text) => Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
            color: _amber.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(14)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Icon(Icons.warning_amber_rounded, color: _amber),
          const SizedBox(width: 8),
          Expanded(child: Text(text)),
        ]),
      );

  Widget _status(bool bad, Color badColor, String title, String sub,
          [IconData ok = Icons.check_circle_outline]) =>
      Card(
        margin: const EdgeInsets.only(bottom: 10),
        child: ListTile(
          leading: Icon(bad ? Icons.warning_amber_rounded : ok,
              color: bad ? badColor : _green),
          title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
          subtitle: Text(sub),
        ),
      );

  Widget _muted(String s) => Text(s,
      style: Theme.of(context)
          .textTheme
          .bodySmall
          ?.copyWith(color: Theme.of(context).colorScheme.onSurfaceVariant));

  List<Widget> _file(dynamic d) => [
        _warn(
            'Running on the JSON file (no DATABASE_URL). Fine for development and demos. Set DATABASE_URL for production; this file is imported automatically on first start.'),
        Section(title: 'Storage', children: [
          _muted(
              '${d['file']} · ${_size(d['bytes'])}${(d['savedAt'] as num) > 0 ? ' · saved ${fmtDateTime(d['savedAt'])}' : ''}'),
          const SizedBox(height: 12),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final e in (d['memory'] as Map).entries)
              Chip(label: Text('${e.key}: ${e.value}')),
          ]),
          const SizedBox(height: 12),
          _backupButton,
        ]),
      ];

  List<Widget> _pg(dynamic d) {
    final orphans = d['orphanTotal'] as num;
    final drift = (d['drift'] as List).join(', ');
    final weak = d['weakCredentials'] == true;
    return [
      _muted(
          '${d['server']} · ${d['database']} on ${d['host']} as ${d['user']} · data version ${d['dataVersion']}'),
      const SizedBox(height: 12),
      if (d['weakSecret'] == true)
        _warn(
            'SESSION_SECRET is missing or using a placeholder. Set a 16+ character random secret in your environment variables before going live.'),
      if (d['demoHints'] == true)
        _warn(
            'Demo login hints are visible on the login page. Turn them off in Admin → Branding → Demo mode before launching.'),
      _status(
          orphans > 0,
          _red,
          orphans > 0 ? '$orphans orphan rows' : 'Relationships intact',
          '${(d['foreignKeys'] as List).length} foreign keys enforced by the database'),
      _status(
          drift.isNotEmpty,
          _amber,
          drift.isNotEmpty ? 'Refreshing from the database' : 'App in sync with the database',
          drift.isNotEmpty
              ? '$drift changed — reload in a few seconds'
              : "Row counts match the app's copy"),
      _status(
          weak,
          _amber,
          weak ? 'Weak database login' : 'Dedicated database user',
          weak
              ? 'Using the superuser or no password: create a dedicated user for production'
              : 'Connected as ${d['user']}',
          Icons.verified_user_outlined),
      Section(title: 'Tables', children: [
        for (final t in d['tables'] as List)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Row(children: [
              Expanded(
                  child: Text('${t['name']}',
                      style: const TextStyle(fontFamily: 'monospace'))),
              Text('${t['rows']} rows',
                  style: const TextStyle(fontWeight: FontWeight.w600)),
              const SizedBox(width: 12),
              SizedBox(
                  width: 64,
                  child: Text(_size(t['bytes']), textAlign: TextAlign.right)),
            ]),
          ),
        const SizedBox(height: 8),
        _muted('Reporting views (query them like tables):'),
        const SizedBox(height: 6),
        Wrap(spacing: 6, runSpacing: 6, children: [
          for (final v in d['views'] as List) Pill('$v', Colors.blueGrey),
        ]),
      ]),
      Section(title: 'Relationships', children: [
        for (final r in d['relations'] as List)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Row(children: [
              Expanded(
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${r['label']}',
                          style: const TextStyle(fontWeight: FontWeight.w700)),
                      Text('${r['table']}.${r['column']} → ${r['ref']}.id',
                          style: const TextStyle(
                              fontFamily: 'monospace', fontSize: 12)),
                    ]),
              ),
              Wrap(spacing: 4, runSpacing: 4, children: [
                r['fk'] == null
                    ? const Pill('no FK', _amber)
                    : const Pill('FK', _green),
                if ((r['orphans'] as num) > 0)
                  Pill('${r['orphans']} orphans', _red),
              ]),
            ]),
          ),
        const SizedBox(height: 6),
        _muted(
            "All relationships are ON DELETE RESTRICT: a customer, product or order that other records point at can't be deleted by accident."),
      ]),
      Section(title: 'Schema migrations', children: [
        for (final m in d['migrations'] as List)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 3),
            child: Row(children: [
              Expanded(child: Text('v${m['version']} ${m['name']}')),
              _muted(fmtDateTime(m['appliedAt'])),
            ]),
          ),
        const SizedBox(height: 6),
        _muted(
            'Applied automatically at startup (one server at a time); new versions upgrade existing databases in place.'),
      ]),
      Section(title: 'Backups', children: [
        Text(
            'Daily (recommended): a database dump of ${d['database']}, plus a copy of the uploads folder.'),
        const SizedBox(height: 8),
        const Text(
            'Quick: the button below downloads everything as JSON. It contains password hashes and the login secret, so keep it private. To restore it, put the file at DATA_DIR/db.json and start the app on an empty database; it is imported automatically.'),
        const SizedBox(height: 12),
        _backupButton,
      ]),
    ];
  }
}
