# Klei Kodesh integration audit and implementation plan

**Status: source audit started; no Klei Kodesh code has yet been copied into Ktav.**

This document supersedes the earlier assumption that Ktav must remain entirely separate from Klei Kodesh. The Ktav owner explicitly authorized AGPL-licensed incorporation on 2026-12-08. The goal is a native Ktav experience, not a Word add-in hosted in a different window.

## Verified architecture findings

### Ktav

- Ktav is a React + TypeScript editor hosted in Electron. Its active document is stored as HTML in `KtavDocument.contentHtml`; the editing surface is a `contentEditable` DOM element.
- Formatting commands currently operate on the live DOM / browser selection, and document changes are committed through Ktav's existing editor-change and undo handling.
- The app bundles an offline Hebrew Torah dictionary and an Aramaic lexical layer. English uses nspell with a bundled dictionary.
- Regex find/replace already exists in Ktav's own UI; it should be evaluated and tested rather than replaced wholesale.
- The current Ktav app does not contain the Klei Kodesh WPF/.NET runtime or its document engine.

### Klei Kodesh Torah Document Design

The upstream `KleiKodeshVsto/DocDesign/DocDesignTaskPane` is a .NET Framework 4.8 WPF library. Its project references Microsoft Word Interop and Office Tools. The task-pane view models are MVVM, but their operations call a static `Vsto` gateway exposing Word's `Application`, `Selection`, `Document`, and styles.

The upstream feature set includes:

- First-word character styling.
- Single- and double-column first-word hanging formatting.
- Centering the last line of a paragraph.
- Two-column balancing by iteratively changing paragraph spacing and inspecting Word's page/column geometry.
- Fine adjustment/reset of paragraph-before/after, line spacing, word spacing, character scale, and character stretch.
- Selection-change synchronization, undo grouping, and screen-update suppression.

**Important porting boundary:** the WPF task pane is not a drop-in component for Ktav. The project targets .NET Framework 4.8 and uses Word COM throughout. Ktav's editor is a browser DOM inside Electron. Reusing the existing view unchanged would either fail to load or expose controls whose operations cannot act on the Ktav document. Each command needs a Ktav document adapter and browser-native implementation, with explicit regression tests.

### Kitvei Hakodesh

The current C# backend is substantially more than a Word add-in. `KitveiHakodesh.Core` targets `net10.0-windows10.0.19041.0`, references a separate FTS library and document-conversion library, and includes databases such as `Dictionary.db` and `HebrewBooksCatalog.db`. It also contains seforim database access, catalog/search, annotations, downloads, and local-file indexing.

Ktav now builds the upstream Vue frontend and the native-AOT Windows service from a pinned Klei Kodesh commit in CI. The app hosts the service lazily when the user opens the Kitvei Hakodesh panel. The service is launched as a child process with a per-instance named pipe (`KHS_PIPE_NAME`, `KHS_OWNER_PID`); Ktav obtains its loopback endpoint/token over the pipe and exposes the frontend through a loopback-only local host. The host proxies authenticated `/rpc` and `/rpc-stream` calls and capability-based `/khs-file` reads. This keeps the backend local and avoids a Word/VSTO dependency.

The installer stages the frontend and service as separate resources, preserves the corresponding source tree, submodules, and the Ktav integration patch applied by `scripts/patch-klei-kodesh.mjs` in `KleiKodesh-Source.zip`, and includes the upstream AGPL license and notices. Ktav's right-click context menu can send a selected passage directly to the library's global search. The build intentionally does not include Klei Kodesh's private HebrewBooks R2 mirror credentials; the service uses its public HebrewBooks handler only, so downloads may have less fallback resilience when that site is blocked. The full data library still needs real Windows-app validation, including database discovery, first-run downloads, full-text indexing, catalog search, annotations, and file opening. The sidecar runs as the current user (not as an elevated Windows service); upstream notes that its USN-based live file watcher requires service/elevated mode. The first Ktav integration therefore must verify ordinary search/catalog use and provide a manual rescan path if live folder watching is unavailable. Ktav will not silently elevate or install a background system service. Audit every bundled database, corpus, font, package, submodule, and data-source license separately.

### Kiwix offline library

