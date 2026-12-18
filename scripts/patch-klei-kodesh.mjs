import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] || 'klei-kodesh-src');

function patchFile(relativePath, transform, label) {
  const filePath = path.join(root, relativePath);
  if (!fs.existsSync(filePath)) throw new Error(`Klei Kodesh source file missing: ${relativePath}`);
  const before = fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
  const after = transform(before);
  if (after === before) {
    console.log(`Already patched: ${label}`);
    return;
  }
  fs.writeFileSync(filePath, after, 'utf8');
  console.log(`Patched: ${label}`);
}

// The global search composable has multiple consumers and none may be
// mounted while reading a book. Route requests through the persistent bar.
patchFile(
  'KitveiHakodesh/vue-frontend/src/layout/AppTitleBar.vue',
  (source) => {
    if (source.includes('onKtavSearchMessage')) return source;
    const anchor = 'const searchMode = ref(false)';
    const bar = /<AddressBar\s+v-if="searchMode"/;
    if (!source.includes(anchor) || !bar.test(source)) throw new Error('Kitvei title bar changed.');
    return source.replace(anchor, anchor + `
import { onMounted, onUnmounted } from 'vue'
const ktavRequest = ref({ id: 0, query: '' })
function onKtavSearchMessage(event: MessageEvent) {
  if (event.source !== window.parent || event.data?.type !== 'ktav:search') return
  const query = typeof event.data.query === 'string' ? event.data.query.trim() : ''
  if (query.length < 2) return
  ktavRequest.value = { id: ktavRequest.value.id + 1, query }
  enterSearchMode()
}
onMounted(() => {
  window.addEventListener('message', onKtavSearchMessage)
  window.parent.postMessage({ type: 'ktav:ready' }, '*')
})
onUnmounted(() => window.removeEventListener('message', onKtavSearchMessage))
watch(searchMode, open => { if (!open) ktavRequest.value.query = '' })
`).replace(bar, '$&\n      :key="ktavRequest.id"\n      :ktav-query="ktavRequest.query"');
  },
  'open the Kitvei search field when the editor sends a selection',
);

