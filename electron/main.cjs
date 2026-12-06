'use strict';

const { app, BrowserWindow, dialog, ipcMain, nativeTheme, session, shell } = require('electron');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');

const ALLOWED_EXTENSIONS = new Set(['docx', 'ktav', 'html', 'htm', 'txt']);
const MAX_BACKUPS = 40;
const MAX_PAYLOAD_BYTES = 100 * 1024 * 1024; // 100 MB safety guard

const windows = new Set();
const closingConfirmed = new WeakSet();
const readyWindows = new WeakSet();
const registeredWindows = new WeakSet();
const pendingOpenFiles = new WeakMap();
let startupOpenFiles = [];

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
async function atomicWriteFile(targetPath, data) {
  const dir = path.dirname(targetPath);
  await fsp.mkdir(dir, { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  await fsp.writeFile(tmpPath, data);
  await fsp.rename(tmpPath, targetPath);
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

function createWindow(openFilePath = null) {
  // Packaged builds carry the generated Windows ICO in process.resourcesPath.
  // Keep the bundled JPG as a development/fallback icon.
  let iconPath = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.join(__dirname, '..', 'build', 'icon.ico');
  if (!fs.existsSync(iconPath)) {
    iconPath = path.join(
      __dirname,
      '..',
      'dist',
      'src',
      'assets',
      'images',
      'ktav_app_icon_1796585635824.jpg'
    );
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
  if (openFilePath) enqueueOpenFile(win, openFilePath);
  if (startupOpenFiles.length) {
    startupOpenFiles.forEach((filePath) => enqueueOpenFile(win, filePath));
    startupOpenFiles = [];
  }

  win.once('ready-to-show', () => {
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
    if (!url.startsWith('file://') && !url.startsWith('http://localhost:3000')) {
      event.preventDefault();
    }
  });

  // Graceful shutdown handshake to flush workspace & mark recovery journal clean
  win.on('close', (event) => {
    if (closingConfirmed.has(win) || win.webContents.isDestroyed()) {
      return;
    }
    event.preventDefault();
    const timer = setTimeout(() => {
      closingConfirmed.add(win);
      if (!win.isDestroyed()) win.close();
    }, 2500);
    ipcMain.once(`ktav:closeReady:${win.id}`, () => {
      clearTimeout(timer);
      closingConfirmed.add(win);
      if (!win.isDestroyed()) win.close();
    });
    win.webContents.send('ktav:beforeClose');
  });

  win.on('closed', () => {
    windows.delete(win);
  });

  const devUrl = process.env.KTAV_DEV_URL;
  if (devUrl && /^http:\/\/localhost:\d+/.test(devUrl)) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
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

  app.whenReady().then(() => {
    // Offline-first Content Security Policy — blocks remote scripts & requests
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [
            "default-src 'self' data: blob:; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none';",
          ],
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
    createWindow(initialArg || null);
  });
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

ipcMain.on('ktav:openExternalFileReady', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return;
  registeredWindows.add(win);
  flushPendingOpenFiles(win);
});

/* ══ VALIDATED IPC HANDLERS ══ */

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
  if (!ALLOWED_EXTENSIONS.has(format)) throw new Error('Unsupported export format');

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

ipcMain.handle('ktav:newWindow', async () => {
  createWindow();
});

ipcMain.handle('ktav:getSystemTheme', () =>
  nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
);

ipcMain.on('ktav:confirmCloseReady', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) ipcMain.emit(`ktav:closeReady:${win.id}`);
});
