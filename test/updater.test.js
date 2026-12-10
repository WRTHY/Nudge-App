const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const { isNewer, createUpdates } = require('../src/main/updater');

test('isNewer compares x.y.z versions', () => {
  assert.equal(isNewer('0.3.0', '0.2.0'), true);
  assert.equal(isNewer('v0.10.0', '0.9.9'), true);
  assert.equal(isNewer('0.2.0', '0.2.0'), false);
  assert.equal(isNewer('0.1.9', '0.2.0'), false);
  assert.equal(isNewer('1.0.0', '0.99.99'), true);
  assert.equal(isNewer(undefined, '0.1.0'), false);
});

function fakeUpdater({ result }) {
  const au = new EventEmitter();
  au.installed = null;
  au.checkForUpdates = async () => {
    au.emit('checking-for-update');
    if (result === 'none') au.emit('update-not-available', {});
    if (result === 'new') {
      au.emit('update-available', { version: '0.3.0' });
      au.emit('download-progress', { percent: 42.4 });
      au.emit('update-downloaded', { version: '0.3.0' });
    }
    if (result === 'fail') throw new Error('offline');
  };
  au.quitAndInstall = (silent, runAfter) => { au.installed = { silent, runAfter }; };
  return au;
}

test('installed build downloads an update and installs on request', async () => {
  const seen = [];
  const au = fakeUpdater({ result: 'new' });
  const u = createUpdates({ version: '0.2.0', mode: 'auto', loadUpdater: () => au, onChange: (s) => seen.push(s.status) });
  assert.equal(u.install(), false, 'nothing to install yet');
  await u.check();
  assert.deepEqual(seen, ['checking', 'downloading', 'downloading', 'ready']);
  assert.equal(u.get().next, '0.3.0');
  let dropped = false;
  assert.equal(u.install(() => { dropped = true; }), true);
  assert.equal(dropped, true, 'close-to-tray guard is dropped before quitting');
  assert.deepEqual(au.installed, { silent: true, runAfter: true }, "the installer runs silently, then reopens Nudge");
});

test('installed build reports up to date and errors', async () => {
  const u = createUpdates({ version: '0.2.0', mode: 'auto', loadUpdater: () => fakeUpdater({ result: 'none' }) });
  assert.equal((await u.check()).status, 'latest');
  const bad = createUpdates({ version: '0.2.0', mode: 'auto', loadUpdater: () => fakeUpdater({ result: 'fail' }) });
  const s = await bad.check();
  assert.equal(s.status, 'error');
  assert.match(s.error, /offline/);
});

test('portable build only checks the latest tag', async () => {
  const u = createUpdates({ version: '0.2.0', mode: 'manual', fetchLatest: async () => 'v0.3.0' });
  const s = await u.check();
  assert.equal(s.status, 'available');
  assert.equal(s.next, '0.3.0');
  assert.equal(u.install(), false);
  const same = createUpdates({ version: '0.3.0', mode: 'manual', fetchLatest: async () => 'v0.3.0' });
  assert.equal((await same.check()).status, 'latest');
});

test('running from source never checks', async () => {
  const u = createUpdates({ version: '0.2.0', mode: 'off', loadUpdater: () => { throw new Error('should not load'); } });
  assert.equal((await u.check()).status, 'off');
});
