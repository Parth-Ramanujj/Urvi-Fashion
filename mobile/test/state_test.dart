import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:store_app/state.dart';

void main() {
  test('rupee uses Indian grouping', () {
    expect(rupee(999), '₹999');
    expect(rupee(1599), '₹1,599');
    expect(rupee(123456), '₹1,23,456');
    expect(rupee(12345678.4), '₹1,23,45,678');
  });

  test('hexColor parses brand colours and falls back on junk', () {
    expect(hexColor('#f45d17'), const Color(0xFFF45D17));
    expect(hexColor('nope', Colors.red), Colors.red);
    expect(hexColor(null, Colors.blue), Colors.blue);
  });
}
