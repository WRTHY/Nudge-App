const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { createMacUpdate, bundleOf, canSwap, zipFromYml } = require('../src/main/macupdate');
const { createUpdates } = require('../src/main/updater');

const YML = `version: 0.27.0
files:
  - url: Nudge-0.27.0-mac.zip
    sha512: ZIPSHA
    size: 1234
  - url: Nudge-0.27.0-mac.dmg
    sha512: DMGSHA
    size: 5678
path: Nudge-0.27.0-mac.zip
sha512: ZIPSHA
releaseDate: '2026-12-10T00:00:00.000Z'
`;

test('bundleOf finds the .app the process runs from', () => {
  assert.equal(bundleOf('/Applications/Nudge.app/Contents/MacOS/Nudge'), '/Applications/Nudge.app');
  assert.equal(bundleOf('/usr/bin/node'), null);
});

test('canSwap refuses the dmg, translocated copies and read-only folders', () => {
  const ok = () => {};
  assert.equal(canSwap('/Applications/Nudge.app', { access: ok }), true);
  assert.equal(canSwap('/Volumes/Nudge 0.27.0/Nudge.app', { access: ok }), false);
  assert.equal(canSwap('/private/var/folders/x/AppTranslocation/ABC/d/Nudge.app', { access: ok }), false);
  assert.equal(canSwap('/Applications/Nudge.app', { access: () => { throw new Error('EACCES'); } }), false);
  assert.equal(canSwap(null, { access: ok }), false);
});

test('zipFromYml reads the zip entry and checks the version', () => {
  assert.deepEqual(zipFromYml(YML, '0.27.0'), { url: 'Nudge-0.27.0-mac.zip', sha512: 'ZIPSHA', size: 1234 });
  assert.equal(zipFromYml(YML, '0.28.0'), null, 'a yml for another version is ignored');
  assert.equal(zipFromYml('version: 1.0.0\nfiles: []\n', '1.0.0'), null);
});

/** A fake GitHub: url -> Buffer | string, anything else is a 404. */
function fakeFetch(routes) {
  const asked = [];
  const fetch = async (url) => {
    asked.push(url);
    const name = url.split('/').pop();
    if (!(name in routes)) return new Response('nope', { status: 404 });
    const body = Buffer.from(routes[name]);
    return new Response(body, { headers: { 'content-length': String(body.length) } });
  };
  return { fetch, asked };
}

function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nudge-mac-'));
  const apps = path.join(root, 'Applications');
  const old = path.join(apps, 'Nudge.app');
  fs.mkdirSync(path.join(old, 'Contents', 'MacOS'), { recursive: true });
  fs.writeFileSync(path.join(old, 'Contents', 'version'), 'old');
  const tmp = path.join(root, 'tmp'); fs.mkdirSync(tmp);
  const dl = path.join(root, 'Downloads'); fs.mkdirSync(dl);
  return { root, old, tmp, dl, execPath: path.join(old, 'Contents', 'MacOS', 'Nudge') };
}

// Stands in for ditto: "unpacks" the zip into a new Nudge.app.
const fakeRun = async (cmd, args) => {
  if (cmd.endsWith('ditto')) {
    const out = args[3];
    fs.mkdirSync(path.join(out, 'Nudge.app', 'Contents'), { recursive: true });
    fs.writeFileSync(path.join(out, 'Nudge.app', 'Contents', 'version'), 'new');
  }
};

const sha = (buf) => crypto.createHash('sha512').update(buf).digest('base64');

// The swap runs a sh script and a stand-in `sleep` process, so it only runs where the Mac
// updater does (macOS) and on Linux CI; Windows release builds skip it.
const unixOnly = { skip: process.platform === 'win32' && 'needs a Unix shell, like the Mac it tests' };

