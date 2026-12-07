const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("studio", {
  save: (bytes, format, name) =>
    ipcRenderer.invoke("save-image", { bytes, format, name }),
  copy: (bytes) => ipcRenderer.invoke("copy-image", bytes),
});
