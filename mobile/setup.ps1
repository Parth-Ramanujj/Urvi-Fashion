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
Write-Host "`nDone: '$Name' ($AppId) -> $Api"
Write-Host "Run on phone/emulator:  flutter run --dart-define-from-file=env.json"
Write-Host "Build Play Store file:  flutter build appbundle --dart-define-from-file=env.json"
