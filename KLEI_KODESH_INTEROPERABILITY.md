# Klei Kodesh integration

Ktav is beginning a native integration of selected Klei Kodesh capabilities. The goal is to make the useful Torah-writing tools available inside Ktav itself, while preserving Ktav's existing editor, storage, offline startup, and DOCX workflows.

This is not a plan to host Microsoft Word or the Klei Kodesh VSTO add-in inside Ktav. The upstream Word task panes use Word COM and .NET Framework 4.8; Ktav is a React/TypeScript contentEditable editor in Electron. The commands must be adapted to Ktav's document model and tested there.

## Existing Ktav functionality

- Hebrew-first editing with RTL/LTR support, tables, images, footnotes, endnotes, headers, and DOCX import/export.
- Find and Replace already has a regex mode; the existing implementation should be tested and extended where needed.
- Offline English, Hebrew Torah, and Rabbinic Aramaic spell-checking.
- The Ktav Bridge companion plugin connects Ktav with Otzaria using a loopback-only local bridge.
- Ktav remains usable when Otzaria is closed and without an internet connection.

## Klei Kodesh components under integration

| Component | Upstream architecture | Ktav integration direction |
| --- | --- | --- |
| Torah Document Design | WPF/.NET Framework 4.8; Word COM static gateway | Native DOM-backed paragraph and spacing operations; adapt undo and selection handling |
| Two-column alignment | Word page/column geometry and iterative paragraph-spacing changes | Implement only after Ktav has reliable section/column layout and measurement |
| Regex Find | Word-specific WPF task pane | Test and extend Ktav's existing regex find/replace |
| Nakdan | C# client calling Dicta HTTPS endpoints | Optional online vocalization; never represent it as offline spell-check |
| Kitvei Hakodesh | Vue frontend + .NET 10 native-AOT service, FTS library, databases | Built as a lazy-started local sidecar and embedded Ktav panel; Windows runtime/data validation remains in progress |
| Hspell | Historical Hspell-related classes occur in old Nakdan source archive | Separate source/dictionary license audit before any reuse |

## DOCX compatibility requirements

1. Preserve Hebrew and English text, niqqud, cantillation marks, and mixed-direction runs.
2. Preserve paragraph direction, alignment, indentation, spacing, page setup, and section breaks where supported.
3. Preserve character formatting, named fonts, tables, hyperlinks, images, and footnotes.
4. Keep unsupported Word/Klei Kodesh-specific metadata intact when possible; if a feature cannot be preserved, report it rather than silently flattening or discarding it.
5. Maintain regression fixtures created by Word and Klei Kodesh, including documents with complex Torah typography and multi-column layouts.

## Licensing

The Ktav owner explicitly authorized AGPL-licensed incorporation on 2026-12-08. This changes the earlier project decision to exclude AGPL code, but does not waive AGPLv3 or the Klei Kodesh Section 7(b) additional attribution term.

No Klei Kodesh code has yet been copied into Ktav. Once a component is copied or adapted, preserve its copyright and license notices and display the exact required attribution in a reasonably visible place:

**"Based on Klei Kodesh — https://kleikodesh.github.io/"**

If a covered version is conveyed, comply with AGPL source and notice requirements. Audit all transitive dependencies, databases, fonts, and corpus licenses separately. See [KLEI_KODESH_INTEGRATION_AUDIT.md](KLEI_KODESH_INTEGRATION_AUDIT.md) for the detailed findings and implementation sequence.

## Current status

- Ktav's Otzaria bridge is implemented and packaged.
- Ktav exports editable footnotes as native WordprocessingML footnotes; representative Word/Klei Kodesh round-trip testing remains outstanding.
- Initial native Torah paragraph-formatting commands are now present in the Format menu: bold first word, hanging indent, and center last line. These are early Ktav-native equivalents, not a port of the full upstream Word/VSTO implementation.
- Kitvei Hakodesh's Vue frontend and native service are now built/staged for the Ktav installer and opened through a sandboxed in-app panel; full Windows runtime validation remains outstanding.
- Hspell 1.4 is built as an optional modern-Hebrew supplement with its corresponding source archive.
- The specialized upstream two-column compensation algorithm and Nakdan are not yet implemented in Ktav.
