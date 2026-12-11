// Phase 2 "Rhythm": evening cards, the weekly review, rewards, stuck and welcome back, nudges, the tray dot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  rhythmSettings, eveningDay, isAfter, eveningCard, launchPick, lastFelt, windDownItem, journalAppend,
  mondayOf, reviewWeek, reviewDue, lookBack, parkCandidates, isStuck, isWelcomeBack, nudgeStyleFor, nudgeCopy,
  nudgeStats, nudgeSummary, trayWarmth, earnRule, bigDayProgress, roundsDone,
} from '../src/renderer/rhythm.mjs';
import { suggest, isFocus, snoozed, dayKey } from '../src/renderer/scoring.mjs';

const require = createRequire(import.meta.url);
const { paintDot, DOT_COLORS } = require('../src/main/traydot.js');

const DAY = 86400000;
const at = (s) => new Date(s).getTime();
const sections = [{ id: 1, name: 'Work' }, { id: 2, name: 'Personal' }, { id: 3, name: 'Music' }, { id: 9, name: 'Inbox' }];
const NOW = at('2026-12-02T21:30:00'); // a Wednesday evening
const item = (id, sectionId, lastDays, extra = {}) => ({
  id, sectionId, title: `item ${id}`, kind: 'project', priority: 0, createdAt: NOW - 40 * DAY,
  lastTouched: lastDays == null ? null : NOW - lastDays * DAY, doneAt: null, snoozedUntil: null, recentDays: [], ...extra,
});

test('settings fall back to sensible defaults and drop junk', () => {
  assert.deepEqual(rhythmSettings({}), { launch: true, projectTime: '21:00', windDown: true, windDownTime: '23:30', reviewDay: 0, nudgeStyle: 'auto' });
  const s = rhythmSettings({ projectTime: 'soon', windDown: false, reviewDay: 1, nudgeStyle: 'loud', launch: false });
  assert.equal(s.projectTime, '21:00');
  assert.equal(s.windDown, false);
  assert.equal(s.reviewDay, 1);
  assert.equal(s.nudgeStyle, 'auto');
  assert.equal(s.launch, false);
});

test('an evening runs past midnight and ends at 4 am', () => {
  assert.equal(eveningDay(at('2026-12-02T23:00:00')), '2026-12-02');
  assert.equal(eveningDay(at('2026-12-03T01:30:00')), '2026-12-02');
  assert.equal(eveningDay(at('2026-12-03T04:00:00')), '2026-12-03');
  assert.equal(isAfter('21:00', at('2026-12-02T20:59:00')), false);
  assert.equal(isAfter('21:00', at('2026-12-02T21:00:00')), true);
  assert.equal(isAfter('21:00', at('2026-12-03T02:00:00')), true, 'still project time after midnight');
  assert.equal(isAfter('21:00', at('2026-12-03T09:00:00')), false, 'a new day');
  assert.equal(isAfter('00:30', at('2026-12-02T23:00:00')), false, 'an after-midnight time is later, not earlier');
  assert.equal(isAfter('00:30', at('2026-12-03T00:45:00')), true);
  assert.equal(isAfter('04:00', at('2026-12-03T03:59:00')), true, "04:00 means the whole evening day");
});

test('the launch card shows at project time until done, and wind-down takes over later', () => {
  const s = { projectTime: '21:00', windDownTime: '23:30' };
  assert.equal(eveningCard({ now: at('2026-12-02T20:00:00'), settings: s }), null);
  assert.equal(eveningCard({ now: NOW, settings: s }), 'launch');
  assert.equal(eveningCard({ now: NOW, settings: s, focusing: true }), null, 'never during a session');
  assert.equal(eveningCard({ now: NOW, settings: s, moments: [{ kind: 'launch', day: '2026-12-02' }] }), null);
  assert.equal(eveningCard({ now: at('2026-12-02T23:45:00'), settings: s }), 'winddown');
  assert.equal(eveningCard({ now: at('2026-12-03T00:30:00'), settings: s, moments: [{ kind: 'winddown', day: '2026-12-02' }] }), null);
  assert.equal(eveningCard({ now: at('2026-12-02T23:45:00'), settings: { ...s, windDown: false } }), 'launch');
  assert.equal(eveningCard({ now: NOW, settings: { ...s, launch: false } }), null);
});

