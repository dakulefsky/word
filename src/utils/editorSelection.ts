export function getEditorSelectionRange(root: HTMLElement): Range | null {
  const selection = root.ownerDocument.getSelection();
  if (!selection?.rangeCount || !root.contains(selection.anchorNode) || !root.contains(selection.focusNode)) return null;
  return selection.getRangeAt(0);
}

export interface EditorSelectionBookmark {
  anchorOffset: number;
  focusOffset: number;
}

function textOffset(root: HTMLElement, node: Node, offset: number): number {
  try {
    const range = root.ownerDocument.createRange();
    range.selectNodeContents(root);
    range.setEnd(node, offset);
    return range.toString().length;
  } catch {
    return 0;
  }
}

export function captureEditorSelection(root: HTMLElement): EditorSelectionBookmark | null {
  const selection = root.ownerDocument.getSelection();
  if (!selection?.anchorNode || !selection.focusNode || !getEditorSelectionRange(root)) return null;
  return {
    anchorOffset: textOffset(root, selection.anchorNode, selection.anchorOffset),
    focusOffset: textOffset(root, selection.focusNode, selection.focusOffset),
  };
}

function nodeAtTextOffset(root: HTMLElement, target: number): [Node, number] {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let consumed = 0;
  let last: Text | null = null;
  let node = walker.nextNode() as Text | null;
  while (node) {
    last = node;
    if (target <= consumed + node.data.length) return [node, Math.max(0, target - consumed)];
    consumed += node.data.length;
    node = walker.nextNode() as Text | null;
  }
  if (last) return [last, last.data.length];
  return [root, 0];
}

export function restoreEditorSelection(root: HTMLElement, bookmark: EditorSelectionBookmark | null): void {
  if (!bookmark) return;
  const selection = root.ownerDocument.getSelection();
  if (!selection) return;
  const [anchorNode, anchorOffset] = nodeAtTextOffset(root, bookmark.anchorOffset);
  const [focusNode, focusOffset] = nodeAtTextOffset(root, bookmark.focusOffset);
  selection.removeAllRanges();
  if (typeof selection.setBaseAndExtent === 'function') {
    selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
  } else {
    const range = root.ownerDocument.createRange();
    const startBeforeEnd = bookmark.anchorOffset <= bookmark.focusOffset;
    range.setStart(startBeforeEnd ? anchorNode : focusNode, startBeforeEnd ? anchorOffset : focusOffset);
    range.setEnd(startBeforeEnd ? focusNode : anchorNode, startBeforeEnd ? focusOffset : anchorOffset);
    selection.addRange(range);
  }
}

export interface TextSlice {
  node: Text;
  start: number;
  end: number;
}

export function selectedTextSlices(root: HTMLElement, range: Range): TextSlice[] {
  if (range.collapsed) return [];
  const walker = root.ownerDocument.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT);
  const slices: TextSlice[] = [];
  let node = (walker.currentNode.nodeType === Node.TEXT_NODE ? walker.currentNode : walker.nextNode()) as Text | null;
  while (node) {
    if (node.parentElement?.closest('[contenteditable]') === root && range.intersectsNode(node)) {
      const start = node === range.startContainer ? range.startOffset : 0;
      const end = node === range.endContainer ? range.endOffset : node.length;
      if (end > start) slices.push({ node, start, end });
    }
    node = walker.nextNode() as Text | null;
  }
  return slices;
}

export function wrapTextSlice({ node, start, end }: TextSlice, wrapper: HTMLElement): void {
  if (end < node.length) node.splitText(end);
  const selected = start > 0 ? node.splitText(start) : node;
  selected.replaceWith(wrapper);
  wrapper.append(selected);
}

export function setSelectedTextStyle(
  root: HTMLElement,
  range: Range,
  property: 'fontSize' | 'fontFamily',
  value: string,
): boolean {
  const bookmark = captureEditorSelection(root);
  const slices = selectedTextSlices(root, range);
  for (const slice of slices) {
    const parent = slice.node.parentElement!;
    if (slice.start === 0 && slice.end === slice.node.length &&
        parent.tagName === 'SPAN' && parent.childNodes.length === 1 && parent !== root) {
      parent.style[property] = value;
    } else {
      const span = root.ownerDocument.createElement('span');
      span.style[property] = value;
      wrapTextSlice(slice, span);
    }
  }
  if (slices.length) restoreEditorSelection(root, bookmark);
  return slices.length > 0;
}

const paragraphTags = 'p, h1, h2, h3, h4, h5, h6, blockquote';

export function setParagraphStyle(root: HTMLElement, tag: string): boolean {
  const range = getEditorSelectionRange(root);
  const selection = root.ownerDocument.getSelection();
  if (!range || !selection?.anchorNode || !selection.focusNode) return false;
  const paragraphAt = (node: Node) =>
    (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>(paragraphTags);
  const start = paragraphAt(range.startContainer);
  const end = paragraphAt(range.endContainer);
  if (!start || !end || !root.contains(start) || !root.contains(end)) return false;

  if (start.parentElement !== end.parentElement) return false;
  const paragraphs: HTMLElement[] = [];
  for (let paragraph: Element | null = start; paragraph; paragraph = paragraph.nextElementSibling) {
    // Leave lists and nested quotations to Chromium's structural formatting.
    if (!(paragraph instanceof HTMLElement) || !paragraph.matches(paragraphTags) || paragraph.querySelector(paragraphTags)) {
      return false;
    }
    paragraphs.push(paragraph);
    if (paragraph === end) break;
  }
  if (paragraphs.at(-1) !== end) return false;

  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
  const replacements = new Map<Node, Node>();
  for (const paragraph of paragraphs) {
    if (paragraph.localName === tag) continue;
    const replacement = root.ownerDocument.createElement(tag);
    for (const { name, value } of paragraph.attributes) replacement.setAttribute(name, value);
    replacement.append(...paragraph.childNodes);
    paragraph.replaceWith(replacement);
    replacements.set(paragraph, replacement);
  }
  selection.setBaseAndExtent(replacements.get(anchorNode) ?? anchorNode, anchorOffset,
    replacements.get(focusNode) ?? focusNode, focusOffset);
  return true;
}
