// Electron main process: one small window, a tray icon, and the local database.

const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, dialog, shell, Notification, globalShortcut, screen, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const { openDatabase, localDay } = require('./db');
const { readWorkbookFile } = require('./importer');
const { FocusTimer } = require('./timer');

let win = null;
let tray = null;
let db = null;
let quitting = false;

// Broadcast to every open window (the main window, and later the strip).
function broadcast(channel, payload) {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel, payload);
}

const timer = new FocusTimer({
  onChange: (t) => {
    broadcast('timer', t);
    if (tray) tray.setToolTip(t && !t.finished ? `Task Tracker · ${t.title} · ${Math.ceil(t.remainingMs / 60000)} min left` : 'Task Tracker');
  },
  onFinish: (t) => {
    if (Notification.isSupported()) {
      const n = new Notification({ title: '10 minutes done. That counts.', body: `${t.title}: keep going or stop here, either way it's a win.`, icon: ICON, silent: false });
      n.on('click', () => { if (win) { win.show(); win.focus(); } });
      n.show();
    }
    if (win && !win.isFocused()) win.flashFrame(true);
  },
});

const ICON = path.join(__dirname, '..', '..', 'build', 'icon.png');
const TRAY_ICON = path.join(__dirname, '..', '..', 'build', 'tray.png');
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

function readSettings() {
  try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { return {}; }
}
function writeSettings(patch) {
  const next = { ...readSettings(), ...patch };
  try { fs.writeFileSync(settingsFile(), JSON.stringify(next, null, 2)); } catch { /* not fatal */ }
  return next;
}

function wasmPath() {
  // In a packaged app the .wasm is unpacked next to app.asar.
  const p = require.resolve('sql.js/dist/sql-wasm.wasm');
  return p.replace('app.asar', 'app.asar.unpacked');
}

