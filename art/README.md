# SACP Verification Stamp artwork

Generator for the Agentic Trade Standard (SACP) verification seal, sticker and banners in 34 languages (the 32 most spoken plus Swedish and Hebrew).

```
python3 art/stamp.py --version 1.3 --month 2026-12 --domain agentictradestandard.org --out zite_deployment/stamps/1.3
python3 art/sheet.py   # contact sheets
```

- Needs `uharfbuzz`, `fonttools`, `babel`, `cairosvg`, `pillow`.
- Text is shaped with HarfBuzz and written as outlined paths, so the SVGs render the same everywhere with no font installed. Right-to-left scripts (Arabic, Urdu, Persian, Hebrew) are shaped per bidi run.
- Outputs per language: `sticker.svg`, `sticker-1200.png`, `sticker-600.png`, `banner-1200x400.svg/png`, `banner-728x90.svg/png`, plus `manifest.json` (must report `missing_glyphs: []`) and `sacp-stamp-master-template.svg` with live text and placeholders.
- The artwork never carries a price.
- Fonts: Noto Sans and its script families (Arabic, Devanagari, Bengali, Telugu, Tamil, Gujarati, Kannada, Gurmukhi, Thai, Hebrew, Ethiopic) and Noto Sans CJK, all under the SIL Open Font License 1.1. Fonts are not stored in this repo; get them from https://github.com/google/fonts and https://github.com/notofonts/noto-cjk .
- The stamp is a licensed mark: see https://agentictradestandard.org/verification/eula/ . A copied image proves nothing; verify at https://agentictradestandard.org/verify/ .
