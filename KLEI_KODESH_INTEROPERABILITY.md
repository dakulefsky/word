# Klei Kodesh interoperability

Ktav is an independent editor. It does not embed, fork, or redistribute Klei Kodesh code. Interoperability is through the shared Word document format (DOCX) and the native Otzaria connection.

## What is already in place

- Ktav imports and exports DOCX, so manuscripts can be exchanged with Microsoft Word and Klei Kodesh's Word add-in.
- Ktav has its own Hebrew-first editing, paragraph formatting, tables, images, footnotes, find/replace, and offline Hebrew/Rabbinic Aramaic spell-checking.
- The Ktav Bridge companion plugin connects Ktav with Otzaria: selected text can be sent into a Ktav document with source attribution, and citations can reopen the source in Otzaria.
- The Otzaria connection uses the official plugin SDK and a loopback-only local bridge. Ktav remains usable when Otzaria is closed.

## Compatibility boundary

Klei Kodesh is a Word/VSTO toolkit, not a document format. Its tools operate on Word's live document model. A DOCX file can carry much of the underlying document content and formatting, but it cannot make Klei Kodesh's Word ribbon, task panes, or automation run inside Ktav.

The Klei Kodesh project documents these feature areas:

| Klei Kodesh area | Ktav approach |
| --- | --- |
| Torah document design (paragraphs, spacing, hanging indents, two-column alignment) | Implement equivalent native Ktav commands; preserve ordinary paragraph formatting through DOCX |
| Regex find and replace | Use Ktav's own find/replace engine; retain a native regex workflow |
| Nakdan / Dicta vocalization | Keep optional service-based vocalization separate from the offline spell-checker; never imply the spell-checker performs niqqud |
| Kitvei Hakodesh / seforim library | Use the official Otzaria SDK integration rather than reading Otzaria's database files |
| Word ribbon and task panes | Not portable to Ktav; provide native Ktav UI for equivalent workflows |

## DOCX compatibility requirements

The goal is reliable round-trip interchange, not merely opening a file:

1. Preserve Hebrew and English text, niqqud, cantillation marks, and mixed-direction runs.
2. Preserve paragraph direction, alignment, indentation, spacing, page setup, and section breaks where supported.
3. Preserve character formatting, named fonts, tables, hyperlinks, images, and footnotes.
4. Keep unsupported Word/Klei Kodesh-specific metadata intact when possible; if a feature cannot be preserved, report it rather than silently flattening or discarding it.
5. Maintain regression fixtures created by Word and Klei Kodesh, including documents with complex Torah typography and multi-column layouts.

## Licensing and implementation rule

Do not copy or adapt Klei Kodesh source code into Ktav without an explicit licensing decision. Implement compatible behavior independently, using public descriptions of workflows and ordinary DOCX interoperability. This keeps Ktav's distribution options separate from Klei Kodesh's AGPL obligations.

## Current status

- The Otzaria bridge is implemented and packaged.
- Ktav exports its editable footnotes as native WordprocessingML footnotes (`word/footnotes.xml`) with native reference markers, instead of flattening them into ordinary body text.
- DOCX import/export exists, but native Word/Klei Kodesh footnote import and full round-trip compatibility have not yet been certified against a representative set of real documents.
- The next engineering step is a fixture-based DOCX audit, including footnote-heavy Hebrew documents, followed by targeted fixes for any formatting loss.

Do not describe compatibility as complete until imported Word footnotes can be edited in Ktav and exported back without loss, and the result has been opened and checked in Microsoft Word.
