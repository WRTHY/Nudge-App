import test from 'node:test';
import assert from 'node:assert/strict';
import { mondayOf, weekOf, addDays, dayPlan, weekCounts, workoutFor, weighIn, dayTitle, bodyMetrics } from '../src/renderer/week.mjs';

// Thu Dec 3 2026; that week runs Mon Nov 30 to Sun Dec 6.
const TODAY = '2026-12-03';

test('weeks run Monday to Sunday', () => {
  assert.equal(mondayOf(TODAY), '2026-11-30');
  assert.equal(mondayOf('2026-11-30'), '2026-11-30');
  assert.equal(mondayOf('2026-12-06'), '2026-11-30', 'Sunday belongs to the week before it');
  assert.deepEqual(weekOf(TODAY), ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays(TODAY, -7), '2026-11-26');
});

const items = [
  { id: 1, title: 'Record a MM', repeatDays: '1', cueTime: '06:00' },
  { id: 2, title: 'Fix flaky test', due: '2026-12-03T17:00' },
  { id: 3, title: 'Plan', due: '2026-12-03T09:00' },
  { id: 4, title: 'Late report', due: '2026-12-01T12:00' },
  { id: 5, title: 'Finished', due: '2026-12-03T10:00', doneAt: 1 },
  { id: 6, title: 'Parked', due: '2026-12-03T10:00', parked: 1 },
  { id: 7, title: 'No date' },
  { id: 8, title: 'Gym', repeatDays: '1,3,5' },
];

test('a day holds its routines and the cards due on it, soonest first', () => {
  const p = dayPlan(items, TODAY, TODAY);
  assert.deepEqual(p.due.map((i) => i.id), [3, 2]);
  assert.deepEqual(p.overdue.map((i) => i.id), [4], 'today also carries what has slipped');
  assert.deepEqual(p.routines.map((i) => i.id), []);
  const mon = dayPlan(items, '2026-11-30', TODAY);
  assert.deepEqual(mon.routines.map((i) => i.id), [1, 8]);
  assert.deepEqual(mon.overdue, [], 'other days never carry overdue cards');
  assert.deepEqual(weekCounts(items, TODAY, TODAY), [2, 1, 1, 2, 1, 0, 0]);
});

const metrics = [
  { id: 10, name: 'Weight', unit: 'lb' },
  { id: 11, name: 'Bench', unit: 'lb', grp: 'Lifts' },
  { id: 12, name: 'Deadlift', unit: 'lb', grp: 'Lifts' },
  { id: 13, name: 'Squat', unit: 'lb', grp: 'Lifts' },
  { id: 14, name: 'Run', unit: 'mi' },
];

test('the first three workouts of the week are bench, deadlift and squat; runs make a workout day too', () => {
  const e = [
    { id: 1, metricId: 11, day: '2026-11-30', value: 225 },
    { id: 2, metricId: 14, day: '2026-11-30', value: 2 },
    { id: 3, metricId: 14, day: '2026-12-01', value: 3 },
    { id: 4, metricId: 11, day: '2026-11-23', value: 215 }, // last week doesn't count
  ];
  const mon = workoutFor(e, metrics, '2026-11-30');
  assert.equal(mon.number, 1);
  assert.equal(mon.lift, 'Bench');
  assert.equal(mon.liftEntry.value, 225);
  assert.equal(mon.runEntry.value, 2);
  const tue = workoutFor(e, metrics, '2026-12-01');
  assert.equal(tue.number, 2);
  assert.equal(tue.lift, 'Deadlift');
  assert.equal(workoutFor(e, metrics, '2026-12-02').number, 3, 'a run-only day still counts as a workout');
  assert.equal(tue.liftEntry, null);
  const thu = workoutFor(e, metrics, TODAY);
  assert.equal(thu.number, 3);
  assert.equal(thu.lift, 'Deadlift', 'a lift not logged yet is still owed');
  const more = [...e, { id: 5, metricId: 12, day: TODAY, value: 405 }, { id: 6, metricId: 13, day: '2026-12-04', value: 315 }];
  assert.equal(workoutFor(more, metrics, '2026-12-04').lift, 'Squat');
  const sat = workoutFor(more, metrics, '2026-12-05');
  assert.equal(sat.number, 5);
  assert.equal(sat.lift, null, 'once all three are in, just the run');
});

