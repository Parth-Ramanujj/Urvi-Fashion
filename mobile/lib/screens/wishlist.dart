import 'package:flutter/material.dart';

import '../state.dart';
import '../widgets.dart';

class WishlistScreen extends StatelessWidget {
  const WishlistScreen({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Wishlist')),
        body: app.wish.isEmpty
            ? const Center(child: Text('Tap ♡ on any product to save it here'))
            : CustomScrollView(
                slivers: [ProductGrid(app.wish.values.toList())]),
      );
}
