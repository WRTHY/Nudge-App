// Setups and packs (src/main/packs.js + db.exportSetup/importSetup/applyPack): a new install starts
// blank, the original personal setup comes back from packs, and a setup survives export + import.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openDatabase } = require('../src/main/db');
const packs = require('../src/main/packs');

const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nudge-setup-')), 'tracker.sqlite');

/** The original install's routine, as the classic starter makes it after every upgrade step. */
const CLASSIC_MIX = { title: 'Record a MM', section: 'Music', day: 1, time: '06:00', steps: ['Download music', 'Record mix', 'Edit mix', 'Render and upload video'] };

/** What matters about a setup, order-free where order doesn't matter. */
const shape = (s) => ({
  sections: [...s.sections].sort(),
  routines: s.routines.map((r) => `${r.section}/${r.title}/${r.repeatDays}/${r.cueTime}/${r.steps.join('|')}`).sort(),
  templates: s.templates.map((t) => `${t.trigger}/${t.title}/${t.section}/${t.kind}/${t.tickets}`).sort(),
  rewards: s.rewards.map((r) => `${r.label}/${r.size}`).sort(),
  metrics: s.metrics.map((m) => `${m.name}/${m.unit}/${m.kind}/${m.grp}/${m.grpGoal}`).sort(),
});

test('a blank new install has plain sections and the reward menu, nothing personal', async () => {
  const db = await openDatabase(tmpFile(), { starter: 'blank' });
  const s = db.snapshot();
  assert.deepEqual(s.sections.map((x) => x.name), ['Work', 'Personal']);
  assert.equal(s.items.length, 0, 'no Record a MM');
  assert.equal(s.templates.length, 0, 'no ticket template');
  assert.ok(db.exportSetup().rewards.length > 0, 'the starter rewards are generic and stay');
});

test('reopening a blank database never adds the classic rows later', async () => {
  const file = tmpFile();
  (await openDatabase(file, { starter: 'blank' })).close();
  const db = await openDatabase(file); // default starter is classic, but this file already exists
  assert.deepEqual(db.snapshot().sections.map((x) => x.name), ['Work', 'Personal']);
  assert.equal(db.snapshot().items.length, 0);
});

test('an existing classic install keeps everything it had', async () => {
  const file = tmpFile();
  (await openDatabase(file, { starter: 'classic' })).close();
  const db = await openDatabase(file, { starter: 'blank' }); // the app now asks for blank: too late, it exists
  const s = db.snapshot();
  assert.deepEqual(s.sections.map((x) => x.name), ['Work', 'Personal', 'Music']);
  assert.ok(s.items.find((i) => i.title === 'Record a MM'));
  assert.ok(s.templates.find((t) => t.trigger === 'review'));
});

test('packs on a blank install rebuild the classic setup', async () => {
  const classic = await openDatabase(tmpFile(), { starter: 'classic' });
  const blank = await openDatabase(tmpFile(), { starter: 'blank' });
  blank.applyPack('weekly-release', CLASSIC_MIX);
  blank.applyPack('work-tickets', { section: 'Work' });
  assert.deepEqual(shape(blank.exportSetup()), shape(classic.exportSetup()));
  const mm = blank.snapshot().items.find((i) => i.title === 'Record a MM');
  assert.equal(mm.nextStep, 'Download music');
  assert.equal(mm.cueTime, '06:00');
});

test('applying a pack twice adds nothing the second time', async () => {
  const db = await openDatabase(tmpFile(), { starter: 'blank' });
  const first = db.applyPack('weekly-release', {});
  const again = db.applyPack('weekly-release', {});
  assert.deepEqual(first.added, { sections: 1, routines: 1, templates: 0, rewards: 0, metrics: 0 });
  assert.deepEqual(again.added, { sections: 0, routines: 0, templates: 0, rewards: 0, metrics: 0 });
  const r = db.snapshot().items.find((i) => i.title === 'Weekly release');
  assert.equal(r.repeatDays, '1');
  assert.equal(db.snapshot().sections.find((x) => x.id === r.sectionId).name, 'Creative');
});

test('the body log pack only carries a setting', async () => {
  const db = await openDatabase(tmpFile(), { starter: 'blank' });
  const res = db.applyPack('body-log', { lifts: ['Squat', 'Press'], weighDay: 5, weightUnit: 'kg', distUnit: 'km' });
  assert.deepEqual(res.settings.bodyLog, { on: true, lifts: ['Squat', 'Press'], weighDay: 5, weightUnit: 'kg', distUnit: 'km' });
  assert.equal(db.snapshot().items.length, 0);
});

test('export then import on a fresh install gives the same setup', async () => {
  const src = await openDatabase(tmpFile(), { starter: 'classic' });
  src.addSection('Health');
  src.addReward('Slay the Spire run', 'big');
  src.addMetric({ name: 'Bench', unit: 'lb', kind: 'best', grp: '1000 lb club', grpGoal: 1000 });
  const file = JSON.parse(JSON.stringify({ ...src.exportSetup(), settings: { projectTime: '21:30', bodyLog: packs.CLASSIC_BODY, junk: 1 } }));
  const dst = await openDatabase(tmpFile(), { starter: 'blank' });
  const res = dst.importSetup(file);
  assert.deepEqual(shape(dst.exportSetup()), shape(src.exportSetup()));
  assert.deepEqual(res.settings, { projectTime: '21:30', bodyLog: packs.CLASSIC_BODY }, 'only setup settings, checked');
  assert.deepEqual(dst.importSetup(file).added, { sections: 0, routines: 0, templates: 0, rewards: 0, metrics: 0 }, 'a second import adds nothing');
});

test('a file that is not a setup is refused with a clear reason', async () => {
  const db = await openDatabase(tmpFile(), { starter: 'blank' });
  assert.throws(() => db.importSetup('not json'), /not JSON/);
  assert.throws(() => db.importSetup({ kind: 'other' }), /isn't a Nudge setup/);
  assert.throws(() => db.importSetup({ kind: packs.SETUP_KIND, version: 99 }), /newer Nudge/);
});

test('cleanBody keeps installs without the setting on the classic body log', () => {
  assert.deepEqual(packs.cleanBody(undefined), packs.CLASSIC_BODY);
  assert.deepEqual(packs.cleanBody({ on: false }).on, false);
  assert.deepEqual(packs.cleanBody({ lifts: ['a', 'a', ''], weightUnit: 'stone' }).lifts, ['a']);
  assert.equal(packs.cleanBody({ weightUnit: 'stone' }).weightUnit, 'lb');
});

test('unknown starters and packs throw', async () => {
  await assert.rejects(openDatabase(tmpFile(), { starter: 'james' }), /Unknown starter/);
  assert.throws(() => packs.packSetup('nope'), /Unknown pack/);
});
