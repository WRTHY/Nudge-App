import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggest, daysSince, dayKey, freshness, parseQuickAdd, sectionQuiet } from '../src/renderer/scoring.mjs';

const DAY = 86400000;
const NOW = new Date('2026-12-01T15:00:00').getTime();
const ago = (d) => NOW - d * DAY;
const sections = [{ id: 1, name: 'Work' }, { id: 2, name: 'Personal' }, { id: 3, name: 'Music' }];
const item = (id, sectionId, lastDays, extra = {}) => ({
  id, sectionId, title: `item ${id}`, kind: 'project', priority: 0,
  createdAt: ago(40), lastTouched: lastDays == null ? null : ago(lastDays), doneAt: null, snoozedUntil: null, ...extra,
});

test('daysSince counts calendar days, not 24h blocks', () => {
  assert.equal(daysSince(new Date('2026-11-30T23:59:00').getTime(), new Date('2026-12-01T00:01:00').getTime()), 1);
  assert.equal(daysSince(NOW - 3600000, NOW), 0);
  assert.equal(daysSince(null, NOW), null);
});

test('a neglected passion project beats a slightly stale work item', () => {
  const items = [item(1, 1, 1), item(2, 1, 2), item(3, 3, 9)];
  assert.equal(suggest(items, sections, NOW)[0].item.id, 3);
});

test('a quiet section pulls its items up even if the item itself is newer', () => {
  // Work item idle 5 days but Work was touched today; Personal item idle 4 days and Personal quiet 4 days.
  const items = [item(1, 1, 5), item(2, 1, 0), item(3, 2, 4)];
  assert.equal(suggest(items, sections, NOW)[0].item.id, 3);
});

test('priority gives a boost', () => {
  const items = [item(1, 1, 3), item(2, 2, 3, { priority: 1 })];
  assert.equal(suggest(items, sections, NOW)[0].item.id, 2);
});

test('items touched today, snoozed today or done are skipped', () => {
  const items = [
    item(1, 1, 0),
    item(2, 2, 10, { snoozedUntil: dayKey(NOW) }),
    item(3, 3, 10, { kind: 'task', doneAt: ago(1) }),
    item(4, 3, 2),
  ];
  const s = suggest(items, sections, NOW);
  assert.deepEqual(s.map((x) => x.item.id), [4]);
});

test('yesterday snooze does not hide an item today', () => {
  const items = [item(1, 1, 5, { snoozedUntil: dayKey(ago(1)) })];
  assert.equal(suggest(items, sections, NOW).length, 1);
});

test('never-touched items rank by age since they were added', () => {
  const items = [item(1, 1, null, { createdAt: ago(2) }), item(2, 1, null, { createdAt: ago(20) })];
  assert.equal(suggest(items, sections, NOW)[0].item.id, 2);
});

test('section quiet is capped so a dead section cannot swamp everything', () => {
  const q = sectionQuiet([item(1, 1, 300)], sections, NOW);
  assert.equal(q[1], 30);
  assert.equal(q[2], null);
});

test('reasons read naturally', () => {
  const [top] = suggest([item(1, 3, 9), item(2, 1, 0)], sections, NOW);
  assert.equal(top.reason, 'Nothing in Music for 9 days.');
  const [fresh] = suggest([item(5, 1, null, { createdAt: ago(1) })], sections, NOW);
  assert.equal(fresh.reason, 'Added yesterday, not started yet.');
});

test('freshness bands', () => {
  assert.equal(freshness(item(1, 1, null), NOW), 'new');
  assert.equal(freshness(item(1, 1, 0), NOW), 'fresh');
  assert.equal(freshness(item(1, 1, 3), NOW), 'ok');
  assert.equal(freshness(item(1, 1, 6), NOW), 'slipping');
  assert.equal(freshness(item(1, 1, 12), NOW), 'stale');
});

test('quick add: trailing ! marks priority', () => {
  assert.deepEqual(parseQuickAdd('  Finish chorus !! '), { title: 'Finish chorus', priority: true });
  assert.deepEqual(parseQuickAdd('Call the bank'), { title: 'Call the bank', priority: false });
  assert.equal(parseQuickAdd('  ! '), null);
});
