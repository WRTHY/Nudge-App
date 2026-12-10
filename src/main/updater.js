// Keeping the app current, for free: no code signing, no stores.
// - Installed Windows app: electron-updater downloads in the background, then "Restart to update"
//   runs the installer silently (no installer window) and reopens Nudge.
// - Mac app: macupdate.js downloads in the background and swaps the app in on restart (Apple's own
//   updater needs a paid signature).
// - The portable .exe can't replace itself, so it only checks and points at the download page.

const RELEASES_URL = 'https://github.com/WRTHY/desktop-task-tracker/releases/latest';
const LATEST_API = 'https://api.github.com/repos/WRTHY/desktop-task-tracker/releases/latest';

/** Is version a newer than b? Plain x.y.z, a leading "v" is fine. */
function isNewer(a, b) {
  const parse = (v) => String(v || '').replace(/^v/, '').split('-')[0].split('.').map((n) => Number(n) || 0);
  const x = parse(a), y = parse(b);
  for (let i = 0; i < 3; i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
}

/**
 * mode 'auto'   : installed build, uses loadUpdater() (electron-updater's autoUpdater).
 * mode 'mac'    : Mac build, uses fetchLatest() for the tag, then mac.download(version, onProgress) -> { how }
 *                 and mac.apply() -> 'quit' | 'opened' | false (macupdate.js).
 * mode 'manual' : portable build, uses fetchLatest() -> tag name of the latest release.
 * mode 'off'    : running from source.
 *
 * status: idle | checking | downloading | ready | available (manual, or a Mac download that failed) | latest | error | off
 * how (when ready): 'restart' (Windows, Mac swap) or 'dmg' (Mac, open the installer to finish).
 */
function createUpdates({ version, mode, loadUpdater, fetchLatest, mac, onChange = () => {} }) {
  let state = { version, mode, status: mode === 'off' ? 'off' : 'idle', next: null, percent: null, error: null, how: null, releasesUrl: RELEASES_URL };
  let au = null;
  const set = (patch) => { state = { ...state, ...patch }; onChange(state); };

  function wire() {
    if (au) return au;
    au = loadUpdater();
    au.autoDownload = true;
    au.autoInstallOnAppQuit = true;
    au.on('checking-for-update', () => { if (state.status !== 'ready') set({ status: 'checking', error: null }); });
    au.on('update-available', (info) => set({ status: 'downloading', next: info.version, percent: 0 }));
    au.on('download-progress', (p) => set({ percent: Math.round(p.percent || 0) }));
    au.on('update-not-available', () => set({ status: 'latest', next: null, percent: null }));
    au.on('update-downloaded', (info) => set({ status: 'ready', next: info.version, percent: 100, how: 'restart' }));
    au.on('error', (err) => { if (state.status !== 'ready') set({ status: 'error', error: String((err && err.message) || err).slice(0, 200) }); });
    return au;
  }

  async function check() {
    if (mode === 'off') return state;
    if (state.status === 'ready' || state.status === 'downloading' || state.status === 'checking') return state;
    try {
      if (mode === 'auto') {
        await wire().checkForUpdates();
      } else if (mode === 'mac') {
        set({ status: 'checking', error: null });
        const tag = await fetchLatest();
        if (!(tag && isNewer(tag, version))) { set({ status: 'latest', next: null }); return state; }
        const next = String(tag).replace(/^v/, '');
        set({ status: 'downloading', next, percent: 0 });
        try {
          const { how } = await mac.download(next, (percent) => set({ percent }));
          set({ status: 'ready', percent: 100, how: how === 'swap' ? 'restart' : 'dmg' });
        } catch (err) {
          // Couldn't download it here: fall back to the releases page.
          set({ status: 'available', percent: null, error: String((err && err.message) || err).slice(0, 200) });
        }
      } else {
        set({ status: 'checking', error: null });
        const tag = await fetchLatest();
        if (tag && isNewer(tag, version)) set({ status: 'available', next: String(tag).replace(/^v/, '') });
        else set({ status: 'latest', next: null });
      }
    } catch (err) {
      set({ status: 'error', error: String((err && err.message) || err).slice(0, 200) });
    }
    return state;
  }

  /**
   * Install a downloaded update. beforeQuit lets the app drop its close-to-tray guard; quit ends the app
   * (Mac only: Windows' installer quits it). Returns true when the app is going away, 'opened' when the
   * Mac installer was opened instead, false when there was nothing to install.
   */
  function install(beforeQuit = () => {}, quit = () => {}) {
    if (state.status !== 'ready') return false;
    if (mode === 'auto' && au) {
      beforeQuit();
      au.quitAndInstall(true, true); // silent: no installer window, then reopen Nudge
      return true;
    }
    if (mode === 'mac') {
      const r = mac.apply();
      if (r === 'quit') { beforeQuit(); quit(); return true; }
      return r === 'opened' ? 'opened' : false;
    }
    return false;
  }

  return { get: () => state, check, install };
}

/** Latest release tag from the public GitHub API, using Electron's net.fetch. */
async function fetchLatestTag(netFetch) {
  const res = await netFetch(LATEST_API, { headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) throw new Error(`GitHub said ${res.status}`);
  const body = await res.json();
  return body.tag_name;
}

module.exports = { isNewer, createUpdates, fetchLatestTag, RELEASES_URL };
