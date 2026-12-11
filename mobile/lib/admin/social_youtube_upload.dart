part of 'social_youtube.dart';

// Upload (website YouTubeCreate.tsx Upload): checklist, then phone → our server → YouTube in YT_CHUNK pieces,
// so a dropped connection can continue where it stopped. Google tokens stay on the server.

/// lib/yt-core.ts YT_CHUNK (4 MB; YouTube wants multiples of 256 KB).
const _ytChunk = 16 * 256 * 1024;

String _videoType(XFile f) {
  final m = f.mimeType;
  if (m != null && m.startsWith('video/')) return m;
  final ext = f.path.split('.').last.toLowerCase();
  return switch (ext) {
    'mov' => 'video/quicktime',
    'webm' => 'video/webm',
    'mkv' => 'video/x-matroska',
    '3gp' => 'video/3gpp',
    'avi' => 'video/x-msvideo',
    'm4v' => 'video/x-m4v',
    _ => 'video/mp4',
  };
}

/// Same checks as lib/yt-core.ts uploadProblems (the server checks again).
List<String> _uploadProblems(
    {required bool approved, String? kids, String? synthetic, String? paid, required String privacy, DateTime? publishAt, int size = 0, bool hasFile = false}) {
  final p = <String>[];
  if (!approved) p.add('Approve the title and description first (Create tab).');
  if (kids == null) p.add('Answer: is this video made for kids?');
  if (synthetic == null) p.add('Answer: does it use realistic AI-made or altered content?');
  if (paid == null) p.add('Answer: does it include paid promotion?');
  if (publishAt != null) {
    if (privacy != 'private') p.add('A scheduled video must start as private.');
    final now = DateTime.now();
    if (!publishAt.isAfter(now.add(const Duration(minutes: 15)))) {
      p.add('Pick a publish time at least 15 minutes from now.');
    } else if (publishAt.isAfter(now.add(const Duration(days: 180)))) {
      p.add('Pick a publish time within the next 6 months.');
    }
  }
  if (!hasFile) {
    p.add('Choose a video file.');
  } else if (size <= 0 || size > 256 * 1024 * 1024 * 1024) {
    p.add('The video must be under 256 GB.');
  }
  return p;
}

class _UploadTab extends StatefulWidget {
  final Map y;
  final VoidCallback reload;
  final String? itemId;
  final ValueChanged<String> onPick;
  final VoidCallback toPlanner, toCreate;
  const _UploadTab(
      {required this.y,
      required this.reload,
      required this.itemId,
      required this.onPick,
      required this.toPlanner,
      required this.toCreate});
  @override
  State<_UploadTab> createState() => _UploadTabState();
}

// Kept alive so switching to another YouTube tab does not stop a running upload.
class _UploadTabState extends State<_UploadTab> with AutomaticKeepAliveClientMixin {
  @override
  bool get wantKeepAlive => true;

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final y = widget.y, reload = widget.reload, toPlanner = widget.toPlanner, toCreate = widget.toCreate;
    final videos = _videos(y);
    final item = _pickedItem(videos, widget.itemId);
    if (item == null) {
      return _page(reload, [
        _Empty(Icons.cloud_upload_outlined, 'Nothing to upload yet',
            'Plan a long video or Short first, then approve its title in Create. Uploads happen here.',
            action: FilledButton.icon(
                onPressed: toPlanner, icon: const Icon(Icons.calendar_month_outlined), label: const Text('Open Planner'))),
      ]);
    }
    return _page(reload, [
      _VideoPicker(videos: videos, item: item, onPick: widget.onPick),
      if (_m(item['pack'])['video'] != null)
        _Uploaded(key: ValueKey('done${item['id']}'), item: item, reload: reload)
      else
        _Upload(key: ValueKey('up${item['id']}'), item: item, y: y, reload: reload, toCreate: toCreate),
    ]);
  }
}

