# Projekty i pliki synchronizacyjne Scrivenera — Atrament

Opcje **Scrivener** i **Zapisz pliki Scrivener** są w lewym panelu. Menu obsługuje dwa rodzaje importu: cały projekt `.scriv` oraz płaski folder synchronizacyjny `.txt`. Przykłady TXT znajdują się w `installers/Scrivener_files`.

## Import całego projektu Scrivenera

1. Wybierz **Scrivener → Importuj z projektu Scrivener** i wskaż katalog `.scriv`, zawierający jeden plik `.scrivx` oraz `Files/Data` (format projektu Scrivener 3). Na Androidzie katalog musi być dostępny w systemowym wyborze folderu; skopiuj cały projekt na urządzenie.
2. Sprawdź tytuł, strukturę i liczbę scen, bohaterów oraz miejsc. Zachowujemy kolejność i wszystkie poziomy zagnieżdżenia. Foldery zawierające inne foldery otrzymują propozycję **Akt / część**, pozostałe — **Rozdział**. W podglądzie możesz zmienić je na część, rozdział lub zwykły folder. Dokumenty tekstowe trafiają do scen, również gdy są puste. Tekst zapisany bezpośrednio w folderze także jest zachowywany.
3. Wybierz **Utwórz nowy projekt**. Dotychczasowy projekt zostaje zapisany i zachowany w historii. Import otrzymuje nowe identyfikatory oraz własne pliki Atramentu.

Strukturę odczytujemy z `Binder` w `.scrivx`, a teksty z `Files/Data/<UUID>/content.rtf`. Import zachowuje tekst, polskie znaki, akapity i podziały wierszy; nie odtwarza formatowania RTF. Literalne znaki Markdown są zabezpieczane, żeby nie zmieniły znaczenia tekstu w edytorze. Osadzone obrazy, obiekty, przypisy i komentarze RTF są pomijane z uwagą w podglądzie. Brak treści dokumentu tworzy pusty wpis z uwagą, natomiast uszkodzony RTF przerywa import przed utworzeniem projektu.

Bohaterów odczytujemy z głównych folderów `Characters`, `Bohaterowie` lub `Postacie`, a miejsca z `Places`, `Locations`, `Miejsca` lub `Lokacje`, wraz z podfolderami. Opisy łączą treść karty, `synopsis.txt` i ewentualny `notes.rtf`; puste pola standardowych angielskich szablonów są pomijane. Pusta karta miejsca nadal tworzy wpis z nazwą. Warianty nazwy rozdzielone ukośnikiem stają się aliasami; u postaci o dwuczłonowej nazwie dodajemy również imię. Bohaterowie zaczynają w grupie **Drugoplanowi** — podział można zmienić na ich kartach. Import zachowuje źródłowe informacje, także robocze i niespójne z powieścią; nie uzgadnia samodzielnie fabuły. Synopsis i notatki dokumentów manuskryptu trafiają do notatek przypisanych do pliku.

Kosz, materiały badawcze, szablony i pozostałe foldery spoza manuskryptu oraz kart nie są importowane. Nie przeszukujemy `Snapshots`. Limity: 2000 odczytywanych plików, 10 MB na plik, 100 MB łącznie; zbyt głęboka lub niepoprawna struktura jest odrzucana.

Odczyt jest jednorazowy i nie zmienia źródła. Import projektu `.scriv` nie tworzy powiązania do zapisu RTF ani synchronizacji plików wewnętrznych. Funkcje **Zapisz pliki Scrivener** i **Synchronizacja plików Scrivener z Drive** dotyczą folderu TXT opisanego poniżej. Na komputerze i Androidzie używamy natywnego wyboru katalogu; w przeglądarce wymagane jest `showDirectoryPicker`, np. Chrome/Edge przez HTTPS lub localhost, ze zgodą tylko na odczyt.

## Powiązanie importowanego projektu z plikami TXT

Po imporcie całego `.scriv` możesz korzystać z tego samego zapisu i synchronizacji TXT co po imporcie folderu synchronizacyjnego. Działa to również dla projektów zaimportowanych wcześniejszą wersją Atramentu oraz innych projektów bez powiązań TXT.

1. Wybierz **Zapisz pliki Scrivener** lub **Scrivener → Synchronizacja plików Scrivener z Drive…**. Jeżeli projekt nie ma jeszcze mapowania, Atrament poprosi najpierw o lokalny folder zawierający istniejące pliki TXT. Możesz też zacząć od **Scrivener → Powiąż sceny z plikami TXT Scrivenera…**.
2. W tabeli **Potwierdź mapowanie plików TXT Scrivenera** sprawdź, która scena, część, rozdział lub folder odpowiada któremu plikowi. Ścieżki w strukturze pozwalają rozróżnić powtarzające się tytuły. Propozycje powstają na podstawie tytułów i treści; nie przypisujemy plików tylko według kolejności. Niejednoznaczne dopasowania wymagają wyboru użytkownika.
3. Wybierz dokładną nazwę z listy lub wpisz ją. Dla elementu bez odpowiednika, np. nowej sceny nieobecnej w eksporcie, wybierz **Pomiń**. Każdy element musi mieć decyzję, a każdy plik TXT może zostać przypisany tylko raz. Rozwijane porównanie pokazuje **−** tekst TXT i **+** tekst Atramentu.
4. Wybierz **Potwierdź mapowanie**. Zatwierdzenie zapamiętuje tożsamości i folder, bez zapisywania tekstów do TXT. Zmienione w międzyczasie pliki wymagają ponownego porównania. Następnie pojawia się zwykły podgląd zapisu lub konfiguracja synchronizacji Drive, zależnie od wybranego wcześniej polecenia.