The VSTO project includes a customized `kiwix-js-main` web application hosted in a WinForms/WebView2 task pane. This is a genuine offline-reading feature, separate from the online curated browser. The Kiwix runtime, ZIM parser, upstream modifications, bundled assets, and each ZIM content file need their own license/provenance review. The intended Ktav integration is an in-app offline library screen with user-selected ZIM files stored outside the application install directory; do not bundle copyrighted ZIM encyclopedias by default.

### Curated website browser

The `WebSitesTaskPane` is a WPF/WebView2 tabbed browser with a customizable whitelist, drag-reordering, and multiple tabs. Ktav already runs on Chromium/Electron, so it does not need a second WebView2 host. The equivalent should use a hardened in-app browser surface or external browser handoff, with a curated editable bookmark catalogue, isolated navigation, and explicit download/permission policy. It must not weaken Ktav's existing Content Security Policy or expose Node APIs to web content.

### Regex Find & Replace

The upstream regex search model is largely UI-independent and has an injected `IWordService` boundary. Its search engine supports regex patterns, capture-group replacement, case sensitivity, whole-word matching, wildcard modes, result navigation, and formatted replacement options. Ktav already has regex search and replace, so the integration should compare feature-by-feature and add missing model capabilities without importing Word's WPF controls or WordService. The upstream model and its dependencies still require license review before direct code reuse.

### Nakdan

The C# `DictaApiClient` sends text to Dicta's HTTPS Nakdan endpoints and extracts vocalized output/options. This is a network service, not an offline engine. The UI can be native in Ktav, but vocalization must be clearly marked as requiring internet access and must not block normal offline editing. Add request limits, cancellation, clear failure handling, and a privacy notice before shipping it.

### Regex find/replace

Ktav already has a regex mode in its Find & Replace UI. Klei Kodesh also has a Word-specific WPF task pane. The right direction is to test Ktav's existing implementation against the upstream workflow and add missing functionality (selection scope, replace-all safety, zero-width matches, capture groups, invalid-pattern handling) rather than port Word COM UI.

### Hspell

Ktav's current license inventory says Hspell and its word lists were excluded because of AGPLv3. The Klei Kodesh repository contains old extracted Hspell-related Java class files inside the Nakdan source archive, but that alone does **not** establish that the current Nakdan client depends on them or that they are suitable for direct reuse. Hspell 1.4 is AGPLv3 for both engine and generated word lists. The owner authorized it; Ktav now builds the generated Hunspell dictionary from a pinned upstream source revision in Linux CI, loads it as an optional modern-Hebrew layer after first paint, and publishes the corresponding source archive with releases. It supplements rather than replaces Ktav's Torah dictionary. Windows CI still needs to verify the generated assets and full spell-check regression suite.

## Licensing decision and handling

The owner explicitly authorized AGPL incorporation into this personal Ktav project. That authorization resolves the project's prior internal decision to avoid AGPL code; it does not replace the license terms.

Before any upstream code is copied or adapted:

1. Preserve the upstream copyright, AGPLv3 license, and Klei Kodesh Section 7(b) additional attribution term.
2. When a copied/adapted Klei Kodesh component is present, show the exact end-user attribution in a reasonably visible place (the About dialog is the intended location): **"Based on Klei Kodesh — https://kleikodesh.github.io/"**
3. Keep the complete license and additional terms with the covered source and distributed copies.
4. If a covered version is conveyed to others, satisfy AGPL source-code and notice requirements for the covered work. A public repository containing adapted code should retain the corresponding source and license notices. Private modification/use without conveying copies is treated differently by AGPL §2; do not assume that a future installer, fork, hosted service, or third-party distribution is still private use.
5. Audit transitive dependencies and bundled data individually. The Klei Kodesh repository is a collection of components and submodules, not one uniformly licensed payload.

This is an engineering compliance checklist, not legal advice.

## Word-specific infrastructure to replace natively

Klei Kodesh also contains Word-host-specific plumbing. These are not features to keep as dependencies; Ktav should own the equivalent behavior:

