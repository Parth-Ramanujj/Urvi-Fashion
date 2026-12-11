part of 'crm.dart';

IconData _platformIcon(String? p) => p == 'facebook'
    ? Icons.thumb_up_outlined
    : p == 'instagram'
        ? Icons.camera_alt_outlined
        : Icons.send_outlined;

Color _postColor(String? s) => switch (s) {
      'published' => _green,
      'failed' => _red,
      'scheduled' || 'publishing' => _amber,
      _ => _grey,
    };

/// Connected Instagram/Facebook accounts, keyword auto-reply rules and the AI content studio / scheduled posts.
class _Social extends StatelessWidget {
  final dynamic d;
  final VoidCallback reload;
  const _Social(this.d, this.reload);

  /// New rule when [r] is null, otherwise edits it (same id).
  Future<void> _ruleForm(BuildContext context, [Map? r]) async {
    r ??= const {};
    var platform = _s(r['platform'] ?? 'instagram'),
        appliesTo = _s(r['appliesTo'] ?? 'both'),
        matchType = _s(r['matchType'] ?? 'contains');
    var autoLike = r['autoLike'] ?? true, autoDm = r['autoDm'] ?? true;
    final name = TextEditingController(text: _s(r['name'])),
        keywords = TextEditingController(
            text: r.isEmpty ? 'price, cost, how much, link' : _l(r['keywords']).join(', ')),
        reply = TextEditingController(
            text: r.isEmpty
                ? "Hi {username}! We've sent you the details in DM ✨"
                : _l(r['replyTemplates']).join('\n')),
        dm = TextEditingController(
            text: r.isEmpty ? 'Hi {username}! Here is the link: {{link}}' : _s(r['autoDmTemplate']));
    List<String> split(String s, Pattern p) =>
        s.split(p).map((k) => k.trim()).where((k) => k.isNotEmpty).toList();
    if (!await _sheet(
            context,
            r.isEmpty ? 'New auto-reply rule' : 'Edit auto-reply rule',
            r.isEmpty ? 'Create rule' : 'Save rule',
            (set) => [
                  AdminField(name, 'Name (e.g. Price question)'),
                  _drop('Platform', platform,
                      const {'all': 'Instagram & Facebook', 'instagram': 'Instagram', 'facebook': 'Facebook'},
                      (v) => set(() => platform = v)),
                  _drop('Applies to', appliesTo,
                      const {'both': 'Comments & DMs', 'comments': 'Comments only', 'dms': 'DMs only'},
                      (v) => set(() => appliesTo = v)),
                  _drop('Match', matchType,
                      const {'contains': 'Contains a keyword', 'exact': 'Exact keyword', 'all': 'Every message'},
                      (v) => set(() => matchType = v)),
                  if (matchType != 'all') AdminField(keywords, 'Keywords (comma separated)'),
                  AdminField(reply, 'Replies (one per line, picked at random)', lines: 3),
                  _check('Also send a DM', autoDm == true, (v) => set(() => autoDm = v)),
                  if (autoDm == true) AdminField(dm, 'DM text', lines: 2),
                  _check('Auto-like comment', autoLike == true, (v) => set(() => autoLike = v)),
                  _empty(context, "Facebook comments only — Instagram's API doesn't allow liking comments."),
                ]) ||
        !context.mounted ||
        name.text.trim().isEmpty) {
      return;
    }
    await _run(
        context,
        'saveSocialRule',
        [
          {
            if (r['id'] != null) 'id': r['id'],
            'name': name.text.trim(),
            'platform': platform,
            'appliesTo': appliesTo,
            'matchType': matchType,
            'keywords': split(keywords.text, ','),
            'replyTemplates': split(reply.text, '\n'),
            'autoLike': autoLike,
            'autoDm': autoDm,
            'autoDmTemplate': dm.text,
            'enabled': r['enabled'] ?? true,
          }
        ],
        reload,
        r.isEmpty ? 'Rule created' : 'Rule saved');
  }

