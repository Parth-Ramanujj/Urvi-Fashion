import 'dart:async';

import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../admin/admin_home.dart';
import '../widgets.dart';
import 'cart.dart';
import 'delivery.dart';
import 'extras.dart';
import 'product.dart';

class AccountScreen extends StatelessWidget {
  const AccountScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final u = app.user, b = app.brand!;
    if (u == null) return const LoginScreen(embedded: true);
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final contact = Map<String, dynamic>.from(b['contact'] ?? {});
    Widget tile(IconData i, String title, Widget screen, [String? sub]) =>
        ListTile(
          leading: Icon(i),
          title: Text(title, style: t.titleSmall),
          subtitle: sub == null ? null : Text(sub),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => push(context, screen),
        );
    return Scaffold(
      appBar: AppBar(title: const Text('Account')),
      body: RefreshIndicator(
        onRefresh: app.refresh,
        child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
            children: [
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Row(children: [
                    CircleAvatar(
                      radius: 28,
                      backgroundColor: cs.primary,
                      child: Text(
                          '${u['name']}'.trim().isEmpty
                              ? '?'
                              : '${u['name']}'.trim()[0].toUpperCase(),
                          style: TextStyle(
                              color: cs.onPrimary,
                              fontSize: 22,
                              fontWeight: FontWeight.w700)),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('${u['name']}', style: t.titleMedium),
                            Text(
                                [u['email'], u['phone']]
                                    .where((x) => x != null && x != '')
                                    .join(' · '),
                                style: t.bodySmall
                                    ?.copyWith(color: cs.onSurfaceVariant)),
                            if (u['member'] != null) ...[
                              const SizedBox(height: 6),
                              Pill('👑 ${u['member']}', const Color(0xFF7C3AED))
                            ],
                          ]),
                    ),
                    IconButton(
                        icon: const Icon(Icons.edit_outlined),
                        onPressed: () => push(context, const ProfileScreen())),
                  ]),
                ),
              ),
              const SizedBox(height: 12),
              if (app.feature('coins'))
              InkWell(
                borderRadius: BorderRadius.circular(14),
                onTap: () => push(context, const RewardsScreen()),
                child: Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(14),
                    gradient: const LinearGradient(
                        colors: [Color(0xFFF59E0B), Color(0xFFF97316)]),
                  ),
                  child: Row(children: [
                    const Text('🪙', style: TextStyle(fontSize: 30)),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('${u['coins']} ${b['coinName'] ?? 'coins'}',
                                style: t.titleLarge
                                    ?.copyWith(color: Colors.white)),
                            const Text(
                                'Worth ₹1 each · tap for rewards & referral',
                                style: TextStyle(
                                    color: Colors.white, fontSize: 12)),
                          ]),
                    ),
                    const Icon(Icons.chevron_right, color: Colors.white),
                  ]),
                ),
              ),
              const SizedBox(height: 12),
              if (u['role'] == 'admin') ...[
                InkWell(
                  borderRadius: BorderRadius.circular(14),
                  onTap: () => push(context, const AdminHome()),
                  child: Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(14),
                        color: cs.onSurface),
                    child: Row(children: [
                      Icon(Icons.admin_panel_settings_outlined,
                          color: cs.surface, size: 30),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('Admin panel',
                                  style: t.titleMedium
                                      ?.copyWith(color: cs.surface)),
                              Text(
                                  'Orders, products, banners, customers, offers',
                                  style: TextStyle(
                                      color: cs.surface.withValues(alpha: 0.7),
                                      fontSize: 12)),
                            ]),
                      ),
                      Icon(Icons.chevron_right, color: cs.surface),
                    ]),
                  ),
                ),
                const SizedBox(height: 12),
              ],
              if (u['role'] == 'delivery')
                Card(
                    child: tile(
                        Icons.local_shipping_outlined,
                        'My deliveries',
                        const DeliveryScreen(),
                        'Assigned orders, pickups and COD')),
              if (u['role'] == 'delivery') const SizedBox(height: 12),
              Card(
                child: Column(children: [
                  tile(Icons.receipt_long_outlined, 'My orders',
                      const OrdersScreen()),
                  tile(Icons.local_shipping_outlined, 'Track an order',
                      const TrackScreen()),
                  tile(Icons.notifications_none, 'Notifications',
                      const NotificationsScreen()),
                  if (app.feature('rewards'))
                    tile(Icons.card_giftcard, 'Rewards & referral',
                        const RewardsScreen()),
                  if (app.config?['membership'] == true)
                    tile(
                        Icons.workspace_premium_outlined,
                        '${b['name']} ${b['membershipName'] ?? 'Plus'} membership',
                        const MembershipScreen()),
                ]),
              ),
              const SizedBox(height: 12),
              Card(
                child: Column(children: [
                  tile(Icons.person_outline, 'Profile & measurements',
                      const ProfileScreen()),
                  tile(Icons.location_on_outlined, 'Addresses',
                      const AddressesScreen()),
                  tile(
                      Icons.lock_outline,
                      u['hasPassword'] == false
                          ? 'Set a password'
                          : 'Change password',
                      const PasswordScreen()),
                  tile(Icons.support_agent, 'Help & support',
                      const SupportScreen()),
                ]),
              ),
              const SizedBox(height: 12),
              const Card(child: PolicyLinks()),
              const SizedBox(height: 12),
              if (contact.values.any((v) => '$v'.isNotEmpty))
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Wrap(spacing: 8, runSpacing: 8, children: [
                      if ('${contact['phone'] ?? ''}'.isNotEmpty)
                        ActionChip(
                            avatar: const Icon(Icons.call, size: 18),
                            label: const Text('Call us'),
                            onPressed: () =>
                                openUrl(context, 'tel:${contact['phone']}')),
                      if ('${contact['whatsapp'] ?? ''}'.isNotEmpty)
                        ActionChip(
                            avatar: const Icon(Icons.chat, size: 18),
                            label: const Text('WhatsApp'),
                            onPressed: () => openUrl(context,
                                'https://wa.me/${'${contact['whatsapp']}'.replaceAll(RegExp(r'\D'), '')}')),
                      if ('${contact['email'] ?? ''}'.isNotEmpty)
                        ActionChip(
                            avatar: const Icon(Icons.mail_outline, size: 18),
                            label: const Text('Email'),
                            onPressed: () =>
                                openUrl(context, 'mailto:${contact['email']}')),
                    ]),
                  ),
                ),
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: () async {
                  final ok = await showDialog<bool>(
                    context: context,
                    builder: (c) => AlertDialog(
                      title: const Text('Log out?'),
                      actions: [
                        TextButton(
                            onPressed: () => Navigator.pop(c, false),
                            child: const Text('Cancel')),
                        FilledButton(
                            onPressed: () => Navigator.pop(c, true),
                            child: const Text('Log out')),
                      ],
                    ),
                  );
                  if (ok == true) app.logout();
                },
                icon: const Icon(Icons.logout),
                label: const Text('Log out'),
              ),
              if (u['role'] == 'customer')
                TextButton.icon(
                  onPressed: () => _deleteAccount(context),
                  icon: const Icon(Icons.delete_outline, color: Colors.red),
                  label: const Text('Delete my account',
                      style: TextStyle(color: Colors.red)),
                ),
            ]),
      ),
    );
  }
}