| Word/VSTO component | Native Ktav replacement |
| --- | --- |
| Word Ribbon + context-menu XML | Ktav File/Edit/Format/Tools menus and editor right-click menu |
| Word `Selection` / `Range` actions | Ktav's contentEditable selection/range adapter, with explicit RTL-aware commands |
| `WdActionManager`, `UndoRecord`, `ScreenFreeze` | Ktav transaction wrapper that groups a formatting command into one undo step, preserves selection, suppresses intermediate renders, and commits once to autosave |
| VBA COM automation object and `.dotm` macros | Ktav's own macro recorder/player and keyboard shortcut registry; no COM automation or Word startup templates |
| Word task-pane manager and Office chrome | Ktav's existing dock/drawer system with native panel lifecycle, pop-out only where useful, and app theme propagation |
| Word window snap / child document helper | Ktav split-view document workspace; avoid opening a second app window that can overwrite the shared workspace |
| Word's built-in Hebrew thesaurus | Ktav dictionary/synonym provider backed by the Kitvei Hakodesh dictionary and vetted lexical sources; do not depend on Microsoft Office language packs |
| Word-to-PDF COM conversion | Implemented as native Electron `webContents.printToPDF` export, using Ktav's page size and margins |
| Word selection search/catalog/open-link/compare commands | Ktav editor context actions that send selected text to the integrated seforim library, open supported sefer links, and compare a source passage against the document using Ktav's tracked-change/undo model |
| Word add-in updater | Ktav's existing signed/checksummed GitHub release updater; never install or update Word add-ins |

The native PDF export path is now implemented. The selection-to-library workflows and the full Ktav split-view/macro/transaction adapters remain on the implementation list.

## Implementation sequence

1. **Finish Torah formatting foundation:** consolidate the new paragraph/spacing operations behind a shared Ktav formatting transaction, preserve selection, make each bulk action one Ktav undo operation, and ensure edits flow through the existing dirty/autosave path.
2. **Paragraph tools:** first-word style, hanging indent, center-last-line. Validate RTL/LTR, niqqud, mixed Latin/Hebrew runs, tables, footnotes, and multi-paragraph selections.
3. **Spacing tools:** paragraph before/after, line spacing, word spacing, character spacing/scale. The first native controls and DOCX mappings are in place; complete real Word/Klei Kodesh fixtures and verify visual round-trip before marking this complete.
4. **Two-column balancing:** the document-level column setting and CSS balanced layout are implemented. Next add page/section-aware column breaks and compare actual column balance against Klei Kodesh fixtures; only add manual paragraph-spacing compensation if Chromium's native balancing is insufficient.
5. **Nakdan:** add an optional online vocalization command with cancellation, progress, and transparent network-failure handling. Keep offline editing and spell-check unaffected.
6. **Kitvei Hakodesh:** evaluate the portable C# subset or a small Windows service bridge. Keep seforim indexing/search off the editor startup critical path and make database downloads opt-in.
7. **Hspell:** finish the source/data license and technical audit, then decide whether to replace or supplement the existing Hebrew checker. Do not bundle the historical extracted Java classes as a shortcut.
8. **Release checks:** run the full Windows workflow and add document fixtures for Torah typography, columns, DOCX import/export, undo/redo, autosave, and offline startup.

## Current implementation status

- Native Torah-formatting commands have been added to Ktav: bold first word, single/double hanging indents, center last line, paragraph spacing before/after, line spacing, word spacing, character spacing, and character width scaling.
- These commands are exposed in the Format menu and route through Ktav's existing editor-change commit path, so they mark the document dirty and schedule persistence.
- Ktav now has a one-/two-column document setting. The editor uses Chromium's native balanced CSS columns, DOCX export writes `w:cols`, and DOCX import reads the section column count. Standalone HTML export/import also preserves the column setting.
- DOCX paragraph export/import now maps before/after spacing, line spacing, and hanging indents. Character spacing and width scaling are mapped to OpenXML run properties.
- These first commands are native Ktav implementations informed by the upstream feature descriptions; no Klei Kodesh source code has yet been copied or adapted. The more specialized upstream first-word/hanging algorithm and Word-specific two-column balancing are not yet ported.
- Ktav's existing regex workflow remains in place; a feature-by-feature comparison with Klei Kodesh's richer regex engine is still required.
- Hspell 1.4 integration is in CI validation; no Kitvei Hakodesh database, Kiwix runtime, curated browser, or Dicta network client has been added to Ktav yet.
- Klei Kodesh attribution is now visible in Ktav's About dialog.
- Windows CI is running for the new commits; do not treat the feature as release-ready until the latest run passes and the formatting is tested in the installed Windows app.
