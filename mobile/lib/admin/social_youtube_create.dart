part of 'social_youtube.dart';

// Create (website YouTubeCreate.tsx): script → chapters → title/description/tags → thumbnail, for one calendar item.

/// Videos you can work on: long videos and Shorts not done yet, plus uploaded ones (their after-upload steps).
List<Map> _videos(Map y) => _l(y['plan'])
    .map(_m)
    .where((p) => p['type'] != 'community' && (p['status'] != 'done' || _m(p['pack'])['video'] != null))
    .toList();

/// The picked item, or the next upcoming one.
Map? _pickedItem(List<Map> videos, String? id) {
  if (videos.isEmpty) return null;
  final today = _ymd(DateTime.now());
  return videos.where((v) => v['id'] == id).firstOrNull ??
      videos.where((v) => _s(v['date']).compareTo(today) >= 0).firstOrNull ??
      videos.first;
}

/// "Which video are you making?" picker shared by Create and Upload.
class _VideoPicker extends StatelessWidget {
  final List<Map> videos;
  final Map item;
  final ValueChanged<String> onPick;
  const _VideoPicker({required this.videos, required this.item, required this.onPick});
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          DropdownButtonFormField<String>(
            key: ValueKey('pick${item['id']}'),
            initialValue: _s(item['id']),
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'Which video are you making?'),
            items: [
              for (final v in videos)
                DropdownMenuItem(
                  value: _s(v['id']),
                  child: Text(
                      '${_dayLabel(_s(v['date']), weekday: false)} · ${v['type'] == 'short' ? 'Short' : 'Long'} · ${_s(v['title'])}',
                      overflow: TextOverflow.ellipsis),
                ),
            ],
            onChanged: (v) => v == null ? null : onPick(v),
          ),
          if (_s(item['idea']).isNotEmpty) ...[
            const SizedBox(height: 8),
            Text('${_s(item['idea'])} · Goal: ${_s(item['goal'])}',
                style: t.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
          ],
        ]),
      ),
    );
  }
}

class _Create extends StatelessWidget {
  final Map y;
  final VoidCallback reload;
  final String? itemId;
  final ValueChanged<String> onPick;
  final VoidCallback toPlanner;
  const _Create(
      {required this.y, required this.reload, required this.itemId, required this.onPick, required this.toPlanner});

  @override
  Widget build(BuildContext context) {
    final videos = _videos(y);
    final item = _pickedItem(videos, itemId);
    if (item == null) {
      return _page(reload, [
        _Empty(Icons.movie_creation_outlined, 'No videos planned yet',
            'Add a long video or Short in the Planner first. Then write its script, title and thumbnail here, step by step.',
            action: FilledButton.icon(
                onPressed: toPlanner, icon: const Icon(Icons.calendar_month_outlined), label: const Text('Open Planner'))),
      ]);
    }
    final pack = _m(item['pack']);
    final long = item['type'] == 'long';
    final ai = y['ai'] == true;
    final id = _s(item['id']);
    return _page(reload, [
      _VideoPicker(videos: videos, item: item, onPick: onPick),
      // Keys: each step starts again from the saved values when another video is picked or the server copy changes.
      _Script(key: ValueKey('script$id${pack['script']}'), item: item, ai: ai, reload: reload),
      if (long)
        _Chapters(key: ValueKey('ch$id${_l(pack['chapters']).join('|')}'), item: item, ai: ai, reload: reload),
      _Seo(
          key: ValueKey('seo$id${_m(pack['seo'])['at']}${jsonEncode(pack['final'])}'),
          item: item,
          ai: ai,
          n: long ? 3 : 2,
          reload: reload),
      _Thumbnail(key: ValueKey('th$id'), item: item, photos: _l(y['photos']), n: long ? 4 : 3, reload: reload),
      _hint(context, 'Next: the Upload tab sends the video with everything approved here.'),
    ]);
  }
}

