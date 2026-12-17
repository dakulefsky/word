const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  APP_DEFINITIONS,
  buildAppState,
  isExecutableFile,
  isKnownAppId,
  resolveAppPath,
} = require('../registry.cjs');

function fakeFs(existingFiles) {
  const files = new Set(existingFiles);
  return {
    statSync(filePath) {
      if (!files.has(filePath)) throw new Error('ENOENT');
      return { isFile: () => true };
    },
  };
}

test('the suite registry contains exactly the three intended applications', () => {
  assert.deepEqual(APP_DEFINITIONS.map((app) => app.id), [
    'shiur-player',
    'ktav',
    'otzar-seforim',
  ]);
  assert.equal(isKnownAppId('ktav'), true);
  assert.equal(isKnownAppId('pdf-reader'), false);
});

test('a saved executable path takes precedence over default install locations', () => {
  const saved = 'D:\\Torah Apps\\Ktav\\Ktav.exe';
  const defaultPath = 'C:\\Users\\Test\\AppData\\Local\\Programs\\Ktav\\Ktav.exe';
  const fs = fakeFs([saved, defaultPath]);
  const app = APP_DEFINITIONS.find((item) => item.id === 'ktav');
  assert.equal(resolveAppPath(app, saved, { LOCALAPPDATA: 'C:\\Users\\Test\\AppData\\Local' }, fs), saved);
});

test('a stale saved path falls back to the known per-user install location', () => {
  const defaultPath = path.win32.join('C:\\Users\\Test\\AppData\\Local', 'Programs', 'Otzar Seforim', 'Otzar Seforim.exe');
  const fs = fakeFs([defaultPath]);
  const app = APP_DEFINITIONS.find((item) => item.id === 'otzar-seforim');
  assert.equal(
    resolveAppPath(app, 'C:\\Old Location\\Otzar Seforim.exe', { LOCALAPPDATA: 'C:\\Users\\Test\\AppData\\Local' }, fs),
    defaultPath,
  );
});

test('only existing .exe files are accepted as application paths', () => {
  const fs = fakeFs(['C:\\Apps\\Ktav.exe', 'C:\\Apps\\not-a-file.exe']);
  assert.equal(isExecutableFile('C:\\Apps\\Ktav.exe', fs), true);
  assert.equal(isExecutableFile('C:\\Apps\\notes.pdf', fs), false);
  assert.equal(isExecutableFile('C:\\Apps\\missing.exe', fs), false);
  assert.equal(isExecutableFile('', fs), false);
  assert.equal(isExecutableFile('../relative.exe', fs), false);
});

test('the application state reports missing applications without inventing locations', () => {
  const state = buildAppState({}, { LOCALAPPDATA: 'C:\\Users\\Test\\AppData\\Local' }, fakeFs([]));
  assert.equal(state.length, 3);
  assert.equal(state.every((app) => app.installed === false && app.executablePath === null), true);
});