test('the evening pick skips work sections and one-offs', () => {
  const items = [item(1, 1, 20), item(2, 2, 2, { kind: 'task' }), item(3, 3, 5)];
  const pick = launchPick(suggest(items, sections, NOW), sections);
  assert.equal(pick.item.id, 3);
  // Only work left: offer it rather than nothing.
  assert.equal(launchPick(suggest([item(1, 1, 20)], sections, NOW), sections).item.id, 1);
});

test('lastFelt finds your own words about this project, or its section', () => {
  const items = [item(1, 3, 2), item(2, 3, 4), item(3, 2, 1)];
  const sessions = [{ itemId: 3, felt: 'meh' }, { itemId: 2, felt: 'So good once I started' }];
  assert.equal(lastFelt(items[1], sessions, items), 'So good once I started');
  assert.equal(lastFelt(items[0], sessions, items), 'So good once I started', 'same section');
  assert.equal(lastFelt(item(4, 1, 1), sessions, items), null);
});

test('wind-down sets tomorrow\'s step on the last project moved today', () => {
  const a = item(1, 2, 0), b = item(2, 3, 0), t = item(3, 2, 0, { kind: 'task' });
  assert.equal(windDownItem([], [a, b, t], null).id, 2);
  assert.equal(windDownItem([], [], { item: a }).id, 1);
  assert.equal(windDownItem([], [], null), null);
});

test('journal lines append with the weekday and keep what was there', () => {
  assert.equal(journalAppend('', 'Finished the chorus', NOW), 'Wed: Finished the chorus');
  assert.equal(journalAppend('Mon: gym', 'Finished the chorus', NOW), 'Mon: gym\nWed: Finished the chorus');
  assert.equal(journalAppend('Mon: gym', '   ', NOW), 'Mon: gym');
});

test('the weekly review plans next week on Sunday and this week on Monday', () => {
  const sun = at('2026-12-06T19:00:00'), mon = at('2026-12-07T09:00:00'), tue = at('2026-12-08T09:00:00');
  assert.equal(mondayOf(NOW), '2026-11-30');
  assert.equal(reviewWeek(sun), '2026-12-07');
  assert.equal(reviewWeek(mon), '2026-12-07');
  assert.equal(reviewDue({ now: sun }), true);
  assert.equal(reviewDue({ now: mon }), true);
  assert.equal(reviewDue({ now: tue }), false);
  assert.equal(reviewDue({ now: mon, moments: [{ kind: 'review', day: '2026-12-07' }] }), false);
  assert.equal(reviewDue({ now: sun, settings: { reviewDay: 1 } }), false);
  assert.equal(reviewDue({ now: tue, settings: { reviewDay: 1 } }), true);
});

test('look back counts the last 7 days and names quiet sections', () => {
  const today = dayKey(NOW), old = dayKey(NOW - 10 * DAY);
  const items = [item(1, 1, 0, { recentDays: [today] }), item(2, 3, 10, { recentDays: [old] })];
  const sessions = [{ startedAt: NOW - DAY, endedAt: NOW - DAY + 25 * 60000 }, { startedAt: NOW - 9 * DAY, endedAt: NOW - 9 * DAY + 60000 }];
  const back = lookBack({ items, sections, sessions, now: NOW });
  assert.deepEqual(back, { moved: 1, sessions: 1, minutes: 25, quiet: ['Music'] });
});

test('projects quiet three weeks are offered for parking; parked ones are never suggested', () => {
  const items = [item(1, 2, 25), item(2, 2, 3), item(3, 2, 30, { parked: 1 }), item(4, 2, 30, { kind: 'task' })];
  assert.deepEqual(parkCandidates(items, NOW).map((i) => i.id), [1]);
  assert.ok(!suggest(items, sections, NOW).some((s) => s.item.id === 3));
});

