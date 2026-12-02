import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  timeLeft, goalStatus, sortGoals, yearWeeks, dayIndex, cellLabel, cellLevel,
  parseDay, parseSocialCsv, socialGrowth, reviewContext, platformLabel,
} from '../src/renderer/horizon.mjs';

const require = createRequire(import.meta.url);
const { openDatabase } = require('../src/main/db.js');
const ai = require('../src/main/ai.js');

const goal = (g) => ({ starts: '2026-01-01', due: '2026-12-31', dir: 'up', doneAt: null, ...g });
const entry = (metricId, day, value, id = Math.random()) => ({ id, metricId, day, value });

test('timeLeft: months, weeks, days, today and past', () => {
  assert.equal(timeLeft('2026-01-01', '2026-12-31'), '12 months left');
  assert.equal(timeLeft('2026-12-01', '2026-12-29'), '4 weeks left');
  assert.equal(timeLeft('2026-12-01', '2026-12-02'), '1 day left');
  assert.equal(timeLeft('2026-12-01', '2026-12-01'), 'Due today');
  assert.equal(timeLeft('2026-12-02', '2026-12-01'), 'Ended yesterday');
  assert.equal(timeLeft('2026-12-05', '2026-12-01'), 'Ended 4 days ago');
});

test('goals: a running total is on pace, ahead or behind against an even pace, with a weekly pace', () => {
  const metrics = [{ id: 1, name: 'Run', unit: 'mi', kind: 'sum' }];
  const g = goal({ kind: 'metric', metricId: 1, target: 365 });
  const at = (miles) => goalStatus(g, { metrics, entries: [entry(1, '2026-03-01', miles)] }, '2026-07-02'); // about half way
  const on = at(182);
  assert.equal(on.state, 'on-pace');
  assert.equal(on.text, '182 of 365 mi');
  assert.match(on.pace, /^About 7(\.\d)? mi a week gets you there\.$/);
  assert.equal(at(300).state, 'ahead');
  assert.equal(at(80).state, 'behind');
  assert.equal(at(365).state, 'achieved');
  assert.equal(at(365).pace, '', 'no pace line once it is done');
  // Entries outside the goal's window don't count.
  const s = goalStatus(g, { metrics, entries: [entry(1, '2025-12-31', 500)] }, '2026-07-02');
  assert.equal(s.state, 'behind');
});

test('goals: nothing logged yet waits; past the date and not reached ends', () => {
  const metrics = [{ id: 1, name: 'Bench', unit: 'lb', kind: 'best' }];
  const g = goal({ kind: 'metric', metricId: 1, target: 225 });
  assert.equal(goalStatus(g, { metrics, entries: [] }, '2026-02-01').state, 'waiting');
  assert.equal(goalStatus(g, { metrics, entries: [] }, '2026-02-01').text, 'Nothing logged yet');
  assert.equal(goalStatus(g, { metrics, entries: [entry(1, '2026-05-01', 200)] }, '2027-01-03').state, 'missed');
  assert.equal(goalStatus({ ...g, doneAt: 1 }, { metrics, entries: [] }, '2027-01-03').state, 'achieved');
});

test('goals: a latest value counts from where you started, both up and down', () => {
  const weight = [{ id: 2, name: 'Weight', unit: 'lb', kind: 'latest' }];
  const down = goal({ kind: 'metric', metricId: 2, target: 180, dir: 'down' });
  const entries = [entry(2, '2025-12-20', 200), entry(2, '2026-07-01', 190)];
  const s = goalStatus(down, { metrics: weight, entries }, '2026-07-02');
  assert.equal(s.pct, 0.5);
  assert.equal(s.text, '190 lb now, goal 180');
  assert.equal(s.state, 'on-pace');

  const subs = [{ id: 3, name: 'Subscribers', unit: '', kind: 'latest' }];
  const up = goal({ kind: 'metric', metricId: 3, target: 2000 });
  const s2 = goalStatus(up, { metrics: subs, entries: [entry(3, '2025-12-31', 1000), entry(3, '2026-07-01', 1250)] }, '2026-07-02');
  assert.equal(s2.pct, 0.25);
  assert.equal(s2.state, 'behind');
});

