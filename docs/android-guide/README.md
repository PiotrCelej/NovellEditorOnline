# Atrament Android user guide — English

[Open the PDF](../Atrament-Android-User-Guide-EN.pdf)

This illustrated guide covers the Android tablet APK **2.0.2, version code 8**. It contains 16 A4 pages, an interactive contents page, PDF bookmarks, and 11 different screenshots with captions and instructions.

The screenshots were captured from the signed APK on the isolated `Atrament_Api35` Android 15 emulator at 320 DPI, in landscape and portrait orientations. The fictional project **The Harbour Letters** contains synthetic source files and reference material. The packaged interface files were compared with the workspace sources and matched when the guide was prepared.

## Source and regeneration

- `index.html`: editable English content and print layout.
- `screenshots/`: original Android screenshots used in the PDF.
- `../../tools/build_android_guide.py`: PDF generation and document checks.
- `../../tools/capture_android_guide.py`: optional capture helper, restricted to `emulator-5586` / `Atrament_Api35`; its `prepare` action creates a new synthetic folder each time.

The build requires Python, Playwright, Microsoft Edge or Chromium, PyMuPDF and Pillow. The last two can be installed into the ignored workspace tool directory:

```powershell
python -m pip install --target .build-tools/doc-python pymupdf pillow
python tools/build_android_guide.py
```

The script writes `docs/Atrament-Android-User-Guide-EN.pdf`. It checks page layout before printing, then verifies page count, text extraction, embedded fonts, bookmarks and all 14 contents links. Chromium's named anchors are converted to explicit destinations at the top of the corresponding PDF pages.

Rendered pages, two contact sheets and `verification.json` are written to `.test-artifacts/android-guide/`. Inspect these images after changing the guide. The delivered edition was visually reviewed across all 16 pages; the keyboard illustration, main workspace, manuscript illustration and internal links were corrected during that review.

For new captures, use the SDK/emulator setup in [native/README.md](../../native/README.md#testy-tabletu-z-androidem). The helper requires an already running isolated emulator and operates only on that emulator. It does not edit the application source code.
