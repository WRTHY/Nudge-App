// Updating the Mac app without a paid Apple signature.
//
// electron-updater's Mac path (Squirrel.Mac) only accepts apps signed with an Apple Developer ID,
// which costs $99 a year. So the Mac app does the same job itself:
//
//   1. Download the new version's .zip in the background and check it against the sha512 in
//      latest-mac.yml (the release lists it), then unpack it with ditto.
//   2. "Restart to update": a tiny shell script waits for Nudge to quit, swaps the new Nudge.app in
//      where the old one was, and opens it. The download never gets the quarantine flag, so macOS
//      doesn't ask "are you sure?" again.
//
// When Nudge can't replace itself (it's running from the dmg, macOS moved it to a random read-only
// spot because it was never dragged into Applications, or the folder isn't writable), it downloads
// the .dmg instead and opens it, so only the drag into Applications is left.

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const DOWNLOAD_BASE = 'https://github.com/WRTHY/desktop-task-tracker/releases/download';

/** The .app bundle this process runs from, e.g. /Applications/Nudge.app. */
function bundleOf(execPath) {
  const i = execPath.indexOf('.app/Contents/MacOS/');
  return i === -1 ? null : execPath.slice(0, i + 4);
}

/** Can this copy replace itself? Not from a dmg, not translocated, and only in a folder it may write to. */
function canSwap(bundle, { access = fs.accessSync } = {}) {
  if (!bundle) return false;
  if (bundle.startsWith('/Volumes/') || bundle.includes('/AppTranslocation/')) return false;
  try { access(path.dirname(bundle), fs.constants.W_OK); access(bundle, fs.constants.W_OK); return true; } catch { return false; }
}

