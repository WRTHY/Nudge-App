// The phone app (mobile/) against the real desktop: the same encryption, and the same sync format,
// over an in-memory relay. If these pass, a phone edit lands in the desktop's database and back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import * as phoneSeal from '../mobile/seal.mjs';
import { createStore, mergeRow as phoneMerge, dayKey } from '../mobile/store.mjs';
import { connectRelay } from '../mobile/relay-client.mjs';

const require = createRequire(import.meta.url);
const desk = require('../src/main/relay.js');
const { openDatabase } = require('../src/main/db.js');
const { createSync, mergeRow } = require('../src/main/sync.js');

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));

/** The relay's messages, in memory (as in relay.test.js). */
function fakeRelay() {
  const hub = { rooms: new Map(), sockets: new Set() };
  const room = (id) => { if (!hub.rooms.has(id)) hub.rooms.set(id, new Map()); return hub.rooms.get(id); };
  class FakeWS {
    constructor(url) {
      this.id = url.match(/rooms\/([0-9a-f]{64})\/ws$/)[1];
      setImmediate(() => {
        hub.sockets.add(this);
        this.onopen?.();
        this.deliver({ type: 'all', docs: [...room(this.id)].map(([device, d]) => ({ device, ...d })) });
      });
    }
    deliver(msg) { setImmediate(() => hub.sockets.has(this) && this.onmessage?.({ data: JSON.stringify(msg) })); }
    send(text) {
      if (text === 'ping') return;
      const msg = JSON.parse(text);
      const at = Date.now();
      room(this.id).set(msg.device, { body: msg.body, at });
      this.deliver({ type: 'ok', id: msg.id, at });
      for (const s of hub.sockets) if (s !== this && s.id === this.id) s.deliver({ type: 'doc', device: msg.device, body: msg.body, at });
    }
    close() { hub.sockets.delete(this); setImmediate(() => this.onclose?.()); }
  }
  hub.WebSocket = FakeWS;
  return hub;
}

test('the phone derives the same room and key as the desktop, and each opens what the other seals', async () => {
  const code = desk.newCode();
  const p = await phoneSeal.keysFor(code);
  const d = desk.keysFor(code);
  assert.equal(p.room, d.room);
  const text = JSON.stringify({ hello: 'from the phone', n: 'x'.repeat(5000) });
  assert.equal(desk.open(d.key, 'phone-1', await phoneSeal.seal(p.key, 'phone-1', text)), text);
  assert.equal(await phoneSeal.open(p.key, 'pc-1', desk.seal(d.key, 'pc-1', text)), text);
  // Bound to the device: a document can't be passed off as another device's.
  await assert.rejects(phoneSeal.open(p.key, 'pc-2', desk.seal(d.key, 'pc-1', text)));
  assert.throws(() => desk.open(d.key, 'phone-2', '') );
});

test('sync links: the phone reads what the desktop copies', () => {
  const code = phoneSeal.newCode();
  assert.match(code, phoneSeal.CODE);
  assert.deepEqual(phoneSeal.parseLink(desk.linkOf('https://nudge-sync.me.workers.dev', code)), { url: 'https://nudge-sync.me.workers.dev', code });
  assert.throws(() => phoneSeal.parseLink('https://nudge-sync.me.workers.dev'), /no sync code/);
  assert.throws(() => phoneSeal.parseLink('http://example.com/#' + code), /https/);
});

test('the phone merges with the desktop rule', () => {
  const a = { f: { title: 'A', due: null }, t: { title: '000000000000001.pc', due: '000000000000003.pc' }, d: null };
  const b = { f: { title: 'B' }, t: { title: '000000000000002.phone' }, d: null };
  assert.deepEqual(phoneMerge(a, b), mergeRow(a, b));
  assert.deepEqual(phoneMerge(b, { ...a, d: '000000000000009.pc' }), mergeRow(b, { ...a, d: '000000000000009.pc' }));
});

async function desktop(hub, code, id = 'pc-1') {
  const db = await openDatabase(path.join(tmp('nudge-phone-'), 'tracker.sqlite'));
  const relay = desk.createRelay({ url: 'https://relay.test', code, deviceId: id, WebSocket: hub.WebSocket });
  const s = createSync(db, { relay, deviceId: id, deviceName: 'Desk' });
  await relay.whenReady();
  return { db, relay, sync: () => s.sync() };
}
async function phone(hub, code, id = 'phone-abcd', saved = null) {
  const store = createStore({ deviceId: id, deviceName: 'iPhone', saved });
  let changes = 0;
  const relay = await connectRelay({ url: 'https://relay.test', code, store, deviceId: id, WebSocket: hub.WebSocket, onChange: () => changes++ });
  return { store, relay, changes: () => changes };
}
const settle = async (...relays) => { for (let i = 0; i < 6; i++) { await wait(); for (const r of relays) await r.settle?.(); } };

