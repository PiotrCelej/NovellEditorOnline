# Wersje stand-alone

Wspólny interfejs i model danych pozostają w `static/` oraz `templates/`. `static/native.js` wybiera natywny transport. W wydaniach instalacyjnych `storage.js` zapisuje stan, ustawienia i kopie przez hosta, a `project-folder.js` zawsze zapisuje rzeczywiste pliki projektu. Edycja nie wymaga uruchomienia `app.py` ani praw przeglądarki do folderu.

- `desktop/`: Electron z wyłączonym Node w rendererze, context isolation i sandbox; ograniczone IPC; pliki zapisywane atomowo; systemowy wybór folderu; OAuth Desktop przez zewnętrzną przeglądarkę, PKCE i jednorazowy loopback.
- `android/`: natywna Activity Java, lokalne zasoby HTTPS w WebView, prywatny magazyn i natywny Storage Access Framework. Google Drive korzysta z Google Identity Services AuthorizationClient, nie z osadzonej strony logowania.
- `../installers/windows`, `../installers/linux`, `../installers/android`: gotowe paczki, skrypty oraz instrukcje dla użytkownika.

Od Desktop 1.0.1 dostępna jest wspólna lokalizacja projektów w ustawieniach. `NativeStore` zapisuje ją atomowo jako `$projectsRoot` w prywatnym `folders.json`. Zmiana jest wykonywana w kolejce zapisu, po skopiowaniu wszystkich rozpoznanych katalogów projektów, również indywidualnie przypisanych. Oryginały są zachowywane; konflikty nazw, dowiązania symboliczne i katalog docelowy wewnątrz projektu przerywają zmianę. Poprzednia lokalizacja pozostaje aktywna po błędzie. Backend sam otrzymuje ścieżkę z systemowego okna wyboru; renderer nie może przekazać dowolnej ścieżki do operacji migracji. Po zmianie wszystkie projekty używają wspólnego katalogu, z możliwością późniejszego indywidualnego wyboru dla konkretnego projektu. Android nie ma tej opcji.

Wydanie 1.1.0 dla wszystkich platform dodaje automatyczną synchronizację otwartego projektu przy starcie, po odzyskaniu internetu, po aktywowaniu okna i co 30 sekund, a po zmianach po 5 sekundach bezczynności. Wspólny kontroler jest w `static/app.js`, protokół wersji w `static/drive.js`. Windows/Linux zapisują refresh token przez `OAuthSession` w `desktop/oauth-session.cjs` z szyfrowaniem Electron safeStorage (Windows DPAPI, Linux Keyring/KWallet). Backend `basic_text` jest odrzucany; bez bezpiecznego magazynu token istnieje jedynie w pamięci. Do renderera trafia tylko access token. IPC `oauthRestore` nigdy nie otwiera przeglądarki ani okna konfiguracji. Android używa `AuthorizationClient` i przy przywracaniu nie uruchamia resolution wymagającej interakcji. Konto jest sprawdzane po przywróceniu sesji. Nowe urządzenie dostaje listę projektów do wyboru. Testy UI wielu izolowanych urządzeń są w `tests/sync_checks.py`; test natywny sprawdza też szyfrowanie i odnawianie poświadczeń.

Wersje synchronizacji pozostają niezmienne. Publikacja korzenia jest zapisywana lokalnie przed wysłaniem plików, aby ponowienie nie tworzyło duplikatów po przerwaniu pierwszego wysyłania. Jawny wybór rozgałęzienia może opublikować nową wersję z `parent` i dodatkowymi `merge0`, `merge1` itd., uwzględnianymi przez `heads()`. Limit 29 rozgałęzień respektuje 30 prywatnych właściwości Drive na plik. Stare wersje i kopia lokalna są zachowywane. Aktualizuj wszystkie urządzenia przed korzystaniem z tego protokołu rozstrzygania konfliktów.