  @override
  Widget build(BuildContext context) {
    final accounts = _l(d['accounts']);
    final rules = _l(d['rules']);
    final posts = _l(d['posts']);
    return _page(reload, [
      Section(title: 'Connected accounts', children: [
        if (accounts.isEmpty) ...[
          _empty(context, 'No Facebook Page or Instagram account connected yet.'),
          FilledButton.tonalIcon(
              onPressed: () => _openTool(context, _tools.last, d, reload),
              icon: const Icon(Icons.link),
              label: const Text('Connect in Settings')),
        ],
        for (final a in accounts)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(_platformIcon(a['platform'])),
            title: Text(a['platform'] == 'instagram'
                ? '@${_s(a['username'] ?? a['accountName'] ?? a['id'])}'
                : _s(a['accountName'] ?? a['id'])),
            subtitle: Text(a['platform'] == 'instagram' ? 'Instagram' : 'Facebook Page'),
            trailing: const Pill('connected', _green),
          ),
      ]),
      Section(title: 'Comments & DM auto-reply', children: [
        _empty(context,
            'Automatically reply to comments (e.g. “price”, “link”) and send a DM with your product link.'),
        Wrap(spacing: 8, children: [
          OutlinedButton(
            onPressed: () => _run(
                context,
                'saveSocialRule',
                [
                  {
                    'name': 'IG Comment Price → Auto DM',
                    'platform': 'instagram',
                    'appliesTo': 'comments',
                    'matchType': 'contains',
                    'keywords': ['price', 'pp', 'rate', 'link', 'details'],
                    'replyTemplates': ['Sent you the price & link in DM! Check your inbox ✨'],
                    'autoLike': false,
                    'autoDm': true,
                    'autoDmTemplate':
                        'Hi {username}! Thanks for commenting ❤️ Here is our collection link: {{link}}',
                    'enabled': true,
                  }
                ],
                reload,
                'Instagram comment auto-reply created'),
            child: const Text('+ IG comment preset'),
          ),
          FilledButton.tonalIcon(
              onPressed: () => _ruleForm(context),
              icon: const Icon(Icons.add),
              label: const Text('New rule')),
        ]),
        if (rules.isEmpty)
          _empty(context, 'No auto-reply rules yet. Tap “+ IG comment preset” to add one.'),
        for (final r in rules)
          ListTile(
            contentPadding: EdgeInsets.zero,
            onTap: () => _ruleForm(context, r),
            leading: Switch(
              value: r['enabled'] != false,
              onChanged: (v) => _run(context, 'toggleSocialRule', [r['id'], v], reload,
                  v ? 'Rule enabled' : 'Rule disabled'),
            ),
            title: Text('${r['name'] ?? r['id']} · ${r['platform'] ?? 'all'}'),
            subtitle: Text(
                '${r['matchType'] == 'all' ? 'every message' : _l(r['keywords']).join(', ')} → ${_l(r['replyTemplates']).isEmpty ? '—' : _l(r['replyTemplates']).first}'
                ' · used ${r['triggerCount'] ?? 0}×',
                maxLines: 2,
                overflow: TextOverflow.ellipsis),
            trailing: IconButton(
              icon: const Icon(Icons.delete_outline),
              onPressed: () async {
                if (await confirm(context, 'Delete this rule?') && context.mounted) {
                  await _run(context, 'removeSocialRule', [r['id']], reload, 'Rule deleted');
                }
              },
            ),
          ),
      ]),
      Section(
        title: 'AI content studio & scheduled posts',
        children: [
          _empty(context,
              'Generate promotional images & captions, then publish now or schedule for later.'),
          FilledButton.icon(
            onPressed: () => Navigator.push(
                context,
                MaterialPageRoute(
                    builder: (_) => _PostForm(_l(d['products']), reload))),
            icon: const Icon(Icons.auto_awesome),
            label: const Text('Create AI / scheduled post'),
          ),
          const SizedBox(height: 8),
          if (posts.isEmpty) _empty(context, 'No scheduled or published posts yet.'),
          for (final p in posts.take(20))
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: Icon(_platformIcon(p['platform'])),
              title: Text(_s(p['caption']).isEmpty ? '(no caption)' : _s(p['caption']),
                  maxLines: 2, overflow: TextOverflow.ellipsis),
              subtitle: Text([
                _s(p['platform'] ?? 'post'),
                if (p['publishedAt'] is num)
                  'published ${fmtDateTime(p['publishedAt'])}'
                else if (p['scheduledAt'] is num)
                  'for ${fmtDateTime(p['scheduledAt'])}',
                if (_s(p['error']).isNotEmpty) _s(p['error']),
              ].join(' · '), maxLines: 3, overflow: TextOverflow.ellipsis),
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                Pill(_s(p['status'] ?? 'draft'), _postColor(p['status'])),
                IconButton(
                  icon: const Icon(Icons.delete_outline),
                  onPressed: () async {
                    if (await confirm(context, 'Delete this post?') && context.mounted) {
                      await _run(context, 'removeSocialPost', [p['id']], reload, 'Post deleted');
                    }
                  },
                ),
              ]),
            ),
        ],
      ),
    ]);
  }
}

