import type { DocDirection, KtavDocument } from '../types/ktav';

export const NOTE_SECTIONS = '.ktav-fn-section, .ktav-en-section';
export const SOURCE_INDEX = '.ktav-source-index';

export const NOTE_SERIES = {
  footnote: { attr: 'data-fn', section: 'ktav-fn-section', entry: 'data-fn-entry' },
  endnote: { attr: 'data-en', section: 'ktav-en-section', entry: 'data-en-entry' },
} as const;

export type NoteSeries = keyof typeof NOTE_SERIES;

export function noteLabel(series: NoteSeries, number: number): string {
  if (series === 'footnote') return `[${number}]`;
  const letters = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט', 'י', 'יא', 'יב'];
  return `(${letters[number - 1] ?? number})`;
}

export function insertSeferNote(editor: HTMLElement, series: NoteSeries, direction: DocDirection): boolean {
  const doc = editor.ownerDocument;
  const selection = doc.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : doc.createRange();
  const tail = editor.querySelector(`:scope > :is(${NOTE_SECTIONS}, ${SOURCE_INDEX})`);
  if (!editor.contains(range.commonAncestorContainer)) {
    range.selectNodeContents(editor);
    range.collapse(false);
    if (tail) range.setStartBefore(tail);
  } else {
    range.collapse(false);
  }
  const anchor = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
  if (anchor?.closest(`${NOTE_SECTIONS}, ${SOURCE_INDEX}`)) return false;

  const spec = NOTE_SERIES[series];
  let next = 1;
  editor.querySelectorAll(`sup[${spec.attr}], p[${spec.entry}]`).forEach((node) => {
    const id = Number(node.getAttribute(spec.attr) ?? node.getAttribute(spec.entry));
    if (Number.isSafeInteger(id) && id > 0) next = Math.max(next, id + 1);
  });

  const label = noteLabel(series, next);
  const ref = doc.createElement('sup');
  ref.className = 'ktav-fn-ref';
  ref.setAttribute(spec.attr, String(next));
  ref.textContent = label;
  range.insertNode(ref);

  let section = editor.querySelector(`:scope > .${spec.section}`);
  if (!section) {
    section = doc.createElement('div');
    section.className = spec.section;
    section.setAttribute('dir', direction);
    const before = series === 'footnote'
      ? editor.querySelector(`:scope > :is(.ktav-en-section, ${SOURCE_INDEX})`)
      : editor.querySelector(`:scope > ${SOURCE_INDEX}`);
    editor.insertBefore(section, before);
  }
  const entry = doc.createElement('p');
  entry.dir = direction;
  entry.setAttribute(spec.entry, String(next));
  const marker = doc.createElement('strong');
  marker.textContent = label;
  entry.append(marker, '\u00a0');
  section.append(entry);

  editor.focus();
  range.selectNodeContents(entry);
  range.collapse(false);
  selection?.removeAllRanges();
  selection?.addRange(range);
  entry.scrollIntoView({ block: 'nearest' });
  return true;
}

export interface SourceEntry {
  name: string;
  targets: HTMLElement[];
}

export function collectSeferSources(root: HTMLElement, direction: DocDirection): SourceEntry[] {
  const sources = new Map<string, SourceEntry>();
  root.querySelectorAll<HTMLElement>('[data-ktav-source]').forEach((target) => {
    if (target.closest(SOURCE_INDEX)) return;
    const name = (target.getAttribute('data-ktav-source') || target.textContent)?.trim().replace(/\s+/g, ' ');
    if (!name) return;
    const key = name.normalize('NFC').toLocaleLowerCase(direction === 'rtl' ? 'he' : 'en');
    const existing = sources.get(key);
    if (existing) existing.targets.push(target);
    else sources.set(key, { name, targets: [target] });
  });
  return [...sources.values()].sort((a, b) =>
    a.name.localeCompare(b.name, direction === 'rtl' ? 'he' : 'en', { numeric: true }));
}

export function refreshSourceIndex(
  root: HTMLElement,
  direction: DocDirection,
  sources = collectSeferSources(root, direction),
  pages?: ReadonlyMap<HTMLElement, readonly number[]>,
): HTMLElement {
  root.querySelectorAll(SOURCE_INDEX).forEach((index) => index.remove());
  const doc = root.ownerDocument;
  const index = doc.createElement('section');
  index.className = 'ktav-source-index';
  index.dir = direction;
  index.contentEditable = 'false';
  const title = doc.createElement('h2');
  title.textContent = direction === 'rtl' ? 'מפתח מראי מקומות' : 'Index of Sources';
  index.append(title);
  for (const source of sources) {
    const row = doc.createElement('p');
    row.textContent = source.name;
    if (pages) {
      const numbers = [...new Set(source.targets.flatMap((target) => pages.get(target) ?? []))].sort((a, b) => a - b);
      if (numbers.length) {
        const list = doc.createElement('bdi');
        list.dir = 'ltr';
        list.textContent = numbers.join(', ');
        row.append('  ·  ', list);
      }
    }
    index.append(row);
  }
  root.append(index);
  return index;
}

