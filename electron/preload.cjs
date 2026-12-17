'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ktavElectron', {
  isElectron: true,
  platform: process.platform,
  appVersion: ipcRenderer.sendSync('ktav:getAppVersion'),

  checkForUpdates: () => ipcRenderer.invoke('ktav:checkForUpdates'),
  downloadUpdate: () => ipcRenderer.invoke('ktav:downloadUpdate'),
  cancelUpdateDownload: () => ipcRenderer.invoke('ktav:cancelUpdateDownload'),
  checkUpdateInstallSafety: () => ipcRenderer.invoke('ktav:checkUpdateInstallSafety'),
  installUpdate: () => ipcRenderer.invoke('ktav:installUpdate'),
  onUpdateProgress: (cb) => {
    const handler = (_event, progress) => cb(progress);
    ipcRenderer.on('ktav:updateProgress', handler);
    return () => ipcRenderer.removeListener('ktav:updateProgress', handler);
  },
  onUpdateAvailable: (cb) => {
    const handler = (_event, info) => cb(info);
    ipcRenderer.on('ktav:updateAvailable', handler);
    return () => ipcRenderer.removeListener('ktav:updateAvailable', handler);
  },

  loadEnglishDictionary: () => ipcRenderer.invoke('ktav:loadEnglishDictionary'),
  loadHebrewDictionary: () => ipcRenderer.invoke('ktav:loadHebrewDictionary'),
  loadWorkspace: () => ipcRenderer.invoke('ktav:loadWorkspace'),
  saveWorkspace: (data) => ipcRenderer.invoke('ktav:saveWorkspace', data),

  loadBackups: () => ipcRenderer.invoke('ktav:loadBackups'),
  saveBackup: (snapshot) => ipcRenderer.invoke('ktav:saveBackup', snapshot),
  deleteBackup: (id) => ipcRenderer.invoke('ktav:deleteBackup', id),

  readRecovery: () => ipcRenderer.invoke('ktav:readRecovery'),
  writeRecovery: (journal) => ipcRenderer.invoke('ktav:writeRecovery', journal),
  clearRecovery: () => ipcRenderer.invoke('ktav:clearRecovery'),

  openFileDialog: () => ipcRenderer.invoke('ktav:openFileDialog'),
  readFileByPath: (filePath) => ipcRenderer.invoke('ktav:readFileByPath', filePath),
  saveFileDialog: (opts) => ipcRenderer.invoke('ktav:saveFileDialog', opts),

  printDocument: () => ipcRenderer.invoke('ktav:print'),
  printToPdf: (options) => ipcRenderer.invoke('ktav:printToPdf', options),
  openKitveiHakodesh: () => ipcRenderer.invoke('ktav:openKitveiHakodesh'),
  getSystemTheme: () => ipcRenderer.invoke('ktav:getSystemTheme'),
  openSuiteApp: appId => ipcRenderer.invoke('ktav:openSuiteApp',appId),
  openSuiteHome: () => ipcRenderer.invoke('ktav:openSuiteHome'),
  openOtzariaReference: (reference) => ipcRenderer.invoke('ktav:openOtzariaReference', reference),
  getOtzariaBridgeInfo: () => ipcRenderer.invoke('ktav:getOtzariaBridgeInfo'),
  resetOtzariaBridge: () => ipcRenderer.invoke('ktav:resetOtzariaBridge'),
  onOtzariaSelection: (cb) => {
    const handler = (_event, selection) => cb(selection);
    ipcRenderer.on('ktav:otzariaSelection', handler);
    ipcRenderer.send('ktav:otzariaSelectionReady');
    return () => ipcRenderer.removeListener('ktav:otzariaSelection', handler);
  },

  onSystemThemeChange: (cb) => {
    const handler = (_event, theme) => cb(theme);
    ipcRenderer.on('ktav:systemTheme', handler);
    return () => ipcRenderer.removeListener('ktav:systemTheme', handler);
  },

  onOpenExternalFile: (cb) => {
    const handler = (_event, filePath) => cb(filePath);
    ipcRenderer.on('ktav:openExternalFile', handler);
    // Tell the main process the renderer can now receive queued file-association opens.
    ipcRenderer.send('ktav:openExternalFileReady');
    return () => ipcRenderer.removeListener('ktav:openExternalFile', handler);
  },

  onAppBeforeClose: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('ktav:beforeClose', handler);
    return () => ipcRenderer.removeListener('ktav:beforeClose', handler);
  },

  confirmCloseReady: () => ipcRenderer.send('ktav:confirmCloseReady'),
});
