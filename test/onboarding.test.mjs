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

import { liftList, setupPlan } from '../src/renderer/onboarding.mjs';
import { CLASSIC_BODY } from '../src/renderer/week.mjs';

test('liftList: comma or line separated, capitalised, no repeats, six at most', () => {
  assert.deepEqual(liftList('bench, Deadlift;squat\nbench'), ['Bench', 'Deadlift', 'Squat']);
  assert.deepEqual(liftList(' , '), []);
  assert.equal(liftList('a,b,c,d,e,f,g').length, 6);
});

test('setupPlan: day job, evening times, body log and packs from the setup screens', () => {
  const rows = [{ name: 'Day job ', job: true }, { name: 'Music', job: false }, { name: '  ', job: true }];
  const addOns = {
    release: { on: true, title: 'Record a MM', section: 'Music', day: '1', time: '06:00' },
    body: { on: true, lifts: 'bench, deadlift, squat', cfg: CLASSIC_BODY },
    tickets: { on: true },
  };
  const plan = setupPlan(rows, { projectTime: '21:00', windDownTime: 'nope' }, addOns);
  assert.deepEqual(plan.settings, { dayJob: ['Day job'], bodyLog: CLASSIC_BODY, projectTime: '21:00' });
  assert.deepEqual(plan.packs, [
    ['weekly-release', { title: 'Record a MM', section: 'Music', day: 1, time: '06:00' }],
    ['work-tickets', { section: 'Day job' }],
  ]);
});

test('setupPlan: add-ons left off add no packs and switch the body log off', () => {
  const addOns = { release: { on: false }, body: { on: false, lifts: '', cfg: CLASSIC_BODY }, tickets: { on: false } };
  const plan = setupPlan([{ name: 'Studio', job: false }], {}, addOns);
  assert.deepEqual(plan.packs, []);
  assert.equal(plan.settings.bodyLog.on, false);
  assert.deepEqual(plan.settings.dayJob, [], 'nothing ticked: no day job at all');
});
