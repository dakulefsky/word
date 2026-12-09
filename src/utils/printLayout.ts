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
