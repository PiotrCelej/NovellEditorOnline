# Natywne wydania Atramentu 2.0

Wspólny interfejs znajduje się w `static/` i `templates/`. `static/native.js` wybiera transport do hosta. Nie jest wymagany serwer Python.

- `desktop`: Electron, izolacja kontekstu, sandbox renderera i ograniczone IPC. `ScrivenerStore` obsługuje wybrany katalog, mapowania w `Notes/atrament.json`, kontrolę SHA-256 i kopie źródeł. `NativeStore` przechowuje ustawienia, historię i stan odzyskiwania; nie tworzy osobnych projektów.
- `android`: Activity Java i lokalne zasoby w WebView. `ScrivenerFiles` czyta i zapisuje wybrany katalog przez Storage Access Framework. Nie ma zależności Google Play services ani logowania Google.

Otwarcie źródeł zawsze odczytuje tekst z dysku. Zapis ręczny, autozapis i zamknięcie zapisują istniejące źródła. Nowe teksty w powiązanym projekcie dostają pliki TXT. Mapowania i funkcje dodatkowe są przenoszone z `Notes/atrament.json`. Szczegóły: [Scrivener](../docs/SCRIVENER.md).

Zapis przy zmianie dokumentu działa w tle i łączy oczekujące żądania. Web Worker konwertuje TXT/RTF, liczy SHA-256 i serializuje mapowania. Jeżeli WebView nie wczyta modułu workera, aplikacja wykonuje te same przekształcenia w głównym wątku. Android nadal obsługuje pliki w osobnej kolejce poza wątkiem interfejsu. Windows korzysta z asynchronicznego I/O hosta Electron.

Przy otwarciu pojedynczego pliku i powrocie na pierwszy plan aplikacja odczytuje tylko wskazane źródło, bez ponownego dekodowania całego katalogu ani odczytu `atrament.json`. W widoku całości odczyt obejmuje pliki Struktury. Android przekazuje sygnały `onResume` i `onWindowFocusChanged` do wspólnej obsługi wznowienia. Niezapisane edycje mają pierwszeństwo przed odświeżeniem z dysku. Ręczny zapis i zamknięcie czekają na kolejkę.

## Budowanie na Windows

Narzędzia i cache są w ignorowanym `.build-tools`, wyniki pośrednie w `.build-work`.

```powershell
python tools/bootstrap_standalone.py
python tools/setup_android.py
python tools/package_desktop.py --platform windows
python tools/package_desktop.py --platform linux
python tools/build_android.py
python tools/test_desktop.py
python tools/check_packages.py
```

Pakiety wynikowe:

- `installers/windows/Atrament-Windows-x64.zip`
- `installers/linux/atrament_2.0.0_amd64.deb`
- `installers/android/Atrament-Android-tablet.apk`

Android używa SDK 35, AGP 8.9.1, Gradle 8.14.3 i JDK 21. Minimalne API to 26, kod wersji to 8, a wersja APK to 2.0.2. Electron i sumy pobranych środowisk są opisane w `.build-tools/versions.json` i Windows `BUILD.json`.

Prywatny klucz Androida i hasło pozostają w `.build-tools` i nie są dołączane do pakietów. Zachowaj ich kopię do kolejnych aktualizacji. Publiczny certyfikat znajduje się w `installers/android/CERTIFICATE.txt`.

Test natywny Windows obejmuje rzeczywiste operacje na syntetycznych źródłach, zapis bez dialogu, blokadę Inne, odczyt zmian zewnętrznych, nowe pliki, ponowne mapowanie i odtworzenie projektu z samego katalogu. Testy przeglądarkowe używają File System Access API. Fizyczny tablet jest potrzebny do sprawdzenia konkretnego dostawcy dokumentów SAF.

## Testy tabletu z Androidem

`python tests/android_tablet_checks.py` uruchamia dotykowy profil Nexus 7 w Chromium z testową obsługą plików w pamięci. Sprawdza też uruchomienie przy zablokowanym module workera.

`python tests/android_writing_checks.py` sprawdza cel dzienny dla tekstów Struktury i niezależność projektów oraz dokładną liczbę nowych wierszy w zapisywanych TXT i RTF.

`python tests/android_resume_checks.py` sprawdza odświeżenie po odzyskaniu fokusu, widoczności i natywnym wznowieniu, selektywny odczyt, ochronę niezapisanych zmian i kompozycji IME oraz wyścigi z zapisem i kolejnym powrotem do aplikacji.

`python tests/android_emulator_checks.py` instaluje podpisane APK na wydzielonym emulatorze z angielskim interfejsem Androida 15. Test tworzy własny katalog z plikami, wybiera go przez systemowe okno SAF, sprawdza treść plików i mapowania oraz ponownie uruchamia aplikację. Zrzuty ekranu trafiają do `.test-artifacts`. Jako argument można podać ścieżkę do innego APK Atramentu.

`python tests/android_writing_emulator.py` na tym samym emulatorze sprawdza licznik celu dziennego i zapis po użyciu Entera z klawiatury Androida. Odczytuje oryginalne bajty TXT oraz akapity RTF z katalogu SAF. Korzysta z domyślnej klawiatury AOSP LatinIME w układzie English (US), przy rozdzielczości 1200 × 1920 i 320 DPI.

`python tests/android_resume_emulator.py` sprawdza powrót z ekranu głównego po zewnętrznej podmianie TXT i RTF. Wymaga zachowania tego samego procesu i Activity, sprawdza aktualizację ochrony RTF, niezmienione bajty pliku po odczycie oraz dalszą edycję nowej wersji. Przyjmuje opcjonalną ścieżkę do APK.

Po przygotowaniu SDK i zbudowaniu APK ustaw środowisko w PowerShellu w katalogu repozytorium.

```powershell
$env:JAVA_HOME = (Resolve-Path .build-tools/jdk).Path
$env:ANDROID_HOME = (Resolve-Path .build-tools/android-sdk).Path
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:ANDROID_USER_HOME = (Resolve-Path .build-tools/android-user).Path
$env:ANDROID_AVD_HOME = "$env:ANDROID_USER_HOME\avd"
```

Przy pierwszym uruchomieniu pobierz obraz systemu i utwórz profil o szerokości 600 dp.

```powershell
& .build-tools/android-sdk/cmdline-tools/latest/bin/sdkmanager.bat 'emulator' 'system-images;android-35;default;x86_64'
'no' | & .build-tools/android-sdk/cmdline-tools/latest/bin/avdmanager.bat create avd --name Atrament_Api35 --package 'system-images;android-35;default;x86_64' --device 'Nexus 7 2013'
```

Uruchom emulator na porcie 5586. Po zakończeniu rozruchu wykonaj test i zamknij emulator.

```powershell
Start-Process -FilePath '.build-tools/android-sdk/emulator/emulator.exe' -WindowStyle Hidden -ArgumentList '-avd','Atrament_Api35','-port','5586','-no-snapshot','-no-window','-no-audio','-gpu','swiftshader_indirect'
& .build-tools/android-sdk/platform-tools/adb.exe -s emulator-5586 wait-for-device
while ((& .build-tools/android-sdk/platform-tools/adb.exe -s emulator-5586 shell getprop sys.boot_completed) -ne '1') { Start-Sleep -Seconds 2 }
python tests/android_emulator_checks.py
python tests/android_writing_emulator.py
python tests/android_resume_emulator.py
& .build-tools/android-sdk/platform-tools/adb.exe -s emulator-5586 emu kill
```
