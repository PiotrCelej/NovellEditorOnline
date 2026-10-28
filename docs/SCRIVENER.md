# Eksport Scrivenera: Draft i Notes — Atrament

Atrament 1.3.0 tworzy projekt z katalogu eksportu Scrivenera na urządzeniu albo na Google Drive. Wskaż katalog nadrzędny zawierający:

```text
Mój eksport/
  Draft/
    1 Pierwsza scena [1].txt
    2 Rozdział [2].txt
  Notes/
    1 Postacie [3].rtf
    2 Helena [4].rtf
    3 Miejsca [5].rtf
    4 Stare Miasto [6].rtf
    5 Plan [7].rtf
```

Oba podkatalogi mogą zawierać TXT oraz RTF. Eksporty, w których Notes zawiera TXT, są również obsługiwane. Zachowana jest zgodność ze starszym importem płaskiego folderu TXT. Inne katalogi, np. Trashed Files, są pomijane. Aplikacja nie odczytuje wewnętrznych projektów `.scriv` ani `.scrivx`.

## Wybór źródła

1. Otwórz **Scrivener → Importuj pliki Scrivener…**.
2. Wybierz **Z dysku lokalnego…** lub **Z Google Drive…**.
3. Lokalnie wskaż katalog nadrzędny Draft/Notes. Na Windows/Linux i Androidzie służy do tego systemowe okno folderu. W wersji przeglądarkowej potrzebne jest `showDirectoryPicker`, np. Chrome/Edge przez HTTPS lub localhost.
4. Dla Drive połącz właściwe konto przyciskiem w oknie importu. Możesz przeglądać katalogi i wybrać eksport albo wkleić jego link lub identyfikator. Pliki są pobierane do lokalnego projektu przed edycją. Import niczego nie zapisuje do źródła.

Połączenie z Drive w aplikacji wymaga konfiguracji klienta Google właściwego dla platformy, opisanej w instrukcji instalacji. Połączenie konta w asystencie nie zastępuje logowania w Atramencie.

## Jedno okno przypisania plików

Lista pokazuje względną ścieżkę, rzeczywisty format, liczbę znaków oraz podgląd tekstu każdego pliku. Nadaj projektowi tytuł, określ typ każdego wiersza, tytuł elementu i rodzica. Dostępne typy:

| Typ | Wynik w Atramencie |
|---|---|
| Akt / część, rozdział, katalog | Element drzewa powieści; tekst pliku jest zachowany, jeśli istnieje |
| Scena | Edytowalny tekst, także dla pustego pliku |
| Katalog postaci | Grupa opisów w sekcji bohaterów, z możliwością zagnieżdżania |
| Postać | Karta bohatera; początkowo w grupie Drugoplanowi |
| Katalog miejsc | Grupa opisów w sekcji miejsc, z możliwością zagnieżdżania |
| Miejsce | Karta miejsca |
| Notatka ogólna | Edytowalna notatka w Whiteboard |
| Pomiń | Plik nie jest dołączany do projektu ani później zapisywany |

Pusty plik może być sceną, kartą bohatera, miejscem, notatką albo nagłówkiem katalogu. Obecność tekstu nie narzuca typu. **Uzupełnij propozycje typów** pomaga w klasyfikacji, ale wszystkie propozycje można zmienić. Nie zgadujemy struktury na podstawie samych pustych plików.

Rodzic może znajdować się przed danym plikiem lub dalej na liście, również w drugim podkatalogu. Dla scen wybierzesz część, rozdział lub katalog powieści. Postacie i miejsca przypisujesz do odpowiednich katalogów materiałów. Powiązania tworzące cykl są odrzucane.

**Utwórz nowy projekt** zachowuje wcześniejszą pracę w historii. Powiązania używają identyfikatorów elementów i oryginalnych ścieżek, np. `Notes/2 Helena [4].rtf`. Zmiana tytułu lub przeniesienie elementu w Atramencie nie zmienia nazwy pliku źródłowego. Katalog materiałów otworzysz przyciskiem z jego nazwą; możesz zmienić jego tytuł i opis.

## Zmiany w źródłach i synchronizacja przy uruchomieniu

Przy uruchomieniu Atrament sprawdza eksport powiązany z bieżącym projektem: lokalny folder albo Google Drive. Tę samą kontrolę uruchomisz ręcznie przez **Scrivener → Synchronizuj ze źródłami Scrivenera…**.

