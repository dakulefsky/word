import type { DocDirection } from '../types/ktav';
import { collectSeferSources, refreshSourceIndex, SOURCE_INDEX } from '../services/seferProduction';

/**
 * Chromium ignores forced page breaks inside a multicolumn box. For printing,
 * split the editor at its page-break markers so the breaks sit between boxes.
 * The live editor and workspace HTML remain untouched.
 */
export function prepareColumnPrint(editor: HTMLElement): (() => void) | undefined {
  if (editor.style.columnCount !== '2' || !editor.querySelector(':scope > hr.ktav-page-break')) return;
  const document = editor.ownerDocument;
  const printCopy = document.createElement('div');
  printCopy.className = 'ktav-paginated-print';
  const createSection = () => {
    const section = editor.cloneNode(false) as HTMLElement;
    section.removeAttribute('contenteditable');
    section.removeAttribute('aria-label');
    return section;
  };
  let section = createSection();
  for (const node of editor.childNodes) {
    if (node instanceof HTMLElement && node.matches('hr.ktav-page-break')) {
      printCopy.append(section);
      section = createSection();
    } else {
      section.append(node.cloneNode(true));
    }
  }
  if (section.childNodes.length) printCopy.append(section);
  editor.after(printCopy);
  editor.classList.add('ktav-print-source');
  return () => {
    printCopy.remove();
    editor.classList.remove('ktav-print-source');
  };
}

/** Keep the index on its own page so page references cannot move the source text. */
export function prepareSeferIndexPrint(editor: HTMLElement, direction: DocDirection) {
  if (!editor.querySelector(SOURCE_INDEX)) return;
  const copy = editor.cloneNode(true) as HTMLElement;
  copy.classList.add('ktav-print-staging');
  copy.removeAttribute('contenteditable');
  copy.removeAttribute('aria-label');
  const sources = collectSeferSources(copy, direction);
  const index = refreshSourceIndex(copy, direction, sources);
  const indexPage = editor.cloneNode(false) as HTMLElement;
  indexPage.removeAttribute('contenteditable');
  indexPage.removeAttribute('aria-label');
  indexPage.style.columnCount = '1';
  indexPage.classList.add('ktav-index-print-page', 'ktav-print-staging');
  indexPage.append(index);
  editor.after(copy, indexPage);
  editor.classList.add('ktav-print-source');
  return {
    copy,
    sources,
    setPages(pages: ReadonlyMap<HTMLElement, readonly number[]>) {
      indexPage.replaceChildren(refreshSourceIndex(copy, direction, sources, pages));
    },
    cleanup() {
      copy.remove();
      indexPage.remove();
      editor.classList.remove('ktav-print-source');
    },
  };
}

/** Read page placement from Chromium's printed link annotations. */
export async function measureSeferSourcePages(
  copy: HTMLElement,
  sources: ReturnType<typeof collectSeferSources>,
  print: () => Promise<Uint8Array>,
): Promise<ReadonlyMap<HTMLElement, readonly number[]>> {
  const { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFString } = await import('pdf-lib');
  const targets = sources.flatMap((source) => source.targets);
  const probeUrl = `https://ktav.invalid/sefer-source/${crypto.randomUUID()}/`;
  const probes = targets.map((target, index) => {
    const link = copy.ownerDocument.createElement('a');
    for (const attr of target.attributes) link.setAttribute(attr.name, attr.value);
    link.href = probeUrl + index;
    link.classList.add('ktav-source-probe');
    link.append(...Array.from(target.childNodes));
    target.replaceWith(link);
    return { target, link };
  });
  let bytes: Uint8Array;
  const clearColumns = prepareColumnPrint(copy);
  try {
    bytes = await print();
  } finally {
    clearColumns?.();
    for (const { target, link } of probes.reverse()) {
      target.append(...Array.from(link.childNodes));
      link.replaceWith(target);
    }
  }

  const pages = new Map<HTMLElement, number[]>();
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  pdf.getPages().forEach((page, index) => {
    const annotations = page.node.Annots();
    if (!(annotations instanceof PDFArray)) return;
    for (let i = 0; i < annotations.size(); i++) {
      const action = annotations.lookupMaybe(i, PDFDict)?.lookupMaybe(PDFName.of('A'), PDFDict);
      const url = action?.lookupMaybe(PDFName.of('URI'), PDFString, PDFHexString)?.decodeText();
      if (!url?.startsWith(probeUrl)) continue;
      const target = targets[Number(url.slice(probeUrl.length))];
      if (!target) continue;
      const existing = pages.get(target);
      if (!existing) pages.set(target, [index + 1]);
      else if (existing.at(-1) !== index + 1) existing.push(index + 1);
    }
  });
  return pages;
}
