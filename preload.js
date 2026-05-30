const { contextBridge, ipcRenderer } = require('electron');

// Exponer APIs nativas de Electron al contexto de React de forma segura
contextBridge.exposeInMainWorld('electronAPI', {
  getDeviceUuid: () => ipcRenderer.invoke('get-device-uuid')
});
