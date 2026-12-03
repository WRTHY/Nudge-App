import test from 'node:test';
import assert from 'node:assert';
import { sectionRows, doneRows, rowState, isManual, moveId } from '../src/renderer/order.mjs';

const D = 86400000;
const now = new Date('2026-12-01T12:00:00').getTime();
const item = (id, o = {}) => ({ id, sectionId: 1, createdAt: now - 30 * D, lastTouched: null, doneAt: null, position: null, ...o });

test('sections nobody has dragged in stay stalest first, In progress above To do', () => {
  const items = [
    item(1, { lastTouched: now - 1 * D }),
    item(2, { lastTouched: now - 9 * D }),
    item(3),                                  // never touched: To do
    item(4, { sectionId: 2 }),
    item(5, { doneAt: now }),
  ];
  assert.deepEqual(sectionRows(items, 1, now).map((i) => i.id), [2, 1, 3]);
  assert.equal(isManual(items, 1), false);
});

test('a dragged order sticks, and new items show above it', () => {
  const items = [
    item(1, { position: 1, lastTouched: now - 20 * D }),
    item(2, { position: 0, lastTouched: now }),
    item(3, { position: 2, lastTouched: now - 3 * D }),
    item(6),                                  // added after the drag: top of To do
    item(7, { position: 3 }),                 // never started: To do, after the new one
  ];
  assert.deepEqual(sectionRows(items, 1, now).map((i) => i.id), [2, 1, 3, 6, 7]);
  assert.equal(isManual(items, 1), true);
});

test('moveId inserts before a row, or at the end', () => {
  assert.deepEqual(moveId([1, 2, 3, 4], 4, 2), [1, 4, 2, 3]);
  assert.deepEqual(moveId([1, 2, 3, 4], 1, null), [2, 3, 4, 1]);
  assert.deepEqual(moveId([1, 2, 3], 9, 1), [9, 1, 2, 3]);        // from another section
  assert.deepEqual(moveId([1, 2, 3], 2, 2), [1, 2, 3]);           // dropped on itself: no change
  assert.deepEqual(moveId([], 5, null), [5]);
});

test('rowState: To do until started, In progress once touched, Done when finished', () => {
  assert.equal(rowState(item(1)), 'todo');
  assert.equal(rowState(item(1, { lastTouched: now - 40 * D })), 'doing');
  assert.equal(rowState(item(1, { repeatDays: '1' })), 'doing');
  assert.equal(rowState(item(1, { lastTouched: now, doneAt: now })), 'done');
});

test('doneRows: the last 30 days, newest first', () => {
  const items = [
    item(1, { doneAt: now - 2 * D }),
    item(2, { doneAt: now - 40 * D }),
    item(3, { doneAt: now - 1 * D }),
    item(4),
    item(5, { sectionId: 2, doneAt: now }),
  ];
  assert.deepEqual(doneRows(items, 1, now).map((i) => i.id), [3, 1]);
});

test('rowState: the meter you set wins until you work on it again', () => {
  assert.equal(rowState(item(1, { stage: 'ongoing' })), 'doing', 'Ongoing before any work');
  assert.equal(rowState(item(1, { lastTouched: now - 3 * D, stage: 'new', stageAt: now - D })), 'todo', 'set back to New');
  assert.equal(rowState(item(1, { lastTouched: now, stage: 'new', stageAt: now - D })), 'doing', 'worked on since');
  assert.equal(rowState(item(1, { stage: 'ongoing', doneAt: now })), 'done');
});
