const { test } = require('node:test');
const assert = require('node:assert/strict');
const { FocusTimer } = require('../src/main/timer');

test('focus timer: start, extend, finish, stop', async () => {
  let t = 1_000_000;
  const changes = [], finished = [];
  const ft = new FocusTimer({ now: () => t, onChange: (s) => changes.push(s), onFinish: (s) => finished.push(s) });
  const s = ft.start(7, 'Finish chorus', 10);
  assert.equal(s.remainingMs, 600000);
  t += 120000;
  assert.equal(ft.get().remainingMs, 480000);
  ft.extend(10);
  assert.equal(ft.get().remainingMs, 1080000);
  assert.equal(ft.get().minutes, 20);
  ft.finish();
  assert.equal(finished.length, 1);
  assert.equal(ft.get().finished, true);
  // extending after it finished restarts the clock from now
  ft.extend(10);
  assert.equal(ft.get().finished, false);
  assert.ok(ft.get().remainingMs >= 600000);
  assert.equal(ft.stop().itemId, 7);
  assert.equal(ft.get(), null);
  assert.equal(changes.at(-1), null);
});

test('focus timer fires on its own', async () => {
  const ft = new FocusTimer({});
  await new Promise((resolve) => {
    ft.onFinish = resolve;
    ft.start(1, 'x', 0.0005); // 30 ms
  });
  assert.equal(ft.get().finished, true);
  ft.stop();
});

test('a pomodoro break carries its kind and round', () => {
  let t = 0;
  const timer = new FocusTimer({ now: () => t });
  assert.equal(timer.start(1, 'Song', 25).kind, 'focus');
  assert.equal(timer.get().round, 1);
  const b = timer.start(1, 'Song', 5, { kind: 'break', round: 3 });
  assert.equal(b.kind, 'break');
  assert.equal(b.round, 3);
  assert.equal(b.endsAt, 5 * 60000);
  timer.stop();
});
