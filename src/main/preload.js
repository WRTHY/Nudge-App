// The only bridge between the window and the main process.
const { contextBridge, ipcRenderer } = require('electron');

const call = (ch) => (...args) => ipcRenderer.invoke(ch, ...args);

contextBridge.exposeInMainWorld('tracker', {
  snapshot: call('db:snapshot'),
  addSection: call('db:addSection'),
  renameSection: call('db:renameSection'),
  deleteSection: call('db:deleteSection'),
  addItem: call('db:addItem'),
  updateItem: call('db:updateItem'),
  deleteItem: call('db:deleteItem'),
  restoreItem: call('db:restoreItem'),
  touchesFor: call('db:touchesFor'),
  touch: call('db:touch'),
  untouchToday: call('db:untouchToday'),
  lifeSnapshot: call('db:lifeSnapshot'),
  addMetric: call('db:addMetric'),
  updateMetric: call('db:updateMetric'),
  deleteMetric: call('db:deleteMetric'),
  logEntry: call('db:logEntry'),
  deleteEntry: call('db:deleteEntry'),
  setJournal: call('db:setJournal'),
  importCalendar: call('app:importCalendar'),
  settings: call('app:settings'),
  setAlwaysOnTop: call('app:setAlwaysOnTop'),
  exportJson: call('app:exportJson'),
  onRefresh: (fn) => ipcRenderer.on('refresh', () => fn()),
  timer: {
    start: call('timer:start'),
    extend: call('timer:extend'),
    stop: call('timer:stop'),
    get: call('timer:get'),
  },
  capture: call('capture:save'),
  closeCapture: call('capture:close'),
  openCapture: call('capture:show'),
  openMain: call('strip:openMain'),
  hideStrip: call('strip:hide'),
  captureKey: call('capture:key'),
  onCaptureOpen: (fn) => ipcRenderer.on('capture:open', () => fn()),
  onTimer: (fn) => ipcRenderer.on('timer', (_e, t) => fn(t)),
});
