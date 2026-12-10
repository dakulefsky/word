'use strict';

const fs = require('fs/promises');
const fsSync = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const OWNER = 'dakulefsky';
const REPOSITORY = 'word';
const RELEASE_API = `https://api.github.com/repos/${OWNER}/${REPOSITORY}/releases/latest`;
const MAX_INSTALLER_BYTES = 1024 * 1024 * 1024;
const TRUSTED_ASSET_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

let downloadedInstallerPath = null;
let downloadedInstallerHash = null;
let activeDownloadController = null;

function compareVersions(left, right) {
  const parse = (value) => {
    const match = String(value || '').replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/);
    if (!match) throw new Error(`Invalid semantic version: ${value}`);
    return match.slice(1, 4).map(Number);
  };
  const a = parse(left);
  const b = parse(right);
  for (let i = 0; i < 3; i += 1) {
    if (a[i] > b[i]) return 1;
    if (a[i] < b[i]) return -1;
  }
  return 0;
}

function trustedAssetUrl(rawUrl) {
  const url = new URL(rawUrl);
  if (url.protocol !== 'https:' || !TRUSTED_ASSET_HOSTS.has(url.hostname)) {
    throw new Error('The release contains an untrusted download URL.');
  }
  return url;
}

function checksumForAsset(checksumText, assetName) {
  const line = String(checksumText || '').split(/\r?\n/).find((entry) => {
    const parts = entry.trim().split(/\s+/);
    return parts.length >= 2 && parts.slice(1).join(' ').replace(/^\*/, '') === assetName;
  });
  const match = line && line.trim().match(/^([a-f0-9]{64})\s+\*?(.+)$/i);
  if (!match || match[2] !== assetName) throw new Error('The release checksum for the installer is missing.');
  return match[1].toLowerCase();
}

async function fetchLatestRelease(app, platform = process.platform) {
  if (platform !== 'win32' || !app.isPackaged || process.env.PORTABLE_EXECUTABLE_FILE) {
    return {
      supported: false,
      available: false,
      currentVersion: app.getVersion(),
      reason: 'In-app updates are supported by the installed Windows version of Ktav.',
    };
  }

  const response = await fetch(RELEASE_API, {
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'Ktav-Desktop-Updater',
    },
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 404) {
    // A public repository with no stable release yet returns 404 from
    // /releases/latest. This is a normal "no update published" state, not
    // an authentication or connectivity failure.
    return {
      supported: true,
      available: false,
      currentVersion: app.getVersion(),
      latestVersion: null,
      releaseStatus: 'not-published',
      releaseUrl: `https://github.com/${OWNER}/${REPOSITORY}/releases`,
      reason: 'No update is available yet. Ktav does not have a published stable release on its update channel. The updater will work as soon as the first stable release is published.',
    };
  }
  if (!response.ok) {
    const detail = response.status === 401
      ? 'GitHub rejected the request. No sign-in should be required for Ktav updates; try again later.'
      : response.status === 403
        ? 'GitHub temporarily blocked the update check (often due to API rate limits). Try again later.'
        : `GitHub update check failed (HTTP ${response.status}).`;
    throw new Error(detail);
  }

  const release = await response.json();
  if (release.draft || release.prerelease || typeof release.tag_name !== 'string') {
    throw new Error('GitHub returned an invalid stable release.');
  }
  const latestVersion = release.tag_name.replace(/^v/i, '');
  const currentVersion = app.getVersion();
  const available = compareVersions(latestVersion, currentVersion) > 0;
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const installer = assets.find((asset) =>
    typeof asset.name === 'string' &&
    asset.name === `Ktav-Setup-${latestVersion}-x64.exe`
  );
  const checksums = assets.find((asset) => asset.name === 'SHA256SUMS');

  if (available && (!installer || !checksums)) {
    throw new Error('This release is missing its installer or SHA256SUMS verification file.');
  }

  return {
    supported: true,
    available,
    currentVersion,
    latestVersion,
    releaseName: String(release.name || `Ktav ${latestVersion}`).slice(0, 160),
    releaseNotes: String(release.body || '').slice(0, 12000),
    releaseUrl: typeof release.html_url === 'string' ? release.html_url : '',
    installerName: installer?.name || null,
    installerUrl: installer?.browser_download_url || null,
    checksumsUrl: checksums?.browser_download_url || null,
  };
}

async function downloadVerifiedAsset(url, maxBytes, signal) {
  trustedAssetUrl(url);
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Ktav-Desktop-Updater' },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10 * 60 * 1000)]) : AbortSignal.timeout(10 * 60 * 1000),
  });
  if (!response.ok) throw new Error(`Download failed (HTTP ${response.status}).`);
  trustedAssetUrl(response.url || url);
  const declaredLength = Number(response.headers.get('content-length') || 0);
  if (declaredLength > maxBytes) throw new Error('The update package is larger than the allowed size.');
  return response;
}

