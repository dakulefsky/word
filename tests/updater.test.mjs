import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const updater = require('../electron/updater.cjs');

test('updater compares numeric semantic versions without lexicographic mistakes', () => {
  assert.equal(updater.compareVersions('2.10.0', '2.9.9'), 1);
  assert.equal(updater.compareVersions('2.2.0', '2.2.0'), 0);
  assert.equal(updater.compareVersions('2.1.9', '2.2.0'), -1);
  assert.equal(updater.compareVersions('v3.0.0', '2.99.99'), 1);
});

test('updater rejects malformed version strings', () => {
  assert.throws(() => updater.compareVersions('latest', '2.0.0'), /Invalid semantic version/);
});

test('updater requires a checksum that names the exact installer', () => {
  const hash = 'a'.repeat(64);
  assert.equal(updater.checksumForAsset(`${hash}  Ktav-Setup-2.3.0-x64.exe`, 'Ktav-Setup-2.3.0-x64.exe'), hash);
  assert.throws(() => updater.checksumForAsset(`${hash}  other.exe`, 'Ktav-Setup-2.3.0-x64.exe'), /checksum/);
  assert.throws(() => updater.checksumForAsset('not-a-hash  Ktav-Setup-2.3.0-x64.exe', 'Ktav-Setup-2.3.0-x64.exe'), /checksum/);
});
