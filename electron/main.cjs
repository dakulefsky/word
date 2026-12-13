'use strict';

const { app, BrowserWindow, dialog, ipcMain, nativeTheme, session, shell } = require('electron');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const suiteSmokeTest = process.argv.includes('--suite-smoke-test');
if (suiteSmokeTest) {
  const isolated = path.join(app.getPath('temp'), 'Ktav-SuiteSmoke-' + process.pid);
  app.setPath('userData',isolated);
  app.setPath('sessionData',path.join(isolated,'session'));
}

const { startKitveiHost, stopKitveiHost } = require('./kitveiHost.cjs');
const {
  fetchLatestRelease,
  downloadUpdate,
  cancelUpdateDownload,
  installDownloadedUpdate,
} = require('./updater.cjs');

const ALLOWED_EXTENSIONS = new Set(['docx', 'ktav', 'html', 'htm', 'txt']);
const ALLOWED_SAVE_FORMATS = new Set(['docx', 'ktav', 'html', 'txt', 'pdf']);
const MAX_BACKUPS = 40;
const MAX_PAYLOAD_BYTES = 100 * 1024 * 1024; // 100 MB safety guard

const windows = new Set();
const closingConfirmed = new WeakSet();
const closingPending = new WeakSet();
const preverifiedClose = new WeakSet();
const readyWindows = new WeakSet();
const registeredWindows = new WeakSet();
const pendingOpenFiles = new WeakMap();
let startupOpenFiles = [];
const readyOtzariaWindows = new WeakSet();
const pendingOtzariaSelections = new WeakMap();

const startupOtzariaSelections = [];

function writeStartupDiagnostic(message, details = {}) {
  try {
    const logPath = path.join(app.getPath('userData'), 'ktav-startup.log');
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    fs.appendFileSync(
      logPath,
      `[${new Date().toISOString()}] ${message} ${JSON.stringify(details)}\n`,
      'utf8'
    );
  } catch (error) {
    console.error('Could not write Ktav startup diagnostic:', error);
  }
}

const OTZARIA_BRIDGE_PORT = 43127;
const OTZARIA_BRIDGE_MAX_BODY = 128 * 1024;
let otzariaBridgeServer = null;
let otzariaBridgeToken = null;
let otzariaBridgePin = null;
let otzariaPairAttempts = [];

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = OTZARIA_BRIDGE_MAX_BODY) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('Request body too large');
    chunks.push(chunk);
  }
  if (!size) return {};
  const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid JSON payload');
  return value;
}

function createOtzariaPairingPin() {
  otzariaBridgePin = String(crypto.randomInt(100000, 1000000));
  otzariaPairAttempts = [];
}

async function loadOtzariaBridgeToken() {
  try {
    const config = JSON.parse(await fsp.readFile(path.join(getDataDir(), 'otzaria-bridge.json'), 'utf8'));
    otzariaBridgeToken = typeof config.token === 'string' && /^[a-f0-9]{64}$/.test(config.token)
      ? config.token
      : null;
  } catch {
    otzariaBridgeToken = null;
  }
  if (!otzariaBridgeToken) createOtzariaPairingPin();
}

async function persistOtzariaBridgeToken() {
  const file = path.join(getDataDir(), 'otzaria-bridge.json');
  if (otzariaBridgeToken) {
    await atomicWriteFile(file, JSON.stringify({ version: 1, token: otzariaBridgeToken }));
  } else {
    await fsp.unlink(file).catch(() => {});
  }
}

