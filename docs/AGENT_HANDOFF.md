Dokument przekazania projektu Atrament kolejnemu zespołowi agentów. Stan zweryfikowany 29 grudnia 2026.

Repozytorium znajduje się w `C:\use\workspace\NovellEditorOnline`. Środowiskiem roboczym jest Windows i PowerShell, ze strefą Europe/Warsaw. Bieżąca gałąź to `main`. Przed edycją sprawdź `git status --short` oraz odpowiednie różnice. Na początku poprawki z 29 grudnia jedyną zastaną zmianą były dwa dodatkowe puste wiersze na końcu `static/editor.js`; zostały zachowane. Zachowuj zastane zmiany użytkownika i innych agentów.

Zadaniem Atramentu jest otwieranie lokalnych tekstów zsynchronizowanych lub wyeksportowanych ze Scrivenera, przypisywanie ich do struktury użytkownika oraz edytowanie i zapisywanie źródeł. Obsługiwane są TXT i tekstowy RTF w katalogu głównym oraz w Draft i Notes. Pełny zakres produktu i ograniczenia formatów opisuje [instrukcja Scrivenera](SCRIVENER.md).

Mapowania, struktura, komentarze i statystyki projektu są w `Notes/atrament.json`. Edycja, autozapis i ręczny zapis aktualizują oryginalne pliki. Sekcja Inne jest dostępna tylko do odczytu. Zewnętrzna zmiana źródła blokuje nadpisanie. Aktualny zakres dotyczy katalogu synchronizacji tekstowej, a wewnętrzne pakiety .scriv i .scrivx pozostają poza obsługą aplikacji.

Pierwotne zlecenie przewidywało maksymalnie dziesięć pętli Tester → Developer → Koordynator. Zakończono pięć raportowanych iteracji usprawnień, a następnie poprawiono cel dzienny, Enter i odświeżanie pliku po powrocie do aplikacji na Androidzie. Ostatnie zlecenie zostało wykonane. Dalszy zakres pracy należy ustalać na podstawie kolejnych poleceń użytkownika.

Gotowym wydaniem Androida jest [Atrament-Android-tablet.apk](../installers/android/Atrament-Android-tablet.apk), w wersji 2.0.2 z kodem wersji 8. Identyfikator pakietu to `pl.atrament.editor`, minimalne API to 26, docelowe API to 35, a deklarowana minimalna szerokość tabletu wynosi 600 dp.

```text
SHA-256 końcowego APK
9c3d4dd44127aab59b2c39a292bccda46c5a9e2a1076b53f88c7a45571d16265
```

Weryfikacja obejmowała zgodność zasobów APK z bieżącymi static/ i templates/, integralność ZIP, wyrównanie APK, manifest oraz podpis v2/v3 oryginalnym lokalnym kluczem. Sumę zapisano w [SHA256SUMS.txt](../installers/android/SHA256SUMS.txt), a wynik w [BUILD-REPORT.json](../installers/BUILD-REPORT.json). W raporcie wersję Androida określają `androidVersion` i wpis artefaktu Androida. Zakres ostatniej weryfikacji to `checkedPlatforms = ["android"]`. Wpis Windows pochodzi z wcześniejszego wydania.

Kopia kandydata o tej samej sumie znajduje się lokalnie w `.build-work/android-2.0.2/`. W tym katalogu były wcześniej inne kompilacje o tym samym numerze wersji. Identyfikuj sprawdzony pakiet po pełnej sumie SHA-256. Testowa kopia w `.build-work/android-probe/` zawierała sondę diagnostyczną. Końcowy APK w installers/android przeszedł kontrolę braku tej sondy.

Dotychczasowe usprawnienia obejmują następujące zachowania.

- Formularz mapowania mieści się na ekranie tabletu. Lista przewija się w pionie, pola rodzica pozostają dostępne, a ręczne przypisania są zachowywane.
- Propozycje typów korzystają z zapamiętanych kontrolek. Nawigacja między scenami aktualizuje aktywne wiersze bez przebudowy całego panelu bocznego.
- Zapis w tle łączy żądania i zachowuje edycje wykonane podczas trwającego zapisu. Równoczesne żądania zamknięcia i przejścia w tło współdzielą operację zapisu. Przerwany zapis można ponowić.
- Jeśli WebView nie wczyta modułu workera, aplikacja wykonuje te same przekształcenia przez funkcje współdzielone w save-tasks.js.
- Niski widok Androida, także po otwarciu klawiatury, otrzymuje skrócone nagłówki i przewijany poziomo pasek narzędzi. W teście 600 × 541 dp mieściło się osiem wierszy tekstu, wcześniej trzy.
- Odczyt i zapis wskazanych źródeł SAF sprawdzają potrzebne gałęzie i pliki. Duży, niezwiązany plik obok nie blokuje zapisu sceny. Pełny odczyt nadal egzekwuje limity 2000 źródeł, 10 MB na plik i 100 MB tekstów łącznie.
- Zmiana nazwy rozpoznanej po numerze Scrivenera zachowuje identyfikatory, tytuł i położenie w strukturze. Odświeżanie zachowuje poprawne kotwice komentarzy i aktualizuje ochronę RTF z osadzonymi obiektami.

