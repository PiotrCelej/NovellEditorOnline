# Natywne wydania Atramentu 2.0

Wspólny interfejs znajduje się w `static/` i `templates/`. `static/native.js` wybiera transport do hosta. Nie jest wymagany serwer Python.

- `desktop`: Electron, izolacja kontekstu, sandbox renderera i ograniczone IPC. `ScrivenerStore` obsługuje wybrany katalog, mapowania w `Notes/atrament.json`, kontrolę SHA-256 i kopie źródeł. `NativeStore` przechowuje ustawienia, historię i stan odzyskiwania; nie tworzy osobnych projektów.
- `android`: Activity Java i lokalne zasoby w WebView. `ScrivenerFiles` czyta i zapisuje wybrany katalog przez Storage Access Framework. Nie ma zależności Google Play services ani logowania Google.

Otwarcie źródeł zawsze odczytuje tekst z dysku. Zapis ręczny, autozapis i zamknięcie zapisują istniejące źródła. Nowe teksty w powiązanym projekcie dostają pliki TXT. Mapowania i funkcje dodatkowe są przenoszone z `Notes/atrament.json`. Szczegóły: [Scrivener](../docs/SCRIVENER.md).

Zapis przy zmianie dokumentu działa w tle i łączy oczekujące żądania. Wspólny Web Worker konwertuje TXT/RTF, liczy SHA-256 i serializuje mapowania. Windows korzysta z asynchronicznego I/O hosta Electron, a Android z kolejki I/O poza wątkiem UI. Otwarcie pojedynczego pliku odczytuje tylko wskazane źródło, bez ponownego dekodowania całego katalogu ani odczytu `atrament.json`. Niezapisane edycje mają pierwszeństwo przed odświeżeniem z dysku; ręczny zapis i zamknięcie czekają na kolejkę.

## Budowanie na Windows

Narzędzia i cache są w ignorowanym `.build-tools`, wyniki pośrednie w `.build-work`.

```powershell
python tools/bootstrap_standalone.py
python tools/setup_android.py
python tools/package_desktop.py --platform windows
python tools/build_android.py
python tools/test_desktop.py
python tools/check_packages.py
```

Pakiety wynikowe:

- `installers/windows/Atrament-Windows-x64.zip`
- `installers/android/Atrament-Android-tablet.apk`

Android: SDK 35, AGP 8.9.1, Gradle 8.14.3, JDK 21; minimalne API 26, kod wersji 6, wersja 2.0.0. Electron i sumy pobranych środowisk są opisane w `.build-tools/versions.json` i Windows `BUILD.json`.

Prywatny klucz Androida i hasło pozostają w `.build-tools` i nie są dołączane do pakietów. Zachowaj ich kopię do kolejnych aktualizacji. Publiczny certyfikat znajduje się w `installers/android/CERTIFICATE.txt`.

Test natywny Windows obejmuje rzeczywiste operacje na syntetycznych źródłach, zapis bez dialogu, blokadę Inne, odczyt zmian zewnętrznych, nowe pliki, ponowne mapowanie i odtworzenie projektu z samego katalogu. Testy przeglądarkowe używają File System Access API. Fizyczny tablet jest potrzebny do sprawdzenia konkretnego dostawcy dokumentów SAF.
