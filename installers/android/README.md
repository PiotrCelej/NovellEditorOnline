# Atrament — tablet Android

Wersja **1.3.1** dodaje licznik dzienny w górnym menu: **wynik netto/cel (suma słów w scenach)**. Kliknij licznik, aby ustawić cel; puste pole oznacza `N`. Dane są zapisywane z projektem w `projekt.json`.

Aktualny pakiet zawiera stale widoczną ikonę wyjścia z pełnego ekranu obok trzykropkowego menu sceny. Oba przyciski pozostają dostępne po schowaniu narzędzi i przewinięciu tekstu.

Pakiet przebudowany **29 października 2026** mieści nazwę rozdziału, komunikaty, statystyki słów, stan zapisu oraz przyciski zapisu i kontrastu w jednym pasku o wysokości 56 px. Na węższym panelu przyciski pokazują ikony. Komunikaty nie przesuwają tekstu, a pasek postępu pojawia się tylko przy ręcznym zapisie lub synchronizacji. Automatyczne operacje nie wysuwają narzędzi nad tekst w trybie skupienia.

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

**Aktualny pakiet z 29 października 2026:** APK podpisano lokalnie dostępnym kluczem o odcisku SHA-1 `5F:F0:BB:69:DD:F0:48:52:7F:98:1F:91:24:F2:5C:CA:3E:8A:93:BB`. Można nim aktualizować instalacje podpisane tym samym certyfikatem. Poprzedni pakiet z 28 października używał certyfikatu `58:37:48:12:44:81:94:03:DF:3B:8A:E4:CB:B4:72:E5:D1:02:56:9B`; takiej instalacji obecne APK nie zaktualizuje. W lokalnym katalogu projektu nie znaleziono klucza odpowiadającego temu certyfikatowi. Aktualizacja tej instalacji wymaga APK podpisanego jej kluczem. Przed ewentualnym odinstalowaniem wykonaj eksport projektów; odinstalowanie usuwa prywatne dane aplikacji.

## Pliki projektu i kopie

Program zapisuje stan i historię w prywatnej pamięci aplikacji. Osobne pliki scen, notatek i załączników domyślnie znajdują się w katalogu aplikacji na pamięci urządzenia: `Android/data/pl.atrament.editor/files/Documents/Atrament/Projects/identyfikator/`. Dostęp innych aplikacji do tego miejsca może być ograniczony przez Android. **Odinstalowanie aplikacji usuwa te dane.**

W Whiteboard wybierz **Folder projektu…**, wskaż współdzielony folder, np. `Dokumenty/Atrament`, i zezwól na dostęp. Od tej pory natywny Storage Access Framework zapisuje projekt w podfolderze jego identyfikatora; nie jest używany przeglądarkowy File System Access API ani uprawnienie do całej pamięci. Używaj ZIP lub Drive także jako kopii zapasowej. Eksport otwiera systemowe okno wyboru miejsca zapisu, a import i załączniki — systemowy wybór dokumentów. Zachowane są dowolne formaty i oryginalne bajty załączników.

Po cofnięciu dostępu do folderu aplikacja zgłasza błąd, zachowując prywatną kopię; ponownie wybierz folder. Wcześniej zapisane pliki pozostają po usunięciu materiału w interfejsie. Ręczna edycja plików poza aplikacją nie jest automatycznie importowana. Starszy projekt z wersji przeglądarkowej przenieś przez ZIP.

## Eksport Scrivenera (od 1.3.0)

W **Scrivener → Importuj pliki Scrivener…** wybierz **Z dysku lokalnego…** i wskaż cały katalog zawierający **Draft** i **Notes**, albo wybierz **Z Google Drive…** i wskaż eksport na połączonym koncie. Lokalny wybór używa systemowego okna folderu i trwałych uprawnień SAF. Do importu z Drive potrzebne jest połączenie w oknie importu; aplikacja pobiera treść przed edycją.

W jednym panelu przypisz pliki TXT/RTF jako części, rozdziały, katalogi, sceny, postacie, miejsca lub notatki. Możesz utworzyć katalogi grupujące postacie i miejsca. Puste pliki również mogą być scenami i kartami. Rodzice mogą znajdować się w obu podkatalogach i dalej na liście.

**Zapisz / Ctrl+S** lub **Zapisz pliki Scrivener** pokazuje różnice, a po zatwierdzeniu zapisuje istniejące pliki w wybranym eksporcie. Zachowuje nazwy, katalogi i rzeczywisty format: TXT pozostaje TXT, RTF pozostaje RTF. RTF zapisuje tekst i akapity bez odtwarzania stylów czcionek. Nowe elementy Atramentu nie tworzą plików w źródle. Brak internetu przy źródle Drive pozostawia lokalną pracę i zgłasza brak synchronizacji.

[Pełna instrukcja, kopie i dodatkowa zgoda Google](../../docs/SCRIVENER.md).

## Google Drive