export function printPageStyle(
  doc: Document,
  manuscript: Pick<KtavDocument, 'direction' | 'margins' | 'pageSize'>,
  header: HTMLElement | null,
): HTMLStyleElement {
  const margin = manuscript.margins === 'narrow' ? 13 : manuscript.margins === 'wide' ? 32 : 20;
  const headerText = header?.querySelector('img,table') ? '' : header?.textContent?.trim().replace(/\s+/g, ' ') || '';
  const style = doc.createElement('style');
  style.textContent = `@media print {
    @page {
      size: ${manuscript.pageSize === 'Letter' ? 'Letter' : 'A4'};
      margin: ${margin}mm;
      background: white;
      ${headerText ? `@top-center { content: ${JSON.stringify(headerText)}; direction: ${manuscript.direction === 'ltr' ? 'ltr' : 'rtl'}; font-size: 10pt; }` : ''}
      @bottom-center { content: counter(page); font-size: 9pt; }
    }
    ${headerText ? '.ktav-page-header.has-content { display: none !important; }' : ''}
  }`;
  doc.head.append(style);
  return style;
}

export function compileSeferChapters(
  doc: Document,
  chapters: readonly { title: string; html: string }[],
  pageBreaks: boolean,
): string {
  const manuscript = doc.createElement('div');
  const notes = (Object.keys(NOTE_SERIES) as NoteSeries[]).map((series) => {
    const section = doc.createElement('div');
    section.className = NOTE_SERIES[series].section;
    section.dir = 'rtl';
    return { series, section, next: 0 };
  });

  for (const [position, chapter] of chapters.entries()) {
    if (position) {
      const breakElement = doc.createElement('hr');
      if (pageBreaks) breakElement.className = 'ktav-page-break';
      manuscript.append(breakElement);
    }
    const heading = doc.createElement('h1');
    heading.dir = 'auto';
    heading.textContent = chapter.title;
    manuscript.append(heading);

    const parsed = doc.createElement('template');
    parsed.innerHTML = chapter.html;
    const body = parsed.content;
    body.querySelectorAll(SOURCE_INDEX).forEach((index) => index.remove());
    for (const note of notes) {
      const spec = NOTE_SERIES[note.series];
      const refs = new Map<number, HTMLElement[]>();
      body.querySelectorAll<HTMLElement>(`sup[${spec.attr}]`).forEach((ref) => {
        const id = Number(ref.getAttribute(spec.attr));
        const group = refs.get(id);
        if (group) group.push(ref);
        else refs.set(id, [ref]);
      });
      body.querySelectorAll(`.${spec.section}`).forEach((section) => {
        section.querySelectorAll(':scope > p').forEach((entry) => {
          const label = entry.querySelector(':scope > strong:first-child');
          const legacyId = note.series === 'footnote' ? /^\[(\d+)\]$/.exec(label?.textContent ?? '')?.[1] : null;
          const id = Number(entry.getAttribute(spec.entry) ?? legacyId);
          const matches = refs.get(id);
          if (!matches) return;
          refs.delete(id);
          const next = ++note.next;
          const marker = noteLabel(note.series, next);
          matches.forEach((ref) => {
            ref.setAttribute(spec.attr, String(next));
            ref.textContent = marker;
          });
          if (label) label.textContent = marker;
          entry.setAttribute(spec.entry, String(next));
          note.section.append(entry);
        });
        if (!section.textContent?.trim() && !section.querySelector('img')) section.remove();
      });
      // Legacy endnotes have visible text but no link to a section entry.
      for (const group of refs.values()) {
        group.forEach((ref) => ref.removeAttribute(spec.attr));
      }
    }
    manuscript.append(body);
  }

  for (const note of notes) {
    if (note.section.childNodes.length) manuscript.append(note.section);
  }
  const sources = collectSeferSources(manuscript, 'rtl');
  if (sources.length) refreshSourceIndex(manuscript, 'rtl', sources);
  return manuscript.innerHTML;
}