test('focus projects get a boost for their week only', () => {
  const focus = item(1, 2, 2, { focusWeek: '2026-11-30' });
  const stale = item(2, 3, 9);
  assert.equal(isFocus(focus, NOW), true);
  assert.equal(isFocus(focus, NOW + 7 * DAY), false);
  const [top] = suggest([focus, stale], sections, NOW);
  assert.equal(top.item.id, 1);
  assert.match(top.reason, /focus projects/);
});

test('"Not now" can snooze for several days', () => {
  const s = item(1, 2, 5, { snoozedUntil: dayKey(NOW + 2 * DAY) });
  assert.equal(snoozed(s, NOW), true);
  assert.equal(snoozed(s, NOW + 3 * DAY), false);
  assert.equal(suggest([s], sections, NOW).length, 0);
});

test('stuck after three skips, asked once a fortnight', () => {
  assert.equal(isStuck(item(1, 2, 5, { skips14: 2 }), NOW), false);
  assert.equal(isStuck(item(1, 2, 5, { skips14: 3 }), NOW), true);
  assert.equal(isStuck(item(1, 2, 5, { skips14: 4, lastStuck: NOW - 3 * DAY }), NOW), false);
  assert.equal(isStuck(item(1, 2, 5, { skips14: 4, lastStuck: NOW - 15 * DAY }), NOW), true);
});

test('welcome back for a project dropped two weeks or more, not one never started', () => {
  assert.equal(isWelcomeBack(item(1, 2, 13), NOW), false);
  assert.equal(isWelcomeBack(item(1, 2, 14), NOW), true);
  assert.equal(isWelcomeBack(item(1, 2, null), NOW), false);
  assert.equal(isWelcomeBack(item(1, 2, 30, { kind: 'task' }), NOW), false);
});

test('nudge style: fixed, off, or alternating by day to compare', () => {
  assert.equal(nudgeStyleFor('firm', '2026-12-02'), 'firm');
  assert.equal(nudgeStyleFor('off', '2026-12-02'), null);
  const a = nudgeStyleFor('auto', '2026-12-02'), b = nudgeStyleFor('auto', '2026-12-03');
  assert.notEqual(a, b);
  assert.ok(['gentle', 'firm'].includes(a));
  const gentle = nudgeCopy('launch', 'gentle', { title: 'Mix', step: 'Open the session' });
  const firm = nudgeCopy('launch', 'firm', { title: 'Mix', step: 'Open the session' });
  assert.notEqual(gentle.title, firm.title);
  assert.match(firm.body, /Open the session/);
  assert.match(nudgeCopy('cue', 'gentle', { title: 'Mix', cue: 'After dinner' }).title, /^After dinner: time for Mix/);
});

test('the nudge experiment reports start rates once two weeks are in', () => {
  const n = (style, daysAgo, started) => ({ style, sentAt: NOW - daysAgo * DAY, startedAt: started ? NOW : null });
  const early = nudgeStats([n('gentle', 3, true), n('firm', 2, false)], NOW);
  assert.equal(early.ready, false);
  assert.match(nudgeSummary(early), /settle after two weeks/);
  const list = [n('gentle', 15, true), n('gentle', 13, true), n('gentle', 11, false), n('firm', 14, false), n('firm', 12, true), n('firm', 10, false)];
  const st = nudgeStats(list, NOW);
  assert.deepEqual([st.gentle, st.firm, st.ready], [{ sent: 3, started: 2 }, { sent: 3, started: 1 }, true]);
  assert.match(nudgeSummary(st), /Gentle works better/);
  assert.equal(nudgeSummary(nudgeStats([], NOW)), 'No nudges sent yet.');
});

