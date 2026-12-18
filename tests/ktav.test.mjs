import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { buildSync } from 'esbuild';
import JSZip from 'jszip';

const ROOT = path.resolve(import.meta.dirname, '..');

/** Helper: bundle a TS module from src/ with esbuild so plain `node --test` tests the real code */
async function loadTsModule(relPath) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ktav-test-'));
  const outfile = path.join(tmpDir, `${path.basename(relPath, '.ts')}.mjs`);
  buildSync({
    entryPoints: [path.join(ROOT, relPath)],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    banner: {
      js: `import { createRequire as _ktavReq } from 'node:module'; const require = _ktavReq(import.meta.url);`,
    },
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}

/** Hydrate globalThis.window._torahDict from public/vendor/dictionary.js */
function ensureTorahDictOnGlobal() {
  if (!globalThis.window) globalThis.window = {};
  if (globalThis.window._torahDict) return globalThis.window._torahDict;
  const dictCode = fs.readFileSync(path.join(ROOT, 'public/vendor/dictionary.js'), 'utf-8');
  const sandbox = { window: globalThis.window };
  vm.runInNewContext(dictCode, sandbox);
  return globalThis.window._torahDict;
}

test('Zero Otzaria SDK calls remain in application source or Electron shell', () => {
  const dirs = ['src', 'electron'];
  const hits = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx|js|cjs|mjs)$/.test(entry.name)) {
        const text = fs.readFileSync(full, 'utf-8');
        if (/Otzaria\.(call|on)|plugin\.boot|otzplugin|_otzw_/.test(text)) {
          hits.push(path.relative(ROOT, full));
        }
      }
    }
  };
  dirs.forEach((d) => walk(path.join(ROOT, d)));
  assert.deepEqual(hits, [], `Found leftover Otzaria SDK references in: ${hits.join(', ')}`);
});

test('Zero Hspell or AGPL/GPL spell-check packages in package.json', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'));
  const allDeps = {
    ...(pkg.dependencies || {}),
    ...(pkg.devDependencies || {}),
  };
  const forbidden = Object.keys(allDeps).filter((name) =>
    /hspell|hunspell-he|aspell-he|dictionary-he/i.test(name)
  );
  assert.deepEqual(
    forbidden,
    [],
    `Found AGPL/GPL Hebrew dictionary package(s): ${forbidden.join(', ')}`
  );
});

