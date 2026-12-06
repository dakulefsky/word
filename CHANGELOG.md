# Changelog — Ktav (כתב)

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