/// Play Store rule: a customer can delete their account from inside the app (server: deleteAccount).
Future<void> _deleteAccount(BuildContext context) async {
  final ok = await showDialog<bool>(
    context: context,
    builder: (c) => AlertDialog(
      title: const Text('Delete your account?'),
      content: const Text(
          'This removes your name, email, mobile number, addresses, password, coins and saved details, and signs you out for good. Past orders stay only as required for tax and returns.'),
      actions: [
        TextButton(
            onPressed: () => Navigator.pop(c, false),
            child: const Text('Cancel')),
        FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () => Navigator.pop(c, true),
            child: const Text('Delete')),
      ],
    ),
  );
  if (ok != true) return;
  try {
    await Api.post('deleteAccount', [
      {'confirm': 'DELETE'}
    ]);
    await Api.clearPrivateCache();
    await app.refresh();
    if (context.mounted) toast(context, 'Your account has been deleted');
  } on ApiError catch (e) {
    if (context.mounted) toast(context, e.message);
  }
}

/// Log in (email + password or mobile OTP) or sign up (with optional referral code). Pops `true` when signed in.
class LoginScreen extends StatefulWidget {
  final bool embedded;
  const LoginScreen({super.key, this.embedded = false});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  bool signUp = false,
      otp = false,
      busy = false,
      otpSent = false,
      hide = true,
      showRef = false;
  int resendIn = 0;
  Timer? _timer;
  final name = TextEditingController(),
      email = TextEditingController(),
      phone = TextEditingController();
  final password = TextEditingController(),
      code = TextEditingController(),
      ref = TextEditingController();
  final errors = <String, String>{};

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _mode({bool? up, bool? useOtp}) => setState(() {
        signUp = up ?? signUp;
        otp = useOtp ?? otp;
        otpSent = false;
        errors.clear();
      });

  /// Quick checks before calling the server (the server checks everything again).
  bool _valid() {
    errors.clear();
    final ph = phone.text.replaceAll(RegExp(r'\D'), '');
    if (signUp && name.text.trim().length < 2)
      errors['name'] = 'Please enter your name';
    if ((signUp || !otp) &&
        !RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(email.text.trim()))
      errors['email'] = 'Enter a valid email';
    if ((signUp || otp) &&
        !RegExp(r'^[6-9]\d{9}$')
            .hasMatch(ph.length > 10 ? ph.substring(ph.length - 10) : ph))
      errors['phone'] = 'Enter a valid 10-digit mobile number';
    if (!otp && password.text.isEmpty)
      errors['password'] = 'Enter your password';
    if (signUp &&
        (password.text.length < 8 ||
            !RegExp(r'\d').hasMatch(password.text) ||
            !RegExp(r'[a-zA-Z]').hasMatch(password.text))) {
      errors['password'] = '8+ characters with letters and numbers';
    }
    if (otp && otpSent && code.text.trim().length != 6)
      errors['code'] = 'Enter the 6-digit code';
    setState(() {});
    return errors.isEmpty;
  }

