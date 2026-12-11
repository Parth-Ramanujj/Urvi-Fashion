import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:image/image.dart' as img;
import 'package:image_picker/image_picker.dart';
import 'package:share_plus/share_plus.dart';

import '../api.dart';
import '../widgets.dart';

// Shared bits for the admin screens.

bool _acting = false;

/// Runs an admin action; shows the server's error (or [success]) as a toast. True when it worked.
/// While one action is running, further taps are ignored (no double submits).
Future<bool> act(BuildContext context, Future<dynamic> Function() call,
    [String? success]) async {
  if (_acting) return false;
  _acting = true;
  try {
    await call();
    if (success != null && context.mounted) toast(context, success);
    return true;
  } catch (e) {
    if (context.mounted) toast(context, '$e');
    return false;
  } finally {
    _acting = false;
  }
}

/// Downloads a website CSV export (same login cookie, not cached) and opens the share sheet to save or send it.
Future<bool> shareCsv(BuildContext context, String path, String name) =>
    act(context, () async {
      final file = '$name-${DateTime.now().toIso8601String().substring(0, 10)}.csv';
      final bytes = Uint8List.fromList(await Api.download(path));
      await SharePlus.instance.share(ShareParams(
          files: [XFile.fromData(bytes, mimeType: 'text/csv', name: file)],
          fileNameOverrides: [file]));
    });

/// Picked phone photo → data URL the admin API turns back into an uploaded file.
Future<String> dataUrl(XFile f) async {
  final ext = f.path.toLowerCase().endsWith('.png')
      ? 'png'
      : (f.path.toLowerCase().endsWith('.webp') ? 'webp' : 'jpeg');
  return 'data:image/$ext;base64,${base64Encode(await f.readAsBytes())}';
}

/// Instagram's API accepts only JPEG, so post photos (PNG/WEBP picks, drawn promo images) are re-encoded first.
Future<String> jpegDataUrl(String url) async {
  final m = RegExp(r'^data:image/([a-z]+);base64,(.+)$').firstMatch(url);
  if (m == null || m.group(1) == 'jpeg') return url;
  final jpg = await compute(_toJpeg, base64Decode(m.group(2)!));
  return jpg == null ? url : 'data:image/jpeg;base64,${base64Encode(jpg)}';
}

Uint8List? _toJpeg(Uint8List bytes) {
  final i = img.decodeImage(bytes);
  if (i == null) return null;
  // JPEG has no transparency: put see-through parts on white instead of black.
  final flat = img.Image(width: i.width, height: i.height)..clear(img.ColorRgb8(255, 255, 255));
  return img.encodeJpg(img.compositeImage(flat, i), quality: 90);
}

Future<List<XFile>> pickPhotos({int max = 8}) async =>
    (await ImagePicker().pickMultiImage(
            maxWidth: 1600, imageQuality: 85, limit: max < 2 ? 2 : max))
        .take(max)
        .toList();

Future<XFile?> pickPhoto() => ImagePicker()
    .pickImage(source: ImageSource.gallery, maxWidth: 1600, imageQuality: 85);

/// One-field prompt. Returns null if cancelled.
Future<String?> askText(BuildContext context, String title,
    {String label = '',
    String initial = '',
    bool number = false,
    int lines = 1}) {
  final c = TextEditingController(text: initial);
  return showDialog<String>(
    context: context,
    builder: (d) => AlertDialog(
      title: Text(title),
      content: TextField(
        controller: c,
        autofocus: true,
        maxLines: lines,
        keyboardType:
            number ? const TextInputType.numberWithOptions(signed: true) : null,
        decoration: InputDecoration(labelText: label),
      ),
      actions: [
        TextButton(
            onPressed: () => Navigator.pop(d), child: const Text('Cancel')),
        FilledButton(
            onPressed: () => Navigator.pop(d, c.text.trim()),
            child: const Text('Save')),
      ],
    ),
  );
}

