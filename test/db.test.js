const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openDatabase } = require('../src/main/db');

const find = (db, id) => db.snapshot().items.find((i) => i.id === id);
const mine = (db) => db.snapshot().items.filter((i) => i.title !== 'Record a MM');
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
  assert.ok(find(db, id).doneAt);
  db.untouchToday(id);
  const it = find(db, id);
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
  const item = find(db, id);
  const touches = db.touchesFor(id);
  db.deleteItem(id);
  assert.equal(find(db, id), undefined);
  db.restoreItem(item, touches);
  assert.equal(db.touchesFor(id).length, 2);
  assert.equal(find(db, id).lastTouched, t);
});

test('deleting a section removes its items', async () => {
  const db = await openDatabase(tmpFile());
  const sec = db.addSection('Garden');
  db.addItem({ sectionId: sec, title: 'Plant bulbs' });
  db.deleteSection(sec);
  assert.equal(mine(db).length, 0);
  assert.throws(() => db.addSection('  '), /empty/);
});

test('updateItem only touches allowed fields', async () => {
  const db = await openDatabase(tmpFile());
  const [a, b] = db.snapshot().sections;
  const id = db.addItem({ sectionId: a.id, title: 'x' });
  db.updateItem(id, { title: 'y', sectionId: b.id, bogus: 1 });
  const it = find(db, id);
  assert.equal(it.title, 'y');
  assert.equal(it.sectionId, b.id);
});

test('logging a measurement linked to a project counts as working on it', async () => {
  let t = new Date('2026-12-01T09:00:00').getTime();
  const db = await openDatabase(tmpFile(), { now: () => t });
  const sec = db.snapshot().sections[1].id;
  const item = db.addItem({ sectionId: sec, title: 'Half marathon' });
  const m = db.addMetric({ name: 'Running', unit: 'mi', kind: 'sum', goal: 10, itemId: item });
  db.logEntry(m, 3, '2026-12-01');
  db.logEntry(m, 2, '2026-12-01');
  db.logEntry(m, 4, '2026-11-28');
  assert.equal(db.touchesFor(item).length, 2, 'one touch per day');
  assert.equal(find(db, item).lastTouched, t);
  const life = db.lifeSnapshot();
  assert.equal(life.entries.length, 3);
  assert.equal(life.touchDays.length, 2);
  assert.throws(() => db.logEntry(m, 'abc'), /number/);
  db.deleteItem(item);
  assert.equal(db.lifeSnapshot().metrics[0].itemId, null, 'unlinked, not deleted');
});

test('a version 1 database upgrades in place', async () => {
  const initSqlJs = require('sql.js');
  const SQL = await initSqlJs();
  const old = new SQL.Database();
  old.exec(`CREATE TABLE sections (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, position INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
    CREATE TABLE items (id INTEGER PRIMARY KEY AUTOINCREMENT, section_id INTEGER NOT NULL REFERENCES sections(id) ON DELETE CASCADE, title TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'project', priority INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, done_at INTEGER, snoozed_until TEXT);
    CREATE TABLE touches (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE, day TEXT NOT NULL, at INTEGER NOT NULL);
    INSERT INTO sections (name, position, created_at) VALUES ('Music', 0, 1);
    INSERT INTO items (section_id, title, created_at) VALUES (1, 'Mix Monday', 1);
    PRAGMA user_version = 1;`);
  const file = tmpFile();
  fs.writeFileSync(file, Buffer.from(old.export()));
  const db = await openDatabase(file);
  assert.equal(db.snapshot().items[0].title, 'Mix Monday');
  assert.equal(db.snapshot().sections.length, 1, 'no default sections added on upgrade');
  const mm = db.snapshot().items.find((i) => i.title === 'Record a MM');
  assert.equal(mm.repeatDays, '1', 'Record a MM every Monday, in the existing Music section');
  assert.equal(mm.sectionId, 1);
  db.addMetric({ name: 'Mixes', kind: 'sum' });
  assert.equal(db.lifeSnapshot().metrics.length, 1);
});

test('recurring items: weekday lists are cleaned and a repeat is never a one-off', async () => {
  const db = await openDatabase(tmpFile());
  const sec = db.snapshot().sections[0].id;
  const mm = db.snapshot().items.find((i) => i.title === 'Record a MM');
  assert.equal(mm.repeatDays, '1');
  const id = db.addItem({ sectionId: sec, title: 'Stretch', kind: 'task', repeatDays: [5, 1, 1, 9] });
  let it = find(db, id);
  assert.equal(it.repeatDays, '1,5');
  assert.equal(it.kind, 'project');
  db.touch(id);
  assert.equal(find(db, id).doneAt, null, 'ticking a repeat does not finish it');
  assert.equal(find(db, id).recentDays.length, 1);
  db.updateItem(id, { repeatDays: '' });
  assert.equal(find(db, id).repeatDays, null);
  // reopening does not add a second Record a MM
  db.close();
});