patchFile(
  'KitveiHakodesh/vue-frontend/src/layout/AddressBar.vue',
  (source) => {
    if (source.includes('ktavQuery')) return source;
    const anchor = 'const searchQuery = ref(initialPathRef.value)';
    const focus = '  inputRef.value?.focus()';
    if (!source.includes(anchor) || !source.includes(focus)) throw new Error('Kitvei address field changed.');
    return source.replace(anchor, `const ktavProps = defineProps<{ ktavQuery?: string }>()
${anchor}`).replace(focus, `  if (ktavProps.ktavQuery) searchQuery.value = ktavProps.ktavQuery
${focus}`);
  },
  'seed the visible search input after its watchers are installed',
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

// Kitvei is embedded under a local-only connect policy. A blocked cross-site
// probe says nothing about whether a site will load in a frame.
patchFile(
  'KitveiHakodesh/vue-frontend/src/features/websites/websiteReachability.ts',
  (source) => {
    const anchor = '    if (!online.value) return true';
    if (source.includes('window.parent !== window')) return source;
    if (!source.includes(anchor)) throw new Error('Kitvei website status check changed.');
    return source.replace(anchor, anchor + '\n    if (window.parent !== window) return false');
  },
  'avoid false offline badges and repeated website probes',
);

patchFile(
  'KitveiHakodesh/vue-frontend/src/features/websites/WebViewPage.vue',
  (source) => {
    if (source.includes('ktav-open-site')) return source;
    const anchor = '<template v-else-if="listLoaded">';
    if (!source.includes(anchor)) throw new Error('Kitvei website view changed.');
    return source.replace(anchor, anchor + `
      <a v-if="allowed" class="ktav-open-site" :href="webUrl" target="_blank"
         rel="noopener noreferrer" style="padding: 6px 12px; text-decoration: underline">
        {{ externalLabel }} ↗
      </a>`).replace('const webUrl = computed', `const externalLabel = document.documentElement.lang === 'en' ? 'Open in browser' : 'פתיחה בדפדפן'
const webUrl = computed`);
  },
  'give sites that reject embedded views an external browser option',
);

// A browser popup sends a private loopback URL to the system browser in
// Electron. Download the granted PDF in the originating frame instead.
patchFile(
  'KitveiHakodesh/vue-frontend/src/webview-host/bridge.ts',
  (source) => {
    if (source.includes('ktavPdfDownload')) return source;
    const start = source.indexOf('    // Dev: no native Save As dialog.', source.indexOf('export async function triggerHbSaveAs('));
    const end = source.indexOf("\n  }\n  return action('triggerHbSaveAs'", start);
    if (start < 0 || end < 0) throw new Error('HebrewBooks Save As changed.');
    return source.slice(0, start) + `    const result = await fetchHbPdfUrl(bookId, '', navigator.onLine)
    if (result.cancelled || result.notFound) return result
    if (!result.url) return { error: result.error || 'PDF unavailable' }
    const ktavPdfDownload = document.createElement('a')
    ktavPdfDownload.href = result.url
    ktavPdfDownload.download = (bookTitle || bookId).replace(/[\\\\/:*?"<>|]/g, '_') + '.pdf'
    ktavPdfDownload.click()
    return { ok: true }` + source.slice(end);
  },
  'save the selected HebrewBooks PDF inside Ktav and report failures',
);

patchFile(
  'KitveiHakodesh/vue-frontend/src/features/hebrewbooks/useHebrewBooks.ts',
  (source) => {
    if (source.includes('catalogGeneration')) return source;
    const start = source.indexOf('  async function load()');
    const end = source.indexOf('  async function trackAccess', start);
    if (start < 0 || end < 0) throw new Error('HebrewBooks query flow changed.');
    // Keep errors local to the HebrewBooks page. Global search still shows
    // its other sources if the HebrewBooks catalog is unavailable.
    return (source.slice(0, start) + `  let catalogGeneration = 0
  async function queryBooks(term: string, generation: number) {
    if (generation !== catalogGeneration) return
    try {
      if (term.trim()) {
        const result = await hbSearch(term, settings.hebrewBooksLocalFolder || undefined)
        if (generation !== catalogGeneration) return
        if (result.error || !result.books) throw new Error(result.error)
        books.value = result.books as HebrewBook[]
        applyLocalFileIdsFromSearchResults(books.value)
      } else {
        const recent = await history.getHistory()
        if (generation !== catalogGeneration) return
        books.value = recent
        await refreshLocalFileIdsFromHistory(recent, generation)
      }
    } catch {
      if (generation === catalogGeneration) error.value = t('hebrewBooks.error.loadFailed')
    } finally {
      if (generation === catalogGeneration) isLoading.value = false
    }
  }

  const runSearch = useDebounceFn(queryBooks, 200)
  function search(term: string) {
    searchTerm.value = term
    error.value = null
    isLoading.value = true
    books.value = []
    runSearch(term, ++catalogGeneration)
  }

  function load() {
    error.value = null
    isLoading.value = true
    return queryBooks('', ++catalogGeneration)
  }

` + source.slice(end))
      .replace('import { searchHbCatalog, getHbPdfUrl', 'import { getHbPdfUrl')
      .replace('import { triggerHbDownload,', 'import { hbSearch, triggerHbDownload,')
      .replace('refreshLocalFileIdsFromHistory(bookList: HebrewBook[])', 'refreshLocalFileIdsFromHistory(bookList: HebrewBook[], generation = catalogGeneration)')
      .replace('    localFileBookIds.value = new Set(result.existingIds', '    if (generation !== catalogGeneration) return\n    localFileBookIds.value = new Set(result.existingIds');
  },
  'keep older searches from replacing newer results and distinguish errors from no matches',
);

// Vue can supply a reactive categoryPath. IndexedDB rejects a Proxy even
// when the enclosing entry is plain, losing the whole recent-books list.
patchFile(
  'KitveiHakodesh/vue-frontend/src/stores/tabStore.ts',
  (source) => {
    if (source.includes('categoryPath: [...categoryPath]')) return source;
    const anchor = '{ ...loc, categoryPath, ...(loc.title';
    if (!source.includes(anchor)) throw new Error('Kitvei recent book metadata changed.');
    return source.replace(anchor, '{ ...loc, categoryPath: [...categoryPath], ...(loc.title');
  },
  'persist catalog paths as plain arrays in recent books',
);
