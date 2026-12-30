# Atrament 2.0 — lokalny edytor plików Scrivenera

Atrament otwiera lokalny katalog synchronizacji tekstowej Scrivenera. Nie zakłada niezależnych projektów i nie zawiera integracji Google Drive.

## Otwarcie i mapowanie

Wybierz **Scrivener → Otwórz katalog Scrivenera…** i wskaż katalog nadrzędny:

```text
Moja powieść/
  Draft/
    1 Scena [1].txt
  Notes/
    2 Helena [2].rtf
    atrament.json
```

Obsługiwane są TXT oraz tekstowy RTF, bezpośrednio w katalogu głównym, `Draft` i `Notes`. Działa też starszy płaski katalog TXT. Pozostałe podkatalogi nie są przeszukiwane. To katalog tekstów eksportowanych/synchronizowanych przez Scrivenera, nie wewnętrzny pakiet `.scriv` ani plik `.scrivx`.

Przy pierwszym otwarciu nadaj nazwę projektowi i przypisz pliki do gałęzi Atramentu. Dostępne role to część, rozdział, katalog, scena, katalog postaci, postać, katalog miejsc, miejsce i notatka Whiteboard. Rodzic może być innym plikiem z listy, również dalszym, albo istniejącym elementem projektu. Cykle są odrzucane. Przycisk propozycji typów jest opcjonalny.

Na węższym ekranie formularz umieszcza pola typu, tytułu i rodzica pod nazwą każdego pliku. Listę źródeł przewijasz w pionie, a przyciski zatwierdzenia pozostają pod listą.

Po wybraniu aktu lub rozdziału kolejne sceny automatycznie otrzymują go jako rodzica. Nowy rozdział jest domyślnie przypisywany do ostatniego aktu. Ręczny wybór aktu lub rozdziału w polu rodzica wyznacza domyślne przypisanie następnych plików. Ręcznie ustawieni rodzice, także główny poziom, pozostają zachowani.

Pliki bez przypisanej roli trafiają do sekcji **Inne**, na tym samym poziomie panelu bocznego co Struktura, Pliki, Bohaterowie, Miejsca i Whiteboard. Nie pojawiają się dodatkowo w Strukturze ani w Plikach. Można je czytać, ale edycja, wklejanie, wycinanie i formatowanie są zablokowane. Nie ma opcji „Pomiń”.

**Scrivener → Zmień mapowanie plików…** pozwala zmienić przypisanie wszystkich plików, także tych już przypisanych. Formularz pokazuje aktualne role, tytuły i rodziców. Można zmienić rolę, przenieść plik do innej gałęzi lub do Inne; pozostałe przypisania zachowują swoje ustawienia. Dzieci spoza formularza, których kontener zmienia rolę, trafiają do najbliższego pasującego rodzica. Przed zmianą mapowania aplikacja zapisuje bieżące edycje tekstów, a przed zatwierdzeniem zachowuje kopię projektu w historii.

Przy otwieraniu, ponownym wczytywaniu i zmianie mapowania aplikacja uzgadnia przypisania z aktualną listą plików. Zmiana nazwy zachowuje przypisanie, tytuł w Atramencie, komentarze i położenie w drzewie, jeśli plik można jednoznacznie rozpoznać po numerze Scrivenera w nawiasach, np. `[20]`. Dla plików bez numeru rozpoznawanie wymaga niepustej treści, unikalnej w obu zestawach. Nie są zgadywane przypisania na podstawie kolejności ani pustej treści.

Odwołania do brakujących źródeł są usuwane wraz z ich elementami i nie pozostawiają pustych kopii w drzewie. Zachowane dzieci usuniętego kontenera przechodzą do najbliższego istniejącego przodka, a nowe pliki można przypisać do istniejących gałęzi. Przed zmianą istniejących mapowań powstaje kopia projektu w historii; pliki źródłowe na dysku nie są usuwane. Anulowanie formularza zmiany mapowania zachowuje dotychczasowe przypisania.

## Przenośne mapowania