async function handleOtzariaBridgeRequest(req, res) {
  const host = String(req.headers.host || '').toLowerCase();
  if (!['127.0.0.1:43127', 'localhost:43127'].includes(host)) {
    return sendJson(res, 403, { error: 'Invalid host' });
  }
  const url = new URL(req.url || '/', `http://${host}`);
  if (url.pathname === '/health' && (req.method === 'GET' || req.method === 'POST')) {
    return sendJson(res, 200, { app: 'Ktav', version: require('../package.json').version, ready: true });
  }
  if (url.pathname === '/pair' && req.method === 'POST') {
    const now = Date.now();
    otzariaPairAttempts = otzariaPairAttempts.filter((at) => now - at < 60_000);
    if (otzariaPairAttempts.length >= 8) return sendJson(res, 429, { error: 'Too many pairing attempts. Try again in one minute.' });
    otzariaPairAttempts.push(now);
    let payload;
    try { payload = await readJsonBody(req, 4096); } catch { return sendJson(res, 400, { error: 'Invalid pairing request' }); }
    const supplied = typeof payload.code === 'string' ? Buffer.from(payload.code) : Buffer.alloc(0);
    const expected = Buffer.from(otzariaBridgePin || '');
    if (!otzariaBridgePin || supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
      return sendJson(res, 401, { error: 'Incorrect or expired pairing code' });
    }
    otzariaBridgeToken = crypto.randomBytes(32).toString('hex');
    otzariaBridgePin = null;
    await persistOtzariaBridgeToken();
    return sendJson(res, 200, { token: otzariaBridgeToken, paired: true });
  }
  if (url.pathname === '/v1/selection' && req.method === 'POST') {
    const auth = String(req.headers.authorization || '');
    const supplied = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    const a = Buffer.from(supplied);
    const b = Buffer.from(otzariaBridgeToken || '');
    if (!otzariaBridgeToken || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return sendJson(res, 401, { error: 'Unauthorized' });
    }
    let payload;
    try { payload = await readJsonBody(req); } catch (error) {
      return sendJson(res, 400, { error: error.message === 'Request body too large' ? error.message : 'Invalid JSON payload' });
    }
    const text = typeof payload.text === 'string' ? payload.text : '';
    if (!text.trim() || text.length > 50_000) return sendJson(res, 400, { error: 'Selection must contain 1–50000 characters' });
    const imported = {
      text,
      bookTitle: typeof payload.bookTitle === 'string' ? payload.bookTitle.slice(0, 300) : '',
      bookId: typeof payload.bookId === 'string' ? payload.bookId.slice(0, 300) : '',
      reference: typeof payload.reference === 'string' ? payload.reference.slice(0, 500) : '',
      receivedAt: Date.now(),
    };
    const target = BrowserWindow.getFocusedWindow() || Array.from(windows).find((win) => !win.isDestroyed());
    if (!target || target.isDestroyed()) {
      startupOtzariaSelections.push(imported);
      return sendJson(res, 200, { received: true, queued: true });
    }
    if (readyOtzariaWindows.has(target)) {
      target.webContents.send('ktav:otzariaSelection', imported);
    } else {
      const queued = pendingOtzariaSelections.get(target) || [];
      queued.push(imported);
      pendingOtzariaSelections.set(target, queued);
    }
    return sendJson(res, 200, { received: true });
  }
  return sendJson(res, 404, { error: 'Not found' });
}

async function startOtzariaBridge() {
  await loadOtzariaBridgeToken();
  otzariaBridgeServer = http.createServer((req, res) => {
    handleOtzariaBridgeRequest(req, res).catch(() => {
      if (!res.headersSent) sendJson(res, 500, { error: 'Internal bridge error' });
      else res.destroy();
    });
  });
  await new Promise((resolve, reject) => {
    otzariaBridgeServer.once('error', reject);
    otzariaBridgeServer.listen(OTZARIA_BRIDGE_PORT, '127.0.0.1', () => {
      otzariaBridgeServer.removeListener('error', reject);
      resolve();
    });
  });
}


function getDataDir() {
  const dir = path.join(app.getPath('userData'), 'ktav-data');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getBackupsDir() {
  const dir = path.join(getDataDir(), 'backups');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Atomic write-then-rename so unexpected power loss never corrupts a manuscript.
 */
const atomicWriteQueues = new Map();

async function atomicWriteFile(targetPath, data) {
  // Serialize writes to the same destination. Autosave, explicit save, and
  // shutdown recovery can overlap; unique temp files alone do not prevent an
  // older write from winning the final rename.
  const previous = atomicWriteQueues.get(targetPath) || Promise.resolve();
  const current = previous.catch(() => {}).then(async () => {
    const dir = path.dirname(targetPath);
    await fsp.mkdir(dir, { recursive: true });
    const tmpPath = `${targetPath}.${process.pid}.${crypto.randomBytes(8).toString('hex')}.tmp`;
    try {
      await fsp.writeFile(tmpPath, data);
      await fsp.rename(tmpPath, targetPath);
    } finally {
      await fsp.unlink(tmpPath).catch(() => {});
    }
  });
  atomicWriteQueues.set(targetPath, current);
  try {
    await current;
  } finally {
    if (atomicWriteQueues.get(targetPath) === current) {
      atomicWriteQueues.delete(targetPath);
    }
  }
}

function sanitizeId(id) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id)) {
    throw new Error('Invalid identifier');
  }
  return id;
}

