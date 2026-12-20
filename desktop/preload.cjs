// Only what the page for the server address needs; the web app itself gets nothing from Node.js.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('plmsDesktop', {
  serverUrl: () => ipcRenderer.invoke('plms:server-url'),
  setServerUrl: (url) => ipcRenderer.invoke('plms:set-server-url', url),
})