/// After upload: where it is, and the steps that run once YouTube has the video (thumbnail, playlist, captions).
class _Uploaded extends StatefulWidget {
  final Map item;
  final VoidCallback reload;
  const _Uploaded({super.key, required this.item, required this.reload});
  @override
  State<_Uploaded> createState() => _UploadedState();
}

class _UploadedState extends State<_Uploaded> {
  List notes = const [];

  @override
  Widget build(BuildContext context) {
    final pack = _m(widget.item['pack']), v = _m(pack['video']), a = _m(pack['after']);
    final t = Theme.of(context).textTheme;
    final steps = [
      if (_s(pack['thumbUrl']).isNotEmpty) ('Thumbnail', a['thumb'] == true),
      if (_s(v['playlistId']).isNotEmpty) ('Playlist', a['playlist'] == true),
      if (_s(pack['transcript']).contains('-->')) ('Captions', a['captions'] == true),
    ];
    final left = steps.where((s) => !s.$2).toList();
    final where = v['publishAt'] != null ? 'private, goes public ${fmtDateTime(v['publishAt'])}' : _s(v['privacy']);
    return _Step(
      n: widget.item['type'] == 'long' ? 5 : 4,
      title: 'Upload',
      icon: Icons.cloud_done_outlined,
      done: left.isEmpty,
      children: [
        _Note('On YouTube as $where · uploaded ${_ago(v['at'])} by ${_s(v['by'])}.', tone: 'ok'),
        OutlinedButton.icon(
            onPressed: () => openUrl(context, 'https://studio.youtube.com/video/${v['id']}/edit'),
            icon: const Icon(Icons.open_in_new, size: 18),
            label: const Text('Open in YouTube Studio')),
        if (steps.isNotEmpty) ...[
          const SizedBox(height: 12),
          Text('After upload', style: t.labelLarge),
          for (final (name, done) in steps)
            ListTile(
              contentPadding: EdgeInsets.zero,
              dense: true,
              leading: Icon(done ? Icons.check_circle : Icons.radio_button_unchecked, color: done ? _green : _grey),
              title: Text(name),
            ),
        ],
        for (final n in notes) _Note(_s(n), tone: 'warn'),
        if (left.isNotEmpty)
          FilledButton.icon(
            onPressed: () => _run(context, 'finishYtUpload', [widget.item['id']], widget.reload,
                ok: 'Finished',
                then: (d) => setState(() => notes = _l(_m(d)['notes']))),
            icon: const Icon(Icons.done_all),
            label: Text('Finish: ${left.map((s) => s.$1.toLowerCase()).join(', ')}'),
          ),
      ],
    );
  }
}

class _Upload extends StatefulWidget {
  final Map item, y;
  final VoidCallback reload, toCreate;
  const _Upload({super.key, required this.item, required this.y, required this.reload, required this.toCreate});
  @override
  State<_Upload> createState() => _UploadState();
}

class _UploadState extends State<_Upload> with AutomaticKeepAliveClientMixin {
  XFile? file;
  int size = 0;
  late String? kids = switch (widget.y['madeForKids']) { 'yes' => 'yes', 'no' => 'no', _ => null };
  String? synthetic, paid;
  String privacy = 'private';
  DateTime? publishAt;
  bool notify = true;
  List? playlists;
  String playlistId = '';
  int? sent;
  String error = '';
  bool stop = false, starting = false;

  bool get busy => (sent != null || starting) && error.isEmpty;

  // Keep the form (and a running upload) when scrolled away.
  @override
  bool get wantKeepAlive => true;

  Future<void> _pick() async {
    final f = await ImagePicker().pickVideo(source: ImageSource.gallery);
    if (f == null) return;
    final n = await File(f.path).length();
    setState(() {
      file = f;
      size = n;
      error = '';
      sent = null;
    });
  }

  Future<void> _schedule() async {
    final now = DateTime.now();
    final d = await showDatePicker(
        context: context,
        initialDate: publishAt ?? now.add(const Duration(days: 1)),
        firstDate: now,
        lastDate: now.add(const Duration(days: 180)));
    if (d == null || !mounted) return;
    final tm = await showTimePicker(context: context, initialTime: const TimeOfDay(hour: 18, minute: 0));
    if (tm == null) return;
    setState(() => publishAt = DateTime(d.year, d.month, d.day, tm.hour, tm.minute));
  }

