# White-label setup: makes this Flutter project into one client's app.
# Usage:  .\setup.ps1 -Name "Urvi Fashion" -AppId "com.urvifashion.app" -Api "https://urvifashion.com"
# Re-run any time with new values to rebrand. Logo, colours, fonts, categories, banners and products are NOT set here:
# the app loads them live from the store's Admin panel.
param(
  [Parameter(Mandatory)] [string]$Name,
  [Parameter(Mandatory)] [string]$AppId,
  [Parameter(Mandatory)] [string]$Api
)
$ErrorActionPreference = "Stop"
# WriteAllText = UTF-8 without BOM (PowerShell 5.1 Set-Content adds a BOM that breaks Gradle .kts scripts).
function Save-Text($path, $text) { [IO.File]::WriteAllText((Join-Path $PSScriptRoot $path), $text) }
Set-Location $PSScriptRoot
if ($AppId -notmatch '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$') { throw "AppId must look like com.brand.app (lowercase)" }
$Api = $Api.TrimEnd('/')

# 1. Android/iOS folders (only creates missing files; lib/ and pubspec.yaml are kept).
if (-not (Test-Path android)) {
  $org = $AppId.Substring(0, $AppId.LastIndexOf('.'))
  flutter create --org $org --project-name store_app --platforms android,ios .
  if ($LASTEXITCODE) { throw "flutter create failed" }
  Remove-Item test/widget_test.dart -ErrorAction SilentlyContinue # template test for the counter demo app
}

# 2. Store URL, baked in at build time.
Save-Text env.json (@{ API_BASE = $Api } | ConvertTo-Json)

# 3. Android: app id, app name, internet permission (http allowed only for local testing).
$gradle = Get-ChildItem android/app -Filter "build.gradle*" | Select-Object -First 1
$g = Get-Content $gradle.FullName -Raw
$g = $g -replace 'applicationId\s*=?\s*"[^"]*"', ('applicationId = "' + $AppId + '"')
if ($gradle.Name -eq "build.gradle") { $g = $g -replace 'applicationId = "', 'applicationId "' }
[IO.File]::WriteAllText($gradle.FullName, $g)

$mf = "android/app/src/main/AndroidManifest.xml"
$m = Get-Content $mf -Raw
$m = $m -replace 'android:label="[^"]*"', ('android:label="' + [Security.SecurityElement]::Escape($Name) + '"')
if ($m -notmatch 'android.permission.INTERNET') {
  $m = $m -replace '(<manifest[^>]*>)', "`$1`n    <uses-permission android:name=`"android.permission.INTERNET`" />"
}
# Plain http only for a local/LAN dev server: add that host to the network security config (https needs nothing).
$m = $m -replace '\s*android:usesCleartextTraffic="[^"]*"', ''
if ($m -notmatch 'networkSecurityConfig') { $m = $m -replace '<application', '<application android:networkSecurityConfig="@xml/network_security_config"' }
$host_ = ([Uri]$Api).Host
$nsc = "android/app/src/main/res/xml/network_security_config.xml"
if ($Api.StartsWith("http://") -and (Test-Path $nsc) -and -not (Select-String -Path $nsc -SimpleMatch ">$host_<" -Quiet)) {
  Save-Text $nsc ((Get-Content $nsc -Raw) -replace '</domain-config>', "    <domain includeSubdomains=`"false`">$host_</domain>`n    </domain-config>")
}
Save-Text $mf $m

# 4. iOS display name and bundle id.
$plist = "ios/Runner/Info.plist"
if (Test-Path $plist) {
  $p = Get-Content $plist -Raw
  $p = $p -replace '(<key>CFBundleDisplayName</key>\s*<string>)[^<]*', ('${1}' + [Security.SecurityElement]::Escape($Name))
  Save-Text $plist $p
  $pbx = "ios/Runner.xcodeproj/project.pbxproj"
  Save-Text $pbx ((Get-Content $pbx -Raw) -replace 'PRODUCT_BUNDLE_IDENTIFIER = [^;]*\.RunnerTests;', "PRODUCT_BUNDLE_IDENTIFIER = $AppId.RunnerTests;" `
    -replace 'PRODUCT_BUNDLE_IDENTIFIER = (?![^;]*RunnerTests)[^;]*;', "PRODUCT_BUNDLE_IDENTIFIER = $AppId;")
}

flutter pub get

# 5. App icon = the store's icon from Admin → Branding. Launcher icons are baked into the app, so after changing
#    the icon in admin, re-run this script and publish an update. (Logo, colours, banners etc. update live.)
New-Item -ItemType Directory -Force assets | Out-Null
try {
  Invoke-WebRequest "$Api/icons/512" -OutFile assets/app_icon.png -UseBasicParsing
  Add-Type -AssemblyName System.Drawing
  $bmp = [System.Drawing.Bitmap]::FromFile((Resolve-Path assets/app_icon.png).Path)
  $px = $bmp.GetPixel(4, 4); $bmp.Dispose()
  $bg = '#{0:x2}{1:x2}{2:x2}' -f $px.R, $px.G, $px.B
  # Adaptive icon: same image, inset so round/squircle masks never cut the logo; corners filled with its own colour.
  Save-Text flutter_launcher_icons.yaml @"
flutter_launcher_icons:
  android: true
  ios: true
  image_path: "assets/app_icon.png"
  adaptive_icon_background: "$bg"
  adaptive_icon_foreground: "assets/app_icon.png"
  adaptive_icon_foreground_inset: 16
  remove_alpha_ios: true
"@
  dart run flutter_launcher_icons
  if ($LASTEXITCODE) { throw "icon generator failed" }
} catch { Write-Warning "App icon not updated: $_" }
Write-Host "`nDone: '$Name' ($AppId) -> $Api"
Write-Host "Run on phone/emulator:  flutter run --dart-define-from-file=env.json"
Write-Host "Build Play Store file:  flutter build appbundle --dart-define-from-file=env.json"