Komunikaty pojawiają się w małej ramce o stałej wysokości w nagłówku, między nazwą sceny a licznikiem słów. Ich pojawianie się i znikanie nie przesuwa tekstu; dłuższe komunikaty można przewijać wewnątrz ramki. Pasek postępu pojawia się tylko podczas zapisu lub synchronizacji uruchomionych ręcznie, także w otwartym oknie Scrivenera. Przy przesyłaniu plików pokazuje liczbę ukończonych plików; podczas sprawdzania źródeł i kończenia operacji jest animowany. Autozapis, automatyczna synchronizacja Drive i kontrola źródeł przy starcie nie pokazują paska. W trybie skupienia automatyczne komunikaty nie wysuwają nagłówka nad pisany tekst.

- Dla zmienionych plików pojawia się podgląd różnic, podobny do podglądu zapisu: **−** oznacza bieżący tekst w Atramencie, **+** tekst ze źródła Scrivenera. Zaznacz pliki, które chcesz zaimportować. Zatwierdzenie zastępuje ich treść, również własne edycje w Atramencie; wcześniej powstaje kopia projektu w historii.
- Nowe pliki otrzymują ten sam formularz wyboru roli, tytułu i rodzica co przy tworzeniu projektu. Można dołączyć je do istniejących rozdziałów i katalogów albo powiązać z innymi nowymi plikami, również dalszymi na liście. **Pomiń** zapamiętuje pominięcie danego źródła. Import rozszerza bieżący projekt, zachowując jego tożsamość, dotychczasowe elementy i powiązania.
- Anulowanie nie importuje zmian. Niezaznaczone zmiany i nierozpatrzone nowe pliki wrócą przy kolejnym sprawdzeniu. Same edycje w Atramencie nie wywołują propozycji importu, jeśli źródła pozostały bez zmian.
- Przed zatwierdzeniem aplikacja ponownie odczytuje źródła. Zmiana pliku po wyświetleniu podglądu wymaga ponownego porównania. Import nie zapisuje niczego do eksportu Scrivenera. Brakujące źródła nie usuwają elementów projektu.

Stan porównania jest prywatnym ustawieniem urządzenia, zapamiętywanym po imporcie i zapisie do źródeł. Starszy projekt bez tego stanu porównuje pliki z bieżącą treścią projektu przy pierwszym sprawdzeniu. Pominięte pliki z nowego importu nie są ponownie proponowane. Powiązania nowych plików są uwzględniane w ZIP i zwykłej synchronizacji projektu.

Kontrola wymaga dostępu do wskazanego źródła. Jeśli brakuje uprawnień do folderu, połączenia z kontem Drive lub internetu, Atrament pozostawia projekt dostępny do edycji i informuje o nieudanym sprawdzeniu. Po przywróceniu dostępu użyj synchronizacji w menu Scrivener. W przeglądarce może być konieczne ponowne wskazanie folderu; po przeniesieniu projektu na inne urządzenie służy do tego opcja **Wskaż folder Scrivenera na tym urządzeniu…**.

## Zapis do tego samego eksportu

**Zapisz**, **Ctrl/Cmd+S** oraz **Zapisz pliki Scrivener** otwierają podgląd zmienionych źródeł dla powiązanego projektu. Najpierw zapisywana jest lokalna kopia pracy. Następnie zaznacz pliki i zatwierdź różnice: **−** to źródło, **+** to treść z Atramentu.

- Lokalny import zapisuje do tego samego katalogu na urządzeniu; import z Drive aktualizuje pliki w wybranym eksporcie na tym samym koncie.
- Zachowane są nazwy, położenie Draft/Notes i rzeczywisty format każdego pliku. TXT pozostaje TXT, RTF pozostaje RTF. Dotyczy to również opisów bohaterów i miejsc pochodzących z TXT — nie zmieniamy im rozszerzenia ani formatu.
- TXT zachowuje UTF-8 lub UTF-16 LE/BE z BOM, BOM oraz zakończenia wierszy. Edytor scen nadal używa podzbioru Markdown Atramentu.
- RTF zachowuje tekst, Unicode i akapity. Zmieniony dokument jest zapisywany jako tekstowy RTF; style czcionek nie są odtwarzane. Nietknięty dokument nie jest ponownie zapisywany. RTF z osadzonymi obiektami lub przypisami można odczytać, ale zapis jego edycji jest blokowany, aby ich nie usunąć.
- Nowe sceny, postacie, miejsca i notatki utworzone w Atramencie pozostają w jego lokalnym projekcie i kopiach. Nie tworzą plików w eksporcie Scrivenera. Brakujące lub usunięte źródła nie są odtwarzane, a usunięcie elementu Atramentu nie usuwa oryginału.