/// Numbered step card with a done tick.
class _Step extends StatelessWidget {
  final int n;
  final String title;
  final IconData icon;
  final bool done;
  final Widget? action;
  final List<Widget> children;
  const _Step({required this.n, required this.title, required this.icon, required this.done, this.action, required this.children});
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            CircleAvatar(
              radius: 13,
              backgroundColor: done ? _green : cs.surfaceContainerHighest,
              child: done
                  ? const Icon(Icons.check, size: 15, color: Colors.white)
                  : Text('$n', style: t.labelMedium?.copyWith(fontWeight: FontWeight.w800)),
            ),
            const SizedBox(width: 10),
            Icon(icon, size: 20, color: cs.onSurfaceVariant),
            const SizedBox(width: 6),
            Expanded(child: Text(title, style: t.titleMedium)),
          ]),
          if (action != null) Align(alignment: Alignment.centerRight, child: action!),
          const SizedBox(height: 8),
          ...children,
        ]),
      ),
    );
  }
}

Widget _aiButton(BuildContext context, bool ai, bool again, String label, VoidCallback onTap) => ai
    ? TextButton.icon(
        onPressed: onTap, icon: const Icon(Icons.auto_awesome, size: 18), label: Text(again ? 'Write again' : label))
    : _hint(context, 'AI needs ANTHROPIC_API_KEY on the server');

/// Save / Undo row shown only when there are unsaved changes.
Widget _saveBar(BuildContext context, VoidCallback onSave, VoidCallback onUndo, {String label = 'Save'}) => Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Wrap(spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
        FilledButton.icon(onPressed: onSave, icon: const Icon(Icons.save_outlined, size: 18), label: Text(label)),
        TextButton(onPressed: onUndo, child: const Text('Undo')),
        Text('Unsaved changes', style: Theme.of(context).textTheme.labelSmall?.copyWith(color: _amber)),
      ]),
    );

class _Script extends StatefulWidget {
  final Map item;
  final bool ai;
  final VoidCallback reload;
  const _Script({super.key, required this.item, required this.ai, required this.reload});
  @override
  State<_Script> createState() => _ScriptState();
}

class _ScriptState extends State<_Script> {
  late final saved = _s(_m(widget.item['pack'])['script']);
  late final text = TextEditingController(text: saved);
  int minutes = 8;

  @override
  void dispose() {
    text.dispose();
    super.dispose();
  }

  Future<void> _write() async {
    if (text.text.isNotEmpty &&
        !await confirm(context, 'Replace your script?', 'The AI writes a new script in its place.', 'Replace')) {
      return;
    }
    if (!mounted) return;
    await _run(context, 'writeYtScript', [widget.item['id'], minutes], widget.reload, ok: 'Script written');
  }

  @override
  Widget build(BuildContext context) {
    final short = widget.item['type'] == 'short';
    return _Step(
      n: 1,
      title: 'Script',
      icon: Icons.description_outlined,
      done: saved.isNotEmpty,
      action: Wrap(crossAxisAlignment: WrapCrossAlignment.center, children: [
        if (!short && widget.ai)
          PopupMenuButton<int>(
            tooltip: 'Length',
            initialValue: minutes,
            onSelected: (v) => setState(() => minutes = v),
            itemBuilder: (_) => [for (final m in [3, 5, 8, 10, 15, 20, 30]) PopupMenuItem(value: m, child: Text('$m minutes'))],
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                const Icon(Icons.timer_outlined, size: 18),
                Text(' $minutes min'),
                const Icon(Icons.arrow_drop_down),
              ]),
            ),
          ),
        _aiButton(context, widget.ai, saved.isNotEmpty, 'Write with AI', _write),
      ]),
      children: [
        _hint(
            context,
            short
                ? '15–60 seconds: a hook in the first 2 seconds, quick beats, and an ending that loops back to the start.'
                : 'A strong first 15–30 seconds, an outline with times, moments that keep people watching, a call to action and the end screen.'),
        const SizedBox(height: 6),
        TextField(
          controller: text,
          maxLength: 8000,
          maxLines: 14,
          minLines: 4,
          style: const TextStyle(fontFamily: 'monospace', fontSize: 13),
          decoration: const InputDecoration(hintText: 'Write your script here, or let the AI write a first draft.'),
        ),
        ListenableBuilder(
          listenable: text,
          builder: (context, _) => text.text == saved
              ? const SizedBox.shrink()
              : _saveBar(
                  context,
                  () => _run(context, 'saveYtDraft', [
                        widget.item['id'],
                        {'script': text.text}
                      ], widget.reload, ok: 'Script saved'),
                  () => text.text = saved),
        ),
      ],
    );
  }
}

