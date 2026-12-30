# Atrament 2.0 native builds

The shared interface is in `static/` and `templates/`. `static/native.js` selects the transport to the native host. The packaged applications do not require a Python server.

- `desktop`: Electron with context isolation, a sandboxed renderer and restricted IPC. `ScrivenerStore` handles the selected folder, mappings in `Notes/atrament.json`, SHA-256 checks and source backups. `NativeStore` stores settings, history and recovery state; it does not create separate projects.
- `android`: a Java Activity with local assets in a WebView. `ScrivenerFiles` reads and writes the selected folder through the Storage Access Framework (SAF). Google Play services and Google sign-in are not required.

Opening source files always reads their text from disk. Manual saves, autosave and closing write to the existing sources. New text documents in a linked project receive TXT files. Mappings and data for additional features travel with `Notes/atrament.json`. See the [Scrivener guide](../docs/SCRIVENER.md) (Polish) for details.

Saving when switching documents runs in the background and combines pending requests. A Web Worker converts TXT/RTF, computes SHA-256 hashes and serializes mappings. If the WebView cannot load the worker module, the application performs the same transformations on the main thread. Android still handles files in a separate queue outside the UI thread. Windows uses asynchronous I/O in the Electron host.

When opening a single file or returning to the foreground, the application reads only the selected source, without decoding the entire folder again or reading `atrament.json`. In the whole-manuscript view, it reads the files in Structure. Android forwards `onResume` and `onWindowFocusChanged` signals to the shared resume handler. Unsaved edits take precedence over disk refreshes. Manual saves and closing wait for the queue to finish.

## Build on Windows

Use Windows x64, PowerShell and Python 3.10 or later. Run all commands from the repository root. Internet access is needed to download the toolchain, SDK packages and Gradle dependencies. The scripts download the required Electron, JDK, Gradle and Android command-line tools; a separate Node.js or Java installation is not needed for this workflow.

Tools and caches are stored in the Git-ignored `.build-tools` directory, with intermediate output in `.build-work`.

Download the toolchain and install the Android SDK packages:

```powershell
python tools/bootstrap_standalone.py
python tools/setup_android.py
```

Build the Windows ZIP, Linux DEB and signed Android APK:

```powershell
python tools/package_desktop.py --platform windows
python tools/package_desktop.py --platform linux
python tools/build_android.py
```

Output packages:

- `installers/windows/Atrament-Windows-x64.zip`
- `installers/linux/atrament_2.0.0_amd64.deb`
- `installers/android/Atrament-Android-tablet.apk`

The repository's Android build uses SDK 35, Android Gradle Plugin (AGP) 8.9.1, Gradle 8.14.3 and JDK 21. The minimum API level is 26, the version code is 8 and the APK version is 2.0.2. The selected Electron version and runtime download checksums are recorded in `.build-tools/versions.json` and `Atrament/BUILD.json` inside the Windows ZIP.

The Android private signing key (`.build-tools/android-signing.p12`) and password (`.build-tools/android-signing-password.txt`) remain in `.build-tools` and are not included in the packages. Back up both files for future updates and restore them before building an update. The build script creates a signing key if none exists. The public certificate is written to `installers/android/CERTIFICATE.txt`.

After building both the Windows and Android packages, run:

```powershell
python tools/test_desktop.py
python tools/check_packages.py
```

`tools/check_packages.py` compares the packaged sources with the workspace, checks the APK version and signature, and writes SHA-256 manifests and `installers/BUILD-REPORT.json`. It expects the original release signing certificate, so an APK signed with a newly generated key will not pass that certificate check.

The native Windows test performs real operations on synthetic sources: saving without a dialog, enforcing the read-only Other section, reading external changes, handling new files, remapping and restoring a project from its folder alone. Browser tests use the File System Access API. See the [main README](../README.md#verify-changes) for browser test dependencies and commands. A physical tablet is needed to verify a particular SAF document provider.

## Android tablet tests

`python tests/android_tablet_checks.py` runs a touch-enabled Nexus 7 profile in Chromium with an in-memory test filesystem. It also checks startup when the worker module is blocked.

`python tests/android_writing_checks.py` verifies daily goals for texts in Structure, project independence and the exact number of newlines saved in TXT and RTF files.

`python tests/android_resume_checks.py` verifies refreshes after focus, visibility and native resume events, selective reads, protection of unsaved changes and IME composition, and races involving saves and subsequent returns to the application.

`python tests/android_emulator_checks.py` installs the signed APK on an isolated Android 15 emulator with an English interface. The test creates its own folder and files, selects the folder through the system SAF picker, checks file contents and mappings, and restarts the application. Screenshots are saved in `.test-artifacts`. You can pass the path to another Atrament APK as an argument.

`python tests/android_writing_emulator.py` checks the daily goal counter and saving after pressing Enter on the Android keyboard, using the same emulator. It reads the original TXT bytes and RTF paragraphs from the SAF folder. It uses the default AOSP LatinIME keyboard with the English (US) layout at a resolution of 1200 × 1920 and 320 DPI.

`python tests/android_resume_emulator.py` checks returning from the home screen after TXT and RTF files have been replaced externally. It requires the same process and Activity to remain alive, and verifies updated RTF protection, unchanged file bytes after reading and further editing of the new version. It accepts an optional APK path.

After setting up the SDK and building the APK, configure the environment in PowerShell from the repository root:

```powershell
$env:JAVA_HOME = (Resolve-Path .build-tools/jdk).Path
$env:ANDROID_HOME = (Resolve-Path .build-tools/android-sdk).Path
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:ANDROID_USER_HOME = (Resolve-Path .build-tools/android-user).Path
$env:ANDROID_AVD_HOME = "$env:ANDROID_USER_HOME\avd"
```

Before the first run, download the system image and create a 600 dp-wide tablet profile:

```powershell
& .build-tools/android-sdk/cmdline-tools/latest/bin/sdkmanager.bat 'emulator' 'system-images;android-35;default;x86_64'
'no' | & .build-tools/android-sdk/cmdline-tools/latest/bin/avdmanager.bat create avd --name Atrament_Api35 --package 'system-images;android-35;default;x86_64' --device 'Nexus 7 2013'
```

Start the emulator on port 5586. Once it has booted, run the tests and shut it down:

```powershell
Start-Process -FilePath '.build-tools/android-sdk/emulator/emulator.exe' -WindowStyle Hidden -ArgumentList '-avd','Atrament_Api35','-port','5586','-no-snapshot','-no-window','-no-audio','-gpu','swiftshader_indirect'
& .build-tools/android-sdk/platform-tools/adb.exe -s emulator-5586 wait-for-device
while ((& .build-tools/android-sdk/platform-tools/adb.exe -s emulator-5586 shell getprop sys.boot_completed) -ne '1') { Start-Sleep -Seconds 2 }
python tests/android_emulator_checks.py
python tests/android_writing_emulator.py
python tests/android_resume_emulator.py
& .build-tools/android-sdk/platform-tools/adb.exe -s emulator-5586 emu kill
```