Historyczny pomiar mobilnego Chromium na 200 plikach wykazał medianę otwarcia 735 → 245 ms oraz zmiany sceny 36,5 → 7 ms. Dane lokalne są w `.test-artifacts/tablet-comparison.json`. To pomiar konkretnego syntetycznego projektu i środowiska.

Dwa wcześniejsze zgłoszenia oraz ich przyczyny są istotne przy dalszych zmianach edytora.

1. Po otwarciu projektu i ustawieniu celu dziennego licznik pomijał teksty aktów, rozdziałów i folderów. `createWritingStats()` uwzględnia teraz unikalne pliki rękopisu zwracane przez `manuscriptFiles(project)`. Wynik dnia jest liczbą słów dodanych minus usuniętych według lokalnej daty urządzenia. Import istniejącego tekstu zwiększa sumę rękopisu. Cel i historia należą do konkretnego projektu. Opisy postaci i miejsc, notatki oraz Inne są wyłączone. Zachowano eksportowaną funkcję `sceneFileIds()` o znaczeniu dotyczącym samych scen.
2. Jeden Enter tworzył nadmiarowy pusty wiersz w TXT i dodatkowy akapit w RTF. Poprawiono obsługę `beforeinput`, serializację DOM, końcowe LF, puste pliki, tekst pogrubiony i wielowierszowe wklejanie. Jeden Enter daje jeden LF w TXT lub jeden akapit w RTF. Dwa Entery dają dwa LF lub dwa akapity. Kolejne zapisy i ponowne otwarcia zachowują ich liczbę.

Kluczowy szczegół drugiego błędu ujawnił dopiero Android System WebView 124.0.6367.219. Po ustawieniu kursora w istniejącym słowie WebView wysyłał następującą kolejność.

```text
compositionstart
keydown Enter
beforeinput insertParagraph
  editor.composing = true
  event.isComposing = false
  event.cancelable = true
compositionend
```

W `WritingEditor` jawne, anulowalne `insertParagraph` obsługuje warunek `event.cancelable && !event.isComposing`. Dodanie w tym miejscu blokady `!this.composing` przywraca błąd. Samo zatwierdzanie kandydata IME nadal musi działać. Pojedynczy Enter należy sprawdzać także po słowie bez kropki i bez dopisania następnego tekstu. Zaufany Enter otoczony sekwencją compositionstart/compositionend jest trwałym przypadkiem regresji.

Przy stylu pre-wrap Chromium może reprezentować końcowy pusty wiersz przez BR albo osobny węzeł tekstowy LF. Placeholder bywa zagnieżdżony w formatowaniu lub znaczniku podświetlenia. `htmlToMarkdown()`, `markdownToHTML()` i `rtfSceneText()` wspólnie odpowiadają za zachowanie dokładnej liczby końców wierszy. Sprawdzaj ich współpracę na rzeczywistym interfejsie aplikacji.

Zgłoszenie z 29 grudnia dotyczyło powrotu do Atramentu po zewnętrznej zmianie aktualnie edytowanego pliku. APK 2.0.1 pozostawiał zapamiętaną treść. Tester odtworzył to po HOME bez zmiany procesu ani Activity, zarówno dla TXT, jak i RTF. Nie aktualizowała się także ochrona po dodaniu przypisu do RTF bez zmiany widocznego tekstu.

Obsługa `atramentResume` odczytuje aktywny plik, a w widoku całości pliki Struktury. Korzysta z sygnałów focus i visibilitychange oraz natywnych onResume i onWindowFocusChanged. Czeka na zapis rozpoczęty przy przejściu w tło, łączy zbieżne sygnały, chroni niezapisane edycje i kompozycję IME. Wynik opóźnionego odczytu jest odrzucany po kolejnym przejściu w tło; następny powrót uruchamia nowy odczyt. W trakcie testów znaleziono i naprawiono właśnie ten dodatkowy wyścig. Zmiany dotyczą `static/app.js`, `static/scrivener-ui.js` i `MainActivity.java`.

Najważniejsze pliki i ich odpowiedzialności są następujące.

