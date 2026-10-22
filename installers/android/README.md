# Atrament — tablet Android

Wymagania: Android 8.0+ (API 26), tablet o szerokości co najmniej 600 dp i aktualny **Android System WebView**. Układ jest przeznaczony dla tabletów w orientacji pionowej i poziomej; sekcja boczna pozostaje dostępna obok tekstu. Telefony nie są celem tej wersji. APK działa na różnych architekturach procesora, bez osobnego Pythona, Node lub serwera. Google Play services i konto Google są potrzebne wyłącznie do synchronizacji Drive.

## Instalacja bez komputera

1. Skopiuj `Atrament-Android-tablet.apk` na tablet, np. do Pobranych.
2. Otwórz APK w menedżerze plików. Gdy Android o to poprosi, udziel temu menedżerowi zgody na instalowanie aplikacji z tego źródła.
3. Wybierz **Zainstaluj**, potem uruchom **Atrament** z listy aplikacji. Nie jest to instalacja z Google Play.

## Instalacja przez USB

Zainstaluj [Android Platform Tools](https://developer.android.com/tools/releases/platform-tools), dodaj `adb` do PATH i włącz debugowanie USB na tablecie. Zaakceptuj komputer na ekranie tabletu. W folderze instalacyjnym uruchom:

```powershell
# Windows
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

```sh
# Linux/macOS
sh install.sh
# Gdy podłączono kilka urządzeń:
sh install.sh NUMER_SERYJNY
```

Aktualizacja używa `adb install -r` i zachowuje dane, jeżeli pakiet podpisano tym samym kluczem. Publiczne odciski użytego certyfikatu są w `CERTIFICATE.txt`. Prywatny klucz nie jest częścią instalatora. Nie odinstalowuj wcześniejszej wersji w celu aktualizacji przed wykonaniem kopii ZIP.

## Pliki projektu i kopie

Program zapisuje stan i historię w prywatnej pamięci aplikacji. Osobne pliki scen, notatek i załączników domyślnie znajdują się w katalogu aplikacji na pamięci urządzenia: `Android/data/pl.atrament.editor/files/Documents/Atrament/Projects/identyfikator/`. Dostęp innych aplikacji do tego miejsca może być ograniczony przez Android. **Odinstalowanie aplikacji usuwa te dane.**

W Whiteboard wybierz **Folder projektu…**, wskaż współdzielony folder, np. `Dokumenty/Atrament`, i zezwól na dostęp. Od tej pory natywny Storage Access Framework zapisuje projekt w podfolderze jego identyfikatora; nie jest używany przeglądarkowy File System Access API ani uprawnienie do całej pamięci. Używaj ZIP lub Drive także jako kopii zapasowej. Eksport otwiera systemowe okno wyboru miejsca zapisu, a import i załączniki — systemowy wybór dokumentów. Zachowane są dowolne formaty i oryginalne bajty załączników.

Po cofnięciu dostępu do folderu aplikacja zgłasza błąd, zachowując prywatną kopię; ponownie wybierz folder. Wcześniej zapisane pliki pozostają po usunięciu materiału w interfejsie. Ręczna edycja plików poza aplikacją nie jest automatycznie importowana. Starszy projekt z wersji przeglądarkowej przenieś przez ZIP.

## Scrivener (od 1.2.0)

Opcja **Scrivener → Importuj z projektu Scrivener** odczytuje cały katalog `.scriv` z plikiem `.scrivx` i `Files/Data`. Wskaż go w systemowym wyborze folderu, sprawdź strukturę i utwórz nowy projekt Atramentu ze scenami, bohaterami i miejscami. Odczytywane są również opisy `synopsis.txt`. Import nie zmienia źródła; tekst RTF jest przenoszony bez formatowania. Folder musi być dostępny na urządzeniu w całości.

Po takim imporcie **Zapisz pliki Scrivener** i synchronizacja plików Scrivenera z Drive działają po powiązaniu z folderem TXT. Przy pierwszym użyciu wskaż ten folder w systemowym wyborze katalogu i potwierdź, która scena lub element struktury odpowiada któremu plikowi. Możesz poprawić propozycje i wybrać **Pomiń** dla elementów bez pliku. Powiązania są zapamiętywane; zmienisz je poleceniem **Scrivener → Zmień mapowanie plików TXT Scrivenera…**. Potwierdzenie mapowania nie zapisuje jeszcze tekstów do źródła.

Import folderu synchronizacyjnego TXT i jego ponowne powiązanie korzystają z systemowego wyboru katalogu oraz trwałej zgody SAF. Wszystkie pliki TXT można sklasyfikować w jednym panelu; **Zapisz pliki Scrivener** aktualizuje istniejące dokumenty pod oryginalnymi nazwami, po zatwierdzeniu różnic. Osobne menu Drive pozwala porównać lokalny folder synchronizacyjny z wybranym folderem zdalnym i zatwierdzić każdą zmianę. Nowe pliki nie są tworzone na Drive. [Pełna instrukcja i dodatkowa zgoda Google](../../docs/SCRIVENER.md).

## Google Drive

1. W tym samym projekcie Google Cloud co klient Web/Desktop włącz **Google Drive API**, ekran zgody i użytkowników testowych.
2. Dodaj klienta OAuth typu **Android** dla pakietu **`pl.atrament.editor`**. Podaj odcisk **SHA-1** z `CERTIFICATE.txt` obok APK. Każdy inny klucz podpisujący wymaga rejestracji jego odcisku.
3. W Atramencie wybierz **Ustawienia → Połącz Google Drive**. Autoryzacja korzysta z natywnego Google Identity Services `AuthorizationClient`, poza WebView. Wybierz konto i zaakceptuj zakres `drive.file`.
4. Wybierz **To urządzenie + Google Drive**. Przycisk **Zapisz** synchronizuje od razu sceny, notatki, Whiteboard i załączniki. Na kolejnym urządzeniu połącz to samo konto i wybierz właściwy projekt z listy Drive.

Wersja 1.1.0 sprawdza bieżący projekt przy starcie, co 30 sekund, po powrocie internetu i po powrocie do aplikacji. Po 5 sekundach przerwy w pisaniu wysyła zmiany. Nowszą pracę z chmury zapisuje lokalnie, wykonując wcześniej kopię poprzedniej wersji w historii. Nowsza praca lokalna jest wysyłana; niezależne zmiany na dwóch urządzeniach powodują wybór wersji. Przed przejściem na drugi komputer lub tablet poczekaj na **Zsynchronizowano**. Synchronizacja działa, gdy aplikacja jest uruchomiona i widoczna; Android może wstrzymać pracę w tle.

Przy kolejnych uruchomieniach aplikacja próbuje odzyskać autoryzację przez usługi Google Play bez otwierania okna logowania. Jeśli Google wymaga wyboru konta lub ponownej zgody, pokaże komunikat o połączeniu w ustawieniach. Nie przechowuje własnego refresh tokena w plikach. Zapis lokalny działa bez konta i internetu. [Pełny opis synchronizacji](../../README.md#konfiguracja-google-drive).

Nie wpisujesz Web Client ID ani Client Secret w aplikacji Android. Błędy konfiguracji klienta/SHA-1 są zwracane przez Google. Ta integracja wymaga aktualnych usług Google Play i rzeczywistego konta; sam podpis APK nie weryfikuje logowania. Dokumentacja: [Autoryzacja dostępu do danych Google na Androidzie](https://developer.android.com/identity/authorization).

APK jest kompilowany i weryfikowany kryptograficznie w procesie budowania. Przed dystrybucją produkcyjną sprawdź go na docelowym tablecie, w tym wybór folderu, klawiaturę, obrót i logowanie na swoim koncie.
