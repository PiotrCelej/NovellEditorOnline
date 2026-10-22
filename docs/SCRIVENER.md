# Pliki synchronizacyjne Scrivenera — Atrament 1.2.0

Opcje **Scrivener** i **Zapisz pliki Scrivener** są w lewym panelu. Obsługujemy płaski folder synchronizacji z plikami `.txt`, nie wewnętrzny projekt `.scriv` ani pliki RTF. Podfoldery nie są przeszukiwane. Przekazane przykłady znajdują się w `installers/Scrivener_files`.

## Pierwszy import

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