function validateFilePath(filePath) {
  if (typeof filePath !== 'string' || filePath.length === 0 || filePath.length > 1024) {
    throw new Error('Invalid file path');
  }
  const resolved = path.resolve(filePath);
  const ext = path.extname(resolved).slice(1).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported file extension: .${ext}`);
  }
  return { resolved, ext };
}

function requestWindowCloseConfirmation(win) {
  const channel = `ktav:closeReady:${win.id}`;
  let timer;
  const onReady = () => {
    clearTimeout(timer);
    ipcMain.removeListener(channel, onReady);
    closingPending.delete(win);
    closingConfirmed.add(win);
    if (!win.isDestroyed()) win.close();
  };

  ipcMain.on(channel, onReady);
  timer = setTimeout(async () => {
    ipcMain.removeListener(channel, onReady);
    if (win.isDestroyed()) {
      closingPending.delete(win);
      return;
    }

    let response = 2;
    try {
      const result = await dialog.showMessageBox(win, {
        type: 'warning',
        title: 'Ktav could not confirm your save',
        message: 'Ktav has not confirmed that your documents are saved.',
        detail: 'Your work is still open. You can try saving again, keep editing, or explicitly close without saving.',
        buttons: ['Try saving again', 'Close without saving', 'Keep editing'],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
      });
      response = result.response;
    } catch (error) {
      console.error('Ktav close confirmation dialog failed:', error);
    }

    if (response === 0) {
      requestWindowCloseConfirmation(win);
    } else if (response === 1) {
      closingPending.delete(win);
      closingConfirmed.add(win);
      if (!win.isDestroyed()) win.close();
    } else {
      closingPending.delete(win);
    }
  }, 15000);

  if (!win.webContents.isDestroyed()) {
    win.webContents.send('ktav:beforeClose');
  }
}

function createWindow(openFilePath = null) {
  // A renderer owns the entire shared workspace snapshot. Reuse it for
  // subsequent launches and file opens so there is only one desktop writer.
  const existing = Array.from(windows).find((win) => !win.isDestroyed());
  if (existing) {
    if (existing.isMinimized()) existing.restore();
    existing.focus();
    if (openFilePath) enqueueOpenFile(existing, openFilePath);
    return existing;
  }

  // Packaged builds carry the generated Windows ICO in process.resourcesPath.
  // Use the same PNG mark when developing without the generated ICO.
  let iconPath = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.join(__dirname, '..', 'build', 'icon.ico');
  if (!fs.existsSync(iconPath)) {
    iconPath = path.join(__dirname, '..', 'public', 'brand', 'ktav-icon.png');
    if (app.isPackaged) iconPath = path.join(__dirname, '..', 'dist', 'brand', 'ktav-icon.png');
  }

  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 820,
    minHeight: 560,
    title: 'Ktav (כתב)',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#121418' : '#f2f3f5',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false, // Handled offline by bundled Hebrew Torah dictionary
    },
  });

  windows.add(win);

  // Capture packaged-renderer failures to a local log so a blank window is
  // diagnosable without opening DevTools or losing the user's documents.
  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    writeStartupDiagnostic('Main frame failed to load', {
      errorCode, errorDescription, validatedURL,
    });
    dialog.showErrorBox(
      'Ktav could not load',
      `The application window failed (${errorCode}: ${errorDescription}).\n\nDiagnostic log: ${path.join(app.getPath('userData'), 'ktav-startup.log')}`
    );
  });
  win.webContents.on('render-process-gone', (_event, details) => {
    writeStartupDiagnostic('Renderer process exited unexpectedly', details || {});
  });
  win.webContents.on('preload-error', (_event, preloadPath, error) => {
    writeStartupDiagnostic('Preload script failed', {
      preloadPath, error: error?.stack || String(error),
    });
  });
  win.webContents.on('console-message', (_event, details) => {
    if (details && typeof details === 'object' && details.level >= 3) {
      writeStartupDiagnostic('Renderer console error', {
        message: details.message,
        sourceId: details.sourceId,
        lineNumber: details.lineNumber,
      });
    }
  });

  if (openFilePath) enqueueOpenFile(win, openFilePath);
  if (startupOpenFiles.length) {
    startupOpenFiles.forEach((filePath) => enqueueOpenFile(win, filePath));
    startupOpenFiles = [];
  }

  win.once('ready-to-show', () => {
    writeStartupDiagnostic('Renderer reached ready-to-show', { url: win.webContents.getURL() });
    readyWindows.add(win);
    win.show();
    flushPendingOpenFiles(win);
  });

  // Block navigation to external origins; open http(s) links only via OS browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    const currentUrl = win.webContents.getURL();
    let sameDevOrigin = false;
    try {
      const current = new URL(currentUrl);
      const target = new URL(url);
      sameDevOrigin =
        current.protocol === 'http:' &&
        current.hostname === 'localhost' &&
        target.origin === current.origin;
    } catch {
      sameDevOrigin = false;
    }
    // Only allow the current app document (or same-origin local dev navigation).
    // Do not treat every file:// URL as trusted: imported links must not navigate
    // the renderer to arbitrary local files.
    if (url !== currentUrl && !sameDevOrigin) event.preventDefault();
  });

  // Graceful shutdown handshake. Never force-close after a save timeout.
  // If the renderer cannot confirm persistence, keep the document open unless
  // the user explicitly chooses to close without saving.
  win.on('close', (event) => {
    if (preverifiedClose.has(win)) {
      preverifiedClose.delete(win);
      closingConfirmed.add(win);
      return;
    }
    if (closingConfirmed.has(win) || win.webContents.isDestroyed()) {
      return;
    }
    event.preventDefault();
    if (closingPending.has(win)) return;
    closingPending.add(win);
    requestWindowCloseConfirmation(win);
  });

  win.on('closed', () => {
    windows.delete(win);
  });

  const devUrl = process.env.KTAV_DEV_URL;
  if (devUrl && /^http:\/\/localhost:\d+/.test(devUrl)) {
    win.loadURL(devUrl);
  } else {
    const rendererPath = path.join(__dirname, '..', 'dist', 'index.html');
    writeStartupDiagnostic('Loading packaged renderer', { rendererPath });
    void win.loadFile(rendererPath).catch((error) => {
      writeStartupDiagnostic('loadFile rejected', { rendererPath, error: error?.stack || String(error) });
      dialog.showErrorBox(
        'Ktav could not load',
        `The application could not open its bundled interface.\n\nDiagnostic log: ${path.join(app.getPath('userData'), 'ktav-startup.log')}`
      );
    });
  }

  if (suiteSmokeTest) {
    const timeout=setTimeout(()=>{console.error('Ktav Suite smoke timed out');app.exit(1);},45000);
    win.webContents.once('did-finish-load',async()=>{
      try {
        const result=await win.webContents.executeJavaScript(`(async()=>{
          const until=Date.now()+30000;
          while(!document.querySelector('[contenteditable]') || !document.body.innerText.includes('SUITE_HANDOFF_שלום')) {
            if(Date.now()>until)throw new Error('Ktav did not import the selected UTF8 text document');
            await new Promise(resolve=>setTimeout(resolve,40));
          }
          return {editor:true,bridge:Boolean(window.ktavElectron),unicodeFileOpened:true};
        })()`);
        if(!result.bridge)throw new Error('Ktav preload bridge missing');
        console.log('Ktav standalone Suite handoff smoke passed: '+JSON.stringify(result));clearTimeout(timeout);app.exit(0);
      } catch(error) {console.error(error);clearTimeout(timeout);app.exit(1);}
    });
  }
  return win;
}

// Enforce single-instance lock for Windows file-association launches
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const fileArg = argv.find((a) => /\.(docx|ktav|html?|txt)$/i.test(a) && fs.existsSync(a));
    const targetWin = Array.from(windows)[0];
    if (targetWin) {
      if (targetWin.isMinimized()) targetWin.restore();
      targetWin.focus();
      if (fileArg) {
        enqueueOpenFile(targetWin, fileArg);
      }
    } else {
      createWindow(fileArg || null);
    }
  });

  app.whenReady().then(async () => {
    // Keep Ktav's editor offline-first. The trusted Kitvei panel gets a separate,
    // still same-origin-only policy; external sites keep their own CSP instead of
    // inheriting Ktav's restrictive application policy.
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      const url = details.url || '';
      const isKitveiHost = /^http:\/\/127\.0\.0\.1:\d+\//.test(url) && !url.startsWith('http://127.0.0.1:3000/');
      const isKitveiFile = isKitveiHost && url.includes('/khs-file/');
      const isKtavApp = url.startsWith('file://') ||
        url.startsWith('http://localhost:3000/') ||
        url.startsWith('http://127.0.0.1:3000/');
      if (!isKitveiHost && !isKtavApp) {
        callback({ responseHeaders: details.responseHeaders });
        return;
      }
      const policy = isKitveiFile
        ? "default-src 'none'; script-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data: https:; connect-src 'none'; object-src 'none'; frame-ancestors 'self';"
        : isKitveiHost
          ? "default-src 'self' data: blob:; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data: https:; connect-src 'self'; frame-src 'self' https:; worker-src 'self' blob:; object-src 'none';"
          : "default-src 'self' data: blob:; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-src 'self' http://127.0.0.1:*; worker-src 'self' blob:; object-src 'none';";
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [policy],
        },
      });
    });

    nativeTheme.on('updated', () => {
      const theme = nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
      windows.forEach((w) => {
        if (!w.isDestroyed()) w.webContents.send('ktav:systemTheme', theme);
      });
    });

    const initialArg = process.argv.find(
      (a) => /\.(docx|ktav|html?|txt)$/i.test(a) && fs.existsSync(a)
    );
    // Never make the editor wait for the optional Otzaria bridge.
    // A port conflict or slow local initialization must not delay first paint.
    writeStartupDiagnostic('Electron app ready', {
      version: app.getVersion(),
      isPackaged: app.isPackaged,
      userData: app.getPath('userData'),
      resourcesPath: process.resourcesPath,
    });
    createWindow(initialArg || null);
    if (!suiteSmokeTest) void startOtzariaBridge().catch((error) => {
      console.error('Ktav Otzaria bridge could not start:', error);
    });
    if (!suiteSmokeTest) scheduleUpdateChecks();
  });
}

function scheduleUpdateChecks() {
  if (!app.isPackaged || process.platform !== 'win32' || process.env.PORTABLE_EXECUTABLE_FILE) return;
  const check = async () => {
    try {
      const info = await fetchLatestRelease(app);
      if (!info.available) return;
      windows.forEach((win) => {
        if (!win.isDestroyed()) win.webContents.send('ktav:updateAvailable', {
          latestVersion: info.latestVersion,
          currentVersion: info.currentVersion,
        });
      });
    } catch (error) {
      // Update checks are best-effort; offline use must never be interrupted.
      console.info('Ktav update check skipped:', error.message);
    }
  };
  const initial = setTimeout(check, 12000);
  initial.unref?.();
  const recurring = setInterval(check, 6 * 60 * 60 * 1000);
  recurring.unref?.();
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  const win = Array.from(windows)[0];
  if (win && !win.isDestroyed()) enqueueOpenFile(win, filePath);
  else if (app.isReady()) createWindow(filePath);
  else startupOpenFiles.push(filePath);
});

function enqueueOpenFile(win, filePath) {
  if (!win || win.isDestroyed()) return;
  if (registeredWindows.has(win)) {
    win.webContents.send('ktav:openExternalFile', filePath);
    return;
  }
  const queued = pendingOpenFiles.get(win) || [];
  queued.push(filePath);
  pendingOpenFiles.set(win, queued);
}

function flushPendingOpenFiles(win) {
  if (!win || win.isDestroyed() || !registeredWindows.has(win)) return;
  const queued = pendingOpenFiles.get(win) || [];
  pendingOpenFiles.delete(win);
  queued.forEach((filePath) => win.webContents.send('ktav:openExternalFile', filePath));
}

function flushPendingOtzariaSelections(win) {
  if (!win || win.isDestroyed() || !readyOtzariaWindows.has(win)) return;
  const queued = [
    ...(pendingOtzariaSelections.get(win) || []),
    ...startupOtzariaSelections.splice(0),
  ];
  pendingOtzariaSelections.delete(win);
  queued.forEach((selection) => win.webContents.send('ktav:otzariaSelection', selection));
}

ipcMain.on('ktav:otzariaSelectionReady', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return;
  readyOtzariaWindows.add(win);
  flushPendingOtzariaSelections(win);
});

ipcMain.on('ktav:openExternalFileReady', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return;
  registeredWindows.add(win);
  flushPendingOpenFiles(win);
});

/* ══ VALIDATED IPC HANDLERS ══ */

ipcMain.handle('ktav:loadEnglishDictionary', async () => {
  const dictionaryDir = path.join(app.getAppPath(), 'dist', 'vendor', 'en');
  const [aff, dic] = await Promise.all([
    fsp.readFile(path.join(dictionaryDir, 'index.aff'), 'utf8'),
    fsp.readFile(path.join(dictionaryDir, 'index.dic'), 'utf8'),
  ]);
  if (Buffer.byteLength(aff, 'utf8') > 1024 * 1024 || Buffer.byteLength(dic, 'utf8') > 10 * 1024 * 1024) {
    throw new Error('The bundled English dictionary exceeds its expected size.');
  }
  return { aff, dic };
});

ipcMain.handle('ktav:loadHebrewDictionary', async () => {
  const dictionaryDir = path.join(app.getAppPath(), 'dist', 'vendor', 'he');
  const [aff, dic] = await Promise.all([
    fsp.readFile(path.join(dictionaryDir, 'he.aff'), 'utf8'),
    fsp.readFile(path.join(dictionaryDir, 'he.dic'), 'utf8'),
  ]);
  if (Buffer.byteLength(aff, 'utf8') > 1024 * 1024 || Buffer.byteLength(dic, 'utf8') > 15 * 1024 * 1024) {
    throw new Error('The bundled Hspell dictionary exceeds its expected size.');
  }
  return { aff, dic };
});

ipcMain.handle('ktav:loadWorkspace', async () => {
  const file = path.join(getDataDir(), 'workspace.json');
  try {
    const raw = await fsp.readFile(file, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
});

ipcMain.handle('ktav:saveWorkspace', async (_event, payload) => {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.documents)) {
    throw new Error('Invalid workspace payload');
  }
  const serialized = JSON.stringify(payload);
  if (Buffer.byteLength(serialized, 'utf-8') > MAX_PAYLOAD_BYTES) {
    throw new Error('Workspace payload exceeds safety limit');
  }
  await atomicWriteFile(path.join(getDataDir(), 'workspace.json'), serialized);
});

ipcMain.handle('ktav:loadBackups', async () => {
  const dir = getBackupsDir();
  const files = await fsp.readdir(dir);
  const snapshots = [];
  for (const f of files) {
    if (!f.endsWith('.json')) continue;
    try {
      const raw = await fsp.readFile(path.join(dir, f), 'utf-8');
      snapshots.push(JSON.parse(raw));
    } catch {
      // Skip corrupted individual backup rather than blocking recovery
    }
  }
  snapshots.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  return snapshots;
});

ipcMain.handle('ktav:saveBackup', async (_event, snapshot) => {
  if (!snapshot || typeof snapshot !== 'object') throw new Error('Invalid backup');
  const id = sanitizeId(snapshot.id);
  const dir = getBackupsDir();
  await atomicWriteFile(path.join(dir, `${id}.json`), JSON.stringify(snapshot));

  // Enforce rolling retention cap
  const entries = (await fsp.readdir(dir)).filter((f) => f.endsWith('.json'));
  if (entries.length > MAX_BACKUPS) {
    const stats = await Promise.all(
      entries.map(async (name) => ({
        name,
        mtime: (await fsp.stat(path.join(dir, name))).mtimeMs,
      }))
    );
    stats.sort((a, b) => b.mtime - a.mtime);
    for (const old of stats.slice(MAX_BACKUPS)) {
      await fsp.unlink(path.join(dir, old.name)).catch(() => {});
    }
  }
});

ipcMain.handle('ktav:deleteBackup', async (_event, id) => {
  const safeId = sanitizeId(id);
  await fsp.unlink(path.join(getBackupsDir(), `${safeId}.json`)).catch(() => {});
});

ipcMain.handle('ktav:readRecovery', async () => {
  const file = path.join(getDataDir(), 'recovery.json');
  try {
    return JSON.parse(await fsp.readFile(file, 'utf-8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    return null;
  }
});

ipcMain.handle('ktav:writeRecovery', async (_event, journal) => {
  if (!journal || typeof journal !== 'object') throw new Error('Invalid recovery journal');
  await atomicWriteFile(path.join(getDataDir(), 'recovery.json'), JSON.stringify(journal));
});

ipcMain.handle('ktav:clearRecovery', async () => {
  await fsp.unlink(path.join(getDataDir(), 'recovery.json')).catch(() => {});
});

ipcMain.handle('ktav:openFileDialog', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const res = await dialog.showOpenDialog(win, {
    title: 'Open Document',
    properties: ['openFile'],
    filters: [
      { name: 'Supported Documents', extensions: ['docx', 'ktav', 'html', 'htm', 'txt'] },
      { name: 'Word Document (*.docx)', extensions: ['docx'] },
      { name: 'Ktav Document (*.ktav)', extensions: ['ktav'] },
      { name: 'HTML / Text', extensions: ['html', 'htm', 'txt'] },
    ],
  });
  if (res.canceled || !res.filePaths[0]) return { canceled: true };
  return readFilePayload(res.filePaths[0]);
});

async function readFilePayload(filePath) {
  const { resolved, ext } = validateFilePath(filePath);
  const stat = await fsp.stat(resolved);
  if (!stat.isFile()) throw new Error('The selected path is not a file.');
  if (stat.size > MAX_PAYLOAD_BYTES) {
    throw new Error('The selected document exceeds Ktav’s 100 MB import limit.');
  }
  const buf = await fsp.readFile(resolved);
  return {
    canceled: false,
    fileName: path.basename(resolved),
    filePath: resolved,
    extension: ext,
    data: new Uint8Array(buf),
    text: ext === 'docx' ? undefined : buf.toString('utf-8'),
  };
}

ipcMain.handle('ktav:readFileByPath', async (_event, filePath) => {
  return readFilePayload(filePath);
});

ipcMain.handle('ktav:saveFileDialog', async (event, opts) => {
  if (!opts || typeof opts !== 'object') throw new Error('Invalid save options');
  const format = String(opts.format || 'docx').toLowerCase();
  if (!ALLOWED_SAVE_FORMATS.has(format)) throw new Error('Unsupported export format');

  const bytes = Buffer.from(opts.data);
  if (bytes.length > MAX_PAYLOAD_BYTES) throw new Error('File too large');

  let targetPath = null;
  if (opts.existingPath && typeof opts.existingPath === 'string') {
    const checked = validateFilePath(opts.existingPath);
    if (checked.ext === format || (format === 'html' && checked.ext === 'htm')) {
      targetPath = checked.resolved;
    }
  }

  if (!targetPath) {
    const win = BrowserWindow.fromWebContents(event.sender);
    const filterMap = {
      docx: { name: 'Word Document (*.docx)', extensions: ['docx'] },
      ktav: { name: 'Ktav Document (*.ktav)', extensions: ['ktav'] },
      html: { name: 'Web Page (*.html)', extensions: ['html'] },
      txt: { name: 'Plain Text (*.txt)', extensions: ['txt'] },
      pdf: { name: 'PDF Document (*.pdf)', extensions: ['pdf'] },
    };
    const res = await dialog.showSaveDialog(win, {
      title: 'Save Document',
      defaultPath: String(opts.defaultName || `Untitled.${format}`),
      filters: [filterMap[format]],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    targetPath = res.filePath;
  }

  await atomicWriteFile(targetPath, bytes);
  return {
    canceled: false,
    filePath: targetPath,
    fileName: path.basename(targetPath),
  };
});

ipcMain.handle('ktav:print', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return;
  await new Promise((resolve) => {
    win.webContents.print({ silent: false, printBackground: true }, () => resolve());
  });
});

ipcMain.handle('ktav:openKitveiHakodesh', async () => {
  return startKitveiHost({
    app,
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    mainDir: __dirname,
  });
});

app.on('before-quit', () => {
  void stopKitveiHost();
});

ipcMain.handle('ktav:printToPdf', async (event, options = {}) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) throw new Error('The Ktav window is no longer available');
  const pageSize = options?.pageSize === 'Letter' ? 'Letter' : 'A4';
  return win.webContents.printToPDF({
    printBackground: true,
    pageSize,
    margins: { top: 0.2, bottom: 0.2, left: 0.2, right: 0.2 },
    preferCSSPageSize: true,
  });
});

ipcMain.handle('ktav:openOtzariaReference', async (_event, reference) => {
  if (typeof reference !== 'string' || !reference.trim() || reference.length > 500) {
    throw new Error('Invalid Otzaria reference');
  }
  const url = `otzaria://open/detection?q=${encodeURIComponent(reference.trim())}`;
  try {
    await shell.openExternal(url);
    return true;
  } catch {
    return false;
  }
});