| Obszar | Pliki |
| --- | --- |
| Stan aplikacji, kolejki zapisu, wybór pliku, cel dzienny | `static/app.js` |
| DOM edytora, Enter, IME, Markdown, wklejanie, komentarze | `static/editor.js` |
| Statystyki i lokalna data | `static/writing-stats.js` |
| Kolejność i zbiór plików rękopisu | `static/manuscript.js` |
| Sesja Scrivenera, mapowanie, odświeżanie i zapis | `static/scrivener-ui.js` |
| Model źródeł, uzgadnianie nazw, ekstrakcja tekstu RTF | `static/scrivener.js` |
| Kodowania TXT i tekstowy RTF | `static/scrivener-codec.js`, `static/scrivener-format.js` |
| Worker i wspólne przekształcenia | `static/background.js`, `static/save-worker.js`, `static/save-tasks.js` |
| Układ mobilny i pamięć powłoki PWA | `static/style.css`, `static/sw.js` |
| Komunikaty pięciu języków | `static/locales/*.js` |
| Most Java i dostęp SAF | `native/android/app/src/main/java/pl/atrament/editor/MainActivity.java`, `ScrivenerFiles.java` |
| Numer wersji APK | `native/android/app/build.gradle` |

Ostatni pełny test APK zakończył się kodem 0 na emulatorze Nexus 7 z Androidem 15. Po powrocie do pierwszego projektu wynik wynosił 8/500 i 13 słów rękopisu. Drugi zachował 4/100 i 9 słów. Sprawdzono rzeczywiste bajty źródeł SAF, sprzętowy Enter, ekranowy Enter po słowie bez kropki, Unicode RTF, restart i ponowną edycję.

Dowody są w lokalnym logu `.test-artifacts/android-writing-2.0.2.log`, identyfikującym końcowy APK jego sumą. Kończy się komunikatem `PASS native goals, TXT/RTF, KEYCODE_ENTER, LatinIME, project switching and restart` oraz `exit_code 0`. Zrzuty są w `.test-artifacts/android-writing-{txt,rtf,ime,ime-enter}.png`. Testy przeglądarkowe tabletu, pisania i statystyk przeszły; logi to `tablet-resume-2.0.2.log`, `writing-resume-2.0.2.log` i `stats-resume-2.0.2.log` w tym samym katalogu.

Test nowego zgłoszenia także zakończył się kodem 0; log `.test-artifacts/android-resume-2.0.2.log` identyfikuje ten sam końcowy APK. Cztery powroty po podmianie źródła zachowały PID 2885 i Activity 441e0f6. Wszystkie odczytały aktualny plik i ochronę RTF. Końcowy znacznik to `PASS same Activity after HOME, TXT/RTF refresh, RTF protection and editing the new version`. Starszy APK 2.0.1 nie przeszedł tego scenariusza; dowód jest w `android-resume-baseline.log`.

Trwałe regresje uruchamia się z katalogu repozytorium.

```powershell
python -m unittest discover -s tests -p "test_*.py"
python -X utf8 tests/browser_checks.py
python -X utf8 tests/android_tablet_checks.py
python -X utf8 tests/android_writing_checks.py
python -X utf8 tests/writing_stats_checks.py
python -X utf8 tests/android_resume_checks.py
```

`android_writing_checks.py` obejmuje wszystkie role Struktury, dwa projekty, dokładne LF w TXT i RTF, końcowe Entery, puste źródła, pogrubienie, wklejenie CRLF, zastępcze podświetlanie nazw oraz kolejność zdarzeń IME. `writing_stats_checks.py` sprawdza dodatkowo północ, zmianę czasu, ujemny wynik dnia, undo/redo i trwałość celu. `browser_checks.py` obejmuje źródła, mapowania, konflikty, komentarze i zapis w tle.

`android_resume_checks.py` ma dziesięć scenariuszy: sygnały wznowienia i selektywny odczyt, RTF i uprawnienia, cały rękopis, niezapisane edycje, pisanie podczas odczytu, oczekiwanie na zapis w tle, IME przed odczytem i w jego trakcie, błąd odczytu podczas IME oraz drugi powrót przed zakończeniem pierwszego odczytu. Wszystkie przeszły; log to `.test-artifacts/android-resume-browser-final.log`.