  void _startResendTimer() {
    resendIn = 30;
    _timer?.cancel();
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) return t.cancel();
      setState(() => resendIn--);
      if (resendIn <= 0) t.cancel();
    });
  }

  Future<void> _sendOtp() async {
    final r = await Api.post('sendOtp', [phone.text]);
    setState(() => otpSent = true);
    _startResendTimer();
    if (mounted)
      toast(
          context,
          r?['devCode'] != null
              ? 'Test code: ${r['devCode']}'
              : 'Code sent to +91 ${phone.text}');
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    if (!_valid()) return;
    setState(() => busy = true);
    try {
      if (signUp) {
        await Api.post('register', [
          {
            'name': name.text,
            'email': email.text,
            'phone': phone.text,
            'password': password.text,
            'ref': ref.text
          }
        ]);
      } else if (!otp) {
        await Api.post('login', [
          {'email': email.text, 'password': password.text}
        ]);
      } else if (!otpSent) {
        await _sendOtp();
        return;
      } else {
        await Api.post('verifyOtp', [
          {'phone': phone.text, 'code': code.text, 'ref': ref.text}
        ]);
      }
      await app.afterLogin();
      if (!mounted) return;
      toast(
          context,
          signUp
              ? 'Welcome to ${app.brand?['name']}! 🎉'
              : 'Welcome back, ${'${app.user?['name'] ?? ''}'.split(' ').first}!');
      if (!widget.embedded) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) toast(context, '$e');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final b = app.brand!;
    final t = Theme.of(context).textTheme, cs = Theme.of(context).colorScheme;
    final primary = cs.primary;

    Widget field(TextEditingController c, String key, String label,
            {TextInputType? type,
            IconData? icon,
            bool secret = false,
            Iterable<String>? autofill,
            String? prefix,
            TextInputAction action = TextInputAction.next,
            int? maxLength}) =>
        Padding(
          padding: const EdgeInsets.only(bottom: 14),
          child: TextField(
            controller: c,
            keyboardType: type,
            obscureText: secret && hide,
            autofillHints: autofill,
            textInputAction: action,
            maxLength: maxLength,
            onSubmitted:
                action == TextInputAction.done ? (_) => _submit() : null,
            onChanged: (_) => errors.containsKey(key)
                ? setState(() => errors.remove(key))
                : null,
            decoration: InputDecoration(
              labelText: label,
              counterText: '',
              errorText: errors[key],
              prefixIcon: icon == null ? null : Icon(icon),
              prefixText: prefix,
              suffixIcon: secret
                  ? IconButton(
                      tooltip: hide ? 'Show password' : 'Hide password',
                      icon: Icon(hide
                          ? Icons.visibility_outlined
                          : Icons.visibility_off_outlined),
                      onPressed: () => setState(() => hide = !hide))
                  : null,
            ),
          ),
        );

    Widget tab(String label, bool on, VoidCallback tap) => Expanded(
          child: GestureDetector(
            onTap: tap,
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 200),
              padding: const EdgeInsets.symmetric(vertical: 12),
              decoration: BoxDecoration(
                color: on ? cs.surface : Colors.transparent,
                borderRadius: BorderRadius.circular(12),
                boxShadow: on
                    ? [
                        BoxShadow(
                            color: Colors.black.withValues(alpha: 0.08),
                            blurRadius: 8,
                            offset: const Offset(0, 2))
                      ]
                    : null,
              ),
              child: Text(label,
                  textAlign: TextAlign.center,
                  style: t.labelLarge?.copyWith(
                      color: on ? cs.onSurface : cs.onSurfaceVariant)),
            ),
          ),
        );

    final title = signUp
        ? 'Create your account'
        : (otp ? 'Log in with mobile' : 'Welcome back');
    final subtitle = signUp
        ? 'Join to track orders, earn coins and check out faster.'
        : otp
            ? (otpSent
                ? 'Enter the 6-digit code sent to +91 ${phone.text}'
                : "We'll send a one-time code to your mobile.")
            : 'Log in to your ${b['name']} account.';
    final button = busy
        ? null
        : signUp
            ? 'Create account'
            : otp
                ? (otpSent ? 'Verify & continue' : 'Send code')
                : 'Log in';

    return Scaffold(
      appBar: widget.embedded ? null : AppBar(),
      body: SafeArea(
        child: AutofillGroup(
          child: ListView(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
              children: [
                // Brand header
                Container(
                  padding: const EdgeInsets.all(22),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(22),
                    gradient: LinearGradient(
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                      colors: [
                        primary,
                        Color.lerp(primary, Colors.black, 0.35)!
                      ],
                    ),
                  ),
                  child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        (b['logo'] ?? '').isNotEmpty
                            ? Container(
                                height: 68,
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 12, vertical: 8),
                                decoration: BoxDecoration(
                                    color: Colors.white,
                                    borderRadius: BorderRadius.circular(10)),
                                child: NetImg(b['logo'],
                                    fit: BoxFit.contain, background: false),
                              )
                            : Text('${b['name']}',
                                style: t.headlineMedium
                                    ?.copyWith(color: cs.onPrimary)),
                        const SizedBox(height: 8),
                        Text('${b['tagline'] ?? ''}',
                            style: TextStyle(
                                color: cs.onPrimary.withValues(alpha: 0.85))),
                        const SizedBox(height: 16),
                        Wrap(spacing: 8, runSpacing: 8, children: [
                          for (final p in const [
                            ['🚚', 'Track orders'],
                            ['🪙', 'Earn coins'],
                            ['⚡', 'Faster checkout']
                          ])
                            Container(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 10, vertical: 6),
                              decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.18),
                                  borderRadius: BorderRadius.circular(20)),
                              child: Text('${p[0]}  ${p[1]}',
                                  style: TextStyle(
                                      color: cs.onPrimary,
                                      fontSize: 12,
                                      fontWeight: FontWeight.w600)),
                            ),
                        ]),
                      ]),
                ),
                const SizedBox(height: 22),
                // Log in / Sign up switch
                Container(
                  padding: const EdgeInsets.all(4),
                  decoration: BoxDecoration(
                      color: cs.surfaceContainer,
                      borderRadius: BorderRadius.circular(14)),
                  child: Row(children: [
                    tab('Log in', !signUp, () => _mode(up: false)),
                    tab('Sign up', signUp,
                        () => _mode(up: true, useOtp: false)),
                  ]),
                ),
                const SizedBox(height: 22),
                Text(title, style: t.headlineSmall),
                const SizedBox(height: 4),
                Text(subtitle,
                    style: t.bodyMedium?.copyWith(color: cs.onSurfaceVariant)),
                const SizedBox(height: 20),
                if (signUp)
                  field(name, 'name', 'Full name',
                      icon: Icons.person_outline,
                      autofill: const [AutofillHints.name]),
                if (signUp || !otp)
                  field(email, 'email', 'Email',
                      type: TextInputType.emailAddress,
                      icon: Icons.mail_outline,
                      autofill: const [AutofillHints.email]),
                if (signUp || (otp && !otpSent))
                  field(phone, 'phone', 'Mobile number',
                      type: TextInputType.phone,
                      icon: Icons.phone_outlined,
                      prefix: '+91 ',
                      maxLength: 10,
                      autofill: const [AutofillHints.telephoneNumberNational],
                      action:
                          otp ? TextInputAction.done : TextInputAction.next),
                if (!otp)
                  field(password, 'password', 'Password',
                      secret: true,
                      icon: Icons.lock_outline,
                      autofill: [
                        signUp
                            ? AutofillHints.newPassword
                            : AutofillHints.password
                      ],
                      action: signUp && !showRef
                          ? TextInputAction.done
                          : (signUp
                              ? TextInputAction.next
                              : TextInputAction.done)),
                if (otp && otpSent) ...[
                  field(code, 'code', '6-digit code',
                      type: TextInputType.number,
                      icon: Icons.pin_outlined,
                      maxLength: 6,
                      autofill: const [AutofillHints.oneTimeCode],
                      action: TextInputAction.done),
                  Row(children: [
                    TextButton(
                        onPressed: () => setState(() => otpSent = false),
                        child: const Text('Change number')),
                    const Spacer(),
                    TextButton(
                      onPressed: resendIn > 0 || busy
                          ? null
                          : () async {
                              try {
                                await _sendOtp();
                              } catch (e) {
                                if (context.mounted) toast(context, '$e');
                              }
                            },
                      child: Text(resendIn > 0
                          ? 'Resend in ${resendIn}s'
                          : 'Resend code'),
                    ),
                  ]),
                ],
                if (signUp &&
                    password.text.isEmpty &&
                    errors['password'] == null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10, left: 4),
                    child: Text('Use 8+ characters with letters and numbers.',
                        style:
                            t.labelSmall?.copyWith(color: cs.onSurfaceVariant)),
                  ),
                if (!signUp && !otp && app.feature('otp'))
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton(
                        onPressed: () => _mode(useOtp: true),
                        child: const Text('Forgot password? Use OTP')),
                  ),
                if (app.feature('referral') && (signUp || (otp && otpSent)))
                  showRef
                      ? field(ref, 'ref', 'Referral code',
                          icon: Icons.card_giftcard,
                          action: TextInputAction.done)
                      : Align(
                          alignment: Alignment.centerLeft,
                          child: TextButton.icon(
                            onPressed: () => setState(() => showRef = true),
                            icon: const Icon(Icons.card_giftcard, size: 18),
                            label: const Text('Have a referral code?'),
                          ),
                        ),
                const SizedBox(height: 8),
                FilledButton(
                  onPressed: button == null ? null : _submit,
                  child: busy
                      ? SizedBox(
                          width: 22,
                          height: 22,
                          child: CircularProgressIndicator(
                              strokeWidth: 2.5, color: cs.onPrimary))
                      : Text(button!),
                ),
                if (!signUp) ...[
                  const SizedBox(height: 18),
                  Row(children: [
                    const Expanded(child: Divider()),
                    Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                        child: Text('or',
                            style: t.labelMedium
                                ?.copyWith(color: cs.onSurfaceVariant))),
                    const Expanded(child: Divider()),
                  ]),
                  const SizedBox(height: 14),
                  OutlinedButton.icon(
                    onPressed: () => _mode(useOtp: !otp),
                    icon: Icon(otp ? Icons.mail_outline : Icons.sms_outlined),
                    label: Text(otp
                        ? 'Log in with email & password'
                        : 'Log in with mobile OTP'),
                  ),
                ],
                const SizedBox(height: 20),
                Center(
                  child: Text.rich(
                    TextSpan(
                        style:
                            t.bodyMedium?.copyWith(color: cs.onSurfaceVariant),
                        children: [
                          TextSpan(
                              text: signUp
                                  ? 'Already have an account? '
                                  : 'New to ${b['name']}? '),
                          WidgetSpan(
                            alignment: PlaceholderAlignment.middle,
                            child: GestureDetector(
                              onTap: () => _mode(up: !signUp, useOtp: false),
                              child: Text(
                                  signUp ? 'Log in' : 'Create an account',
                                  style: t.bodyMedium?.copyWith(
                                      color: primary,
                                      fontWeight: FontWeight.w700)),
                            ),
                          ),
                        ]),
                  ),
                ),
                const SizedBox(height: 8),
                Center(
                  child: TextButton.icon(
                    onPressed: () => push(context, const TrackScreen()),
                    icon: const Icon(Icons.local_shipping_outlined, size: 18),
                    label: const Text('Track an order without logging in'),
                  ),
                ),
                Wrap(
                  alignment: WrapAlignment.center,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text('By continuing you agree to our',
                        style: t.labelSmall
                            ?.copyWith(color: cs.onSurfaceVariant)),
                    TextButton(
                        onPressed: () => openUrl(context, '$apiBase/terms'),
                        child: const Text('Terms')),
                    Text('&',
                        style: t.labelSmall
                            ?.copyWith(color: cs.onSurfaceVariant)),
                    TextButton(
                        onPressed: () => openUrl(context, '$apiBase/privacy'),
                        child: const Text('Privacy policy')),
                  ],
                ),
              ]),
        ),
      ),
    );
  }
}

