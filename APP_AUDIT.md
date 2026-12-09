# Ktav application audit

Audit date: 2026-12-07

## Scope

Reviewed the tracked application tree (55 files), including the React renderer, Electron main/preload processes, document and spell-check services, editor utilities, UI components, Otzaria companion plugin, build configuration, and automated tests.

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

## Desktop workspace ownership

The Electron main process reuses an existing editor window for subsequent launches and file associations. The File menu no longer offers a second writer to the shared workspace. Document tabs are still available in the primary window. Browser tabs use a separate persistence implementation and still need a concurrency review.

## Remaining verification

- Run the pull-request workflow and inspect automated tests, TypeScript, Electron syntax, and renderer build results.
- On a real Windows machine, install v2.2.0, publish v2.3.0, check detection/download/checksum/install/restart, and verify the running version and documents after restart. This end-to-end update has not yet been performed.
- Test real DOCX files from Microsoft Word and Klei Kodesh, especially Hebrew RTL footnotes, multiple notes, and mixed-direction paragraphs.
- Open exported files in Microsoft Word and verify numbering, placement, and editability.
- Exercise file open/save, autosave/recovery, printing, spell-check UI, fonts, and the Otzaria bridge in the packaged Windows application.

Do not describe Klei Kodesh/Word compatibility or the Windows upgrade path as certified until representative documents and an installed-version upgrade pass those checks.


## Additional findings from the 2026-12-07 repository-wide review

6. **Workspace autosave did not observe document-list changes.** Creating or
   importing a document, renaming a tab, changing document direction, or
   switching document state could update the document array without scheduling
   persistence. Autosave now observes the document list as well as metadata.
7. **Manual Save Workspace could report success after a failed write.** The
   persistence routine now returns an explicit success result and the UI only
   displays the success toast when the workspace and recovery journal save.
   Optional rolling-backup failures no longer change a successful workspace
   save to "Unsaved".
8. **Concurrent atomic writes could collide or overwrite out of order.** Writes
   to the same destination are now serialized and use unique temporary names.
9. **Large imported files were read fully before any size check.** Electron now
   checks the file type and size before loading its bytes into memory.
10. **English spell-check could not initialize in packaged Electron.** The
    renderer previously used `fetch('/vendor/...')`, which resolves incorrectly
    under the packaged `file://` origin and is blocked for local-file fetches.
    The desktop renderer now asks the main process to read the bundled offline
    dictionary; browser mode uses the configured relative base path.
11. **The in-app updater cannot access private-repository releases.** The app
    uses an unauthenticated GitHub Releases API request, but
    `dakulefsky/word` is private. The updater now reports this explicitly.
    A separate public release feed is required; embedding a personal token in
    the app is not an acceptable workaround.

These fixes have regression checks in the current branch. Windows packaging and
a real installed-app smoke test remain necessary before declaring the app
stable.


12. **Malformed native-document metadata could reach React unvalidated.** A
    damaged or hand-edited `.ktav` file could provide an object as its title or
    invalid scroll/protection metadata. The parser now normalizes those fields
    before creating a document.
13. **Renderer exceptions had no visible fallback.** A React render exception
    could leave the Electron window blank. A root error boundary now shows the
    error message and reload action, and writes the exception to the renderer
    console so the main-process diagnostic listener can capture it.
14. **Browser and drag-drop imports read unbounded or unsupported files.**
    Browser file selection and drag-drop now validate extensions and a 100 MB
    limit before reading bytes; both image drops and image-picker imports are capped at 20 MB.
    File-open failures are surfaced to the user instead of becoming unhandled
    promise rejections.

## December 8 commercial-readiness audit

This pass followed editor state through export, Electron window ownership and shutdown, then checked the DOCX serializer, find loop, startup integration and packaging configuration. A full release qualification remains open.

| Area | Findings and verification |
| --- | --- |
| Desktop workspace ownership | Removed the second writer to the installation workspace. File launches are routed into the same window. Source regression passes. Repeat on installed Windows, including file associations and close/reopen. |
| Save, close and recovery | File export preserves edits that arrived during the save and clears dirty state only for the exported revision. Save-and-close leaves newer changes open and carries column layout into Word export. Desktop close uses its verified IPC write without an additional unload write, and aborts confirmation if the editor changes while persistence is checked. Exercise slow disks, simultaneous autosave/recovery, canceled dialogs, app termination and browser-tab concurrency before distribution. |
| Torah editing and interoperability | Chromium exercises reverse mixed-script selections, first-word formatting across inline markup, spacing resets and DOCX paragraph properties. Word export combines quote and hanging indentation into one property, preserves LTR paragraph direction inside an RTL document and avoids inherited RTL run styles. Full OpenXML schema validation and real Word round-trips with lists, notes, tables and section layouts are pending. Accurate glyph scaling, page-aware columns and shared undo coverage remain open. |
| Search and macros | Unicode match iteration advances correctly past zero-width matches. A cancelable worker runs search and limits results to 10,000 matches before allowing replacement. Replacement keeps original regex captures and surrounding text. Search still works one text node at a time, so text split across markup remains a gap. Recorded Torah commands now use the same native formatting dispatcher as the menu, and macro direction steps share the macro’s undo commit. |
| Printing and PDF | Electron uses native printing and Chromium PDF generation. Installed Windows PDF output and physical printing still need verification with mixed RTL/LTR lines, notes, borders, headers and columns. |
| Imports and large files | Desktop and browser guard file size before reading. DOCX decompression needs a separate expanded-size/resource-bound review, and large document editing needs measured latency. |
| Lexical and library integration | The generated Hspell asset passes the local suite. Installed Windows Kitvei and Otzaria workflows, corpus quality review, indexing, and offline operation remain pending. |
| Installer and updates | The revised sidecar staging workflow needs remote Windows CI. The pinned Electron runtime, installer signing and publisher identity, clean install, offline launch, and checksum-verified upgrade need release validation. |
| Commercial distribution | LICENSES.md inventories known components. Review Klei Kodesh, Hspell, assets, databases, fonts, dependency notices, corresponding source, and the intended distribution model against the actual installer before release. |

