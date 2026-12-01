// Pure maths for measurements: weekly series, yearly summaries, groups. No DOM.

import { dayKey } from './scoring.mjs';

const DAY_MS = 86400000;
const parse = (day) => new Date(`${day}T12:00:00`);

/** Monday of the week holding `day` (YYYY-MM-DD). */
export function weekOf(day) {
  const d = parse(day);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dayKey(d.getTime());
}
export function addDays(day, n) {
  const d = parse(day);
  d.setDate(d.getDate() + n);
  return dayKey(d.getTime());
}
/** Mondays from the first week of `year` up to and including the week holding `until` (or year end). */
export function weeksOfYear(year, until) {
  const out = [];
  let w = weekOf(`${year}-01-01`);
  const end = until && until.slice(0, 4) === String(year) ? weekOf(until) : weekOf(`${year}-12-31`);
  while (w <= end) { out.push(w); w = addDays(w, 7); }
  return out;
}

/** How one week's entries roll up into a single number for a metric. */
export function rollup(kind, values) {
  if (!values.length) return null;
  if (kind === 'sum') return values.reduce((a, b) => a + b, 0);
  if (kind === 'best') return Math.max(...values);
  return values[values.length - 1]; // latest
}

/** [{week, value}] for each week in `weeks`. Entries must be sorted by day. */
export function weeklySeries(metric, entries, weeks) {
  const by = new Map();
  for (const e of entries) {
    if (e.metricId !== metric.id) continue;
    const w = weekOf(e.day);
    if (!by.has(w)) by.set(w, []);
    by.get(w).push(e.value);
  }
  return weeks.map((week) => ({ week, value: rollup(metric.kind, by.get(week) || []) }));
}

const inYear = (entries, metric, year, until) => entries.filter((e) => e.metricId === metric.id && e.day.startsWith(String(year)) && (!until || e.day <= until));

/**
 * Year summary for a metric, up to `until` (YYYY-MM-DD) when given, so this year can be compared
 * with the same point last year.
 */
export function yearSummary(metric, entries, year, until) {
  const es = inYear(entries, metric, year, until);
  if (!es.length) return null;
  const vals = es.map((e) => e.value);
  if (metric.kind === 'sum') {
    return { total: vals.reduce((a, b) => a + b, 0), days: new Set(es.map((e) => e.day)).size, weeks: new Set(es.map((e) => weekOf(e.day))).size };
  }
  if (metric.kind === 'best') return { best: Math.max(...vals), count: es.length };
  return { first: vals[0], last: vals[vals.length - 1], low: Math.min(...vals), high: Math.max(...vals), count: es.length };
}

/** Same calendar day one year earlier. */
export function sameDayLastYear(day) {
  return `${Number(day.slice(0, 4)) - 1}${day.slice(4)}`;
}

/** Percentage change, rounded; null when there is nothing to compare with. */
export function pctChange(now, before) {
  if (now == null || !before) return null;
  return Math.round(((now - before) / before) * 100);
}

/** Groups such as "1000 lb club": the sum of each member's best for the year vs the group goal. */
export function groups(metrics, entries, year) {
  const out = new Map();
  for (const m of metrics) {
    if (!m.grp || m.archived) continue;
    const g = out.get(m.grp) || { name: m.grp, goal: null, members: [], total: 0 };
    if (m.grpGoal != null) g.goal = Math.max(g.goal ?? 0, m.grpGoal);
    const s = m.kind === 'best' ? yearSummary(m, entries, year) : null;
    const best = s ? s.best : null;
    g.members.push({ metric: m, best });
    g.total += best || 0;
    out.set(m.grp, g);
  }
  return [...out.values()];
}

/** Progress toward a goal in [0,1]. For 'down' goals, progress is measured from `start`. */
export function goalProgress(value, goal, dir = 'up', start) {
  if (value == null || goal == null) return null;
  if (dir === 'down') {
    if (start == null || start <= goal) return value <= goal ? 1 : 0;
    return Math.max(0, Math.min(1, (start - value) / (start - goal)));
  }
  return goal > 0 ? Math.max(0, Math.min(1, value / goal)) : null;
}

/** Days each section was worked on, per week: Map(sectionId -> Map(week -> days)). */
export function sectionWeeks(touchDays) {
  const out = new Map();
  const seen = new Set();
  for (const t of touchDays) {
    const key = `${t.sectionId}|${t.day}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const w = weekOf(t.day);
    if (!out.has(t.sectionId)) out.set(t.sectionId, new Map());
    const m = out.get(t.sectionId);
    m.set(w, (m.get(w) || 0) + 1);
  }
  return out;
}

/** The last n Mondays ending with the week holding `today`. */
export function lastWeeks(n, today = dayKey()) {
  const end = weekOf(today);
  return Array.from({ length: n }, (_, i) => addDays(end, -7 * (n - 1 - i)));
}

export function fmt(n, digits = 1) {
  if (n == null) return '–';
  const r = Math.round(n * 10 ** digits) / 10 ** digits;
  return r.toLocaleString(undefined, { maximumFractionDigits: digits });
}

export { DAY_MS };
