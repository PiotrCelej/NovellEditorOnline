#!/bin/sh
set -eu
directory=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
apk="$directory/Atrament-Android-tablet.apk"
[ -f "$apk" ] || { echo 'Brak pliku APK.' >&2; exit 1; }
command -v adb >/dev/null 2>&1 || { echo 'Zainstaluj Android Platform Tools (adb) lub otworz APK bezposrednio na tablecie.' >&2; exit 1; }
if [ "$#" -gt 0 ]; then adb -s "$1" install -r "$apk"; else adb install -r "$apk"; fi
printf '%s\n' 'Zainstalowano Atrament na tablecie.'
