const { app, BrowserWindow, ipcMain, screen, shell } = require('electron');
const path = require('node:path');

let mainWindow = null;

ipcMain.on('humanale:window:minimize', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win && !win.isDestroyed()) win.minimize();
});

ipcMain.on('humanale:window:close', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win && !win.isDestroyed()) win.close();
});

function getWidgetBounds() {
  const area = screen.getPrimaryDisplay().workArea;
  const width = Math.min(520, Math.max(320, area.width - 28));
  const height = Math.min(860, Math.max(560, area.height - 28));
  return {
    width,
    height,
    x: Math.max(area.x + 8, area.x + area.width - width - 18),
    y: Math.max(area.y + 8, area.y + 18)
  };
}

function createWindow() {
  const platform = process.platform;
  const bounds = getWidgetBounds();

  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: 320,
    minHeight: 560,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    minimizable: true,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: false,
    hasShadow: true,
    backgroundColor: '#00000000',
    ...(platform === 'win32' ? { backgroundMaterial: 'acrylic' } : {}),
    ...(platform === 'darwin' ? { vibrancy: 'hud', visualEffectState: 'active' } : {}),
    title: 'HumanALE Face Widget',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webgl: true,
      backgroundThrottling: false
    }
  });

  // Acrylic system backdrop is available on Windows 11 22H2 and newer.
  // Older Windows versions retain the translucent CSS-glass fallback.
  if (platform === 'win32' && typeof mainWindow.setBackgroundMaterial === 'function') {
    try { mainWindow.setBackgroundMaterial('acrylic'); } catch { /* CSS fallback remains */ }
  }
  mainWindow.setAlwaysOnTop(true, 'floating');
  mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow.webContents.getURL()) event.preventDefault();
  });

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.show();
    mainWindow.focus();
  });
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
