/**
 * Ktav-native equivalents of the paragraph-level Torah formatting actions.
 * These operate on the live contentEditable DOM (not Word COM), so they remain
 * local/offline and participate in Ktav's existing snapshot/undo/autosave path.
 */
type ParagraphElement = HTMLElement;

const PARAGRAPH_SELECTOR = 'p, li, blockquote, h1, h2, h3, h4, h5, h6';

function selectedParagraphs(root: HTMLElement): ParagraphElement[] {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return [];
  const range = selection.getRangeAt(0);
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
    const existing = paragraph.querySelector('[data-ktav-first-word="true"]');
    if (existing) {
      const parent = existing.parentNode;
      if (parent) {
        while (existing.firstChild) parent.insertBefore(existing.firstChild, existing);
        parent.removeChild(existing);
      }
      changed++;
      continue;
    }

    const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => node.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
    });
    const node = walker.nextNode() as Text | null;
    if (!node) continue;
    const match = node.data.match(/^[\s\u00a0]*[\p{L}\p{M}\p{N}״׳'"\u05f3\u05f4-]+/u);
    if (!match) continue;
    const leading = match[0].search(/[^\s\u00a0]/u);
    const start = Math.max(0, leading);
    const end = match[0].length;
    if (end <= start) continue;

    const wordRange = document.createRange();
    wordRange.setStart(node, start);
    wordRange.setEnd(node, end);
    const strong = document.createElement('strong');
    strong.dataset.ktavFirstWord = 'true';
    strong.appendChild(wordRange.extractContents());
    wordRange.insertNode(strong);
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

function selectedInlineTarget(root: HTMLElement): { range: Range; paragraph: HTMLElement } | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const anchor = range.startContainer.nodeType === Node.ELEMENT_NODE
    ? range.startContainer as Element
    : range.startContainer.parentElement;
  if (!anchor || !root.contains(anchor)) return null;
  const paragraph = anchor.closest(PARAGRAPH_SELECTOR) as HTMLElement | null;
  return paragraph && root.contains(paragraph) ? { range, paragraph } : null;
}

function wrapSelectedInline(root: HTMLElement, property: InlineSpacingProperty, value: string): number {
  const target = selectedInlineTarget(root);
  if (!target) return 0;
  const { range, paragraph } = target;
  if (range.collapsed) {
    paragraph.style[property] = value;
    return 1;
  }
  const span = document.createElement('span');
  span.style[property] = value;
  try {
    span.appendChild(range.extractContents());
    range.insertNode(span);
    const selection = window.getSelection();
    if (selection) {
      const next = document.createRange();
      next.selectNodeContents(span);
      selection.removeAllRanges();
      selection.addRange(next);
    }
    return 1;
  } catch {
    return 0;
  }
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

function inlineCurrentValue(target: { range: Range; paragraph: HTMLElement }, property: InlineSpacingProperty): string {
  const node = target.range.startContainer;
  const element = node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement;
  const styled = element?.closest('span[style]') as HTMLElement | null;
  return styled?.style[property] || target.paragraph.style[property] ||
    (element ? window.getComputedStyle(element)[property] : window.getComputedStyle(target.paragraph)[property]);
}

export function adjustWordSpacing(root: HTMLElement, delta: number): number {
  const target = selectedInlineTarget(root);
  if (!target) return 0;
  const current = readCssPoints(inlineCurrentValue(target, 'wordSpacing'));
  return wrapSelectedInline(root, 'wordSpacing', `${Math.max(-12, Math.min(48, current + delta)).toFixed(2)}pt`);
}

export function adjustCharacterSpacing(root: HTMLElement, delta: number): number {
  const target = selectedInlineTarget(root);
  if (!target) return 0;
  const current = readCssPoints(inlineCurrentValue(target, 'letterSpacing'));
  return wrapSelectedInline(root, 'letterSpacing', `${Math.max(-3, Math.min(24, current + delta)).toFixed(2)}pt`);
}

export function adjustCharacterScale(root: HTMLElement, delta: number): number {
  const target = selectedInlineTarget(root);
  if (!target) return 0;
  const current = Number.parseFloat(inlineCurrentValue(target, 'fontStretch')) || 100;
  const next = Math.max(50, Math.min(200, current + delta));
  return wrapSelectedInline(root, 'fontStretch', `${next}%`);
}

export function resetInlineSpacing(root: HTMLElement, property: InlineSpacingProperty): number {
  return wrapSelectedInline(root, property, 'normal');
}