test('downloads the zip, checks it, and swaps the app in after Nudge quits', unixOnly, async () => {
  const box = sandbox();
  const zip = crypto.randomBytes(200_000);
  const { fetch } = fakeFetch({ 'latest-mac.yml': YML.replaceAll('ZIPSHA', sha(zip)), 'Nudge-0.27.0-mac.zip': zip });
  const fakeApp = spawn('sleep', ['30']); // the running Nudge
  const opened = path.join(box.root, 'opened');
  const opener = path.join(box.root, 'open.sh');
  fs.writeFileSync(opener, `#!/bin/sh\necho "$1" > "${opened}"\n`, { mode: 0o755 });
  process.env.NUDGE_OPEN = opener;
  const mac = createMacUpdate({ fetch, run: fakeRun, spawn, execPath: box.execPath, pid: fakeApp.pid, tempDir: box.tmp, downloadsDir: box.dl, openPath: () => assert.fail('no dmg'), access: () => {} });

  const seen = [];
  const u = createUpdates({ version: '0.26.0', mode: 'mac', fetchLatest: async () => 'v0.27.0', mac, onChange: (s) => seen.push(s.status) });
  const s = await u.check();
  assert.equal(s.status, 'ready');
  assert.equal(s.how, 'restart');
  assert.ok(seen.includes('downloading'));
  assert.equal(fs.readFileSync(path.join(box.old, 'Contents', 'version'), 'utf8'), 'old', 'nothing changes until restart');

  let quit = false, dropped = false;
  assert.equal(u.install(() => { dropped = true; }, () => { quit = true; }), true);
  assert.ok(quit && dropped);
  assert.equal(fs.readFileSync(path.join(box.old, 'Contents', 'version'), 'utf8'), 'old', 'waits for the app to quit');

  fakeApp.kill();
  for (let i = 0; i < 50 && !fs.existsSync(opened); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(fs.readFileSync(path.join(box.old, 'Contents', 'version'), 'utf8'), 'new');
  assert.equal(fs.readFileSync(opened, 'utf8').trim(), box.old, 'reopens Nudge');
  assert.deepEqual(fs.readdirSync(path.dirname(box.old)), ['Nudge.app'], 'no leftovers next to the app');
  assert.deepEqual(fs.readdirSync(box.tmp), [], 'the download is cleaned up');
  assert.equal(mac.onQuit(), false, 'quitting afterwards does not swap twice');
  delete process.env.NUDGE_OPEN;
});

test('a bad checksum falls back to the dmg', async () => {
  const box = sandbox();
  const { fetch } = fakeFetch({ 'latest-mac.yml': YML, 'Nudge-0.27.0-mac.zip': 'tampered', 'Nudge-0.27.0-mac.dmg': 'DMG' });
  let openedFile = null;
  const mac = createMacUpdate({ fetch, run: fakeRun, spawn, execPath: box.execPath, pid: 1, tempDir: box.tmp, downloadsDir: box.dl, openPath: (f) => { openedFile = f; }, access: () => {} });
  const u = createUpdates({ version: '0.26.0', mode: 'mac', fetchLatest: async () => 'v0.27.0', mac });
  const s = await u.check();
  assert.equal(s.how, 'dmg');
  assert.deepEqual(fs.readdirSync(box.tmp), [], 'the bad zip is thrown away');
  let quit = false;
  assert.equal(u.install(() => {}, () => { quit = true; }), 'opened');
  assert.equal(quit, false, 'opening the installer leaves Nudge running');
  assert.equal(openedFile, path.join(box.dl, 'Nudge-0.27.0-mac.dmg'));
  assert.equal(fs.readFileSync(openedFile, 'utf8'), 'DMG');
});

test('running from the dmg downloads the dmg; a release without latest-mac.yml does too', async () => {
  const box = sandbox();
  const { fetch, asked } = fakeFetch({ 'Nudge-0.27.0-mac.dmg': 'DMG' });
  const mac = createMacUpdate({ fetch, run: fakeRun, spawn, execPath: '/Volumes/Nudge/Nudge.app/Contents/MacOS/Nudge', pid: 1, tempDir: box.tmp, downloadsDir: box.dl, openPath: () => {} });
  assert.deepEqual(await mac.download('0.27.0', () => {}), { how: 'dmg' });
  assert.ok(!asked.some((u) => u.endsWith('.yml')), 'no swap attempt from the dmg');
  const mac2 = createMacUpdate({ fetch, run: fakeRun, spawn, execPath: box.execPath, pid: 1, tempDir: box.tmp, downloadsDir: box.dl, openPath: () => {}, access: () => {} });
  assert.deepEqual(await mac2.download('0.27.0', () => {}), { how: 'dmg' });
});

test('if nothing downloads, the Mac app points at the releases page', async () => {
  const box = sandbox();
  const { fetch } = fakeFetch({});
  const mac = createMacUpdate({ fetch, run: fakeRun, spawn, execPath: box.execPath, pid: 1, tempDir: box.tmp, downloadsDir: box.dl, openPath: () => {}, access: () => {} });
  const u = createUpdates({ version: '0.26.0', mode: 'mac', fetchLatest: async () => 'v0.27.0', mac });
  const s = await u.check();
  assert.equal(s.status, 'available');
  assert.equal(u.install(), false);
  assert.deepEqual(fs.readdirSync(box.dl), [], 'no half-downloaded file left behind');
});

test('the Mac app reports up to date without downloading', async () => {
  const u = createUpdates({ version: '0.27.0', mode: 'mac', fetchLatest: async () => 'v0.27.0', mac: { download: () => assert.fail('no download') } });
  assert.equal((await u.check()).status, 'latest');
});
