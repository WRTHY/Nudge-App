const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openDatabase } = require('../src/main/db');
const { createSync, mergeRow, syncDir, isFresh, clearForJoin } = require('../src/main/sync');

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));

/** A PC: its own database file, its own clock, and a sync to the shared folder. */
async function pc(folder, id, t0 = new Date('2026-12-01T10:00:00').getTime()) {
  const clock = { t: t0 };
  const db = await openDatabase(path.join(tmp('nudge-pc-'), 'tracker.sqlite'), { now: () => clock.t });
  const s = createSync(db, { folder, deviceId: id, deviceName: id, now: () => clock.t });
  return { db, s, clock, sync: () => s.sync() };
}
const byTitle = (db, title) => db.snapshot().items.find((i) => i.title === title);
const sectionId = (db, name) => db.snapshot().sections.find((s) => s.name === name).id;
/** Everything that should match between two PCs, without the local number ids. */
function picture(db) {
  const snap = db.snapshot();
  const sec = new Map(snap.sections.map((s) => [s.id, s.name]));
  return {
    sections: snap.sections.map((s) => s.name).sort(),
    items: snap.items.map((i) => `${sec.get(i.sectionId)}/${i.title}/${i.doneAt ?? '-'}/${i.priority}/${i.nextStep ?? '-'}/${i.touches30}`).sort(),
    steps: snap.steps.map((s) => `${snap.items.find((i) => i.id === s.itemId).title}/${s.title}/${s.doneAt ?? '-'}`).sort(),
    rewards: snap.rhythm.rewards.map((r) => r.label).sort(),
    energy: db.energyHistory(400),
  };
}
async function pair() {
  const folder = tmp('nudge-sync-');
  const a = await pc(folder, 'pc-a');
  const b = await pc(folder, 'pc-b');
  return { folder, a, b };
}
/** A joins first; B is a fresh install that takes the synced copy. */
async function joined() {
  const p = await pair();
  p.a.sync();
  assert.ok(isFresh(p.b.db));
  clearForJoin(p.b.db);
  p.b.sync();
  return p;
}

test('a fresh PC joining takes the synced copy exactly', async () => {
  const { a, b } = await pair();
  const id = a.db.addItem({ sectionId: sectionId(a.db, 'Music'), title: 'Finish chorus', priority: 1 });
  a.db.addStep(id, 'Write hook');
  a.db.touch(id);
  a.db.setEnergy('high');
  a.sync();
  clearForJoin(b.db);
  const r = b.sync();
  assert.ok(r.applied > 0);
  assert.deepEqual(r.devices.map((d) => d.name), ['pc-a']);
  assert.deepEqual(picture(b.db), picture(a.db));
  assert.equal(byTitle(b.db, 'Finish chorus').nextStep, 'Write hook');
});

test('files live in a Nudge Sync folder, one per PC', async () => {
  const { folder, a, b } = await joined();
  assert.equal(syncDir(folder), path.join(folder, 'Nudge Sync'));
  assert.equal(syncDir(path.join(folder, 'Nudge Sync')), path.join(folder, 'Nudge Sync'));
  assert.deepEqual(fs.readdirSync(path.join(folder, 'Nudge Sync', 'devices')).sort(), ['pc-a.json', 'pc-b.json']);
  const file = JSON.parse(fs.readFileSync(a.s.ownFile, 'utf8'));
  assert.equal(file.format, 1);
  assert.ok(Object.keys(file.tables.sections).length === 3);
  void b;
});

test('offline edits to different fields on two PCs both survive', async () => {
  const { a, b } = await joined();
  const ida = a.db.addItem({ sectionId: sectionId(a.db, 'Work'), title: 'Q4 plan' });
  a.sync(); b.sync();
  const idb = byTitle(b.db, 'Q4 plan').id;
  a.clock.t += 60000; b.clock.t += 60000;
  a.db.updateItem(ida, { title: 'Q4 plan v2' });
  b.db.updateItem(idb, { priority: 1 });
  b.sync(); a.sync(); b.sync();
  for (const db of [a.db, b.db]) {
    const it = byTitle(db, 'Q4 plan v2');
    assert.ok(it, 'title from A');
    assert.equal(it.priority, 1, 'priority from B');
  }
  assert.deepEqual(picture(a.db), picture(b.db));
});

