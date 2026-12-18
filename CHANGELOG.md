# Changelog — Ktav (כתב)

## v2.3.5 — Headers, saving and Kitvei Hakodesh

### English

- Format page headers independently, undo header edits, and keep large headers clear of the body when printing. Heading 1 no longer adds a horizontal line.
- Preserve Hebrew heading sizes and underlining when reopening Word documents.
- Save during continuous typing and warn when a newer browser tab has saved the workspace.
- Reuse the Kitvei Hakodesh library session, keep setup preferences across restarts and reconnect after database changes. You may need to complete setup once after updating.
- Improve HebrewBooks search and PDF downloads, document images and website links.

### עברית

- אפשר לעצב את הכותרת העליונה ולבטל שינויים בה בנפרד מגוף המסמך. כותרות גדולות מקבלות מקום בהדפסה, וסגנון ״כותרת 1״ אינו מוסיף עוד קו אופקי.
- גודל הגופן והקו התחתון בכותרות בעברית נשמרים בפתיחה חוזרת של מסמכי Word.
- שמירה אוטומטית גם בזמן הקלדה רצופה והתראה אם לשונית אחרת שמרה גרסה חדשה יותר.
- כתבי הקודש שומר את ההגדרות ומתחבר מחדש לאחר שינוי במאגר הספרים. ייתכן שיהיה צורך להשלים את ההגדרה פעם אחת לאחר העדכון.
- שיפורים בחיפוש ובהורדת קובצי PDF מהיברו־בוקס, בהצגת תמונות ובפתיחת אתרים.

## v2.3.4 — Editing and library improvements

### English

- Open Kitvei Hakodesh from the book icon. Browse beside the manuscript, review citations before inserting, and keep the library open for the next source.
- The formatting toolbar wraps in narrow windows. Headings preserve paragraph direction, and the document outline is easier to reach.
- The font size control shows the selected text’s actual size. Word and HTML exports use the editor’s default font size.
- PDF, HTML, and plain text exports create separate copies. Saving afterward continues to update the document you are editing.
- Use the arrow keys to switch document tabs and F2 to rename them. The close dialog offers Keep Editing, Discard Changes, and Save and Close.

### עברית

- פתחו את כתבי הקודש באמצעות סמל הספר. אפשר לעיין בספרייה לצד המסמך, לבדוק את המקור לפני ההוספה ולהמשיך למקור הבא.
- סרגל העיצוב עובר לשורה נוספת בחלון צר. החלת סגנון כותרת שומרת על כיוון הפסקה, וכפתור מבנה המסמך נגיש גם בחלון צר.
- בורר גודל הגופן מציג את הגודל בפועל של הטקסט המסומן. ייצוא ל־Word ול־HTML שומר על גודל הגופן המוגדר בעורך.
- ייצוא ל־PDF, ל־HTML או לטקסט פשוט יוצר עותק נפרד. פעולת השמירה הבאה ממשיכה לעדכן את המסמך שאתם עורכים.
- עברו בין לשוניות המסמכים באמצעות החצים ושנו את שמן עם F2. לפני סגירת מסמך עם שינויים, אפשר להמשיך לערוך, לבטל את השינויים או לשמור ולסגור.

## v2.3.3 — Bilingual editing and sefer production

### English

- Open the searchable Hebrew and English guide from the **?** button or **F1**. Choose the interface language and layout direction separately in Settings.
- Use **Insert → Sefer Production** to add source footnotes, editorial endnotes, running headers, and an index of sources. PDF export calculates the index page numbers from the printed pages.
- Preview and insert cited quotations from Kitvei Hakodesh. The library opens in your chosen interface language and direction.
- Restore backups and archived drafts with their running headers and page layout. Word import preserves supported page sizes, margins, columns, and running headers.
- Updates can be installed in folders whose names contain spaces. If an older updater reports a 350 MiB limit, run this release’s Windows Setup over your existing installation.

### עברית

- פתחו את המדריך בעברית ובאנגלית באמצעות **?** או **F1**. בהגדרות אפשר לבחור בנפרד את שפת הממשק ואת כיוונו.
- בתפריט **הוספה ← הפקת ספר** אפשר להוסיף הערות שוליים למקורות, הערות סיום מערכתיות, כותרות רצות ומפתח מראי מקומות. ייצוא ל־PDF מחשב את מספרי העמודים במפתח.
- צפו בתצוגה מקדימה והוסיפו ציטוטים עם מקור מכתבי הקודש. הספרייה נפתחת בשפה ובכיוון שבחרתם לממשק.
- שחזור מגיבוי או מהארכיון שומר את הכותרת הרצה ואת פריסת הדף. ייבוא מ־Word שומר גדלי דף, שוליים וטורים נתמכים ואת הכותרת הרצה.
- עדכונים עובדים גם בתיקיות ששמן כולל רווחים. אם מנגנון עדכון ישן מדווח על מגבלת 350 MiB, הפעילו את קובץ ההתקנה של גרסה זו מעל ההתקנה הקיימת.

## v2.3.2 — Larger in-app updates

- Allow verified Windows installers up to 1 GiB in the updater.
- Check installer size in Windows CI before publishing.
- Install this update manually if your installed build still uses the 350 MiB limit.

## v2.3.1 — Desktop test update