/// Post composer with the same offline "AI" caption templates and promo poster as the website.
class _PostForm extends StatefulWidget {
  final List products;
  final VoidCallback reload;
  const _PostForm(this.products, this.reload);
  @override
  State<_PostForm> createState() => _PostFormState();
}

class _PostFormState extends State<_PostForm> {
  String _platform = 'instagram', _tone = 'trendy';
  late String _productId = widget.products.isEmpty ? '' : '${widget.products.first['id']}';
  DateTime? _at;
  bool _now = false, _busy = false;
  final _caption = TextEditingController(), _media = TextEditingController();

  @override
  void dispose() {
    _caption.dispose();
    _media.dispose();
    super.dispose();
  }

  Map? get _product =>
      widget.products.cast<Map?>().firstWhere((p) => '${p?['id']}' == _productId, orElse: () => null);

  int _off(Map? p) {
    if (p == null) return 0;
    final mrp = (p['mrp'] ?? 0) as num, price = (p['price'] ?? 0) as num;
    return mrp > price ? ((mrp - price) / mrp * 100).round() : 0;
  }

  void _generateCaption() {
    final p = _product, off = _off(p);
    final title = p != null ? '${p['name']}' : 'New Arrival Collection';
    final priceLine = p != null ? '₹${p['price']}${off > 0 ? ' ($off% OFF!)' : ''}' : 'Special Launch Offer';
    _caption.text = switch (_tone) {
      'trendy' =>
        '✨ NEW DROP ALERT ✨\n\nUpgrade your wardrobe with $title — now at $priceLine!\n\n💬 Comment "LINK" or "PRICE" below & we\'ll DM you directly!\n\n#NewArrival #FashionIndia #TrendingStyle #ShopNow #OOTD',
      'festive' =>
        '🪔 FESTIVE SPECIAL 🪔\n\nShine bright this season with $title ✨\nSpecial Price: $priceLine\n\nLimited stock! Comment "PRICE" to grab yours before it\'s gone 🛍️\n\n#FestiveWear #EthnicFashion #IndianWear #SaleAlert',
      'gujarati' =>
        '🌟 નવું કલેક્શન આવી ગયું છે! 🌟\n\n$title — માત્ર $priceLine માં!\n\nઓર્ડર કરવા માટે નીચે "PRICE" કોમેન્ટ કરો અથવા DM કરો 📩\n\n#NewCollection #GujaratFashion #ShopLocal #Trending',
      _ => '$title.\nAvailable now for $priceLine.\n\nComment "LINK" for direct checkout.',
    };
    toast(context, 'AI caption generated!');
  }

  /// Draws the 1080×1080 promo poster (same layout as the website's canvas) and returns it as a PNG data URL.
  Future<String> _poster() async {
    final p = _product, off = _off(p);
    final rec = ui.PictureRecorder();
    final c = Canvas(rec);
    c.drawRect(
        const Rect.fromLTWH(0, 0, 1080, 1080),
        Paint()
          ..shader = ui.Gradient.linear(const Offset(0, 0), const Offset(1080, 1080),
              const [Color(0xFF18181B), Color(0xFF3F1D38), Color(0xFF7C2D12)], const [0, 0.5, 1]));
    c.drawRect(const Rect.fromLTWH(70, 70, 940, 940), Paint()..color = const Color(0x14FFFFFF));
    void text(String s, double baseline, double size, Color color, {bool bold = true}) {
      final tp = TextPainter(
        text: TextSpan(
            text: s,
            style: TextStyle(
                fontSize: size, color: color, fontWeight: bold ? FontWeight.bold : FontWeight.normal)),
        textAlign: TextAlign.center,
        textDirection: TextDirection.ltr,
        maxLines: 1,
      )..layout(maxWidth: 1000);
      tp.paint(c, Offset(540 - tp.width / 2, baseline - tp.computeDistanceToActualBaseline(TextBaseline.alphabetic)));
    }

    text(p?['isNew'] == true ? 'NEW ARRIVAL' : 'FEATURED STYLE', 220, 36, const Color(0xFFFBBF24));
    final name = p != null ? '${p['name']}' : 'Our Store';
    text(name.length > 26 ? name.substring(0, 26) : name, 440, 68, Colors.white);
    if (p != null) {
      text('₹${p['price']}', 580, 86, const Color(0xFF34D399));
      if (off > 0) {
        c.drawRect(const Rect.fromLTWH(390, 640, 300, 76), Paint()..color = const Color(0xFFF43F5E));
        text('$off% OFF', 692, 40, Colors.white);
      }
    }
    text("Comment 'PRICE' to get the link in DM!", 880, 34, const Color(0xBFFFFFFF), bold: false);
    final img = await rec.endRecording().toImage(1080, 1080);
    final bytes = await img.toByteData(format: ui.ImageByteFormat.png);
    return 'data:image/png;base64,${base64Encode(bytes!.buffer.asUint8List())}';
  }

