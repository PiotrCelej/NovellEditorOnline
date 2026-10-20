# Atrament — Linux amd64

Wersja dla Ubuntu 22.04/24.04+ i Debian 12+ z pulpitem graficznym, architektura x86_64/amd64. Gotowy pakiet `.deb` zawiera własny Electron/Chromium i Node.js. Nie wymaga Pythona, zewnętrznej przeglądarki ani serwera. Biblioteki systemowe pobiera menedżer `apt` podczas pierwszej instalacji.

## Instalacja

Umieść `atrament_1.0.1_amd64.deb` obok `install.sh`, otwórz terminal w tym katalogu i uruchom:

```sh
sh install.sh
```

Lub bez skryptu:

```sh
sudo apt install ./atrament_1.0.1_amd64.deb
```

Uruchom **Atrament** z menu aplikacji albo poleceniem `atrament`. Instalacja używa administratora; samą aplikację uruchamiaj jako zwykły użytkownik. Silnik i aplikacja trafiają do `/opt/atrament`. Standardowy pomocnik piaskownicy Chromium jest własnością root i ma uprawnienia 4755 w katalogu niezapisywalnym przez użytkowników. Piaskownica pozostaje włączona. Pakiet nie obsługuje instalacji na ARM ani innych menedżerów pakietów.

## Dane i aktualizacja

Ustawienia, stan i historia znajdują się w `${XDG_CONFIG_HOME:-~/.config}/Atrament`. Projekty zapisują się automatycznie w systemowym katalogu **Dokumenty/Atrament/Projects/identyfikator**. Własny katalog wybierzesz przez **Folder projektu…**. Zapis korzysta bezpośrednio z systemu plików. Sceny, Whiteboard i załączniki są osobnymi plikami.

W **Ustawienia → Lokalizacja projektów → Wybierz katalog…** możesz wybrać wspólny katalog nadrzędny dla wszystkich projektów. Aplikacja pokazuje aktualną ścieżkę, kopiuje dotychczasowe katalogi projektów (również z indywidualnych lokalizacji) i zapamiętuje wybór po restarcie. Nowe projekty również zapisują się w tym miejscu. Oryginały zostają na dysku; kolidujące katalogi docelowe nie są nadpisywane. Gdy kopiowanie się nie powiedzie, dotychczasowa lokalizacja pozostaje aktywna. Ustawienia i historia pozostają w katalogu konfiguracji użytkownika. **Folder projektu…** nadal umożliwia późniejsze ustawienie innej lokalizacji dla pojedynczego projektu.

Do przenoszenia projektów używaj ZIP lub Drive. Wersja przeglądarkowa ma osobny magazyn: najpierw wyeksportuj z niej ZIP i wczytaj go tutaj. Zewnętrzna edycja pojedynczych plików nie jest automatycznie odczytywana. Usunięcie lub zmiana nazwy materiału w aplikacji zachowuje wcześniejszą kopię na dysku.

Aktualizację instaluje się ponownie przez `apt install ./nowy-pakiet.deb`. Dane użytkownika pozostają. Odinstalowanie: `sudo apt remove atrament`; pliki w Dokumentach i katalogu użytkownika pozostają.

## Google Drive

W dotychczasowym projekcie Google Cloud włącz Drive API, dodaj klienta OAuth **Desktop app** i pobierz JSON. W aplikacji wybierz **Ustawienia → Wczytaj konfigurację Google OAuth…**, następnie **Połącz Google Drive** i miejsce zapisu **To urządzenie + Google Drive**. Logowanie otwiera systemową przeglądarkę z powrotem przez `127.0.0.1`, PKCE oraz kontrolą `state`. Zapis i konflikty działają jak w wersji Windows; Whiteboard i oryginalne załączniki wchodzą do każdej wersji.

Wszystkie platformy powinny korzystać z klientów w tym samym projekcie Google Cloud. Nie jest potrzebny publiczny serwer ani domena. Token jest tylko w pamięci i wymaga ponownego połączenia po restarcie. Więcej: [Google OAuth dla aplikacji komputerowych](https://developers.google.com/identity/protocols/oauth2/native-app).

Pakiet został złożony na Windows z oficjalnego środowiska Linux. Kontrola struktury pakietu nie zastępuje testu uruchomienia na docelowym Linuxie.
