# Ktav application audit

Audit date: 2026-12-07

## Scope

Reviewed the tracked application tree (54 files), including the React renderer, Electron main/preload processes, document and spell-check services, editor utilities, UI components, Otzaria companion plugin, build configuration, and automated tests.

This was a source-level review plus CI validation. It is not a substitute for exercising the packaged app on a Windows machine or opening round-tripped documents in Microsoft Word.

## Findings fixed

1. **Imported HTML could retain unsafe URLs and active content.** The importer now removes active/embedded elements and event handlers, strips unsafe navigation/resource attributes, allows only web/mail/telephone/fragment links, and restricts embedded images to data-image or blob URLs.
2. **Renderer navigation treated every `file://` URL as trusted.** The Electron navigation guard now allows only the current app document, or same-origin localhost navigation during development. Arbitrary local file navigation is blocked.
3. **DOCX footnotes were not imported.** Native Word footnote references are restored as Ktav footnote markers; text from `word/footnotes.xml` becomes Ktav's editable footnote section.
4. **Mammoth's footnote links needed normalization.** Mammoth-generated reference links are converted to Ktav markers and its generated footnote list is removed in favor of the OpenXML footnote content.
5. **New footnotes after DOCX import could restart at 1.** The imported highest footnote ID is now used to seed Ktav's footnote counter.

## Regression coverage added

- Native OpenXML footnote import and editable-section output
- Native OpenXML footnote export structure and styles
- Imported footnote numbering continuation
- Imported HTML active-content and URL restrictions
- Electron renderer navigation restriction

## Additional updater work (v2.3.0 branch)

- Added a main-process GitHub Releases checker for installed Windows builds, with a manual Tools command and non-blocking periodic checks.
- Added bounded installer downloads, trusted GitHub asset-host validation, SHA-256 manifest verification, and a second local hash check immediately before launching the installer.
- Added explicit download cancellation and progress reporting.
- Added a pre-install workspace snapshot that captures the live editor DOM and writes both the workspace and recovery journal before restart.
- Updated the Windows workflow to validate version tags, run on pull requests, generate checksums, and publish tagged GitHub Releases. Portable and browser builds are not self-updated.

## Additional DOCX export fix

- The DOCX exporter previously flattened hyperlinks to plain text. Added native Word hyperlink relationships for safe HTTP(S), mailto, and tel targets.
- JavaScript, data, file, relative, and other unsupported targets are removed while visible link text is preserved.
- Added regression tests for allowed and rejected link schemes.

## Data-loss prevention fix

- The previous Electron close handler forcibly closed the window after 2.5 seconds even if the renderer had not confirmed a successful save.
- Replaced that silent timeout with a retry / keep-editing / explicitly-close-without-saving dialog.
- The renderer now captures the live editor DOM, saves the workspace and recovery journal, reads both back, and only acknowledges close after verification.
- The NSIS updater is configured to relaunch Ktav after a successful silent install.

## Known multi-window limitation

- The File menu's **New Window** command creates another renderer while all windows persist to the same installation-wide workspace file. Concurrent edits can overwrite one another because there is no per-window isolation or merge protocol; the app now warns before opening another window, and the updater refuses to run with multiple windows open.
- The in-app updater refuses to install while multiple windows are open, but ordinary multi-window editing remains a data-integrity risk. The long-term fix is per-window document state or a main-process shared workspace coordinator; until then, use one Ktav window.

## Remaining verification

- Run the pull-request workflow and inspect automated tests, TypeScript, Electron syntax, and renderer build results.
- On a real Windows machine, install v2.2.0, publish v2.3.0, check detection/download/checksum/install/restart, and verify the running version and documents after restart. This end-to-end update has not yet been performed.
- Test real DOCX files from Microsoft Word and Klei Kodesh, especially Hebrew RTL footnotes, multiple notes, and mixed-direction paragraphs.
- Open exported files in Microsoft Word and verify numbering, placement, and editability.
- Exercise file open/save, autosave/recovery, printing, spell-check UI, fonts, and the Otzaria bridge in the packaged Windows application.

Do not describe Klei Kodesh/Word compatibility or the Windows upgrade path as certified until representative documents and an installed-version upgrade pass those checks.