  Future<void> _upload(Future<String?> Function() source, String done) async {
    setState(() => _busy = true);
    try {
      final url = await source();
      if (url == null) return;
      final r = await Api.post('admin/uploadPostMedia', [
        {
          'fields': <String, String>{},
          'files': {
            'file': [await jpegDataUrl(url)]
          }
        }
      ]);
      _media.text = _s(r?['url']);
      if (mounted) toast(context, done);
    } catch (e) {
      if (mounted) toast(context, '$e');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _pickTime() async {
    final now = DateTime.now();
    final day = await showDatePicker(
        context: context, firstDate: now, lastDate: now.add(const Duration(days: 365)), initialDate: _at ?? now);
    if (day == null || !mounted) return;
    final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(_at ?? now));
    if (time == null) return;
    setState(() => _at = DateTime(day.year, day.month, day.day, time.hour, time.minute));
  }

  Future<void> _submit() async {
    if (_caption.text.trim().isEmpty) return toast(context, 'Write a caption first');
    if (_platform == 'instagram' && _media.text.trim().isEmpty) {
      return toast(context, 'Instagram needs an image — upload or generate one');
    }
    final ok = await _run(
        context,
        'publishSocialPost',
        [
          {
            'platform': _platform,
            'caption': _caption.text,
            if (_media.text.trim().isNotEmpty) 'mediaUrl': _media.text.trim(),
            if (!_now && _at != null) 'scheduledAt': _at!.toUtc().toIso8601String(),
            'publishNow': _now,
          }
        ],
        widget.reload,
        _now ? 'Published!' : (_at != null ? 'Post scheduled!' : 'Draft saved'));
    if (ok && mounted) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('AI content studio')),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          Section(title: 'AI content & poster generator', children: [
            if (widget.products.isNotEmpty)
              _drop('Product', _productId, {
                for (final p in widget.products) '${p['id']}': '${p['name']} (₹${p['price']})'
              }, (v) => setState(() => _productId = v)),
            _drop(
                'Tone',
                _tone,
                const {
                  'trendy': 'Trendy tone',
                  'festive': 'Festive tone',
                  'gujarati': 'Gujarati tone',
                  'minimal': 'Minimal tone'
                },
                (v) => setState(() => _tone = v)),
            Wrap(spacing: 8, runSpacing: 8, children: [
              FilledButton.tonalIcon(
                  onPressed: _generateCaption,
                  icon: const Icon(Icons.auto_awesome),
                  label: const Text('Generate AI caption')),
              OutlinedButton.icon(
                  onPressed: _busy ? null : () => _upload(_poster, 'AI promo image generated & attached!'),
                  icon: const Icon(Icons.add_photo_alternate_outlined),
                  label: Text(_busy ? 'Working…' : 'Generate AI promo image')),
            ]),
          ]),
          _drop(
              'Platform',
              _platform,
              const {'instagram': 'Instagram (needs an image)', 'facebook': 'Facebook Page'},
              (v) => setState(() => _platform = v)),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: _now,
            onChanged: (v) => setState(() => _now = v),
            title: const Text('Publish immediately'),
            subtitle: const Text('Off: schedule or save as draft'),
          ),
          if (!_now)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.event_outlined),
              title: Text(_at == null ? 'No schedule (save as draft)' : fmtDateTime(_at!.millisecondsSinceEpoch)),
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                if (_at != null)
                  IconButton(onPressed: () => setState(() => _at = null), icon: const Icon(Icons.close)),
                TextButton(onPressed: _pickTime, child: const Text('Schedule')),
              ]),
            ),
          AdminField(_caption, 'Caption', lines: 6),
          AdminField(_media, 'Media URL (or upload / generate above)'),
          Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton.icon(
              onPressed: _busy
                  ? null
                  : () => _upload(() async {
                        final f = await pickPhoto();
                        return f == null ? null : dataUrl(f);
                      }, 'Image uploaded!'),
              icon: const Icon(Icons.upload_outlined),
              label: const Text('Upload photo'),
            ),
          ),
          const SizedBox(height: 16),
          FilledButton(
              onPressed: _busy ? null : _submit,
              child: Text(_now ? 'Publish now' : (_at != null ? 'Schedule post' : 'Save draft'))),
        ]),
      );
}
