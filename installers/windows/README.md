# Atrament — Windows x64

Wersja **1.3.1** dodaje licznik dzienny w górnym menu: **wynik netto/cel (suma słów w scenach)**. Kliknij licznik, aby ustawić cel; puste pole oznacza `N`. Dane są zapisywane z projektem w `projekt.json`.

Aktualny pakiet zawiera stale widoczną ikonę wyjścia z pełnego ekranu obok trzykropkowego menu sceny. Oba przyciski pozostają dostępne po schowaniu narzędzi i przewinięciu tekstu.

Pakiet przebudowany **29 października 2026** mieści nazwę rozdziału, komunikaty, statystyki słów, stan zapisu oraz przyciski zapisu i kontrastu w jednym pasku o wysokości 56 px. Układ dostosowuje się do szerokości edytora, także po zmianie szerokości panelu bocznego; na węższych panelach przyciski pokazują ikony. Pełne nazwy i stan zapisu są dostępne po najechaniu kursorem.

Wymagania: Windows 10/11 w wersji 64-bitowej. Pakiet zawiera własny silnik Electron/Chromium i Node.js; Python, Node, Chrome i uruchamianie serwera nie są potrzebne. Edycja oraz pliki lokalne działają bez internetu.

## Instalacja

1. Zachowaj razem `Atrament-Windows-x64.zip`, `install.ps1` i `install.cmd`.
2. Zamknij uruchomiony Atrament przed aktualizacją.
3. Uruchom `install.cmd` albo w PowerShell: `powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1`.
4. Otwórz **Atrament** z menu Start. Instalacja dotyczy bieżącego użytkownika i nie wymaga administratora.

Program znajduje się w `%LOCALAPPDATA%\Programs\Atrament\1.3.1\Atrament`. Możesz też rozpakować ZIP i uruchomić `Atrament\Atrament.exe` bez instalacji. Zachowaj cały katalog programu, nie sam plik EXE. Pakiet nie ma własnego certyfikatu wydawcy Atrament ani automatycznych aktualizacji.

## Zapis i przenoszenie danych

Stan aplikacji, ustawienia i historia: `%APPDATA%\Atrament`. Osobne pliki projektu: systemowy katalog **Dokumenty → Atrament → Projects → identyfikator projektu**. System może przekierować Dokumenty do OneDrive. Whiteboard oraz załączniki zapisują się w `whiteboard/`, sceny w `teksty/`. Zapis jest automatyczny i nie korzysta z przeglądarkowego File System Access API. **Folder projektu…** pozwala wybrać inny katalog nadrzędny dla bieżącego projektu.

**Ustawienia → Lokalizacja projektów → Wybierz katalog…** zmienia wspólną lokalizację wszystkich projektów na tym komputerze. Aktualna ścieżka jest widoczna w ustawieniach. Po wyborze aplikacja kopiuje istniejące katalogi projektów (również te z wcześniej wybranych indywidualnych lokalizacji) i używa nowego miejsca dla kolejnych zapisów oraz nowych projektów. Wybór pozostaje po ponownym uruchomieniu. Oryginały pozostają na dysku. Wybierz katalog bez kolidujących podfolderów projektów — aplikacja ich nie nadpisuje, a po błędzie zachowuje dotychczasową lokalizację. Ustawienia i historia pozostają w `%APPDATA%\Atrament`. Późniejszy wybór **Folder projektu…** nadal pozwala ustawić wyjątek dla konkretnego projektu.

Po zmianie nazwy/usunięciu elementu wcześniejszy plik na dysku zostaje zachowany. Bieżący zestaw opisuje `projekt.json`. Aplikacja nie wczytuje automatycznie zewnętrznych zmian w pojedynczych plikach. Do odtworzenia lub przeniesienia projektu służą **Eksportuj ZIP / Importuj projekt** albo Google Drive.

Przed przejściem z wersji przeglądarkowej wyeksportuj w niej ZIP, a następnie wczytaj go w aplikacji. Dane przeglądarki nie są przenoszone automatycznie. Aktualizacja programu nie usuwa projektów. Aby odinstalować, usuń katalog programu i skrót z menu Start; katalogi danych pozostają.

## Eksport Scrivenera (od 1.3.0)

Menu **Scrivener → Importuj pliki Scrivener…** pozwala wskazać cały eksport **Draft/Notes** na urządzeniu lub Google Drive. W jednym panelu sklasyfikujesz TXT/RTF jako elementy struktury, sceny, postacie, miejsca, notatki i katalogi materiałów. **Zapisz / Ctrl+S** po zatwierdzeniu różnic aktualizuje wyłącznie istniejące źródła, zachowując nazwy i formaty. Nowe elementy Atramentu pozostają lokalnie. [Pełna instrukcja, dodatkowa zgoda Google i kopie](../../docs/SCRIVENER.md).

## Google Drive

1. W swoim dotychczasowym projekcie Google Cloud włącz Drive API i skonfiguruj ekran zgody oraz użytkowników testowych.
2. Dodaj klienta OAuth **Desktop app**. Klient typu Web application z wersji przeglądarkowej nie jest zamiennikiem.
3. Pobierz plik JSON klienta. W Atramencie wybierz **Ustawienia → Wczytaj konfigurację Google OAuth…** i wskaż JSON.
4. Wybierz **Połącz Google Drive**. Logowanie odbywa się w systemowej przeglądarce, a odpowiedź wraca przez chwilowy port na `127.0.0.1`. Aplikacja używa PKCE, sprawdza `state` i prosi tylko o `drive.file`.
5. Wybierz zapis **To urządzenie + Google Drive**. **Zapisz / Ctrl+S** synchronizuje od razu. Po połączeniu na drugim urządzeniu wybierz projekt z listy Drive. Od tej pory bieżący projekt jest sprawdzany automatycznie przy starcie, co 30 sekund, po odzyskaniu internetu i po powrocie do okna. Zmiany są wysyłane po 5 sekundach przerwy w pisaniu. Synchronizacja obejmuje sceny, notatki, Whiteboard i załączniki.

Używaj tego samego konta i klientów Windows, Linux, Android i Web w tym samym projekcie Google Cloud. Wersja 1.1.0 zapamiętuje zgodę Google: po pierwszym połączeniu odnawia sesję przy następnym uruchomieniu. Refresh token jest szyfrowany przez Windows DPAPI w `%APPDATA%\Atrament\drive-session.enc`, poza projektami i kopiami. Po aktualizacji starszego wydania połącz konto raz, aby udzielić zgody na odnawianie sesji. Cofnięcie zgody lub wygaśnięcie uprawnień może wymagać ponownego połączenia. Rzeczywiste logowanie wymaga Twojej konfiguracji i zgody Google.

Nowsza wersja z Drive zastępuje pliki lokalne po utworzeniu kopii w historii. Nowsza praca lokalna jest wysyłana. Niezależne zmiany na obu urządzeniach powodują wybór wersji z zachowaniem kopii. Przed zmianą komputera poczekaj na **Zsynchronizowano**; program musi być uruchomiony. Pełny opis: [synchronizacja w README](../../README.md#konfiguracja-google-drive).

Źródło sposobu autoryzacji: [Google OAuth dla aplikacji komputerowych](https://developers.google.com/identity/protocols/oauth2/native-app).
