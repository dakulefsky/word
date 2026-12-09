import { captureEditorSelection, getEditorSelectionRange, restoreEditorSelection, selectedTextSlices, wrapTextSlice } from '../utils/editorSelection';

/**
 * Ktav-native equivalents of the paragraph-level Torah formatting actions.
 * These operate on the live contentEditable DOM (not Word COM), so they remain
 * local/offline and participate in Ktav's existing snapshot/undo/autosave path.
 */
type ParagraphElement = HTMLElement;

const PARAGRAPH_SELECTOR = 'p, li, blockquote, h1, h2, h3, h4, h5, h6';

function selectedParagraphs(root: HTMLElement): ParagraphElement[] {
  const range = getEditorSelectionRange(root);
  if (!range) return [];
  const anchor = range.startContainer.nodeType === Node.ELEMENT_NODE
    ? range.startContainer as Element
    : range.startContainer.parentElement;
  if (!anchor || !root.contains(anchor)) return [];

  if (range.collapsed) {
    const paragraph = anchor.closest(PARAGRAPH_SELECTOR) as ParagraphElement | null;
    return paragraph && root.contains(paragraph) ? [paragraph] : [];
  }

  return Array.from(root.querySelectorAll<ParagraphElement>(PARAGRAPH_SELECTOR))
    .filter((paragraph) => {
      try { return range.intersectsNode(paragraph); } catch { return false; }
    });
}

export function toggleFirstWordBold(root: HTMLElement): number {
  const paragraphs = selectedParagraphs(root);
  let changed = 0;
  for (const paragraph of paragraphs) {
    const existing = Array.from(paragraph.querySelectorAll('[data-ktav-first-word="true"]'))
      .filter((marker) => marker.closest(PARAGRAPH_SELECTOR) === paragraph);
    if (existing.length) {
      for (const marker of existing) marker.replaceWith(...Array.from(marker.childNodes));
      changed++;
      continue;
    }

    const document = paragraph.ownerDocument;
    const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: (node) => {
        if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
        const element = node as HTMLElement;
        if (element.matches(PARAGRAPH_SELECTOR) || element.contentEditable === 'false') return NodeFilter.FILTER_REJECT;
        return element.tagName === 'BR' ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      },
    });
    const nodes: Text[] = [];
    let text = '';
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType !== Node.TEXT_NODE) {
        if (text.trim()) break;
        continue;
      }
      nodes.push(node as Text);
      text += (node as Text).data;
    }
    const match = /^([\s\u00a0]*)([\p{L}\p{M}\p{N}״׳'"-]+)/u.exec(text);
    if (!match) continue;

    const wordStart = match[1].length;
    const wordEnd = match[0].length;
    let offset = 0;
    for (const node of nodes) {
      const start = Math.max(0, wordStart - offset);
      const end = Math.min(node.length, wordEnd - offset);
      offset += node.length;
      if (end <= start) continue;
      const strong = document.createElement('strong');
      strong.dataset.ktavFirstWord = 'true';
      wrapTextSlice({ node, start, end }, strong);
      if (offset >= wordEnd) break;
    }
    changed++;
  }
  return changed;
}

export function toggleHangingIndent(root: HTMLElement, double = false): number {
  const paragraphs = selectedParagraphs(root);
  const dataKey = double ? 'ktavDoubleHangingIndent' : 'ktavHangingIndent';
  const otherKey = double ? 'ktavHangingIndent' : 'ktavDoubleHangingIndent';
  const amount = double ? '38.4pt' : '19.2pt';
  for (const paragraph of paragraphs) {
    const active = paragraph.dataset[dataKey] === 'true';
    paragraph.style.removeProperty('margin-inline-start');
    paragraph.style.removeProperty('text-indent');
    delete paragraph.dataset[otherKey];
    if (active) {
      delete paragraph.dataset[dataKey];
    } else {
      paragraph.style.marginInlineStart = amount;
      paragraph.style.textIndent = `-${amount}`;
      paragraph.dataset[dataKey] = 'true';
    }
  }
  return paragraphs.length;
}