Kolejne zapisy i synchronizacje korzystają z zapamiętanego mapowania. Oryginalne nazwy pozostają stałe po zmianie tytułu lub przeniesieniu sceny w Atramencie. **Scrivener → Zmień mapowanie plików TXT Scrivenera…** pozwala ponownie wybrać folder, poprawić przypisania i uwzględnić nowe sceny, jeśli mają już pliki docelowe. **Wskaż folder Scrivenera na tym urządzeniu…** przywraca dostęp do plików o zapamiętanych nazwach na kolejnym urządzeniu.

Mapowanie jest częścią projektu, eksportu ZIP i wersji synchronizowanych z Drive; dostęp do lokalnego folderu jest ustawieniem urządzenia. Karty bohaterów i miejsc pozostają w projekcie Atramentu, nie trafiają do plików scen. Nie tworzymy brakujących TXT, nie zmieniamy nazw i nie zapisujemy do wewnętrznych plików `.scriv`. Pozostałe zasady zapisu, kopii oraz synchronizacji Drive opisano poniżej.

## Import folderu synchronizacyjnego TXT

1. Wybierz **Scrivener → Importuj pliki Scrivener…** i wskaż folder synchronizacyjny.
2. W jednym panelu określ typ **każdego** pliku: **Akt / część**, **Rozdział**, **Scena** lub **Pomiń**. Przycisk **Uzupełnij propozycje typów** proponuje sceny dla niepustych plików i elementy struktury dla pustych. Możesz zmienić wszystkie propozycje; pusty plik również może być sceną.
3. Ustaw tytuły i rodziców w kolumnie **Umieść w**. Rodzicem może być wcześniejszy akt lub rozdział. Domyślnie sceny trafiają do poprzedzającego rozdziału, a rozdziały do poprzedzającego aktu. Nazwy są sortowane numerycznie: `2 …` przed `10 …`.
4. Nadaj projektowi tytuł i wybierz **Utwórz nowy projekt**. Bieżąca praca zostanie zachowana w historii. Nowy projekt otrzyma własne katalogi, manifest i kopie tekstów zgodne ze strukturą Atramentu.

Import nie zapisuje niczego w źródłowym folderze. Oryginalne nazwy, np. `3 Scena [88].txt`, zostają powiązane z identyfikatorami scen niezależnie od nazw wewnętrznych i tytułów. Zmiana tytułu albo przeniesienie sceny w drzewie nie zmienia jej nazwy źródłowej. Tekst przypisany do aktu lub rozdziału również jest zachowywany.

Obsługiwane kodowania: UTF-8, UTF-8 z BOM oraz UTF-16 LE/BE z BOM. Przy zapisie do źródła zachowujemy jego kodowanie, BOM i zakończenia wierszy. Tekst w edytorze korzysta z dotychczasowego podzbioru Markdown Atramentu; formatowanie edycji może więc wprowadzać znaczniki Markdown do pliku TXT. Limit: 2000 plików, 10 MB na plik, 100 MB na folder.

## Zapis edycji do lokalnych plików Scrivenera

1. Po edycji wybierz **Zapisz pliki Scrivener**.
2. Sprawdź różnice: **−** oznacza tekst aktualnie zapisany w źródle Scrivenera, **+** — tekst z projektu Atramentu.
3. Zaznacz pliki do nadpisania i wybierz **Zatwierdź zapis zaznaczonych plików**.

Aktualizowane są wyłącznie istniejące pliki o zapamiętanych, oryginalnych nazwach. Nie tworzymy, nie usuwamy i nie zmieniamy nazw plików źródłowych. Nowe sceny utworzone w Atramencie nie mają powiązania i są pomijane. Usunięcie sceny w Atramencie pozostawia jej plik w Scrivenerze. Brakujące oryginały są zgłaszane i pomijane.

Plik zmieniony zewnętrznie po wyświetleniu podglądu wymaga ponownego porównania. Kopie oryginalnych bajtów są zapisywane przed nadpisaniem:

- Windows/Linux: `scrivener-backups/<identyfikator operacji>/` w prywatnym katalogu danych Atramentu, np. `%APPDATA%\Atrament` na Windowsie;
- Android: ten sam podkatalog w prywatnej pamięci aplikacji;
- przeglądarka: trzy ostatnie zestawy kopii w lokalnej bazie aplikacji.