class OrdersScreen extends StatefulWidget {
  const OrdersScreen({super.key});
  @override
  State<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends State<OrdersScreen> {
  Future<dynamic> _f = Api.get('orders');
  void _reload() => setState(() { _f = Api.get('orders'); });

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('My orders')),
        body: RefreshIndicator(
          onRefresh: () async => _reload(),
          child: Loader(
            future: _f,
            onRetry: _reload,
            builder: (orders) => (orders as List).isEmpty
                ? ListView(children: const [
                    SizedBox(height: 160),
                    Center(child: Text('No orders yet'))
                  ])
                : ListView.separated(
                    padding: const EdgeInsets.all(16),
                    itemCount: orders.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 10),
                    itemBuilder: (_, i) {
                      final o = orders[i];
                      final items = o['items'] as List;
                      return Card(
                        child: InkWell(
                          borderRadius: BorderRadius.circular(14),
                          onTap: () async {
                            await push(context, OrderDetailScreen(id: o['id']));
                            _reload();
                          },
                          child: Padding(
                            padding: const EdgeInsets.all(12),
                            child: Row(children: [
                              ClipRRect(
                                  borderRadius: BorderRadius.circular(10),
                                  child: SizedBox(
                                      width: 60,
                                      height: 75,
                                      child: NetImg(items.first['image']))),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(children: [
                                        Expanded(
                                            child: Text('${o['ref']}',
                                                style: Theme.of(context)
                                                    .textTheme
                                                    .titleSmall)),
                                        Pill('${o['statusLabel']}',
                                            statusColor(o['status'])),
                                      ]),
                                      const SizedBox(height: 4),
                                      Text(
                                          '${items.length} item${items.length > 1 ? 's' : ''} · ${rupee(o['totals']['total'])}'),
                                      Text('Placed ${fmtDate(o['createdAt'])}',
                                          style: Theme.of(context)
                                              .textTheme
                                              .labelSmall
                                              ?.copyWith(
                                                  color: Theme.of(context)
                                                      .colorScheme
                                                      .onSurfaceVariant)),
                                    ]),
                              ),
                            ]),
                          ),
                        ),
                      );
                    },
                  ),
          ),
        ),
      );
}

