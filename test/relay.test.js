const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openDatabase } = require('../src/main/db');
const { createSync, clearForJoin } = require('../src/main/sync');
const { createRelay, newCode, parseLink, linkOf, keysFor, seal, open } = require('../src/main/relay');

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const tick = () => new Promise((r) => setImmediate(r));

/**
 * An in-memory stand-in for the Cloudflare relay (relay/src/index.js), speaking the same messages, so
 * these tests run offline. hub.docs is what the relay stores: it must only ever hold ciphertext.
 */
function fakeRelay() {
  const hub = { rooms: new Map(), sockets: new Set(), up: true };
  const room = (id) => { if (!hub.rooms.has(id)) hub.rooms.set(id, new Map()); return hub.rooms.get(id); };
  class FakeWS {
    constructor(url) {
      this.url = url;
      this.id = url.match(/rooms\/([0-9a-f]{64})\/ws$/)[1];
      setImmediate(() => {
        if (!hub.up) { this.onerror?.({ message: 'down' }); this.onclose?.(); return; }
        hub.sockets.add(this);
        this.onopen?.();
        this.deliver({ type: 'all', docs: [...room(this.id)].map(([device, d]) => ({ device, ...d })) });
      });
    }
    deliver(msg) { setImmediate(() => hub.sockets.has(this) && this.onmessage?.({ data: JSON.stringify(msg) })); }
    send(text) {
      if (!hub.sockets.has(this)) throw new Error('closed');
      if (text === 'ping') return;
      const msg = JSON.parse(text);
      if (msg.type !== 'put') return;
      const at = Date.now();
      room(this.id).set(msg.device, { body: msg.body, at });
      this.deliver({ type: 'ok', id: msg.id, at });
      for (const s of hub.sockets) if (s !== this && s.id === this.id) s.deliver({ type: 'doc', device: msg.device, body: msg.body, at });
    }
    close() { hub.sockets.delete(this); setImmediate(() => this.onclose?.()); }
  }
  hub.WebSocket = FakeWS;
  hub.drop = () => { for (const s of [...hub.sockets]) s.close(); };
  return hub;
}

async function device(hub, code, id, { folder = null } = {}) {
  const clock = { t: new Date('2026-12-01T10:00:00').getTime() };
  const db = await openDatabase(path.join(tmp('nudge-relay-'), 'tracker.sqlite'), { now: () => clock.t });
  const changes = [];
  const relay = createRelay({ url: 'https://relay.test', code, deviceId: id, WebSocket: hub.WebSocket, onChange: (k) => changes.push(k) });
  const s = createSync(db, { relay, folder, deviceId: id, deviceName: id, now: () => clock.t });
  return { db, s, relay, clock, changes, sync: () => s.sync() };
}
const titles = (db) => db.snapshot().items.map((i) => i.title).sort();
const sectionId = (db, name) => db.snapshot().sections.find((s) => s.name === name).id;