function createWindow() {
  const s = readSettings();
  const b = s.bounds || {};
  win = new BrowserWindow({
    width: b.width || 420,
    height: b.height || 720,
    x: b.x, y: b.y,
    minWidth: 340,
    minHeight: 420,
    alwaysOnTop: !!s.alwaysOnTop,
    title: 'Task Tracker',
    icon: ICON,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#16171d' : '#f8f1e1',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());

  const saveBounds = () => { if (!win.isMinimized()) writeSettings({ bounds: win.getBounds() }); };
  win.on('resized', saveBounds);
  win.on('moved', saveBounds);

  // Closing hides to the tray, so the tracker stays one click away.
  win.on('close', (e) => {
    if (!quitting && readSettings().closeToTray !== false) { e.preventDefault(); win.hide(); }
  });

  // Open external links in the browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // Re-render when the window comes back (days may have rolled over).
  win.on('show', () => win.webContents.send('refresh'));
  win.on('focus', () => { win.webContents.send('refresh'); win.flashFrame(false); });
}

function toggleWindow() {
  if (!win) return;
  if (win.isVisible() && win.isFocused()) win.hide();
  else { win.show(); win.focus(); }
}

/* ---------- quick capture: a one-line box from anywhere ---------- */

let captureWin = null;
let captureKey = null;
const CAPTURE_KEYS = ['CommandOrControl+Shift+Space', 'CommandOrControl+Alt+Space', 'CommandOrControl+Alt+N'];

function showCapture() {
  if (!captureWin || captureWin.isDestroyed()) {
    captureWin = new BrowserWindow({
      width: 560, height: 132, frame: false, resizable: false, movable: true, skipTaskbar: true,
      alwaysOnTop: true, show: false, transparent: true, backgroundColor: '#00000000', title: 'Quick capture',
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    captureWin.setAlwaysOnTop(true, 'pop-up-menu');
    captureWin.loadFile(path.join(__dirname, '..', 'renderer', 'capture.html'));
    captureWin.on('blur', () => captureWin.hide());
  }
  // Open on the screen the mouse is on, a little above centre.
  const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const [w, h] = captureWin.getSize();
  captureWin.setPosition(Math.round(workArea.x + (workArea.width - w) / 2), Math.round(workArea.y + workArea.height * 0.22 - h / 2));
  const reveal = () => { captureWin.show(); captureWin.focus(); captureWin.webContents.send('capture:open'); };
  if (captureWin.webContents.isLoading()) captureWin.webContents.once('did-finish-load', reveal); else reveal();
}

function registerCaptureKey() {
  const wanted = readSettings().captureShortcut;
  for (const key of [wanted, ...CAPTURE_KEYS].filter(Boolean)) {
    try { if (globalShortcut.register(key, showCapture)) { captureKey = key; return key; } } catch { /* invalid accelerator */ }
  }
  return null;
}
const keyLabel = (k) => (k || '').replace('CommandOrControl', 'Ctrl').replace(/\+/g, ' + ');

/* ---------- the strip: one slim always-on-top bar with the next pick ---------- */

let stripWin = null;

function createStrip() {
  if (stripWin && !stripWin.isDestroyed()) return stripWin;
  const { workArea } = screen.getPrimaryDisplay();
  const saved = readSettings().stripBounds;
  const W = 380, H = 46;
  stripWin = new BrowserWindow({
    width: W, height: H,
    x: saved ? saved.x : workArea.x + workArea.width - W - 16,
    y: saved ? saved.y : workArea.y + 12,
    frame: false, resizable: false, skipTaskbar: true, alwaysOnTop: true, transparent: true,
    backgroundColor: '#00000000', focusable: true, show: false, title: 'Next up',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  // Above normal windows and most full-screen apps, so it can't get buried.
  stripWin.setAlwaysOnTop(true, 'screen-saver');
  stripWin.setVisibleOnAllWorkspaces(true);
  stripWin.loadFile(path.join(__dirname, '..', 'renderer', 'strip.html'));
  stripWin.once('ready-to-show', () => stripWin.showInactive());
  stripWin.on('moved', () => writeSettings({ stripBounds: stripWin.getBounds() }));
  stripWin.on('closed', () => { stripWin = null; });
  return stripWin;
}

function setStrip(on) {
  writeSettings({ strip: on });
  if (on) createStrip();
  else if (stripWin) stripWin.close();
}

function createTray() {
  const img = nativeImage.createFromPath(TRAY_ICON).resize({ width: 16, height: 16, quality: 'best' });
  tray = new Tray(img);
  tray.setToolTip('Task Tracker');
  const build = () => Menu.buildFromTemplate([
    { label: 'Show / hide', click: toggleWindow },
    { label: captureKey ? `Quick capture    ${keyLabel(captureKey)}` : 'Quick capture', click: showCapture },
    { label: 'Show next-up strip', type: 'checkbox', checked: readSettings().strip !== false, click: (m) => setStrip(m.checked) },
    { label: 'Keep on top', type: 'checkbox', checked: !!readSettings().alwaysOnTop,
      click: (m) => { writeSettings({ alwaysOnTop: m.checked }); win.setAlwaysOnTop(m.checked); win.webContents.send('refresh'); } },
    { label: 'Start with Windows', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin,
      click: (m) => app.setLoginItemSettings({ openAtLogin: m.checked }) },
    { type: 'separator' },
    { label: 'Open data folder', click: () => shell.openPath(app.getPath('userData')) },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]);
  tray.setContextMenu(build());
  tray.on('click', toggleWindow);
  tray.on('right-click', () => tray.setContextMenu(build()));
}

// IPC: every database call from the window goes through here.
function registerIpc() {
  // After any change, tell the other windows (the strip, the main window) to refresh.
  const READS = new Set(['db:snapshot', 'db:lifeSnapshot', 'db:touchesFor', 'app:settings', 'timer:get', 'capture:key', 'strip:openMain', 'capture:show', 'capture:close', 'strip:hide']);
  const handle = (name, fn) => ipcMain.handle(name, async (e, ...args) => {
    const res = await fn(...args);
    if (!READS.has(name)) {
      for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed() && w.webContents !== e.sender) w.webContents.send('refresh');
    }
    return res;
  });
  handle('db:snapshot', () => db.snapshot());
  handle('db:addSection', (name) => db.addSection(name));
  handle('db:renameSection', (id, name) => db.renameSection(id, name));
  handle('db:deleteSection', (id) => db.deleteSection(id));
  handle('db:addItem', (item) => db.addItem(item));
  handle('db:updateItem', (id, fields) => db.updateItem(id, fields));
  handle('db:deleteItem', (id) => db.deleteItem(id));
  handle('db:restoreItem', (item, touches) => db.restoreItem(item, touches));
  handle('db:touchesFor', (id) => db.touchesFor(id));
  handle('db:touch', (id) => db.touch(id));
  handle('db:untouchToday', (id) => db.untouchToday(id));
  handle('db:lifeSnapshot', () => db.lifeSnapshot());
  handle('db:addMetric', (m) => db.addMetric(m));
  handle('db:updateMetric', (id, f) => db.updateMetric(id, f));
  handle('db:deleteMetric', (id) => db.deleteMetric(id));
  handle('db:logEntry', (id, value, day, note) => db.logEntry(id, value, day, note));
  handle('db:deleteEntry', (id) => db.deleteEntry(id));
  handle('db:setJournal', (week, f) => db.setJournal(week, f));
  handle('app:importCalendar', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: 'Import Year Calendar',
      filters: [{ name: 'Excel workbook', extensions: ['xlsx'] }],
      properties: ['openFile'],
    });
    if (canceled || !filePaths[0]) return null;
    const parsed = await readWorkbookFile(filePaths[0]);
    if (!parsed.years.length) throw new Error('No sheets named by year (like "2025") with Monday–Sunday columns were found.');
    return { ...db.importData(parsed), years: parsed.years };
  });
  // Starting a timer counts as working on the project today: the win is starting.
  handle('timer:start', (itemId, title, minutes) => {
    const touchedToday = db.touchesFor(itemId).some((t) => t.day === localDay(Date.now()));
    if (!touchedToday) db.touch(itemId);
    const t = timer.start(itemId, title, minutes || 10);
    broadcast('refresh');
    return t;
  });
  handle('timer:extend', (minutes) => timer.extend(minutes || 10));
  handle('timer:stop', () => { timer.stop(); return null; });
  handle('timer:get', () => timer.get());
  handle('capture:save', (text) => {
    const res = db.capture(text);
    broadcast('refresh');
    return res;
  });
  handle('capture:show', () => showCapture());
  handle('strip:openMain', () => { if (win) { win.show(); win.focus(); } });
  handle('strip:hide', () => setStrip(false));
  handle('capture:close', () => { if (captureWin) captureWin.hide(); });
  handle('capture:key', () => keyLabel(captureKey));
  handle('app:settings', () => readSettings());
  handle('app:setAlwaysOnTop', (on) => { writeSettings({ alwaysOnTop: !!on }); win.setAlwaysOnTop(!!on); return !!on; });
  handle('app:exportJson', async () => {
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Export backup',
      defaultPath: `task-tracker-backup-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (canceled || !filePath) return null;
    fs.writeFileSync(filePath, JSON.stringify(db.exportJson(), null, 2));
    return filePath;
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });
  app.whenReady().then(async () => {
    db = await openDatabase(path.join(app.getPath('userData'), 'tracker.sqlite'), { wasmPath: wasmPath() });
    registerIpc();
    createWindow();
    registerCaptureKey();
    createTray();
    if (readSettings().strip !== false) createStrip();
  });
  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => { /* stay in the tray */ });
}
