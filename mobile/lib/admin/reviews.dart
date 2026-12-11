import 'package:flutter/material.dart';

import '../api.dart';
import '../widgets.dart';
import 'common.dart';
import 'products.dart';

/// Product reviews with a star filter; delete spam or abusive ones (website Admin → Reviews).
class AdminReviews extends StatefulWidget {
  const AdminReviews({super.key});
  @override
  State<AdminReviews> createState() => _AdminReviewsState();
}

class _AdminReviewsState extends State<AdminReviews> {
  String stars = '';
  late Future<dynamic> _f = _load();
  Future<dynamic> _load() => Api.get('admin/reviews', {'stars': stars});
  void _reload() => setState(() { _f = _load(); });

  Future<void> _delete(Map r) async {
    if (!await confirm(
            context,
            'Delete this review?',
            '${r['name']}\'s ${r['rating']}★ review will be removed from the product page. This cannot be undone.',
            'Delete') ||
        !mounted) return;
    if (await act(context, () => Api.post('admin/deleteReview', [r['id']]),
        'Review deleted')) _reload();
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Reviews'),
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(52),
          child: SizedBox(
            height: 52,
            child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 12),
                children: [
                  for (final (v, label) in const [
                    ('', 'All'),
                    ('low', '1–2★'),
                    ('5', '5★'),
                    ('4', '4★'),
                    ('3', '3★'),
                  ])
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: Text(label),
                        selected: stars == v,
                        labelStyle: TextStyle(
                            color: stars == v ? cs.surface : cs.onSurface,
                            fontWeight: FontWeight.w600),
                        onSelected: (_) {
                          stars = v;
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
          skeleton: const SkeletonList(),
          builder: (list) {
            final reviews = list as List;
            if (reviews.isEmpty) {
              return ListView(children: [
                const SizedBox(height: 140),
                Icon(Icons.rate_review_outlined, size: 52, color: cs.outline),
                const SizedBox(height: 12),
                Text(stars.isEmpty ? 'No reviews yet' : 'No reviews with this rating',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.bodyLarge),
              ]);
            }
            return ListView.builder(
              padding: const EdgeInsets.all(16),
              itemCount: reviews.length,
              itemBuilder: (_, i) => _ReviewCard(reviews[i],
                  onDelete: () => _delete(reviews[i])),
            );
          },
        ),
      ),
    );
  }
}

class _ReviewCard extends StatelessWidget {
  final Map r;
  final VoidCallback onDelete;
  const _ReviewCard(this.r, {required this.onDelete});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final rating = (r['rating'] as num).toInt();
    final p = r['product'] as Map?;
    final photos = (r['photos'] as List?)?.length ?? 0;
    final low = rating <= 2;
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 12, 4, 12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            for (var i = 1; i <= 5; i++)
              Icon(i <= rating ? Icons.star_rounded : Icons.star_outline_rounded,
                  size: 20,
                  color: i <= rating
                      ? (low ? const Color(0xFFDC2626) : const Color(0xFFF59E0B))
                      : cs.outlineVariant),
            const SizedBox(width: 8),
            Expanded(
                child: Text(fmtDate(r['createdAt']),
                    style: t.labelSmall?.copyWith(color: cs.onSurfaceVariant))),
            IconButton(
                tooltip: 'Delete review',
                onPressed: onDelete,
                icon: Icon(Icons.delete_outline, color: cs.error)),
          ]),
          Padding(
            padding: const EdgeInsets.only(right: 10),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if ('${r['title'] ?? ''}'.isNotEmpty)
                Text('${r['title']}', style: t.titleSmall),
              if ('${r['body'] ?? ''}'.isNotEmpty) ...[
                const SizedBox(height: 2),
                Text('${r['body']}', style: t.bodyMedium),
              ],
              const SizedBox(height: 8),
              Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text('${r['name']}', style: t.labelLarge),
                    if (r['verified'] == true)
                      const Pill('Verified buyer', Color(0xFF15803D)),
                    if (r['size'] != null) Pill('Size ${r['size']}', cs.primary),
                    if (photos > 0)
                      Pill('$photos photo${photos > 1 ? 's' : ''}',
                          const Color(0xFF2563EB)),
                  ]),
              if (p != null) ...[
                const Divider(height: 20),
                InkWell(
                  borderRadius: BorderRadius.circular(8),
                  onTap: () =>
                      push(context, AdminProductEditor(id: '${p['id']}')),
                  child: Row(children: [
                    ClipRRect(
                        borderRadius: BorderRadius.circular(6),
                        child: SizedBox(
                            width: 32, height: 40, child: NetImg(p['image']))),
                    const SizedBox(width: 10),
                    Expanded(
                        child: Text('${p['name']}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: t.bodySmall)),
                    Icon(Icons.chevron_right, color: cs.onSurfaceVariant),
                  ]),
                ),
              ] else ...[
                const SizedBox(height: 6),
                Text('Product deleted',
                    style: t.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
              ],
            ]),
          ),
        ]),
      ),
    );
  }
}
