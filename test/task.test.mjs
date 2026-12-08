import test from 'node:test';
import assert from 'node:assert/strict';
import { dueDate, dueLabel, toDueValue, timeShort, linkName } from '../src/renderer/task.mjs';

const NOW = new Date(2026, 11, 3, 14, 0).getTime(); // Thu Dec 3 2026, 2 PM

test('a due value reads back as a local date and time', () => {
  const d = dueDate('2026-12-07T06:00');
  assert.equal(d.getDay(), 1);
  assert.equal(d.getHours(), 6);
  assert.equal(toDueValue(d), '2026-12-07T06:00');
  assert.equal(dueDate('Monday'), null);
  assert.equal(dueDate(null), null);
});

test('times read the short way', () => {
  assert.equal(timeShort(new Date(2026, 0, 1, 6, 0)), '6 AM');
  assert.equal(timeShort(new Date(2026, 0, 1, 18, 30)), '6:30 PM');
  assert.equal(timeShort(new Date(2026, 0, 1, 0, 5)), '12:05 AM');
});

test('the collapsed card says when, and how urgent', () => {
  assert.deepEqual(pick(dueLabel('2026-12-03T17:00', NOW)), ['Today 5 PM', 'soon']);
  assert.deepEqual(pick(dueLabel('2026-12-03T09:00', NOW)), ['from today 9 AM', 'overdue']);
  assert.deepEqual(pick(dueLabel('2026-12-04T09:00', NOW)), ['Tomorrow 9 AM', 'soon']);
  assert.deepEqual(pick(dueLabel('2026-12-02T12:00', NOW)), ['from yesterday 12 PM', 'overdue']);
  assert.deepEqual(pick(dueLabel('2026-12-07T06:00', NOW)), ['Mon 6 AM', 'week']);
  assert.deepEqual(pick(dueLabel('2026-12-20T06:00', NOW)), ['Dec 20', 'later']);
  assert.deepEqual(pick(dueLabel('2027-01-20T06:00', NOW)), ['Jan 20, 2027', 'later']);
  assert.equal(dueLabel(null, NOW), null);
});
const pick = (l) => [l.text, l.state];

test('Start names what it opens', () => {
  assert.equal(linkName('https://www.notion.so/song'), 'notion.so');
  assert.equal(linkName('C:\\Music\\EP\\song 2.als'), 'song 2.als');
  assert.equal(linkName('/Users/james/Music/EP/'), 'EP');
  assert.equal(linkName(''), '');
});

test('due reminders: once, inside the lead time, never for a finished or passed card', async () => {
  const { remindersDue, reminderCopy } = await import('../src/renderer/task.mjs');
  const now = new Date(2026, 11, 3, 16, 40).getTime();
  const items = [
    { id: 1, title: 'Fix flaky test', due: '2026-12-03T17:00', work: 'https://github.com/x' },
    { id: 2, title: 'Later', due: '2026-12-03T18:00' },
    { id: 3, title: 'Done', due: '2026-12-03T17:00', doneAt: 1 },
    { id: 4, title: 'Passed', due: '2026-12-03T16:00' },
    { id: 5, title: 'No date' },
  ];
  assert.deepEqual(remindersDue(items, now, 30).map((i) => i.id), [1]);
  assert.deepEqual(remindersDue(items, now, 0), [], 'off');
  assert.deepEqual(remindersDue(items, now, 30, new Set(['1|2026-12-03T17:00'])), [], 'sent once');
  assert.deepEqual(remindersDue(items, now, 60, new Set(['1|2026-12-03T17:00'])).map((i) => i.id), []);
  assert.deepEqual(remindersDue(items, now + 25 * 60000, 60).map((i) => i.id), [2], 'each card comes up in its own time');
  assert.deepEqual(reminderCopy(items[0], now), { title: 'Fix flaky test: due at 5 PM', body: 'In 20 min. Start opens github.com.' });
});

import { GREEN, EAGER, progressOf, eagerness, progressHue, progressText, progressUpdate } from '../src/renderer/task.mjs';

test('a card reads 0 until set, 100 once done, and never sits in the green while open', () => {
  assert.equal(progressOf({}), 0);
  assert.equal(progressOf({ progress: 40 }), 40);
  assert.equal(progressOf({ progress: 100 }), GREEN - 1, 'open again after being done: just short of the green');
  assert.equal(progressOf({ progress: 30, doneAt: 1 }), 100);
});

test('the handle gets restless only on the way to the green, building as it nears it', () => {
  assert.equal(eagerness(EAGER - 1), 0);
  assert.ok(eagerness(EAGER + 5) > 0);
  assert.ok(eagerness(GREEN - 1) > eagerness(EAGER + 10));
  assert.ok(eagerness(GREEN - 1) <= 1);
  assert.equal(eagerness(GREEN), 0, 'arrived');
});

test('the handle colour follows the bar: red, then amber, then green', () => {
  assert.equal(progressHue(0), 0);
  assert.equal(progressHue(55), 40);
  assert.ok(progressHue(90) >= 140);
  assert.ok(progressHue(30) < progressHue(60));
  assert.equal(progressText(0), 'Not started');
  assert.equal(progressText(45), '45% there');
  assert.equal(progressText(95), 'Done');
});

test('letting go: the green finishes it, anywhere else sets progress and New or Ongoing', () => {
  assert.deepEqual(progressUpdate({ stage: 'ongoing' }, 96), { done: true, fields: { progress: 100 } });
  assert.deepEqual(progressUpdate({ stage: null }, 30, 5), { done: false, fields: { progress: 30, stage: 'ongoing', stageAt: 5 } });
  assert.deepEqual(progressUpdate({ stage: 'ongoing' }, 50, 5), { done: false, fields: { progress: 50 } });
  assert.deepEqual(progressUpdate({ stage: 'ongoing' }, 0, 5), { done: false, fields: { progress: 0, stage: 'new', stageAt: 5 } });
  assert.deepEqual(progressUpdate({ stage: 'ongoing', doneAt: 9 }, 70, 5), { done: false, fields: { progress: 70, doneAt: null, stage: 'ongoing', stageAt: 5 } }, 'dragged back out of the green: open again');
});

test('a card under way that was never placed sits a little past the start', async () => {
  const { STARTED } = await import('../src/renderer/task.mjs');
  assert.equal(progressOf({}, true), STARTED);
  assert.equal(progressOf({ progress: 0 }, true), 0, 'set back to the start by hand stays there');
  assert.equal(progressOf({ progress: 30 }, true), 30);
});
