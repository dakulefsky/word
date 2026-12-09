import { captureEditorSelection, getEditorSelectionRange, restoreEditorSelection, selectedTextSlices, wrapTextSlice } from '../utils/editorSelection';

export interface PaintedStyle {
  fontFamily: string;
  fontSize: string;
  fontWeight: string;
  fontStyle: string;
  textDecoration: string;
  color: string;
}

export function capturePaintedStyle(editor: HTMLElement): PaintedStyle | null {
  const range = getEditorSelectionRange(editor);
  if (!range) return null;
  const start = range.startContainer;
  const node = start.childNodes[range.startOffset] ?? start;
  const element = node instanceof Element ? node : node.parentElement;
  if (!element) return null;
  const style = getComputedStyle(element);
  const decorations = new Set<string>();
  for (let parent: Element | null = element; parent && editor.contains(parent); parent = parent.parentElement) {
    for (const line of getComputedStyle(parent).textDecorationLine.split(' ')) {
      if (line === 'underline' || line === 'line-through') decorations.add(line);
    }
  }
  return {
    fontFamily: style.fontFamily,
    fontSize: style.fontSize,
    fontWeight: style.fontWeight,
    fontStyle: style.fontStyle,
    textDecoration: [...decorations].join(' ') || 'none',
    color: style.color,
  };
}

export function applyPaintedStyle(editor: HTMLElement, style: PaintedStyle): boolean {
  const range = getEditorSelectionRange(editor);
  if (!range || range.collapsed || !range.toString()) return false;
  const document = editor.ownerDocument;
  const original = editor.innerHTML;
  const originalText = editor.textContent;
  const retainedElements = Array.from(editor.querySelectorAll('a, img, br, hr, table, [data-fn], [contenteditable]'));
  const bookmark = captureEditorSelection(editor);

  // Chromium removes inherited inline formatting only within the selected text.
  // This lets plain source text clear mixed bold, italic and underlined targets.
  document.execCommand('removeFormat');
  restoreEditorSelection(editor, bookmark);
  const target = getEditorSelectionRange(editor);
  if (!target || target.collapsed || editor.textContent !== originalText ||
      retainedElements.some((element) => !editor.contains(element))) {
    editor.innerHTML = original;
    restoreEditorSelection(editor, bookmark);
    return false;
  }

  const edits = selectedTextSlices(editor, target);
  if (!edits.length) {
    if (editor.innerHTML !== original) {
      editor.innerHTML = original;
      restoreEditorSelection(editor, bookmark);
    }
    return false;
  }
  for (const slice of edits) {
    const span = document.createElement('span');
    Object.assign(span.style, style);
    wrapTextSlice(slice, span);
  }
  restoreEditorSelection(editor, bookmark);
  return true;
}
