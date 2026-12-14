'use strict';

const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawn } = require('node:child_process');
const smokeTest = process.argv.includes('--smoke-test');
const smokeLog = path.join(require('node:os').tmpdir(), 'SeferSuite-Smoke-Startup-' + process.pid + '.log');
function smokeTrace(message) { if (smokeTest) { try { fs.appendFileSync(smokeLog, new Date().toISOString() + ' ' + message + '\n'); } catch {} } }
if (smokeTest) {
  smokeTrace('bootstrap');
  process.on('uncaughtException', error => { smokeTrace(error.stack || String(error)); app.exit(1); });
  setTimeout(() => { smokeTrace('startup or renderer did not finish within 60 seconds'); app.exit(1); }, 60000);
}

const { SettingsStore } = require('./settings.cjs');
const { validateDocument, launchApplication, parseSuiteRequest } = require('./handoff.cjs');
const { discoverInstallations } = require('./discovery.cjs');
const { message } = require('./messages.cjs');
const { LicenseManager, readSmall } = require('./licensing.cjs');
const licensePolicy = require('./license-policy.json');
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
const store = new SettingsStore(path.join(app.getPath('userData'), 'suite-config.json'));
let config = store.snapshot();
let licensing;
let discovered = {};
let isReady = false;
const pendingRequests = [];
function configPath() { return store.file; }
function tr(key,values) { return message(config.language,key,values); }
function registerHandler(channel,handler) {
  ipcMain.handle(channel,async (...args) => {
    try { return await handler(...args); } catch(error) {
      if (config.language === 'he') throw new Error(tr('error'));
      throw error;
    }
  });
}
async function loadConfig() { config = await store.load(); }
async function updateConfig(change) { config = await store.update(change); }
async function refreshDiscovery() {
  discovered = await discoverInstallations(path.join(path.dirname(process.execPath), 'suite-installation.json'));
}

function getState() {
  const apps = buildAppState(config.appPaths, process.env, fs, discovered);
  return {
    suiteVersion: app.getVersion(),
    schemaVersion: 1,
    theme: config.theme,
    language: config.language,
    license: licensing.snapshot(),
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
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents || event.senderFrame !== mainWindow.webContents.mainFrame) {
    throw new Error('This request is not available from this window.');
  }
}

function focusWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createWindow(showOnReady = true) {
  mainWindow = new BrowserWindow({
    width: 1260,
    height: 840,
    minWidth: 860,
    minHeight: 620,
    show: false,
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
    if (!smokeTest && showOnReady) {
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
        smokeTrace('renderer loaded');
        const result = await mainWindow.webContents.executeJavaScript(`(async () => {
          const state = await window.suiteAPI.getState();
          await new Promise((resolve) => setTimeout(resolve, 80));
          const initialTitle = document.title;
          const waitFor = async (condition) => {
            const until=Date.now()+5000;
            while (!condition()) { if(Date.now()>until) throw new Error('UI condition timed out'); await new Promise(resolve=>setTimeout(resolve,20)); }
          };
          document.getElementById('language-toggle').click();
          await waitFor(()=>document.documentElement.dir==='rtl');
          const sidebar=document.querySelector('.sidebar').getBoundingClientRect();
          const content=document.querySelector('.main-content').getBoundingClientRect();
          if(sidebar.left < content.right - 1) throw new Error('Hebrew sidebar must be on the right');
          if(!document.getElementById('refresh-apps').textContent.includes('רענון')) throw new Error('Missing Hebrew refresh label');
          document.getElementById('theme-toggle').click();
          await waitFor(()=>document.documentElement.dataset.theme==='dark');
          document.querySelector('[data-view="settings"]').click();
          if(!document.getElementById('view-settings').classList.contains('active')) throw new Error('Settings navigation failed');
          document.getElementById('language-toggle').click();
          await waitFor(()=>document.documentElement.dir==='ltr');
          document.querySelector('[data-view="home"]').click();
          return {
            title: initialTitle,
            rtlChecked: true,
            languageRoundTrip: true,
            darkThemeChecked: true,
            hasBridge: Boolean(window.suiteAPI),
            appCount: state.apps.length,
            installedCount: state.installedCount,
            viewsPresent: ['home', 'apps', 'updates', 'license', 'settings'].every((id) => Boolean(document.getElementById('view-' + id))),
            appCards: document.querySelectorAll('#home-app-grid .app-card').length
          };
        })()`);
        if (result.title !== 'Sefer Suite' || !result.hasBridge || result.appCount !== 3 || !result.viewsPresent || result.appCards !== 3) {
          throw new Error('Unexpected launcher state: ' + JSON.stringify(result));
        }
        if (process.argv.includes('--smoke-test-all-apps') && result.installedCount !== 3) throw new Error('Installed Suite did not detect all three applications.');
        smokeTrace('packaged UI passed');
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

registerHandler('suite:get-state', (event) => {
  assertTrustedSender(event);
  return getState();
});

registerHandler('suite:locate-app', async (event, appId) => {
  assertTrustedSender(event);
  if (!isKnownAppId(appId)) throw new Error('Unknown application.');
  const definition = APP_DEFINITIONS.find((item) => item.id === appId);
  const result = await dialog.showOpenDialog(mainWindow, {
    title: tr('locate',{app:definition.name}),
    buttonLabel: tr('use'),
    properties: ['openFile'],
    filters: [{ name: tr('apps'), extensions: ['exe'] }],
  });
  if (result.canceled || !result.filePaths[0]) return getState();

  const selected = result.filePaths[0];
  if (!isExecutableFile(selected)) {
    throw new Error(tr('invalid'));
  }

  const confirmation = await dialog.showMessageBox(mainWindow, {
    type: 'question',
    title: tr('confirm',{app:definition.name}),
    message: tr('confirm',{app:definition.name}),
    detail: tr('detail',{path:selected}),
    buttons: [tr('use'),tr('cancel')],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });
  if (confirmation.response !== 0) return getState();

  await updateConfig(next => { next.appPaths[appId] = selected; });
  broadcastState();
  return getState();
});

registerHandler('suite:forget-app', async (event, appId) => {
  assertTrustedSender(event);
  if (!isKnownAppId(appId)) throw new Error('Unknown application.');
  await updateConfig(next => { delete next.appPaths[appId]; });
  broadcastState();
  return getState();
});

registerHandler('suite:set-theme', async (event, theme) => {
  assertTrustedSender(event);
  if (theme !== 'light' && theme !== 'dark') throw new Error('Unsupported appearance setting.');
  await updateConfig(next => { next.theme = theme; });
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

registerHandler('suite:set-language', async (event, language) => {
  assertTrustedSender(event);
  if (language !== 'en' && language !== 'he') throw new Error('Unsupported language setting.');
  await updateConfig(next => { next.language = language; });
  broadcastState();
  return getState();
});

registerHandler('suite:open-file', async (event, appId) => {
  assertTrustedSender(event);
  if (!licensing.permitted()) return {activationRequired:true};
  const supported = {
    ktav: {
      name: tr('documents'),
      extensions: ['ktav', 'docx', 'html', 'htm', 'txt'],
    },
    'otzar-seforim': {
      name: tr('pdfs'),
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
    title: tr(appId === 'ktav' ? 'document' : 'pdf'),
    buttonLabel: tr('open'),
    properties: ['openFile'],
    filters: [{ name: filter.name, extensions: filter.extensions }],
  });
  if (result.canceled || !result.filePaths[0]) return { cancelled: true };

  const filePath = result.filePaths[0];
  validateDocument(appId, filePath);
  await launchApplication(appId, appState.executablePath, [filePath], spawn);
  return { opened: true, appId };
});

registerHandler('suite:launch-app', async (event, appId) => {
  assertTrustedSender(event);
  if (!licensing.permitted()) return {activationRequired:true};
  if (!isKnownAppId(appId)) throw new Error('Unknown application.');
  const appState = getState().apps.find((item) => item.id === appId);
  if (!appState || !appState.executablePath || !isExecutableFile(appState.executablePath)) {
    throw new Error(`${appState?.name || 'This application'} is not connected yet. Use Locate to select its installed application.`);
  }
  await launchApplication(appId, appState.executablePath, [], spawn);
  return { launched: true, appId };
});

function showHome(activationRequired = false) {
  if (!mainWindow || mainWindow.isDestroyed()) createWindow();
  const show = () => { focusWindow(); if (activationRequired) mainWindow.webContents.send('suite:activation-required'); };
  if (mainWindow.webContents.isLoading()) mainWindow.webContents.once('did-finish-load', show);
  else show();
}
async function handleSuiteRequest(argv) {
  const requests = argv.map(parseSuiteRequest).filter(Boolean);
  if (!isReady) { pendingRequests.push(...(requests.length ? requests : [{action:'home'}]).slice(0, Math.max(0, 10 - pendingRequests.length))); return; }
  if (!requests.length) { showHome(); return; }
  for (const request of requests) {
    if (request.action !== 'launch') { showHome(); continue; }
    if (!licensing.permitted()) { showHome(true); continue; }
    try {
      const target = getState().apps.find(item => item.id === request.appId);
      await launchApplication(request.appId, target?.executablePath, [], spawn);
    } catch (error) {
      showHome();
      await dialog.showMessageBox(mainWindow, { type: 'error', title: 'Sefer Suite', message: config.language === 'he' ? 'היישום אינו זמין. ניתן לאתר אותו במסך היישומים.' : 'This application is unavailable. Connect it in Applications.', detail: error.message });
    }
  }
}
registerHandler('suite:export-activation', async (event, consent) => {
  assertTrustedSender(event);
  if (consent !== true) throw new Error('Confirm computer binding before exporting a request.');
  const chosen=await dialog.showOpenDialog(mainWindow,{title:config.language==='he'?'בחירת קובץ הרכישה מהמשווק':'Select the purchase file from your dealer',properties:['openFile'],filters:[{name:'Sefer Suite purchase',extensions:['json']}]});
  if(chosen.canceled || !chosen.filePaths[0])return {cancelled:true};
  const request=await licensing.request(await readSmall(chosen.filePaths[0]),consent);
  const output=await dialog.showSaveDialog(mainWindow,{title:config.language==='he'?'שמירת בקשת הפעלה':'Save activation request',defaultPath:'SeferSuite.sefer-request.json',filters:[{name:'Sefer Suite activation request',extensions:['json']}]});
  if(output.canceled||!output.filePath)return {cancelled:true};
  await fsp.writeFile(output.filePath,JSON.stringify(request,null,2)+'\n',{encoding:'utf8',flag:'wx',mode:0o600});
  return {exported:true};
});
registerHandler('suite:import-activation', async (event,consent) => {
  assertTrustedSender(event);
  if(consent!==true)throw new Error('Confirm computer binding before importing a response.');
  const chosen=await dialog.showOpenDialog(mainWindow,{title:config.language==='he'?'בחירת קובץ ההפעלה':'Select the activation response',properties:['openFile'],filters:[{name:'Sefer Suite activation',extensions:['json']}]});
  if(chosen.canceled||!chosen.filePaths[0])return {cancelled:true};
  await licensing.activate(await readSmall(chosen.filePaths[0]),consent);broadcastState();return {activated:true};
});
registerHandler('suite:refresh', async event => { assertTrustedSender(event); await refreshDiscovery(); broadcastState(); return getState(); });
app.on('second-instance', (_event, argv) => { void handleSuiteRequest(argv); });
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
    smokeTrace('ready');
    await loadConfig();
    smokeTrace('settings loaded');
    licensing = new LicenseManager(app.getPath('userData'), licensePolicy);
    await licensing.load();
    smokeTrace('license loaded');
    await refreshDiscovery();
    smokeTrace('discovery loaded');
    const startupArgs = [...process.argv, ...pendingRequests.splice(0).map(request => request.action === 'home' ? 'sefer-suite://home' : 'sefer-suite://launch?app=' + request.appId)];
    const startupRequests = startupArgs.map(parseSuiteRequest).filter(Boolean);
    const switchingOnly = startupRequests.length > 0 && startupRequests.every(request => request.action === 'launch');
    createWindow(!switchingOnly);
    smokeTrace('window created');
    isReady = true;
    if (startupRequests.length) await handleSuiteRequest(startupArgs);
  }).catch(async (error) => {
    const message = error && error.message ? error.message : String(error);
    if (smokeTest) { smokeTrace(error.stack || message); console.error(message); app.exit(1); return; }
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
