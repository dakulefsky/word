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

export function toggleHangingIndent(root: HTMLElement): number {
  const paragraphs = selectedParagraphs(root);
  for (const paragraph of paragraphs) {
    const active = paragraph.dataset.ktavHangingIndent === 'true';
    if (active) {
      paragraph.style.removeProperty('margin-inline-start');
      paragraph.style.removeProperty('text-indent');
      delete paragraph.dataset.ktavHangingIndent;
    } else {
      paragraph.style.marginInlineStart = '1.6em';
      paragraph.style.textIndent = '-1.6em';
      paragraph.dataset.ktavHangingIndent = 'true';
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
