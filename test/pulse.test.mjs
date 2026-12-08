import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayKey } from '../src/renderer/scoring.mjs';
import { dailyMoves, streak, weekCoverage, sectionHealth, areaPaths, greeting, weekBars, sectionMomentum } from '../src/renderer/pulse.mjs';

const DAY = 86400000;
const NOW = new Date('2026-12-02T15:00:00').getTime();
const ago = (d) => NOW - d * DAY;
const k = (d) => dayKey(ago(d));
const item = (id, sectionId, lastDays, recent = [], extra = {}) => ({
  id, sectionId, kind: 'project', createdAt: ago(40), doneAt: null, repeatDays: null,
  lastTouched: lastDays == null ? null : ago(lastDays), recentDays: recent.map(k), ...extra,
});

test('dailyMoves counts items moved per day, oldest first', () => {
  const items = [item(1, 1, 0, [0, 2]), item(2, 1, 2, [2])];
  assert.deepEqual(dailyMoves(items, 4, NOW), [0, 2, 0, 1]);
});

test('streak counts consecutive active days and forgives an empty today', () => {
  assert.equal(streak([item(1, 1, 0, [0, 1, 2, 4])], NOW), 3);
  assert.equal(streak([item(1, 1, 1, [1, 2])], NOW), 2);
  assert.equal(streak([item(1, 1, 3, [3])], NOW), 0);
});

test('weekCoverage ignores routines and finished items', () => {
  const items = [item(1, 1, 0), item(2, 1, 9), item(3, 1, 0, [], { repeatDays: '1' }), item(4, 1, 0, [], { doneAt: NOW })];
  assert.deepEqual(weekCoverage(items, NOW), { moved: 1, total: 2, pct: 50 });
});

test('sectionHealth maps quiet days to a status and skips the Inbox', () => {
  const sections = [{ id: 1, name: 'Work' }, { id: 2, name: 'Music' }, { id: 3, name: 'Empty' }, { id: 4, name: 'Inbox' }];
  const rows = sectionHealth([item(1, 1, 0), item(2, 2, 9)], sections, NOW);
  assert.deepEqual(rows.map((r) => [r.name, r.status]), [['Work', 'fresh'], ['Music', 'stale'], ['Empty', 'empty']]);
});

test('areaPaths closes the area along the bottom', () => {
  const { line, area } = areaPaths([0, 2, 1], 100, 40);
  assert.match(line, /^M0\.0,36\.0 C/);
  assert.ok(area.endsWith('L100,40 L0,40 Z'));
});

test('greeting follows the clock', () => {
  assert.equal(greeting(new Date('2026-12-02T08:00:00')), 'Good morning');
  assert.equal(greeting(new Date('2026-12-02T20:00:00')), 'Good evening');
});

test('weekBars lays out Monday to Sunday and compares with last week so far', () => {
  // NOW is Wednesday 2 Dec 2026: Mon 30 Nov is 2 days ago, last Wednesday 9 days ago.
  const items = [item(1, 1, 0, [0, 2, 7, 9]), item(2, 1, 0, [0, 13])];
  const w = weekBars(items, NOW);
  assert.equal(w.days.length, 7);
  assert.equal(w.days[0].day, k(2));
  assert.deepEqual(w.days.map((d) => d.n), [1, 0, 2, 0, 0, 0, 0]);
  assert.deepEqual(w.days.map((d) => d.today), [false, false, true, false, false, false, false]);
  assert.deepEqual(w.days.map((d) => d.future), [false, false, false, true, true, true, true]);
  assert.equal(w.total, 3);
  // Last Mon..Wed: 9 days ago (Mon) and 7 days ago (Wed); 13 days ago is the week before.
  assert.equal(w.last, 2);
  assert.equal(w.delta, 1);
});

test('sectionMomentum counts active days per week per section, without the Inbox', () => {
  const sections = [{ id: 1, name: 'Work' }, { id: 2, name: 'Music' }, { id: 9, name: 'Inbox' }];
  const items = [item(1, 1, 0, [0, 1, 2]), item(2, 1, 0, [0, 3]), item(3, 2, 20, [20]), item(4, 9, 0, [0])];
  const m = sectionMomentum(items, sections, 4, NOW);
  assert.deepEqual(m.map((s) => s.name), ['Work', 'Music']);
  // This week (Mon-Wed) has days 0,1,2; last week has day 3 (Sun 29 Nov).
  assert.deepEqual(m[0].weeks, [0, 0, 1, 3]);
  assert.equal(m[0].thisWeek, 3);
  // 20 days ago is Thu 12 Nov, three weeks back: the oldest of four.
  assert.deepEqual(m[1].weeks, [1, 0, 0, 0]);
});

test('areaPaths can stop the line short and still fill to the edge', () => {
  const { area, last } = areaPaths([0, 2, 1], 90, 40, 4, 100);
  assert.equal(last[0], 90);
  assert.ok(area.endsWith(`L100,${last[1].toFixed(1)} L100,40 L0,40 Z`));
});