Local verification passed 68 automated tests with the Hspell assets staged, TypeScript, Electron main and preload syntax, the production renderer build and the Chromium formatting regression. No public release was made.

The follow-up search audit brought the local suite to 69 passing tests. Production Chromium verified a named-capture replacement with lookbehind and lookahead, undo, timeout on a slow pattern and continued typing. The Chromium formatting fixture also verified the shared native dispatcher. Installed-Windows worker behavior and complete macro playback through the UI remain to be tested.

## December 9 formatting consolidation and branding check

Font family, font size, Torah inline formatting and Format Painter share selection validation, text slicing and wrapping. The font size control no longer rewrites existing legacy size-7 content outside the selection. Undo and redo share one history update, and typing controls keep their native undo shortcuts. Chromium verified the font toolbar with a reverse mixed-script selection and a link, plus Format Painter text preservation and Command-Z. The 69-test suite, TypeScript and production build passed.

The toolbar and About icon decoded from the local production PNG in Chromium with external requests blocked and from the local file URL in macOS Electron. The installed Windows shortcut and installer icon still need a Windows check.

## December 9 desktop runtime and update audit

The production renderer was launched in macOS Electron 45.6.2 with a disposable user profile. The smoke check covered local startup, both offline dictionaries, TXT import, regex replacement, DOCX export and reimport, PDF creation, verified shutdown, and workspace reopening. Electron exposed a production-only Find & Replace failure: the app content policy rejected the packaged blob worker. The app policy now explicitly permits its local worker, and the same desktop test passed on retry. Search failures display their actual status.

The Windows workflow now pins Electron 45.6.2 and electron-builder 26.18.0. The Windows configuration passed the new builder schema. Vite moved to 8.4.2, and the renderer dependency graph dropped unused AI/server/animation/build packages. The frozen lockfile installed cleanly, all 69 tests passed, and Bun reported no advisories for the 164 packages it checked. That audit covers the locked renderer graph. The Windows toolchain and upstream sidecar are tested separately.

The live Ktav updater returned an unpublished-release status. A Windows run is still needed to build and install the NSIS package, exercise the actual update download/install, and test Kitvei Hakodesh and Otzaria in the packaged app.

Inspection of the runtime PDF found a trailing blank page caused by the on-screen paper wrapper's fixed minimum height. Print layout now releases the workspace and paper wrapper heights. A rerun of the Electron smoke test and PDF text extraction confirmed one page for the short sample, with the edited document text and no toolbar text. Multi-page headers and two-column print layout still require representative documents.

### Recovery and multi-page PDF follow-up

Workspace writes now record a save timestamp, and startup filters stale and duplicate recovery journals while remaining compatible with older workspaces. In disposable Electron profiles, Ktav opened the newer workspace without offering the stale journal, and successfully restored a separate newer journal through the recovery banner. The regression suite has 70 passing tests.

Electron PDF tests exposed a one-column pagination bug: setting CSS column count to one still created a multicolumn context that swallowed an explicit page break. One-column documents now use normal block flow. PDF text extraction confirmed the explicit break produced two pages and automatic pagination preserved 130 paragraphs across six nonblank pages. Two-column page breaks and multi-page headers remain open.

### Interface language

Ktav now defaults to Hebrew and right-to-left navigation. File → Settings → Interface language switches the main app interface between Hebrew and English and persists the choice with the workspace. Document and paragraph direction remain independent. The macOS Electron check verified the Hebrew default for an existing workspace without a preference, immediate switching, preference persistence across restart, and an unchanged LTR document. Some secondary copy, native dialogs and embedded library screens have their own language handling.

Interface direction is now a separate workspace setting. It defaults to RTL regardless of language. The Electron check verified English with an RTL interface, Hebrew with an LTR interface, persisted preferences, and unchanged document direction.

### Explicit page breaks in two-column PDFs

The Electron fixture reproduced a two-column print bug in which Chromium discarded a manual break inside the multicolumn box. The print view now creates separate two-column boxes at top-level page breaks and removes them afterward. The live editor keeps its document HTML. PDF text extraction verified the text before and after an explicit break on separate pages and all 130 paragraphs across three pages of a separate two-column fixture. Multi-page headers and installed Windows print testing remain open.
