// Tests for the rubric itself: an eval is only worth its score if the grader can tell good from bad.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grade, count, verbFirst, concrete, quickStart, short, statedMinutes, toSteps } from '../lib/rubric.mjs';

const good = ['Open the session file', 'Pick three reference tracks', 'Record one rough minute'];

test('a good breakdown passes every check', () => {
  const g = grade(good);
  assert.equal(g.pass, true);
  assert.equal(g.score, 1);
});

test('count: 1 to 5 steps', () => {
  assert.equal(count([]).pass, false);
  assert.equal(count(good).pass, true);
  assert.equal(count(Array(6).fill('Open the doc')).pass, false);
});

test('verb-first catches nouns, pronouns and gerunds, with partial credit', () => {
  const r = verbFirst(['The mix needs work', 'Open the session', 'Working on vocals', 'You should rest']);
  assert.equal(r.pass, false);
  assert.equal(r.score, 0.25);
  assert.match(r.reason, /The mix needs work/);
});

test('concrete catches vague verbs and one-word steps', () => {
  for (const s of ['Work on the EP', 'Think about the chorus', 'Brainstorm ideas', 'Figure out the bridge', 'Practice', 'Tidy stuff etc.']) {
    assert.equal(concrete([s]).pass, false, s);
  }
  assert.equal(concrete(good).pass, true);
});

test('quick start: the first step is one small action, ten minutes or less', () => {
  assert.equal(quickStart(['Write for 10 minutes']).pass, true);
  assert.equal(quickStart(['Write for 30 minutes']).pass, false);
  assert.equal(quickStart(['Practice for an hour']).pass, false);
  assert.equal(quickStart(['Open the doc and then write the intro']).pass, false);
  assert.equal(quickStart(['Finish the whole mix']).pass, false);
  assert.equal(quickStart([]).pass, false);
});

test('stated minutes are read from the step', () => {
  assert.equal(statedMinutes('Record a 10-minute take'), 10);
  assert.equal(statedMinutes('Run for 2 hours'), 120);
  assert.equal(statedMinutes('Stretch for 5-10 min'), 5);
  assert.equal(statedMinutes('Open the doc'), null);
});

test('short: under 80 characters each', () => {
  assert.equal(short(['x'.repeat(79)]).pass, true);
  assert.equal(short(['x'.repeat(80)]).pass, false);
});

test('outputs can be lines or a JSON array', () => {
  assert.deepEqual(toSteps('a\n\n b \n'), ['a', 'b']);
  assert.deepEqual(toSteps('["a","b"]'), ['a', 'b']);
  assert.deepEqual(toSteps(['a']), ['a']);
});
