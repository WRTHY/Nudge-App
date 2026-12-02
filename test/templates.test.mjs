import test from 'node:test';
import assert from 'node:assert';
import { matchTemplate, fillTitle, describeTemplate, TICKET } from '../src/renderer/templates.mjs';

const T = [
  { id: 1, trigger: 'review', title: 'Review {}', kind: 'task', sectionId: 1, tickets: true, steps: [] },
  { id: 2, trigger: 'mix', title: 'Mix Monday · {date}', kind: 'project', sectionId: 3, tickets: false, steps: ['Record', 'Mix down', 'Master', 'Release'] },
];
const MON = new Date('2026-12-07T09:00:00').getTime();

test('a trigger word fills {} with the rest; {date} is the day', () => {
  assert.deepEqual(matchTemplate('review QA-1423', T, MON), { template: T[0], arg: 'QA-1423', title: 'Review QA-1423' });
  assert.equal(matchTemplate('Mix', T, MON).title, 'Mix Monday · Dec 7');
  assert.equal(matchTemplate('mix extended', T, MON).title, 'Mix Monday · Dec 7 extended');
});

test('a bare ticket number uses the ticket template; lower case and other text do not', () => {
  assert.equal(matchTemplate('QA-1423', T).title, 'Review QA-1423');
  assert.equal(matchTemplate('covid-19 booster', T), null);
  assert.equal(matchTemplate('qa-1423', T), null);
  assert.ok(TICKET.test('ENG-7'));
  assert.equal(matchTemplate('QA-1423', T.filter((t) => !t.tickets)), null);
});

test('a template that needs text says so; lists and ordinary tasks are left alone', () => {
  assert.deepEqual(matchTemplate('review', T), { template: T[0], arg: '', missing: true });
  assert.equal(matchTemplate('reviewing the plan', T), null);
  assert.equal(matchTemplate('review a\nmix', T), null);
  assert.equal(matchTemplate('', T), null);
});

test('fillTitle and describeTemplate', () => {
  assert.equal(fillTitle('Standup notes', 'Tue'), 'Standup notes Tue');
  assert.equal(describeTemplate(T[1], [{ id: 3, name: 'Music' }]), 'Music · ongoing · 4 steps');
  assert.equal(describeTemplate(T[0], []), 'first section · one-off');
});
