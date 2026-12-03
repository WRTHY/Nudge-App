import test from 'node:test';
import assert from 'node:assert/strict';
import { aimProgress, aimSection } from '../src/renderer/goals-ui.mjs';
import { rowSpan } from '../src/renderer/bento.mjs';

const sections = [{ id: 1, name: 'Work' }, { id: 2, name: 'Personal' }, { id: 3, name: 'Music' }, { id: 9, name: 'Inbox' }];

test('a goal is as far along as its cards', () => {
  const items = [{ id: 1, aimId: 5, doneAt: 1 }, { id: 2, aimId: 5 }, { id: 3, aimId: 5 }, { id: 4, aimId: 6, doneAt: 1 }, { id: 5 }];
  const p = aimProgress({ id: 5 }, items);
  assert.deepEqual([p.done, p.total, p.pct], [1, 3, 33]);
  assert.deepEqual(aimProgress({ id: 7 }, items), { cards: [], done: 0, total: 0, pct: 0 });
});

test('a new card for a goal goes where its other cards are, else Music', () => {
  const items = [{ aimId: 5, sectionId: 2 }, { aimId: 5, sectionId: 2 }, { aimId: 5, sectionId: 1 }];
  assert.equal(aimSection({ id: 5 }, items, sections).name, 'Personal');
  assert.equal(aimSection({ id: 6 }, items, sections).name, 'Music');
  assert.equal(aimSection({ id: 6 }, [], [{ id: 1, name: 'Work' }]).name, 'Work');
  assert.equal(aimSection({ id: 6 }, [], [{ id: 9, name: 'Inbox' }]), null);
});

test('bento cards take enough 4px rows for their height plus the gap', () => {
  assert.equal(rowSpan(100), 28);
  assert.equal(rowSpan(0), 3);
  assert.equal(rowSpan(101, 4), 29);
});
