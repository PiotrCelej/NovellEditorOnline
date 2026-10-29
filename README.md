# Atrament — pracownia opowieści

Responsywna aplikacja do pisania powieści i opowiadań. Interfejs jest dostępny po polsku (domyślnie), angielsku, niemiecku, francusku i hiszpańsku. Treść projektu pozostaje w języku autora. Wspólny edytor nie wymaga zewnętrznych fontów ani bibliotek edytora. Gotowe wersje stand-alone zapisują pliki przez system operacyjny; dotychczasowa wersja przeglądarkowa pozostaje dostępna.

## Gotowe aplikacje stand-alone

Trzy osobne katalogi zawierają pliki instalacyjne, skrypty oraz instrukcje:

| System | Pakiet | Instalacja i konfiguracja |
|---|---|---|
| Windows 10/11 x64 | `installers/windows/Atrament-Windows-x64.zip` | [Instrukcja Windows](installers/windows/README.md), `install.cmd` / `install.ps1` |
| Linux x86_64, Ubuntu 22.04+ / Debian 12+ | `installers/linux/atrament_1.3.1_amd64.deb` | [Instrukcja Linux](installers/linux/README.md), `sh install.sh` |
| Android 8.0+, tablet 600 dp+ | `installers/android/Atrament-Android-tablet.apk` | [Instrukcja Android](installers/android/README.md), instalacja APK lub skrypt ADB |

Wersje komputerowe zawierają Electron/Chromium oraz Node.js i nie wymagają Pythona, serwera ani zewnętrznej przeglądarki do edycji. Android używa systemowego WebView i natywnych interfejsów plików. Na wszystkich platformach sceny, notatki i załączniki zapisują się jako osobne pliki bez przeglądarkowego File System Access API. Domyślny folder jest tworzony automatycznie; własny wybierzesz przez **Folder projektu…**. Układ Androida jest przeznaczony dla tabletów.

Na Windows i Linux wspólny katalog dla wszystkich projektów zmienisz w **Ustawienia → Lokalizacja projektów → Wybierz katalog…**. Istniejące katalogi są kopiowane, oryginały pozostają na dysku, a nowa lokalizacja jest zapamiętywana i obejmuje także przyszłe projekty. Pliki istniejące w miejscu docelowym nie są nadpisywane. Ta opcja nie dotyczy Androida.

Synchronizacja Google Drive pozostaje dostępna. Desktop używa klienta OAuth **Desktop app**, systemowej przeglądarki i PKCE; Android — klienta **Android** z odciskiem certyfikatu oraz natywnego okna Google. Konfiguracja klientów Web, Desktop i Android powinna należeć do tego samego projektu Google Cloud. Szczegóły są w instrukcjach każdej platformy. Tokenów sesji nie zapisujemy w projekcie.

Wcześniejsze dane z przeglądarki przenieś przez **Eksportuj ZIP**, a potem **Importuj projekt** w nowej aplikacji. Instalator nie przenosi ich automatycznie. Przed odinstalowaniem Androida wyeksportuj ZIP lub zapisz projekt we współdzielonym folderze/Drive, ponieważ Android usuwa prywatne dane odinstalowywanej aplikacji.

[Budowanie i architektura aplikacji natywnych](native/README.md). Binarne pakiety są generowane lokalnie i ignorowane w Git. Sumy kontrolne są w `SHA256SUMS.txt` w każdym katalogu instalacyjnym, a zakres sprawdzeń opisuje `installers/BUILD-REPORT.json`.

## Uruchomienie na Windowsie i Linuksie

Wymagany Python 3.10 lub nowszy oraz aktualna przeglądarka (zalecany Chrome, Edge lub Firefox).

```powershell
# Windows, w katalogu projektu
python app.py
```

```sh
# Linux
python3 app.py
```

Otwórz **http://localhost:8000**. Zmiana portu: `python app.py --port 8080`.
Serwer domyślnie nasłuchuje tylko na komputerze lokalnym. Udostępnia jedynie interfejs, a nie cały katalog projektu. Nie przechowuje tekstów ani tokenów użytkownika.

## Android i instalacja PWA