Mapowania, identyfikatory elementów, układ drzewa, komentarze, karty, Whiteboard, załączniki i statystyki są zapisywane w **`Notes/atrament.json`**. Ten plik jest stanem Atramentu, a nie dokumentem do mapowania. W razie potrzeby aplikacja tworzy katalog `Notes`.

Aby otworzyć projekt na innym komputerze lub tablecie, przenieś cały katalog wraz z `Notes/atrament.json` i wskaż go w Atramencie. Istniejące mapowania zostaną odtworzone. O przypisanie pytamy wyłącznie dla nowych plików. Zatwierdzenie bez wybrania roli umieści je w Inne; przy kolejnych otwarciach nie będą ponownie zgłaszane. Anulowanie formularza pozostawia je do przypisania przy następnym otwarciu.

Przy każdym otwarciu aplikacja sprawdza `Notes/atrament.json` i wczytuje zapisane mapowania oraz język projektu. Nie trzeba importować konfiguracji ręcznie. Pusty lub nieprawidłowy plik konfiguracji zgłasza błąd, zamiast uruchamiać ponowne mapowanie.

## Odczyt i zapis

Przycisk **Edytuj całość**, obok menu **Scrivener**, otwiera wszystkie pliki ze **Struktury** jako jeden ciągły dokument. Obowiązuje kolejność drzewa, także dla tekstów aktów, rozdziałów i folderów. Poszczególne pliki rozdziela wyłącznie linia przerywana na szerokość strony. Materiały spoza Struktury nie są dołączane. Ponowne kliknięcie przycisku lub wybranie pliku w panelu bocznym wraca do edycji pojedynczego pliku.

Zmiana edytowanego pliku uruchamia zapis oczekujących zmian do źródeł Scrivenera w tle. Można od razu przejść do kolejnego pliku i dalej pisać. Szybkie przełączenia łączą oczekujące zapisy, a edycje wykonane podczas zapisu trafiają do kolejnego zapisu. W widoku całości zapis uruchamia również przejście kursorem do innego pliku, kliknięciem lub strzałkami. Granice plików są zachowane; separator nie trafia do zapisywanych tekstów. Komentarze i formatowanie dotyczą pliku, w którym znajduje się kursor.

Na tablecie z Androidem Atrament skraca nagłówki, gdy klawiatura zajmuje część ekranu. Dotknij innej sceny w drzewie, aby do niej przejść. Po zatwierdzeniu bieżącego słowa możesz też przejść do edytowalnej sceny i dalej pisać z otwartą klawiaturą. Przy małej wysokości okna pasek formatowania przewijasz w bok.

Cel dzienny oraz wynik pisania należą do otwartego projektu. Licznik uwzględnia słowa dodane minus usunięte w tekstach Struktury, także w aktach, rozdziałach i folderach. Wynik zmienia się według lokalnej daty urządzenia. Import istniejących tekstów zwiększa liczbę słów rękopisu, a wynik dnia zwiększa dopiero pisanie. Opisy postaci i miejsc, notatki oraz pliki z sekcji Inne są wyłączone ze statystyki.

Jedno naciśnięcie Enter wstawia jeden nowy wiersz do TXT lub jeden akapit do RTF. Dwukrotny Enter pozwala zostawić pusty wiersz. Zapis i ponowne otwarcie zachowują liczbę wstawionych nowych wierszy.

Domyślny język interfejsu to angielski. Zmiana w **Settings → Language / Ustawienia → Język** jest zapamiętywana od razu. Dla otwartego projektu zapisuje się w `Notes/atrament.json`, w polu `project.settings.language`. Każdy projekt może mieć własny język; przy ponownym otwarciu lub przeniesieniu katalogu na inne urządzenie ustawienie projektu ma pierwszeństwo przed ustawieniem urządzenia. Wybór dokonany przed otwarciem projektu jest zapamiętywany na urządzeniu.

