// Keeping the app current. The installed app updates itself from GitHub Releases
// (electron-updater: download in the background, then "Restart to update").
// The portable .exe can't replace itself, so it only checks and points at the download page.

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
 * mode 'manual' : portable build, uses fetchLatest() -> tag name of the latest release.
 * mode 'off'    : running from source.
 *
 * status: idle | checking | downloading | ready | available (manual) | latest | error | off
 */
function createUpdates({ version, mode, loadUpdater, fetchLatest, onChange = () => {} }) {
  let state = { version, mode, status: mode === 'off' ? 'off' : 'idle', next: null, percent: null, error: null, releasesUrl: RELEASES_URL };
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
    au.on('update-downloaded', (info) => set({ status: 'ready', next: info.version, percent: 100 }));
    au.on('error', (err) => { if (state.status !== 'ready') set({ status: 'error', error: String((err && err.message) || err).slice(0, 200) }); });
    return au;
  }

  async function check() {
    if (mode === 'off') return state;
    if (state.status === 'ready' || state.status === 'downloading' || state.status === 'checking') return state;
    try {
      if (mode === 'auto') {
        await wire().checkForUpdates();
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

  /** Quit and install a downloaded update. beforeQuit lets the app drop its close-to-tray guard. */
  function install(beforeQuit = () => {}) {
    if (mode !== 'auto' || state.status !== 'ready' || !au) return false;
    beforeQuit();
    au.quitAndInstall(false, true);
    return true;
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
