# Atrament 2.0 — Linux amd64

Pakiet `.deb` jest przeznaczony dla komputerów x86_64 (amd64) z pulpitem graficznym. Zalecane systemy to Ubuntu 22.04 LTS, Ubuntu 24.04 LTS lub nowszy oraz Debian 12 lub nowszy. Pakiet zawiera Electron, Chromium i Node.js.

## Instalacja i aktualizacja

Umieść `atrament_2.0.0_amd64.deb` obok `install.sh`, otwórz terminal w tym katalogu i uruchom `sh install.sh`. Poniższe polecenie instaluje pakiet bezpośrednio.

```sh
sudo apt install ./atrament_2.0.0_amd64.deb
```

`apt` pobierze brakujące biblioteki systemowe. Uruchom Atrament z menu aplikacji lub wpisz `atrament` w terminalu zwykłego użytkownika. Program jest instalowany w `/opt/atrament`.

Aby zaktualizować wcześniejsze wydanie, zamknij Atrament i zainstaluj nowy pakiet tym samym poleceniem. `sudo apt remove atrament` usuwa program. Ustawienia, historia i kopie źródeł są w `${XDG_CONFIG_HOME:-~/.config}/Atrament`, a teksty Scrivenera pozostają w wybranym katalogu.

## Pliki Scrivenera

Wybierz **Scrivener → Otwórz katalog Scrivenera…** i wskaż lokalny katalog synchronizacji tekstowej z `Draft` i `Notes` albo płaski katalog TXT. Przy pierwszym otwarciu przypisz pliki do gałęzi Atramentu. Pliki bez przypisania trafią do sekcji **Inne**, dostępnej do odczytu.

Otwarcie katalogu czyta aktualny tekst z dysku. **Zapisz / Ctrl+S** oraz autozapis aktualizują pliki źródłowe. Nowe teksty otrzymują pliki TXT. Mapowania, komentarze i dane dodatkowe są zapisywane w `Notes/atrament.json`. Aby kontynuować na innym urządzeniu, przenieś cały katalog wraz z tym plikiem. [Instrukcja Scrivenera](../../docs/SCRIVENER.md)

Sumę SHA-256 pakietu znajdziesz w `SHA256SUMS.txt`.
