// What the ready-to-update bar says. Pure, so it's tested in test/update.test.mjs.

/** { title, msg, go } for an update state that is 'ready' or 'available'. */
export function updateWords(st) {
  const v = st.next;
  if (st.status === 'ready' && st.how === 'dmg') {
    return { title: `Nudge ${v} is downloaded`, msg: 'Open it and drag Nudge into Applications to finish.', go: 'Open installer' };
  }
  if (st.status === 'ready') {
    return { title: `Nudge ${v} is ready`, msg: 'Restarting takes a few seconds. Your data stays put.', go: 'Restart to update' };
  }
  return {
    title: `Nudge ${v} is out`,
    msg: st.mode === 'mac' ? "It couldn't download here, so grab it from the releases page." : "This copy can't update itself, so grab it from the releases page.",
    go: 'Download',
  };
}

/** The small Settings/sidebar link next to the version. */
export function updateLink(st) {
  return {
    off: 'Dev build',
    idle: 'Check for updates',
    checking: 'Checking…',
    latest: 'Up to date',
    downloading: `Downloading ${st.next}… ${st.percent || 0}%`,
    ready: st.how === 'dmg' ? `Install ${st.next}` : `Restart for ${st.next}`,
    available: `Get ${st.next}`,
    error: 'Check failed, retry',
  }[st.status] || 'Check for updates';
}
