import 'package:flutter/material.dart';

import '../state.dart';
import '../widgets.dart';

class WishlistScreen extends StatefulWidget {
  const WishlistScreen({super.key});
  @override
  State<WishlistScreen> createState() => _WishlistScreenState();
}

class _WishlistScreenState extends State<WishlistScreen> {
  @override
  void initState() {
    super.initState();
    app.refreshWish();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Wishlist')),
        body: app.wish.isEmpty
            ? const Center(child: Text('Tap ♡ on any product to save it here'))
            : CustomScrollView(
                slivers: [ProductGrid(app.wish.values.toList())]),
      );
}
