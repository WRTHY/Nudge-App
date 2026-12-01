import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekOf, weeksOfYear, weeklySeries, yearSummary, groups, goalProgress, sectionWeeks, pctChange, sameDayLastYear, lastWeeks } from '../src/renderer/stats.mjs';

const run = { id: 1, kind: 'sum' }, weight = { id: 2, kind: 'latest' };
const bench = { id: 3, kind: 'best', grp: '1000 lb club', grpGoal: 1000 }, dead = { id: 4, kind: 'best', grp: '1000 lb club' };
const E = (metricId, day, value) => ({ metricId, day, value });
const entries = [
  E(1, '2025-03-03', 2), E(1, '2025-03-05', 3), E(1, '2026-03-02', 1),
  E(2, '2025-01-06', 268), E(2, '2025-06-02', 262), E(2, '2025-12-29', 278.6),
  E(3, '2026-02-09', 225), E(3, '2026-06-29', 255), E(4, '2026-06-29', 405), E(4, '2025-05-05', 335),
];

test('weeks start on Monday', () => {
  assert.equal(weekOf('2026-12-01'), '2026-11-30'); // Tuesday -> Monday
  assert.equal(weekOf('2026-11-30'), '2026-11-30');
  assert.equal(weekOf('2026-12-06'), '2026-11-30'); // Sunday belongs to the week before
  assert.equal(weekOf('2026-01-01'), '2025-12-29');
});

test('weeksOfYear covers the year and can stop at today', () => {
  const all = weeksOfYear(2026);
  assert.equal(all[0], '2025-12-29');
  assert.equal(all.length, 53);
  assert.equal(weeksOfYear(2026, '2026-01-14').length, 3);
});

test('weekly series rolls up by kind', () => {
  assert.deepEqual(weeklySeries(run, entries, ['2025-03-03']), [{ week: '2025-03-03', value: 5 }]);
  assert.equal(weeklySeries(weight, entries, ['2025-12-29'])[0].value, 278.6);
  assert.equal(weeklySeries(bench, entries, ['2026-02-09', '2026-02-16'])[1].value, null);
});

test('year summaries', () => {
  assert.deepEqual(yearSummary(run, entries, 2025), { total: 5, days: 2, weeks: 1 });
  assert.deepEqual(yearSummary(weight, entries, 2025), { first: 268, last: 278.6, low: 262, high: 278.6, count: 3 });
  assert.equal(yearSummary(weight, entries, 2025, '2025-06-30').last, 262);
  assert.equal(yearSummary(run, entries, 2024), null);
});

test('groups add up each member best for the year', () => {
  const [g] = groups([bench, dead], entries, 2026);
  assert.equal(g.total, 660);
  assert.equal(g.goal, 1000);
  assert.equal(groups([bench, dead], entries, 2025)[0].total, 335);
});

test('goal progress up and down', () => {
  assert.equal(goalProgress(5, 10), 0.5);
  assert.equal(goalProgress(250, 230, 'down', 270), 0.5);
  assert.equal(goalProgress(229, 230, 'down', 220), 1);
  assert.equal(goalProgress(null, 10), null);
});

test('section weeks counts distinct days per week', () => {
  const m = sectionWeeks([{ sectionId: 1, day: '2026-11-30' }, { sectionId: 1, day: '2026-11-30' }, { sectionId: 1, day: '2026-12-01' }, { sectionId: 2, day: '2026-11-23' }]);
  assert.equal(m.get(1).get('2026-11-30'), 2);
  assert.equal(m.get(2).get('2026-11-23'), 1);
});

test('small helpers', () => {
  assert.equal(pctChange(84, 244), -66);
  assert.equal(pctChange(5, 0), null);
  assert.equal(sameDayLastYear('2026-12-01'), '2025-12-01');
  assert.deepEqual(lastWeeks(2, '2026-12-01'), ['2026-11-23', '2026-11-30']);
});