test('goals: a group adds up each lift\'s best, keeping old bests for lifts not re-tested', () => {
  const metrics = [
    { id: 1, name: 'Squat', unit: 'lb', kind: 'best', grp: '1000 lb club' },
    { id: 2, name: 'Bench', unit: 'lb', kind: 'best', grp: '1000 lb club' },
    { id: 3, name: 'Deadlift', unit: 'lb', kind: 'best', grp: '1000 lb club' },
  ];
  const g = goal({ kind: 'group', grp: '1000 lb club', target: 1000 });
  const entries = [entry(1, '2026-03-01', 300), entry(1, '2026-05-01', 315), entry(2, '2026-04-01', 225), entry(3, '2025-11-01', 365)];
  const s = goalStatus(g, { metrics, entries }, '2026-07-02');
  assert.equal(s.value, 905);
  assert.equal(s.text, '905 of 1,000 lb across 3');
  assert.equal(s.state, 'ahead');
});

test('goals: a project goal follows its steps, or being done', () => {
  const g = goal({ kind: 'project', itemId: 7, target: null });
  const steps = [{ itemId: 7, doneAt: 1, milestone: 0, title: 'a' }, { itemId: 7, doneAt: null, milestone: 1, title: 'Mixed' }];
  const s = goalStatus(g, { metrics: [], entries: [], items: [{ id: 7 }], steps }, '2026-03-01');
  assert.equal(s.pct, 0.5);
  assert.equal(s.text, '1 of 2 steps · next milestone: Mixed');
  assert.equal(goalStatus(g, { metrics: [], entries: [], items: [{ id: 7, doneAt: 5 }], steps }, '2026-03-01').state, 'achieved');
  assert.equal(goalStatus(g, { metrics: [], entries: [], items: [{ id: 7 }], steps: [] }, '2026-03-01').text, 'Add steps to the project to see progress');
});

test('goals: behind comes first, achieved last', () => {
  const list = ['achieved', 'ahead', 'behind', 'on-pace'].map((state, i) => ({ goal: { due: `2026-0${i + 1}-01` }, status: { state } }));
  assert.deepEqual(sortGoals(list).map((x) => x.status.state), ['behind', 'on-pace', 'ahead', 'achieved']);
});

test('year view: weeks start on Monday and cover the whole year', () => {
  const w = yearWeeks(2026);
  assert.equal(w[0].week, '2025-12-29');
  assert.equal(w[0].days[3], '2026-01-01');
  assert.ok(w[w.length - 1].days.includes('2026-12-31'));
  assert.equal(w.length, 53);
});

test('year view: a day knows what was logged and what moved', () => {
  const data = {
    metrics: [{ id: 1, name: 'Run', unit: 'mi', kind: 'sum' }, { id: 2, name: 'Old', unit: '', archived: 1 }],
    entries: [entry(1, '2026-03-02', 3.1, 10), entry(2, '2026-03-02', 9, 11)],
    touched: [{ day: '2026-03-02', title: 'EP' }, { day: '2026-03-03', title: 'EP' }, { day: '2026-03-03', title: 'Site' }],
  };
  const idx = dayIndex(data);
  assert.deepEqual(idx.get('2026-03-02').entries.map((e) => e.name), ['Run'], 'archived measurements are left out');
  assert.equal(cellLabel(idx.get('2026-03-02')), '3.1mi');
  assert.equal(cellLabel(idx.get('2026-03-03')), '••');
  assert.equal(cellLevel(idx.get('2026-03-02')), 2);
  assert.equal(cellLevel(undefined), 0);
  assert.equal(cellLabel(undefined), '');
});