function assertSuiteSender(event) {
  const owner = Array.from(windows).find(win => !win.isDestroyed() && win.webContents === event.sender);
  if (!owner || event.senderFrame !== owner.webContents.mainFrame) throw new Error('Suite commands are available only in the editor.');
}
ipcMain.handle('ktav:openSuiteHome', async event => {
  assertSuiteSender(event);
  await shell.openExternal('sefer-suite://home');
  return true;
});
ipcMain.handle('ktav:openSuiteApp', async (event, appId) => {
  assertSuiteSender(event);
  if (!['shiur-player', 'otzar-seforim'].includes(appId)) throw new Error('Unknown Suite application.');
  await shell.openExternal('sefer-suite://launch?app=' + appId);
  return true;
});

ipcMain.handle('ktav:getSystemTheme', () =>
  nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
);

ipcMain.handle('ktav:getOtzariaBridgeInfo', () => ({
  available: Boolean(otzariaBridgeServer?.listening),
  port: OTZARIA_BRIDGE_PORT,
  paired: Boolean(otzariaBridgeToken),
  pairingCode: otzariaBridgePin,
}));

ipcMain.handle('ktav:resetOtzariaBridge', async () => {
  otzariaBridgeToken = null;
  createOtzariaPairingPin();
  await persistOtzariaBridgeToken();
  return {
    available: Boolean(otzariaBridgeServer?.listening),
    port: OTZARIA_BRIDGE_PORT,
    paired: false,
    pairingCode: otzariaBridgePin,
  };
});

