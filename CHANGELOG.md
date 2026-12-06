# Changelog — Ktav (כתב)

## v2.1.0 — Typography, 3-Language Offline Spell-Checking & UX Polish

### Offline Typography & Searchable Font Selector
- Expanded the offline font collection to **24 curated entries** across 4 categories (**Traditional Hebrew**, **Modern Hebrew**, **English Serif**, **English Sans-Serif**): **17 legally bundled offline fonts** (SIL OFL 1.1 / MIT) plus **7 Windows system font references** (`David`, `Narkisim`, `Miriam`, `Guttman Vilna`, `Georgia`, `Times New Roman`, `Arial`).
- Paired every font with a **dual-script CSS fallback stack** so mixed Hebrew and English text renders harmoniously within the same paragraph while preserving RTL/LTR directionality, niqqud, cantillation, numbers, and punctuation.
- Replaced the native font `<select>` with a compact, **searchable `FontPicker` dropdown** featuring live native previews (`אבג` / `Aa`), keyboard navigation (`ArrowUp`/`ArrowDown`/`Enter`/`Escape`), active selection preservation, and computed font detection under the cursor.
- Upgraded OpenXML `.docx` export (`styles.xml` and run properties) to map each font to separate **`w:ascii` / `w:hAnsi`** (Latin) and **`w:cs`** (complex-script Hebrew/Aramaic) Word font faces.

### Serious Offline 3-Language Spell-Checking (Zero AGPL/GPL)
- **English**: Bundled `nspell` (MIT) + SCOWL `dictionary-en` (MIT AND BSD) offline in `public/vendor/en/` (~542 KB) augmented with ~195 scholarly Judaica/Torah transliterations.
- **Hebrew / לשון הקודש**: Upgraded the morphological analyzer over the bundled 102,465-entry Torah lexicon (`public/vendor/dictionary.js`) with compound prefix chains, possessive/plural/verbal suffixes, medial-to-final letter normalization, rabbinic acronyms/gematria, full niqqud/cantillation preservation, and conservative *Ktiv Male/Chaser* recognition.
- **Rabbinic Aramaic / ארמית**: Added a dedicated Babylonian & Palestinian Talmudic lexicon (`src/services/aramaicLexicon.ts`), proclitic/suffix inflectional analyzer, and configurable strictness (`Conservative` default vs. `Standard`) tolerating legitimate `-א`/`-ה` and plene/defective Talmudic variants. Documented transparently as a lexical/inflectional recognizer rather than a full syntactic parser.
- **License Audit (`LICENSES.md`)**: Audited and explicitly **excluded Hspell** (GNU AGPLv3, including derived word lists) and CAL (restricted academic distribution) to preserve permissive/closed distribution compatibility.
- **Behavior & UX**:
  - Subtle wavy red underline (`1.1px`, dark-paper calibrated) with **debounced caret-safe auto-check while typing** that skips the active word touching the collapsed caret and never auto-replaces words.
  - Right-click context menu now displays the detected language (`Hebrew` / `Aramaic` / `English`), up to 5 suggestions (replacing only the clicked occurrence), **Add to Personal Dictionary**, **Ignore Once**, and **Ignore Throughout Document**.
  - Per-document spell language mode (`Auto`, `Hebrew`, `Aramaic`, `English`, `Off`) persisted on each document and accessible from the Tools menu, Spell-Check review drawer, and a quiet bottom status-bar trigger.
  - Updated Electron CSP `connect-src` from `'none'` to `'self'` so the bundled local English Hunspell files load offline inside Electron while still blocking all external origins.

### Distraction-Free UX Polish
- Added a subtle one-click floating **Exit Focus** button in the top-right corner during Focus/Read mode (`F11`).
- Upgraded the `Spell-Check` side drawer with language mode selector, Aramaic strictness selector, auto-check toggle, offline dictionary status, jump-to-word scrolling, restore ignored words, and multi-language Personal Dictionary management.

---

## v2.0.0 — Standalone Release (Separated from Otzaria)