Na komputerze możesz wybrać „Zainstaluj Atrament” z menu Chrome/Edge. Na Androidzie otwórz aplikację w Chrome i wybierz **Zainstaluj aplikację / Dodaj do ekranu głównego**. Po pierwszym udanym wczytaniu i przygotowaniu pamięci offline aplikacja uruchamia się bez internetu, także po zamknięciu.

Telefon musi najpierw otworzyć aplikację pod **adresem HTTPS**. `http://localhost` na telefonie oznacza sam telefon, a zwykły HTTP po adresie IP komputera nie pozwala instalować PWA ani korzystać z service workera. Możesz:

- udostępnić statyczne pliki na własnym hostingu HTTPS: `templates/index.html` jako `/index.html`, katalog `static/` bez zmiany nazwy oraz `static/sw.js` i `static/manifest.webmanifest` w katalogu głównym;
- uruchomić serwer w zaufanej sieci z certyfikatem, któremu ufa również telefon:

```sh
python app.py --host 0.0.0.0 --cert cert.pem --key key.pem
```

Wejdź na telefonie na adres HTTPS komputera. Dostęp przez sieć może wymagać otwarcia wybranego portu w zaporze. Google OAuth dodatkowo wymaga dozwolonego pochodzenia HTTPS zarejestrowanego w Google Cloud; do pracy na wielu urządzeniach najwygodniejsza jest własna domena HTTPS.

## Pisanie i organizacja

- Komunikaty zapisu i synchronizacji zajmują stałą, małą ramkę między nazwą sceny a licznikiem słów w nagłówku. Nie przesuwają pisanego tekstu. Pasek postępu jest widoczny tylko przy operacjach wywołanych ręcznie; autozapis i automatyczna synchronizacja działają bez paska i bez wysuwania narzędzi w trybie skupienia.

- W górnym menu znajduje się klikalny licznik **słowa dzisiaj/cel dzienny (wszystkie słowa)**, np. `80/500 (12 340)`. Kliknięcie pozwala ustawić cel dla bieżącego projektu; puste pole usuwa cel i wyświetla `N`. Dzień trwa od północy do północy według lokalnego czasu urządzenia, także przy zmianie czasu. Wynik dzienny jest liczony netto: dopisanie 100 słów i skasowanie 20 daje 80. Usuwanie starszego tekstu może dać wynik ujemny; cofanie i ponawianie edycji odpowiednio aktualizuje wynik. Liczone są wyłącznie teksty plików przypisanych do scen, każdy plik jeden raz. Notatki, opisy postaci i miejsc oraz tytuły elementów drzewa są pomijane. Import, otwarcie projektu i synchronizacja nie dopisują słów do wyniku dnia. Usunięcie całego pliku sceny odejmuje jego słowa; usunięcie samego elementu drzewa zachowuje plik i nie jest edycją tekstu. Cel i historia dziennych wyników są zapisane w `projekt.json`, osobno dla każdego projektu, oraz przenoszone w ZIP i synchronizacji Drive. Starsze projekty zaczynają od zera i bez ustawionego celu.

- W górnym menu znajduje się klikalny licznik **słowa dzisiaj/cel dzienny (wszystkie słowa)**, np. `80/500 (12 340)`. Kliknięcie pozwala ustawić cel dla bieżącego projektu; puste pole usuwa cel i wyświetla `N`. Dzień trwa od północy do północy według lokalnego czasu urządzenia, także przy zmianie czasu. Wynik dzienny jest liczony netto: dopisanie 100 słów i skasowanie 20 daje 80. Usuwanie starszego tekstu może dać wynik ujemny; cofanie i ponawianie edycji odpowiednio aktualizuje wynik. Liczone są wyłącznie teksty plików przypisanych do scen, każdy plik jeden raz. Notatki, opisy postaci i miejsc oraz tytuły elementów drzewa są pomijane. Import, otwarcie projektu i synchronizacja nie dopisują słów do wyniku dnia. Usunięcie całego pliku sceny odejmuje jego słowa; usunięcie samego elementu drzewa zachowuje plik i nie jest edycją tekstu. Cel i historia dziennych wyników są zapisane w `projekt.json`, osobno dla każdego projektu, oraz przenoszone w ZIP i synchronizacji Drive. Starsze projekty zaczynają od zera i bez ustawionego celu.

