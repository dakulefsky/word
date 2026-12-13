'use strict';

const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawn } = require('node:child_process');
const {
  APP_DEFINITIONS,
  buildAppState,
  isExecutableFile,
  isKnownAppId,
} = require('./registry.cjs');

if (process.platform !== 'win32') {
  // The first release is intentionally Windows-only. Keep the source runnable
  // in development elsewhere so the UI can still be reviewed.
}

app.setName('Sefer Suite');
app.setAppUserModelId('com.dakulefsky.sefersuite');

const smokeTest = process.argv.includes('--smoke-test');
const protocolSmokeTest = process.argv.includes('--protocol-smoke-test');
if (smokeTest || protocolSmokeTest) {
  const smokeDataRoot = path.join(app.getPath('temp'), 'SeferSuite-SmokeTests-' + process.pid);
  app.setPath('userData', smokeDataRoot);
  app.setPath('sessionData', path.join(smokeDataRoot, 'session'));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow = null;
let config = {
  schemaVersion: 1,
  appPaths: {},
  theme: 'light',
  language: 'en',
};

function configPath() {
  return path.join(app.getPath('userData'), 'suite-config.json');
}

async function loadConfig() {
  try {
    const parsed = JSON.parse(await fsp.readFile(configPath(), 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    const appPaths = {};
    if (parsed.appPaths && typeof parsed.appPaths === 'object' && !Array.isArray(parsed.appPaths)) {
      for (const [appId, filePath] of Object.entries(parsed.appPaths)) {
        if (isKnownAppId(appId) && typeof filePath === 'string' && filePath.length <= 2048) {
          appPaths[appId] = filePath;
        }
      }
    }
    config = {
      schemaVersion: 1,
      appPaths,
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      language: parsed.language === 'he' ? 'he' : 'en',
    };
  } catch {
    config = { schemaVersion: 1, appPaths: {}, theme: 'light', language: 'en' };
  }
}

async function saveConfig() {
  const target = configPath();
  await fsp.mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.tmp`;
  try {
    await fsp.writeFile(temporary, JSON.stringify(config, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
    await fsp.rename(temporary, target);
  } finally {
    await fsp.unlink(temporary).catch(() => {});
  }
}

function getState() {
  const apps = buildAppState(config.appPaths);
  return {
    suiteVersion: app.getVersion(),
    schemaVersion: 1,
    theme: config.theme,
    language: config.language,
    apps,
    installedCount: apps.filter((item) => item.installed).length,
    totalCount: apps.length,
    configLocation: configPath(),
  };
}

function broadcastState() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('suite:state-changed', getState());
  }
}

function assertTrustedSender(event) {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
    throw new Error('This request is not available from this window.');
  }
}

function startDetachedApplication(executable, args, appName) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const child = spawn(executable, args, {
      cwd: path.win32.dirname(executable),
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.once('error', (error) => {
      if (settled) return;
      settled = true;
      reject(new Error(`Windows could not start ${appName}: ${error.message}`));
    });
    child.once('spawn', () => {
      if (settled) return;
      settled = true;
      child.unref();
      resolve();
    });
  });
}

function focusWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1260,
    height: 840,
    minWidth: 980,
    minHeight: 680,
    show: !smokeTest,
    title: 'Sefer Suite',
    backgroundColor: config.theme === 'dark' ? '#141820' : '#F2F3F5',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: config.theme === 'dark' ? '#17202D' : '#172F50',
      symbolColor: '#FFFFFF',
      height: 48,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.removeMenu();
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const trustedPageUrl = pathToFileURL(path.join(__dirname, 'index.html')).href;
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== trustedPageUrl) event.preventDefault();
  });
  mainWindow.once('ready-to-show', () => {
    if (!smokeTest) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  if (smokeTest) {
    const timeout = setTimeout(() => {
      console.error('Suite Home smoke test timed out while loading the renderer.');
      app.exit(1);
    }, 30_000);
    mainWindow.webContents.once('did-finish-load', async () => {
      try {
        const result = await mainWindow.webContents.executeJavaScript(`(async () => {
          const state = await window.suiteAPI.getState();
          await new Promise((resolve) => setTimeout(resolve, 80));
          return {
            title: document.title,
            hasBridge: Boolean(window.suiteAPI),
            appCount: state.apps.length,
            viewsPresent: ['home', 'apps', 'updates', 'license', 'settings'].every((id) => Boolean(document.getElementById('view-' + id))),
            appCards: document.querySelectorAll('#home-app-grid .app-card').length
          };
        })()`);
        if (result.title !== 'Sefer Suite' || !result.hasBridge || result.appCount !== 3 || !result.viewsPresent || result.appCards !== 3) {
          throw new Error('Unexpected launcher state: ' + JSON.stringify(result));
        }
        console.log('Sefer Suite packaged smoke test passed: ' + JSON.stringify(result));
        clearTimeout(timeout);
        app.exit(0);
      } catch (error) {
        console.error('Sefer Suite packaged smoke test failed:', error && error.stack ? error.stack : String(error));
        clearTimeout(timeout);
        app.exit(1);
      }
    });
    mainWindow.webContents.once('render-process-gone', (_event, details) => {
      console.error('Suite Home renderer exited during smoke test:', details.reason);
      clearTimeout(timeout);
      app.exit(1);
    });
  }
  mainWindow.loadFile(path.join(__dirname, 'index.html'));

}

ipcMain.handle('suite:get-state', (event) => {
  assertTrustedSender(event);
  return getState();
});

ipcMain.handle('suite:locate-app', async (event, appId) => {
  assertTrustedSender(event);
  if (!isKnownAppId(appId)) throw new Error('Unknown application.');
  const definition = APP_DEFINITIONS.find((item) => item.id === appId);
  const result = await dialog.showOpenDialog(mainWindow, {
    title: `Locate ${definition.name}`,
    buttonLabel: 'Use this application',
    properties: ['openFile'],
    filters: [{ name: 'Windows applications', extensions: ['exe'] }],
  });
  if (result.canceled || !result.filePaths[0]) return getState();

  const selected = result.filePaths[0];
  if (!isExecutableFile(selected)) {
    throw new Error('Please select an installed Windows application (.exe), not an installer or shortcut.');
  }

  const confirmation = await dialog.showMessageBox(mainWindow, {
    type: 'question',
    title: `Use ${definition.name}?`,
    message: `Use this application for ${definition.name}?`,
    detail: `${selected}\n\nChoose the installed application itself, not its setup file. You can change this later in Applications.`,
    buttons: ['Use this application', 'Cancel'],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });
  if (confirmation.response !== 0) return getState();

  config.appPaths[appId] = selected;
  await saveConfig();
  broadcastState();
  return getState();
});

ipcMain.handle('suite:forget-app', async (event, appId) => {
  assertTrustedSender(event);
  if (!isKnownAppId(appId)) throw new Error('Unknown application.');
  delete config.appPaths[appId];
  await saveConfig();
  broadcastState();
  return getState();
});

ipcMain.handle('suite:set-theme', async (event, theme) => {
  assertTrustedSender(event);
  if (theme !== 'light' && theme !== 'dark') throw new Error('Unsupported appearance setting.');
  config.theme = theme;
  await saveConfig();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setBackgroundColor(theme === 'dark' ? '#141820' : '#F2F3F5');
    // Keep the native caption buttons coordinated with the content theme.
    mainWindow.setTitleBarOverlay({
      color: theme === 'dark' ? '#17202D' : '#172F50',
      symbolColor: '#FFFFFF',
      height: 48,
    });
  }
  broadcastState();
  return getState();
});

ipcMain.handle('suite:set-language', async (event, language) => {
  assertTrustedSender(event);
  if (language !== 'en' && language !== 'he') throw new Error('Unsupported language setting.');
  config.language = language;
  await saveConfig();
  broadcastState();
  return getState();
});

ipcMain.handle('suite:open-file', async (event, appId) => {
  assertTrustedSender(event);
  const supported = {
    ktav: {
      name: 'Ktav documents',
      extensions: ['ktav', 'docx', 'html', 'htm', 'txt'],
    },
    'otzar-seforim': {
      name: 'PDF seforim',
      extensions: ['pdf'],
    },
  };
  const filter = supported[appId];
  if (!filter) throw new Error('This application does not support Suite file handoff yet.');

  const appState = getState().apps.find((item) => item.id === appId);
  if (!appState || !appState.executablePath || !isExecutableFile(appState.executablePath)) {
    throw new Error(`${appState?.name || 'This application'} is not connected yet. Use Locate to select its installed application.`);
  }

  const result = await dialog.showOpenDialog(mainWindow, {
    title: appId === 'ktav' ? 'Open a document in Ktav' : 'Open a sefer PDF',
    buttonLabel: 'Open',
    properties: ['openFile'],
    filters: [{ name: filter.name, extensions: filter.extensions }],
  });
  if (result.canceled || !result.filePaths[0]) return { cancelled: true };

  const filePath = result.filePaths[0];
  const extension = path.win32.extname(filePath).slice(1).toLowerCase();
  let fileIsValid = false;
  try {
    fileIsValid = fs.statSync(filePath).isFile();
  } catch {
    fileIsValid = false;
  }
  if (!fileIsValid || !filter.extensions.includes(extension)) {
    throw new Error('Please choose a supported document file.');
  }

  await startDetachedApplication(appState.executablePath, [filePath], appState.name);
  return { opened: true, appId };
});

ipcMain.handle('suite:launch-app', async (event, appId) => {
  assertTrustedSender(event);
  if (!isKnownAppId(appId)) throw new Error('Unknown application.');
  const appState = getState().apps.find((item) => item.id === appId);
  if (!appState || !appState.executablePath || !isExecutableFile(appState.executablePath)) {
    throw new Error(`${appState?.name || 'This application'} is not connected yet. Use Locate to select its installed application.`);
  }
  await startDetachedApplication(appState.executablePath, [], appState.name);
  return { launched: true, appId };
});

app.on('second-instance', () => focusWindow());
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
  else focusWindow();
});
app.on('window-all-closed', () => {
  app.quit();
});

if (gotLock) {
  app.whenReady().then(async () => {
    if (process.platform === 'win32' && app.isPackaged) {
      app.setAsDefaultProtocolClient('sefer-suite');
    }
    if (protocolSmokeTest) {
      const registered = app.isDefaultProtocolClient('sefer-suite');
      if (!registered) {
        console.error('The sefer-suite protocol was not registered for this Windows user.');
        app.exit(1);
        return;
      }
      console.log('The sefer-suite protocol is registered for this Windows user.');
      app.exit(0);
      return;
    }
    await loadConfig();
    createWindow();
  }).catch(async (error) => {
    const message = error && error.message ? error.message : String(error);
    await dialog.showMessageBox({
      type: 'error',
      title: 'Sefer Suite could not start',
      message: 'The Suite Home window could not be opened.',
      detail: message,
      buttons: ['Close'],
    });
    app.quit();
  });
}