test('Zero external CDN links in index.html or CSS', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
  const css = fs.readFileSync(path.join(ROOT, 'src', 'index.css'), 'utf-8');
  assert.equal(/https?:\/\//i.test(html), false, 'index.html should not reference external CDNs');
  assert.equal(/https?:\/\//i.test(css), false, 'src/index.css should not reference external CDNs');
});

test('All offline bundled vendor assets, dictionaries, and fonts exist', () => {
  const required = [
    'public/vendor/dictionary.js',
    'public/vendor/jszip.min.js',
    'public/vendor/mammoth.min.js',
    'public/vendor/en/index.aff',
    'public/vendor/en/index.dic',
    'public/fonts/selawk.woff2',
    'public/fonts/selawkb.woff2',
    'LICENSES.md',
  ];
  if (process.env.CI === 'true') {
    required.push('public/vendor/he/he.aff', 'public/vendor/he/he.dic');
  }
  for (const rel of required) {
    const stat = fs.statSync(path.join(ROOT, rel));
    assert.ok(stat.size > 1024, `${rel} should be a valid non-empty asset`);
  }
});

test('Bundled Hebrew Torah dictionary loads offline with >100k entries', () => {
  const dict = ensureTorahDictOnGlobal();
  assert.ok(
    dict && typeof dict.has === 'function' && typeof dict.size === 'number',
    'window._torahDict must be a Set-like collection'
  );
  assert.ok(dict.size > 100000, `Expected >100k Torah dictionary terms, got ${dict.size}`);
});

test('3-language offline spell engine: English (SCOWL + Judaica terms + suggestions)', async () => {
  ensureTorahDictOnGlobal();
  const spell = await loadTsModule('src/services/spellService.ts');
  const aff = fs.readFileSync(path.join(ROOT, 'public/vendor/en/index.aff'), 'utf-8');
  const dic = fs.readFileSync(path.join(ROOT, 'public/vendor/en/index.dic'), 'utf-8');
  const ok = await spell.initEnglishDictionary({ aff, dic });
  assert.equal(ok, true, 'English offline dictionary should initialize');

  const empty = new Set();
  for (const valid of [
    'manuscript',
    'commentary',
    'Halachic',
    'Rambam',
    'Sugya',
    'Rishonim',
    'Shulchan',
    'niqqud',
  ]) {
    const res = spell.checkToken(valid, 'auto', empty, empty, 'conservative');
    assert.equal(res.valid, true, `Expected valid English/Judaica term "${valid}"`);
  }

  for (const typo of ['mispelled', 'recieve', 'definately']) {
    const res = spell.checkToken(typo, 'auto', empty, empty, 'conservative');
    assert.equal(res.valid, false, `Expected English typo "${typo}" to be flagged`);
    assert.equal(res.language, 'en');
    const sugs = spell.getSuggestions(typo, 'en', empty, 5);
    assert.ok(sugs.length > 0, `Expected suggestions for English typo "${typo}"`);
  }
});

test('3-language offline spell engine: Hebrew morphology, niqqud, acronyms & typos', async () => {
  ensureTorahDictOnGlobal();
  const spell = await loadTsModule('src/services/spellService.ts');
  const empty = new Set();

  const validHebrew = [
    'תורה',
    'הלכה',
    'ברכות',
    'בְּרֵאשִׁית',
    'שָׁלוֹם',
    'ובהלכותיהם',
    'שמצינו',
    'רש״י',
    'שו״ע',
    'ס״ק',
    'בס״ד',
    'רמב״ם',
    'כ״ג',
  ];
  for (const word of validHebrew) {
    const res = spell.checkToken(word, 'he', empty, empty, 'conservative');
    assert.equal(res.valid, true, `Expected valid Hebrew term "${word}"`);
  }

  const typo = 'תורההה';
  const bad = spell.checkToken(typo, 'he', empty, empty, 'conservative');
  assert.equal(bad.valid, false, `Expected deliberate Hebrew typo "${typo}" to be flagged`);

  const nearTypo = 'תורא';
  const sugs = spell.getSuggestions(nearTypo, 'he', empty, 5);
  assert.ok(Array.isArray(sugs) && sugs.length > 0, 'Expected Hebrew correction suggestions');
});

test('3-language offline spell engine: Rabbinic Aramaic lexicon, variants & typos', async () => {
  ensureTorahDictOnGlobal();
  const spell = await loadTsModule('src/services/spellService.ts');
  const empty = new Set();

  const validAramaic = [
    'מאימתי',
    'מיתיבי',
    'איבעיא',
    'להו',
    'אשכחן',
    'למימרא',
    'הלכתא',
    'תיובתא',
    'תיקו',
    'שפיר',
    'קאמר',
    'דאמר',
    'מנלן',
  ];
  for (const word of validAramaic) {
    const res = spell.checkToken(word, 'arc', empty, empty, 'conservative');
    assert.equal(res.valid, true, `Expected valid Rabbinic Aramaic term "${word}"`);
  }

  // Conservative variant spelling recognition (plene/defective & -א/-ה)
  for (const variant of ['אדרבה', 'אדרבא', 'דווקא', 'דוקא', 'הילכתא', 'הלכתא']) {
    const res = spell.checkToken(variant, 'auto', empty, empty, 'conservative');
    assert.equal(res.valid, true, `Expected conservative variant "${variant}" to be accepted`);
  }

  // Deliberate Aramaic typo
  const badArc = spell.checkToken('מאימתיייז', 'arc', empty, empty, 'conservative');
  assert.equal(badArc.valid, false, 'Expected deliberate Aramaic typo to be flagged');
});

test('Font collection resolves dual-script Word DOCX font pairs cleanly', async () => {
  const fonts = await loadTsModule('src/services/fonts.ts');
  assert.ok(fonts.FONT_COLLECTION.length >= 20, 'Expected expanded curated font collection');

  const frank = fonts.resolveWordFontPair('"Frank Ruhl Libre", "EB Garamond", serif');
  assert.equal(frank.cs, 'Frank Ruhl Libre');
  assert.ok(frank.ascii.length > 0);

  const eb = fonts.resolveWordFontPair('"EB Garamond", "Frank Ruhl Libre", serif');
  assert.equal(eb.ascii, 'EB Garamond');
  assert.ok(eb.cs.length > 0);

  const david = fonts.findFontByCss('David, "David Libre", serif');
  assert.ok(david, 'Expected legacy David font to be preserved');
});

test('Electron never silently force-closes a window when workspace persistence fails', () => {
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron/main.cjs'), 'utf-8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');

  assert.match(mainSrc, /closingPending = new WeakSet/);
  assert.match(mainSrc, /preverifiedClose = new WeakSet/);
  assert.match(mainSrc, /windows\.size !== 1/);
  assert.match(mainSrc, /const existing = Array\.from\(windows\)\.find/);
  assert.match(mainSrc, /enqueueOpenFile\(existing, openFilePath\)/);
  assert.doesNotMatch(mainSrc, /ipcMain\.handle\('ktav:newWindow'/);
  assert.match(appSrc, /if \(!window\.ktavElectron\) window\.addEventListener\('beforeunload'/);
  assert.match(mainSrc, /preverifiedClose\.add\(win\)/);
  assert.match(mainSrc, /15000/);
  assert.match(mainSrc, /Try saving again/);
  assert.match(mainSrc, /Close without saving/);
  assert.match(mainSrc, /Keep editing/);
  assert.doesNotMatch(mainSrc, /}, 2500\);/);
  assert.match(appSrc, /const savedWorkspace = await KtavHost\.loadWorkspace\(\)/);
  assert.match(appSrc, /const savedRecovery = await KtavHost\.readRecovery\(\)/);
  assert.match(appSrc, /JSON\.stringify\(savedWorkspace\.documents\[index\]\)/);
  assert.match(appSrc, /window\.ktavElectron\?\.confirmCloseReady\(\)/);
});

test('Electron main & preload enforce hardened offline security settings', () => {
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron/main.cjs'), 'utf-8');
  const preloadSrc = fs.readFileSync(path.join(ROOT, 'electron/preload.cjs'), 'utf-8');

  assert.match(mainSrc, /contextIsolation:\s*true/);
  assert.match(mainSrc, /nodeIntegration:\s*false/);
  assert.match(mainSrc, /sandbox:\s*true/);
  assert.match(mainSrc, /Content-Security-Policy/);
  assert.match(mainSrc, /connect-src 'self'/);
  assert.match(mainSrc, /atomicWriteFile/);
  assert.match(preloadSrc, /contextBridge\.exposeInMainWorld\('ktavElectron'/);
  assert.doesNotMatch(preloadSrc, /require\(['"]\.\.\/package\.json['"]\)/);
  assert.match(preloadSrc, /appVersion:\s*ipcRenderer\.sendSync\('ktav:getAppVersion'\)/);
  assert.match(mainSrc, /ipcMain\.on\('ktav:getAppVersion'/);
  assert.match(mainSrc, /app\.getVersion\(\)/);

  const hostAdapter = fs.readFileSync(path.join(ROOT, 'src/services/hostAdapter.ts'), 'utf-8');
  assert.doesNotMatch(hostAdapter, /v2\.0\.0/);

  // File-association launches can arrive before the renderer has registered its listeners.
  assert.match(mainSrc, /const readyWindows = new WeakSet\(\)/);
  assert.match(mainSrc, /readyWindows\.add\(win\)/);
  assert.match(mainSrc, /const pendingOpenFiles = new WeakMap\(\)/);
  assert.match(mainSrc, /function enqueueOpenFile\(win, filePath\)/);
  assert.match(mainSrc, /pendingOpenFiles\.set\(win, queued\)/);
  assert.match(mainSrc, /else if \(app\.isReady\(\)\) createWindow\(filePath\)/);
  assert.match(mainSrc, /const registeredWindows = new WeakSet\(\)/);
  assert.match(mainSrc, /ipcMain\.on\('ktav:openExternalFileReady'/);
  assert.match(mainSrc, /registeredWindows\.add\(win\)/);
  assert.match(mainSrc, /if \(openFilePath\) enqueueOpenFile\(win, openFilePath\)/);
  assert.match(mainSrc, /registeredWindows\.has\(win\)/);
  assert.match(preloadSrc, /ipcRenderer\.send\('ktav:openExternalFileReady'\)/);
});

test('OpenXML DOCX package structure preserves dual-script fonts and RTL/bidi XML', async () => {
  const zip = new JSZip();
  const sampleXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
  <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:body>
      <w:p><w:pPr><w:bidi/><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="EB Garamond" w:hAnsi="EB Garamond" w:cs="Frank Ruhl Libre"/><w:rtl/></w:rPr><w:t>שלום עולם 123</w:t></w:r></w:p>
      <w:p><w:pPr><w:jc w:val="left"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="EB Garamond" w:hAnsi="EB Garamond" w:cs="Frank Ruhl Libre"/></w:rPr><w:t>English mixed with </w:t></w:r><w:r><w:rPr><w:rtl/></w:rPr><w:t>רמב״ם</w:t></w:r></w:p>
      <w:sectPr><w:bidi/><w:rtlGutter/></w:sectPr>
    </w:body>
  </w:document>`;
  zip.file('word/document.xml', sampleXml);
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  const reloaded = await JSZip.loadAsync(bytes);
  const xml = await reloaded.file('word/document.xml').async('string');
  assert.match(xml, /<w:bidi\/>/);
  assert.match(xml, /<w:rtl\/>/);
  assert.match(xml, /w:ascii="EB Garamond"/);
  assert.match(xml, /w:cs="Frank Ruhl Libre"/);
  assert.match(xml, /שלום עולם 123/);
  assert.match(xml, /רמב״ם/);
});

test('DOCX hyperlink export preserves safe targets and rejects active or local schemes', async () => {
  const { sanitizeDocxHyperlinkTarget } = await loadTsModule('src/services/docxService.ts');
  assert.equal(
    sanitizeDocxHyperlinkTarget('https://example.com/torah?q=1&lang=he'),
    'https://example.com/torah?q=1&lang=he'
  );
  assert.equal(sanitizeDocxHyperlinkTarget('mailto:editor@example.com'), 'mailto:editor@example.com');
  assert.equal(sanitizeDocxHyperlinkTarget('tel:+18005550100'), 'tel:+18005550100');
  assert.equal(sanitizeDocxHyperlinkTarget('javascript:alert(1)'), null);
  assert.equal(sanitizeDocxHyperlinkTarget('file:///C:/Users/private.docx'), null);
  assert.equal(sanitizeDocxHyperlinkTarget('#internal-bookmark'), null);
  assert.equal(sanitizeDocxHyperlinkTarget('data:text/html,hello'), null);
});

test('DOCX exporter writes hyperlinks as external OpenXML relationships', () => {
  const docxSrc = fs.readFileSync(path.join(ROOT, 'src/services/docxService.ts'), 'utf-8');
  assert.match(docxSrc, /data-ktav-hyperlink-id/);
  assert.match(docxSrc, /<w:hyperlink r:id=/);
  assert.match(docxSrc, /relationships\/hyperlink/);
  assert.match(docxSrc, /TargetMode="External"/);
  assert.match(docxSrc, /sanitizeDocxHyperlinkTarget/);
});

test('DOCX numbering defines every nested list level emitted by the serializer', () => {
  const docxSrc = fs.readFileSync(path.join(ROOT, 'src/services/docxService.ts'), 'utf-8');
  const numbering = docxSrc.split('const numberingXml = `')[1]?.split('`;')[0] || '';
  const bulletStart = numbering.indexOf('<w:abstractNum w:abstractNumId="0">');
  const numberedStart = numbering.indexOf('<w:abstractNum w:abstractNumId="1">');
  const bullet = numbering.slice(bulletStart, numberedStart);
  const numbered = numbering.slice(numberedStart, numbering.indexOf('</w:abstractNum>', numberedStart));
  for (let level = 0; level <= 4; level++) {
    assert.ok(bullet.includes(`<w:lvl w:ilvl="${level}"`), `missing bullet level ${level}`);
    assert.ok(numbered.includes(`<w:lvl w:ilvl="${level}"`), `missing numbered level ${level}`);
  }
  assert.ok(docxSrc.includes('Math.min(level, 4)'));
});
test('DOCX exporter writes Ktav footnotes as native OpenXML footnotes', () => {
  const docxSrc = fs.readFileSync(path.join(ROOT, 'src/services/docxService.ts'), 'utf-8');

  assert.match(docxSrc, /classList\.contains\('ktav-fn-ref'\)/);
  assert.match(docxSrc, /<w:footnoteReference w:id=/);
  assert.match(docxSrc, /querySelector\('\.ktav-fn-section'\)/);
  assert.match(docxSrc, /word\/footnotes\.xml/);
  assert.match(docxSrc, /relationships\/footnotes/);
  assert.match(docxSrc, /footnotes\+xml/);
  assert.match(docxSrc, /<w:footnote w:type="separator" w:id="-1">/);
  assert.match(docxSrc, /<w:footnoteRef\/>/);
  assert.match(docxSrc, /styleId: 'FootnoteText'/);
  assert.match(docxSrc, /w:styleId="FootnoteReference"/);
  assert.match(docxSrc, /footnoteSection\?\.remove\(\)/);
});

test('DOCX importer restores native Word footnotes as editable Ktav notes', async () => {
  const zip = new JSZip();
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body><w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>טקסט</w:t></w:r><w:r><w:footnoteReference w:id="2"/></w:r></w:p>
  <w:sectPr><w:bidi/></w:sectPr></w:body>
</w:document>`);
  zip.file('word/footnotes.xml', `<?xml version="1.0" encoding="UTF-8"?>
<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>
  <w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>
  <w:footnote w:id="2"><w:p><w:r><w:t>הערת שוליים</w:t></w:r></w:p></w:footnote>
</w:footnotes>`);
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const { importDocxBytes } = await loadTsModule('src/services/docxService.ts');
  const result = await importDocxBytes(bytes);
  assert.match(result.html, /class="ktav-fn-ref" data-fn="2"/);
  assert.match(result.html, /class="ktav-fn-section"/);
  assert.match(result.html, /הערת שוליים/);
  assert.match(result.html, /<strong>\[2\]<\/strong>/);
});

test('DOCX import keeps editorial endnotes distinct from source footnotes with the same ID', async () => {
  const zip = new JSZip();
  const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  zip.file('word/document.xml', `<w:document xmlns:w="${ns}"><w:body><w:p>
    <w:r><w:t>טקסט</w:t></w:r>
    <w:r><w:footnoteReference w:id="1"/></w:r>
    <w:r><w:endnoteReference w:id="1"/></w:r>
  </w:p></w:body></w:document>`);
  for (const [series, text] of [['footnote', 'מקור'], ['endnote', 'ביאור']]) {
    zip.file(`word/${series}s.xml`, `<w:${series}s xmlns:w="${ns}">
      <w:${series} w:id="1"><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:${series}>
    </w:${series}s>`);
  }
  const { importDocxBytes } = await loadTsModule('src/services/docxService.ts');
  const { html } = await importDocxBytes(await zip.generateAsync({ type: 'uint8array' }));
  assert.match(html, /data-fn="1">\[1\]<\/sup>/);
  assert.match(html, /data-en="1">\(א\)<\/sup>/);
  assert.match(html, /class="ktav-fn-section"[^>]*>.*מקור/);
  assert.match(html, /class="ktav-en-section"[^>]*>.*data-en-entry="1".*ביאור/);
});

test('Ctrl+S exports the active document in its existing format instead of only saving workspace state', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron/main.cjs'), 'utf-8');
  const shortcut = appSrc.match(/if \(k === 's'\) \{[\s\S]*?\} else if \(k === 'o'\)/)?.[0] || '';

  assert.match(shortcut, /handleExport\(format, !activeDoc\.filePath, 'save'\)/);
  assert.match(shortcut, /extension === 'ktav'/);
  assert.match(shortcut, /extension === 'txt'/);
  assert.match(shortcut, /extension === 'htm'/);
  assert.doesNotMatch(shortcut, /persistNow\(\)/);
  assert.match(mainSrc, /format === 'html' && checked\.ext === 'htm'/);
});

test('Reopening a Ktav file preserves note numbering and column layout', async () => {
  const { parseKtavDocument } = await loadTsModule('src/utils/editorDom.ts');
  const raw = JSON.stringify({
    title: 'Footnote fixture',
    contentHtml: '<p>Body<sup class="ktav-fn-ref" data-fn="4">[4]</sup><sup class="ktav-fn-ref" data-fn="2">[2]</sup></p><div class="ktav-fn-section"><p><strong>[4]</strong> Note</p></div><p><sup class="ktav-fn-ref" data-en="3">(ג)</sup></p>',
    direction: 'rtl',
    columns: 2,
  });
  const doc = parseKtavDocument(raw, 'Fixture');
  assert.equal(doc.footnotesCount, 4);
  assert.equal(doc.endnotesCount, 3);
  assert.equal(doc.columns, 2);
});

test('Imported HTML sanitizer removes active content and restricts navigation and resource URLs', () => {
  const defaultsSrc = fs.readFileSync(path.join(ROOT, 'src/services/defaults.ts'), 'utf-8');
  assert.match(defaultsSrc, /script, iframe, object, embed, form/);
  assert.match(defaultsSrc, /name\.startsWith\('on'\)/);
  assert.match(defaultsSrc, /lower\.startsWith\('https:\/\/'\)/);
  assert.match(defaultsSrc, /lower\.startsWith\('http:\/\/'\)/);
  assert.match(defaultsSrc, /data:image/);
  assert.match(defaultsSrc, /srcdoc/);
  assert.doesNotMatch(defaultsSrc, /lower\.startsWith\('blob:'\)/);
  assert.ok(defaultsSrc.includes('el.replaceWith(doc.createTextNode(altText))'));
});

test('Electron renderer cannot navigate to arbitrary file URLs', () => {
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron/main.cjs'), 'utf-8');
  assert.match(mainSrc, /Only allow the current app document/);
  assert.match(mainSrc, /url !== currentUrl && !sameDevOrigin/);
  assert.doesNotMatch(mainSrc, /!url\.startsWith\('file:\/\/'\)/);
});

test('A new blank paragraph inherits the document writing direction', async () => {
  const { createNewDocument } = await loadTsModule('src/services/defaults.ts');
  assert.equal(createNewDocument({ direction: 'ltr' }).contentHtml, '<p dir="ltr"><br></p>');
  assert.equal(createNewDocument({ direction: 'rtl' }).contentHtml, '<p dir="rtl"><br></p>');
});

test('Save-before-close preserves the tab on cancel and exports the selected target document', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
  const start = appSrc.indexOf('onSaveAndClose={async () => {');
  const end = appSrc.indexOf('\n          }}', start);
  assert.ok(start >= 0 && end > start);
  const handler = appSrc.slice(start, end);
  assert.match(handler, /const target = closingDoc/);
  assert.match(handler, /if \(result\.canceled\) return/);
  assert.match(handler, /doc\.id === target\.id/);
  assert.match(handler, /finalizeCloseTab\(target\.id\)/);
  assert.doesNotMatch(handler, /switchTab\(closingDoc\.id\)/);
});

test('DOCX import carries the imported footnote number forward for new notes', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
  assert.match(appSrc, /importedFootnoteIds/);
  assert.match(appSrc, /footnotesCount: importedFootnoteIds\.length \? Math\.max\(\.\.\.importedFootnoteIds\) : 0/);
});

test('Windows release workflow uses the Bun lockfile and verifies separate installer artifacts', () => {
  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/build-windows.yml'), 'utf-8');
  const builder = fs.readFileSync(path.join(ROOT, 'electron-builder.yml'), 'utf-8');
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron/main.cjs'), 'utf-8');

  assert.match(workflow, /bun install --frozen-lockfile/);
  assert.match(workflow, /working-directory: klei-kodesh-src\/KitveiHakodesh\/vue-frontend\s+run: \|\s+npm ci/);
  assert.equal((workflow.match(/\bnpm ci\b/g) || []).length, 1);
  assert.match(workflow, /branches:\s*\n\s*- main/);
  assert.match(workflow, /Generate Windows application icon/);
  // This workflow uploads artifacts; electron-builder must not try to publish a GitHub release.
  assert.match(workflow, /electron-builder --config electron-builder\.yml --win --publish never/);
  assert.match(workflow, /Ktav-Setup-\*\.exe/);
  assert.match(workflow, /Ktav-Portable-\*\.exe/);
  assert.match(workflow, /Package Otzaria companion plugin/);
  assert.match(workflow, /release\/\*\.otzplugin/);

  assert.match(builder, /icon: build\/icon\.ico/);
  assert.match(builder, /Ktav-Setup-\$\{version\}/);
  assert.match(builder, /Ktav-Portable-\$\{version\}/);
  assert.match(builder, /from: build\/icon\.ico/);
  assert.match(builder, /ext: ktav/);
  assert.doesNotMatch(builder, /ext: docx/);

  assert.match(mainSrc, /process\.resourcesPath, 'icon\.ico'/);
  assert.match(workflow, /@\(16, 20, 24, 32, 40, 48, 64, 128, 256\)/);
});

test('Native .ktav document save and reopen round-trip preserves content, niqqud, and metadata', async () => {
  const { serializeKtavDocument, parseKtavDocument } = await loadTsModule('src/utils/editorDom.ts');
  const html = '<p dir="rtl"><strong>בְּרֵאשִׁית</strong> בָּרָא אֱלֹהִים — <em>Rashi</em></p>';
  const doc = {
    id: 'doc-1',
    title: 'חידושי ברכות',
    filePath: 'C:\\Docs\\chiddushim.ktav',
    contentHtml: html,
    direction: 'rtl',
    pageSize: 'A4',
    margins: 'narrow',
    pageBorder: true,
    footnotesCount: 2,
    endnotesCount: 0,
    tags: ['ברכות', 'עיון'],
    spellMode: 'auto',
    ignoredWords: ['אביי'],
    scrollTop: 0,
    dirty: true,
    protected: false,
    createdAt: 1700000000000,
    updatedAt: 1700000005000,
  };
  const bytes = serializeKtavDocument(doc, html);
  const text = new TextDecoder('utf-8').decode(bytes);
  const restored = parseKtavDocument(text, 'Fallback', doc.filePath);
  assert.equal(restored.title, 'חידושי ברכות');
  assert.equal(restored.direction, 'rtl');
  assert.equal(restored.pageSize, 'A4');
  assert.equal(restored.margins, 'narrow');
  assert.equal(restored.pageBorder, true);
  assert.deepEqual(restored.tags, ['ברכות', 'עיון']);
  assert.match(restored.contentHtml, /בְּרֵאשִׁית/);
  assert.match(restored.contentHtml, /Rashi/);
});

test('DOCX importDocxBytes preserves bidi direction, niqqud, and mixed Hebrew/English text', async () => {
  const { importDocxBytes } = await loadTsModule('src/services/docxService.ts');
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:body>
        <w:p><w:pPr><w:pStyle w:val="Heading1"/><w:bidi/><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:b/><w:rFonts w:ascii="EB Garamond" w:hAnsi="EB Garamond" w:cs="Frank Ruhl Libre"/><w:rtl/></w:rPr><w:t>בְּרֵאשִׁית בָּרָא</w:t></w:r></w:p>
        <w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>Mixed </w:t></w:r><w:r><w:rPr><w:rtl/></w:rPr><w:t>רמב״ם</w:t></w:r></w:p>
        <w:sectPr><w:bidi/></w:sectPr>
      </w:body>
    </w:document>`
  );
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const imported = await importDocxBytes(bytes);
  assert.equal(imported.direction, 'rtl');
  assert.match(imported.html, /בְּרֵאשִׁית בָּרָא/);
  assert.match(imported.html, /Mixed/);
  assert.match(imported.html, /רמב״ם/);
});

test('Regression: DOCX import decodes numeric XML entities, respects w:bCs=0, and parseKtavDocument rejects non-objects', async () => {
  const { importDocxBytes } = await loadTsModule('src/services/docxService.ts');
  const { parseKtavDocument } = await loadTsModule('src/utils/editorDom.ts');

  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:body>
        <w:p><w:pPr><w:bidi/><w:jc w:val="start"/></w:pPr><w:r><w:rPr><w:bCs w:val="0"/><w:rFonts w:cs="David;color:red"/><w:rtl/></w:rPr><w:t>רש&#1524;י &#x2014; שלום</w:t></w:r></w:p>
        <w:sectPr><w:bidi/></w:sectPr>
      </w:body>
    </w:document>`
  );
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const imported = await importDocxBytes(bytes);
  assert.match(imported.html, /רש״י — שלום/);
  assert.doesNotMatch(imported.html, /<strong>/);
  assert.doesNotMatch(imported.html, /color:red/);

  assert.throws(() => parseKtavDocument('null', 'Test'), /Invalid \.ktav document format/);
  assert.throws(() => parseKtavDocument('[]', 'Test'), /Invalid \.ktav document format/);
});


test('Otzaria companion plugin uses only the official offline SDK permissions it needs', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'otzaria-plugin/manifest.json'), 'utf-8'));
  const plugin = fs.readFileSync(path.join(ROOT, 'otzaria-plugin/bridge.js'), 'utf-8');

  assert.equal(manifest.id, 'com.dakulefsky.ktav-bridge');
  assert.equal(manifest.sdkVersion, '1.x');
  assert.equal(manifest.minAppVersion, '0.9.98.1');
  assert.ok(manifest.permissions.includes('network.localhost'));
  assert.ok(manifest.permissions.includes('reader.context_menu'));
  assert.ok(manifest.permissions.includes('reader.open'));
  assert.ok(manifest.permissions.includes('library.books.read'));
  assert.ok(!manifest.permissions.includes('network.access'));
  assert.deepEqual(manifest.network.allowlist, ['127.0.0.1']);
  assert.match(plugin, /reader\.addContextMenuItem/);
  assert.match(plugin, /reader\.context_menu_item_clicked/);
  assert.match(plugin, /library\.findBooks/);
  assert.match(plugin, /reader\.openBook/);
  assert.match(plugin, /network\.fetchStream/);
  assert.doesNotMatch(plugin, /fetch\s*\(/);
  assert.doesNotMatch(plugin, /https:\/\//);
});