- Przycisk **Kontrast** obok **Zapisz** w prawym górnym rogu włącza czarny tekst interfejsu i podnosi drobne napisy do co najmniej **12 px**. Większe nagłówki zachowują rozmiar. Ponowne kliknięcie przywraca standardowy wygląd; wybór jest zapamiętany na urządzeniu. Rozmiar i powiększenie tekstu powieści pozostają ustawiane niezależnie.

- Na komputerze panel domyślnie zajmuje 1/3 ekranu, edytor 2/3. Szerokość panelu zmienisz, przeciągając jego prawą krawędź; ustawienie zostaje zapamiętane na urządzeniu. Możesz również ustawić fokus na krawędzi klawiszem Tab i używać strzałek lewo/prawo (z Shift — większy krok), Home/End lub Enter, aby przywrócić domyślną szerokość. Dwuklik na krawędzi również przywraca domyślny podział. Na telefonie panel wysuwa się przyciskiem menu.
- Lista elementów w panelu ma własny pionowy pasek przewijania. Nagłówek projektu, wyszukiwarka i ustawienia pozostają dostępne podczas przewijania długich list bohaterów i miejsc.
- Drzewo ma jeden korzeń powieści. Akty, części, rozdziały, sceny i grupy można zagnieżdżać dowolnie. Właściwości elementu pozwalają zmienić rodzica, kolejność i powiązany plik. Usunięcie elementu drzewa zachowuje pliki tekstowe.
- Edytor obsługuje normalny tekst, pogrubienie, kursywę, nagłówki, kopiowanie, wycinanie, wklejanie, cofanie i ponawianie. Skróty: **Ctrl/Cmd+S**, **Ctrl/Cmd+B**, **Ctrl/Cmd+I**, **Ctrl/Cmd+Z**, **Ctrl+C/X/V**; natywne menu zaznaczenia działa również na telefonie. Pasek narzędzi udostępnia te same podstawowe operacje. `Esc` wyłącza skupienie, `/` poza edytorem otwiera wyszukiwanie materiałów.
- Przycisk **Wklej** obok kopiowania i wycinania pobiera tekst ze schowka i wstawia go w miejscu kursora. Zaznaczony fragment zostaje zastąpiony; wklejenie można cofnąć. Pozycja kursora jest zachowana również podczas oczekiwania na zgodę przeglądarki. Wklejamy czysty tekst, zachowując podziały wierszy; HTML ze schowka nie jest wykonywany. Odczyt schowka wymaga HTTPS lub localhost i może wymagać zgody przeglądarki ([Clipboard API](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard/readText)). Przy odmowie aplikacja wyświetla podpowiedź użycia Ctrl+V lub natywnego menu Wklej. Jeśli podczas odczytu zmienisz scenę, operacja zostanie przerwana.
- Pliki `.txt` są w UTF-8. Obsługiwany podzbiór Markdown obejmuje akapity, podziały wiersza, `**pogrubienie**`, `*kursywę*`, ich połączenie oraz nagłówki `#`–`######`. Surowy HTML jest zwykłym tekstem, a wklejanie przyjmuje czysty tekst. Inne konstrukcje Markdown, np. tabele i listy, pozostają tekstem. Widok nie wyświetla znaczników obsługiwanego formatowania.
- Bohaterowie mają imię, grupę (główni, drugoplanowi, poboczni), odmiany/synonimy i opis. Miejsca mają nazwę, odmiany/synonimy i opis. Odmiany wpisujesz samodzielnie; aplikacja ich nie zgaduje.
- Rozpoznawanie obejmuje wyłącznie nazwy i aliasy z kart, ignoruje wielkość liter i uwzględnia polskie litery oraz granice słów. Bohaterowie mają zielone, miejsca żółte tło. Dłuższa nazwa wygrywa, gdy wpisy się pokrywają. Usunięcie karty usuwa jej wyróżnienia, zachowując tekst. Nowe przeglądarki używają CSS Custom Highlight API, starsze mają wariant z elementami `mark`.
- Przycisk **Podświetlanie wł./wył.** na pasku edytora włącza lub wyłącza jednocześnie kolory bohaterów i miejsc. Ustawienie jest zapamiętywane i odpowiada przełącznikowi w ustawieniach aplikacji.
- W **Ustawienia → Wygląd edytora** wybierzesz rozmiar tekstu od **8 do 32 px co 2 px** oraz **Język interfejsu: Polski / English / Deutsch / Français / Español**. Preferencje są zapamiętywane na urządzeniu. Zmiana języka nie zmienia nazw elementów projektu, tekstów ani formatowania. Wszystkie pięć języków jest dostępnych offline.
- Przyciski **− / 100% / +** w prawym dolnym rogu zmieniają powiększenie **samego tekstu sceny** od 50% do 250%, co 10 punktów procentowych. Rozmiary paneli, notatek i narzędzi pozostają stałe. Kliknięcie wartości procentowej przywraca 100%. Podczas pisania działają również **Ctrl/Cmd + plus**, **Ctrl/Cmd + minus** i **Ctrl/Cmd + 0** (także w trybie skupienia). Powiększenie jest zapamiętywane na urządzeniu i służy tylko do wyświetlania: nie zmienia treści plików ani odnośników notatek. Rozmiar z ustawień jest podstawą dla 100%.
- **Tryb skupienia** (⛶) ukrywa panel boczny i pasek stanu oraz prosi przeglądarkę o pełny ekran z ukrytym interfejsem nawigacji. Pasek narzędzi i nagłówek chowają się nad górną krawędzią; najedź na tę krawędź lub dotknij jej, aby je wysunąć. Po odejściu od narzędzi chowają się ponownie. Narzędzia pozostają dostępne także klawiszem Tab. Ikona **Zamknij pełny ekran** obok trzykropkowego menu sceny pozostaje zawsze widoczna w prawym górnym rogu, także po schowaniu narzędzi i przewinięciu tekstu. Przywraca standardowy widok aplikacji z panelem bocznym i paskiem stanu. Skupienie można zakończyć również klawiszem Esc. Jeśli przeglądarka nie udostępnia pełnego ekranu albo odmawia przełączenia, skupienie działa w bieżącym oknie i wyświetla stosowny komunikat. Widoczność pasków systemowych ostatecznie zależy od przeglądarki i systemu. Implementacja korzysta ze standardowego [Fullscreen API](https://developer.mozilla.org/en-US/docs/Web/API/Element/requestFullscreen).
- Przykładowy projekt pozwala od razu wypróbować aplikację. Kliknij kartę projektu → **Nowy projekt**, aby zacząć od pustej sceny.

## Notatki do scen i fragmentów tekstu

Przycisk **▤ Notatki** na górnym pasku otwiera lub chowa panel po prawej stronie. Domyślnie panel jest schowany. Po otwarciu zajmuje część miejsca edytora i pozostaje widoczny podczas przechodzenia między scenami. Pokazuje tylko notatki przypisane do bieżącego pliku sceny; jeśli nie ma żadnych notatek, lista jest pusta. Otwarcie panelu i jego szerokość są zapamiętywane na urządzeniu.

- Kliknij **✎+** na pasku edytora albo **+** w panelu, aby dodać notatkę do bieżącej sceny.
- Aby opisać fragment, najpierw zaznacz tekst, potem kliknij **✎+**. Okno pokaże cytat i zaznaczoną opcję powiązania z fragmentem. Wyłączenie tej opcji tworzy zwykłą notatkę do całej sceny.
- Kliknięcie cytatu w notatce przenosi do odpowiedniego miejsca i zaznacza fragment. Notatki można edytować oraz usuwać przyciskami na ich kartach. Licznik obok sceny lub pliku pozwala otworzyć jego notatki bezpośrednio z lewego panelu.
- Szerokość panelu notatek zmienia się przez przeciąganie **lewej krawędzi**. Działa również obsługa klawiaturą: Tab do krawędzi, strzałka w lewo rozszerza panel, w prawo zwęża; Shift zwiększa krok, Home/End wybiera skrajny rozmiar, Enter lub dwuklik przywraca domyślną szerokość. Na telefonie panel również pozostaje obok tekstu i można go zwęzić albo schować.

Powiązania odnoszą się do widocznego tekstu, więc znaczniki Markdown nie przesuwają odnośników. Dopisywanie tekstu przed fragmentem przesuwa powiązanie; edycja wewnątrz fragmentu aktualizuje cytat. Usunięcie lub zastąpienie całego fragmentu zachowuje notatkę i ostatni cytat, z komunikatem o nieaktualnym powiązaniu. Przy niejednoznacznej zmianie aplikacja zachowuje notatkę bez przypisywania jej do przypadkowego wystąpienia tych samych słów. Cofnięcie zmiany może przywrócić odnośnik, jeśli cytat i jego otoczenie pasują jednoznacznie.

Notatki są przypisane do identyfikatora pliku sceny. Zmiana nazwy pliku albo przeniesienie sceny w drzewie zachowuje notatki. Usunięcie elementu drzewa zachowuje plik i notatki; usunięcie pliku usuwa też jego notatki, po utworzeniu kopii projektu w historii lokalnej. Gdy ten sam plik jest podpięty do kilku elementów drzewa, korzystają one ze wspólnych notatek tego pliku.

Notatki zapisują się automatycznie lokalnie i są uwzględniane w historii, eksporcie/importowaniu ZIP oraz synchronizacji Google Drive. Archiwum zawiera dodatkowy plik **`notatki.txt`** z tekstami notatek, identyfikatorami scen i opisami powiązań (tekstowy JSON). Starsze projekty i archiwa bez tego pliku otwierają się z pustą listą notatek.

## Whiteboard — notatki ogólne i załączniki

Sekcja **Whiteboard** pod **Miejscami** przechowuje materiały do całego projektu, niezależne od scen, bohaterów i miejsc.

- **+** tworzy notatkę z tytułem i tekstem. Kliknięcie notatki otwiera edycję; zapis tworzy osobny plik UTF-8 `.txt`. Można ją również pobrać lub usunąć.
- **Dołącz pliki…** pozwala dodać kilka plików w dowolnym formacie, np. PDF, obrazy, dokumenty, nagrania lub archiwa. Aplikacja zachowuje oryginalne bajty. Kliknięcie załącznika otwiera jego kartę z pobieraniem i usuwaniem; plik otwierasz we właściwej aplikacji na urządzeniu.
- Wyszukiwanie w lewym panelu obejmuje tytuły i teksty notatek oraz nazwy załączników. Powtarzające się nazwy otrzymują kolejny numer, bez nadpisywania wcześniejszych materiałów.
- Whiteboard jest częścią zapisu lokalnego, historii kopii, eksportu/importu ZIP i wersji synchronizowanych z Google Drive. Łączny rozmiar eksportowanego projektu jest ograniczony do 100 MB. Starsze projekty otwierają się z pustym Whiteboard.

**Folder projektu…** w tej sekcji pozwala zapisywać rzeczywiste pliki na dysku w Chrome i Edge przez HTTPS lub localhost. Wskaż katalog nadrzędny i zezwól na zapis: aplikacja utworzy w nim podfolder `Atrament-<tytuł>-<identyfikator>`, a następnie będzie automatycznie zapisywać tam kolejne zmiany. Uprawnienie jest zapamiętywane dla projektu na tym urządzeniu; po ponownym uruchomieniu przeglądarka może poprosić o ponowny wybór folderu. Błąd dostępu do dysku jest zgłaszany, a kopia w przeglądarce zostaje zachowana. Importowany projekt nie dziedziczy dostępu do folderu wcześniejszego projektu. Zapis do folderu nie usuwa wcześniej zapisanych plików, także po zmianie nazwy lub usunięciu materiału z projektu.

Folder na dysku i eksport ZIP mają tę samą strukturę:

```text
projekt.json
bohaterowie.txt
miejsca.txt
notatki.txt
teksty/
  pierwsza-scena.txt
whiteboard/
  Plan research.txt
  mapa.pdf
  inspiracja.png
```

Bez wyboru folderu dane są przechowywane w przeglądarce. W przeglądarkach bez obsługi wyboru folderu użyj **Eksportuj ZIP**, aby zapisać komplet materiałów razem na dysku. Sam katalog nie jest automatycznie wczytywany po zewnętrznej edycji plików; do przenoszenia projektu między urządzeniami służą ZIP lub Google Drive.

## Import eksportu Scrivenera: Draft i Notes

W **Scrivener → Importuj pliki Scrivener…** wybierz cały katalog eksportu na dysku lokalnym albo Google Drive. Aplikacja pobierze pliki TXT/RTF z podkatalogów **Draft** i **Notes**. W jednym oknie przypisz każdemu plikowi rolę: część, rozdział, katalog, scena, postać, miejsce lub notatka. Dostępne są też katalogi grupujące postacie i miejsca. Pusty plik może mieć dowolną z tych ról; użytkownik decyduje.

**Zapisz / Ctrl+S** pokazuje różnice i po zatwierdzeniu aktualizuje istniejące źródła w tym samym eksporcie. Nazwy, katalogi oraz rzeczywisty format TXT/RTF pozostają zachowane. Nowe elementy Atramentu nie tworzą plików w eksporcie. Nietknięte RTF pozostają bez zmian; edycja opisów zapisuje tekst i akapity RTF bez odtwarzania stylów czcionek. Praca lokalna jest zachowana również przy braku internetu.

Przy uruchomieniu Atrament sprawdza zmiany w powiązanych źródłach. Zmienione pliki można zaimportować po przejrzeniu różnic, a nowym przypisać role i rodziców, dołączając je do bieżącego projektu. Tę samą kontrolę wywołuje **Scrivener → Synchronizuj ze źródłami Scrivenera…**. Anulowane zmiany pozostają do późniejszego sprawdzenia; przed importem powstaje kopia w historii.

[Pełna instrukcja, formaty, kopie i dostęp do Google Drive](docs/SCRIVENER.md).

## Pliki tłumaczeń

Każdy język ma własny moduł o nazwie odpowiadającej kodowi języka:

```text
static/locales/pl.js   # polski — język domyślny
static/locales/en.js   # angielski
static/locales/de.js   # niemiecki
static/locales/fr.js   # francuski
static/locales/es.js   # hiszpański
static/i18n.js         # wybór języka, parametry komunikatów i tłumaczenie elementów HTML
```

Słowniki zawierają te same klucze, np. `settings.language`, i identyczne parametry, np. `{count}` lub `{title}`. Obejmują etykiety, tytuły, podpowiedzi, dostępne nazwy przycisków, okna dialogowe oraz komunikaty aplikacji, zapisu i synchronizacji. Daty, liczby i odmiana licznika słów odpowiadają wybranemu językowi. W plikach aplikacji wywołuj `t('klucz', {parametr: wartość})`; w stałym HTML używaj `data-i18n="klucz"` lub np. `data-i18n-aria-label="klucz"`. Aby dodać język, utwórz analogiczny moduł, zarejestruj go w `i18n.js`, dodaj opcję do ustawień i uwzględnij plik w pamięci offline w `sw.js`.

Nazwy technicznych plików projektu (`projekt.json`, `bohaterowie.txt`, `miejsca.txt`, `notatki.txt`) pozostają stałe, aby archiwa i synchronizacja zachowywały zgodność. Przykładowa powieść pozostaje polskim tekstem niezależnie od języka interfejsu.

## Zapis, eksport i kopie

Zmiany zapisują się automatycznie lokalnie w **IndexedDB przeglądarki**. Zapis do katalogu Windows/Linux wymaga wcześniejszego wyboru **Folderu projektu** w sekcji Whiteboard. **Pobierz .txt** zapisuje bieżący tekst jako fizyczny plik. **Eksportuj ZIP** zapisuje całą powieść, wraz z Whiteboard:

```text
projekt.json          # tytuł, drzewo, kolejność, powiązania scen i plików
bohaterowie.txt        # wszystkie karty bohaterów (tekstowy JSON)
miejsca.txt            # wszystkie opisy miejsc (tekstowy JSON)
notatki.txt            # notatki scen i fragmentów (tekstowy JSON)
teksty/
  pierwsza-scena.txt   # tekst z formatowaniem Markdown
  szkic.txt
```

ZIP można ponownie wczytać na dowolnym urządzeniu. Aplikacja czyta własne archiwa bez kompresji oraz zwykłe archiwa Deflate, jeśli przeglądarka obsługuje `DecompressionStream`. Limit całego importu wynosi 100 MB; pojedynczego importowanego tekstu 10 MB. Import tekstów przyjmuje UTF-8 `.txt` i `.md`. Import ZIP sprawdza strukturę, odwołania, cykle drzewa, ścieżki i sumy kontrolne.

Historia lokalna przechowuje maksymalnie 20 kopii: przy uruchomieniu, przed zmianą projektu, przed usunięciem danych i co pięć minut aktywnej pracy. Przywrócona kopia jest osobnym projektem. Przeglądarki z Web Locks API blokują równoczesne edytowanie w dwóch kartach. Zapis awaryjny przy ukryciu/zamknięciu strony uzupełnia IndexedDB.

Pamięć jest związana z **przeglądarką i dokładnym adresem aplikacji** (protokół, domena, port). `localhost` i `127.0.0.1` to różne miejsca przechowywania danych. Czyszczenie danych witryny lub tryb prywatny może usunąć lokalne projekty. Eksportuj ZIP lub korzystaj z synchronizacji, aby mieć kopię poza przeglądarką.

## Konfiguracja Google Drive

Nie trzeba konfigurować Google do pracy lokalnej.

1. Utwórz projekt w [Google Cloud Console](https://console.cloud.google.com/), włącz **Google Drive API** i skonfiguruj ekran zgody OAuth. W trybie testowym dodaj swoje konta jako użytkowników testowych.
2. Utwórz **OAuth Client ID → Web application**. W **Authorized JavaScript origins** dodaj `http://localhost:8000` i/lub używaną domenę HTTPS. Adres musi dokładnie odpowiadać temu, z którego otwierasz aplikację. Ten przepływ nie wymaga Client Secret ani endpointu przekierowania.
3. W Atramencie otwórz **Ustawienia**, wpisz identyfikator kończący się na `.apps.googleusercontent.com` i wybierz **Połącz Google Drive**. Zezwól na okno logowania Google i dostęp do plików aplikacji.
4. Wybierz zapis **To urządzenie + Google Drive**. Po połączeniu aplikacja sprawdzi projekty na koncie. Nowy, bieżący projekt możesz wysłać przez **Zapisz / Ctrl+S**. Utworzy to folder `Atrament · Tytuł projektu` w Twoim Drive.
5. Na drugim urządzeniu połącz **to samo konto Google**. Aplikacja pokaże listę projektów: wybierz **Otwórz** przy właściwym. Pliki zostaną pobrane i zapisane lokalnie. Od tego momentu bieżący projekt synchronizuje się automatycznie na obu urządzeniach.

Powyższy klient **Web application** dotyczy wersji przeglądarkowej. Windows i Linux wymagają klienta **Desktop app** i wczytania jego JSON, a Android klienta **Android** dla pakietu i certyfikatu APK. Klienci wszystkich urządzeń muszą należeć do **tego samego projektu Google Cloud**. Instrukcje dla wersji instalacyjnych: [Windows](installers/windows/README.md), [Linux](installers/linux/README.md), [Android](installers/android/README.md).

Aplikacja korzysta z zakresu `drive.file` i [Drive REST API](https://developers.google.com/workspace/drive/api/guides/manage-uploads). Nie przyjmuje hasła Google. W przeglądarce używa [Google Identity Services, token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model): token pozostaje w pamięci i po restarcie wymaga połączenia przyciskiem. Windows/Linux korzystają z [OAuth dla aplikacji komputerowych](https://developers.google.com/identity/protocols/oauth2/native-app) i odnawiają sesję automatycznie. Refresh token jest szyfrowany systemowo, poza projektami, ZIP i Drive. Windows używa DPAPI; Linux wymaga działającego GNOME Keyring lub KWallet. Bez bezpiecznego magazynu sesja działa do zamknięcia programu. Android [ponawia autoryzację przez usługi Google](https://developer.android.com/identity/authorization); jeśli Google wymaga interakcji, aplikacja prosi o ponowne połączenie. Wylogowanie usuwa lokalne poświadczenie i próbuje cofnąć dostęp w Google.

Synchronizacja bieżącego projektu uruchamia się **przy starcie, co 30 sekund, po powrocie internetu i po powrocie do aplikacji**. Pisanie zapisuje się lokalnie po około 300 ms, a zmiany są wysyłane po **5 sekundach przerwy**. **Zapisz / Ctrl+S** sprawdza i synchronizuje od razu. Gdy okno jest ukryte albo trwa edycja w dialogu, automatyczne sprawdzenie czeka na powrót. Synchronizacja działa podczas uruchomienia aplikacji; zamknięty program nie wysyła danych. Przed przejściem na drugie urządzenie poczekaj na **Zsynchronizowano**. Brak internetu i błędy API zachowują lokalną pracę; ponowienia po błędzie są stopniowo opóźniane do 5 minut. Przycisk Zapisz pozwala spróbować od razu.

Jeśli zmieniła się tylko wersja na Drive, aplikacja pobiera ją, wykonuje kopię poprzedniej pracy w historii i zapisuje aktualne pliki lokalnie. Jeśli zmieniła się tylko wersja lokalna, wysyła ją. Jeśli obie strony mają własne zmiany od ostatniej wspólnej wersji, pokazuje konflikt i zachowuje obie. Numer wersji i wspólna historia rozstrzygają kierunek, a nie zegar urządzenia. Na nowym urządzeniu lista projektów wymaga jednorazowego wyboru; inny lokalny projekt nie jest samoczynnie zastępowany. Synchronizowany jest **bieżący otwarty projekt**, nie wszystkie katalogi na dysku. Zewnętrzna edycja pojedynczych plików nadal nie jest automatycznie importowana.

Każdy zapis do Drive tworzy niezmienną wersję w podfolderze daty. Wersja zawiera rzeczywiste `.txt` i `projekt.json`; dopiero po wysłaniu wszystkich plików otrzymuje znacznik kompletności. Starsze wersje i niedokończone wysyłania nie są automatycznie usuwane. Zajmują miejsce w Drive. Równoczesny zapis z dwóch urządzeń tworzy zachowane rozgałęzienia, a następna synchronizacja pokazuje wybór wersji. W razie konfliktu możesz pobrać wybraną wersję (z kopią obecnej pracy) albo utworzyć osobny projekt. Wybór spośród kilku rozgałęzień publikuje nową wspólną wersję, zachowując wcześniejsze pliki. Nie ma automatycznego scalania tekstu. Używaj nowego wydania na wszystkich urządzeniach. Nie edytuj ręcznie plików wewnątrz ukończonej wersji na Drive — służą jako kopie synchronizacji.

Nie ma możliwości sprawdzenia prawdziwego logowania i zapisu na Twoim koncie bez Twojego Client ID i zgody Google. Testy symulują REST API, w tym przerwane wysyłanie, konflikty, pobieranie i przypisanie do konta.

## Testowanie

```sh
python -m unittest discover -s tests -v
```

Testy HTTP nie wymagają dodatkowych pakietów. Testy przeglądarkowe wymagają Playwright i Edge (Windows) lub Chromium:

```sh
python -m pip install -r requirements-dev.txt
python -m playwright install chromium
python tests/browser_checks.py
```

Skrypt sam uruchamia serwer na wolnym porcie, wybiera zainstalowany Edge albo Chromium i używa osobnego kontekstu testowego. Nie otwiera profilu użytkownika. Testuje formatowanie i Markdown, dopasowania nazw, zapis po odświeżeniu, edycję offline, archiwa, drzewo, import, układ mobilny i protokół synchronizacji z atrapą Drive. Sprawdza również wszystkie opcje rozmiaru tekstu, język angielski, niemiecki, francuski i hiszpański, przełączanie i zapamiętywanie języka offline, zachowanie tekstów podczas zmiany języka oraz pełny ekran, ukrywanie i wysuwanie narzędzi i zachowanie po odmowie pełnego ekranu. Testy notatek obejmują powiązania z plikami i zaznaczeniami, Unicode, zakresy przez formatowanie i akapity, edycję i cofanie zmian tekstu, trwałość panelu, jego szerokość, przenoszenie notatek w ZIP, zgodność ze starszymi projektami, zapis offline i przesyłanie notatek przez atrapę Drive. Test jednostkowy sprawdza zgodność kluczy i parametrów wszystkich słowników oraz brak zduplikowanych kluczy. Zrzuty trafiają do ignorowanego `.test-artifacts/`.

Po zmianie plików interfejsu zwiększ wersję `CACHE` w `static/sw.js`. Istniejąca karta kończy pracę na dotychczasowej wersji; aplikacja informuje o gotowej aktualizacji. Zapisz pracę, zamknij wszystkie karty i okna Atramentu, a następnie otwórz aplikację ponownie pod tym samym adresem. Kolejna sesja korzysta z nowego kompletu plików. Serwer produkcyjny powinien zachować nagłówki bezpieczeństwa z `app.py` i serwować `sw.js` bez długiego cache HTTP.