Kopie natywne nie są automatycznie usuwane. Na komputerze można odtworzyć oryginalny TXT z katalogu kopii. Historia projektu jest dodatkowym zabezpieczeniem, a nie zamiennikiem kopii oryginalnych plików.

## Osobna synchronizacja folderu Scrivenera z Google Drive

Ta opcja porównuje **lokalny folder synchronizacyjny Scrivenera** z **istniejącymi plikami** w wskazanym folderze Drive. Jest niezależna od automatycznej synchronizacji wersji projektu Atramentu.

1. Najpierw użyj **Zapisz pliki Scrivener**, aby przenieść edycję z projektu do plików na dysku. Wiersze z niezapisanymi w ten sposób zmianami są blokowane przy synchronizacji z Drive.
2. Wybierz **Scrivener → Synchronizacja plików Scrivener z Drive…**.
3. Wybierz **Połącz dostęp do plików Scrivener na Drive** i zaakceptuj osobną zgodę Google. Wymagana jest wcześniejsza konfiguracja klienta OAuth właściwego dla platformy, opisana w instrukcji instalatora.
4. Wklej link lub identyfikator folderu Drive zawierającego pliki synchronizacyjne i wybierz **Porównaj pliki**. Nie wskazuj folderu niezmiennych wersji Atramentu.
5. Dla plików o różnej treści zobaczysz obie daty, propozycję kierunku i podświetlone różnice. **−** to tekst lokalny, **+** to tekst z Drive.
6. Zaznacz wybrane pliki i zatwierdź. Kierunek możesz zmienić: **Lokalny → Google Drive** albo **Google Drive → lokalny**. Przy równych lub nieznanych datach trzeba wybrać go samodzielnie.

Identyczna treść nie powoduje zapisu, nawet gdy daty różnią się. Różnice samego BOM lub zakończeń wierszy nie są zmianą tekstu. Lokalizacje są pamiętane tylko na urządzeniu; nie trafiają do eksportu ani synchronizacji projektu. Na kolejnym urządzeniu użyj **Wskaż folder Scrivenera na tym urządzeniu…**, a następnie podaj folder Drive.

Przed zatwierdzonym zapisem ponownie sprawdzamy zawartość i wersję plików. Wysyłanie używa `PATCH` istniejącego identyfikatora z warunkiem `If-Match`. Jeśli API nie udostępnia ETag lub plik jest tylko do odczytu, wysyłanie jest blokowane. Plik przeniesiony, zmieniony albo usunięty po podglądzie wymaga nowego porównania. Jeśli operacja wielu plików przerwie się w połowie, ukończone zapisy pozostają — komunikat podaje ich liczbę. Ponownie porównaj foldery przed kontynuowaniem.

**Nie wykonujemy zdalnego tworzenia plików, zmiany nazw ani usuwania.** Pliki muszą istnieć po obu stronach i mieć dokładnie te same nazwy, łącznie z wielkością liter. Brakujące pliki, duplikaty nazw na Drive i nowe pliki projektu są pomijane. Zatwierdzone pobranie zapisuje plik źródłowy i aktualizuje odpowiadającą mu kopię tekstu w otwartym projekcie; powiązania notatek są przeliczane. Przed wysłaniem kopia wcześniejszego tekstu z Drive trafia do historii lokalnej z dopiskiem „Scrivener Drive”.

### Zgoda Google

Dotychczasowe `drive.file` służy do plików aplikacji lub plików udostępnionych jej przez wybór Google. W celu pracy z dowolnym folderem utworzonym poza Atramentem osobny przycisk prosi o zakres **`https://www.googleapis.com/auth/drive`**, dający dostęp do całego Dysku. Kod funkcji zapisuje wyłącznie zatwierdzone pliki z wybranego folderu. Zwykłe połączenie w ustawieniach nadal prosi o `drive.file`. [Dokumentacja zakresów Google Drive](https://developers.google.com/workspace/drive/api/guides/api-specific-auth).

Dodaj zakres `drive` do konfiguracji zgody w swoim projekcie Google Cloud. Przy aplikacji w trybie testowym używaj zarejestrowanego konta testowego; szersza dystrybucja może wymagać weryfikacji Google. Wszystkie klienty platform nadal powinny należeć do tego samego projektu Cloud. Na Androidzie autoryzację obsługują natywne usługi Google Play.

## Platformy i testy

Windows/Linux używają natywnego wyboru folderu i zapisu istniejących plików. Android używa systemowego wyboru folderu i uprawnień Storage Access Framework. Data po zapisie na Androidzie zależy od dostawcy dokumentów; identyczna treść nie jest ponownie wysyłana. W przeglądarce potrzebne jest wsparcie `showDirectoryPicker` i zgoda na zapis, np. Chrome/Edge przez HTTPS lub localhost.

Testy używają syntetycznych plików i atrapy REST Google. Test Windows obejmuje rzeczywiste operacje na osobnym katalogu. Przekazany katalog 48 plików jest tylko odczytywany podczas testu importu. Prawdziwe logowanie, zapis na koncie Google i fizyczny tablet wymagają sprawdzenia w środowisku użytkownika.
