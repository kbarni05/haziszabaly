param(
  [string]$Version = "1.0.0",
  [string]$Repo = "kbarni05/haziszabaly",
  [switch]$Publish
)

$ErrorActionPreference = "Stop"
$Root = $PSScriptRoot
$Tools = "$env:LOCALAPPDATA\haziszabaly-tools"
$JdkHome = (Get-ChildItem "$Tools\jdk17" -Directory | Select-Object -First 1).FullName
$GradleBat = "$Tools\gradle-8.9\bin\gradle.bat"
$SdkDir = "$env:LOCALAPPDATA\Android\Sdk"

if (-not $JdkHome -or -not (Test-Path $GradleBat)) {
  throw "Hianyzik a hordozhato JDK 17 vagy Gradle 8.9 innen: $Tools"
}

$env:JAVA_HOME = $JdkHome
$env:ANDROID_HOME = $SdkDir
$env:ANDROID_SDK_ROOT = $SdkDir
$env:PATH = "$JdkHome\bin;$env:PATH"

# 1. Sync public/ & Hungarian content packs into Android assets
Set-Location $Root
node scripts/sync-android-assets.mjs

# 2. Ensure persistent signing keystore (same key = seamless auto-updates forever!)
$SignDir = "$Root\signing"
$KsPath = "$SignDir\haziszabaly-release.p12"
$PassFile = "$SignDir\keystore.pass"
New-Item -ItemType Directory -Force -Path $SignDir | Out-Null

if (-not (Test-Path $KsPath) -or -not (Test-Path $PassFile)) {
  $pass = [guid]::NewGuid().ToString("N")
  Set-Content -Path $PassFile -Value $pass -NoNewline
  & "$JdkHome\bin\keytool.exe" -genkeypair -v `
    -keystore $KsPath -storetype PKCS12 `
    -alias haziszabaly -keyalg RSA -keysize 2048 -validity 10000 `
    -storepass $pass -keypass $pass `
    -dname "CN=Haziszabaly, O=Haziszabaly, C=HU"
}
$KsPass = (Get-Content $PassFile -Raw).Trim()

$env:ANDROID_KEYSTORE_PATH = $KsPath
$env:ANDROID_KEYSTORE_PASS = $KsPass
$env:ANDROID_KEY_ALIAS = "haziszabaly"
$env:ANDROID_KEY_PASS = $KsPass

# 3. Compute monotonic versionCode
$CleanVer = $Version.TrimStart("v", "V")
$Parts = $CleanVer.Split(".")
$Maj = [int]($Parts[0])
$Min = if ($Parts.Length -gt 1) { [int]($Parts[1]) } else { 0 }
$Pat = if ($Parts.Length -gt 2) { [int]($Parts[2]) } else { 0 }
$VCode = $Maj * 10000 + $Min * 100 + $Pat

Write-Host "Forditas: Haziszabaly v$CleanVer (versionCode=$VCode, repo=$Repo)..."
& $GradleBat -p "$Root\android" assembleRelease `
  "-PversionName=$CleanVer" `
  "-PversionCode=$VCode" `
  "-PgithubRepo=$Repo"

if ($LASTEXITCODE -ne 0) { throw "Gradle build sikertelen!" }

$DistDir = "$Root\dist"
New-Item -ItemType Directory -Force -Path $DistDir | Out-Null
$OutApk = "$DistDir\haziszabaly-v$CleanVer.apk"
Copy-Item "$Root\android\app\build\outputs\apk\release\app-release.apk" $OutApk -Force
Write-Host "[OK] Kesz alairt APK: $OutApk"

if ($Publish) {
  $Tag = "v$CleanVer"
  git tag -f $Tag
  git push origin $Tag --force
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  gh release view $Tag -R $Repo 2>$null | Out-Null
  $exists = ($LASTEXITCODE -eq 0)
  $ErrorActionPreference = $prevEap
  if ($exists) {
    gh release upload $Tag $OutApk -R $Repo --clobber
  } else {
    gh release create $Tag $OutApk -R $Repo `
      --title "Haziszabaly $Tag" `
      --notes "Haziszabaly Android APK ($Tag) - beepitett 4 magyar jatekkal, telefonos Wi-Fi jatekszerverrel es GitHub Auto-Updaterrel."
  }
  Write-Host "[OK] Publikalva GitHub Release-kent: https://github.com/$Repo/releases/tag/$Tag"
}