test('social: dates in the formats exports use', () => {
  assert.equal(parseDay('2026-11-01'), '2026-11-01');
  assert.equal(parseDay('2026/11/1'), '2026-11-01');
  assert.equal(parseDay('11/01/2026'), '2026-11-01');
  assert.equal(parseDay('Nov 1, 2026'), '2026-11-01');
  assert.equal(parseDay('"2026-11-01T00:00:00Z"'), '2026-11-01');
  assert.equal(parseDay('2026-02-30'), null);
  assert.equal(parseDay('followers'), null);
  assert.equal(platformLabel('tiktok'), 'TikTok');
});

test('social: a CSV with a header picks the follower column', () => {
  const { rows, skipped } = parseSocialCsv('Date,Views,Followers\n2026-11-01,900,"1,200"\n2026-11-02,1000,1210\nTotal,,\n');
  assert.deepEqual(rows, [{ day: '2026-11-01', value: 1200 }, { day: '2026-11-02', value: 1210 }]);
  assert.equal(skipped, 1);
  const bare = parseSocialCsv('11/01/2026;50\n11/02/2026;55');
  assert.deepEqual(bare.rows, [{ day: '2026-11-01', value: 50 }, { day: '2026-11-02', value: 55 }]);
  assert.deepEqual(parseSocialCsv(''), { rows: [], skipped: 0 });
});

test('social: growth over 30 days', () => {
  const es = [entry(1, '2026-10-01', 100), entry(1, '2026-11-01', 150), entry(1, '2026-12-01', 210)];
  assert.deepEqual(socialGrowth(1, es, '2026-12-01'), { now: 210, change: 60 });
  assert.deepEqual(socialGrowth(1, [entry(1, '2026-12-01', 5)], '2026-12-01'), { now: 5, change: null });
  assert.equal(socialGrowth(2, es, '2026-12-01'), null);
});

test('AI review: the context lists the week, goals and projects by id, nothing more', () => {
  const text = reviewContext({
    back: { moved: 3, sessions: 2, minutes: 45, quiet: ['Music'] },
    candidates: [{ id: 4, title: 'EP', section: 'Music', idle: 12, step: 'Open the session' }, { id: 9, title: 'Site', section: 'Work', idle: null, step: '' }],
    goals: [{ title: 'Run 500 mi', state: 'behind', text: '120 of 500 mi', left: '5 months left' }],
    journalLine: 'Busy week at work',
    stuck: ['Taxes'],
  });
  assert.match(text, /^Last 7 days: 3 things moved, 2 focus sessions \(45 min\)\./);
  assert.match(text, /Sections that went quiet: Music\./);
  assert.match(text, /Their journal line for the week: Busy week at work/);
  assert.match(text, /Passed on a lot: Taxes\./);
  assert.match(text, /- Run 500 mi: Behind, 120 of 500 mi, 5 months left/);
  assert.match(text, /- 4: EP \| Music \| 12 days \| Open the session/);
  assert.match(text, /- 9: Site \| Work \| never touched \| no first step/);
});

test('AI review: the request carries the context and the last turns', () => {
  const history = Array.from({ length: 14 }, (_, i) => ({ role: i % 2 ? 'user' : 'assistant', content: `t${i}` }));
  const req = ai.buildReview({ context: 'CTX', history });
  assert.equal(req.messages[0].content, 'CTX');
  assert.equal(req.messages.length, 11);
  assert.equal(req.messages[1].content, 't4');
  assert.equal(req.output_config.format.type, 'json_schema');
  assert.match(req.system, /weekly review/);
});

test('AI review: only offered ids, no repeats, at most three', () => {
  const res = (data, extra = {}) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(data) }], ...extra });
  const out = ai.parseReview(res({ message: '  Good  week. ', picks: [{ id: 1, step: 'a' }, { id: 99, step: 'x' }, { id: 1, step: 'b' }, { id: 2, step: 'c' }, { id: 3, step: 'd' }, { id: 4, step: 'e' }] }), [1, 2, 3, 4]);
  assert.equal(out.message, 'Good week.');
  assert.deepEqual(out.picks.map((p) => p.id), [1, 2, 3]);
  assert.throws(() => ai.parseReview(res({ message: '', picks: [] }), []), /empty reply/);
  assert.throws(() => ai.parseReview({ stop_reason: 'refusal', content: [] }, []), /declined/);
  assert.throws(() => ai.parseReview({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'nope' }] }, []), /unexpected/);
});