Testy natywne wymagają uruchomionego, wydzielonego AVD `Atrament_Api35` na `emulator-5586`. Parametry to Nexus 7 2013, AOSP Android 15/API 35, rozdzielczość 1200 × 1920, DPI 320 i klawiatura AOSP LatinIME w układzie English (US). Test pisania używa współrzędnych klawiszy, dlatego te ustawienia mają znaczenie. Konfigurację i polecenia uruchomienia AVD zawiera [native/README.md](../native/README.md#testy-tabletu-z-androidem). Emulator po ostatnich testach został zamknięty.

```powershell
python -X utf8 tests/android_emulator_checks.py
python -X utf8 tests/android_writing_emulator.py
python -X utf8 tests/android_resume_emulator.py
```

Wszystkie trzy skrypty przyjmują opcjonalną ścieżkę do APK. Testy tworzą własne katalogi 00Atrament… i sprawdzają nazwę emulatora. `android_emulator_checks.py` obejmuje ponadto zmianę nazwy, duże pliki obok i konflikt zapisu. `android_resume_emulator.py` przechodzi na ekran główny, podmienia źródło przez ADB i wraca do tej samej Activity. Sprawdza TXT, treść i ochronę RTF, niezmienione bajty pliku po odświeżeniu, dalszą edycję i zerowy przyrost statystyki od samych zmian zewnętrznych. Fizycznego tabletu, innych klawiatur, w tym Gboard, oraz innych dostawców SAF nie sprawdzono w ostatnim przebiegu.

Podczas dalszej pracy stosuj podział ról zgodny z intencją użytkownika.

1. Tester odtwarza konkretny problem na gotowej aplikacji, podaje kroki, środowisko i wynik. Dodaje test, który wykrywa błąd przed poprawką, a następnie sprawdza poprawioną wersję i odpowiednie regresje. Ma wyłączność na interakcje z emulatorem podczas swojego przebiegu.
2. Developer naprawia potwierdzony problem i zachowuje pozostałe funkcjonalności. Uzgadnia z Testerem przypadki brzegowe. Wskazuje moment zakończenia zmian kodu przed budową kandydata.
3. Koordynator ustala zakres iteracji i rozłączne zakresy plików, przegląda wyniki, zarządza wersją, kompilacją i artefaktami. Po każdym przebiegu raportuje efekt i ocenia sens następnego. Każda dalsza iteracja powinna mieć konkretny problem i mierzalny wynik.

Budowę Androida obsługuje `tools/build_android.py`. Narzędzia są w ignorowanym `.build-tools`, a cache i wyniki pośrednie w `.build-work`. Aktualny zestaw obejmuje SDK 35, AGP 8.9.1, Gradle 8.14.3 i JDK 21. Prywatny klucz i hasło pozostają w katalogu narzędzi. Publiczny certyfikat jest w installers/android/CERTIFICATE.txt.

Przy kolejnej poprawce można najpierw zbudować kandydata do osobnego katalogu i sprawdzić właśnie ten plik.

```powershell
python -X utf8 -c "from tools import build_android as build; build.OUTPUT=build.WORK/'android-candidate'; build.main()"
python -X utf8 tests/android_writing_emulator.py .build-work/android-candidate/Atrament-Android-tablet.apk
```

Przed przekazaniem kolejnego APK sprawdź numer wersji, zgodność wszystkich zasobów static/ i templates/ ze źródłami, podpis, wyrównanie i SHA-256. Test oraz raport muszą identyfikować tę samą binarkę. Dopiero sprawdzony kandydat powinien trafić do installers/android wraz z aktualnymi SHA256SUMS.txt, CERTIFICATE.txt i BUILD-REPORT.json. Numer kodowy następnej aktualizacji powinien być większy od 8. Przy zmianach powłoki przeglądarkowej uwzględnij aktualizację wersji cache w static/sw.js, obecnie v35.

`tools/check_packages.py` sprawdza jednocześnie Windows i Android. Jego pełne uruchomienie wymaga wcześniejszego zbudowania obu pakietów z bieżących źródeł. W ostatnim zadaniu ponownie zbudowano i wydano Androida. Windows i Linux zachowują pakiety z poprzednich wydań, a wspólne źródła interfejsu zawierają nowsze poprawki.

Katalogi .build-tools, .build-work i .test-artifacts oraz binarne APK są ignorowane przez Git. Przy przekazaniu przez samo repozytorium uwzględnij osobne dostarczenie potrzebnego APK i logów albo ich ponowne wygenerowanie. Jednorazowe skrypty sondowania i publikowania z .build-work są lokalnymi pomocami. Weryfikuj ścieżki i bieżący kandydat przed ich ponownym użyciem.

Przy dalszych zmianach zachowaj kontrolę konfliktów SHA-256, kopie źródeł przed nadpisaniem, zgodność kodowania/BOM/końców wierszy, blokadę Inne oraz ochronę RTF z obiektami. Testuj na syntetycznych katalogach. Przy rozwiązywaniu problemu nowych wierszy nie stosuj normalizacji testowej, która zamienia dwa LF na jeden, ponieważ ukrywałaby zgłoszony błąd.

Naprawa Entera działa przy kolejnych edycjach. Wcześniej zapisane zbędne puste wiersze wymagają osobnej korekty. Dane o pisaniu w aktach i rozdziałach, których starszy licznik nie zarejestrował, nie zostały retrospektywnie odtworzone. Dalsza weryfikacja na fizycznym tablecie i używanej przez użytkownika klawiaturze może dostarczyć kolejnych przypadków regresji.
