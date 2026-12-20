// PLMS desktop application (NFR-24: "the same client should also be packaged as a desktop application with
// Electron"). It shows the same progressive web application as the browser (NFR-31: one client code base), from the
// PLMS server whose address is set in the app; the local copy of the library and offline work come from the web app.
const { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } = require('electron')
const path = require('node:path')
const { serverUrl, saveServerUrl } = require('./settings.cjs')

// a separate data folder (sessions, local copy of the library) – used by the automatic tests
if (process.env.PLMS_USER_DATA) app.setPath('userData', process.env.PLMS_USER_DATA)

let win = null
const userData = () => app.getPath('userData')

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 360,
    title: 'PLMS',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#f5f7fa',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  win.once('ready-to-show', () => win.show())

  // links to other sites (e.g. the source of online details, FR-26) open in the browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(serverUrl(userData())) && !url.startsWith('file:')) {
      event.preventDefault()
      void shell.openExternal(url)
    }
  })
  // the server cannot be reached and the app was never opened from it: a page to check or change the address
  win.webContents.on('did-fail-load', (_e, code, description, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return // -3: navigation replaced
    void win.loadFile(path.join(__dirname, 'unreachable.html'), {
      query: { url: serverUrl(userData()), error: description },
    })
  })
  void win.loadURL(serverUrl(userData()))
}

/** Only the camera (barcodes, NFR-21) and notifications (FR-53), and only for the PLMS server. */
function permissions() {
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const own = (details.requestingUrl ?? wc.getURL()).startsWith(serverUrl(userData()))
    callback(own && ['media', 'notifications', 'clipboard-sanitized-write'].includes(permission))
  })
}

function menu() {
  const template = [
    {
      label: 'PLMS',
      submenu: [
        { label: 'Server address…', click: () => void win?.loadFile(path.join(__dirname, 'unreachable.html'), { query: { url: serverUrl(userData()), change: '1' } }) },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [{ role: 'reload' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'About PLMS',
          click: () =>
            void dialog.showMessageBox(win, {
              type: 'info',
              title: 'About PLMS',
              message: `PLMS – Personal Library Management System ${app.getVersion()}`,
              detail: `Coastline Software, CSE 443 (GTU), 2026.\nServer: ${serverUrl(userData())}`,
            }),
        },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

ipcMain.handle('plms:server-url', () => serverUrl(userData()))
ipcMain.handle('plms:set-server-url', (_e, value) => {
  const url = saveServerUrl(userData(), value)
  if (url) void win?.loadURL(url)
  return url
})

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })
  void app.whenReady().then(() => {
    permissions()
    menu()
    createWindow()
    app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow())
  })
  app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit())
}