- Default the interface to Hebrew, with an independent interface direction setting and an English option.
- Fix Format Painter, font selection, undo, regex search, and stale recovery handling.
- Preserve manual PDF page breaks in one- and two-column documents.
- Update Ktav branding, the desktop runtime, and installer tooling.

## v2.3.0 — In-app updates

- Added a Windows desktop update checker under Tools → Check for Updates.
- Downloads the official GitHub Release installer and verifies its SHA-256 checksum before installation.
- Saves the live editor contents, workspace, and recovery journal before restarting to apply an update.
- Windows version tags now publish the installer, portable executable, Otzaria plugin, and checksum manifest as GitHub Release assets.
- Added safe native Word hyperlink export for HTTPS, HTTP, mailto, and tel targets; active-content and local-file targets are stripped while preserving visible text.
- Background checks are periodic and non-blocking; offline editing remains available.
- Window closing now verifies the live editor, workspace, and recovery journal; if saving cannot be verified, Ktav stays open unless the user explicitly chooses to close without saving.
- The silent NSIS update installer relaunches Ktav after installation.

## v2.2.0 — Reliability, Hebrew & Aramaic Spell-Checking Accuracy & Windows Packaging Fixes

### Windows Build, Packaging & File Associations
- Fixed GitHub Actions Windows workflow (`.github/workflows/build-windows.yml`) to use `oven-sh/setup-bun@v2` and `bun install --frozen-lockfile` matching `bun.lock` instead of failing `npm ci`, added lint/syntax/test checks before packaging, and verified both installer and portable `.exe` outputs.
- Generated a real 6-layer Windows application icon (`build/icon.ico`: 256, 128, 64, 48, 32, and 16 px RGBA) plus `public/icon.png` (256×256) and fixed Electron's runtime icon path resolution in `electron/main.cjs`.
- Updated `electron-builder.yml` with separate `artifactName` templates (`Ktav-Setup-${version}-${arch}.${ext}` and `Ktav-Portable-${version}-${arch}.${ext}`) so portable builds no longer overwrite the NSIS installer.
- Scoped Windows default file associations exclusively to `.ktav` (removed `.docx` takeover by default; `.docx` remains fully supported via File → Open, drag-and-drop, and export).
- At v2.2.0, automatic release publishing and in-app updating were not yet configured. v2.3.0 adds the release and update pipeline; Windows code signing remains a separate future step. The Windows `.exe` installer must be built on a Windows runner.

### Hebrew & Rabbinic Aramaic Spell-Checking Accuracy
- Fixed Unicode Hebrew tokenizer bug where `\u05BE` (maqaf `־`), `\u05C0` (paseq `׀`), and `\u05C3` (sof pasuq `׃`) were swallowed inside `\u0591-\u05C7`, gluing pointed Tanakh words together.
- Fixed trailing-geresh rabbinic abbreviations (`תוס'`, `סי'`, etc.) so they are recognized before trailing apostrophe stripping.
- Added orthographic rejection for invalid Hebrew/Aramaic combinations (misplaced medial final letters, triple identical letters, invalid trailing double `הה`), expanded compound Hebrew prefix chains and suffixes (including Mishnaic `-ין` → `-ים` and feminine `-ת` → `-ה`), and added niqqud-guided defective → plene lookup for pointed holam/qubuts.
- Upgraded `getHebrewOrAramaicSuggestions()` with scored ranking (medial final repair, final-letter fix, doubled-letter collapse, Aramaic `-א`/`-ה`, transposition, deletion, phonetic Hebrew groups, SI-1452 keyboard adjacency, and primary-language lexicon bonus).
- Expanded `src/services/aramaicLexicon.ts` with ~230+ authentic Babylonian/Palestinian Talmudic terms, filtered ~46 stray modern Israeli Hebrew forms out of the Aramaic lexicon, added `matchAramaicBinyan()` inflectional recognition, tightened conservative variant checks, and refined `looksAramaicToken()` so Hebrew is not misclassified as Aramaic.
- Added a real Torah & Talmud Bavli spell-check evaluation suite (`tests/spell-eval.test.mjs`) covering ordinary Hebrew, pointed & unpointed Tanakh, Rabbinic Hebrew, pure Aramaic Gemara dialogue, interleaved Bavli passages, abbreviations, mixed Hebrew/English, uncommon valid Torah words, and genuine errors with ranked suggestions.

### Document Compatibility & Maintainability
- Upgraded `importDocxBytes()` in `src/services/docxService.ts` to align per-paragraph metadata (`dir`, `text-align`, dual-script `font-family`, headings) across non-empty paragraphs when Mammoth strips empty ones, added `'u => u'` underline preservation, and enhanced the offline OpenXML fallback parser.
- Preserved `spellMode` and `ignoredWords` when saving and reopening native `.ktav` files via extracted `serializeKtavDocument` / `parseKtavDocument`.
- Added automated tests for Windows packaging config, `.ktav` round-trip, and `.docx` import round-trip (both XML fallback and bundled `mammoth.min.js`) in `tests/ktav.test.mjs`.
- Extracted `src/utils/editorDom.ts`, `src/components/TabBar.tsx`, `src/components/StatusBar.tsx`, and `src/components/ContextMenu.tsx` from `src/App.tsx` with zero UX changes.

---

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
