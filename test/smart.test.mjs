import test from 'node:test';
import assert from 'node:assert';
import { parseSmart, guessSection, completions, suggestedTasks, words, parseLog } from '../src/renderer/smart.mjs';

const D = 86400000;
const now = new Date('2026-12-01T12:00:00').getTime();
const sections = [{ id: 1, name: 'Work' }, { id: 2, name: 'Personal' }, { id: 3, name: 'Music' }, { id: 9, name: 'Inbox' }];
let n = 0;
const item = (title, o = {}) => ({ id: ++n, title, sectionId: 1, kind: 'project', createdAt: now - 20 * D, lastTouched: null, doneAt: null, nextStep: null, repeatDays: null, priority: 0, ...o });

test('words drops filler', () => {
  assert.deepEqual(words('Finish the chorus for Glass!'), ['finish', 'chorus', 'glass']);
});

test('parseSmart reads tags, priority and repeat phrases', () => {
  assert.deepEqual(parseSmart('#mu Finish chorus !', sections), { title: 'Finish chorus', sectionId: 3, repeatDays: null, priority: true });
  assert.deepEqual(parseSmart('Record a MM every Monday', sections).repeatDays, [1]);
  assert.equal(parseSmart('Record a MM every Monday', sections).title, 'Record a MM');
  assert.deepEqual(parseSmart('Stretch daily', sections).repeatDays, [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(parseSmart('Standup weekdays', sections).repeatDays, [1, 2, 3, 4, 5]);
  assert.deepEqual(parseSmart('Long run every sat and sun', sections).repeatDays, [0, 6]);
  assert.deepEqual(parseSmart('Bins on Thursdays', sections).repeatDays, [4]);
  assert.deepEqual(parseSmart('Lift mon/wed/fri', sections).repeatDays, null, 'bare days are not a repeat');
  assert.deepEqual(parseSmart('Lift every mon/wed/fri', sections).repeatDays, [1, 3, 5]);
  assert.equal(parseSmart('Gym Monday', sections).repeatDays, null, 'a single bare day is a one-off');
  assert.equal(parseSmart('Mix #nope later', sections).sectionId, null, 'unknown tag stays in the title');
  assert.equal(parseSmart('Mix #nope later', sections).title, 'Mix #nope later');
});

test('guessSection learns from what is already in each section', () => {
  const items = [
    item('Mix the chorus for Glass', { sectionId: 3 }),
    item('Record vocals for Glass', { sectionId: 3 }),
    item('Q4 planning doc', { sectionId: 1 }),
    item('Review planning notes', { sectionId: 1 }),
    item('Call Mum', { sectionId: 2 }),
  ];
  assert.equal(guessSection('Master Glass', items, sections), 3);
  assert.equal(guessSection('Planning for Q1', items, sections), 1);
  assert.equal(guessSection('New music video', items, sections), 3, 'section name counts');
  assert.equal(guessSection('Buy socks', items, sections), null, 'no evidence, no guess');
  assert.equal(guessSection('Glass planning', items, sections), null, 'a tie is no guess');
});

test('completions: tags, already on the list, and done one-offs to add again', () => {
  const items = [
    item('Buy groceries', { kind: 'task', doneAt: now - 3 * D, sectionId: 2 }),
    item('Finish chorus for Glass', { sectionId: 3 }),
    item('Buy guitar strings', { kind: 'task', sectionId: 3 }),
  ];
  assert.deepEqual(completions('#m', items, sections).map((c) => [c.type, c.value]), [['section', '#music ']]);
  assert.deepEqual(completions('Write #w', items, sections).map((c) => c.value), ['Write #work ']);
  const c = completions('buy', items, sections, now);
  assert.deepEqual(c.map((x) => [x.type, x.label]), [['open', 'Buy guitar strings'], ['again', 'Buy groceries']]);
  assert.match(c[1].hint, /3 days ago/);
  assert.deepEqual(completions('chorus', items, sections).map((x) => x.type), ['open']);
  assert.deepEqual(completions('b', items, sections), [], 'one letter is too little');
});

test('suggestedTasks: repeat one-offs, a quiet section, and a missing tiny step', () => {
  const items = [
    item('Buy groceries', { kind: 'task', doneAt: now - 9 * D, sectionId: 2 }),
    item('Buy groceries', { kind: 'task', doneAt: now - 2 * D, sectionId: 2 }),
    item('Pay rent', { kind: 'task', doneAt: now - 30 * D, sectionId: 2 }),       // only once: not suggested
    item('Glass EP', { sectionId: 3, lastTouched: now - 12 * D }),                  // Music quiet 12 days, no step
    item('Q4 doc', { sectionId: 1, lastTouched: now, nextStep: 'Outline' }),
    item('Record a MM', { sectionId: 3, repeatDays: '1', lastTouched: now - 12 * D }),
  ];
  const s = suggestedTasks(items, sections, now);
  assert.deepEqual(s.map((x) => x.type), ['again', 'quiet', 'step']);
  assert.equal(s[0].label, 'Add again: Buy groceries');
  assert.equal(s[1].label, 'Something for Personal?');
  assert.equal(s[1].section.name, 'Personal', 'Personal has nothing open, so it comes first');
  assert.equal(s[1].value, '#personal ');
  assert.equal(s[2].item.title, 'Glass EP');
});

test('parseLog: logs only against a measurement you track', () => {
  const metrics = [
    { id: 1, name: 'Run', unit: 'mi' },
    { id: 2, name: 'Squat', unit: 'lb' },
    { id: 3, name: 'Bench press', unit: 'lb' },
    { id: 4, name: 'Weight', unit: 'lb' },
    { id: 5, name: 'Followers', unit: '', social: 'instagram' },
    { id: 6, name: 'Swim', unit: 'm', archived: 1 },
  ];
  const id = (t) => parseLog(t, metrics)?.metric.id ?? null;
  assert.deepEqual(parseLog('ran 3 mi', metrics), { metric: metrics[0], value: 3 });
  assert.equal(parseLog('run 3.5 miles', metrics).value, 3.5);
  assert.equal(id('Run 4'), 1);
  assert.equal(id('squat 315'), 2);
  assert.equal(id('squat 315 lbs'), 2);
  assert.equal(id('bench 225'), 3);
  assert.equal(id('bench press 225 lb'), 3);
  assert.equal(id('weighed 182.4'), 4);
  // Not logs: wrong unit, no matching measurement, social and archived ones, ordinary tasks.
  assert.equal(id('run 5k'), null);
  assert.equal(id('email 3 people'), null);
  assert.equal(id('followers 1200'), null);
  assert.equal(id('swim 400 m'), null);
  assert.equal(id('Run the numbers for Q3'), null);
  assert.equal(id('Record a MM'), null);
});

test('parseLog: the three big lifts log even before they are set up', () => {
  const none = [{ id: 1, name: 'Run', unit: 'mi' }];
  for (const [t, name, v] of [['bench 225', 'Bench', 225], ['benched 230 lbs', 'Bench', 230], ['bench press 225', 'Bench', 225], ['deadlift 405', 'Deadlift', 405], ['DL 405', 'Deadlift', 405], ['deads 395', 'Deadlift', 395], ['squat 315', 'Squat', 315], ['squats 300 lb', 'Squat', 300]]) {
    const r = parseLog(t, none);
    assert.equal(r?.create?.name, name, t);
    assert.deepEqual(r.create, { name, unit: 'lb', kind: 'best', grp: 'Lifts' });
    assert.equal(r.value, v);
  }
  assert.equal(parseLog('squat 140 kg', none), null);
  assert.equal(parseLog('bench sweep 3', none), null);
  // Already tracked (say from the Year Calendar import): it logs there, nothing new.
  const have = [{ id: 7, name: 'Deadlift', unit: 'lbs', grp: '1000 lb club' }];
  assert.equal(parseLog('dl 405', have).metric.id, 7);
  assert.equal(parseLog('dl 405', have).create, undefined);
});