const _cancelReasons = [
  'Ordered by mistake',
  'Found a better price',
  'Delivery is too slow',
  'Want to change size/colour',
  'Other'
];
const _returnReasons = [
  "Size doesn't fit",
  'Quality not as expected',
  'Colour differs from photos',
  'Received damaged/defective item',
  'Received wrong item'
];

class OrderDetailScreen extends StatefulWidget {
  final String id;
  final bool placed;
  const OrderDetailScreen({super.key, required this.id, this.placed = false});
  @override
  State<OrderDetailScreen> createState() => _OrderDetailScreenState();
}

class _OrderDetailScreenState extends State<OrderDetailScreen> {
  late Future<dynamic> _f = _load();
  Future<dynamic> _load() async =>
      (await Api.get('orders') as List).firstWhere((o) => o['id'] == widget.id);
  void _reload() => setState(() { _f = _load(); });

  /// Cancel / return / exchange sheet: reason (+ new size for exchange), same options as the website.
  Future<void> _request(dynamic o, String kind) async {
    final reasons = kind == 'cancel' ? _cancelReasons : _returnReasons;
    String reason = reasons.first;
    String? size;
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
          child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                    {
                      'cancel': 'Cancel order',
                      'return': 'Return items',
                      'exchange': 'Exchange for another size'
                    }[kind]!,
                    style: Theme.of(c).textTheme.titleLarge),
                const SizedBox(height: 8),
                RadioGroup<String>(
                  groupValue: reason,
                  onChanged: (v) => set(() => reason = v!),
                  child: Column(children: [
                    for (final r in reasons)
                      RadioListTile<String>(
                          value: r,
                          title: Text(r),
                          contentPadding: EdgeInsets.zero)
                  ]),
                ),
                if (kind == 'exchange') ...[
                  Text('New size', style: Theme.of(c).textTheme.titleSmall),
                  const SizedBox(height: 8),
                  Wrap(spacing: 8, runSpacing: 8, children: [
                    for (final s in o['exchangeSizes'] as List)
                      ChoiceChip(
                        label: Text('$s'),
                        selected: size == s,
                        labelStyle: TextStyle(
                            color: size == s
                                ? Theme.of(c).colorScheme.surface
                                : null),
                        onSelected: (_) => set(() => size = s),
                      ),
                  ]),
                  const SizedBox(height: 12),
                ],
                if (kind != 'cancel')
                  Text(
                      'Free pickup from your delivery address. Refunds reach your original payment method within 5–7 days of pickup.',
                      style: Theme.of(c).textTheme.bodySmall),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    style: kind == 'cancel'
                        ? FilledButton.styleFrom(
                            backgroundColor: const Color(0xFFDC2626),
                            foregroundColor: Colors.white)
                        : null,
                    onPressed: kind == 'exchange' && size == null
                        ? null
                        : () => Navigator.pop(c, true),
                    child: Text(kind == 'cancel'
                        ? 'Confirm cancellation'
                        : 'Submit request'),
                  ),
                ),
              ]),
        ),
      ),
    );
    if (ok != true) return;
    try {
      if (kind == 'cancel') {
        await Api.post('cancelOrder', [o['id'], reason]);
      } else {
        await Api.post('requestReturn', [o['id'], kind, reason, size]);
      }
      if (mounted)
        toast(
            context,
            kind == 'cancel'
                ? 'Order cancelled'
                : "Request submitted — we'll schedule a pickup");
      app.refresh();
      _reload();
    } catch (e) {
      if (mounted) toast(context, '$e');
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Order details')),
        body: RefreshIndicator(
          onRefresh: () async => _reload(),
          child: Loader(
            future: _f,
            onRetry: _reload,
            initial: (Api.cached('orders') as List?)
                ?.firstWhere((x) => x['id'] == widget.id, orElse: () => null),
            builder: (o) {
              final t = Theme.of(context).textTheme,
                  cs = Theme.of(context).colorScheme;
              final a = o['address'], tl = o['totals'];
              final flow = (o['flow'] as List? ?? const []).cast<String>();
              final timeline = o['timeline'] as List;
              int reached = flow.indexOf(o['status']);
              if (reached < 0)
                reached =
                    timeline.any((x) => x['status'] == 'delivered') ? 4 : 0;
              dynamic at(String s) =>
                  timeline.lastWhere((x) => x['status'] == s,
                      orElse: () => null)?['at'];
              const labels = {
                'placed': 'Order placed',
                'packed': 'Packed',
                'shipped': 'Shipped',
                'out_for_delivery': 'Out for delivery',
                'delivered': 'Delivered'
              };
              return ListView(padding: const EdgeInsets.all(16), children: [
                if (widget.placed)
                  Container(
                    margin: const EdgeInsets.only(bottom: 12),
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                        color: const Color(0xFFDCFCE7),
                        borderRadius: BorderRadius.circular(14)),
                    child: const Row(children: [
                      Icon(Icons.check_circle,
                          color: Color(0xFF15803D), size: 32),
                      SizedBox(width: 12),
                      Expanded(
                        child: Text('Order placed! We will pack it shortly.',
                            style: TextStyle(
                                color: Color(0xFF14532D),
                                fontWeight: FontWeight.w600)),
                      ),
                    ]),
                  ),
                Section(children: [
                  Row(children: [
                    Expanded(child: Text('${o['ref']}', style: t.titleLarge)),
                    Pill('${o['statusLabel']}', statusColor(o['status'])),
                  ]),
                  const SizedBox(height: 4),
                  Text('Placed ${fmtDateTime(o['createdAt'])}',
                      style: t.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
                  if (o['trackingCode'] != null)
                    Text(
                        'Tracking ID: ${o['trackingCode']} · ${o['courierName'] ?? 'Store Delivery'}',
                        style:
                            t.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
                  if (!['delivered', 'cancelled', 'returned', 'exchanged']
                      .contains(o['status']))
                    Text('Expected by ${fmtDate(o['eta'])}',
                        style:
                            t.bodySmall?.copyWith(fontWeight: FontWeight.w600)),
                ]),
                if (o['status'] != 'cancelled')
                  Section(title: 'Tracking', children: [
                    for (var i = 0; i < flow.length; i++)
                      Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Column(children: [
                              CircleAvatar(
                                radius: 12,
                                backgroundColor: i <= reached
                                    ? const Color(0xFF16A34A)
                                    : cs.surfaceContainerHighest,
                                child: Icon(
                                    i <= reached ? Icons.check : Icons.circle,
                                    size: i <= reached ? 14 : 6,
                                    color: i <= reached
                                        ? Colors.white
                                        : cs.onSurfaceVariant),
                              ),
                              if (i < flow.length - 1)
                                Container(
                                    width: 2,
                                    height: 28,
                                    color: i < reached
                                        ? const Color(0xFF16A34A)
                                        : cs.outlineVariant),
                            ]),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Padding(
                                padding: const EdgeInsets.only(top: 2),
                                child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(labels[flow[i]] ?? flow[i],
                                          style: t.titleSmall?.copyWith(
                                              color: i <= reached
                                                  ? null
                                                  : cs.onSurfaceVariant)),
                                      if (at(flow[i]) != null)
                                        Text(fmtDateTime(at(flow[i])),
                                            style: t.labelSmall?.copyWith(
                                                color: cs.onSurfaceVariant)),
                                    ]),
                              ),
                            ),
                          ]),
                    if (o['rider'] != null) ...[
                      const Divider(),
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: const Icon(Icons.delivery_dining),
                        title: Text('Delivery partner: ${o['rider']['name']}'),
                        trailing: o['rider']['phone'] == null
                            ? null
                            : IconButton.filledTonal(
                                icon: const Icon(Icons.call),
                                onPressed: () => openUrl(
                                    context, 'tel:${o['rider']['phone']}')),
                      ),
                    ],
                    if ((o['trackingUrl'] ?? '').isNotEmpty)
                      TextButton.icon(
                          onPressed: () => openUrl(context, o['trackingUrl']),
                          icon: const Icon(Icons.open_in_new),
                          label: const Text('Track on courier website')),
                    if ((o['trackingLogs'] as List? ?? const [])
                        .isNotEmpty) ...[
                      const Divider(),
                      Text('Tracking history', style: t.titleSmall),
                      const SizedBox(height: 8),
                      for (final l in (o['trackingLogs'] as List).reversed)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Icon(Icons.place_outlined,
                                    size: 18, color: Color(0xFF16A34A)),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                            '${l['title']}${l['location'] != null ? ' · ${l['location']}' : ''}',
                                            style: t.bodyMedium),
                                        if (l['note'] != null)
                                          Text('${l['note']}',
                                              style: t.labelSmall?.copyWith(
                                                  color: cs.onSurfaceVariant)),
                                      ]),
                                ),
                                Text(fmtDateTime(l['at']),
                                    style: t.labelSmall
                                        ?.copyWith(color: cs.onSurfaceVariant)),
                              ]),
                        ),
                    ],
                  ]),
                if (o['returnRequest'] != null)
                  Section(title: 'Return / exchange request', children: [
                    Text(
                        '${o['returnRequest']['type'] == 'exchange' ? 'Exchange' : 'Return'} · ${o['returnRequest']['reason']}'),
                    if (o['returnRequest']['exchangeSize'] != null)
                      Text('New size: ${o['returnRequest']['exchangeSize']}'),
                  ]),
                Section(title: 'Items', children: [
                  for (final it in o['items'] as List)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            GestureDetector(
                              onTap: () => openProduct(context, it['slug']),
                              child: ClipRRect(
                                  borderRadius: BorderRadius.circular(10),
                                  child: SizedBox(
                                      width: 64,
                                      height: 80,
                                      child: NetImg(it['image']))),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text('${it['name']}', style: t.titleSmall),
                                    Text(
                                        '${it['color']} · Size ${it['size']} · Qty ${it['qty']}',
                                        style: t.bodySmall),
                                    Text(rupee(it['price'] * it['qty']),
                                        style: t.titleSmall),
                                    if (o['status'] == 'delivered')
                                      TextButton(
                                        style: TextButton.styleFrom(
                                            padding: EdgeInsets.zero,
                                            minimumSize: const Size(0, 32)),
                                        onPressed: () => writeReview(context,
                                            it['productId'], it['name']),
                                        child: const Text('★ Rate & review'),
                                      ),
                                  ]),
                            ),
                          ]),
                    ),
                ]),
                Section(title: 'Delivery address', children: [
                  Text('${a['name']} · ${a['phone']}', style: t.titleSmall),
                  Text(
                      '${a['line1']}${(a['line2'] ?? '').isNotEmpty ? ', ${a['line2']}' : ''}, ${a['city']}, ${a['state']} ${a['pincode']}'),
                ]),
                Section(
                  title: 'Payment',
                  trailing: TextButton.icon(
                      onPressed: () => push(context, InvoiceScreen(order: o)),
                      icon: const Icon(Icons.receipt_outlined, size: 18),
                      label: const Text('Invoice')),
                  children: [
                    Text(
                        '${'${o['payment']['method']}'.toUpperCase()} · ${o['payment']['status']}',
                        style: t.bodySmall),
                    const SizedBox(height: 8),
                    Totals(tl),
                  ],
                ),
                const SizedBox(height: 4),
                if (['placed', 'packed'].contains(o['status']))
                  OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                        foregroundColor: const Color(0xFFDC2626)),
                    onPressed: () => _request(o, 'cancel'),
                    icon: const Icon(Icons.cancel_outlined),
                    label: const Text('Cancel order'),
                  ),
                if (o['returnable'] == true) ...[
                  OutlinedButton.icon(
                      onPressed: () => _request(o, 'return'),
                      icon: const Icon(Icons.undo),
                      label: const Text('Return')),
                  const SizedBox(height: 8),
                  OutlinedButton.icon(
                      onPressed: () => _request(o, 'exchange'),
                      icon: const Icon(Icons.swap_horiz),
                      label: const Text('Exchange size')),
                ],
                if (o['status'] == 'delivered' && o['returnable'] != true)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text('The return window for this order has closed.',
                        style:
                            t.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
                  ),
                const SizedBox(height: 8),
                TextButton.icon(
                    onPressed: () =>
                        push(context, SupportScreen(orderRef: o['ref'])),
                    icon: const Icon(Icons.support_agent),
                    label: const Text('Need help with this order?')),
              ]);
            },
          ),
        ),
      );
}