test('the same field edited on both: the later edit wins on both PCs', async () => {
  const { a, b } = await joined();
  const ida = a.db.addItem({ sectionId: sectionId(a.db, 'Work'), title: 'Draft' });
  a.sync(); b.sync();
  const idb = byTitle(b.db, 'Draft').id;
  a.clock.t += 1000; a.db.updateItem(ida, { title: 'Draft from A' });
  b.clock.t += 5000; b.db.updateItem(idb, { title: 'Draft from B' });
  a.sync(); b.sync(); a.sync();
  assert.ok(byTitle(a.db, 'Draft from B'));
  assert.ok(byTitle(b.db, 'Draft from B'));
});

test('new things made offline on both PCs all arrive, with their touches and steps', async () => {
  const { a, b } = await joined();
  const x = a.db.addItem({ sectionId: sectionId(a.db, 'Music'), title: 'Beat tape' });
  a.db.touch(x); a.db.addStep(x, 'Pick samples');
  const y = b.db.addItem({ sectionId: sectionId(b.db, 'Personal'), title: 'Book dentist', kind: 'task' });
  b.db.touch(y);
  a.sync(); b.sync(); a.sync();
  assert.deepEqual(picture(a.db), picture(b.db));
  assert.equal(byTitle(a.db, 'Book dentist').doneAt != null, true);
  assert.equal(byTitle(b.db, 'Beat tape').touches30, 1);
});

test('a delete wins over an edit made elsewhere, and takes its touches and steps with it', async () => {
  const { a, b } = await joined();
  const ida = a.db.addItem({ sectionId: sectionId(a.db, 'Work'), title: 'Old idea' });
  a.db.touch(ida); a.db.addStep(ida, 'Step');
  a.sync(); b.sync();
  a.db.deleteItem(ida);
  b.clock.t += 60000;
  b.db.updateItem(byTitle(b.db, 'Old idea').id, { priority: 1 });
  a.sync(); b.sync(); a.sync();
  assert.equal(byTitle(a.db, 'Old idea'), undefined);
  assert.equal(byTitle(b.db, 'Old idea'), undefined);
  assert.equal(b.db.snapshot().steps.length, a.db.snapshot().steps.length);
  assert.deepEqual(picture(a.db), picture(b.db));
});

test('deleting a section on one PC removes its projects on the other', async () => {
  const { a, b } = await joined();
  const sec = a.db.addSection('Side gigs');
  a.db.addItem({ sectionId: sec, title: 'Logo for Sam' });
  a.sync(); b.sync();
  assert.ok(byTitle(b.db, 'Logo for Sam'));
  b.db.deleteSection(sectionId(b.db, 'Side gigs'));
  b.sync(); a.sync();
  assert.equal(byTitle(a.db, 'Logo for Sam'), undefined);
  assert.deepEqual(picture(a.db), picture(b.db));
});

test('two PCs that both made a "Gym" section end up with one, holding both projects', async () => {
  const { a, b } = await joined();
  const ga = a.db.addSection('Gym');
  a.db.addItem({ sectionId: ga, title: 'Deadlift PR' });
  const gb = b.db.addSection('Gym');
  b.db.addItem({ sectionId: gb, title: 'Run 5k' });
  a.sync(); b.sync(); a.sync(); b.sync();
  for (const db of [a.db, b.db]) {
    const snap = db.snapshot();
    const gyms = snap.sections.filter((s) => s.name === 'Gym');
    assert.equal(gyms.length, 1);
    assert.deepEqual(snap.items.filter((i) => i.sectionId === gyms[0].id).map((i) => i.title).sort(), ['Deadlift PR', 'Run 5k']);
  }
  assert.deepEqual(picture(a.db), picture(b.db));
});