/** The .zip entry in latest-mac.yml: { url, sha512, size }. Only the few keys electron-builder writes. */
function zipFromYml(text, version) {
  const files = [];
  let cur = null;
  let ymlVersion = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const m = /^(\s*)(-\s+)?(\w+):\s*(.*)$/.exec(raw);
    if (!m) continue;
    const [, indent, dash, key, value] = m;
    const v = value.replace(/^['"]|['"]$/g, '');
    if (!indent && !dash) { if (key === 'version') ymlVersion = v; cur = null; continue; }
    if (dash) { cur = {}; files.push(cur); }
    if (cur) cur[key] = key === 'size' ? Number(v) : v;
  }
  if (version && ymlVersion && ymlVersion.replace(/^v/, '') !== String(version).replace(/^v/, '')) return null;
  const zip = files.find((f) => f.url && /\.zip$/i.test(f.url) && f.sha512);
  return zip || null;
}

/** Save a fetch Response body to a file, reporting whole percents. Returns the file's sha512 (base64). */
async function saveBody(res, file, onProgress = () => {}) {
  const total = Number(res.headers.get('content-length')) || 0;
  const hash = crypto.createHash('sha512');
  const out = fs.createWriteStream(file);
  let got = 0, last = -1;
  try {
    for await (const chunk of res.body) {
      const buf = Buffer.from(chunk);
      hash.update(buf);
      got += buf.length;
      if (!out.write(buf)) await new Promise((r) => out.once('drain', r));
      const pct = total ? Math.min(99, Math.floor((got / total) * 100)) : null;
      if (pct !== null && pct !== last) { last = pct; onProgress(pct); }
    }
  } finally {
    await new Promise((r, j) => out.end((e) => (e ? j(e) : r())));
  }
  return hash.digest('base64');
}

// Waits for the old Nudge to quit, swaps the new bundle in (putting the old one back if anything
// fails), clears the leftovers and opens Nudge again. Arguments: pid, old bundle, new bundle, relaunch (1/0).
const SWAP_SCRIPT = `#!/bin/sh
pid="$1"; old="$2"; new="$3"; relaunch="$4"
open_cmd="\${NUDGE_OPEN:-/usr/bin/open}"
i=0
while kill -0 "$pid" 2>/dev/null; do
  i=$((i + 1)); [ "$i" -gt 600 ] && exit 1
  sleep 0.1
done
[ -d "$new" ] || exit 1
backup="$old.previous-$$"
if mv "$old" "$backup"; then
  if mv "$new" "$old"; then rm -rf "$backup"; else rm -rf "$old"; mv "$backup" "$old"; fi
fi
rm -rf "$(dirname "$(dirname "$new")")"
[ "$relaunch" = "1" ] && "$open_cmd" "$old"
exit 0
`;

/**
 * deps: fetch(url) -> Response, run(cmd, args) -> Promise (execFile), spawn (child_process.spawn),
 * execPath, pid, tempDir, downloadsDir, openPath(file).
 */
function createMacUpdate({ fetch, run, spawn, execPath, pid, tempDir, downloadsDir, openPath, access }) {
  const bundle = bundleOf(execPath);
  let prepared = null;
  let applied = false;

  async function get(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`GitHub said ${res.status}`);
    return res;
  }

  async function prepareSwap(version, onProgress) {
    const yml = await (await get(`${DOWNLOAD_BASE}/v${version}/latest-mac.yml`)).text();
    const zip = zipFromYml(yml, version);
    if (!zip) throw new Error('No zip in latest-mac.yml');
    const dir = fs.mkdtempSync(path.join(tempDir, 'nudge-update-'));
    const file = path.join(dir, 'Nudge.zip');
    try {
      const sha = await saveBody(await get(`${DOWNLOAD_BASE}/v${version}/${zip.url}`), file, onProgress);
      if (sha !== zip.sha512) throw new Error('The download didn\'t match its checksum');
      const out = path.join(dir, 'app');
      await run('/usr/bin/ditto', ['-x', '-k', file, out]);
      fs.rmSync(file, { force: true });
      const app = fs.readdirSync(out).find((n) => n.endsWith('.app'));
      if (!app) throw new Error('No app in the download');
      const newApp = path.join(out, app);
      await run('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', newApp]).catch(() => {});
      return { how: 'swap', newApp };
    } catch (err) {
      fs.rmSync(dir, { recursive: true, force: true });
      throw err;
    }
  }

  async function prepareDmg(version, onProgress) {
    const name = `Nudge-${version}-mac.dmg`;
    const file = path.join(downloadsDir, name);
    const part = `${file}.download`;
    try {
      await saveBody(await get(`${DOWNLOAD_BASE}/v${version}/${name}`), part, onProgress);
    } catch (err) {
      fs.rmSync(part, { force: true });
      throw err;
    }
    fs.renameSync(part, file);
    return { how: 'dmg', file };
  }

  /** Download version in the background. Resolves to { how: 'swap' | 'dmg' }. */
  async function download(version, onProgress) {
    prepared = null;
    if (canSwap(bundle, { access })) {
      try { prepared = await prepareSwap(version, onProgress); return { how: 'swap' }; } catch (err) { console.warn('mac update: falling back to the dmg', err && err.message); }
    }
    prepared = await prepareDmg(version, onProgress);
    return { how: 'dmg' };
  }

  function startSwap(relaunch) {
    if (applied || !prepared || prepared.how !== 'swap') return false;
    applied = true;
    const script = path.join(path.dirname(path.dirname(prepared.newApp)), 'swap.sh');
    fs.writeFileSync(script, SWAP_SCRIPT, { mode: 0o755 });
    const child = spawn('/bin/sh', [script, String(pid), bundle, prepared.newApp, relaunch ? '1' : '0'], { detached: true, stdio: 'ignore' });
    child.unref();
    return true;
  }

  /** "Restart to update". Returns 'quit' when the app should quit now, 'opened' for the dmg, or false. */
  function apply() {
    if (!prepared) return false;
    if (prepared.how === 'dmg') { openPath(prepared.file); return 'opened'; }
    return startSwap(true) ? 'quit' : false;
  }

  /** Quitting with a swap ready installs it quietly, like Windows does, without reopening. */
  function onQuit() { return startSwap(false); }

  return { download, apply, onQuit, bundle, ready: () => prepared && prepared.how };
}

module.exports = { createMacUpdate, bundleOf, canSwap, zipFromYml, saveBody, SWAP_SCRIPT, DOWNLOAD_BASE };
