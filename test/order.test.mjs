import test from 'node:test';
import assert from 'node:assert';
import { sectionRows, isManual, moveId } from '../src/renderer/order.mjs';

const D = 86400000;
const now = new Date('2026-12-01T12:00:00').getTime();
const item = (id, o = {}) => ({ id, sectionId: 1, createdAt: now - 30 * D, lastTouched: null, doneAt: null, position: null, ...o });

test('sections nobody has dragged in stay stalest first', () => {
  const items = [
    item(1, { lastTouched: now - 1 * D }),
    item(2, { lastTouched: now - 9 * D }),
    item(3),                                  // never touched: top
    item(4, { sectionId: 2 }),
    item(5, { doneAt: now }),
  ];
  assert.deepEqual(sectionRows(items, 1, now).map((i) => i.id), [3, 2, 1]);
  assert.equal(isManual(items, 1), false);
});

test('a dragged order sticks, and new items show above it', () => {
  const items = [
    item(1, { position: 1, lastTouched: now - 20 * D }),
    item(2, { position: 0, lastTouched: now }),
    item(3, { position: 2 }),
    item(6),                                  // added after the drag
  ];
  assert.deepEqual(sectionRows(items, 1, now).map((i) => i.id), [6, 2, 1, 3]);
  assert.equal(isManual(items, 1), true);
});

test('moveId inserts before a row, or at the end', () => {
  assert.deepEqual(moveId([1, 2, 3, 4], 4, 2), [1, 4, 2, 3]);
  assert.deepEqual(moveId([1, 2, 3, 4], 1, null), [2, 3, 4, 1]);
  assert.deepEqual(moveId([1, 2, 3], 9, 1), [9, 1, 2, 3]);        // from another section
  assert.deepEqual(moveId([1, 2, 3], 2, 2), [1, 2, 3]);           // dropped on itself: no change
  assert.deepEqual(moveId([], 5, null), [5]);
});