test('a logged lift wins over the order, and nothing set up yet still names the lift', () => {
  const e = [{ id: 1, metricId: 13, day: '2026-11-30', value: 300 }];
  assert.equal(workoutFor(e, metrics, '2026-11-30').lift, 'Squat');
  assert.equal(workoutFor([], [], '2026-11-30').lift, 'Bench');
  assert.deepEqual(bodyMetrics([]), { weight: null, run: null, lifts: { Bench: null, Deadlift: null, Squat: null } });
});

test('the weigh-in is a Monday thing', () => {
  const e = [{ id: 1, metricId: 10, day: '2026-11-30', value: 182.4 }];
  assert.equal(weighIn(e, metrics, '2026-11-30').entry.value, 182.4);
  assert.equal(weighIn([], metrics, '2026-12-07').entry, null);
  assert.equal(weighIn(e, metrics, TODAY), null);
});

test('day titles', () => {
  assert.equal(dayTitle(TODAY, TODAY), 'Today · Thursday, Dec 3');
  assert.equal(dayTitle('2026-12-04', TODAY), 'Tomorrow · Friday, Dec 4');
  assert.equal(dayTitle('2026-12-07', TODAY), 'Monday, Dec 7');
});

/* ---------- the Body log pack (settings.bodyLog) ---------- */
import { createRequire } from 'node:module';
import { bodyConfig, bodySpecs, CLASSIC_BODY } from '../src/renderer/week.mjs';
import { parseLog } from '../src/renderer/smart.mjs';

test('the window cleans the body log the same way the main process does', () => {
  const { cleanBody } = createRequire(import.meta.url)('../src/main/packs.js');
  for (const v of [undefined, null, {}, { on: false }, { lifts: ['Squat', 'Squat', ' ', 'Press'], weighDay: 0, weightUnit: 'kg', distUnit: 'km' },
    { weighDay: null }, { weighDay: 9, weightUnit: 'stone' }, { weighDay: '' }]) {
    assert.deepEqual(bodyConfig(v), cleanBody(v), JSON.stringify(v));
  }
  assert.deepEqual(bodyConfig(undefined), CLASSIC_BODY, 'no setting = the classic log');
});

test('a custom body log rotates its own lifts, weighs in on its own day, in its own units', () => {
  const cfg = bodyConfig({ lifts: ['Squat', 'Press'], weighDay: 5, weightUnit: 'kg', distUnit: 'km' });
  const metrics = [{ id: 1, name: 'Squat' }, { id: 2, name: 'Press' }, { id: 3, name: 'Weight' }];
  const e = [{ metricId: 1, day: '2026-11-30', value: 140 }];
  assert.equal(workoutFor(e, metrics, '2026-11-30', cfg).lift, 'Squat');
  assert.equal(workoutFor(e, metrics, '2026-12-01', cfg).lift, 'Press');
  assert.equal(weighIn([], metrics, '2026-11-30', cfg), null, 'not Monday');
  assert.ok(weighIn([], metrics, '2026-12-04', cfg), 'Friday');
  assert.equal(weighIn([], metrics, '2026-12-04', bodyConfig({ weighDay: null })), null, 'no weigh-in at all');
  assert.equal(bodySpecs(cfg).lift('Press').unit, 'kg');
  assert.equal(bodySpecs(cfg).run.unit, 'km');
});

test('the add box only creates the body log lifts', () => {
  assert.equal(parseLog('squat 315', []).create.name, 'Squat');
  assert.equal(parseLog('press 60', [], ['Press'], 'kg').create.unit, 'kg');
  assert.equal(parseLog('squat 315', [], []), null, 'Body log off: nothing to create');
  assert.equal(parseLog('deadlifted 405', []).create.name, 'Deadlift');
});
