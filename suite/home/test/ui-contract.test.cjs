const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const main = fs.readFileSync(path.join(root, 'main.cjs'), 'utf8');
const preload = fs.readFileSync(path.join(root, 'preload.cjs'), 'utf8');

test('Suite Home contains all five navigation views and application surfaces', () => {
  for (const id of ['home', 'apps', 'updates', 'license', 'settings']) {
    assert.match(html, new RegExp('id="view-' + id + '"'));
  }
  for (const id of ['home-app-grid', 'apps-list', 'nav-app-count', 'ready-number', 'theme-toggle', 'reset-locations', 'toast']) {
    assert.ok(html.includes('id="' + id + '"'), 'missing UI element: ' + id);
  }
});

test('every static renderer getElementById reference exists in the HTML shell', () => {
  const ids = new Set([...html.matchAll(/\bid=["']([^"']+)["']/g)].map((match) => match[1]));
  for (const match of renderer.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)) {
    assert.ok(ids.has(match[1]), 'renderer references missing HTML element: ' + match[1]);
  }
});

test('the installed launcher shell has no remote scripts, stylesheets, or runtime imports', () => {
  assert.doesNotMatch(html, /(?:src|href)=["']https?:\/\//i);
  assert.doesNotMatch(renderer, /https?:\/\//i);
  assert.doesNotMatch(css, /@import\s+url\(["']?https?:\/\//i);
});

test('every translated static label has English and Hebrew copy', () => {
  const keys = [...html.matchAll(/data-i18n="([^"]+)"/g)].map((match) => match[1]);
  for (const key of new Set(keys)) {
    const occurrences = renderer.match(new RegExp('^\\s*' + key + ':', 'gm')) || [];
    assert.ok(occurrences.length >= 2, 'missing English or Hebrew translation: ' + key);
  }
  assert.ok(html.includes('id="language-toggle"'));
  assert.match(renderer, /setLanguage\(nextLanguage\)/);
  assert.match(renderer, /document\.documentElement\.dir = lang === 'he' \? 'rtl' : 'ltr'/);
});

test('Suite Home validates and routes supported Ktav and PDF file handoff', () => {
  assert.match(renderer, /data-open-file/);
  assert.match(renderer, /openFileInApp/);
  assert.match(preload, /openFile: \(appId\) => ipcRenderer\.invoke\('suite:open-file', appId\)/);
  assert.match(main, /ipcMain\.handle\('suite:open-file'/);
  assert.match(main, /extensions: \['ktav', 'docx', 'html', 'htm', 'txt'\]/);
  assert.match(main, /extensions: \['pdf'\]/);
});