test('Otzaria local bridge is loopback-only, paired, authenticated, and narrowly scoped', () => {
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron/main.cjs'), 'utf-8');
  const preload = fs.readFileSync(path.join(ROOT, 'electron/preload.cjs'), 'utf-8');

  assert.match(mainSrc, /listen\(OTZARIA_BRIDGE_PORT, '127\.0\.0\.1'/);
  assert.match(mainSrc, /crypto\.timingSafeEqual/);
  assert.match(mainSrc, /crypto\.randomBytes\(32\)/);
  assert.match(mainSrc, /OTZARIA_BRIDGE_MAX_BODY/);
  assert.match(mainSrc, /\/v1\/selection/);
  assert.match(mainSrc, /Bearer /);
  assert.match(mainSrc, /ktav:otzariaSelection/);
  assert.match(mainSrc, /startupOtzariaSelections/);
  assert.match(mainSrc, /ktav:otzariaSelectionReady/);
  assert.match(preload, /ipcRenderer\.send\('ktav:otzariaSelectionReady'\)/);
  assert.doesNotMatch(mainSrc, /\/v1\/(?:read|export|workspace)/);
  assert.match(preload, /onOtzariaSelection/);
  assert.match(mainSrc, /otzaria:\/\/open\/detection\?q=/);
  assert.match(preload, /openOtzariaReference/);
});

test('Otzaria selections are inserted with their book and reference attribution', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
  assert.match(appSrc, /KtavHost\.onOtzariaSelection/);
  assert.match(appSrc, /selection\.text/);
  assert.match(appSrc, /selection\.bookTitle/);
  assert.match(appSrc, /selection\.reference/);
  assert.match(appSrc, /exportToStandaloneHtml\([^)]*activeDoc\.headerHtml[^)]*activeDoc\.columns/);
  assert.match(appSrc, /Inserted passage from Otzaria/);
});


