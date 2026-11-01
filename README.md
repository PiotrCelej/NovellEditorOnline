# Atrament

Atrament 2.0 jest lokalnym edytorem plików tekstowych Scrivenera dla **Windows i tabletów Android**. Otwórz katalog synchronizacji tekstowej Scrivenera i przypisz TXT/RTF do drzewa powieści, postaci, miejsc lub notatek. Pliki bez mapowania trafiają do gałęzi **Inne**, dostępnej tylko do odczytu.

Mapowania i dane dodatkowe są zapisywane w `Notes/atrament.json`. Aby kontynuować pracę na innym urządzeniu, wystarczy przenieść cały katalog i otworzyć go w Atramencie. Nowe pliki otrzymują formularz mapowania. Przy otwieraniu aplikacja czyta aktualny tekst z dysku bez pytania o akceptację zmian.

**Zapisz / Ctrl+S i autozapis zapisują źródła Scrivenera.** Aplikacja nie zawiera integracji Google Drive ani tworzenia niezależnych projektów. Obsługuje katalogi tekstów `Draft/Notes` i płaskie foldery TXT, nie wewnętrzne projekty `.scriv`/`.scrivx`.

Pozostają: edytor z formatowaniem, drzewo powieści, wyszukiwanie, postacie i miejsca z podświetlaniem nazw, komentarze do fragmentów, Whiteboard i załączniki, licznik słów i cele dzienne, historia i ZIP, tryb skupienia, pełny ekran, kontrast, skalowanie tekstu i pięć języków interfejsu.

- [Instrukcja Scrivenera](docs/SCRIVENER.md)
- [Windows: instalacja i ZIP](installers/windows/README.md)
- [Android: APK i instalacja](installers/android/README.md)
- [Budowanie aplikacji](native/README.md)

## Uruchomienie przeglądarkowe

Python 3.10+: `python app.py`, następnie `http://localhost:8000`. Wymagany Chrome/Edge z dostępem do folderów. Na Androidzie użyj natywnego APK.

## Sprawdzenie zmian

```powershell
python -m unittest discover -s tests -p "test_*.py"
python tests/browser_checks.py
python tools/test_desktop.py
python tools/check_packages.py
```

Testy plików używają syntetycznych katalogów i nie zmieniają rzeczywistych projektów użytkownika. Test Windows uruchamia zapakowany program z izolowanym profilem. APK jest budowany i sprawdzany pod kątem podpisu oraz zgodności zasobów; wybór folderu SAF należy dodatkowo sprawdzić na tablecie.