  Future<void> _upload() async {
    final live = widget.y['mode'] == 'live';
    final what = privacy == 'public' && publishAt == null
        ? 'It goes PUBLIC on your channel as soon as YouTube finishes processing.'
        : publishAt != null
            ? 'It stays private and goes public on ${fmtDateTime(publishAt!.millisecondsSinceEpoch)}.'
            : 'It stays $privacy until you change it in YouTube Studio.';
    if (error.isEmpty &&
        !await confirm(
            context,
            live ? 'Upload to YouTube?' : 'Practice upload?',
            live
                ? '“${_s(_m(_m(widget.item['pack'])['final'])['title'])}” (${_mb(size)}). $what\n\nKeep the app open while it uploads.'
                : 'Practice mode: this only writes the upload in the activity log. Nothing is sent to YouTube.',
            live ? 'Upload' : 'Continue')) {
      return;
    }
    if (!mounted) return;
    setState(() {
      error = '';
      stop = false;
      starting = true;
    });
    RandomAccessFile? raf;
    try {
      // Starts (or, after a cut-off, resumes) the YouTube session on the server.
      final r = _m(await Api.post('admin/startYtUpload', [
        {
          'id': widget.item['id'],
          'size': size,
          'type': _videoType(file!),
          'privacy': privacy,
          if (publishAt != null) 'publishAt': publishAt!.toUtc().toIso8601String(),
          'madeForKids': kids,
          'synthetic': synthetic,
          'paidPromotion': paid,
          'notify': notify,
          if (playlistId.isNotEmpty) 'playlistId': playlistId,
        }
      ]));
      if (r['dryRun'] == true) {
        if (mounted) toast(context, 'Practice mode: the upload was written in the activity log. Nothing was sent to YouTube.');
        widget.reload();
        return;
      }
      var next = _i(r['next']);
      raf = await File(file!.path).open();
      setState(() => starting = false);
      while (!stop && mounted) {
        setState(() => sent = next);
        await raf.setPosition(next);
        final piece = await raf.read(next + _ytChunk > size ? size - next : _ytChunk);
        final j = await Api.postBytes('/api/integrations/youtube/upload?start=$next', piece);
        if (j['videoId'] != null) {
          if (mounted) {
            setState(() {
              sent = null;
              file = null;
            });
            toast(context, 'Uploaded to YouTube');
          }
          widget.reload();
          return;
        }
        next = _i(j['next']);
      }
      // Paused: the server keeps the session, so "Continue upload" carries on from here.
      if (mounted) setState(() => sent = null);
      widget.reload();
    } catch (e) {
      if (mounted) {
        setState(() {
          error = '$e';
          sent ??= 0;
        });
      }
    } finally {
      await raf?.close();
      if (mounted) setState(() => starting = false);
    }
  }

  Future<void> _cancel() async {
    if (!await confirm(context, 'Forget the unfinished upload?', 'You will need to send the whole file again.',
        'Cancel upload')) {
      return;
    }
    if (!mounted) return;
    await _run(context, 'cancelYtUpload', [], widget.reload,
        ok: 'Upload cancelled',
        then: (_) => setState(() {
              error = '';
              sent = null;
            }));
  }

