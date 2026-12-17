'use strict';

const fs = require('node:fs');
const path = require('node:path');

const APP_DEFINITIONS = Object.freeze([
  Object.freeze({
    id: 'shiur-player',
    name: 'ShiurPlayer',
    hebrew: 'נגן שיעורים',
    category: 'LISTEN',
    description: 'Your shiurim, recordings, collections and listening progress.',
    executable: 'Shiur Player.exe',
    candidates: (env) => [
      path.win32.join(env.LOCALAPPDATA || '', 'Programs', 'ShiurPlayer', 'Shiur Player.exe'),
      path.win32.join(env.PROGRAMFILES || '', 'ShiurPlayer', 'Shiur Player.exe'),
    ],
  }),
  Object.freeze({
    id: 'ktav',
    name: 'Ktav',
    hebrew: 'כתב',
    category: 'WRITE',
    description: 'A Hebrew-first workspace for Torah writing and editing.',
    executable: 'Ktav.exe',
    candidates: (env) => [
      path.win32.join(env.LOCALAPPDATA || '', 'Programs', 'Ktav', 'Ktav.exe'),
      path.win32.join(env.PROGRAMFILES || '', 'Ktav', 'Ktav.exe'),
      path.win32.join(env['PROGRAMFILES(X86)'] || '', 'Ktav', 'Ktav.exe'),
    ],
  }),
  Object.freeze({
    id: 'otzar-seforim',
    name: 'Otzar Seforim',
    hebrew: 'אוצר הספרים',
    category: 'STUDY',
    description: 'Read seforim, work with PDFs and use offline Hebrew OCR.',
    executable: 'Otzar Seforim.exe',
    candidates: (env) => [
      path.win32.join(env.LOCALAPPDATA || '', 'Programs', 'Otzar Seforim', 'Otzar Seforim.exe'),
      path.win32.join(env.PROGRAMFILES || '', 'Otzar Seforim', 'Otzar Seforim.exe'),
      path.win32.join(env['PROGRAMFILES(X86)'] || '', 'Otzar Seforim', 'Otzar Seforim.exe'),
    ],
  }),
]);

const APP_IDS = new Set(APP_DEFINITIONS.map((item) => item.id));

function isKnownAppId(appId) {
  return APP_IDS.has(appId);
}

function isAbsoluteWindowsPath(value) {
  if (typeof value !== 'string' || value.length > 32767 || /[\x00-\x1f]/.test(value)) return false;
  if (/^[A-Za-z]:[\\/]/.test(value)) return !value.slice(2).includes(':');
  return /^\\\\(?!\.{1,2}[\\/])[^\\/?:]+[\\/][^\\/]+[\\/]/.test(value) && !value.includes(':');
}

function isExecutableFile(filePath, fsImpl = fs) {
  if (!isAbsoluteWindowsPath(filePath) || filePath.length > 2048) {
    return false;
  }
  if (path.win32.extname(filePath).toLowerCase() !== '.exe') {
    return false;
  }
  try {
    return fsImpl.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function resolveAppPath(app, savedPath, env = process.env, fsImpl = fs, extraCandidates = []) {
  if (isExecutableFile(savedPath, fsImpl)) {
    return savedPath;
  }
  for (const candidate of [...extraCandidates, ...app.candidates(env)]) {
    if (isExecutableFile(candidate, fsImpl)) {
      return candidate;
    }
  }
  return null;
}

function buildAppState(savedPaths = {}, env = process.env, fsImpl = fs, discovered = {}) {
  return APP_DEFINITIONS.map((app) => {
    const executablePath = resolveAppPath(app, savedPaths[app.id], env, fsImpl, discovered[app.id] || []);
    return {
      id: app.id,
      name: app.name,
      hebrew: app.hebrew,
      category: app.category,
      description: app.description,
      installed: Boolean(executablePath),
      executablePath,
      locationSource: executablePath && savedPaths[app.id] === executablePath ? 'saved' : 'detected',
    };
  });
}

module.exports = {
  APP_DEFINITIONS,
  APP_IDS,
  buildAppState,
  isExecutableFile,
  isAbsoluteWindowsPath,
  isKnownAppId,
  resolveAppPath,
};
