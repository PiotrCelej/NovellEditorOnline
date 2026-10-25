$ErrorActionPreference = 'Stop'
$archive = Join-Path $PSScriptRoot 'Atrament-Windows-x64.zip'
if (-not (Test-Path -LiteralPath $archive)) { throw "Brak pakietu: $archive" }
$programsRoot = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Programs\Atrament'))
$versionRoot = Join-Path $programsRoot '1.3.1'
New-Item -ItemType Directory -Force -Path $versionRoot | Out-Null
Expand-Archive -LiteralPath $archive -DestinationPath $versionRoot -Force
$executable = Join-Path $versionRoot 'Atrament\Atrament.exe'
if (-not (Test-Path -LiteralPath $executable)) { throw 'Pakiet nie zawiera Atrament.exe.' }
$shortcutShell = New-Object -ComObject WScript.Shell
$menu = [Environment]::GetFolderPath('Programs')
$shortcut = $shortcutShell.CreateShortcut((Join-Path $menu 'Atrament.lnk'))
$shortcut.TargetPath = $executable
$shortcut.WorkingDirectory = Split-Path -Parent $executable
$shortcut.Description = 'Atrament - pracownia opowiesci'
$shortcut.Save()
Write-Host "Zainstalowano: $executable"
Write-Host 'Uruchom Atrament z menu Start. Projekty i ustawienia pozostaja przy aktualizacjach.'
