'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('suiteAPI', {
  exportActivation: consent => ipcRenderer.invoke('suite:export-activation',consent),
  importActivation: consent => ipcRenderer.invoke('suite:import-activation',consent),
  onActivationRequired: callback => { if(typeof callback!=='function')return ()=>{};const listener=()=>callback();ipcRenderer.on('suite:activation-required',listener);return ()=>ipcRenderer.removeListener('suite:activation-required',listener); },
  refresh: () => ipcRenderer.invoke('suite:refresh'),
  getState: () => ipcRenderer.invoke('suite:get-state'),
  launchApp: (appId) => ipcRenderer.invoke('suite:launch-app', appId),
  openFile: (appId) => ipcRenderer.invoke('suite:open-file', appId),
  locateApp: (appId) => ipcRenderer.invoke('suite:locate-app', appId),
  forgetApp: (appId) => ipcRenderer.invoke('suite:forget-app', appId),
  setTheme: (theme) => ipcRenderer.invoke('suite:set-theme', theme),
  setLanguage: (language) => ipcRenderer.invoke('suite:set-language', language),
  onStateChanged: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('suite:state-changed', listener);
    return () => ipcRenderer.removeListener('suite:state-changed', listener);
  },
});