test('Document-list changes trigger workspace autosave and manual save reports failures', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
  assert.match(appSrc, /\}, \[ready, startupError, documents, archive, stickyNotes, comments, macros, clips, customDictionary, settings\]\);/);
  assert.match(appSrc, /const persistNow = useCallback\(\(\): Promise<boolean> => queueWorkspaceWrite/);
  assert.match(appSrc, /persistNow\(\)\.then\(\(saved\) =>[\s\S]*saved \? 'Workspace saved locally\.'/);
});

test('Electron file writes are serialized and imported files have a size guard', () => {
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron/main.cjs'), 'utf-8');
  assert.match(mainSrc, /const atomicWriteQueues = new Map\(\)/);
  assert.match(mainSrc, /atomicWriteQueues\.get\(targetPath\)/);
  assert.match(mainSrc, /crypto\.randomBytes\(8\)/);
  assert.match(mainSrc, /const stat = await fsp\.stat\(resolved\)/);
  assert.match(mainSrc, /stat\.size > MAX_PAYLOAD_BYTES/);
});

test('Electron English spell-check loads its bundled dictionary without file-protocol fetch', async () => {
  ensureTorahDictOnGlobal();
  const originalWindow = globalThis.window;
  const aff = fs.readFileSync(path.join(ROOT, 'public/vendor/en/index.aff'), 'utf-8');
  const dic = fs.readFileSync(path.join(ROOT, 'public/vendor/en/index.dic'), 'utf-8');
  let calls = 0;
  globalThis.window = {
    _torahDict: originalWindow._torahDict,
    ktavElectron: {
      loadEnglishDictionary: async () => {
        calls++;
        return { aff, dic };
      },
    },
  };
  try {
    const spell = await loadTsModule('src/services/spellService.ts');
    assert.equal(await spell.initEnglishDictionary(), true);
    assert.equal(spell.isEnglishDictLoaded(), true);
    assert.equal(calls, 1);
  } finally {
    globalThis.window = originalWindow;
  }
});


