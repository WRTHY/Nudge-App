import test from 'node:test';
import assert from 'node:assert';
import { matchTemplate, fillTitle, describeTemplate, TICKET, ticketList, templateWeek } from '../src/renderer/templates.mjs';

const T = [
  { id: 1, trigger: 'review', title: 'Review {}', kind: 'task', sectionId: 1, tickets: true, steps: [] },
  { id: 2, trigger: 'mix', title: 'Mix Monday · {date}', kind: 'project', sectionId: 3, tickets: false, steps: ['Record', 'Mix down', 'Master', 'Release'] },
];
const MON = new Date('2026-12-07T09:00:00').getTime();

test('a trigger word fills {} with the rest; {date} is the day', () => {
  assert.deepEqual(matchTemplate('review QA-1423', T, MON), { template: T[0], arg: 'QA-1423', title: 'Review QA-1423', args: ['QA-1423'], titles: ['Review QA-1423'] });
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

test('several ticket numbers make one task each, with or without the word', () => {
  assert.deepEqual(matchTemplate('QA-1, QA-2 QA-3', T).titles, ['Review QA-1', 'Review QA-2', 'Review QA-3']);
  assert.deepEqual(matchTemplate('review QA-1; QA-2, QA-1', T).args, ['QA-1', 'QA-2']);
  assert.equal(matchTemplate('review QA-1 and QA-2', T).title, 'Review QA-1 and QA-2', 'anything else keeps it one task');
  assert.equal(matchTemplate('QA-1 QA-2 fix', T), null);
  assert.deepEqual(ticketList(' ENG-7 ,QA-9 '), ['ENG-7', 'QA-9']);
});

test('templateWeek counts this week\'s done and the open ones', () => {
  const wed = new Date('2026-12-09T12:00:00').getTime();
  const items = [
    { templateId: 1, doneAt: new Date('2026-12-08T10:00:00').getTime() },
    { templateId: 1, doneAt: new Date('2026-12-04T10:00:00').getTime() }, // last week
    { templateId: 1, doneAt: null },
    { templateId: 2, doneAt: null },
    { templateId: null, doneAt: null },
  ];
  assert.deepEqual(templateWeek(items, T, wed), { label: 'Reviews this week', done: 1, open: 1 });
  assert.equal(templateWeek([], T, wed), null);
  assert.equal(templateWeek(items, T.filter((t) => !t.tickets), wed), null);
});
