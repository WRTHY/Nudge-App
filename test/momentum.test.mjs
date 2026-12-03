import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  momentumSettings, isPlaylistUrl, progress, badges, themes, newlyEarned, unlockLine, burst, bucketOf,
  learn, learnedBoost, LEARN_WEIGHTS, insights, novelty, LABELS, FOCUS_LABELS, wantsCheckIn, suggestOptions,
} from '../src/renderer/momentum.mjs';
import { suggest } from '../src/renderer/scoring.mjs';

const require = createRequire(import.meta.url);
const { openDatabase } = require('../src/main/db.js');
const ai = require('../src/main/ai.js');

const DAY = 86400000;
const at = (daysAgo, hour, now = Date.now()) => { const d = new Date(now - daysAgo * DAY); d.setHours(hour, 0, 0, 0); return d.getTime(); };
const key = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

test('settings: defaults on, bad values fall back', () => {
  assert.deepEqual(momentumSettings({}), { celebrations: true, learning: true, checkIn: true, novelty: true, accent: 'violet', playlist: '' });
  const s = momentumSettings({ celebrations: false, accent: 'neon', playlist: 'javascript:alert(1)' });
  assert.equal(s.celebrations, false);
  assert.equal(s.accent, 'violet');
  assert.equal(s.playlist, '');
});

test('playlist links: https and music app links only', () => {
  assert.ok(isPlaylistUrl('https://open.spotify.com/playlist/abc'));
  assert.ok(isPlaylistUrl('spotify:playlist:abc'));
  assert.ok(!isPlaylistUrl('http://example.com'));
  assert.ok(!isPlaylistUrl('file:///C:/Windows/system32/calc.exe'));
  assert.ok(!isPlaylistUrl('https://a b'));
});

test('progress: done of total, next open step and next milestone', () => {
  const steps = [
    { itemId: 1, title: 'Lyrics', milestone: 0, doneAt: 5 },
    { itemId: 1, title: 'Demo', milestone: 1, doneAt: null },
    { itemId: 1, title: 'Vocals', milestone: 0, doneAt: null },
    { itemId: 2, title: 'Other', milestone: 0, doneAt: null },
  ];
  const p = progress(steps, 1);
  assert.equal(p.done, 1);
  assert.equal(p.total, 3);
  assert.equal(p.pct, 33);
  assert.equal(p.next.title, 'Vocals');
  assert.equal(p.milestone.title, 'Demo');
  assert.equal(progress(steps, 3), null);
});

test('badges come from totals and the streak; themes unlock with them', () => {
  const list = badges({ totals: { sessions: 12, milestones: 0, steps: 3, lateSessions: 0, bestDayMin: 61, reviews: 0 }, streak: 7 });
  const by = Object.fromEntries(list.map((b) => [b.key, b]));
  assert.ok(by['first-start'].earned && by['ten-starts'].earned && by['week-streak'].earned && by['big-day'].earned);
  assert.ok(!by['fifty-starts'].earned);
  assert.equal(by['fifty-starts'].have, 12);
  assert.equal(by['big-day'].have, 60, 'progress is capped at the target');

  const fresh = newlyEarned(list, [{ key: 'first-start' }]).map((b) => b.key);
  assert.deepEqual(fresh, ['ten-starts', 'week-streak', 'big-day']);

  const th = Object.fromEntries(themes(['week-streak']).map((t) => [t.key, t]));
  assert.ok(th.violet.unlocked && th.sunset.unlocked);
  assert.ok(!th.ocean.unlocked);
  assert.equal(th.ocean.needs, 'Ten starts');
  assert.equal(unlockLine(['week-streak', 'big-day']), 'Badge unlocked: Full week and Big day. New theme: Sunset.');
});

test('a burst is the same for the same seed', () => {
  assert.deepEqual(burst(8, 3), burst(8, 3));
  assert.notDeepEqual(burst(8, 3), burst(8, 4));
  assert.equal(burst(10).length, 10);
});

test('parts of the day: late runs past midnight', () => {
  assert.equal(bucketOf(at(0, 9)), 'morning');
  assert.equal(bucketOf(at(0, 14)), 'afternoon');
  assert.equal(bucketOf(at(0, 19)), 'evening');
  assert.equal(bucketOf(at(0, 23)), 'late');
  assert.equal(bucketOf(at(0, 2)), 'late');
});

