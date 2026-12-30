const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('winterAPI', {
  getInitialState: () => ipcRenderer.invoke('state:get'),
  getTrackedWindows: () => ipcRenderer.invoke('windows:get'),
  setInteractive: (interactive) => ipcRenderer.send('overlay:set-interactive', Boolean(interactive)),
  notifyCelebrationState: (active) => ipcRenderer.send('celebration:state', Boolean(active)),
  saveLayout: (patch) => ipcRenderer.send('layout:save', patch),
  openSnowmanMenu: (info) => ipcRenderer.send('snowman:context-menu', info),
  onStateChange: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('state:update', handler);
    return () => ipcRenderer.removeListener('state:update', handler);
  },
  onMetricsChange: (callback) => {
    const handler = (_event, metrics) => callback(metrics);
    ipcRenderer.on('display:metrics', handler);
    return () => ipcRenderer.removeListener('display:metrics', handler);
  },
  onWindowsUpdate: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('windows:update', handler);
    return () => ipcRenderer.removeListener('windows:update', handler);
  },
  onAction: (callback) => {
    const handler = (_event, action) => callback(action);
    ipcRenderer.on('app:action', handler);
    return () => ipcRenderer.removeListener('app:action', handler);
  }
});
