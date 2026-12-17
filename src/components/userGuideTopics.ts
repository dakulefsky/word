export const GUIDE_SECTION_LABELS = {
  start: 'Start Here',
  editing: 'Editing',
  sefer: 'Sefer Production',
  files: 'Files and Recovery',
} as const;

export type GuideSection = keyof typeof GUIDE_SECTION_LABELS;

export const GUIDE_TOPICS: ReadonlyArray<{
  section: GuideSection;
  title: string;
  instructions: readonly string[];
  link?: { label: string; url: string };
}> = [
  {
    section: 'start',
    title: 'First Document',
    instructions: [
      'Create a blank tab from File → New Document, or open a Word or Ktav file from File → Open File.',
      'Use File → Save Workspace to keep your open tabs on this computer. Ctrl+S on Windows or Command+S on Mac saves the current document. Export a .ktav file for a separate editable copy you can move or back up.',
      'With focus on a document tab, use the arrow keys to switch tabs or F2 to rename the tab. Press Tab to reach the current tab’s close button.',
      'PDF, HTML, and plain text exports create separate files. After exporting a copy, use Ctrl+S on Windows or Command+S on Mac to continue saving the document you are editing.',
    ],
  },
  {
    section: 'start',
    title: 'Language and Direction',
    instructions: [
      'File → Settings controls the interface language and layout direction separately. Format → Direction and Columns controls writing direction for the document or the current paragraph.',
      'Use Page Setup & Defaults in the File menu for paper size and margins. Zoom only changes the view.',
    ],
  },
  {
    section: 'editing',
    title: 'Headings and Formatting',
    instructions: [
      'Place the cursor in a paragraph and choose Heading 1 for a chapter or Heading 2 or 3 for subsections from Paragraph Style. Choose Normal to return to body text.',
      'Open Document Outline to jump to a heading or insert a table of contents. Use More formatting for controls such as color, spacing, and the format brush.',
    ],
  },
  {
    section: 'editing',
    title: 'Format Brush and Undo',
    instructions: [
      'Place your cursor in the text with the formatting you want. Choose Format → Format Painter, then select the text you want to style.',
      'Press Escape to cancel the brush before applying it. Use Ctrl+Z on Windows or Command+Z on Mac to undo a stroke.',
    ],
  },
  {
    section: 'editing',
    title: 'Torah Formatting',
    instructions: ['Select the paragraphs first. Format → Torah Formatting includes first-word bold, hanging indents, and centered last lines. The two spacing groups let you adjust lines, paragraphs, words, and characters.'],
  },
  {
    section: 'editing',
    title: 'Find and Replace',
    instructions: ['Open Edit → Find & Replace. Leave regular expressions off for ordinary words or phrases. Use Replace for the current result, or check the results before choosing Replace All.'],
  },
  {
    section: 'editing',
    title: 'Spell-Check',
    instructions: ['Open Tools → Spell-Check Review Panel. Choose the document language mode, then review suggestions, ignore a word in this document, or add it to your personal dictionary.'],
  },
  {
    section: 'editing',
    title: 'Macros & Keyboard Shortcuts',
    instructions: [
      'Open Tools → Macros and Clips → Macros & Keyboard Shortcuts to record repeatable edits or see the available shortcuts.',
      'Start recording, make the edits you want to repeat, then stop and save the macro using the toolbar. Use Quick Clips for a phrase you insert often.',
    ],
  },
  {
    section: 'editing',
    title: 'Review and Focus',
    instructions: [
      'Use Tools → Review Changes to track edits and accept or reject them. F11 hides editing controls for reading. Protect Document makes the draft read-only.',
      'Open View for the document outline, sticky notes, and comments. These commands stay in the menu in a narrow window.',
    ],
  },
  {
    section: 'sefer',
    title: 'Footnotes and Running Headers',
    instructions: [
      'Place the cursor in the manuscript body. Use Insert → Sefer Production → Source Footnote or Editorial Endnote. Ktav puts your cursor in the new note so you can type it immediately.',
      'Use Edit Running Header in the same menu. The text repeats on printed pages. Ktav exports editable Word footnotes and endnotes. The PDF groups the notes at the end of the manuscript.',
    ],
  },
  {
    section: 'sefer',
    title: 'Index of Sources',
    instructions: [
      'Select a short reference in one paragraph, then choose Insert → Sefer Production → Mark Selected Reference. Quotations inserted from Kitvei Hakodesh already have a source.',
      'Choose Insert or Refresh Source Index when your references are ready. Export PDF to calculate the index against the printed pages. In Word for Windows, use Ctrl+A then F9 if the index fields need updating.',
    ],
  },
  {
    section: 'sefer',
    title: 'Compile Chapters',
    instructions: ['Open Tools → Book Compiler, select your chapters, and choose whether to add page breaks. Ktav opens the combined book in a new tab and renumbers both note series.'],
  },
  {
    section: 'sefer',
    title: 'Kitvei Hakodesh',
    instructions: [
      'Open the book icon in the toolbar to browse Kitvei Hakodesh alongside your document. Select a passage and choose Review quotation in Ktav. Check the source, then choose Insert Quotation. The library stays open for the next source.',
      'On first use the library may need time to start or download data. You can close the library and keep editing your manuscript.',
      'The library opens in your Ktav interface language. The catalog keeps its Hebrew labels, and books keep their original text.',
    ],
  },
  {
    section: 'files',
    title: 'Export',
    instructions: ['Use File → Export for a separate file. Choose Ktav (.ktav) for your editable master, Word (.docx) to share an editable copy, or PDF for printing with fixed pagination.'],
  },
  {
    section: 'files',
    title: 'Archive and Backups',
    instructions: [
      'Create a checkpoint with File → Back Up and Archive → Create Backup Snapshot. Open Tools → Archive and Backups to find and restore an earlier copy in a new tab.',
      'Backups kept inside Ktav are local to this installation. Export a .ktav copy to another drive or a folder you already back up before moving computers.',
    ],
  },
  {
    section: 'files',
    title: 'App Updates',
    instructions: [
      'Use Tools → Check for Updates in the installed Windows app. Save your workspace before starting an installation.',
      'If an older updater says the download is too large, close Ktav and run the current Windows Setup from the official release page over your existing installation.',
    ],
    link: { label: 'Open the official release page', url: 'https://github.com/dakulefsky/word/releases/latest' },
  },
];