Wydanie 1.2.0 dodaje `ScrivenerStore` (desktop), `ScrivenerFiles` (Android SAF) i wspólne moduły `static/scrivener*.js`. Import folderu synchronizacyjnego TXT tworzy niezależny projekt, a powiązanie nazw plików jest przenoszone w `project.scrivener`. Uchwyty folderu i lokalizacja Drive pozostają prywatną konfiguracją urządzenia. Zapis istniejących plików wymaga podglądu, kontroli SHA-256 i nie zmienia nazw. Osobna autoryzacja Scrivenera używa zakresu `drive`, zwykła nadal `drive.file`. Dokumentacja i ograniczenia: [Scrivener](../docs/SCRIVENER.md).

Od 1.3.0 import eksportu czyta Draft/Notes, TXT i RTF. `project.scrivener.version=2` przechowuje względne ścieżki oraz role kart/notatek/katalogów; `researchFolders` i `folderId` zachowują grupy opisów. Wybór źródła lokalnego lub Drive jest prywatnym stanem urządzenia. Główny Zapisz dla powiązanego projektu otwiera podgląd zmian źródeł. RTF jest zapisywany jako tekst Unicode RTF; nietknięte pliki nie są przepisywane. Obie implementacje natywne dopuszczają tylko istniejące pliki z Draft/Notes, odrzucają zmianę typu TXT/RTF i zachowują kopie oryginałów.

## Budowanie na Windows

Wersja 1.3.1 przechowuje cel i dzienne wyniki netto w `project.writingStats`, zapisywanym w `projekt.json`. Moduł `static/writing-stats.js` liczy tekst wyświetlany wyłącznie w unikalnych plikach scen. Zmiany z edytora i usunięcie pliku naliczają różnicę; import i synchronizacja aktualizują tylko sumę. Dzień jest lokalny dla urządzenia, reset widoku następuje o północy. Test: `python tests/writing_stats_checks.py`.

Potrzebny Python 3.10+ i internet do pobrania oficjalnych środowisk. Z katalogu repozytorium:

```powershell
python tools/bootstrap_standalone.py
python tools/setup_android.py
python tools/package_desktop.py
python tools/build_android.py
python tools/check_packages.py
python tools/test_desktop.py
```

`setup_android.py` akceptuje standardowe licencje pobieranych narzędzi Android SDK. Toolchain i cache trafiają do ignorowanego `.build-tools/`, wyniki pośrednie do `.build-work/`. Android SDK 35, AGP 8.9.1, Gradle 8.14.3 i JDK 21; wersja Electron oraz sumy pobranych plików są zapisane w `.build-tools/versions.json` i Windows `BUILD.json`. Pobierane środowiska są sprawdzane SHA-256 względem sum dostawcy. Aktualizacja wersji Electron wymaga ponownego budowania i testów obu pakietów komputerowych.

Klucz Android i jego hasło są tworzone lokalnie jako `.build-tools/android-signing.p12` i `.build-tools/android-signing-password.txt`. Zachowaj ich prywatną kopię: utrata klucza uniemożliwi aktualizację istniejącej instalacji i wymusi nową konfigurację OAuth SHA-1. Klucz oraz hasło nigdy nie trafiają do APK, instrukcji ani kontroli wersji. Publiczny certyfikat jest publikowany w `installers/android/CERTIFICATE.txt`.

Linux `.deb` jest składany z oficjalnej dystrybucji ELF Electron. Sprawdzane są format ar/tar, dołączone zasoby, architektura i uprawnienia sandbox. Uruchomienie na Linuxie oraz na rzeczywistym Androidzie wymaga osobnego środowiska testowego. Test Windows używa osobnego profilu i katalogu `.test-artifacts/native-*`, bez danych użytkownika.

## Zgodność i synchronizacja

Format projektu, ZIP i protokół wersji Drive pozostają wspólne. Klienci OAuth platform powinny należeć do jednego projektu Google Cloud. Do testu rzeczywistego logowania potrzebne są klient Desktop JSON, klient Android z właściwym SHA-1 oraz zgoda konta. Automatyczne testy Drive używają atrap REST; test Desktop sprawdza też losowy `state`, callback oraz PKCE bez konta Google.

Wersja przeglądarkowa nadal działa i służy m.in. do eksportu wcześniejszych danych. Nie współdzieli natywnego magazynu. Zmiany w źródłach nie zmieniają już zbudowanych instalatorów: po każdej zmianie trzeba zbudować je ponownie. Binarne paczki są ignorowane w Git; źródła i skrypty budowania są wersjonowane.