test('merging two PCs that both have history keeps everything (default sections merge, nothing lost)', async () => {
  const { a, b } = await pair();
  const x = a.db.addItem({ sectionId: sectionId(a.db, 'Work'), title: 'From A' });
  a.db.touch(x);
  const y = b.db.addItem({ sectionId: sectionId(b.db, 'Work'), title: 'From B' });
  b.db.touch(y);
  a.sync(); b.sync(); a.sync(); b.sync();
  for (const db of [a.db, b.db]) {
    const snap = db.snapshot();
    assert.deepEqual(snap.sections.map((s) => s.name).sort(), ['Music', 'Personal', 'Work']);
    assert.equal(snap.items.filter((i) => i.title === 'Record a MM').length, 1, 'the starter routine is one, not two');
    assert.equal(snap.rhythm.rewards.length, 4, 'starter rewards are not doubled');
    const work = sectionId(db, 'Work');
    assert.deepEqual(snap.items.filter((i) => i.sectionId === work).map((i) => i.title).sort(), ['From A', 'From B']);
  }
  assert.deepEqual(picture(a.db), picture(b.db));
});

test('natural-key rows (energy, moments, journal, badges) merge by their key', async () => {
  const { a, b } = await joined();
  a.db.setEnergy('low');
  b.clock.t += 1000; b.db.setEnergy('high');
  a.db.markMoment('launch', '2026-12-01');
  b.db.setJournal('2026-11-30', { events: 'Gig on Friday' });
  b.db.unlock(['first-start']);
  a.sync(); b.sync(); a.sync();
  for (const db of [a.db, b.db]) {
    assert.equal(db.snapshot().energy, 'high');
    assert.ok(db.momentDone('launch', '2026-12-01'));
    assert.equal(db.lifeSnapshot().journal.find((j) => j.week === '2026-11-30').events, 'Gig on Friday');
    assert.deepEqual(db.momentum().unlocks.map((u) => u.key), ['first-start']);
  }
});

test('measurements and their entries sync, linked to the right project', async () => {
  const { a, b } = await joined();
  const proj = a.db.addItem({ sectionId: sectionId(a.db, 'Personal'), title: 'Get strong' });
  const m = a.db.addMetric({ name: 'Bench', unit: 'lb', kind: 'best', grp: 'Lifts', itemId: proj });
  a.db.logEntry(m, 225, '2026-12-01');
  a.sync(); b.sync();
  const life = b.db.lifeSnapshot();
  const bench = life.metrics.find((x) => x.name === 'Bench');
  assert.equal(bench.itemId, byTitle(b.db, 'Get strong').id);
  assert.deepEqual(life.entries.filter((e) => e.metricId === bench.id).map((e) => e.value), [225]);
});

test('the same day\'s templated project made on both PCs is one project, not two', async () => {
  const { a, b } = await joined();
  a.db.addTemplate({ trigger: 'standup', title: 'Standup {date}', kind: 'project', steps: 'Notes\nPost', repeatDays: '1,2,3,4,5', sectionId: sectionId(a.db, 'Work') });
  a.sync(); b.sync();
  const tue = new Date('2026-12-01T09:00:00').getTime();
  assert.equal(a.db.makeDueTemplates(tue).length, 1);
  assert.equal(b.db.makeDueTemplates(tue).length, 1);
  a.sync(); b.sync(); a.sync();
  for (const db of [a.db, b.db]) {
    const snap = db.snapshot();
    assert.equal(snap.items.filter((i) => i.title.startsWith('Standup')).length, 1);
    assert.equal(snap.steps.filter((s) => s.title === 'Notes').length, 1);
  }
});

test('nothing changed: a pass applies nothing and leaves the file alone', async () => {
  const { a, b } = await joined();
  a.sync();
  const before = fs.statSync(a.s.ownFile).mtimeMs;
  const r = a.sync();
  assert.equal(r.applied, 0);
  assert.equal(fs.statSync(a.s.ownFile).mtimeMs, before);
  void b;
});

test('a half-downloaded file from another PC is skipped, not fatal', async () => {
  const { folder, a, b } = await joined();
  fs.writeFileSync(path.join(folder, 'Nudge Sync', 'devices', 'pc-c.json'), '{"format":1,"tab');
  assert.doesNotThrow(() => a.sync());
  void b;
});