1. W tym samym projekcie Google Cloud co klient Web/Desktop włącz **Google Drive API**, ekran zgody i użytkowników testowych.
2. Dodaj klienta OAuth typu **Android** dla pakietu **`pl.atrament.editor`**. Podaj odcisk **SHA-1** z `CERTIFICATE.txt` obok APK. Każdy inny klucz podpisujący wymaga rejestracji jego odcisku.
3. W Atramencie wybierz **Ustawienia → Połącz Google Drive**. Autoryzacja korzysta z natywnego Google Identity Services `AuthorizationClient`, poza WebView. Wybierz konto i zaakceptuj zakres `drive.file`.
4. Wybierz **To urządzenie + Google Drive**. Przycisk **Zapisz** synchronizuje od razu sceny, notatki, Whiteboard i załączniki. Na kolejnym urządzeniu połącz to samo konto i wybierz właściwy projekt z listy Drive.

Wersja 1.1.0 sprawdza bieżący projekt przy starcie, co 30 sekund, po powrocie internetu i po powrocie do aplikacji. Po 5 sekundach przerwy w pisaniu wysyła zmiany. Nowszą pracę z chmury zapisuje lokalnie, wykonując wcześniej kopię poprzedniej wersji w historii. Nowsza praca lokalna jest wysyłana; niezależne zmiany na dwóch urządzeniach powodują wybór wersji. Przed przejściem na drugi komputer lub tablet poczekaj na **Zsynchronizowano**. Synchronizacja działa, gdy aplikacja jest uruchomiona i widoczna; Android może wstrzymać pracę w tle.

Przy kolejnych uruchomieniach aplikacja próbuje odzyskać autoryzację przez usługi Google Play bez otwierania okna logowania. Jeśli Google wymaga wyboru konta lub ponownej zgody, pokaże komunikat o połączeniu w ustawieniach. Nie przechowuje własnego refresh tokena w plikach. Zapis lokalny działa bez konta i internetu. [Pełny opis synchronizacji](../../README.md#konfiguracja-google-drive).

Nie wpisujesz Web Client ID ani Client Secret w aplikacji Android. Błędy konfiguracji klienta/SHA-1 są zwracane przez Google. Ta integracja wymaga aktualnych usług Google Play i rzeczywistego konta; sam podpis APK nie weryfikuje logowania. Dokumentacja: [Autoryzacja dostępu do danych Google na Androidzie](https://developer.android.com/identity/authorization).

### Błąd `8: [8] Unknown error [status=UNREGISTERED_ON_API_CONSOLE]`

Ten status wskazuje, że Google nie rozpoznaje aplikacji po nazwie pakietu i certyfikacie podpisującym zainstalowany APK. Sprawdź klienta OAuth typu **Android**; sam klient Web lub Desktop nie zastępuje rejestracji Androida.

1. Otwórz [Google Auth Platform → Clients](https://console.cloud.google.com/auth/clients) i wybierz ten sam projekt Google Cloud, którego używasz do synchronizacji na pozostałych platformach.
2. Wybierz **Create client → Android** lub sprawdź istniejącego klienta. Dla APK 1.3.1 dostarczonego z tym repozytorium dane są następujące:

   | Pole | Wartość |
   | --- | --- |
   | Package name | `pl.atrament.editor` |
   | SHA-1 certificate fingerprint | `5F:F0:BB:69:DD:F0:48:52:7F:98:1F:91:24:F2:5C:CA:3E:8A:93:BB` |

   Odcisk pochodzi z wiersza **`Signer #1 certificate SHA-1 digest`** w [CERTIFICATE.txt](CERTIFICATE.txt). Nie używaj wiersza `public key SHA-1 digest`, SHA-256 ani sumy pliku APK z `SHA256SUMS.txt`. Przy innym APK porównaj certyfikat faktycznie zainstalowanej wersji; własny build debug/release lub dystrybucja z Google Play może mieć inny podpis i wymagać osobnego klienta Android.
3. W tym projekcie włącz **Google Drive API**, skonfiguruj ekran zgody i, jeśli aplikacja jest w trybie testowym, dodaj używane konto w **Audience → Test users**.
4. Zapisz konfigurację, poczekaj na jej zastosowanie po stronie Google i ponów **Ustawienia → Połącz Google Drive** na tablecie.

Rejestracja właściwej pary pakiet + SHA-1 odbywa się w Google Cloud i przy zachowaniu tego samego APK nie wymaga przebudowy ani ponownej instalacji aplikacji. Nie odinstalowuj Atramentu ani nie usuwaj jego danych w celu naprawy tej konfiguracji.

Jeśli status nadal występuje, sprawdź, czy zainstalowano dokładnie APK, którego certyfikat zarejestrowano. Po przebudowie na innym komputerze nowy lokalny klucz z `.build-tools/` może dać inny SHA-1. Szczegóły: [Identyfikacja klienta przez certyfikat podpisujący](https://developers.google.com/android/guides/client-auth).

APK jest kompilowany i weryfikowany kryptograficznie w procesie budowania. Przed dystrybucją produkcyjną sprawdź go na docelowym tablecie, w tym wybór folderu, klawiaturę, obrót i logowanie na swoim koncie.
