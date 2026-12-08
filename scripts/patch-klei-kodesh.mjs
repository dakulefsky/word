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
    const importOld = "import { ref, watch } from 'vue'";
    const importNew = "import { onMounted, onUnmounted, ref, watch } from 'vue'";
    if (!source.includes(importNew)) {
      if (!source.includes(importOld)) throw new Error('Could not find Kitvei global-search Vue import.');
      source = source.replace(importOld, importNew);
    }
    if (source.includes('onKtavSearchMessage')) return source;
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
    if (source.includes('Name="RequireHebrewBooksMirrorConfig"') && source.includes('Condition="false"')) return source;
    const target = /<Target Name="RequireHebrewBooksMirrorConfig" BeforeTargets="PrepareForPublish"\s+Condition="!Exists\('[^']*hb-mirror\.json'\)">/;
    if (!target.test(source)) throw new Error('Could not find private HebrewBooks mirror publish gate.');
    return source.replace(target, '<Target Name="RequireHebrewBooksMirrorConfig" BeforeTargets="PrepareForPublish" Condition="false">');
  },
  'public-only HebrewBooks download configuration (no private mirror credentials)',
);
