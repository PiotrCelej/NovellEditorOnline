# Atrament

Atrament 2.0 is a local editor for Scrivener text files on **Windows, Linux and Android tablets**. Open a Scrivener text sync folder and map its TXT/RTF files to the novel structure, characters, places or notes. Unmapped files appear in the read-only **Other** section.

Mappings and additional data are saved in `Notes/atrament.json`. To continue working on another device, transfer the entire folder and open it in Atrament. Newly discovered files are shown in the mapping form. Opening a folder reads the current text from disk without asking you to approve changes.

**Save / Ctrl+S and autosave write directly to the Scrivener source files.** The application does not include Google Drive integration or standalone project creation. It supports `Draft/Notes` text folders and flat TXT folders, rather than Scrivener's internal `.scriv`/`.scrivx` projects.

Features include a formatted text editor, novel structure, search, characters and places with name highlighting, comments on text selections, Whiteboard and attachments, word counts and daily goals, history and ZIP export, focus mode, full screen, contrast settings, text scaling and five interface languages.

- [Scrivener guide](docs/SCRIVENER.md) (Polish)
- [Windows: installation and ZIP package](installers/windows/README.md) (Polish)
- [Linux amd64: DEB package and installation](installers/linux/README.md) (Polish)
- [Android: APK and installation](installers/android/README.md) (Polish)
- [Android tablet user guide](docs/Atrament-Android-User-Guide-EN.pdf) (English PDF)
- [Build instructions](native/README.md)
- [Project summary and handoff instructions for the next agent team](docs/AGENT_HANDOFF.md) (Polish)

## Run in a browser

With Python 3.10 or later, run the following command from the repository root, then open <http://localhost:8000>:

```sh
python app.py
```

The server uses only the Python standard library. Chrome or Edge with folder access is required. On Android, use the native APK.

## Verify changes

Browser checks require Playwright:

```powershell
python -m pip install -r requirements-dev.txt
```

The tests use Microsoft Edge from its default Windows installation path when available. Otherwise, install Playwright's Chromium:

```powershell
python -m playwright install chromium
```

Run the following checks from the repository root. Build the Windows package before running `tools/test_desktop.py`.

```powershell
python -m unittest discover -s tests -p "test_*.py"
python tests/browser_checks.py
python tests/android_tablet_checks.py
python tests/android_writing_checks.py
python tests/android_resume_checks.py
python tools/test_desktop.py
```

The tests use synthetic projects. The Windows test launches the packaged application with an isolated profile. After building both the Windows and Android packages, `python tools/check_packages.py` compares them with the current source code and verifies the APK's release signature.

The Android emulator APK test covers folder selection through the Storage Access Framework (SAF), mapping, editing and saving TXT and RTF files. See the [Android tablet test instructions](native/README.md#android-tablet-tests) for emulator setup.
