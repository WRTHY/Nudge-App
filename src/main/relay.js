// Instant sync through a relay (a tiny Cloudflare Worker, see relay/ in the repo).
//
// The relay does what the shared folder does, only live: each device keeps one document there and the
// relay pushes it to the others the moment it lands. The document is the same change file sync.js writes
// to a folder, but gzipped and encrypted on this device with a key made from the sync code. The code never
// leaves the devices (in a sync link it sits after the #, which browsers and Nudge never send), so the
// relay only ever stores and forwards blobs it can't read.

const crypto = require('crypto');
const zlib = require('zlib');

const VERSION = 'v1';
const CODE = /^[A-Za-z0-9_-]{32,128}$/;

/** A new random sync code: 32 bytes, URL-safe. */
function newCode() {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Split a sync link ("https://relay.example/#code") into its relay address and code. A bare address
 * (no code) is fine too: that's the first device, which makes the code. Throws on anything else.
 */
function parseLink(text) {
  const raw = String(text || '').trim();
  if (!raw) throw new Error('Paste your relay address or sync link');
  let u;
  try { u = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { throw new Error("That doesn't look like a web address"); }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname))) throw new Error('The relay address must start with https://');
  const code = u.hash.replace(/^#/, '') || null;
  if (code && !CODE.test(code)) throw new Error("The sync code in that link isn't complete. Copy the whole link again.");
  u.hash = ''; u.search = '';
  const url = u.toString().replace(/\/+$/, '');
  return { url, code };
}
const linkOf = (url, code) => `${url}/#${code}`;

/** The room id (shown to the relay) and the encryption key (never shown), both made from the code. */
function keysFor(code) {
  if (!CODE.test(String(code))) throw new Error('Bad sync code');
  const ikm = Buffer.from(code, 'utf8');
  const salt = Buffer.from('nudge-sync-v1');
  const room = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('room'), 32)).toString('hex');
  const key = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('encrypt'), 32));
  return { room, key };
}

/** Encrypt a device's document. The device id is bound in, so the relay can't pass one off as another. */
function seal(key, device, text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(String(device)));
  const ct = Buffer.concat([c.update(zlib.gzipSync(Buffer.from(text, 'utf8'))), c.final()]);
  return `${VERSION}.${Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64')}`;
}
function open(key, device, body) {
  const [v, b64] = String(body).split('.');
  if (v !== VERSION || !b64) throw new Error('unknown format');
  const buf = Buffer.from(b64, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
  d.setAAD(Buffer.from(String(device)));
  d.setAuthTag(buf.subarray(12, 28));
  return zlib.gunzipSync(Buffer.concat([d.update(buf.subarray(28)), d.final()])).toString('utf8');
}

/**
 * A live connection to the relay for one device. Keeps every device's (encrypted) document in memory,
 * calls onChange() when another device's arrives, and keeps this device's latest one there, resending
 * it after a reconnect. Reconnects on its own with a growing wait (1s up to a minute).
 */
function createRelay({ url, code, deviceId, WebSocket: WS = globalThis.WebSocket, onChange = () => {}, log = () => {}, pingMs = 30000 }) {
  if (!WS) throw new Error('No WebSocket support here');
  const { room, key } = keysFor(code);
  const wsUrl = `${url.replace(/^http/i, 'ws')}/v1/rooms/${room}/ws`;
  const docs = new Map(); // device -> { body, at }
  let ws = null, open_ = false, closed = false, ready = false;
  let pending = null, pendingId = 0, ackedId = 0, nextId = 1;
  let wait = 1000, retry = null, ping = null;
  let error = null, connectedAt = null, lastAt = null;
  const readyWaiters = [];

  function send(obj) { try { ws.send(JSON.stringify(obj)); return true; } catch { return false; } }
  function flush() { if (open_ && pending && pendingId > ackedId) send({ type: 'put', id: pendingId, device: deviceId, body: pending }); }

  function connect() {
    if (closed) return;
    try { ws = new WS(wsUrl); } catch (e) { error = e.message; schedule(); return; }
    ws.onopen = () => {
      open_ = true; wait = 1000; error = null; connectedAt = Date.now();
      clearInterval(ping);
      ping = setInterval(() => { try { ws.send('ping'); } catch { /* reconnecting */ } }, pingMs);
      if (ping.unref) ping.unref();
    };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8')); } catch { return; } // "pong"
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'all' && Array.isArray(msg.docs)) {
        docs.clear();
        for (const d of msg.docs) docs.set(d.device, { body: d.body, at: d.at });
        // Our own copy on the relay may be older than what we last sent (sent while it was offline).
        if (pending && docs.get(deviceId)?.body !== pending) ackedId = 0;
        ready = true;
        while (readyWaiters.length) readyWaiters.shift()();
        flush();
        onChange('all');
      } else if (msg.type === 'doc' && typeof msg.device === 'string') {
        docs.set(msg.device, { body: msg.body, at: msg.at });
        lastAt = Date.now();
        if (msg.device !== deviceId) onChange('doc');
      } else if (msg.type === 'ok') {
        if (msg.id === pendingId) { ackedId = msg.id; docs.set(deviceId, { body: pending, at: msg.at }); lastAt = Date.now(); }
      } else if (msg.type === 'error') {
        error = `The relay refused this device's changes (${msg.error})`;
        log(`relay: ${error}`);
      }
    };
    ws.onerror = (e) => { error = (e && e.message) || "Can't reach the relay"; };
    ws.onclose = () => {
      const was = open_;
      open_ = false; clearInterval(ping);
      if (closed) return;
      if (!was && !error) error = "Can't reach the relay";
      schedule();
    };
  }
  function schedule() {
    clearTimeout(retry);
    retry = setTimeout(connect, wait);
    if (retry.unref) retry.unref();
    wait = Math.min(wait * 2, 60000);
  }
  connect();

  return {
    room,
    /** This device's document, encrypted, sent now (or as soon as the relay is back). */
    put(text) { pending = seal(key, deviceId, text); pendingId = nextId++; flush(); },
    /** Other devices' documents, decrypted lazily: [{ device, at, sig, load() }]. */
    others() {
      return [...docs].filter(([d]) => d !== deviceId).map(([device, { body, at }]) => ({
        device, at, sig: `${at}:${body.length}`, load: () => open(key, device, body),
      }));
    },
    /** True once the relay's copy is known and it lacks this device's latest document. */
    needsOwn() { return ready && !docs.has(deviceId) && !(pending && pendingId > ackedId); },
    get ready() { return ready; },
    whenReady(ms = 10000) {
      if (ready) return Promise.resolve(true);
      return new Promise((res) => {
        const t = setTimeout(() => res(false), ms);
        readyWaiters.push(() => { clearTimeout(t); res(true); });
      });
    },
    status() { return { connected: open_, ready, error: open_ ? null : error, connectedAt, lastAt, unsent: !!(pending && pendingId > ackedId) }; },
    close() {
      closed = true; clearTimeout(retry); clearInterval(ping);
      try { ws && ws.close(1000, 'bye'); } catch { /* gone */ }
    },
  };
}

module.exports = { createRelay, newCode, parseLink, linkOf, keysFor, seal, open };
