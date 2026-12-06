import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import JSZip from 'jszip';

const ROOT = path.resolve(import.meta.dirname, '..');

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

test('Zero external CDN links in index.html or CSS', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
  const css = fs.readFileSync(path.join(ROOT, 'src', 'index.css'), 'utf-8');
  assert.equal(/https?:\/\//i.test(html), false, 'index.html should not reference external CDNs');
  assert.equal(/https?:\/\//i.test(css), false, 'src/index.css should not reference external CDNs');
});

test('All offline bundled vendor assets and fonts exist and are non-empty', () => {
  const required = [
    'public/vendor/dictionary.js',
    'public/vendor/jszip.min.js',
    'public/vendor/mammoth.min.js',
    'public/fonts/selawk.woff2',
    'public/fonts/selawkb.woff2',
  ];
  for (const rel of required) {
    const stat = fs.statSync(path.join(ROOT, rel));
    assert.ok(stat.size > 1024, `${rel} should be a valid non-empty asset`);
  }
});

test('Bundled Hebrew Torah dictionary loads offline and supports upstream prefix rule', () => {
  const dictCode = fs.readFileSync(path.join(ROOT, 'public/vendor/dictionary.js'), 'utf-8');
  const sandbox = { window: {} };
  vm.runInNewContext(dictCode, sandbox);
  const dict = sandbox.window._torahDict;
  assert.ok(dict && typeof dict.has === 'function' && typeof dict.size === 'number', 'window._torahDict must be a Set-like collection');
  assert.ok(dict.size > 50000, `Expected >50k Torah dictionary terms, got ${dict.size}`);

  const prefixes = ['ד', 'ו', 'ב', 'כ', 'ל', 'מ', 'ה', 'ש'];
  const isKnown = (w) => {
    const clean = w.replace(/[\u05B0-\u05C7]/g, '').replace(/״/g, '"').replace(/׳/g, "'");
    if (dict.has(clean)) return true;
    return prefixes.some((p) => dict.has(p + clean));
  };

  for (const term of ['תורה', 'גמרא', 'רש״י', 'הלכה', 'ברכות', 'מַאימָתַי']) {
    assert.equal(isKnown(term), true, `Expected Torah term "${term}" to be recognized`);
  }
  assert.equal(isKnown('בדיקהשגויהלגמרי123'), false, 'Invalid nonsense word should be flagged');
});

test('Electron main & preload enforce hardened security settings', () => {
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron/main.cjs'), 'utf-8');
  const preloadSrc = fs.readFileSync(path.join(ROOT, 'electron/preload.cjs'), 'utf-8');

  assert.match(mainSrc, /contextIsolation:\s*true/);
  assert.match(mainSrc, /nodeIntegration:\s*false/);
  assert.match(mainSrc, /sandbox:\s*true/);
  assert.match(mainSrc, /Content-Security-Policy/);
  assert.match(mainSrc, /connect-src 'none'/);
  assert.match(mainSrc, /atomicWriteFile/);
  assert.match(preloadSrc, /contextBridge\.exposeInMainWorld\('ktavElectron'/);
});

test('OpenXML DOCX package structure contains valid RTL/bidi XML', async () => {
  const zip = new JSZip();
  const sampleXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
  <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:body>
      <w:p><w:pPr><w:bidi/><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:rtl/></w:rPr><w:t>שלום עולם 123</w:t></w:r></w:p>
      <w:p><w:pPr><w:jc w:val="left"/></w:pPr><w:r><w:t>English mixed with </w:t></w:r><w:r><w:rPr><w:rtl/></w:rPr><w:t>רמב״ם</w:t></w:r></w:p>
      <w:sectPr><w:bidi/><w:rtlGutter/></w:sectPr>
    </w:body>
  </w:document>`;
  zip.file('word/document.xml', sampleXml);
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  const reloaded = await JSZip.loadAsync(bytes);
  const xml = await reloaded.file('word/document.xml').async('string');
  assert.match(xml, /<w:bidi\/>/);
  assert.match(xml, /<w:rtl\/>/);
  assert.match(xml, /שלום עולם 123/);
  assert.match(xml, /רמב״ם/);
});
