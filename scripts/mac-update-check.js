// CI check on the macOS runner: does the free Mac updater really swap a built Nudge.app?
// Zips the freshly built app like the release does, puts an "old" copy in a fake Applications folder,
// runs macupdate.js against it (real ditto, xattr and swap script; only GitHub is faked), and checks the
// swapped-in app still passes codesign and carries no quarantine flag.
//
//   node scripts/mac-update-check.js dist/mac-universal/Nudge.app

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync, execFile, spawn } = require('child_process');
const { createMacUpdate } = require('../src/main/macupdate');

const built = path.resolve(process.argv[2] || 'dist/mac-universal/Nudge.app');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nudge-update-check-'));
const apps = path.join(root, 'Applications');
fs.mkdirSync(apps);
const old = path.join(apps, 'Nudge.app');
execFileSync('/usr/bin/ditto', [built, old]);
fs.writeFileSync(path.join(old, 'Contents', 'OLD_COPY'), 'this file marks the old copy');
const zip = path.join(root, 'Nudge-9.9.9-mac.zip');
execFileSync('/usr/bin/ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', built, zip]);
const zipBytes = fs.readFileSync(zip);
const yml = `version: 9.9.9\nfiles:\n  - url: Nudge-9.9.9-mac.zip\n    sha512: ${crypto.createHash('sha512').update(zipBytes).digest('base64')}\n    size: ${zipBytes.length}\n`;
const routes = { 'latest-mac.yml': Buffer.from(yml), 'Nudge-9.9.9-mac.zip': zipBytes };

const fetch = async (url) => {
  const body = routes[url.split('/').pop()];
  return body ? new Response(body, { headers: { 'content-length': String(body.length) } }) : new Response('', { status: 404 });
};
const run = (cmd, args) => new Promise((res, rej) => execFile(cmd, args, (e) => (e ? rej(e) : res())));
const tempDir = path.join(root, 'tmp');
fs.mkdirSync(tempDir);

(async () => {
  const running = spawn('sleep', ['60']);
  process.env.NUDGE_OPEN = '/usr/bin/true';
  const mac = createMacUpdate({ fetch, run, spawn, execPath: path.join(old, 'Contents', 'MacOS', 'Nudge'), pid: running.pid, tempDir, downloadsDir: root, openPath: () => { throw new Error('should swap, not open the dmg'); } });
  const r = await mac.download('9.9.9', () => {});
  if (r.how !== 'swap') throw new Error(`expected a swap, got ${r.how}`);
  if (mac.apply() !== 'quit') throw new Error('apply did not start the swap');
  running.kill();
  for (let i = 0; i < 100 && fs.existsSync(path.join(old, 'Contents', 'OLD_COPY')); i++) await new Promise((res) => setTimeout(res, 100));
  await new Promise((res) => setTimeout(res, 500));
  if (fs.existsSync(path.join(old, 'Contents', 'OLD_COPY'))) throw new Error('the old app is still in place');
  execFileSync('codesign', ['--verify', '--deep', '--strict', old], { stdio: 'inherit' });
  const xattrs = execFileSync('/usr/bin/xattr', ['-r', old]).toString();
  if (xattrs.includes('com.apple.quarantine')) throw new Error('the new app is quarantined');
  const left = fs.readdirSync(apps);
  if (left.join() !== 'Nudge.app') throw new Error(`leftovers next to the app: ${left}`);
  console.log('Mac self-update swapped the app in, signature intact, no quarantine.');
})().catch((err) => { console.error(err); process.exit(1); });