test('the tray dot warms with the quietest personal project, ignoring work, tasks, routines and parked', () => {
  const items = [
    item(1, 1, 30),                       // work: ignored
    item(2, 2, 2),
    item(3, 3, 9),                        // music, 9 days
    item(4, 2, 40, { kind: 'task' }),     // one-off: ignored
    item(5, 3, 40, { repeatDays: '1' }),  // routine: ignored
    item(6, 2, 40, { parked: 1 }),        // parked: ignored
    item(7, 9, 40),                       // inbox: ignored
  ];
  const w = trayWarmth(items, sections, NOW);
  assert.equal(w.item.id, 3);
  assert.equal(w.days, 9);
  assert.equal(w.level, 2);
  assert.equal(trayWarmth([item(2, 2, 1)], sections, NOW).level, 0);
  assert.equal(trayWarmth([item(2, 2, 15)], sections, NOW).level, 3);
});

test('paintDot draws a coloured dot in the corner and leaves the rest alone', () => {
  const w = 16, h = 16;
  const bmp = Buffer.alloc(w * h * 4, 0);
  const out = paintDot(bmp, w, h, DOT_COLORS[3]);
  const px = (x, y) => [...out.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)];
  assert.deepEqual(px(0, 0), [0, 0, 0, 0]);
  assert.deepEqual(px(12, 12), [68, 68, 239, 255], 'BGRA red in the middle of the dot');
  assert.equal(bmp[(12 * w + 12) * 4 + 3], 0, 'the input is not modified');
});

test('reward rules read plainly', () => {
  assert.equal(earnRule('small'), '10 minutes of focus');
  assert.equal(earnRule('big'), '60 minutes of focus in one day');
});

test('the pomodoro break shows how far today is from the big reward', () => {
  const now = at('2026-12-04T15:00:00');
  const s = (from, mins) => ({ startedAt: at(from), endedAt: at(from) + mins * 60000 });
  const rewards = [{ id: 1, label: 'A Spindrift', size: 'small' }, { id: 4, label: 'A Slay the Spire run', size: 'big' }];
  const sessions = [s('2026-12-03T22:00:00', 50), s('2026-12-04T13:00:00', 25), s('2026-12-04T14:00:00', 10), { startedAt: at('2026-12-04T14:40:00'), endedAt: null }];
  const p = bigDayProgress({ sessions, rewards, earned: [], now });
  assert.equal(p.minutes, 35); // yesterday and the running session don't count
  assert.equal(p.left, 25);
  assert.equal(p.big.label, 'A Slay the Spire run');
  assert.equal(p.earned, null);
  const got = bigDayProgress({ sessions, rewards, earned: [{ size: 'big', label: 'A Slay the Spire run', earnedAt: at('2026-12-04T14:10:00') }], now });
  assert.equal(got.earned.label, 'A Slay the Spire run');
  assert.equal(bigDayProgress({ sessions: [s('2026-12-04T09:00:00', 70)], now }).left, 0);
  assert.equal(bigDayProgress({ now }).big, null);
});

test('pomodoro rounds fill four dots, then start a fresh set', () => {
  assert.equal(roundsDone(1, false), 0);
  assert.equal(roundsDone(1, true), 1);
  assert.equal(roundsDone(3, false), 2);
  assert.equal(roundsDone(4, true), 4);
  assert.equal(roundsDone(5, false), 0);
  assert.equal(roundsDone(5, true), 1);
});

test('day-job sections come from settings.dayJob, else the Work/Job/Office name rule', async () => {
  const { setDayJob, isWorkSection } = await import('../src/renderer/rhythm.mjs');
  try {
    assert.equal(isWorkSection({ name: 'Work' }), true);
    assert.equal(isWorkSection({ name: 'Studio' }), false);
    setDayJob(['Studio']);
    assert.equal(isWorkSection({ name: 'studio ' }), true, 'case and spaces ignored');
    assert.equal(isWorkSection({ name: 'Work' }), false, 'the list replaces the name rule');
    setDayJob([]);
    assert.equal(isWorkSection({ name: 'Work' }), false, 'an empty list: no day job at all');
  } finally { setDayJob(null); }
  assert.equal(isWorkSection({ name: 'Work' }), true);
});