test('sync links: a bare address or one carrying the code', () => {
  assert.deepEqual(parseLink('https://nudge-sync.me.workers.dev/'), { url: 'https://nudge-sync.me.workers.dev', code: null });
  assert.deepEqual(parseLink('nudge-sync.me.workers.dev'), { url: 'https://nudge-sync.me.workers.dev', code: null });
  const code = newCode();
  const link = linkOf('https://nudge-sync.me.workers.dev', code);
  assert.deepEqual(parseLink(` ${link} `), { url: 'https://nudge-sync.me.workers.dev', code });
  assert.deepEqual(parseLink('http://localhost:8787/#' + code), { url: 'http://localhost:8787', code });
  assert.throws(() => parseLink('http://example.com'), /https/);
  assert.throws(() => parseLink('https://x.dev/#short'), /isn't complete/);
  assert.throws(() => parseLink(''), /Paste/);
});

test('the relay gets a room id and ciphertext, never the code or the data', () => {
  const code = newCode();
  const { room, key } = keysFor(code);
  assert.match(room, /^[0-9a-f]{64}$/);
  assert.equal(keysFor(code).room, room);
  assert.notEqual(keysFor(newCode()).room, room);
  assert.ok(!room.includes(code));
  const body = seal(key, 'pc-a', JSON.stringify({ secret: 'Finish chorus' }));
  assert.ok(!body.includes('chorus'));
  assert.equal(JSON.parse(open(key, 'pc-a', body)).secret, 'Finish chorus');
  assert.throws(() => open(keysFor(newCode()).key, 'pc-a', body)); // wrong code
  assert.throws(() => open(key, 'pc-b', body)); // passed off as another device
  const tampered = body.slice(0, -4) + (body.endsWith('AAAA') ? 'BBBB' : 'AAAA');
  assert.throws(() => open(key, 'pc-a', tampered));
});

test('a change on one device reaches the other the moment it lands', async () => {
  const hub = fakeRelay();
  const code = newCode();
  const a = await device(hub, code, 'pc-a');
  const b = await device(hub, code, 'pc-b');
  await a.relay.whenReady(); await b.relay.whenReady();
  a.db.addItem({ sectionId: sectionId(a.db, 'Music'), title: 'Finish chorus', priority: 1 });
  a.sync();
  await tick(); await tick(); await tick();
  assert.ok(b.changes.includes('doc'), 'b was told something arrived');
  clearForJoin(b.db);
  const r = b.sync();
  assert.ok(r.applied > 0);
  assert.deepEqual(r.devices.map((d) => d.name), ['pc-a']);
  assert.deepEqual(titles(b.db), titles(a.db));
  // What the relay holds is unreadable without the code.
  const stored = [...hub.rooms.get(a.relay.room).values()].map((d) => d.body).join('');
  assert.ok(!stored.includes('Finish chorus'));
  // And back: B ticks it done, A sees it.
  const id = b.db.snapshot().items.find((i) => i.title === 'Finish chorus').id;
  b.db.updateItem(id, { doneAt: b.clock.t });
  b.sync();
  await tick(); await tick(); await tick();
  a.sync();
  assert.ok(a.db.snapshot().items.find((i) => i.title === 'Finish chorus').doneAt);
  a.relay.close(); b.relay.close();
});

test('edits made while the relay is down go up when it comes back', async () => {
  const hub = fakeRelay();
  const code = newCode();
  const a = await device(hub, code, 'pc-a');
  await a.relay.whenReady();
  a.sync();
  await tick(); await tick();
  hub.up = false; hub.drop();
  await tick();
  a.db.addItem({ sectionId: sectionId(a.db, 'Work'), title: 'Offline edit', priority: 2 });
  a.sync();
  assert.equal(a.relay.status().unsent, true);
  hub.up = true;
  await new Promise((r) => setTimeout(r, 1100)); // first retry is after a second
  await tick(); await tick(); await tick();
  assert.equal(a.relay.status().connected, true);
  assert.equal(a.relay.status().unsent, false);
  const b = await device(hub, code, 'pc-b');
  await b.relay.whenReady();
  clearForJoin(b.db);
  b.sync();
  assert.ok(titles(b.db).includes('Offline edit'));
  a.relay.close(); b.relay.close();
});

test('a device that only syncs through the relay still uploads its copy when it has nothing new', async () => {
  const hub = fakeRelay();
  const code = newCode();
  const a = await device(hub, code, 'pc-a');
  await a.relay.whenReady();
  a.sync(); // first pass stamps everything
  await tick(); await tick();
  hub.rooms.get(a.relay.room).clear(); // the relay lost it (redeployed, wiped)
  hub.drop();
  await new Promise((r) => setTimeout(r, 1100)); await tick(); await tick();
  assert.equal(a.relay.ready, true);
  // What it last sent is resent after reconnecting.
  await tick(); await tick();
  assert.ok(hub.rooms.get(a.relay.room).has('pc-a'));
  // After a restart nothing is pending, so the next pass sees the gap and fills it.
  a.relay.close();
  hub.rooms.get(a.relay.room).clear();
  const again = createRelay({ url: 'https://relay.test', code, deviceId: 'pc-a', WebSocket: hub.WebSocket });
  await again.whenReady();
  assert.equal(again.needsOwn(), true);
  createSync(a.db, { relay: again, deviceId: 'pc-a', deviceName: 'pc-a', now: () => a.clock.t }).sync();
  await tick(); await tick();
  assert.ok(hub.rooms.get(a.relay.room).has('pc-a'));
  assert.equal(again.needsOwn(), false);
  again.close();
});

test('relay and folder together: a folder-only PC and a relay-only PC meet through a bridge PC', async () => {
  const hub = fakeRelay();
  const code = newCode();
  const folder = tmp('nudge-bridge-');
  const bridge = await device(hub, code, 'pc-bridge', { folder });
  const relayOnly = await device(hub, code, 'pc-relay');
  const clock = { t: new Date('2026-12-01T10:00:00').getTime() };
  const fdb = await openDatabase(path.join(tmp('nudge-folder-'), 'tracker.sqlite'), { now: () => clock.t });
  const folderOnly = createSync(fdb, { folder, deviceId: 'pc-folder', deviceName: 'pc-folder', now: () => clock.t });
  await bridge.relay.whenReady(); await relayOnly.relay.whenReady();
  fdb.addItem({ sectionId: sectionId(fdb, 'Personal'), title: 'From the folder', priority: 2 });
  folderOnly.sync();
  bridge.sync();
  await tick(); await tick(); await tick();
  clearForJoin(relayOnly.db);
  relayOnly.sync();
  assert.ok(titles(relayOnly.db).includes('From the folder'));
  await tick(); await tick(); await tick();
  const names = bridge.s.otherDevices().map((d) => d.name).sort();
  assert.deepEqual(names, ['pc-folder', 'pc-relay']);
  bridge.relay.close(); relayOnly.relay.close();
});
