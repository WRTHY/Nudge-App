import test from 'node:test';
import assert from 'node:assert/strict';
import { aimProgress, aimSection, projectStats, nextCard, quietText, focusText, activityWeeks } from '../src/renderer/goals-ui.mjs';
import { rowSpan } from '../src/renderer/bento.mjs';

const sections = [{ id: 1, name: 'Work' }, { id: 2, name: 'Personal' }, { id: 3, name: 'Music' }, { id: 9, name: 'Inbox' }];

test('a goal is as far along as its cards', () => {
  const items = [{ id: 1, aimId: 5, doneAt: 1 }, { id: 2, aimId: 5 }, { id: 3, aimId: 5 }, { id: 4, aimId: 6, doneAt: 1 }, { id: 5 }];
  const p = aimProgress({ id: 5 }, items);
  assert.deepEqual([p.done, p.total, p.pct], [1, 3, 33]);
  assert.deepEqual(aimProgress({ id: 7 }, items), { cards: [], done: 0, total: 0, pct: 0 });
});

test('a new card for a goal goes where its other cards are, else where goal cards usually go', () => {
  const items = [{ aimId: 5, sectionId: 2 }, { aimId: 5, sectionId: 2 }, { aimId: 5, sectionId: 1 }];
  assert.equal(aimSection({ id: 5 }, items, sections).name, 'Personal');
  assert.equal(aimSection({ id: 6 }, items, sections).name, 'Personal', 'most goal cards outside work are in Personal');
  assert.equal(aimSection({ id: 6 }, [{ aimId: 1, sectionId: 3 }], sections).name, 'Music', 'goal cards live in Music');
  assert.equal(aimSection({ id: 6 }, [], sections).name, 'Personal', 'first section outside the day job');
  assert.equal(aimSection({ id: 6 }, [], [{ id: 1, name: 'Work' }]).name, 'Work');
  assert.equal(aimSection({ id: 6 }, [], [{ id: 9, name: 'Inbox' }]), null);
});

test('bento cards take enough 4px rows for their height plus the gap', () => {
  assert.equal(rowSpan(100), 28);
  assert.equal(rowSpan(0), 3);
  assert.equal(rowSpan(101, 4), 29);
});

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 9, 15, 0).getTime(); // a Wednesday

test('a project is as far along as its cards\' progress bars, finished ones counting in full', () => {
  const items = [
    { id: 1, aimId: 5, doneAt: 1, lastTouched: NOW - 5 * DAY, recentDays: ['2026-12-04'] },
    { id: 2, aimId: 5, progress: 50, stage: 'ongoing', lastTouched: NOW - 2 * DAY, recentDays: ['2026-12-04', '2026-12-07'] },
    { id: 3, aimId: 5 },
    { id: 4, aimId: 6, progress: 80 },
  ];
  const sessions = [
    { itemId: 2, startedAt: NOW - 3 * 3600_000, endedAt: NOW - 3 * 3600_000 + 25 * 60000 },
    { itemId: 1, startedAt: NOW - DAY, endedAt: NOW - DAY + 50 * 60000 },
    { itemId: 4, startedAt: NOW - DAY, endedAt: NOW - DAY + 60 * 60000 }, // another project's
  ];
  const st = projectStats({ id: 5 }, items, sessions, NOW);
  assert.equal(st.pct, 50); // (100 + 50 + 0) / 3
  assert.deepEqual([st.done, st.total], [1, 3]);
  assert.equal(st.quiet, 2);
  assert.equal(st.fresh, 'ok');
  assert.equal(st.minutes, 75);
  assert.deepEqual(st.days, ['2026-12-04', '2026-12-07']);
  assert.equal(st.next.id, 2); // under way beats untouched
  assert.equal(quietText(st), 'Quiet for 2 days');

  const empty = projectStats({ id: 7 }, items, sessions, NOW);
  assert.deepEqual([empty.pct, empty.total, empty.quiet, empty.next, empty.minutes], [0, 0, null, null, 0]);
  assert.equal(quietText(empty), 'Nothing to start yet');
  assert.equal(quietText({ quiet: null, total: 2 }), 'Not started yet');
  assert.equal(quietText({ quiet: 0, total: 2 }), 'Worked on today');
});

test('the next card: something due first, then one under way, then the order added; never a finished or parked one', () => {
  const a = { id: 1, position: 0 };
  const b = { id: 2, position: 1, stage: 'ongoing', progress: 30 };
  const c = { id: 3, position: 2, stage: 'ongoing', progress: 60 };
  const d = { id: 4, position: 3, due: '2026-12-12T18:00' };
  assert.equal(nextCard([a, b, c, d]).id, 4);
  assert.equal(nextCard([a, b, c]).id, 3);
  assert.equal(nextCard([a, { id: 5, position: 1 }]).id, 1);
  assert.equal(nextCard([{ id: 6, doneAt: 1 }, { id: 7, parked: 1 }]), null);
});

test('focus time reads in hours and minutes', () => {
  assert.equal(focusText(0), 'No focus time yet');
  assert.equal(focusText(45), '45 min');
  assert.equal(focusText(120), '2 h');
  assert.equal(focusText(200), '3 h 20 min');
});

test('the momentum grid is the last 12 weeks, Monday first, ending this week', () => {
  const weeks = activityWeeks(['2026-12-07', '2026-12-09', '2026-09-01'], NOW);
  assert.equal(weeks.length, 12);
  assert.ok(weeks.every((w) => w.length === 7));
  const last = weeks[11];
  assert.equal(last[0].day, '2026-12-07'); // Monday
  assert.deepEqual(last.map((d) => d.on), [true, false, true, false, false, false, false]);
  assert.deepEqual(last.map((d) => d.future), [false, false, false, true, true, true, true]);
  assert.equal(weeks[0][0].day, '2026-09-21');
  assert.ok(!weeks.flat().some((d) => d.day === '2026-09-01'));
});
