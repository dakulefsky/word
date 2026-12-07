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

## Remaining verification

- Complete the current Windows CI run and inspect its test, TypeScript, Electron syntax, and renderer-build results.
- Test real DOCX files from Microsoft Word and Klei Kodesh, especially Hebrew RTL footnotes, multiple notes, and mixed-direction paragraphs.
- Open exported files in Microsoft Word and verify numbering, placement, and editability.
- Exercise file open/save, autosave/recovery, printing, spell-check UI, fonts, and the Otzaria bridge in the packaged Windows application.

Do not describe Klei Kodesh/Word compatibility as certified until representative documents pass that round-trip verification.