/// Tax invoice built from the order and the store's legal details (Admin → Branding).
class InvoiceScreen extends StatelessWidget {
  final dynamic order;
  const InvoiceScreen({super.key, required this.order});

  @override
  Widget build(BuildContext context) {
    final o = order, b = app.brand!, legal = b['legal'] ?? {};
    final t = Theme.of(context).textTheme;
    final a = o['address'];
    return Scaffold(
      appBar: AppBar(title: const Text('Invoice')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Section(children: [
          Text('${legal['company'] ?? b['name']}', style: t.titleLarge),
          if ((legal['address'] ?? '').isNotEmpty) Text('${legal['address']}'),
          if ((legal['gstin'] ?? '').isNotEmpty)
            Text('GSTIN: ${legal['gstin']}'),
          const Divider(),
          Text('TAX INVOICE',
              style: t.titleSmall?.copyWith(letterSpacing: 1.5)),
          Text('Invoice no: ${o['ref']}'),
          Text('Date: ${fmtDate(o['createdAt'])}'),
          const Divider(),
          Text('Bill to', style: t.titleSmall),
          Text('${a['name']} · ${a['phone']}'),
          Text('${a['line1']}, ${a['city']}, ${a['state']} ${a['pincode']}'),
        ]),
        Section(title: 'Items', children: [
          for (final it in o['items'] as List)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Row(children: [
                Expanded(
                    child: Text(
                        '${it['name']}\n${it['sku']} · ${it['size']} × ${it['qty']}',
                        style: t.bodySmall)),
                Text(rupee(it['price'] * it['qty'])),
              ]),
            ),
          const Divider(),
          Totals(o['totals']),
          const SizedBox(height: 8),
          Text(
              'Payment: ${'${o['payment']['method']}'.toUpperCase()} (${o['payment']['status']})',
              style: t.bodySmall),
        ]),
        if ((legal['invoiceNote'] ?? '').isNotEmpty)
          Text('${legal['invoiceNote']}',
              style: t.labelSmall, textAlign: TextAlign.center),
      ]),
    );
  }
}