test('db: goals are validated, saved, achieved and deleted with what they track', async () => {
  const db = await openDatabase(null);
  const run = db.addMetric({ name: 'Run', unit: 'mi', kind: 'sum' });
  assert.throws(() => db.addGoal({ title: '', kind: 'metric', metricId: run, target: 5, due: '2026-12-31' }), /Name the goal/);
  assert.throws(() => db.addGoal({ title: 'x', kind: 'metric', metricId: run, due: '2026-12-31' }), /number to reach/);
  assert.throws(() => db.addGoal({ title: 'x', kind: 'metric', metricId: run, target: 5, starts: '2026-06-01', due: '2026-01-01' }), /after the start/);
  assert.throws(() => db.addGoal({ title: 'x', kind: 'group', target: 5, due: '2026-12-31' }), /Pick a group/);
  const id = db.addGoal({ title: 'Run 500 miles', kind: 'metric', metricId: run, target: '500', starts: '2026-01-01', due: '2026-12-31' });
  let g = db.lifeSnapshot().goals.find((x) => x.id === id);
  assert.equal(g.target, 500);
  assert.equal(g.metricId, run);
  db.updateGoal(id, { target: 400 });
  db.achieveGoal(id, true);
  g = db.lifeSnapshot().goals.find((x) => x.id === id);
  assert.equal(g.target, 400);
  assert.ok(g.doneAt);
  db.achieveGoal(id, false);
  assert.equal(db.lifeSnapshot().goals[0].doneAt, null);
  assert.equal(db.exportJson().goals.length, 1, 'backups include goals');
  db.deleteMetric(run);
  assert.equal(db.lifeSnapshot().goals.length, 0);
});

test('db: social accounts take typed numbers and CSV imports, and re-imports never touch typed days', async () => {
  const db = await openDatabase(null);
  const ig = db.addSocial('instagram', 'Instagram followers');
  assert.throws(() => db.addSocial('tiktok', 'Instagram followers'), /already a measurement/);
  assert.throws(() => db.addSocial('tiktok', '  '), /Name the account/);
  const m = db.lifeSnapshot().metrics.find((x) => x.id === ig);
  assert.equal(m.social, 'instagram');
  assert.equal(m.grp, 'Social');
  assert.equal(m.kind, 'latest');

  db.logEntry(ig, 1300, '2026-11-02');
  assert.equal(db.importSocial(ig, [{ day: '2026-11-01', value: 1200 }, { day: '2026-11-02', value: 1250 }, { day: 'bad', value: 1 }]), 1);
  assert.equal(db.importSocial(ig, [{ day: '2026-10-31', value: 1190 }, { day: '2026-11-01', value: 1201 }]), 2, 'a re-import replaces the last one');
  const es = db.lifeSnapshot().entries.filter((e) => e.metricId === ig).sort((a, b) => (a.day < b.day ? -1 : 1));
  assert.deepEqual(es.map((e) => [e.day, e.value]), [['2026-10-31', 1190], ['2026-11-01', 1201], ['2026-11-02', 1300]]);
  const plain = db.addMetric({ name: 'Run' });
  assert.throws(() => db.importSocial(plain, []), /not a social measurement/);
});

test('db: the life snapshot lists which projects moved on which day', async () => {
  const db = await openDatabase(null);
  const sec = db.snapshot().sections[0].id;
  const id = db.addItem({ sectionId: sec, title: 'EP' });
  db.touch(id);
  const t = db.lifeSnapshot().touched.find((x) => x.itemId === id);
  assert.equal(t.title, 'EP');
  assert.match(t.day, /^\d{4}-\d{2}-\d{2}$/);
});
