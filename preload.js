const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('winterAPI', {
  getInitialState: () => ipcRenderer.invoke('state:get'),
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
  onAction: (callback) => {
    const handler = (_event, action) => callback(action);
    ipcRenderer.on('app:action', handler);
    return () => ipcRenderer.removeListener('app:action', handler);
  }
});
