param([string]$Serial = '')
$ErrorActionPreference = 'Stop'
$apk = Join-Path $PSScriptRoot 'Atrament-Android-tablet.apk'
if (-not (Test-Path -LiteralPath $apk)) { throw 'Brak pliku APK w katalogu instalatora.' }
if (-not (Get-Command adb -ErrorAction SilentlyContinue)) { throw 'Zainstaluj Android Platform Tools i dodaj adb do PATH. Mozesz tez skopiowac APK na tablet i otworzyc je bez ADB.' }
if ($Serial) { & adb -s $Serial install -r $apk } else { & adb install -r $apk }
if ($LASTEXITCODE -ne 0) { throw 'Instalacja APK nie powiodla sie. Sprawdz polaczenie i zgode debugowania USB na tablecie.' }
Write-Host 'Zainstalowano Atrament. Uruchom aplikacje na tablecie.'