export function toggleCenterLastLine(root: HTMLElement): number {
  const paragraphs = selectedParagraphs(root);
  for (const paragraph of paragraphs) {
    const active = paragraph.dataset.ktavCenterLastLine === 'true';
    if (active) {
      paragraph.style.removeProperty('text-align-last');
      delete paragraph.dataset.ktavCenterLastLine;
    } else {
      paragraph.style.textAlignLast = 'center';
      paragraph.dataset.ktavCenterLastLine = 'true';
    }
  }
  return paragraphs.length;
}


type InlineSpacingProperty = 'wordSpacing' | 'letterSpacing' | 'fontStretch';

function updateSelectedInline(
  root: HTMLElement,
  property: InlineSpacingProperty,
  update: (current: string) => string,
): number {
  const range = getEditorSelectionRange(root);
  if (!range) return 0;
  if (range.collapsed) {
    const [paragraph] = selectedParagraphs(root);
    if (!paragraph) return 0;
    const next = update(window.getComputedStyle(paragraph)[property]);
    if (paragraph.style[property] === next) return 0;
    paragraph.style[property] = next;
    return 1;
  }

  const paragraphs = new Set<HTMLElement>();
  const edits = selectedTextSlices(root, range).flatMap((slice) => {
    const element = slice.node.parentElement!;
    const paragraph = element.closest<HTMLElement>(PARAGRAPH_SELECTOR);
    if (!paragraph || !root.contains(paragraph)) return [];
    const current = window.getComputedStyle(element)[property];
    const value = update(current);
    if (value === current) return [];
    paragraphs.add(paragraph);
    return [{ ...slice, value }];
  });

  for (const { node, start, end, value } of edits) {
    const parent = node.parentElement!;
    if (start === 0 && end === node.length && parent.tagName === 'SPAN' && parent.childNodes.length === 1) {
      parent.style[property] = value;
      continue;
    }
    const span = root.ownerDocument.createElement('span');
    span.style[property] = value;
    wrapTextSlice({ node, start, end }, span);
  }
  return paragraphs.size;
}

function readCssPoints(value: string): number {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return 0;
  if (trimmed.endsWith('pt')) return Number.parseFloat(trimmed) || 0;
  if (trimmed.endsWith('px')) return (Number.parseFloat(trimmed) || 0) * 0.75;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed) * 0.75;
  return 0;
}

function adjustParagraphPoints(root: HTMLElement, property: 'marginBlockStart' | 'marginBlockEnd', delta: number): number {
  const paragraphs = selectedParagraphs(root);
  for (const paragraph of paragraphs) {
    const computed = window.getComputedStyle(paragraph);
    const current = readCssPoints(paragraph.style[property] || computed[property]);
    paragraph.style[property] = `${Math.max(0, Math.min(144, current + delta)).toFixed(2)}pt`;
  }
  return paragraphs.length;
}

