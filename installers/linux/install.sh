#!/bin/sh
set -eu
directory=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
package="$directory/atrament_1.0.0_amd64.deb"
[ -f "$package" ] || { echo "Brak pakietu: $package" >&2; exit 1; }
[ "$(uname -m)" = x86_64 ] || { echo 'Ten pakiet wymaga Linux x86_64.' >&2; exit 1; }
command -v apt >/dev/null 2>&1 || { echo 'Uzyj Ubuntu 22.04+ lub Debian 12+ z menedzerem apt.' >&2; exit 1; }
sudo apt install "$package"
printf '%s\n' 'Zainstalowano. Uruchom Atrament z menu aplikacji albo poleceniem atrament.'