async function downloadUpdate({ app, sender }) {
  if (activeDownloadController) throw new Error('An update download is already running.');
  const controller = new AbortController();
  activeDownloadController = controller;
  // Never leave a previously verified installer eligible after a later
  // download attempt fails or is cancelled.
  const previousInstaller = downloadedInstallerPath;
  downloadedInstallerPath = null;
  downloadedInstallerHash = null;
  if (previousInstaller) await fs.unlink(previousInstaller).catch(() => {});
  let targetPath = null;
  try {
    const release = await fetchLatestRelease(app);
    controller.signal.throwIfAborted();
    if (!release.supported) throw new Error(release.reason);
    if (release.releaseStatus === 'not-published') throw new Error(release.reason);
    if (!release.available) throw new Error('Ktav is already up to date.');
    if (!release.installerUrl || !release.checksumsUrl) throw new Error('The release is missing required update files.');

    const checksumResponse = await downloadVerifiedAsset(release.checksumsUrl, 1024 * 1024, controller.signal);
    if (!checksumResponse.body) throw new Error('The release checksum file is missing.');
    const checksumReader = checksumResponse.body.getReader();
    const checksumChunks = [];
    let checksumBytes = 0;
    try {
      while (true) {
        const { done, value } = await checksumReader.read();
        if (done) break;
        checksumBytes += value.byteLength;
        if (checksumBytes > 1024 * 1024) {
          await checksumReader.cancel().catch(() => {});
          throw new Error('The release checksum file is unexpectedly large.');
        }
        checksumChunks.push(Buffer.from(value));
      }
    } finally {
      checksumReader.releaseLock();
    }
    const checksumText = Buffer.concat(checksumChunks).toString('utf8');
    const expectedHash = checksumForAsset(checksumText, release.installerName);

    const response = await downloadVerifiedAsset(release.installerUrl, MAX_INSTALLER_BYTES, controller.signal);
    const total = Number(response.headers.get('content-length') || 0);
    if (!response.body) throw new Error('The update server did not provide a downloadable file.');

    targetPath = path.join(app.getPath('temp'), `ktav-update-${release.latestVersion}.exe`);
    const file = await fs.open(targetPath, 'w');
    const reader = response.body.getReader();
    const hash = crypto.createHash('sha256');
    let transferred = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        transferred += value.byteLength;
        if (transferred > MAX_INSTALLER_BYTES) {
          await reader.cancel().catch(() => {});
          throw new Error('The update package exceeded the allowed size.');
        }
        hash.update(value);
        await file.writeFile(Buffer.from(value));
        if (sender && !sender.isDestroyed()) {
          sender.send('ktav:updateProgress', {
            transferred,
            total,
            percent: total > 0 ? Math.min(100, Math.round((transferred / total) * 100)) : null,
          });
        }
      }
    } catch (error) {
      await file.close().catch(() => {});
      throw error;
    }
    await file.close();

    const actualHash = hash.digest('hex');
    const actual = Buffer.from(actualHash, 'hex');
    const expected = Buffer.from(expectedHash, 'hex');
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
      throw new Error('Update verification failed: SHA-256 does not match the published checksum.');
    }

    controller.signal.throwIfAborted();
    downloadedInstallerPath = targetPath;
    downloadedInstallerHash = actualHash;
    return {
      downloaded: true,
      version: release.latestVersion,
      fileName: release.installerName,
      verified: true,
    };
  } catch (error) {
    if (targetPath) await fs.unlink(targetPath).catch(() => {});
    if (error && error.name === 'AbortError') throw new Error('The update download was cancelled.');
    throw error;
  } finally {
    activeDownloadController = null;
  }
}

function cancelUpdateDownload() {
  if (!activeDownloadController) return false;
  activeDownloadController.abort();
  return true;
}

async function installDownloadedUpdate({ app }) {
  if (!downloadedInstallerPath) throw new Error('Download and verify the update before installing it.');
  if (process.platform !== 'win32' || !app.isPackaged || process.env.PORTABLE_EXECUTABLE_FILE) {
    throw new Error('This installation cannot be updated in place.');
  }
  const stat = await fs.stat(downloadedInstallerPath);
  if (!stat.isFile() || stat.size < 1024 * 1024 || stat.size > MAX_INSTALLER_BYTES) {
    throw new Error('The verified installer is no longer available or has an invalid size.');
  }

  const currentHash = await new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fsSync.createReadStream(downloadedInstallerPath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.once('error', reject);
    stream.once('end', () => resolve(hash.digest('hex')));
  });
  if (!downloadedInstallerHash || currentHash !== downloadedInstallerHash) {
    throw new Error('The downloaded installer changed after verification. Download it again.');
  }

  const installDirectory = path.dirname(process.execPath);
  await new Promise((resolve, reject) => {
    const child = spawn(downloadedInstallerPath, ['/S', `/D=${installDirectory}`], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
  setTimeout(() => app.quit(), 150);
  return { started: true };
}

module.exports = {
  MAX_INSTALLER_BYTES,
  compareVersions,
  checksumForAsset,
  fetchLatestRelease,
  downloadUpdate,
  cancelUpdateDownload,
  installDownloadedUpdate,
};
