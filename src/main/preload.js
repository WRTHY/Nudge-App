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
  settings: call('app:settings'),
  setAlwaysOnTop: call('app:setAlwaysOnTop'),
  exportJson: call('app:exportJson'),
  onRefresh: (fn) => ipcRenderer.on('refresh', () => fn()),
});
