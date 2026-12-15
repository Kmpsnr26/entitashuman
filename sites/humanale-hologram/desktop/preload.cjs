const { contextBridge, ipcRenderer } = require('electron');

// Expose only the two window controls needed by the frameless widget.
contextBridge.exposeInMainWorld('humanALEWindow', Object.freeze({
  minimize: () => ipcRenderer.send('humanale:window:minimize'),
  close: () => ipcRenderer.send('humanale:window:close')
}));
