# Atrament 2.0 — Windows x64

Windows 10/11 x64. Pakiet ma własny silnik Electron; nie wymaga Python, Node ani uruchamiania serwera. Praca z lokalnymi plikami Scrivenera działa bez internetu.

1. Zamknij wcześniejszy Atrament.
2. Zachowaj razem `Atrament-Windows-x64.zip`, `install.ps1` i `install.cmd`.
3. Uruchom `install.cmd` lub `powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1`.
4. Otwórz Atrament z menu Start i wybierz katalog tekstów Scrivenera.

Instalacja dla bieżącego użytkownika nie wymaga administratora. Program trafia do `%LOCALAPPDATA%\Programs\Atrament\2.0.0\Atrament`. Można też rozpakować ZIP i uruchomić `Atrament\Atrament.exe`; zachowaj cały katalog. Pakiet nie ma własnego certyfikatu wydawcy ani automatycznych aktualizacji.

Przy pierwszym otwarciu mapujesz pliki TXT/RTF na gałęzie Atramentu. Nieprzypisane trafiają do **Inne** i są tylko do odczytu. Mapowania oraz dodatkowe dane są zapisywane w `Notes/atrament.json`. Przeniesienie całego katalogu wystarcza do otwarcia projektu na drugim urządzeniu. Aktualne treści są czytane z dysku przy otwieraniu, bez dialogu akceptacji zmian.

**Zapisz / Ctrl+S i autozapis zapisują pliki Scrivenera.** Aplikacja nie ma integracji Google Drive ani samodzielnych projektów. Nadal obsługuje postacie, miejsca, komentarze, Whiteboard, załączniki, cele słów, historię, ZIP i ustawienia wyglądu. [Pełna instrukcja](../../docs/SCRIVENER.md).

Stan odzyskiwania, ustawienia, historia i kopie oryginalnych plików są w `%APPDATA%\Atrament`. Starsze samodzielne projekty są zachowane w historii i można je pobrać jako ZIP. Aktualizacja nie usuwa wcześniejszych katalogów projektów.

Sumy pakietu: `SHA256SUMS.txt`. Raport sprawdzenia: `../BUILD-REPORT.json`.