function resetParagraphPoints(root: HTMLElement, property: 'marginBlockStart' | 'marginBlockEnd'): number {
  const paragraphs = selectedParagraphs(root);
  for (const paragraph of paragraphs) paragraph.style.removeProperty(property.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`));
  return paragraphs.length;
}

export function adjustSpaceBefore(root: HTMLElement, delta: number): number {
  return adjustParagraphPoints(root, 'marginBlockStart', delta);
}
export function adjustSpaceAfter(root: HTMLElement, delta: number): number {
  return adjustParagraphPoints(root, 'marginBlockEnd', delta);
}
export function resetSpaceBefore(root: HTMLElement): number {
  return resetParagraphPoints(root, 'marginBlockStart');
}
export function resetSpaceAfter(root: HTMLElement): number {
  return resetParagraphPoints(root, 'marginBlockEnd');
}

export function adjustLineSpacing(root: HTMLElement, delta: number): number {
  const paragraphs = selectedParagraphs(root);
  for (const paragraph of paragraphs) {
    const computed = window.getComputedStyle(paragraph);
    const inlineValue = Number.parseFloat(paragraph.style.lineHeight);
    const computedValue = Number.parseFloat(computed.lineHeight) / Math.max(1, Number.parseFloat(computed.fontSize));
    const base = Number.isFinite(inlineValue) && inlineValue > 0 && inlineValue < 5
      ? inlineValue
      : Number.isFinite(computedValue) && computedValue > 0 && computedValue < 5
        ? computedValue
        : 1.5;
    paragraph.style.lineHeight = String(Math.max(0.8, Math.min(3, base + delta)));
  }
  return paragraphs.length;
}

export function resetLineSpacing(root: HTMLElement): number {
  const paragraphs = selectedParagraphs(root);
  for (const paragraph of paragraphs) paragraph.style.removeProperty('line-height');
  return paragraphs.length;
}

export function adjustWordSpacing(root: HTMLElement, delta: number): number {
  return updateSelectedInline(root, 'wordSpacing', (value) =>
    `${Math.max(-12, Math.min(48, readCssPoints(value) + delta)).toFixed(2)}pt`);
}

export function adjustCharacterSpacing(root: HTMLElement, delta: number): number {
  return updateSelectedInline(root, 'letterSpacing', (value) =>
    `${Math.max(-3, Math.min(24, readCssPoints(value) + delta)).toFixed(2)}pt`);
}

export function adjustCharacterScale(root: HTMLElement, delta: number): number {
  return updateSelectedInline(root, 'fontStretch', (value) => {
    const current = Number.parseFloat(value) || 100;
    return `${Math.max(50, Math.min(200, current + delta))}%`;
  });
}

export function resetInlineSpacing(root: HTMLElement, property: InlineSpacingProperty): number {
  return updateSelectedInline(root, property, () => property === 'fontStretch' ? '100%' : 'normal');
}

export function applyTorahFormatting(editor: HTMLElement, cmd: string): number {
  const operations: Record<string, () => number> = {
    'ktav:torah:first-word-bold': () => toggleFirstWordBold(editor),
    'ktav:torah:hanging-indent': () => toggleHangingIndent(editor),
    'ktav:torah:double-hanging-indent': () => toggleHangingIndent(editor, true),
    'ktav:torah:center-last-line': () => toggleCenterLastLine(editor),
    'ktav:torah:space-before-plus': () => adjustSpaceBefore(editor, 0.5),
    'ktav:torah:space-before-minus': () => adjustSpaceBefore(editor, -0.5),
    'ktav:torah:space-before-reset': () => resetSpaceBefore(editor),
    'ktav:torah:space-after-plus': () => adjustSpaceAfter(editor, 0.5),
    'ktav:torah:space-after-minus': () => adjustSpaceAfter(editor, -0.5),
    'ktav:torah:space-after-reset': () => resetSpaceAfter(editor),
    'ktav:torah:line-spacing-plus': () => adjustLineSpacing(editor, 0.05),
    'ktav:torah:line-spacing-minus': () => adjustLineSpacing(editor, -0.05),
    'ktav:torah:line-spacing-reset': () => resetLineSpacing(editor),
    'ktav:torah:word-spacing-plus': () => adjustWordSpacing(editor, 0.5),
    'ktav:torah:word-spacing-minus': () => adjustWordSpacing(editor, -0.5),
    'ktav:torah:character-spacing-plus': () => adjustCharacterSpacing(editor, 0.25),
    'ktav:torah:character-spacing-minus': () => adjustCharacterSpacing(editor, -0.25),
    'ktav:torah:character-scale-wider': () => adjustCharacterScale(editor, 5),
    'ktav:torah:character-scale-reset': () => resetInlineSpacing(editor, 'fontStretch'),
    'ktav:torah:character-scale-narrower': () => adjustCharacterScale(editor, -5),
    'ktav:torah:character-spacing-reset': () => resetInlineSpacing(editor, 'letterSpacing'),
    'ktav:torah:word-spacing-reset': () => resetInlineSpacing(editor, 'wordSpacing'),
  };
  const selectionBookmark = captureEditorSelection(editor);
  const count = operations[cmd]?.() ?? 0;
  if (count > 0) restoreEditorSelection(editor, selectionBookmark);
  return count;
}