### Upstream Separation & Removed Otzaria Dependencies
All 25 `Otzaria` SDK references and `src/manifest.json` from `YairDaniel11/otzaria-word-plugin` (v1.3.6) were removed and replaced:

- Removed `src/manifest.json` (`com.otzaria_word_editor.newplugin`, plugin permissions, `toolTab` contribution).
- Removed `Otzaria.on('plugin.boot')` lifecycle handshake → direct standalone boot.
- Removed `Otzaria.on('theme.changed')` & `applyOtzTheme()` → native OS `prefers-color-scheme` / Electron `nativeTheme` synchronization + manual Light/Dark theme switch with Dark Paper toggle.
- Removed `Otzaria.call('storage.get' / 'storage.set')` → unified `KtavHost` adapter (`IndexedDB` in browser preview; atomic write-then-rename filesystem storage in Windows Electron).
- Removed `Otzaria.call('reader.addContextMenuItem')` → full standalone in-editor right-click context menu with Hebrew spell-check suggestions and table commands.
- Removed `Otzaria.call('reader.openBook')`, `reader.getCurrentState`, `library.findBooks`, and `search.fullText` → standalone local cross-document links (`data-ktav-doc`) and offline local library search across open tabs, archive entries, sticky notes, and quick clips.
- Replaced `exportOtzaria()` → standard Plain Text (`.txt`), Standalone HTML (`.html`), Native `.ktav`, and OpenXML `.docx` export.

### Preserved & Enhanced Core Capabilities
- **Bundled 1.5 MB Hebrew Torah Spell-Check Dictionary** (`public/vendor/dictionary.js`) with upstream grammatical prefix lookup rules (`ד/ו/ב/כ/ל/מ/ה/ש`), niqqud stripping, geresh/gershayim normalization, custom user dictionary persistence, and fast offline edit-distance-1 Hebrew suggestions.
- **OpenXML `.docx` Exporter & Mammoth.js Importer** upgraded with explicit section/paragraph/run `<w:bidi/>`, `<w:rtl/>`, `<w:rtlGutter/>`, mixed Hebrew/English bidi run splitting, numbering definitions (`word/numbering.xml`), tables (`w:bidiVisual`), embedded media (`word/media/*`), page borders, and page breaks.
- **Full Feature Set**: Rich-text formatting, custom per-document undo/redo stack, multi-document tabs with dirty-state close guard, headings & outline navigation, Table of Contents generator, footnotes & endnotes, sticky notes, inline comments, track changes (accept/reject all), document protection (read-only), format painter, macro recorder/runner & script editor, keyboard shortcuts, reusable quick clips, image insert & interactive width resizing, drag-and-drop file/image import, book compiler (merge chapters), Torah document templates, rolling backups, crash-recovery journal, and clean print pipeline.

### UI/UX & Offline Typography
- Redesigned into a restrained, distraction-free **English interface with Hebrew-first RTL editing**.
- Minimal single-row top bar with 6 structured dropdown menus (`File`, `Edit`, `Insert`, `Format`, `Tools`, `View`), compact formatting strip, and collapsible extended toolbar.
- 100% offline bundled fonts: `Frank Ruhl Libre`, `Heebo`, `Plus Jakarta Sans`, and upstream `Selawik` (`selawk.woff2`, `selawkb.woff2`). Zero CDN dependencies.

### Windows Desktop Architecture (Electron)
- Added `electron/main.cjs` and `electron/preload.cjs` with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, strict offline CSP, validated IPC channels, single-instance lock, Windows file associations (`.docx`, `.ktav`), multi-window support, and atomic write-then-rename saves.
- Added `electron-builder.yml` (NSIS installer + portable `.exe`, desktop shortcut, app icon) and `.github/workflows/build-windows.yml`.

## Attribution
Adapted with explicit permission from **Yair Daniel**'s open-source repository `YairDaniel11/otzaria-word-plugin` (v1.3.6). Bundled third-party components: JSZip v3.10.1 (MIT / GPLv3), Mammoth.js (BSD-2-Clause), Selawik / Frank Ruhl Libre / Heebo / Plus Jakarta Sans (SIL OFL / MIT).