  Widget _yesNo(String label, String hint, String? value, ValueChanged<String> onChanged) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
          border: Border.all(color: value == null ? _amber.withValues(alpha: 0.5) : cs.outlineVariant),
          borderRadius: BorderRadius.circular(12)),
      child: Row(children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, style: t.titleSmall),
            Text(hint, style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant)),
          ]),
        ),
        const SizedBox(width: 8),
        SegmentedButton<String>(
          emptySelectionAllowed: true,
          showSelectedIcon: false,
          segments: const [ButtonSegment(value: 'yes', label: Text('Yes')), ButtonSegment(value: 'no', label: Text('No'))],
          selected: {if (value != null) value},
          onSelectionChanged: busy || sent != null ? null : (v) => v.isEmpty ? null : onChanged(v.first),
        ),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final y = widget.y, item = widget.item;
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final approved = _m(_m(item['pack'])['final']).isNotEmpty;
    final cutOff = _m(y['uploading'])['itemId'] == item['id'] ? _m(y['uploading']) : const {};
    final canUpload = y['canUpload'] == true;
    final mode = _s(y['mode']);
    final problems = _uploadProblems(
        approved: approved,
        kids: kids,
        synthetic: synthetic,
        paid: paid,
        privacy: privacy,
        publishAt: publishAt,
        size: size,
        hasFile: file != null);
    final locked = busy || (sent != null && error.isEmpty);
    return _Step(
      n: item['type'] == 'long' ? 5 : 4,
      title: 'Upload',
      icon: Icons.cloud_upload_outlined,
      done: false,
      children: [
        if (!canUpload)
          _Note('Allow "Upload videos" for this channel first.', tone: 'warn', action: _allow(context, 'upload')),
        if (mode != 'live')
          _Note(mode == 'paused'
              ? 'YouTube is paused: uploads are blocked. Change the mode at the top.'
              : 'Practice mode: pressing Upload only writes it in the activity log. Switch to Live (top) to really upload.'),
        if (!approved)
          _Note('Approve the title and description in Create first.',
              tone: 'warn', action: TextButton(onPressed: widget.toCreate, child: const Text('Create'))),
        if (cutOff.isNotEmpty && file == null)
          _Note(
              'An upload of ${_mb(_i(cutOff['size']))} was cut off ${_ago(cutOff['at'])}. Pick the same video and press Continue to carry on from where it stopped.',
              tone: 'warn'),
        // 1. File
        Card(
          elevation: 0,
          margin: const EdgeInsets.only(bottom: 12),
          color: cs.surfaceContainerHighest.withValues(alpha: 0.5),
          child: ListTile(
            leading: Icon(file == null ? Icons.video_library_outlined : Icons.movie_outlined, color: cs.primary),
            title: Text(file == null ? 'Choose the video' : file!.name, maxLines: 1, overflow: TextOverflow.ellipsis),
            subtitle: Text(file == null ? 'From your phone gallery' : '${_mb(size)} · ${_videoType(file!)}'),
            trailing: TextButton(onPressed: locked ? null : _pick, child: Text(file == null ? 'Choose' : 'Change')),
            onTap: locked ? null : _pick,
          ),
        ),
        if (cutOff.isNotEmpty && file != null && _i(cutOff['size']) != size)
          const _Note('This file is a different size from the one that was cut off, so it will start from the beginning.',
              tone: 'warn'),
        // 2. Required questions (never guessed)
        _yesNo('Made for kids?', 'Made mainly for children? This is the law (COPPA).', kids, (v) => setState(() => kids = v)),
        _yesNo('Realistic AI content?', 'AI-made or altered people, places or events that look real.', synthetic,
            (v) => setState(() => synthetic = v)),
        _yesNo('Paid promotion?', 'Did someone pay or give free products to be shown?', paid,
            (v) => setState(() => paid = v)),
        // 3. Visibility
        DropdownButtonFormField<String>(
          key: ValueKey('privacy$privacy'),
          initialValue: privacy,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Who can see it'),
          items: const [
            DropdownMenuItem(value: 'private', child: Text('Private (only you)')),
            DropdownMenuItem(value: 'unlisted', child: Text('Unlisted (anyone with the link)')),
            DropdownMenuItem(value: 'public', child: Text('Public now')),
          ],
          onChanged: locked
              ? null
              : (v) => setState(() {
                    privacy = v ?? 'private';
                    if (privacy != 'private') publishAt = null;
                  }),
        ),
        ListTile(
          contentPadding: EdgeInsets.zero,
          enabled: privacy == 'private' && !locked,
          leading: const Icon(Icons.schedule),
          title: Text(publishAt == null ? 'Publish later (optional)' : 'Goes public ${fmtDateTime(publishAt!.millisecondsSinceEpoch)}'),
          subtitle: Text(privacy == 'private' ? 'Stays private until then' : 'Only for private videos'),
          trailing: publishAt == null
              ? const Icon(Icons.chevron_right)
              : IconButton(tooltip: 'Clear', onPressed: () => setState(() => publishAt = null), icon: const Icon(Icons.close)),
          onTap: _schedule,
        ),
        if (playlists == null)
          ListTile(
            contentPadding: EdgeInsets.zero,
            enabled: !locked,
            leading: const Icon(Icons.playlist_add),
            title: const Text('Add to a playlist (optional)'),
            trailing: const Text('Load'),
            onTap: () => _run(context, 'loadYtPlaylists', [], widget.reload,
                refresh: false, then: (d) => setState(() => playlists = _l(_m(d)['playlists']))),
          )
        else
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: DropdownButtonFormField<String>(
              initialValue: playlistId,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Playlist', prefixIcon: Icon(Icons.playlist_play)),
              items: [
                const DropdownMenuItem(value: '', child: Text('None')),
                for (final p in playlists!.map(_m))
                  DropdownMenuItem(value: _s(p['id']), child: Text(_s(p['title']), overflow: TextOverflow.ellipsis)),
              ],
              onChanged: locked ? null : (v) => setState(() => playlistId = v ?? ''),
            ),
          ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          value: notify,
          onChanged: locked ? null : (v) => setState(() => notify = v),
          title: const Text('Tell subscribers when it goes public'),
        ),
        if (problems.isNotEmpty && !locked)
          _Note(problems.map((p) => '• $p').join('\n'), tone: 'warn'),
        if (starting && error.isEmpty)
          const Padding(
            padding: EdgeInsets.only(bottom: 12),
            child: Row(children: [
              SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)),
              SizedBox(width: 10),
              Text('Starting the upload…'),
            ]),
          ),
        if (sent != null && file != null && size > 0) ...[
          ClipRRect(
            borderRadius: BorderRadius.circular(6),
            child: LinearProgressIndicator(
                value: sent! / size, minHeight: 10, color: error.isEmpty ? _ytRed : _amber, backgroundColor: cs.surfaceContainerHighest),
          ),
          const SizedBox(height: 4),
          Text(
              '${(100 * sent! / size).toStringAsFixed(0)}% · ${_mb(sent!)} of ${_mb(size)} sent${error.isEmpty ? ' · keep the app open' : ''}',
              style: t.labelSmall),
          const SizedBox(height: 12),
        ],
        if (error.isNotEmpty) _Note(error, tone: 'error'),
        Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
          FilledButton.icon(
            style: FilledButton.styleFrom(backgroundColor: _ytRed, foregroundColor: Colors.white),
            onPressed: busy || problems.isNotEmpty || !canUpload || mode == 'paused' ? null : _upload,
            icon: Icon(error.isNotEmpty ? Icons.play_arrow : Icons.cloud_upload_outlined),
            label: Text(error.isNotEmpty
                ? 'Continue'
                : cutOff.isNotEmpty && file != null
                    ? 'Continue upload'
                    : privacy == 'public' && publishAt == null
                        ? 'Upload and publish'
                        : 'Upload'),
          ),
          if (busy && !starting) OutlinedButton(onPressed: () => setState(() => stop = true), child: const Text('Pause')),
          if ((cutOff.isNotEmpty || error.isNotEmpty) && !busy)
            TextButton(onPressed: _cancel, style: TextButton.styleFrom(foregroundColor: _red), child: const Text('Cancel upload')),
        ]),
        _hint(context,
            'Uploads one video (YouTube allows about 100 a day). Nothing goes public unless you choose Public or a publish time. Pause keeps your place: press Upload again to carry on.'),
      ],
    );
  }
}