test('learning: a section that moves at this time of night gets a boost and a reason', () => {
  const now = at(0, 23);
  const touches = [2, 3, 4, 5, 6, 7, 8, 9, 10].map((d) => ({ itemId: 1, sectionId: 3, day: key(at(d, 23, now)), at: at(d, 23, now) }));
  touches.push({ itemId: 2, sectionId: 1, day: key(at(3, 12, now)), at: at(3, 12, now) });
  const model = learn({ touches, skips: [], energy: [] }, now);
  const music = learnedBoost({ id: 1, sectionId: 3 }, model, now);
  assert.equal(music.boost, LEARN_WEIGHTS.time);
  assert.equal(music.why, 'time');
  assert.equal(learnedBoost({ id: 2, sectionId: 1 }, model, now).boost, 0, 'too little data: no opinion');
  // In the morning the same habit counts against it.
  assert.ok(learnedBoost({ id: 1, sectionId: 3 }, model, at(0, 9)).boost < 0);
});

test('learning: things passed on at this time of day drop', () => {
  const now = at(0, 23);
  const model = learn({ touches: [], skips: [{ itemId: 5, at: at(1, 23, now) }, { itemId: 5, at: at(2, 23, now) }], energy: [] }, now);
  assert.equal(learnedBoost({ id: 5, sectionId: 1 }, model, now).boost, -LEARN_WEIGHTS.skipped);
});

test('suggestOptions plugs learning into suggest, and can be turned off', () => {
  const now = at(0, 23);
  const sections = [{ id: 1, name: 'Work' }, { id: 3, name: 'Music' }];
  const items = [
    { id: 1, sectionId: 3, title: 'Beat', kind: 'project', createdAt: now - 40 * DAY, lastTouched: at(2, 23, now) },
    { id: 2, sectionId: 1, title: 'Report', kind: 'project', createdAt: now - 40 * DAY, lastTouched: at(3, 12, now) },
  ];
  const touches = [2, 3, 4, 5, 6, 7, 8, 9, 10].map((d) => ({ itemId: 1, sectionId: 3, day: key(at(d, 23, now)), at: at(d, 23, now) }));
  const snap = { sections, items, energy: null, momentum: { touches, skips: [], energy: [] } };
  const on = suggest(items, sections, now, suggestOptions(snap, {}, now));
  assert.equal(on[0].item.title, 'Beat');
  assert.equal(on[0].reason, 'Music usually moves after 10 pm.');
  const off = suggest(items, sections, now, suggestOptions(snap, { learning: false }, now));
  assert.equal(off[0].item.title, 'Report');
});

test('insights: when a section moves, the busiest weekday, keeping going past the bell', () => {
  const now = at(0, 12);
  const sections = [{ id: 3, name: 'Music' }, { id: 1, name: 'Work' }];
  const touches = [];
  for (let d = 1; d <= 30; d++) touches.push({ itemId: 1, sectionId: 3, day: key(at(d, 23, now)), at: at(d, 23, now) });
  const sessions = [1, 2, 3, 4, 5].map((d) => ({ startedAt: at(d, 22, now), endedAt: at(d, 22, now) + 30 * 60000, plannedMin: 10 }));
  const list = insights({ momentum: { touches, energy: [] }, sessions, sections }, now);
  const texts = list.map((x) => x.text);
  assert.ok(texts.includes('Music mostly moves after 10 pm.'), texts.join(' | '));
  assert.ok(texts.some((t) => t.startsWith('Once you start, you keep going: sessions run 30 minutes')));
  assert.deepEqual(insights({ momentum: { touches: [], energy: [] }, sessions: [], sections }, now), []);
});

