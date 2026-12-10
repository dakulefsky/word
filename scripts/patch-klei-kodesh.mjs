import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] || 'klei-kodesh-src');

function patchFile(relativePath, transform, label) {
  const filePath = path.join(root, relativePath);
  if (!fs.existsSync(filePath)) throw new Error(`Klei Kodesh source file missing: ${relativePath}`);
  const before = fs.readFileSync(filePath, 'utf8');
  const after = transform(before);
  if (after === before) {
    console.log(`Already patched: ${label}`);
    return;
  }
  fs.writeFileSync(filePath, after, 'utf8');
  console.log(`Patched: ${label}`);
}

patchFile(
  'KitveiHakodesh/vue-frontend/src/features/global-search/useGlobalSearch.ts',
  (source) => {
    if (source.includes('onKtavSearchMessage')) return source;
    const vueImport = /^import \{ ([^\n]+) \} from 'vue'$/m;
    if (!vueImport.test(source)) throw new Error('Could not find Kitvei global-search Vue import.');
    source = source.replace(vueImport, (_, bindings) =>
      `import { onMounted, onUnmounted, ${bindings} } from 'vue'`);
    const anchor = '  const settingsStore = useSettingsStore()';
    if (!source.includes(anchor)) throw new Error('Could not find Kitvei global-search setup anchor.');
    const eol = source.includes('\r\n') ? '\r\n' : '\n';
    const bridge = [
      '',
      '  // Ktav can send a selected passage from its editor directly into the library search.',
      '  // Only accept messages from the embedding parent window; ordinary browser use is unchanged.',
      '  const onKtavSearchMessage = (event: MessageEvent) => {',
      "    if (event.source !== window.parent || event.data?.type !== 'ktav:search') return",
      "    const query = typeof event.data.query === 'string' ? event.data.query.trim() : ''",
      '    if (query.length < MIN_QUERY_LENGTH) return',
      '    searchQuery.value = query',
      '  }',
      "  onMounted(() => window.addEventListener('message', onKtavSearchMessage))",
      "  onUnmounted(() => window.removeEventListener('message', onKtavSearchMessage))",
    ].join(eol);
    return source.replace(anchor, anchor + bridge);
  },
  'parent-window selected-text search bridge',
);

patchFile(
  'KitveiHakodesh/CSharpBackend/KitveiHakodeshService/KitveiHakodeshService.csproj',
  (source) => {
    if (/<Target Name="RequireHebrewBooksMirrorConfig"[^>]*Condition="false"/s.test(source)) return source;
    const target = /<Target Name="RequireHebrewBooksMirrorConfig" BeforeTargets="PrepareForPublish"\s+Condition="!Exists\('[^']*hb-mirror\.json'\)">/;
    if (!target.test(source)) throw new Error('Could not find private HebrewBooks mirror publish gate.');
    return source.replace(target, '<Target Name="RequireHebrewBooksMirrorConfig" BeforeTargets="PrepareForPublish" Condition="false">');
  },
  'public-only HebrewBooks download configuration (no private mirror credentials)',
);

patchFile(
  'KitveiHakodesh/vue-frontend/src/features/book-view/lines/useBookViewLineCopyMenu.ts',
  (source) => {
    if (source.includes('ktav:quotation')) return source;
    const copyImport = "import { triggerCopy } from '@/composables/useLineCopy'";
    const menuAnchor = source.split(/\r?\n/).find((line) =>
      line.includes("label: t('bookView.copy.intoWord')") && line.includes('action: onPasteIntoWord'));
    const actionAnchor = '  function onCopy(): void {';
    if (!menuAnchor || ![copyImport, actionAnchor].every((anchor) => source.includes(anchor))) {
      throw new Error('Could not find the Kitvei book selection menu.');
    }

    return source
      .replace(copyImport, "import { htmlToPlainText, triggerCopy } from '@/composables/useLineCopy'")
      .replace(actionAnchor, `  const embedParams = new URLSearchParams(window.location.search)
  const ktavOrigin = window.parent !== window ? embedParams.get('ktavOrigin') : null

  function sendQuotationToKtav(): void {
    const scroller = scrollerEl.value
    const selection = scroller?.ownerDocument.getSelection()
    if (!ktavOrigin || !scroller || !selection?.rangeCount || selection.isCollapsed || isSelectAll.value) return
    if (!scroller.contains(selection.getRangeAt(0).commonAncestorContainer)) return

    const result = extractSelectionWithUnmountedLines(
      scroller, lines(), options.selectedRowIndexRange(), false, modelLineRenderer(),
    ) ?? extractSelection(scroller, lines(), null)
    if (!result) return

    const text = htmlToPlainText(result.joined)
    if (!text) return
    const source = buildSource(result.firstLineIndex, false)
    // Electron's file:// renderer has an opaque origin. Ktav verifies this frame and
    // its loopback origin, and asks the writer to confirm before editing.
    window.parent.postMessage({ type: 'ktav:quotation', text, source }, ktavOrigin === 'null' ? '*' : ktavOrigin)
  }

${actionAnchor}`)
      .replace(menuAnchor, `      ...(ktavOrigin ? [{
        label: embedParams.get('ktavLanguage') === 'he' ? 'הצגת ציטוט בכתב' : 'Review quotation in Ktav',
        icon: IconDocumentArrowRight20Regular,
        action: sendQuotationToKtav,
        get disabled() { return isSelectAll.value },
      }] : [
${menuAnchor}
      ]),`);
  },
  'Ktav quotation action for the book selection menu',
);

patchFile(
  'KitveiHakodesh/vue-frontend/src/i18n/index.ts',
  (source) => {
    if (source.includes('export const ktavEmbedding')) return source;
    const reader = 'function readUiLanguage(): UiLanguage {';
    const writer = '  if (lang === uiLanguage) return';
    if (!source.includes(reader) || !source.includes(writer)) {
      throw new Error('Could not find the Kitvei Hakodesh language initialization.');
    }
    return source
      .replace(reader, `const embeddedParameters = typeof window !== 'undefined' && window.parent !== window
  ? new URLSearchParams(window.location.search)
  : null
export const ktavEmbedding = embeddedParameters?.has('ktavOrigin') ? embeddedParameters : null

${reader}
  const embeddedLanguage = ktavEmbedding?.get('ktavLanguage')
  if (embeddedLanguage === 'he' || embeddedLanguage === 'en') return embeddedLanguage`)
      .replace(writer, `${writer}
  if (ktavEmbedding) {
    const next = new URL(window.location.href)
    next.searchParams.set('ktavLanguage', lang)
    window.location.replace(next.href)
    return
  }`);
  },
  'initial Hebrew or English UI in the embedded library',
);

patchFile(
  'KitveiHakodesh/vue-frontend/src/main.ts',
  (source) => {
    if (source.includes('const embeddedDirection =')) return source;
    const i18n = "import { i18n, uiLanguage } from './i18n'";
    const direction = "document.documentElement.dir = uiLanguage === 'en' ? 'ltr' : 'rtl'";
    if (!source.includes(i18n) || !source.includes(direction)) {
      throw new Error('Could not find the Kitvei Hakodesh interface direction setup.');
    }
    return source
      .replace(i18n, "import { i18n, ktavEmbedding, uiLanguage } from './i18n'")
      .replace(direction, `const embeddedDirection = ktavEmbedding?.get('ktavDirection')
document.documentElement.dir = embeddedDirection === 'ltr' || embeddedDirection === 'rtl'
  ? embeddedDirection
  : uiLanguage === 'en' ? 'ltr' : 'rtl'`);
  },
  'independent interface direction inside Ktav',
);
