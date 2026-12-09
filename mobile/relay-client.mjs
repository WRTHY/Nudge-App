// The phone's live line to the relay: the same messages as src/main/relay.js on the desktop, with the
// browser's WebSocket and the async crypto in seal.mjs. It merges what other devices send into the
// store and sends the store's document back after each change.
//
// Phones drop sockets when the app goes to the background; it reconnects with a growing wait, and
// app.mjs calls wake() when the app comes back so it doesn't sit out the wait.

import { keysFor, seal, open } from './seal.mjs';

export async function connectRelay({ url, code, store, deviceId, WebSocket: WS = globalThis.WebSocket, onChange = () => {}, onStatus = () => {}, log = () => {} }) {
  const { room, key } = await keysFor(code);
  const wsUrl = `${url.replace(/^http/i, 'ws')}/v1/rooms/${room}/ws`;
  let ws = null, isOpen = false, closed = false, ready = false;
  let wait = 1000, retry = null, ping = null;
  let error = null, lastAt = null;
  let sentBody = null, sentId = 0, ackedId = 0, nextId = 1;
  const seen = new Map(); // device -> body already merged, so a repeat isn't decrypted again
  let queue = Promise.resolve(); // messages are handled one at a time, in order

  const status = () => ({ connected: isOpen, ready, error: isOpen ? null : error, lastAt, unsent: store.dirty || sentId > ackedId });
  const report = () => onStatus(status());

  async function absorb(device, body, at) {
    if (device === deviceId || !body || seen.get(device) === body) return false;
    try {
      const changed = store.merge(await open(key, device, body));
      seen.set(device, body);
      lastAt = Math.max(lastAt || 0, at || 0) || Date.now();
      return changed;
    } catch (e) { log(`relay: skipped ${device}: ${e.message}`); return false; }
  }

  async function push() {
    if (!isOpen || !ready) return;
    const body = await seal(key, deviceId, store.doc());
    sentBody = body; sentId = nextId++;
    try { ws.send(JSON.stringify({ type: 'put', id: sentId, device: deviceId, body })); } catch { /* reconnecting: sent again after */ }
    report();
  }

  function handle(msg) {
    queue = queue.then(async () => {
      if (msg.type === 'all' && Array.isArray(msg.docs)) {
        let changed = false;
        for (const d of msg.docs) changed = (await absorb(d.device, d.body, d.at)) || changed;
        const mine = msg.docs.find((d) => d.device === deviceId);
        ready = true;
        if (changed) onChange();
        // Send ours when the relay lacks it, holds one this page didn't send (a fresh start: it may be
        // older), or there are edits it hasn't seen.
        if (store.dirty || !mine || mine.body !== sentBody) await push();
        report();
      } else if (msg.type === 'doc') {
        if (await absorb(msg.device, msg.body, msg.at)) onChange();
        report();
      } else if (msg.type === 'ok') {
        if (msg.id === sentId) { ackedId = msg.id; lastAt = Date.now(); }
        report();
      } else if (msg.type === 'error') {
        error = `The relay refused this phone's changes (${msg.error})`;
        log(error); report();
      }
    }).catch((e) => log(`relay: ${e.message}`));
    return queue;
  }

  function connect() {
    if (closed) return;
    clearTimeout(retry);
    try { ws = new WS(wsUrl); } catch (e) { error = e.message; schedule(); return; }
    ws.onopen = () => {
      isOpen = true; wait = 1000; error = null;
      clearInterval(ping);
      ping = setInterval(() => { try { ws.send('ping'); } catch { /* reconnecting */ } }, 30000);
      report();
    };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; } // "pong"
      if (msg && typeof msg === 'object') handle(msg);
    };
    ws.onerror = () => { error = "Can't reach your relay"; };
    ws.onclose = () => {
      const was = isOpen;
      isOpen = false; ready = false; clearInterval(ping);
      if (closed) return;
      if (!was && !error) error = "Can't reach your relay";
      report();
      schedule();
    };
  }
  function schedule() {
    clearTimeout(retry);
    retry = setTimeout(connect, wait);
    wait = Math.min(wait * 2, 60000);
  }
  connect();

  let pushTimer = null;
  return {
    room,
    status,
    /** Something changed on this phone: send it shortly (a burst of taps goes as one). */
    changed(ms = 300) {
      clearTimeout(pushTimer);
      pushTimer = setTimeout(() => { queue = queue.then(push).catch((e) => log(`relay: ${e.message}`)); }, ms);
      report();
    },
    /** The app came back to the front: reconnect now if the socket died while it was away. */
    wake() { if (!isOpen && !closed) { wait = 1000; connect(); } },
    /** Wait for the messages so far to be handled (tests). */
    settle: () => queue,
    close() {
      closed = true; clearTimeout(retry); clearInterval(ping); clearTimeout(pushTimer);
      try { ws && ws.close(1000, 'bye'); } catch { /* gone */ }
    },
  };
}
