import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

/// Store URL. Set per client in env.json (see setup.ps1); 10.0.2.2 = the PC from the Android emulator.
const apiBase =
    String.fromEnvironment('API_BASE', defaultValue: 'http://10.0.2.2:3000');

class ApiError implements Exception {
  final String message;
  final bool offline;
  ApiError(this.message, {this.offline = false});
  @override
  String toString() => message;
}

/// Talks to /api/app/*. Every GET is saved on the phone, so the last-seen catalog still opens without internet.
class Api {
  static late SharedPreferences prefs;
  static String? _session;
  static bool offline = false;

  static Future<void> init() async {
    prefs = await SharedPreferences.getInstance();
    _session = prefs.getString('session');
  }

  static bool get signedIn => _session != null;

  static Map<String, String> get _headers => {
        'content-type': 'application/json',
        if (_session != null) 'cookie': 'th_session=$_session',
      };

  /// Store-relative paths (/products/x.webp) become absolute URLs.
  static String img(String? src) => src == null || src.isEmpty
      ? ''
      : (src.startsWith('/') ? '$apiBase$src' : src);

  static void _keepCookie(http.Response r) {
    final m = RegExp(r'th_session=([^;,]*)')
        .firstMatch(r.headers['set-cookie'] ?? '');
    if (m == null) return;
    _session = m.group(1)!.isEmpty ? null : m.group(1);
    _session == null
        ? prefs.remove('session')
        : prefs.setString('session', _session!);
  }

  static dynamic _unwrap(http.Response r) {
    final dynamic body;
    try {
      body = jsonDecode(utf8.decode(r.bodyBytes));
    } on FormatException {
      // An HTML error page (server waking up, 502): not JSON.
      throw ApiError('The store is not responding right now. Try again in a minute.');
    }
    if (body is! Map) throw ApiError('Unexpected server reply');
    if (body['ok'] == false) {
      if (r.statusCode == 401) {
        _session = null;
        prefs.remove('session'); // or the next app start reuses the dead cookie
      }
      throw ApiError('${body['error'] ?? 'Something went wrong'}');
    }
    return body['data'];
  }

  /// Network first; if that fails, the last saved copy (offline mode).
  /// One shared HTTP client: keeps the connection to the store open, so later requests skip the TCP/TLS handshake.
  static final _client = http.Client();
  static final _initial = Expando<Object>();

  static Uri _uri(String fn, Map<String, String>? q) {
    q?.removeWhere((_, v) => v.isEmpty);
    return Uri.parse('$apiBase/api/app/$fn')
        .replace(queryParameters: q == null || q.isEmpty ? null : q);
  }

  /// Last saved copy of a GET, or null. Instant (no network).
  static dynamic cached(String fn, [Map<String, String>? q]) {
    final hit =
        prefs.getString('cache:${_uri(fn, q == null ? null : Map.of(q))}');
    return hit == null ? null : jsonDecode(hit);
  }

  /// The saved copy a [get] future started with (see [Loader]): screens show it immediately, then the fresh data.
  static Object? initialOf(Future<dynamic> f) => _initial[f];

  /// Network first; if that fails, the last saved copy (offline mode).
  static Future<dynamic> get(String fn, [Map<String, String>? q]) {
    final uri = _uri(fn, q);
    final key = 'cache:$uri';
    final hit = prefs.getString(key);
    final f = _fetch(uri, key, hit);
    if (hit != null) _initial[f] = jsonDecode(hit);
    return f;
  }

  static Future<dynamic> _fetch(Uri uri, String key, String? hit) async {
    http.Response r;
    try {
      r = await _client
          .get(uri, headers: _headers)
          .timeout(const Duration(seconds: 12));
    } catch (_) {
      offline = true;
      if (hit != null) return jsonDecode(hit);
      throw ApiError(
          'You are offline. Connect to the internet once to load this page.',
          offline: true);
    }
    // Server down or waking up: show the saved copy, like offline.
    if (r.statusCode >= 500 && hit != null) return jsonDecode(hit);
    offline = false;
    _keepCookie(r);
    final data = _unwrap(r);
    prefs.setString(key, jsonEncode(data));
    return data;
  }

  static final _inFlight = <String, Future<dynamic>>{};

  /// Sends an action. If the exact same request is already on its way (double tap), the same pending result is
  /// returned instead of sending it again, so an order, payment or cancel is never submitted twice.
  static Future<dynamic> post(String fn, [List args = const []]) {
    final body = jsonEncode({'args': args});
    final key = '$fn|$body';
    return _inFlight[key] ??=
        // Block body: `remove` returns this same future, and whenComplete would wait on it forever.
        _send(fn, body).whenComplete(() {
      _inFlight.remove(key);
    });
  }

  static Future<dynamic> _send(String fn, String body) async {
    http.Response r;
    try {
      r = await _client
          .post(Uri.parse('$apiBase/api/app/$fn'),
              headers: _headers, body: body)
          .timeout(const Duration(seconds: 30));
    } on TimeoutException {
      throw ApiError(
          'The server is taking too long. Please check before trying again.',
          offline: true);
    } catch (_) {
      throw ApiError('No internet connection. Please try again.',
          offline: true);
    }
    offline = false;
    _keepCookie(r);
    return _unwrap(r);
  }

  /// Raw bytes of a signed-in site page (e.g. an admin CSV export). Not cached.
  static Future<List<int>> download(String path) async {
    final r = await _client
        .get(Uri.parse('$apiBase$path'), headers: _headers)
        .timeout(const Duration(seconds: 60));
    if (r.statusCode != 200) throw ApiError('Download failed (${r.statusCode})');
    return r.bodyBytes;
  }

  /// Raw bytes POSTed to a signed-in site route (YouTube upload pieces). The route checks that Origin matches its host.
  /// Returns the decoded JSON; a non-2xx reply throws its `error` text.
  static Future<Map> postBytes(String path, List<int> bytes) async {
    http.Response r;
    try {
      r = await _client
          .post(Uri.parse('$apiBase$path'),
              headers: {
                'content-type': 'application/octet-stream',
                'origin': apiBase,
                if (_session != null) 'cookie': 'th_session=$_session',
              },
              body: bytes)
          .timeout(const Duration(minutes: 3));
    } catch (_) {
      throw ApiError('The connection dropped. Press Continue to carry on.',
          offline: true);
    }
    Object? body;
    try {
      body = jsonDecode(utf8.decode(r.bodyBytes));
    } catch (_) {}
    if (body is! Map) throw ApiError('Unexpected server reply (${r.statusCode})');
    if (r.statusCode >= 300) throw ApiError('${body['error'] ?? 'Upload failed'}');
    return body;
  }

  /// On logout: drop every saved page except the public catalog, so the next person on this phone sees nothing
  /// personal (orders, rewards, membership, tickets, deliveries, tracking, admin).
  static final _publicPage = RegExp(r'/api/app/(config|products|product)(\?|$)');
  static Future<void> clearPrivateCache() async {
    for (final k in prefs
        .getKeys()
        .where((k) => k.startsWith('cache:') && !_publicPage.hasMatch(k))
        .toList()) {
      await prefs.remove(k);
    }
    _session = null;
    await prefs.remove('session');
  }
}
