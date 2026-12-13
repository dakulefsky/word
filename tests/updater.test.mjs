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

test('Windows release workflow builds checksum-verified update assets and protects installation', async () => {
  const fs = await import('node:fs/promises');
  const workflow = await fs.readFile(new URL('../.github/workflows/build-windows.yml', import.meta.url), 'utf8');
  const pkg = JSON.parse(await fs.readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const main = await fs.readFile(new URL('../electron/main.cjs', import.meta.url), 'utf8');
  const preload = await fs.readFile(new URL('../electron/preload.cjs', import.meta.url), 'utf8');
  const app = await fs.readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');

  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.match(workflow, /contents: write/);
  assert.match(workflow, /pull_request:/);
  assert.match(workflow, /Verify release tag matches package version/);
  assert.match(workflow, /Generate SHA-256 checksums for release assets/);
  assert.match(workflow, /softprops\/action-gh-release@v2/);
  assert.match(workflow, /release\/SHA256SUMS/);
  assert.match(workflow, /Ktav-Setup-\*\.exe/);
  assert.doesNotMatch(main, /scheduleUpdateChecks/);
  assert.match(main, /ktav:checkForUpdates/);
  assert.match(main, /ktav:cancelUpdateDownload/);
  assert.match(main, /ktav:checkUpdateInstallSafety/);
  assert.match(preload, /checkUpdateInstallSafety/);
  assert.match(preload, /onUpdateProgress/);
  assert.match(app, /onBeforeInstall={async/);
  assert.match(app, /KtavHost\.saveWorkspace\(workspace\)/);
  assert.match(app, /KtavHost\.writeRecovery/);
  assert.match(app, /workspaceRef\.current = workspace/);
});


test('Updater clears any previous verified installer before a new download attempt', async () => {
  const source = await (await import('node:fs/promises')).readFile(
    new URL('../electron/updater.cjs', import.meta.url),
    'utf8'
  );
  assert.match(source, /const previousInstaller = downloadedInstallerPath/);
  assert.match(source, /downloadedInstallerPath = null/);
  assert.match(source, /downloadedInstallerHash = null/);
  assert.match(source, /await fs\.unlink\(previousInstaller\)/);
});

test('Missing public release is explained without claiming the repository is private', async () => {
  const fs = await import('node:fs/promises');
  const updaterSource = await fs.readFile(new URL('../electron/updater.cjs', import.meta.url), 'utf8');
  const docs = await fs.readFile(new URL('../UPDATING.md', import.meta.url), 'utf8');
  assert.match(updaterSource, /releaseStatus: 'not-published'/);
  assert.match(updaterSource, /No update is available yet/);
  assert.doesNotMatch(updaterSource, /source repository is private/);
  assert.match(docs, /Until the first stable release/);
  assert.match(docs, /Do not embed a personal access token/);
});


test('Missing stable release is a normal no-update status, not an updater error', async () => {
  const fs = await import('node:fs/promises');
  const updaterSource = await fs.readFile(new URL('../electron/updater.cjs', import.meta.url), 'utf8');
  const dialogSource = await fs.readFile(new URL('../src/components/UpdateDialog.tsx', import.meta.url), 'utf8');

  assert.match(updaterSource, /response\.status === 404/);
  assert.match(updaterSource, /releaseStatus: 'not-published'/);
  assert.match(updaterSource, /if \(release\.releaseStatus === 'not-published'\) throw new Error\(release\.reason\)/);
  assert.match(dialogSource, /result\.releaseStatus === 'not-published'/);
  assert.match(dialogSource, /No update is available yet/);
  assert.match(dialogSource, /latest published version of Ktav/);
});


test('Updater detects a newer published stable release and its required assets', async () => {
  const originalFetch = globalThis.fetch;
  const assets = [
    { name: 'Ktav-Setup-2.4.0-x64.exe', browser_download_url: 'https://github.com/dakulefsky/word/releases/download/v2.4.0/Ktav-Setup-2.4.0-x64.exe' },
    { name: 'SHA256SUMS', browser_download_url: 'https://github.com/dakulefsky/word/releases/download/v2.4.0/SHA256SUMS' },
  ];
  globalThis.fetch = async () => ({
    status: 200,
    ok: true,
    json: async () => ({
      tag_name: 'v2.4.0',
      name: 'Ktav 2.4.0',
      body: 'Update test release',
      html_url: 'https://github.com/dakulefsky/word/releases/tag/v2.4.0',
      draft: false,
      prerelease: false,
      assets,
    }),
  });
  try {
    const result = await updater.fetchLatestRelease({ isPackaged: true, getVersion: () => '2.3.0' }, 'win32');
    assert.equal(result.supported, true);
    assert.equal(result.available, true);
    assert.equal(result.currentVersion, '2.3.0');
    assert.equal(result.latestVersion, '2.4.0');
    assert.equal(result.installerName, 'Ktav-Setup-2.4.0-x64.exe');
    assert.match(result.checksumsUrl, /SHA256SUMS$/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Updater reports no update when the published stable version matches the installed version', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    status: 200,
    ok: true,
    json: async () => ({
      tag_name: 'v2.3.0',
      name: 'Ktav 2.3.0',
      draft: false,
      prerelease: false,
      assets: [],
    }),
  });
  try {
    const result = await updater.fetchLatestRelease({ isPackaged: true, getVersion: () => '2.3.0' }, 'win32');
    assert.equal(result.supported, true);
    assert.equal(result.available, false);
    assert.equal(result.latestVersion, '2.3.0');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Updater distinguishes an unpublished release from a network failure', async (t) => {
  const app = { isPackaged: true, getVersion: () => '2.3.0' };
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({ status: 404, ok: false }));
  const missing = await updater.fetchLatestRelease(app, 'win32');
  assert.equal(missing.releaseStatus, 'not-published');
  assert.equal(missing.available, false);

  fetch.mock.mockImplementation(async () => { throw new TypeError('fetch failed'); });
  await assert.rejects(updater.fetchLatestRelease(app, 'win32'), /fetch failed/);
});

test('Installer download and packaging share a 1 GiB size ceiling', async () => {
  const fs = await import('node:fs/promises');
  const workflow = await fs.readFile(new URL('../.github/workflows/build-windows.yml', import.meta.url), 'utf8');
  assert.equal(updater.MAX_INSTALLER_BYTES, 1024 ** 3);
  assert.ok(updater.MAX_INSTALLER_BYTES > 544874194);
  assert.match(workflow, /require\('\.\/electron\/updater\.cjs'\)\.MAX_INSTALLER_BYTES/);
  assert.match(workflow, /\$file\.Length -gt \$maxInstallerBytes/);
});


test('Updater ignores installers for unsupported architectures', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true, status: 200,
    json: async () => ({ tag_name: 'v2.4.0', draft: false, prerelease: false, assets: [
      { name: 'Ktav-Setup-2.4.0-arm64.exe' }, { name: 'SHA256SUMS' },
    ] }),
  }));
  await assert.rejects(updater.fetchLatestRelease({ isPackaged: true, getVersion: () => '2.3.2' }, 'win32'), /missing its installer/);
});

test('Updater acquires its download lock before any asynchronous cleanup', async () => {
  const source = await (await import('node:fs/promises')).readFile(new URL('../electron/updater.cjs', import.meta.url), 'utf8');
  const start = source.indexOf('async function downloadUpdate');
  const body = source.slice(start, source.indexOf('function cancelUpdateDownload', start));
  assert.ok(body.indexOf('activeDownloadController = controller') < body.indexOf('await fs.unlink'));
  assert.match(source, /AbortSignal\.any\(/);
  assert.match(body, /checksumBytes > 1024 \* 1024/);
});