test('sync state survives a restart: reopening picks up where it left off', async () => {
  const folder = tmp('nudge-sync-');
  const file = path.join(tmp('nudge-pc-'), 'tracker.sqlite');
  let db = await openDatabase(file);
  let s = createSync(db, { folder, deviceId: 'pc-a' });
  const id = db.addItem({ sectionId: sectionId(db, 'Work'), title: 'Keep me' });
  s.sync();
  db.close();
  db = await openDatabase(file);
  s = createSync(db, { folder, deviceId: 'pc-a' });
  assert.equal(s.sync().applied, 0);
  db.deleteItem(id);
  s.sync();
  const saved = JSON.parse(fs.readFileSync(s.ownFile, 'utf8'));
  const row = Object.values(saved.tables.items).find((r) => r.f.title === 'Keep me');
  assert.ok(row.d, 'the delete was recorded as a tombstone');
});

test('a newer Nudge\'s extra fields pass through untouched', async () => {
  const { folder, a, b } = await joined();
  a.db.addItem({ sectionId: sectionId(a.db, 'Work'), title: 'Future' });
  a.sync();
  // PC A "upgrades": its file gains a field this version doesn't know.
  const f = JSON.parse(fs.readFileSync(a.s.ownFile, 'utf8'));
  const [gid, row] = Object.entries(f.tables.items).find(([, r]) => r.f.title === 'Future');
  row.f.colour = 'teal'; row.t.colour = row.t.title;
  fs.writeFileSync(a.s.ownFile, JSON.stringify(f));
  b.sync();
  assert.ok(byTitle(b.db, 'Future'));
  const mine = JSON.parse(fs.readFileSync(b.s.ownFile, 'utf8'));
  assert.equal(mine.tables.items[gid].f.colour, 'teal');
  void folder;
});

test('mergeRow: newest stamp per field wins, deletes stick', () => {
  const a = { f: { title: 'A', p: 0 }, t: { title: '1', p: '3' }, d: null };
  const b = { f: { title: 'B', p: 1 }, t: { title: '2', p: '2' }, d: null };
  assert.deepEqual(mergeRow(a, b).f, { title: 'B', p: 0 });
  assert.deepEqual(mergeRow(a, b), mergeRow(b, a));
  assert.equal(mergeRow(a, { ...b, d: '1' }).d, '1');
});

test('three PCs doing random things offline always end up the same', async () => {
  for (let seed = 1; seed <= 12; seed++) {
    let r = seed * 7919;
    const rnd = (n) => { r = (r * 48271) % 2147483647; return r % n; };
    const folder = tmp('nudge-fuzz-');
    const pcs = [await pc(folder, 'pc-a'), await pc(folder, 'pc-b'), await pc(folder, 'pc-c')];
    pcs[0].sync();
    for (const p of pcs.slice(1)) { clearForJoin(p.db); p.sync(); }
    for (let step = 0; step < 60; step++) {
      const p = pcs[rnd(3)];
      p.clock.t += 1000 + rnd(5000);
      const snap = p.db.snapshot();
      const items = snap.items;
      const it = items.length ? items[rnd(items.length)] : null;
      const secs = snap.sections;
      try {
        switch (rnd(11)) {
          case 0: case 1: p.db.addItem({ sectionId: secs[rnd(secs.length)].id, title: `Item ${seed}-${step}` }); break;
          case 2: if (it) p.db.updateItem(it.id, { title: `${it.title}*` }); break;
          case 3: if (it) p.db.touch(it.id); break;
          case 4: if (it && rnd(3) === 0) p.db.deleteItem(it.id); break;
          case 5: if (it) p.db.addStep(it.id, `Step ${step}`); break;
          case 6: p.db.addSection(['Gym', 'Side', 'Study'][rnd(3)]); break;
          case 7: if (secs.length > 2 && rnd(4) === 0) p.db.deleteSection(secs[rnd(secs.length)].id); break;
          case 8: if (it) p.db.updateItem(it.id, { sectionId: secs[rnd(secs.length)].id }); break;
          case 9: p.db.reorderSections([...secs].reverse().map((s) => s.id)); break;
          default: p.sync();
        }
      } catch (e) { if (!/UNIQUE|already/.test(e.message)) throw e; }
    }
    for (let round = 0; round < 3; round++) for (const p of pcs) p.sync();
    const want = picture(pcs[0].db);
    for (const p of pcs.slice(1)) assert.deepEqual(picture(p.db), want, `seed ${seed}`);
    const order = (db) => db.snapshot().sections.map((s) => s.name);
    for (const p of pcs.slice(1)) assert.deepEqual(order(p.db), order(pcs[0].db), `section order, seed ${seed}`);
  }
});