ipcMain.handle('ktav:checkForUpdates', async () => fetchLatestRelease(app));

ipcMain.handle('ktav:downloadUpdate', async (event) => {
  return downloadUpdate({ app, sender: event.sender });
});

ipcMain.handle('ktav:cancelUpdateDownload', () => cancelUpdateDownload());

ipcMain.handle('ktav:checkUpdateInstallSafety', () => ({
  canInstall: windows.size === 1,
  reason: windows.size === 1
    ? null
    : 'For safety, close other Ktav windows before installing an update.',
}));

ipcMain.handle('ktav:installUpdate', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || !windows.has(win)) {
    throw new Error('The Ktav window requesting the update is no longer available.');
  }
  if (windows.size !== 1) {
    throw new Error('For safety, close other Ktav windows before installing an update.');
  }
  // The renderer has already saved and read-verified its live workspace and
  // recovery journal. Do not repeat an asynchronous close save after starting
  // the installer; that could race with the NSIS file replacement.
  preverifiedClose.add(win);
  try {
    return await installDownloadedUpdate({ app });
  } catch (error) {
    preverifiedClose.delete(win);
    throw error;
  }
});

ipcMain.on('ktav:getAppVersion', (event) => {
  event.returnValue = app.getVersion();
});

ipcMain.on('ktav:confirmCloseReady', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) ipcMain.emit(`ktav:closeReady:${win.id}`);
});
