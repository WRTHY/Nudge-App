// The week: planned and logged in one-week chunks, Monday to Sunday. Pure helpers for the day
// bar at the top of Today and the panel under it (what's due, the weigh-in, the workout). Easy to test.

import { dayKey, isRecurring, repeatDays } from './scoring.mjs';
import { dueDate } from './task.mjs';

const DAY = 86_400_000;
const noon = (day) => new Date(`${day}T12:00:00`);
export const addDays = (day, n) => { const d = noon(day); d.setDate(d.getDate() + n); return dayKey(d.getTime()); };

/** Monday of the week holding `day`. */
export function mondayOf(day) {
  const d = noon(day);
  return addDays(day, -((d.getDay() + 6) % 7));
}

/** The seven days (Mon..Sun) of the week holding `day`. */
export const weekOf = (day) => { const m = mondayOf(day); return Array.from({ length: 7 }, (_, i) => addDays(m, i)); };

/** The day a card is due on, as YYYY-MM-DD, or null. */
export const dueDay = (item) => { const d = dueDate(item.due); return d ? dayKey(d.getTime()) : null; };

const open = (i) => !i.doneAt && !i.parked;

/**
 * What one day holds: routines due that weekday, cards due that day (soonest first), and, on
 * today, cards whose due date has passed. Routines on today come from the checklist instead,
 * so late ones carry over the way they always have.
 */
export function dayPlan(items, day, today = dayKey()) {
  const wd = noon(day).getDay();
  const cards = items.filter((i) => open(i) && !isRecurring(i) && i.due);
  const byTime = (a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.id - b.id);
  return {
    routines: items.filter((i) => open(i) && isRecurring(i) && repeatDays(i).includes(wd)),
    due: cards.filter((i) => dueDay(i) === day).sort(byTime),
    overdue: day === today ? cards.filter((i) => dueDay(i) < today).sort(byTime) : [],
  };
}

/** How many open things fall on each day of the week (for the dots on the day bar). */
export function weekCounts(items, day, today = dayKey()) {
  return weekOf(day).map((d) => { const p = dayPlan(items, d, today); return p.routines.length + p.due.length; });
}

/* ---------- the body: weigh-in and workouts ----------
   The Body log pack (settings.bodyLog): a weigh-in on one day of the week, a rotation of lifts (the
   first workout days of the week go through them in order) and runs on workout days. A workout day
   is any day with a lift or a run logged. With no setting, it's the classic log: bench, deadlift,
   squat, weigh-in Mondays, lb and miles. */

export const CLASSIC_BODY = { on: true, lifts: ['Bench', 'Deadlift', 'Squat'], weighDay: 1, weightUnit: 'lb', distUnit: 'mi' };
export const LIFT_ORDER = CLASSIC_BODY.lifts;

/** settings.bodyLog, cleaned. Same rules as cleanBody in src/main/packs.js (test/week.test.mjs checks they agree). */
export function bodyConfig(v) {
  if (!v || typeof v !== 'object') return { ...CLASSIC_BODY, lifts: [...CLASSIC_BODY.lifts] };
  const lifts = (Array.isArray(v.lifts) ? v.lifts : []).map((x) => String(x ?? '').trim().slice(0, 30)).filter(Boolean);
  const wd = Number(v.weighDay);
  return {
    on: v.on !== false,
    lifts: [...new Set(lifts)].slice(0, 6),
    weighDay: v.weighDay === null ? null : (v.weighDay !== '' && v.weighDay != null && Number.isInteger(wd) && wd >= 0 && wd <= 6 ? wd : 1),
    weightUnit: ['lb', 'kg'].includes(v.weightUnit) ? v.weightUnit : 'lb',
    distUnit: ['mi', 'km'].includes(v.distUnit) ? v.distUnit : 'mi',
  };
}

/** What a first log creates: the weight, the run and each lift, in this log's units. */
export function bodySpecs(cfg = CLASSIC_BODY) {
  return {
    weight: { name: 'Weight', unit: cfg.weightUnit, kind: 'latest' },
    run: { name: 'Run', unit: cfg.distUnit, kind: 'sum' },
    lift: (name) => ({ name, unit: cfg.weightUnit, kind: 'best', grp: 'Lifts' }),
  };
}
export const BODY = bodySpecs();

const named = (metrics, name) => (metrics || []).find((m) => !m.archived && !m.social && m.name.toLowerCase() === name.toLowerCase())
  || (metrics || []).find((m) => !m.archived && !m.social && m.name.toLowerCase().split(/\s+/)[0] === name.toLowerCase());

/** The measurements the day panel logs to (any may be missing until the first log creates it). */
export function bodyMetrics(metrics, cfg = CLASSIC_BODY) {
  return {
    weight: named(metrics, 'Weight') || null,
    run: named(metrics, 'Run') || null,
    lifts: Object.fromEntries(cfg.lifts.map((n) => [n, named(metrics, n) || null])),
  };
}

/**
 * The workout for `day`: which workout of the week it is (1-based) and the lift it calls for (the
 * next of the rotation not yet logged this week; null once all are in), plus anything already
 * logged that day.
 */
export function workoutFor(entries, metrics, day, cfg = CLASSIC_BODY) {
  const LIFT_ORDER = cfg.lifts;
  const b = bodyMetrics(metrics, cfg);
  const liftIds = new Set(Object.values(b.lifts).filter(Boolean).map((m) => m.id));
  const runId = b.run?.id;
  const week = new Set(weekOf(day));
  const workoutDays = [...new Set((entries || []).filter((e) => week.has(e.day) && (liftIds.has(e.metricId) || e.metricId === runId)).map((e) => e.day))].sort();
  const n = workoutDays.filter((d) => d < day).length;
  const on = (id) => (entries || []).filter((e) => e.day === day && e.metricId === id);
  const liftDone = LIFT_ORDER.find((name) => b.lifts[name] && on(b.lifts[name].id).length);
  // In order, skipping one already in this week: a forgotten deadlift on Wednesday is still owed on Thursday.
  const loggedBefore = (name) => b.lifts[name] && (entries || []).some((e) => e.metricId === b.lifts[name].id && week.has(e.day) && e.day < day);
  const lift = liftDone || LIFT_ORDER.find((name) => !loggedBefore(name)) || null;
  const liftEntry = lift && b.lifts[lift] ? on(b.lifts[lift].id).at(-1) || null : null;
  return {
    number: n + 1,
    isWorkout: workoutDays.includes(day),
    lift,
    liftEntry,
    runEntry: runId ? on(runId).at(-1) || null : null,
  };
}

/** The weekly weigh-in: due on the log's weigh-in day (Monday by default), with what's logged. */
export function weighIn(entries, metrics, day, cfg = CLASSIC_BODY) {
  if (cfg.weighDay == null || noon(day).getDay() !== cfg.weighDay) return null;
  const w = bodyMetrics(metrics, cfg).weight;
  return { entry: w ? (entries || []).filter((e) => e.day === day && e.metricId === w.id).at(-1) || null : null };
}

/** "Mon, Dec 7" style heading, with Today/Tomorrow/Yesterday where it fits. */
export function dayTitle(day, today = dayKey()) {
  const diff = Math.round((noon(day) - noon(today)) / DAY);
  const date = noon(day).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  return diff === 0 ? `Today · ${date}` : diff === 1 ? `Tomorrow · ${date}` : diff === -1 ? `Yesterday · ${date}` : date;
}