test('next tiny step is saved, trimmed, cleared and survives delete/restore', async () => {
  const db = await openDatabase(tmpFile());
  const sec = db.snapshot().sections[2].id;
  const id = db.addItem({ sectionId: sec, title: 'Finish chorus' });
  db.updateItem(id, { nextStep: '  Open the session  ' });
  assert.equal(find(db, id).nextStep, 'Open the session');
  const item = find(db, id);
  db.deleteItem(id);
  db.restoreItem(item, []);
  assert.equal(find(db, id).nextStep, 'Open the session');
  db.updateItem(id, { nextStep: '   ' });
  assert.equal(find(db, id).nextStep, null);
});

test('quick capture goes to Inbox, or to a #section', async () => {
  const db = await openDatabase(tmpFile());
  const a = db.capture('Email the venue about speakers!');
  assert.equal(a.section, 'Inbox');
  const snap = db.snapshot();
  assert.equal(snap.sections[0].name, 'Inbox', 'Inbox is created at the top');
  assert.equal(find(db, a.id).priority, 1);
  assert.equal(find(db, a.id).title, 'Email the venue about speakers');
  const b = db.capture('#mus  Try a new chord on the bridge');
  assert.equal(b.section, 'Music');
  assert.equal(find(db, b.id).title, 'Try a new chord on the bridge');
  const c = db.capture('#nope keep the tag');
  assert.equal(c.section, 'Inbox');
  assert.equal(find(db, c.id).title, '#nope keep the tag');
  assert.equal(db.snapshot().sections.filter((s) => s.name === 'Inbox').length, 1);
  assert.throws(() => db.capture('   '), /Nothing/);
});

test('drag and drop: reorder, move between sections, reset, and section order', async () => {
  const db = await openDatabase(tmpFile());
  const [work, personal] = db.snapshot().sections;
  const a = db.addItem({ sectionId: work.id, title: 'A' });
  const b = db.addItem({ sectionId: work.id, title: 'B' });
  const c = db.addItem({ sectionId: personal.id, title: 'C' });
  assert.equal(find(db, a).position, null, 'new items have no manual slot');

  db.reorderItems(work.id, [b, c, a]); // C dragged in from Personal, between B and A
  assert.deepEqual([b, c, a].map((id) => [find(db, id).sectionId, find(db, id).position]),
    [[work.id, 0], [work.id, 1], [work.id, 2]]);

  db.updateItem(c, { sectionId: personal.id }); // moved with the file chips / edit form
  assert.equal(find(db, c).position, null, 'moving section clears the manual slot');
  db.updateItem(a, { title: 'A2' });
  assert.equal(find(db, a).position, 2, 'other edits keep it');

  db.clearOrder(work.id);
  assert.equal(find(db, a).position, null);
  assert.equal(find(db, b).position, null);

  const ids = db.snapshot().sections.map((s) => s.id).reverse();
  db.reorderSections(ids);
  assert.deepEqual(db.snapshot().sections.map((s) => s.id), ids);
  assert.throws(() => db.reorderItems(9999, [a]), /No such section/);
});

test('Phase 1: skips, energy, sessions and if-then cues', async () => {
  let t = new Date('2026-12-02T21:00:00').getTime();
  const db = await openDatabase(tmpFile(), { now: () => t });
  const sec = db.snapshot().sections[2].id;
  const id = db.addItem({ sectionId: sec, title: 'Finish chorus' });

  const skipId = db.skip(id);
  assert.equal(find(db, id).lastSkipped, t);
  assert.equal(find(db, id).skips14, 1);
  db.unskip(skipId);
  assert.equal(find(db, id).lastSkipped, null);

  assert.equal(db.snapshot().energy, null);
  db.setEnergy('low');
  assert.equal(db.snapshot().energy, 'low');
  assert.throws(() => db.setEnergy('sleepy'), /low, ok or high/);
  db.setEnergy(null);
  assert.equal(db.snapshot().energy, null);

  const sid = db.startSession(id, 10, 30);
  t += 23 * 60000;
  const done = db.endSession(sid);
  assert.equal(done.workedMin, 23);
  assert.equal(done.guessMin, 30);
  assert.equal(db.snapshot().sessions[0].guessMin, 30);

  db.updateItem(id, { cue: '  after the dog walk ', cueTime: '9:30' });
  assert.equal(find(db, id).cue, 'after the dog walk');
  assert.equal(find(db, id).cueTime, '09:30');
  db.updateItem(id, { cueTime: '25:00' });
  assert.equal(find(db, id).cueTime, null);
  db.updateItem(id, { cueTime: '21:23' });
  assert.deepEqual(db.cuesDue('21:23').map((x) => x.id), [id]);
  db.touch(id);
  assert.deepEqual(db.cuesDue('21:23'), [], 'no reminder once you have started today');
  db.close();
});
