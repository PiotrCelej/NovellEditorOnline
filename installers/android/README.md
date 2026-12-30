# Atrament 2.0 — tablet Android

Android 8.0+ (API 26), tablet o szerokości co najmniej 600 dp i aktualny Android System WebView. APK działa na różnych architekturach procesora. Konto Google ani usługi Google Play nie są wymagane.

## Instalacja

1. Skopiuj `Atrament-Android-tablet.apk` na tablet.
2. Otwórz APK w menedżerze plików i zezwól temu menedżerowi na instalację z tego źródła.
3. Zainstaluj i uruchom Atrament.

Przez USB można użyć `powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1` albo `sh install.sh`, po podłączeniu tabletu z włączonym debugowaniem USB. Skrypty używają `adb install -r`.

APK ma wersję 2.0.2 i kod wersji 8. Jest podpisane lokalnym kluczem o odcisku SHA-1 `58:37:48:12:44:81:94:03:DF:3B:8A:E4:CB:B4:72:E5:D1:02:56:9B`, zgodnym z pakietami z 28 i 30 października 2026. Publiczny certyfikat jest w `CERTIFICATE.txt`.

Poprzednia kompilacja opisana w repozytorium z 29 października używała certyfikatu `5F:F0:BB:69:DD:F0:48:52:7F:98:1F:91:24:F2:5C:CA:3E:8A:93:BB`; takiej instalacji obecne APK nie zaktualizuje. Jej aktualizacja wymaga pakietu podpisanego jej kluczem. Przed ewentualnym odinstalowaniem wykonaj eksport danych, ponieważ odinstalowanie usuwa prywatną historię i ustawienia.

## Pliki Scrivenera

Wybierz **Scrivener → Otwórz katalog Scrivenera…**, wskaż systemowym oknem lokalny katalog tekstów `Draft/Notes` i przyznaj dostęp do odczytu i zapisu. Atrament zapamiętuje uprawnienie SAF. Nie jest wymagany dostęp do całej pamięci urządzenia.

Przy pierwszym otwarciu przypisz role plikom. Pozostawione bez przypisania trafią do **Inne** i będą tylko do odczytu. Mapowania, komentarze, statystyki oraz Whiteboard są w `Notes/atrament.json`. Przenoś cały katalog razem z tym plikiem. Nowe źródła otrzymają formularz mapowania przy kolejnym otwarciu.

Otwieranie czyta aktualny tekst z dysku bez pytania o akceptację zmian. **Zapisz i autozapis aktualizują źródła Scrivenera.** Nowe teksty w otwartym projekcie dostają pliki TXT. Zewnętrzna zmiana pliku po jego otwarciu blokuje nadpisanie. Ponowne otwarcie odczytuje wersję z dysku. Brak uprawnienia do katalogu wymaga ponownego wskazania go w systemowym oknie.

Po powrocie z innej aplikacji Atrament odświeża aktualnie otwarty plik z dysku. W widoku całości odświeża pliki Struktury. Odczyt czeka na trwający zapis i zachowuje niezapisane edycje.

Aplikacja nie zawiera Google Drive ani tworzenia samodzielnych projektów. Eksport ZIP i załączniki korzystają z systemowego okna dokumentów. Starsze samodzielne projekty można pobrać z historii. Prywatna historia i kopie źródeł pozostają w danych aplikacji; wybrany katalog Scrivenera jest niezależny od tej pamięci.

APK ma zweryfikowany podpis. Test na emulatorze Nexus 7 z Androidem 15 obejmuje systemowy wybór folderu, mapowanie, zapis TXT i RTF, przełączanie scen z klawiaturą ekranową oraz ponowne otwarcie projektu.

[Pełna instrukcja Scrivenera](../../docs/SCRIVENER.md) · [Konfiguracja testu Androida](../../native/README.md#testy-tabletu-z-androidem)