class AddressesScreen extends StatefulWidget {
  const AddressesScreen({super.key});
  @override
  State<AddressesScreen> createState() => _AddressesScreenState();
}

class _AddressesScreenState extends State<AddressesScreen> {
  Future<dynamic> _f = Api.get('me');
  void _reload() => setState(() { _f = Api.get('me'); });

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Addresses')),
        floatingActionButton: FloatingActionButton.extended(
          onPressed: () async {
            if (await editAddress(context) != null) _reload();
          },
          icon: const Icon(Icons.add),
          label: const Text('Add address'),
        ),
        body: Loader(
          future: _f,
          onRetry: _reload,
          builder: (me) => (me['addresses'] as List? ?? const []).isEmpty
              ? const Center(child: Text('No saved addresses yet'))
              : ListView(
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
                  children: [
                      for (final a in me['addresses'] as List)
                        Section(children: [
                          Row(children: [
                            Pill('${a['label']}', const Color(0xFF2563EB)),
                            if (a['isDefault'] == true) ...[
                              const SizedBox(width: 8),
                              const Pill('Default', Color(0xFF15803D))
                            ],
                            const Spacer(),
                            IconButton(
                                icon: const Icon(Icons.edit_outlined),
                                onPressed: () async {
                                  if (await editAddress(context, a) != null)
                                    _reload();
                                }),
                            IconButton(
                              icon: const Icon(Icons.delete_outline),
                              onPressed: () async {
                                try {
                                  await Api.post('deleteAddress', [a['id']]);
                                  _reload();
                                } catch (e) {
                                  if (context.mounted) toast(context, '$e');
                                }
                              },
                            ),
                          ]),
                          Text('${a['name']} · ${a['phone']}',
                              style: Theme.of(context).textTheme.titleSmall),
                          Text(
                              '${a['line1']}${(a['line2'] ?? '').isNotEmpty ? ', ${a['line2']}' : ''}, ${a['city']}, ${a['state']} ${a['pincode']}'),
                        ]),
                    ]),
        ),
      );
}