test('novelty: steady within a day, the originals when off', () => {
  assert.deepEqual(novelty('2026-12-02', true, 10), novelty('2026-12-02', true, 10));
  assert.deepEqual(novelty('2026-12-02', false), { label: 'Up next', focusLabel: 'Focusing', pattern: 'dots', mode: 'ring' });
  const seen = new Set(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'].map((d) => novelty(d, true, 21).label));
  assert.ok(seen.size > 1, 'the label changes from day to day');
  for (const d of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']) {
    assert.notEqual(novelty(d, true, 9).label, "Tonight's pick", 'no "tonight" in the morning');
    assert.ok(LABELS.includes(novelty(d, true, 21).label));
    assert.ok(FOCUS_LABELS.includes(novelty(d).focusLabel));
  }
});

test('check-in: needs a key, the setting and the evening', () => {
  assert.ok(wantsCheckIn({ settings: {}, hasKey: true, evening: true }));
  assert.ok(!wantsCheckIn({ settings: {}, hasKey: false, evening: true }));
  assert.ok(!wantsCheckIn({ settings: { checkIn: false }, hasKey: true, evening: true }));
  assert.ok(!wantsCheckIn({ settings: {}, hasKey: true, evening: false }));
});

test('check-in request sends only what it needs; the answer is cleaned up', () => {
  const req = ai.buildCheckIn({ phase: 'end', title: 'Finish the song', section: 'Music', step: 'Open the session', energy: 'low', minutes: 10, worked: 14, intent: 'Rough out the chorus', felt: 'Glad I started' });
  assert.equal(req.output_config.format.type, 'json_schema');
  assert.equal(req.messages[0].content, [
    'Moment: end of the session', 'Project: Finish the song', 'Area of life: Music', 'First step: Open the session',
    'Energy today: low', 'Planned length: 10 minutes', 'Worked: 14 minutes', 'What they meant to do: Rough out the chorus',
    'How the last session felt, in their words: Glad I started',
  ].join('\n'));
  const res = (o) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(o) }] });
  assert.deepEqual(ai.parseCheckIn(res({ message: '  Nice   work. ', step: ' Listen back ' })), { message: 'Nice work.', step: 'Listen back' });
  assert.throws(() => ai.parseCheckIn(res({ message: '', step: '' })), /empty/);
  assert.throws(() => ai.parseCheckIn({ stop_reason: 'refusal', content: [] }), /sat this one out/);
});

test('db: steps move the project, advance its first step, and milestones reach the journal', async () => {
  const db = await openDatabase(null);
  const sec = db.snapshot().sections[0].id;
  const id = db.addItem({ sectionId: sec, title: 'Album' });
  const a = db.addStep(id, 'Write lyrics');
  const m = db.addStep(id, 'Demo done', true);
  db.addStep(id, 'Record vocals');
  const item = () => db.snapshot().items.find((i) => i.id === id);
  assert.equal(item().nextStep, 'Write lyrics', 'the first step becomes the start-with step');

  const r = db.toggleStep(a, true);
  assert.deepEqual(r, { milestone: false, itemTitle: 'Album', title: 'Write lyrics', done: true, left: 2 });
  assert.equal(item().nextStep, 'Record vocals');
  assert.ok(item().lastTouched, 'ticking a step counts as working on it');

  assert.equal(db.toggleStep(m, true).milestone, true);
  assert.equal(db.lifeSnapshot().journal[0].milestone, 'Demo done (Album)');
  assert.equal(db.momentum().totals.milestones, 1);

  db.toggleStep(a, false);
  assert.equal(db.snapshot().steps.find((s) => s.id === a).doneAt, null);

  // Undo after deleting the project brings its steps back.
  const steps = db.snapshot().steps.filter((s) => s.itemId === id);
  const snapItem = item();
  db.deleteItem(id);
  const mine = () => db.snapshot().steps.filter((s) => s.itemId === id).length;
  assert.equal(mine(), 0);
  db.restoreItem(snapItem, [], steps);
  assert.equal(mine(), 3);
});

test('db: badges are recorded once', async () => {
  const db = await openDatabase(null);
  assert.deepEqual(db.unlock(['first-start', 'week-streak']), ['first-start', 'week-streak']);
  assert.deepEqual(db.unlock(['first-start', 'bad key!']), []);
  assert.equal(db.momentum().unlocks.length, 2);
});

test('suggestOptions ignores a stored energy level while the Energy check is off', () => {
  assert.equal(suggestOptions({ energy: 'low' }, { learning: false }).energy, null);
  assert.equal(suggestOptions({ energy: 'low' }, { learning: false, showEnergy: true }).energy, 'low');
});
