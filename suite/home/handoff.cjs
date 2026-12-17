'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { isAbsoluteWindowsPath, isExecutableFile, isKnownAppId } = require('./registry.cjs');
const FILE_TYPES = Object.freeze({
  ktav: { extensions: ['ktav', 'docx', 'html', 'htm', 'txt'], maxBytes: 100 * 1024 * 1024 },
  'otzar-seforim': { extensions: ['pdf'], maxBytes: 512 * 1024 * 1024 },
});
function validateDocument(appId, filePath, io = fs) {
  const types = FILE_TYPES[appId];
  if (!types || !isAbsoluteWindowsPath(filePath)) throw new Error('Select a supported local document.');
  if (!types.extensions.includes(path.win32.extname(filePath).slice(1).toLowerCase())) throw new Error('This document type is not supported by the selected application.');
  const info = io.statSync(filePath);
  if (!info.isFile()) throw new Error('The selected path is not a file.');
  if (info.size > types.maxBytes) throw new Error('This file exceeds the application import limit (' + types.maxBytes / 1024 / 1024 + ' MiB).');
  if (info.size === 0) throw new Error('The selected document is empty.');
  return filePath;
}
function launchApplication(appId, executable, args, spawn, io = fs) {
  if (!isKnownAppId(appId) || !isExecutableFile(executable, io)) return Promise.reject(new Error('The selected application is unavailable.'));
  if (!Array.isArray(args) || args.length > 1) return Promise.reject(new Error('Unsupported application request.'));
  try { if (args.length) validateDocument(appId, args[0], io); } catch (error) { return Promise.reject(error); }
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd: path.win32.dirname(executable), detached: true, stdio: 'ignore', windowsHide: false, shell: false });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}
function parseSuiteRequest(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'sefer-suite:' || url.username || url.password || url.port || url.hash) return null;
    if (url.hostname === 'home' && (url.pathname === '' || url.pathname === '/') && !url.search) return { action: 'home' };
    if (url.hostname === 'launch' && (url.pathname === '' || url.pathname === '/') && [...url.searchParams.keys()].length === 1) {
      const appId = url.searchParams.get('app');
      if (isKnownAppId(appId)) return { action: 'launch', appId };
    }
  } catch {}
  return null;
}
module.exports = { FILE_TYPES, validateDocument, launchApplication, parseSuiteRequest };