test('Malformed native Ktav metadata cannot inject non-string titles or invalid editor state', async () => {
  const { parseKtavDocument } = await loadTsModule('src/utils/editorDom.ts');
  const doc = parseKtavDocument(JSON.stringify({
    title: { unexpected: 'object' },
    contentHtml: { html: '<script>alert(1)</script>' },
    scrollTop: -900,
    createdAt: 'not-a-date',
    updatedAt: Infinity,
    protected: 'false',
    pageBorder: 'false'
  }), 'Safe fallback');
  assert.equal(doc.title, 'Safe fallback');
  assert.equal(typeof doc.contentHtml, 'string');
  assert.equal(doc.scrollTop, 0);
  assert.equal(doc.protected, false);
  assert.equal(doc.pageBorder, false);
  assert.equal(typeof doc.createdAt, 'number');
  assert.equal(typeof doc.updatedAt, 'number');
});


test('English dictionary assets use base-aware browser URLs and Electron IPC', () => {
  const spellSrc = fs.readFileSync(path.join(ROOT, 'src/services/spellService.ts'), 'utf-8');
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron/main.cjs'), 'utf-8');
  const preloadSrc = fs.readFileSync(path.join(ROOT, 'electron/preload.cjs'), 'utf-8');
  assert.match(spellSrc, /import\.meta\.env\.BASE_URL/);
  assert.match(spellSrc, /window\.ktavElectron\.loadEnglishDictionary\(\)/);
  assert.doesNotMatch(spellSrc, /fetch\(['"]\/vendor\//);
  assert.match(mainSrc, /ktav:loadEnglishDictionary/);
  assert.match(mainSrc, /app\.getAppPath\(\).*dist/);
  assert.match(preloadSrc, /loadEnglishDictionary: \(\) => ipcRenderer\.invoke/);
});


test('Renderer exceptions show a recoverable error screen instead of a black window', () => {
  const boundary = fs.readFileSync(path.join(ROOT, 'src/components/RendererErrorBoundary.tsx'), 'utf-8');
  const entry = fs.readFileSync(path.join(ROOT, 'src/main.tsx'), 'utf-8');
  assert.match(entry, /<RendererErrorBoundary>[\s\S]*<App \/>[\s\S]*<\/RendererErrorBoundary>/);
  assert.match(boundary, /componentDidCatch/);
  assert.match(boundary, /Ktav encountered a display error/);
  assert.match(boundary, /window\.location\.reload\(\)/);
});

test('Browser and drag-drop imports reject unsupported and oversized files before reading', () => {
  const host = fs.readFileSync(path.join(ROOT, 'src/services/hostAdapter.ts'), 'utf-8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
  assert.match(host, /SUPPORTED_IMPORT_EXTENSIONS/);
  assert.match(host, /file\.size > MAX_IMPORT_BYTES/);
  assert.match(host, /async readDroppedFile/);
  assert.match(appSrc, /file\.size > 20 \* 1024 \* 1024/);
  assert.match(appSrc, /Could not open dropped file/);
});


test('Image picker rejects oversized or unsupported images before base64 conversion', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
  assert.match(appSrc, /file\.size > 20 \* 1024 \* 1024/);
  assert.match(appSrc, /Choose a PNG, JPEG, GIF, or WebP image/);
  assert.match(appSrc, /reader\.onerror/);
});


test('Unreadable workspace startup never autosaves a blank starter over existing user data', async () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
  assert.match(appSrc, /const \[startupError, setStartupError\] = useState<string \| null>\(null\)/);
  assert.match(appSrc, /catch \(error\) \{[\s\S]*setStartupError\(/);
  assert.match(appSrc, /if \(!ready \|\| startupError\) return;/);
  const editorDom = fs.readFileSync(path.join(ROOT, 'src/utils/editorDom.ts'), 'utf-8');
  assert.match(editorDom, /function isValidDocumentCollection\(value: unknown\)/);
  assert.match(editorDom, /typeof doc\.contentHtml !== 'string'/);
  assert.match(editorDom, /isValidDocumentCollection\(recovery\.documents\)/);
  assert.match(editorDom, /recovery\.documents\.some\(\(doc\) => doc\.id === recovery\.activeDocId\)/);
  assert.match(appSrc, /workspaceRef\.current && ready && !startupError/);
  assert.match(appSrc, /if \(startupError \|\| !ready\) \{/);
  assert.match(appSrc, /if \(startupError \|\| !ready\) \{[\s\S]*confirmCloseReady\(\)/);
  assert.match(appSrc, /Ktav couldn’t open your saved workspace/);
  assert.match(appSrc, /Your saved workspace and recovery files have not been overwritten/);
  assert.ok(appSrc.includes('void KtavHost.readRecovery()'));
  assert.ok(appSrc.includes('The saved workspace opened, but the recovery journal could not be read.'));
});


test('Page header is a separate persisted editable field and top-margin double-click opens it', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
  const typesSrc = fs.readFileSync(path.join(ROOT, 'src/types/ktav.ts'), 'utf-8');
  assert.match(typesSrc, /headerHtml\?: string/);
  assert.match(appSrc, /aria-label=\{t\("Page header"\)\}/);
  assert.match(appSrc, /onDoubleClick=\{\(e\) => \{/);
  assert.match(appSrc, /unscaledY <= marginPadPx/);
  assert.match(appSrc, /headerRef\.current\?\.innerHTML \|\| ''/);
  assert.match(appSrc, /exportToStandaloneHtml\([^)]*activeDoc\.headerHtml[^)]*activeDoc\.columns/);
});


test('Ktav documents preserve sanitized page headers and export them as Word headers', () => {
  const domSrc = fs.readFileSync(path.join(ROOT, 'src/utils/editorDom.ts'), 'utf-8');
  const docxSrc = fs.readFileSync(path.join(ROOT, 'src/services/docxService.ts'), 'utf-8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
  assert.match(domSrc, /typeof parsed\.headerHtml === 'string' \? sanitizeImportedHtml\(parsed\.headerHtml\)/);
  assert.match(domSrc, /    headerHtml,/);
  assert.match(docxSrc, /headerHtml\?: string/);
  assert.match(docxSrc, /word\/header1\.xml/);
  assert.match(docxSrc, /w:headerReference w:type="default" r:id="rIdHeader"/);
  assert.match(appSrc, /headerHtml: activeDoc\.headerHtml \|\| ''/);
  assert.match(appSrc, /exportToStandaloneHtml\([^)]*activeDoc\.headerHtml[^)]*activeDoc\.columns/);
});


test('DOCX import resolves the default header and restores the supported page layout', async () => {
  const zip = new JSZip();
  zip.file('word/document.xml', `<w:document><w:body><w:p><w:r><w:t>Manuscript</w:t></w:r></w:p>
    <w:sectPr><w:headerReference r:id='first' w:type='first'/><w:headerReference r:id="running" w:type="default"/>
    <w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="720" w:bottom="720" w:left="720" w:right="720"/>
    <w:pgBorders><w:top w:val="single"/></w:pgBorders><w:cols w:num="2"/><w:bidi/>
    </w:sectPr></w:body></w:document>`);
  zip.file('word/_rels/document.xml.rels', `<Relationships>
    <Relationship Id="first" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>
    <Relationship Target="header2.xml" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Id="running"/>
    </Relationships>`);
  zip.file('word/header1.xml', '<w:hdr><w:p><w:r><w:t>First page only</w:t></w:r></w:p></w:hdr>');
  zip.file('word/header2.xml', '<w:hdr><w:p><w:r><w:t>Running Header</w:t></w:r></w:p></w:hdr>');
  const { importDocxBytes } = await loadTsModule('src/services/docxService.ts');
  const result = await importDocxBytes(await zip.generateAsync({ type: 'uint8array' }));
  assert.match(result.headerHtml, /Running Header/);
  assert.doesNotMatch(result.headerHtml, /First page only/);
  assert.deepEqual(
    [result.direction, result.pageSize, result.margins, result.columns, result.pageBorder],
    ['rtl', 'Letter', 'narrow', 2, true],
  );
});

test('Native Torah formatting commands are wired to the editor and use persistent DOM attributes', () => {
  const formatting = fs.readFileSync(path.join(ROOT, 'src/services/torahFormatting.ts'), 'utf-8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
  const topBar = fs.readFileSync(path.join(ROOT, 'src/components/TopBar.tsx'), 'utf-8');

  assert.match(formatting, /dataset\.ktavFirstWord/);
  assert.match(formatting, /ktavHangingIndent/);
  assert.match(formatting, /dataset\.ktavCenterLastLine/);
  assert.match(formatting, /textAlignLast = 'center'/);
  assert.ok(formatting.includes("const amount = double ? '38.4pt' : '19.2pt'"));
  assert.match(formatting, /toggleFirstWordBold/);
  assert.match(formatting, /toggleHangingIndent/);
  assert.match(formatting, /toggleCenterLastLine/);
  assert.match(appSrc, /commitEditorChange\(true\)/);
  assert.match(topBar, /Torah Formatting: Bold First Word/);
  assert.match(topBar, /Torah Formatting: Hanging Indent/);
  assert.match(topBar, /Torah Formatting: Double Hanging Indent/);
  assert.match(topBar, /Torah Formatting: Center Last Line/);
  for (const feature of [
    'double-hanging-indent', 'space-before-plus', 'space-before-minus', 'space-before-reset',
    'space-after-plus', 'space-after-minus', 'space-after-reset',
    'line-spacing-plus', 'line-spacing-minus', 'line-spacing-reset',
    'word-spacing-plus', 'word-spacing-minus', 'word-spacing-reset',
    'character-spacing-plus', 'character-spacing-minus', 'character-spacing-reset',
    'character-scale-wider', 'character-scale-narrower',
  ]) {
    assert.match(formatting, new RegExp('ktav:torah:' + feature));
    assert.match(topBar, new RegExp('ktav:torah:' + feature));
  }
  const editorSelection = fs.readFileSync(path.join(ROOT, 'src/utils/editorSelection.ts'), 'utf-8');
  assert.match(editorSelection, /export function captureEditorSelection/);
  assert.match(editorSelection, /export function restoreEditorSelection/);
  assert.match(formatting, /captureEditorSelection\(editor\)/);
  assert.match(formatting, /restoreEditorSelection\(editor, selectionBookmark\)/);
  assert.match(formatting, /export function adjustSpaceBefore/);
  assert.match(formatting, /export function adjustSpaceAfter/);
  assert.match(formatting, /export function adjustLineSpacing/);
  assert.match(formatting, /export function adjustWordSpacing/);
  assert.match(formatting, /export function adjustCharacterSpacing/);
  assert.match(formatting, /export function adjustCharacterScale/);
  const docx = fs.readFileSync(path.join(ROOT, 'src/services/docxService.ts'), 'utf-8');
  assert.match(docx, /marginBlockStart/);
  assert.match(docx, /marginBlockEnd/);
  assert.match(docx, /w:before=/);
  assert.match(docx, /w:after=/);
  assert.match(docx, /w:hanging=/);
  assert.match(docx, /wordSpacingTwips/);
  assert.match(docx, /letterSpacingTwips/);
  assert.match(docx, /fontStretch/);
  assert.match(docx, /w:cols w:num=\"2\"/);
  assert.match(docx, /sectionColumns/);
  assert.match(docx, /columns\?: 1/);
  assert.match(docx, /data-ktav-columns/);
  assert.match(docx, /column-count: \${columns}/);
  assert.ok(appSrc.includes('...normalizeDocumentLayout(imported)'));
  assert.match(appSrc, /exportToStandaloneHtml\([^)]*activeDoc\.headerHtml[^)]*activeDoc\.columns/);
});

test('Native PDF export uses Electron printing and never depends on Microsoft Word', () => {
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron/main.cjs'), 'utf-8');
  const preloadSrc = fs.readFileSync(path.join(ROOT, 'electron/preload.cjs'), 'utf-8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
  const topBar = fs.readFileSync(path.join(ROOT, 'src/components/TopBar.tsx'), 'utf-8');
  const host = fs.readFileSync(path.join(ROOT, 'src/services/hostAdapter.ts'), 'utf-8');

  assert.match(mainSrc, /ipcMain\.handle\('ktav:printToPdf'/);
  assert.match(mainSrc, /webContents\.printToPDF/);
  assert.match(mainSrc, /ALLOWED_SAVE_FORMATS = new Set\(\[[^\]]*'pdf'/);
  assert.match(mainSrc, /PDF Document \(\*\.pdf\)/);
  assert.match(preloadSrc, /printToPdf: \(options\) => ipcRenderer\.invoke\('ktav:printToPdf'/);
  assert.match(appSrc, /KtavHost\.printToPdf/);
  assert.match(appSrc, /@media print \{\s*@page \{ size: \$\{activeDoc\.pageSize/);
  const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf-8');
  assert.match(css, /\.ktav-page-header\.has-content \{[^}]*display: table-header-group/);
  assert.doesNotMatch(css, /\.ktav-editor h1 \{[^}]*border-bottom/);
  assert.match(appSrc, /formatKind === 'pdf'/);
  assert.match(topBar, /Export PDF/);
  assert.match(host, /application\/pdf/);
});

test('Hspell 1.4 Hunspell dictionary loads as an optional offline Hebrew layer', {
  skip: !fs.existsSync(path.join(ROOT, 'public/vendor/he/he.aff')) ||
    !fs.existsSync(path.join(ROOT, 'public/vendor/he/he.dic')),
}, async () => {
  const spell = await loadTsModule('src/services/spellService.ts');
  const aff = fs.readFileSync(path.join(ROOT, 'public/vendor/he/he.aff'), 'utf-8');
  const dic = fs.readFileSync(path.join(ROOT, 'public/vendor/he/he.dic'), 'utf-8');
  const { loadHspellDictionary } = await loadTsModule('src/services/hspellDictionary.ts');
  const hspell = loadHspellDictionary(aff, dic);
  assert.equal(hspell.correct('מחשב'), true);
  assert.equal(hspell.correct('במחשב'), true);
  assert.equal(hspell.correct('מחשבב'), false);
  assert.ok(hspell.suggest('מחשבב', 10).includes('מחשב'));
  assert.equal(await spell.initHebrewDictionary({ aff, dic }), true);
  assert.equal(spell.isHebrewHspellLoaded(), true);
  assert.equal(spell.isKnownHebrewWord('מחשב', new Set()), true);
  assert.ok(spell.getSuggestions('מחשבב', 'he', new Set(), 5).length > 0);
});

test('Kitvei Hakodesh is embedded through a loopback-only sandboxed service host', () => {
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron/main.cjs'), 'utf-8');
  const hostSrc = fs.readFileSync(path.join(ROOT, 'electron/kitveiHost.cjs'), 'utf-8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
  const dialogSrc = fs.readFileSync(path.join(ROOT, 'src/components/KitveiHakodeshPanel.tsx'), 'utf-8');
  const topBar = fs.readFileSync(path.join(ROOT, 'src/components/TopBar.tsx'), 'utf-8');
  const builder = fs.readFileSync(path.join(ROOT, 'electron-builder.yml'), 'utf-8');
  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/build-windows.yml'), 'utf-8');

  assert.match(mainSrc, /ktav:openKitveiHakodesh/);
  assert.match(mainSrc, /frame-src 'self' http:\/\/127\.0\.0\.1:\*/);
  assert.match(mainSrc, /frame-src 'self' http:\/\/127\.0\.0\.1:\*; worker-src 'self' blob:;/);
  assert.match(hostSrc, /KHS_PIPE_NAME/);
  assert.match(hostSrc, /KHS_OWNER_PID/);
  assert.match(hostSrc, /getHttpPort/);
  assert.match(hostSrc, /127\.0\.0\.1/);
  assert.match(hostSrc, /khs-endpoint/);
  assert.match(hostSrc, /khs-file/);
  assert.match(hostSrc, /X-KHS-Token/);
  assert.match(appSrc, /kitveiOpen && !isReadMode/);
  assert.match(dialogSrc, /sandbox="allow-scripts allow-same-origin/);
  assert.match(topBar, /Kitvei Hakodesh — Sefer Library/);
  assert.match(builder, /from: build\/kitvei-service/);
  assert.match(builder, /from: build\/kitvei-ui/);
  assert.match(workflow, /dotnet publish .*KitveiHakodeshService\.csproj.*-r win-x64/);
  assert.match(workflow, /Join-Path \$env:GITHUB_WORKSPACE "build\/kitvei-service"/);
  assert.match(workflow, /KleiKodesh-Source\.zip/);
});

test('Right-click selection can be searched directly in Kitvei Hakodesh', () => {
  const contextMenu = fs.readFileSync(path.join(ROOT, 'src/components/ContextMenu.tsx'), 'utf-8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
  const dialog = fs.readFileSync(path.join(ROOT, 'src/components/KitveiHakodeshPanel.tsx'), 'utf-8');
  const bridgePatch = fs.readFileSync(path.join(ROOT, 'scripts/patch-klei-kodesh.mjs'), 'utf-8');
  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/build-windows.yml'), 'utf-8');

  assert.match(contextMenu, /menu\.selectedText\.trim\(\)\.length >= 2/);
  assert.match(contextMenu, /Search Selection in Kitvei Hakodesh/);
  assert.match(appSrc, /selectedText: \(window\.getSelection\(\)\?\.toString\(\) \|\| \'\'\)\.trim\(\)\.slice\(0, 500\)/);
  assert.match(appSrc, /setKitveiSearchQuery\(query\.trim\(\)\)/);
  assert.match(dialog, /postMessage\(\{ type: 'ktav:search', query \}/);
  assert.match(bridgePatch, /ktav:search/);
  assert.match(bridgePatch, /RequireHebrewBooksMirrorConfig/);
  assert.match(workflow, /node scripts\/patch-klei-kodesh\.mjs klei-kodesh-src/);
});

test('DOCX imports the body column setting and standard and legacy run widths', async () => {
  const { importDocxBytes } = await loadTsModule('src/services/docxService.ts');
  const zip = new JSZip();
  zip.file('word/document.xml', `
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:body>
        <w:p><w:pPr><w:sectPr><w:cols w:num="1"/></w:sectPr></w:pPr></w:p>
        <w:p>
          <w:r><w:rPr><w:w w:val="85"/></w:rPr><w:t>בראשית</w:t></w:r>
          <w:r><w:rPr><w:w w:val="1150"/><w:wCs w:val="1150"/></w:rPr><w:t>English</w:t></w:r>
        </w:p>
        <w:sectPr><w:cols w:space="720" w:num='2'/><w:bidi w:val="0"/></w:sectPr>
      </w:body>
    </w:document>`);
  const imported = await importDocxBytes(await zip.generateAsync({ type: 'uint8array' }));
  assert.equal(imported.columns, 2);
  assert.equal(imported.direction, 'ltr');
  assert.match(imported.html, /font-stretch:85%">בראשית/);
  assert.match(imported.html, /font-stretch:115%">English/);
});

test('File export only marks the exported document revision as saved', async () => {
  const { sameExportRevision } = await loadTsModule('src/utils/editorDom.ts');
  const { createNewDocument } = await loadTsModule('src/services/defaults.ts');
  const original = createNewDocument({ contentHtml: '<p>בראשית</p>', columns: 2, dirty: true });
  const exported = original.contentHtml;

  assert.equal(sameExportRevision({ ...original }, original, exported), true);
  assert.equal(sameExportRevision({ ...original, contentHtml: '<p>בראשית ברא</p>' }, original, exported), false);
  assert.equal(sameExportRevision({ ...original, headerHtml: '<p>כותרת</p>' }, original, exported), false);
  assert.equal(sameExportRevision({ ...original, columns: 1 }, original, exported), false);
});

test('Regex replacement expands captures and lookaround against the source run', async () => {
  const { findInText, expandReplacement } = await loadTsModule('src/services/findReplace.ts');
  const text = 'xבראשית!';
  const pattern = /(?<=x)(?<book>ברא)(שית)(?=!)/gu;
  const [match] = findInText(text, pattern);
  const template = "$<book>:$2:$12:$03:$&:$$:$`:$'";
  assert.equal(
    text.slice(0, match.index) + expandReplacement(template, text, match) + text.slice(match.index + match.text.length),
    text.replace(pattern, template)
  );
  assert.deepEqual(findInText('😀א', /(?=.)|א/gu), []);
  assert.equal(findInText('aaaa', /a/g, 2).length, 2);
});

test('Startup offers recovery only for a distinct journal newer than the saved workspace', async () => {
  const { getRecoveryCandidate } = await loadTsModule('src/utils/editorDom.ts');
  const doc = { id: 'a', title: 'Draft', contentHtml: '<p>Saved</p>', updatedAt: 20 };
  const saved = { activeDocId: 'a', documents: [doc], savedAt: 25 };
  const journal = { activeDocId: 'a', documents: [doc], timestamp: 30, cleanShutdown: false };
  const changed = { ...journal, documents: [{ ...doc, contentHtml: '<p>Recovered</p>' }] };

  assert.equal(getRecoveryCandidate(saved, journal), null);
  assert.equal(getRecoveryCandidate(saved, { ...changed, timestamp: 24 }), null);
  assert.equal(getRecoveryCandidate(saved, { ...changed, cleanShutdown: true }), null);
  assert.equal(getRecoveryCandidate({ ...saved, savedAt: undefined }, { ...changed, timestamp: 19 }), null);
  assert.equal(getRecoveryCandidate(saved, changed), changed);
});

test('The interface defaults to Hebrew and English can be selected independently of document direction', async () => {
  const { DEFAULT_SETTINGS } = await loadTsModule('src/services/defaults.ts');
  const { normalizeUiLanguage, translateUi } = await loadTsModule('src/services/uiLanguage.tsx');
  assert.equal(DEFAULT_SETTINGS.uiLanguage, 'he');
  assert.equal(normalizeUiLanguage(undefined), 'he');
  assert.equal(normalizeUiLanguage('invalid'), 'he');
  assert.equal(normalizeUiLanguage('en'), 'en');
  assert.equal(translateUi('he', 'Settings'), 'הגדרות');
  assert.equal(translateUi('en', 'Settings'), 'Settings');
  const english = { ...DEFAULT_SETTINGS, uiLanguage: 'en' };
  assert.equal(english.defaultDirection, 'rtl');
  assert.equal(english.uiDirection, 'rtl');
  assert.equal({ ...DEFAULT_SETTINGS, uiDirection: 'ltr' }.uiLanguage, 'he');
});

test('Continuous edits cannot move the save deadline past ten seconds', async () => {
  const { autosaveDelay } = await loadTsModule('src/utils/autosave.ts');
  assert.equal(autosaveDelay(2500, 100, 300), 2500);
  for (let now = 100; now <= 10100; now += 100) {
    assert.ok(now + autosaveDelay(2500, 100, now) <= 10100);
  }
  assert.equal(autosaveDelay(2500, 100, 10200), 0);
});

test('Browser tabs cannot overwrite a newer workspace or its journal', async (t) => {
  const { IDBFactory } = await import('fake-indexeddb');
  const previous = globalThis.indexedDB;
  globalThis.indexedDB = new IDBFactory();
  globalThis.window ??= {};
  t.after(() => { globalThis.indexedDB = previous; });
  const { KtavHost: writer } = await loadTsModule('src/services/hostAdapter.ts');
  const { KtavHost: stale, WorkspaceConflict } = await loadTsModule('src/services/hostAdapter.ts');
  await Promise.all([writer.loadWorkspace(), stale.loadWorkspace()]);
  const snapshot = { activeDocId: 'a', documents: [{ id: 'a', contentHtml: 'שלום' }], savedAt: 42 };
  const latest = { ...snapshot, documents: [{ id: 'a', contentHtml: 'שלום עולם' }] };
  await Promise.all([writer.saveWorkspace(snapshot), writer.saveWorkspace(latest)]);
  await assert.rejects(stale.saveWorkspace(snapshot), WorkspaceConflict);
  await assert.rejects(stale.clearRecovery(), WorkspaceConflict);
  assert.deepEqual((await stale.readRecovery()).documents, latest.documents);
  assert.deepEqual(await stale.loadWorkspace(), latest);
  await stale.saveWorkspace(snapshot);
  assert.deepEqual(await writer.loadWorkspace(), snapshot);
});

test('Web lifecycle flushes pending edits and recovery resets undo history', () => {
  const app = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  assert.match(app, /document.addEventListener\('visibilitychange', onVisibility\)/);
  assert.match(app, /document.visibilityState === 'hidden'\) flush\(\)/);
  assert.match(app, /undoStacksRef.current.clear\(\);\s+setDocuments\(recoveryBanner.documents\)/);
});

test('DOCX preserves Hebrew heading size, half points and underline in the header', async () => {
  const { importDocxBytes } = await loadTsModule('src/services/docxService.ts');
  const zip = new JSZip();
  zip.file('word/document.xml', '<w:document><w:body><w:p><w:r><w:t>Body</w:t></w:r></w:p></w:body></w:document>');
  zip.file('word/header1.xml', `<w:hdr><w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr>
    <w:r><w:rPr><w:sz w:val="22"/><w:szCs w:val="49"/><w:u w:val="single"/></w:rPr><w:t>כותרת</w:t></w:r>
    <w:r><w:rPr><w:sz w:val="32"/></w:rPr><w:t>Title</w:t></w:r>
  </w:p></w:hdr>`);
  const { headerHtml } = await importDocxBytes(await zip.generateAsync({ type: 'uint8array' }));
  assert.match(headerHtml, /^<h2 /);
  assert.match(headerHtml, /font-size:24.5pt"><u>כותרת<\/u>/);
  assert.match(headerHtml, /font-size:16pt">Title/);
});
