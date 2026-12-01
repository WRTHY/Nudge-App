const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openDatabase } = require('../src/main/db');

const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tracker-')), 'tracker.sqlite');

test('new database starts with default sections and survives reopening', async () => {
  const file = tmpFile();
  const db = await openDatabase(file);
  const { sections } = db.snapshot();
  assert.deepEqual(sections.map((s) => s.name), ['Work', 'Personal', 'Music']);
  const id = db.addItem({ sectionId: sections[2].id, title: 'Finish chorus', priority: 1 });
  db.touch(id);
  db.close();

  const again = await openDatabase(file);
  const snap = again.snapshot();
  assert.equal(snap.sections.length, 3, 'migrations do not re-seed');
  const it = snap.items.find((i) => i.id === id);
  assert.equal(it.title, 'Finish chorus');
  assert.equal(it.priority, 1);
  assert.ok(it.lastTouched > 0);
  assert.equal(it.touches30, 1);
  again.close();
});

test('touching a one-off task completes it; untouch restores it', async () => {
  const db = await openDatabase(tmpFile());
  const sec = db.snapshot().sections[0].id;
  const id = db.addItem({ sectionId: sec, title: 'Reply to vendor', kind: 'task' });
  db.touch(id);
  assert.ok(db.snapshot().items[0].doneAt);
  db.untouchToday(id);
  const it = db.snapshot().items[0];
  assert.equal(it.doneAt, null);
  assert.equal(it.lastTouched, null);
});

test('delete and restore keeps touch history', async () => {
  let t = new Date('2026-11-20T10:00:00').getTime();
  const db = await openDatabase(tmpFile(), { now: () => t });
  const sec = db.snapshot().sections[0].id;
  const id = db.addItem({ sectionId: sec, title: 'Q4 plan' });
  db.touch(id);
  t += 3 * 86400000;
  db.touch(id);
  const item = db.snapshot().items[0];
  const touches = db.touchesFor(id);
  db.deleteItem(id);
  assert.equal(db.snapshot().items.length, 0);
  db.restoreItem(item, touches);
  assert.equal(db.touchesFor(id).length, 2);
  assert.equal(db.snapshot().items[0].lastTouched, t);
});

test('deleting a section removes its items', async () => {
  const db = await openDatabase(tmpFile());
  const sec = db.addSection('Garden');
  db.addItem({ sectionId: sec, title: 'Plant bulbs' });
  db.deleteSection(sec);
  assert.equal(db.snapshot().items.length, 0);
  assert.throws(() => db.addSection('  '), /empty/);
});

test('updateItem only touches allowed fields', async () => {
  const db = await openDatabase(tmpFile());
  const [a, b] = db.snapshot().sections;
  const id = db.addItem({ sectionId: a.id, title: 'x' });
  db.updateItem(id, { title: 'y', sectionId: b.id, bogus: 1 });
  const it = db.snapshot().items[0];
  assert.equal(it.title, 'y');
  assert.equal(it.sectionId, b.id);
});