Otwarcie katalogu i uruchomienie ostatniego projektu wczytuje aktualną treść z dysku. Przy przełączaniu pliku aplikacja od razu pokazuje zapamiętaną treść i odświeża ją z dysku w tle, jeżeli nie ma oczekujących edycji. Powrót do Atramentu z innej aplikacji także odświeża otwarty plik. W widoku całości odświeżane są pliki Struktury. Odczyt czeka na trwający zapis; niezapisane edycje i rozpoczęte pisanie są chronione przed nadpisaniem. Odczyt obejmuje również opisy postaci, miejsc, katalogów i notatek Whiteboard. Zmiany wykonane poza Atramentem nie wymagają akceptacji ani wyboru różnic. Ręczne ponowne wczytanie całego katalogu jest dostępne w menu Scrivener.

Gdy użyjesz polecenia otwarcia katalogu, Atrament zapisze oczekujące edycje w bieżącym projekcie przed otwarciem systemowego okna wyboru. Na Androidzie przy odświeżaniu i zapisie pojedynczych źródeł aplikacja sprawdza wskazane pliki. Limity całego katalogu obowiązują przy jego otwarciu i ponownym wczytaniu.

**Zapisz**, **Ctrl+S**, autozapis po przerwie w edycji oraz zapis przy zamykaniu aktualizują pliki źródłowe Scrivenera. Zapis nie otwiera podglądu różnic. Nazwy i lokalizacje istniejących plików pozostają zachowane. Nowe teksty, sceny, opisy kart i notatki dodane w otwartym projekcie otrzymują własne pliki TXT w `Draft` lub `Notes`, z unikalną nazwą i zapamiętanym mapowaniem. Załączniki i komentarze pozostają w danych dodatkowych Atramentu.

TXT zachowuje UTF-8 albo UTF-16 LE/BE, BOM i zakończenia wierszy. RTF zachowuje tekst Unicode i akapity; po edycji jest zapisywany jako tekstowy RTF bez odtwarzania stylów czcionek. Pliki RTF z osadzonymi obiektami lub przypisami są chronione przed zapisem. Nietknięte pliki nie są przepisywane. Usunięcie elementu w Atramencie nie usuwa źródła z dysku. Brakującego źródła nie odtwarzamy automatycznie.

Jeśli plik zmieni się na dysku już po otwarciu, zapis zostaje zatrzymany. Nowszy plik pozostaje nienaruszony, a edycja Atramentu zachowana w kopii lokalnej. Ponowne wczytanie katalogu odczyta wersję z dysku. Przed nadpisaniem źródeł aplikacja zachowuje ich oryginalne bajty w prywatnym katalogu `scrivener-backups`. Operacja obejmująca wiele plików może zakończyć się częściowo; komunikat podaje liczbę zapisanych plików.

Błąd zapisu w tle jest wyświetlany bez blokowania nawigacji. Powrót do pliku z niezapisanymi edycjami w tej samej sesji zachowuje te edycje. Ponowne wczytanie katalogu odczytuje wersję z dysku. Ręczny zapis i zamknięcie aplikacji czekają na zakończenie kolejki; błąd zapisu uniemożliwia zamknięcie z zapisem.

## Platformy i kopie

- **Windows 10/11 x64:** natywne okno wyboru katalogu; instalator i ZIP w `installers/windows`.
- **Android 8.0+, tablet 600 dp:** systemowy wybór folderu i trwałe uprawnienie Storage Access Framework; APK w `installers/android`. Konto Google i usługi Google Play nie są potrzebne.
- **Przeglądarka:** Chrome/Edge z obsługą `showDirectoryPicker`, przez localhost albo HTTPS. Windows i Android korzystają z hostów natywnych.

Brak dostępu do katalogu blokuje edycję źródeł; wskaż go ponownie. Historia i ZIP pozostają dostępne jako kopie. Przywracanie treści wymaga otwarcia tego samego projektu Scrivenera. Starsze samodzielne projekty są archiwizowane i można pobrać je jako ZIP z historii; nie są otwierane jako niezależne projekty do edycji.

Menu **Ustawienia** udostępnia historię kopii; nie zawiera opcji importu ani eksportu ZIP.

Limity: 2000 plików źródłowych, 10 MB na źródło i 100 MB tekstów łącznie. Zapis źródeł sprawdza ich SHA-256, odrzuca niebezpieczne ścieżki i nie podąża za dowiązaniami na Windows.
