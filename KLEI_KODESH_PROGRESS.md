# Ktav integration progress

## Stabilization

PR #4 started this pass at `0e92f6f`. Its [Windows job](https://github.com/dakulefsky/word/actions/runs/48143151691/job/147750206271) built the Hspell dictionary and Kitvei UI. MSBuild also produced the native Kitvei service, but resolved the relative publish directory beneath the service project, duplicating the repository path. The subsequent PowerShell existence check failed. The workflow now passes the absolute installer staging path to MSBuild. A Windows run on this change is pending authenticated push access.

Ktav imports the final body section's column count and direction into its single document-wide layout. It emits page margins, borders and columns in the section schema's order. Run-width export uses whole percentages and omits the nonstandard `w:wCs` element. Import reads both standard widths and the old Ktav format. This repairs serialization. Visual glyph compression for ordinary Hebrew fonts still requires an editor-layout implementation. The width control has a reset and preserves selection metadata, while CSS font-stretch remains the current renderer behavior.

Inline typography applies to selected portions of existing text nodes, preserving paragraph and list structure and each run’s inherited spacing. A reset inside a spaced paragraph survives DOCX export. First-word bold spans inline markup without disturbing links or emphasis. The browser regression lives at `tests/browser/torah-formatting.html` and can run from the Vite dev server.

With the generated Hspell files staged, 67 automated tests passed with zero skips. TypeScript and the production renderer build passed. A Chromium check covered a reverse Hebrew selection through first-word formatting, a mixed-script DOCX export and Mammoth reimport, a distinct Hebrew header, two RTL columns and the section element order. Full OpenXML schema validation, installed-Windows validation, undo/redo through the UI, native PDF layout and realistic Word-authored fixtures remain pending.

The full Hspell asset exposed a renderer freeze in eager Hunspell prefix expansion. Ktav now indexes the pinned generator’s prefix rules and checks them on demand, preserving the existing Torah, Aramaic and English engines. Its supplementary Hebrew suggestions use bounded single-edit lookup. An authentic-corpus accuracy comparison remains open.

The updater has behavioral checks for current version, available version, unpublished releases and network failures. The dialog presents user-facing errors instead of raw IPC exceptions. The actual installer download and update still need installed-Windows validation.

## Upstream inventory in progress

Source pin: Danthig/KleiKodeshProject at `a3bafca4b6fd5fdfa521e916f54cc2b2d7e9c342`. The upstream application license is AGPLv3 with its additional attribution term. See LICENSES.md for the existing Ktav distribution inventory. Library corpora, assets and transitive components still require individual provenance and redistribution findings.

| Feature | Upstream implementation | Ktav status |
| --- | --- | --- |
| First-word style, hanging layout, centered last line, fine spacing, column balancing | `KleiKodeshVsto/DocDesign/DocDesignTaskPane`; Word ranges, styles and geometry | Native initial commands exist. Configurable styles, glyph scaling, page-aware balance, breaks and section layouts require native work. |
| Catalog, reading, global/full-text/local search and dictionary | `KitveiHakodesh/vue-frontend/src/features` and `CSharpBackend/KitveiHakodesh.Core`, including `SeforimDbCatalog`, `SeforimDbFullTextSearch`, `LocalFiles` and `Dictionary` | Existing lazy Windows sidecar and embedded frontend. Packaging and normal-user indexing need Windows verification. |
| HebrewBooks, annotations, personal editions, user-space, PDF tools, calendar, halachic units, learning and reminders | Kitvei frontend features and corresponding Core modules, including `HebrewBooks`, `UserAnnotations`, `UserEditions`, `UserSpace`, `TalmudPdf`, `DailyLearning` and `Reminders` | Feature-by-feature checks through the embedded host pending. Audit catalog and book data separately. |
| Search selection, search catalog, compare, open source link and switch pane focus | `Ribbon/ContextMenuXmlBuilder.cs`, `AddinCommands.cs`, `VbaCommands.cs` and `Helpers/TrackedCompare.cs` | Global-search bridge exists. Catalog-specific selection workflow, quotation insertion, tracked comparison, source links and pane focus need verification or native commands. |
| Advanced find/replace | `RegexInWord/RegexFindTaskPane` | Existing Ktav regex support. Verify and extend capture expressions, formatted replacement and selection scope in the native editor. |
| Vocalization | `KleiKodeshVsto/nakdan`; Word/OOXML integration with Dicta | Pending opt-in online adapter, alternatives, preview, cancellation and formatting-preserving undo. |
| Offline ZIM reference library | `KleiKodeshVsto/Kiwix`; customized Kiwix JS and WebView2 | Pending isolated reader and runtime/asset audit. User-selected ZIM content needs independent licensing. |
| Curated browser | `KleiKodeshVsto/WebSitesTaskPane`; WPF/WebView2 | Pending native bookmarks and isolated browsing. |
| New pane, child document, macro commands and shortcuts | `Ribbon`, `Helpers/WordWindowHelper.cs`, macro templates and VBA command wrappers | Use Ktav workspace and native command model. Split view and macro workflows pending. |
| Spell-check and modern Hebrew | Ktav Torah/Aramaic/English layers and separately pinned Hspell 1.4 | Existing optional Hspell supplement. Authentic corpus benchmarking and false-positive comparison remain pending. |
| PDF export, settings, About and updater | Upstream Word host integration and installer | Native Ktav equivalents exist. Printed columns, Windows PDF behavior, packaging and installed updates remain to verify. |

Resume from the Windows package gate before declaring a stable baseline. Then address typography transactions and print layout, validate the existing Kitvei host with real data, and continue feature work against the inventory. No PR merge or public release was performed.