Podczas pisania działa zapis lokalny. Zapis do eksportu wymaga powyższego zatwierdzenia. Brak internetu przy źródle Drive pozostawia pracę lokalnie i zgłasza brak możliwości synchronizacji.

## Porównania, kopie i kolejne urządzenia

Przed zapisem sprawdzamy ponownie SHA-256 pliku lokalnego lub treść, wersję i położenie pliku na Drive. Zmiana po wyświetleniu podglądu wymaga ponownego porównania. Drive używa wyłącznie aktualizacji istniejących identyfikatorów (`PATCH`) z `If-Match`; brak warunkowego zapisu lub prawa edycji blokuje operację. Nowe pliki, zmiany nazw i usuwanie nie są wykonywane.

Kopie oryginalnych bajtów powstają przed zapisem. Dla folderów lokalnych są to `scrivener-backups/<operacja>/` w prywatnym katalogu danych aplikacji (Windows/Linux/Android); przeglądarka przechowuje trzy ostatnie zestawy w swoim magazynie. Przy bezpośrednim zapisie Drive kopie są w prywatnym stanie urządzenia — do trzech zestawów, z limitem 140 MB danych Base64. Nie są wysyłane jako pliki do źródła. Historia projektu stanowi dodatkową kopię treści.

Operacja wielu plików nie jest transakcją obejmującą cały eksport. Przy przerwaniu zapisane pliki pozostają; komunikat podaje liczbę ukończonych zapisów. Ponownie porównaj źródła przed kontynuowaniem.

Powiązania ścieżek są częścią ZIP i zwykłej synchronizacji projektu Atramentu. Dostęp do folderu, identyfikator konta i wybór źródła są prywatnymi ustawieniami urządzenia. Po przeniesieniu projektu wybierz **Wskaż folder Scrivenera na tym urządzeniu…**, ponownie wskazując źródło lokalne lub Drive. **Zmień mapowanie plików TXT Scrivenera…** nadal pozwala wiązać elementy drzewa z istniejącymi plikami; zachowuje osobne powiązania kart, notatek i katalogów materiałów.

Dla lokalnego eksportu pozostaje osobna opcja **Synchronizacja plików Scrivener z Drive…**. Porównuje źródła lokalne z istniejącymi plikami w odpowiadającym im eksporcie na Drive, pozwala wybrać kierunek i wymaga zatwierdzenia. Najpierw zapisz edycję z Atramentu do lokalnych źródeł. Projekt importowany bezpośrednio z Drive zapisujesz zwykłym przyciskiem Zapisz, bez pośredniego folderu lokalnego.

## Zgoda Google i ograniczenia

Dostęp do eksportu utworzonego poza Atramentem wymaga osobnej zgody na zakres **`https://www.googleapis.com/auth/drive`**. Przycisk połączenia informuje o dostępie do całego Dysku; kod zapisuje wyłącznie zatwierdzone istniejące pliki wybranego eksportu. Zwykłe połączenie do synchronizacji projektów Atramentu nadal używa `drive.file`. [Zakresy Google Drive](https://developers.google.com/workspace/drive/api/guides/api-specific-auth).

Dodaj zakres `drive` do konfiguracji zgody swojego projektu Google Cloud; klienci platform powinni należeć do tego samego projektu. Android korzysta z natywnych usług Google Play. Nie trzeba podawać hasła Google w Atramencie.

Limity: 2000 plików, 10 MB na plik, 100 MB całego eksportu. Obsługujemy bezpośrednie pliki Draft/Notes, bez dalszych podkatalogów. Parser i zapis Unicode RTF są oparte na [specyfikacji Microsoft](https://learn.microsoft.com/en-us/openspecs/exchange_server_protocols/ms-oxrtfex/1e44fa4c-3ea3-402c-8b21-fb19a617e43b).

Testy zapisu używają plików syntetycznych i izolowanych katalogów, a testy REST — atrapy Drive. Przykładowe eksporty użytkownika są sprawdzane tylko przez odczyt. Rzeczywiste logowanie i zapis na koncie Google oraz wybór folderów na fizycznym tablecie wymagają sprawdzenia na urządzeniu użytkownika.
