import test from 'node:test';
import assert from 'node:assert';
import { projectLines, needsSetup } from '../src/renderer/onboarding.mjs';

test('projectLines: one per line, bullets and numbers stripped, blanks and repeats dropped', () => {
  assert.deepEqual(projectLines('- Finish the song\n\n2. Website \n* finish the song\n• Learn Serum\r\n   '), ['Finish the song', 'Website', 'Learn Serum']);
  assert.deepEqual(projectLines(''), []);
});

test('needsSetup: only a fresh install, and never once onboarded', () => {
  const sections = [{ id: 1, name: 'Inbox' }, { id: 2, name: 'Music' }];
  const fresh = { sections, items: [{ id: 1, sectionId: 2, repeatDays: '1' }, { id: 2, sectionId: 1 }] };
  const used = { sections, items: [...fresh.items, { id: 3, sectionId: 2, repeatDays: null }] };
  assert.equal(needsSetup({}, fresh), true);
  assert.equal(needsSetup({ onboarded: true }, fresh), false);
  assert.equal(needsSetup({}, used), false);
});