class _Chapters extends StatefulWidget {
  final Map item;
  final bool ai;
  final VoidCallback reload;
  const _Chapters({super.key, required this.item, required this.ai, required this.reload});
  @override
  State<_Chapters> createState() => _ChaptersState();
}

class _ChaptersState extends State<_Chapters> {
  late final pack = _m(widget.item['pack']);
  late final saved = _l(pack['chapters']).join('\n');
  late final transcript = TextEditingController(text: _s(pack['transcript']));
  late final lines = TextEditingController(text: saved);

  @override
  void dispose() {
    transcript.dispose();
    lines.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => _Step(
        n: 2,
        title: 'Chapters',
        icon: Icons.format_list_numbered,
        done: saved.isNotEmpty,
        children: [
          _hint(context,
              "After editing the video, paste its transcript with times: an .srt or .vtt file's text, or YouTube's transcript (lines like 1:20 text). YouTube needs at least 3 chapters, the first at 0:00, each 10 seconds or longer."),
          const SizedBox(height: 6),
          TextField(
            controller: transcript,
            maxLength: 50000,
            maxLines: 6,
            minLines: 3,
            style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
            decoration: const InputDecoration(
                labelText: 'Transcript with times', hintText: '00:00:01,000 --> 00:00:04,000\nHello friends…'),
          ),
          ListenableBuilder(
            listenable: transcript,
            builder: (context, _) => Align(
              alignment: Alignment.centerLeft,
              child: widget.ai
                  ? FilledButton.tonalIcon(
                      onPressed: transcript.text.trim().isEmpty
                          ? null
                          : () => _run(context, 'makeYtChapters', [widget.item['id'], transcript.text], widget.reload,
                              ok: 'Chapters ready'),
                      icon: const Icon(Icons.auto_awesome, size: 18),
                      label: Text(saved.isEmpty ? 'Make chapters with AI' : 'Make again'))
                  : _hint(context, 'AI needs ANTHROPIC_API_KEY on the server — you can type chapters below.'),
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: lines,
            maxLength: 5000,
            maxLines: 12,
            minLines: 3,
            style: const TextStyle(fontFamily: 'monospace', fontSize: 13),
            decoration: const InputDecoration(
                labelText: 'Chapters (one per line)', hintText: '0:00 Intro\n1:10 Fabric close-up\n3:20 Size guide'),
          ),
          ListenableBuilder(
            listenable: lines,
            builder: (context, _) => lines.text == saved
                ? const SizedBox.shrink()
                : _saveBar(
                    context,
                    () => _run(context, 'saveYtDraft', [
                          widget.item['id'],
                          {'chapters': lines.text}
                        ], widget.reload, ok: 'Chapters saved'),
                    () => lines.text = saved),
          ),
        ],
      );
}

/* ---------------- Title, description & tags ---------------- */

const _categories = {'26': 'Howto & Style', '22': 'People & Blogs', '24': 'Entertainment', '27': 'Education'};
const _langs = {'en': 'English', 'hi': 'Hindi', 'gu': 'Gujarati'};
final _clickbait = RegExp(
    r"\b(shocking|you won'?t believe|gone wrong|must watch|100% (?:free|guaranteed)|click here|not clickbait)\b",
    caseSensitive: false);

int _tagsLength(List<String> tags) =>
    tags.fold<int>(0, (n, t) => n + t.length + (t.contains(' ') ? 2 : 0)) + (tags.isEmpty ? 0 : tags.length - 1);

/// Same checks as lib/yt-core.ts seoWarnings.
List<String> _seoWarnings(String title, String description, List<String> tags, String? keyword) {
  final w = <String>[];
  final t = title.trim();
  if (t.isEmpty) w.add('Add a title.');
  if (t.length > 100) {
    w.add('YouTube titles can be 100 characters at most.');
  } else if (t.length > 70) {
    w.add('The title is ${t.length} characters; past 70 it gets cut off in search.');
  }
  final letters = t.replaceAll(RegExp('[^A-Za-z]'), '');
  if (letters.length >= 10 && letters == letters.toUpperCase()) w.add('Avoid writing the title in capital letters.');
  if (_clickbait.hasMatch(t) || _clickbait.hasMatch(description)) {
    w.add('Remove clickbait words; YouTube treats misleading titles as spam.');
  }
  final kw = keyword?.trim().toLowerCase() ?? '';
  if (kw.isNotEmpty && !t.toLowerCase().substring(0, t.length < 45 ? t.length : 45).contains(kw)) {
    w.add('Put the main search words ("$keyword") near the start of the title.');
  }
  final first = description.trim().split('\n').first;
  if (description.trim().length < 100) {
    w.add('Write a longer description: the first two lines show in search.');
  } else if (first.length < 40) {
    w.add('Make the first line of the description say what the video is about.');
  }
  if (description.length > 5000) w.add('Descriptions can be 5000 characters at most.');
  if (RegExp('[<>]').hasMatch(title + description)) w.add('Remove < and > characters; YouTube does not allow them.');
  final hashtags = RegExp(r'(^|\s)#[\p{L}\p{N}_]+', unicode: true).allMatches(description).length;
  if (hashtags > 15) {
    w.add('More than 15 hashtags: YouTube ignores all of them. Use 3 to 5.');
  } else if (hashtags > 5) {
    w.add('Use 3 to 5 hashtags.');
  }
  if (_tagsLength(tags) > 500) w.add("Tags are over YouTube's 500-character limit.");
  return w;
}

class _Seo extends StatefulWidget {
  final Map item;
  final bool ai;
  final int n;
  final VoidCallback reload;
  const _Seo({super.key, required this.item, required this.ai, required this.n, required this.reload});
  @override
  State<_Seo> createState() => _SeoState();
}

class _SeoState extends State<_Seo> {
  late final Map seo = _m(_m(widget.item['pack'])['seo']), fin = _m(_m(widget.item['pack'])['final']);
  late final Map<String, String> init = {
    'title': _s(fin['title'] ?? _l(seo['titles']).firstOrNull ?? widget.item['title']),
    // The approved description already ends with chapters and hashtags; edit only the text part.
    'description': _s(fin['description'] ?? seo['description'])
        .split('\n\nChapters\n')
        .first
        .replaceAll(RegExp(r'\n\n(#[\p{L}\p{N}_]+\s?)+$', unicode: true), ''),
    'tags': _l(fin['tags'] ?? seo['tags']).join(', '),
    'hashtags': _l(seo['hashtags']).join(' '),
    'category': _s(fin['category'] ?? '26'),
    'language': _s(fin['language'] ?? 'en'),
  };
  late final c = {for (final k in ['title', 'description', 'tags', 'hashtags']) k: TextEditingController(text: init[k])};
  late String category = init['category']!, language = init['language']!;

  @override
  void dispose() {
    for (final x in c.values) {
      x.dispose();
    }
    super.dispose();
  }

  Map<String, String> get f => {for (final e in c.entries) e.key: e.value.text, 'category': category, 'language': language};

  void _undo() {
    for (final e in c.entries) {
      e.value.text = init[e.key]!;
    }
    setState(() {
      category = init['category']!;
      language = init['language']!;
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final titles = _l(seo['titles']).map(_s).toList();
    return ListenableBuilder(
      listenable: Listenable.merge(c.values.toList()),
      builder: (context, _) {
        final dirty = jsonEncode(f) != jsonEncode(init);
        final warnings = _seoWarnings(c['title']!.text, c['description']!.text,
            c['tags']!.text.split(',').map((x) => x.trim()).where((x) => x.isNotEmpty).toList(), seo['keyword'] as String?);
        final approved = fin.isNotEmpty && !dirty;
        return _Step(
          n: widget.n,
          title: 'Title, description & tags',
          icon: Icons.title,
          done: approved,
          action: _aiButton(context, widget.ai, seo.isNotEmpty, 'Write with AI',
              () => _run(context, 'writeYtSeo', [widget.item['id']], widget.reload, ok: 'Ideas ready')),
          children: [
            if (titles.length > 1) ...[
              Text('Pick a title', style: t.labelLarge),
              for (final x in titles)
                RadioListTile<String>(
                  contentPadding: EdgeInsets.zero,
                  dense: true,
                  value: x,
                  // ignore: deprecated_member_use
                  groupValue: c['title']!.text,
                  // ignore: deprecated_member_use
                  onChanged: (v) => c['title']!.text = v ?? x,
                  title: Text(x),
                  subtitle: Text('${x.length} characters'),
                ),
              const SizedBox(height: 8),
            ],
            TextField(
              controller: c['title'],
              maxLength: 100,
              decoration: InputDecoration(
                  labelText: 'Title', helperText: '${c['title']!.text.length}/70 shows fully in search'),
            ),
            const SizedBox(height: 4),
            TextField(
              controller: c['description'],
              maxLength: 4000,
              maxLines: 10,
              minLines: 4,
              decoration: const InputDecoration(
                  labelText: 'Description', helperText: 'Chapters and hashtags are added at the end for you'),
            ),
            const SizedBox(height: 4),
            TextField(controller: c['tags'], decoration: const InputDecoration(labelText: 'Tags, separated by commas')),
            const SizedBox(height: 12),
            TextField(
                controller: c['hashtags'],
                decoration: const InputDecoration(labelText: 'Hashtags (3–5)', hintText: '#kidswear #navratri')),
            const SizedBox(height: 12),
            Row(children: [
              Expanded(
                child: DropdownButtonFormField<String>(
                  key: ValueKey('cat$category'),
                  initialValue: _categories.containsKey(category) ? category : '26',
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Category'),
                  items: [for (final e in _categories.entries) DropdownMenuItem(value: e.key, child: Text(e.value))],
                  onChanged: (v) => setState(() => category = v ?? '26'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: DropdownButtonFormField<String>(
                  key: ValueKey('lang$language'),
                  initialValue: _langs.containsKey(language) ? language : 'en',
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Video language'),
                  items: [for (final e in _langs.entries) DropdownMenuItem(value: e.key, child: Text(e.value))],
                  onChanged: (v) => setState(() => language = v ?? 'en'),
                ),
              ),
            ]),
            const SizedBox(height: 12),
            if (warnings.isNotEmpty)
              _Note(warnings.map((w) => '• $w').join('\n'), tone: 'warn')
            else
              const _Note("Looks good for search and follows YouTube's metadata rules.", tone: 'ok'),
            if (titles.length > 1)
              _hint(context,
                  'Not sure which title works best? After upload, use YouTube Studio → Test & compare to try up to 3 options with real viewers.'),
            Wrap(spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
              FilledButton.icon(
                onPressed: c['title']!.text.trim().isEmpty || approved
                    ? null
                    : () => _run(context, 'saveYtFinal', [widget.item['id'], f], widget.reload, ok: 'Approved for upload'),
                icon: const Icon(Icons.check),
                label: const Text('Approve for upload'),
              ),
              if (dirty && fin.isNotEmpty) TextButton(onPressed: _undo, child: const Text('Undo')),
              Text(
                  approved
                      ? 'Approved. It will be used in the upload step.'
                      : dirty
                          ? 'Unsaved changes'
                          : '',
                  style: t.labelSmall?.copyWith(color: approved ? _green : _amber)),
            ]),
          ],
        );
      },
    );
  }
}

/* ---------------- Thumbnail ---------------- */

const double _tw = 1280, _th = 720;

/// Draws the thumbnail in 1280×720 space: photo (cover), dark fade, big outlined words (website canvas maker).
void _paintThumb(Canvas c, ui.Image? img, String text, Color color, bool left) {
  c.drawRect(const Rect.fromLTWH(0, 0, _tw, _th), Paint()..color = const Color(0xFF18181B));
  if (img != null) {
    final s = [_tw / img.width, _th / img.height].reduce((a, b) => a > b ? a : b);
    final w = img.width * s, h = img.height * s;
    c.drawImageRect(img, Rect.fromLTWH(0, 0, img.width.toDouble(), img.height.toDouble()),
        Rect.fromLTWH((_tw - w) / 2, (_th - h) / 2, w, h), Paint()..filterQuality = FilterQuality.high);
  }
  // Dark fade behind the words so they stay readable on any photo.
  c.drawRect(
      const Rect.fromLTWH(0, 0, _tw, _th),
      Paint()
        ..shader = ui.Gradient.linear(Offset(left ? 0 : _tw, 0), Offset(left ? _tw * 0.75 : _tw * 0.25, 0),
            [const Color(0xD9000000), const Color(0x00000000)]));
  TextPainter tp(String s, double size, Paint? stroke, Color fill) => TextPainter(
        text: TextSpan(
            text: s,
            style: TextStyle(
                fontSize: size,
                fontWeight: FontWeight.w900,
                height: 1,
                color: stroke == null ? fill : null,
                foreground: stroke)),
        textDirection: TextDirection.ltr,
      )..layout();
  final words = text.trim().toUpperCase().split(RegExp(r'\s+')).where((w) => w.isNotEmpty);
  final lines = <String>[];
  for (final w in words) {
    if (lines.isNotEmpty && tp('${lines.last} $w', 128, null, Colors.white).width < _tw * 0.52) {
      lines.last = '${lines.last} $w';
    } else {
      lines.add(w);
    }
  }
  final size = lines.length > 3 ? 96.0 : 128.0;
  var yy = (_th - lines.length.clamp(0, 4) * size * 1.05) / 2;
  final stroke = Paint()
    ..style = PaintingStyle.stroke
    ..strokeWidth = 14
    ..strokeJoin = StrokeJoin.round
    ..color = Colors.black;
  for (final (i, l) in lines.take(4).indexed) {
    final fill = tp(l, size, null, i == 0 ? color : Colors.white);
    final x = left ? 64.0 : _tw - 64 - fill.width;
    tp(l, size, stroke, Colors.black).paint(c, Offset(x, yy));
    fill.paint(c, Offset(x, yy));
    yy += size * 1.05;
  }
}

class _ThumbPainter extends CustomPainter {
  final ui.Image? img;
  final String text;
  final Color color;
  final bool left;
  _ThumbPainter(this.img, this.text, this.color, this.left);
  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / _tw);
    _paintThumb(canvas, img, text, color, left);
  }

  @override
  bool shouldRepaint(_ThumbPainter o) => o.img != img || o.text != text || o.color != color || o.left != left;
}

class _Thumbnail extends StatefulWidget {
  final Map item;
  final List photos;
  final int n;
  final VoidCallback reload;
  const _Thumbnail({super.key, required this.item, required this.photos, required this.n, required this.reload});
  @override
  State<_Thumbnail> createState() => _ThumbnailState();
}

class _ThumbnailState extends State<_Thumbnail> {
  late final ideas = _l(_m(_m(widget.item['pack'])['seo'])['thumbs']).map(_m).toList();
  late final text = TextEditingController(text: _s(ideas.firstOrNull?['text']));
  Color color = const Color(0xFFE11D48);
  bool left = true;
  ui.Image? img;
  String? source; // store photo url or 'phone'
  bool loading = false, saving = false;

  static const _swatches = [0xFFE11D48, 0xFFF59E0B, 0xFFFACC15, 0xFF22C55E, 0xFF06B6D4, 0xFFFFFFFF];

  @override
  void dispose() {
    text.dispose();
    super.dispose();
  }

  Future<void> _use(Future<Uint8List> Function() bytes, String src) async {
    setState(() => loading = true);
    try {
      final codec = await ui.instantiateImageCodec(await bytes(), targetWidth: 1600);
      final frame = await codec.getNextFrame();
      if (mounted) {
        setState(() {
          img = frame.image;
          source = src;
        });
      }
    } catch (_) {
      if (mounted) toast(context, 'Could not load that photo. Try another one.');
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  Future<void> _fromPhone() async {
    final f = await pickPhoto();
    if (f != null) await _use(f.readAsBytes, 'phone');
  }

  Future<void> _fromStore(String url) => _use(() async {
        final r = await http.get(Uri.parse(Api.img(url))).timeout(const Duration(seconds: 20));
        if (r.statusCode != 200) throw Exception('HTTP ${r.statusCode}');
        return r.bodyBytes;
      }, url);

  /// 1280×720 PNG; if that is over YouTube's 2 MB thumbnail limit, 960×540 (still above the 640 px minimum).
  Future<String> _png() async {
    for (final scale in [1.0, 0.75, 0.5]) {
      final rec = ui.PictureRecorder();
      final c = Canvas(rec)..scale(scale);
      _paintThumb(c, img, text.text, color, left);
      final out = await rec.endRecording().toImage((_tw * scale).round(), (_th * scale).round());
      final data = await out.toByteData(format: ui.ImageByteFormat.png);
      out.dispose();
      final bytes = data!.buffer.asUint8List();
      if (bytes.length < 1900 * 1024 || scale == 0.5) return 'data:image/png;base64,${base64Encode(bytes)}';
    }
    throw StateError('unreachable');
  }

  Future<void> _save() async {
    setState(() => saving = true);
    try {
      final url = await _png();
      if (!mounted) return;
      await _run(context, 'saveYtThumb', [
        {
          'fields': {'id': widget.item['id']},
          'files': {
            'file': [url]
          }
        }
      ], widget.reload, ok: 'Thumbnail saved for upload');
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final saved = _s(_m(widget.item['pack'])['thumbUrl']);
    // Seed photos are "art:" placeholders drawn by the website, not real images.
    final photos = widget.photos.map(_m).where((p) => !_s(p['url']).startsWith('art:') && _s(p['url']).isNotEmpty).toList();
    return _Step(
      n: widget.n,
      title: 'Thumbnail',
      icon: Icons.image_outlined,
      done: saved.isNotEmpty,
      children: [
        if (ideas.isNotEmpty) ...[
          Text('AI ideas', style: t.labelLarge),
          const SizedBox(height: 6),
          SizedBox(
            height: 92,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: ideas.length,
              separatorBuilder: (_, __) => const SizedBox(width: 8),
              itemBuilder: (_, i) {
                final idea = ideas[i];
                final on = text.text == _s(idea['text']);
                return SizedBox(
                  width: 200,
                  child: OutlinedButton(
                    style: OutlinedButton.styleFrom(
                        alignment: Alignment.topLeft,
                        padding: const EdgeInsets.all(10),
                        side: BorderSide(color: on ? cs.primary : cs.outlineVariant, width: on ? 2 : 1),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
                    onPressed: () => setState(() => text.text = _s(idea['text'])),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(_s(idea['text']), style: t.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis),
                      Text(_s(idea['scene']),
                          style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant),
                          maxLines: 3,
                          overflow: TextOverflow.ellipsis),
                    ]),
                  ),
                );
              },
            ),
          ),
          const SizedBox(height: 12),
        ],
        ClipRRect(
          borderRadius: BorderRadius.circular(12),
          child: AspectRatio(
            aspectRatio: 16 / 9,
            child: Stack(fit: StackFit.expand, children: [
              ListenableBuilder(
                listenable: text,
                builder: (_, __) => CustomPaint(painter: _ThumbPainter(img, text.text, color, left)),
              ),
              if (loading) const Center(child: CircularProgressIndicator()),
            ]),
          ),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: text,
          maxLength: 40,
          onChanged: (_) => setState(() {}),
          decoration: const InputDecoration(labelText: 'Big text (2–4 words)'),
        ),
        Row(children: [
          for (final s in _swatches)
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: InkWell(
                customBorder: const CircleBorder(),
                onTap: () => setState(() => color = Color(s)),
                child: Container(
                  width: 30,
                  height: 30,
                  decoration: BoxDecoration(
                    color: Color(s),
                    shape: BoxShape.circle,
                    border: Border.all(
                        color: color == Color(s) ? cs.onSurface : Colors.black26, width: color == Color(s) ? 3 : 1),
                  ),
                ),
              ),
            ),
          const Spacer(),
          SegmentedButton<bool>(
            showSelectedIcon: false,
            segments: const [
              ButtonSegment(value: true, icon: Icon(Icons.format_align_left), tooltip: 'Text on the left'),
              ButtonSegment(value: false, icon: Icon(Icons.format_align_right), tooltip: 'Text on the right'),
            ],
            selected: {left},
            onSelectionChanged: (v) => setState(() => left = v.first),
          ),
        ]),
        const SizedBox(height: 12),
        Text('Photo', style: t.labelLarge),
        const SizedBox(height: 6),
        SizedBox(
          height: 72,
          child: ListView(scrollDirection: Axis.horizontal, children: [
            InkWell(
              borderRadius: BorderRadius.circular(10),
              onTap: loading ? null : _fromPhone,
              child: Container(
                width: 72,
                decoration: BoxDecoration(
                    border: Border.all(color: source == 'phone' ? cs.primary : cs.outlineVariant, width: source == 'phone' ? 2 : 1),
                    borderRadius: BorderRadius.circular(10)),
                child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                  Icon(Icons.add_photo_alternate_outlined, color: cs.primary),
                  Text('Phone', style: t.labelSmall),
                ]),
              ),
            ),
            for (final p in photos)
              Padding(
                padding: const EdgeInsets.only(left: 8),
                child: Tooltip(
                  message: _s(p['name']),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(10),
                    onTap: loading ? null : () => _fromStore(_s(p['url'])),
                    child: Container(
                      width: 72,
                      clipBehavior: Clip.antiAlias,
                      decoration: BoxDecoration(
                          border: Border.all(
                              color: source == p['url'] ? cs.primary : Colors.transparent, width: 2),
                          borderRadius: BorderRadius.circular(10)),
                      child: NetImg(Api.img(_s(p['url']))),
                    ),
                  ),
                ),
              ),
          ]),
        ),
        const SizedBox(height: 12),
        Wrap(spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
          FilledButton.icon(
            onPressed: saving || text.text.trim().isEmpty ? null : _save,
            icon: saving
                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.save_outlined, size: 18),
            label: Text(saved.isEmpty ? 'Save for upload' : 'Save again'),
          ),
          if (saved.isNotEmpty) Text('Saved', style: t.labelSmall?.copyWith(color: _green)),
        ]),
        _hint(context,
            'Use only your own photos or ones you have the rights to. The words must match what is really in the video (YouTube removes misleading thumbnails).'),
      ],
    );
  }
}