Future<bool> confirm(BuildContext context, String title,
        [String? body, String ok = 'Yes']) async =>
    await showDialog<bool>(
      context: context,
      builder: (d) => AlertDialog(
        title: Text(title),
        content: body == null ? null : Text(body),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(d, false),
              child: const Text('Cancel')),
          FilledButton(
              onPressed: () => Navigator.pop(d, true), child: Text(ok)),
        ],
      ),
    ) ==
    true;

/// Compact labelled text field used in admin forms.
class AdminField extends StatelessWidget {
  final TextEditingController controller;
  final String label;
  final bool number;
  final int lines;
  final String? help;
  const AdminField(this.controller, this.label,
      {super.key, this.number = false, this.lines = 1, this.help});
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TextField(
          controller: controller,
          maxLines: lines,
          minLines: lines > 1 ? 2 : 1,
          keyboardType: number
              ? TextInputType.number
              : (lines > 1 ? TextInputType.multiline : null),
          decoration: InputDecoration(
              labelText: label, helperText: help, helperMaxLines: 2),
        ),
      );
}

/// Brand-friendly colour swatches + hex field.
class ColorPick extends StatelessWidget {
  final String value;
  final ValueChanged<String> onChanged;
  const ColorPick({super.key, required this.value, required this.onChanged});
  static const swatches = [
    '#f45d17',
    '#e11d48',
    '#db2777',
    '#9333ea',
    '#7c3aed',
    '#4f46e5',
    '#2563eb',
    '#0891b2',
    '#0d9488',
    '#16a34a',
    '#65a30d',
    '#ca8a04',
    '#d97706',
    '#78716c',
    '#18181b',
    '#ffffff',
    '#f4f1ec',
    '#fde2e4',
    '#e0f2fe',
    '#ecfccb',
  ];
  @override
  Widget build(BuildContext context) =>
      Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final s in swatches)
            GestureDetector(
              onTap: () => onChanged(s),
              child: Container(
                width: 32,
                height: 32,
                decoration: BoxDecoration(
                  color: hexColorOf(s),
                  shape: BoxShape.circle,
                  border: Border.all(
                      color: s.toLowerCase() == value.toLowerCase()
                          ? Theme.of(context).colorScheme.onSurface
                          : Colors.black12,
                      width: s.toLowerCase() == value.toLowerCase() ? 3 : 1),
                ),
              ),
            ),
        ]),
        const SizedBox(height: 8),
        TextFormField(
          key: ValueKey(value),
          initialValue: value,
          decoration: InputDecoration(
              labelText: 'Hex colour',
              prefixIcon: Icon(Icons.circle, color: hexColorOf(value))),
          onFieldSubmitted: onChanged,
          onChanged: (v) {
            if (RegExp(r'^#[0-9a-fA-F]{6}$').hasMatch(v)) onChanged(v);
          },
        ),
      ]);
}

Color hexColorOf(String h) => RegExp(r'^#[0-9a-fA-F]{6}$').hasMatch(h)
    ? Color(int.parse(h.substring(1), radix: 16) | 0xFF000000)
    : Colors.grey;

/// Big number tile on the dashboard.
class Kpi extends StatelessWidget {
  final String label, value;
  final String? sub;
  final IconData icon;
  final Color? color;
  const Kpi(this.icon, this.label, this.value,
      {super.key, this.sub, this.color});
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 20, color: color ?? cs.primary),
          const SizedBox(height: 8),
          Text(value,
              style: t.titleLarge?.copyWith(
                  fontFamily: t.bodyMedium?.fontFamily,
                  fontWeight: FontWeight.w800),
              maxLines: 1,
              overflow: TextOverflow.ellipsis),
          Text(label,
              style: t.labelMedium?.copyWith(color: cs.onSurfaceVariant)),
          if (sub != null)
            Text(sub!,
                style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant)),
        ]),
      ),
    );
  }
}