test('a card made on the desktop shows on the phone; Start and a new card on the phone land on the desktop', async () => {
  const hub = fakeRelay();
  const code = desk.newCode();
  const pc = await desktop(hub, code);
  const music = pc.db.snapshot().sections.find((s) => s.name === 'Music').id;
  const ep = pc.db.addItem({ sectionId: music, title: 'Finish the EP', due: '2026-12-20T18:00' });
  pc.db.updateItem(ep, { work: 'https://example.com/project' });
  pc.sync();

  const ph = await phone(hub, code);
  await settle(ph.relay);
  const v = ph.store.view();
  const card = v.items.find((i) => i.title === 'Finish the EP');
  assert.ok(card, 'the desktop card reached the phone');
  assert.equal(card.due, '2026-12-20T18:00');
  assert.equal(v.sections.find((s) => s.id === card.sectionId).name, 'Music');

  // On the phone: Start the EP (opens its link), and add a card.
  assert.equal(ph.store.actions.start(card.id), 'https://example.com/project');
  const gid = ph.store.actions.addItem({ sectionId: card.sectionId, title: 'Write lyrics for track 2', priority: true });
  ph.relay.changed(0);
  await settle(ph.relay); await wait(20); await settle(ph.relay);

  pc.sync();
  const snap = pc.db.snapshot();
  const epRow = snap.items.find((i) => i.id === ep);
  assert.equal(epRow.stage, 'ongoing');
  assert.ok(epRow.lastTouched, 'Start counts as worked on today');
  assert.equal(snap.starts.filter((s) => s.itemId === ep).length, 1);
  const lyrics = snap.items.find((i) => i.title === 'Write lyrics for track 2');
  assert.ok(lyrics, 'the phone card is on the desktop');
  assert.equal(lyrics.sectionId, music);
  assert.equal(lyrics.priority, 1);
  assert.equal(pc.db._sql.one('SELECT gid FROM items WHERE id = ?', [lyrics.id]).gid, gid);

  // And back: the desktop finishes the lyrics card; the phone sees it done.
  pc.db.updateItem(lyrics.id, { doneAt: Date.now() });
  pc.sync();
  await settle(ph.relay);
  assert.ok(ph.store.view().items.find((i) => i.id === gid).doneAt);
  assert.ok(ph.changes() >= 2);

  // A delete on the phone removes the card (and its touches) on the desktop.
  ph.store.actions.deleteItem(card.id);
  ph.relay.changed(0);
  await settle(ph.relay); await wait(20);
  pc.sync();
  assert.equal(pc.db.snapshot().items.find((i) => i.id === ep), undefined);
  ph.relay.close(); pc.relay.close();
});

test('progress, ticks and Not now on the phone use the desktop columns', async () => {
  const hub = fakeRelay();
  const code = desk.newCode();
  const pc = await desktop(hub, code);
  pc.sync();
  const ph = await phone(hub, code);
  await settle(ph.relay);
  const mm = ph.store.view().items.find((i) => i.title === 'Record a MM');
  assert.ok(mm && mm.repeatDays, 'the weekly mix came across as a repeating card');
  ph.store.actions.tick(mm.id, true);
  const v0 = ph.store.view();
  const sec = v0.sections[0].id;
  const g = ph.store.actions.addItem({ sectionId: sec, title: 'Mail the contract', kind: 'task' });
  ph.store.actions.setProgress(g, { progress: 40, stage: 'ongoing', stageAt: Date.now() }, false);
  const g2 = ph.store.actions.addItem({ sectionId: sec, title: 'Call the venue' });
  ph.store.actions.skip(g2);
  ph.relay.changed(0);
  await settle(ph.relay); await wait(20);
  pc.sync();
  const snap = pc.db.snapshot();
  const mmRow = snap.items.find((i) => i.title === 'Record a MM');
  assert.ok(mmRow.recentDays.includes(dayKey()), 'ticked off today');
  const mail = snap.items.find((i) => i.title === 'Mail the contract');
  assert.equal(mail.progress, 40);
  assert.equal(mail.kind, 'task');
  assert.ok(snap.items.find((i) => i.title === 'Call the venue').lastSkipped);
  // Untick on the phone.
  ph.store.actions.tick(mm.id, false);
  ph.relay.changed(0);
  await settle(ph.relay); await wait(20);
  pc.sync();
  assert.ok(!pc.db.snapshot().items.find((i) => i.title === 'Record a MM').recentDays.includes(dayKey()));
  ph.relay.close(); pc.relay.close();
});

test('the phone keeps its copy between visits, and a reopened phone resends nothing it has not changed', async () => {
  const hub = fakeRelay();
  const code = desk.newCode();
  const pc = await desktop(hub, code);
  pc.sync();
  const ph = await phone(hub, code);
  await settle(ph.relay);
  const saved = JSON.parse(JSON.stringify(ph.store.toJSON()));
  ph.relay.close();
  const again = createStore({ deviceId: 'phone-abcd', saved });
  assert.deepEqual(again.view().items.map((i) => i.title).sort(), ph.store.view().items.map((i) => i.title).sort());
  assert.equal(again.dirty, false);
  assert.ok(again.devices().some((d) => d.name === 'Desk'));
  pc.relay.close();
});