/// Add/edit address sheet. Returns the saved address, or null if cancelled.
Future<dynamic> editAddress(BuildContext context, [dynamic a]) {
  final f = {
    for (final k in [
      'name',
      'phone',
      'line1',
      'line2',
      'city',
      'state',
      'pincode'
    ])
      k: TextEditingController(text: a?[k] ?? '')
  };
  const labels = {
    'name': 'Full name',
    'phone': 'Mobile number',
    'line1': 'House / street',
    'line2': 'Area / landmark (optional)',
    'city': 'City',
    'state': 'State',
    'pincode': 'PIN code'
  };
  String label = a?['label'] ?? 'Home';
  bool isDefault = a?['isDefault'] ?? false;
  return showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, set) => Padding(
        padding: EdgeInsets.fromLTRB(
            16, 0, 16, MediaQuery.of(ctx).viewInsets.bottom + 16),
        child: SingleChildScrollView(
          child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(a == null ? 'Add address' : 'Edit address',
                    style: Theme.of(ctx).textTheme.titleLarge),
                const SizedBox(height: 12),
                for (final e in f.entries)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: TextField(
                      controller: e.value,
                      textInputAction: TextInputAction.next,
                      keyboardType: e.key == 'phone' || e.key == 'pincode'
                          ? TextInputType.number
                          : null,
                      decoration: InputDecoration(labelText: labels[e.key]),
                    ),
                  ),
                Wrap(spacing: 8, children: [
                  for (final l in ['Home', 'Work', 'Other'])
                    ChoiceChip(
                      label: Text(l),
                      selected: label == l,
                      labelStyle: TextStyle(
                          color: label == l
                              ? Theme.of(ctx).colorScheme.surface
                              : null),
                      onSelected: (_) => set(() => label = l),
                    ),
                ]),
                CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    value: isDefault,
                    onChanged: (v) => set(() => isDefault = v!),
                    title: const Text('Make this my default address')),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: () async {
                      try {
                        final saved = await Api.post('saveAddress', [
                          {
                            if (a != null) 'id': a['id'],
                            'label': label,
                            'isDefault': isDefault,
                            for (final e in f.entries) e.key: e.value.text
                          }
                        ]);
                        if (ctx.mounted) Navigator.pop(ctx, saved);
                      } catch (e) {
                        if (ctx.mounted) toast(ctx, '$e');
                      }
                    },
                    child: const Text('Save address'),
                  ),
                ),
              ]),
        ),
      ),
    ),
  );
}
