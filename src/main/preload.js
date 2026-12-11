// The only bridge between the window and the main process.
const { contextBridge, ipcRenderer } = require('electron');

const call = (ch) => (...args) => ipcRenderer.invoke(ch, ...args);

// Theme: pin <html data-theme> before first paint so there's no flash, and follow changes live.
let theme = 'system';
try { theme = ipcRenderer.sendSync('theme:get'); } catch { /* keep system */ }
function applyTheme() {
  const root = document.documentElement;
  if (!root) return;
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  else delete root.dataset.theme;
}
applyTheme();
window.addEventListener('DOMContentLoaded', applyTheme);
ipcRenderer.on('theme', (_e, t) => { theme = t; applyTheme(); });

contextBridge.exposeInMainWorld('tracker', {
  snapshot: call('db:snapshot'),
  addSection: call('db:addSection'),
  renameSection: call('db:renameSection'),
  deleteSection: call('db:deleteSection'),
  addItem: call('db:addItem'),
  updateItem: call('db:updateItem'),
  reorderItems: call('db:reorderItems'),
  clearOrder: call('db:clearOrder'),
  restorePlacement: call('db:restorePlacement'),
  reorderSections: call('db:reorderSections'),
  deleteItem: call('db:deleteItem'),
  restoreItem: call('db:restoreItem'),
  touchesFor: call('db:touchesFor'),
  touch: call('db:touch'),
  untouchToday: call('db:untouchToday'),
  startItem: call('db:startItem'),
  unstartItem: call('db:unstartItem'),
  aims: {
    add: call('db:addAim'),
    update: call('db:updateAim'),
    remove: call('db:deleteAim'),
    restore: call('db:restoreAim'),
  },
  lifeSnapshot: call('db:lifeSnapshot'),
  skip: call('db:skip'),
  unskip: call('db:unskip'),
  setEnergy: call('db:setEnergy'),
  dump: call('db:dump'),
  setSetting: call('app:setSetting'),
  markMoment: call('db:markMoment'),
  unmarkMoment: call('db:unmarkMoment'),
  rewards: {
    add: call('db:addReward'),
    update: call('db:updateReward'),
    remove: call('db:deleteReward'),
    enjoy: call('db:enjoyReward'),
  },
  setFelt: call('db:setFelt'),
  markStuck: call('db:markStuck'),
  steps: {
    add: call('db:addStep'),
    update: call('db:updateStep'),
    remove: call('db:deleteStep'),
    toggle: call('db:toggleStep'),
  },
  unlock: call('db:unlock'),
  setIntent: call('db:setIntent'),
  goals: {
    add: call('db:addGoal'),
    update: call('db:updateGoal'),
    achieve: call('db:achieveGoal'),
    remove: call('db:deleteGoal'),
  },
  addSocial: call('db:addSocial'),
  importSocial: call('db:importSocial'),
  openPlaylist: call('app:openPlaylist'),
  ai: {
    status: call('ai:status'),
    setKey: call('ai:setKey'),
    clearKey: call('ai:clearKey'),
    breakDown: call('ai:breakDown'),
    checkIn: call('ai:checkIn'),
    review: call('ai:review'),
  },
  addMetric: call('db:addMetric'),
  updateMetric: call('db:updateMetric'),
  deleteMetric: call('db:deleteMetric'),
  logEntry: call('db:logEntry'),
  deleteEntry: call('db:deleteEntry'),
  setJournal: call('db:setJournal'),
  importCalendar: call('app:importCalendar'),
  pickWork: call('app:pickWork'),
  templates: {
    add: call('db:addTemplate'),
    update: call('db:updateTemplate'),
    remove: call('db:deleteTemplate'),
    use: call('db:useTemplate'),
  },
  settings: call('app:settings'),
  sync: {
    status: call('sync:status'),
    choose: call('sync:choose'),
    now: call('sync:now'),
    stop: call('sync:stop'),
    relayOn: call('sync:relayOn'),
    relayOff: call('sync:relayOff'),
    link: call('sync:link'),
  },
  onSync: (fn) => ipcRenderer.on('sync', (_e, s) => fn(s)),
  setAlwaysOnTop: call('app:setAlwaysOnTop'),
  exportJson: call('app:exportJson'),
  exportSetup: call('app:exportSetup'),
  importSetup: call('app:importSetup'),
  applyPack: call('db:applyPack'),
  onRefresh: (fn) => ipcRenderer.on('refresh', () => fn()),
  timer: {
    start: call('timer:start'),
    extend: call('timer:extend'),
    pause: call('timer:pause'),
    resume: call('timer:resume'),
    stop: call('timer:stop'),
    takeBreak: call('timer:break'),
    get: call('timer:get'),
  },
  art: { next: call('art:next') },
  capture: call('capture:save'),
  closeCapture: call('capture:close'),
  openCapture: call('capture:show'),
  openMain: call('strip:openMain'),
  hideStrip: call('strip:hide'),
  captureKey: call('capture:key'),
  onCaptureOpen: (fn) => ipcRenderer.on('capture:open', () => fn()),
  onTimer: (fn) => ipcRenderer.on('timer', (_e, t) => fn(t)),
  appInfo: call('app:info'),
  theme: () => theme,
  setTheme: call('app:setTheme'),
  checkForUpdate: call('update:check'),
  installUpdate: call('update:install'),
  onUpdate: (fn) => ipcRenderer.on('update', (_e, s) => fn(s)),
});
