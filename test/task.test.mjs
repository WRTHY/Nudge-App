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
  assert.deepEqual(pick(dueLabel('2026-12-03T09:00', NOW)), ['Today 9 AM', 'overdue']);
  assert.deepEqual(pick(dueLabel('2026-12-04T09:00', NOW)), ['Tomorrow 9 AM', 'soon']);
  assert.deepEqual(pick(dueLabel('2026-12-02T12:00', NOW)), ['Yesterday 12 PM', 'overdue']);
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
