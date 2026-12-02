// Phase 4 "Horizon": pure logic for life goals (progress and pace), the year view, social stats
// and what the AI weekly review gets to read. No DOM, no database: easy to test.

import { dayKey } from './scoring.mjs';
import { weekOf, addDays, fmt } from './stats.mjs';
import { progress } from './momentum.mjs';

const DAY_MS = 86400000;
const days = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / DAY_MS);
const clamp = (x) => Math.max(0, Math.min(1, x));

/* ---------- life goals ---------- */

/** "3 months left", "2 weeks left", "5 days left", "Due today", "Ended 4 days ago". */
export function timeLeft(today, due) {
  const d = days(today, due);
  if (d < 0) return `Ended ${-d === 1 ? 'yesterday' : `${-d} days ago`}`;
  if (d === 0) return 'Due today';
  if (d < 14) return `${d} day${d === 1 ? '' : 's'} left`;
  if (d < 70) return `${Math.round(d / 7)} weeks left`;
  return `${Math.round(d / 30.4)} months left`;
}

/** Entries for one measurement between two days (inclusive), in order. */
const between = (entries, metricId, from, to) =>
  entries.filter((e) => e.metricId === metricId && e.day >= from && e.day <= to).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));

/** Where a measurement stands for a goal: { value, start }. */
function metricValue(m, entries, from, to) {
  const es = between(entries, m.id, from, to);
  if (m.kind === 'sum') return { value: es.reduce((a, e) => a + e.value, 0), start: 0 };
  if (m.kind === 'best') return { value: es.length ? Math.max(...es.map((e) => e.value)) : null, start: null };
  // Latest: where you were when the goal started (the last value before it, or the first one after).
  const before = entries.filter((e) => e.metricId === m.id && e.day < from).sort((a, b) => (a.day < b.day ? -1 : 1)).pop();
  return { value: es.length ? es[es.length - 1].value : before ? before.value : null, start: before ? before.value : es.length ? es[0].value : null };
}

/**
 * How a goal is going. data: { metrics, entries, items, steps }.
 * Returns { value, target, unit, pct (0-1), expected (0-1), state, left, text, pace }.
 * state: 'achieved' | 'ahead' | 'on-pace' | 'behind' | 'missed' | 'waiting' (nothing logged yet).
 */
export function goalStatus(goal, data, today = dayKey()) {
  const to = today < goal.due ? today : goal.due;
  const span = Math.max(1, days(goal.starts, goal.due));
  const expected = clamp(days(goal.starts, today) / span);
  let value = null, start = null, pct = null, unit = '', text = '', pace = '';

  if (goal.kind === 'metric') {
    const m = data.metrics.find((x) => x.id === goal.metricId);
    if (m) {
      unit = m.unit || '';
      ({ value, start } = metricValue(m, data.entries, goal.starts, to));
      if (value != null) {
        if (goal.dir === 'down') {
          pct = start != null && start > goal.target ? clamp((start - value) / (start - goal.target)) : value <= goal.target ? 1 : 0;
          text = `${fmt(value)}${unit ? ` ${unit}` : ''} now, goal ${fmt(goal.target)}`;
        } else if (m.kind === 'latest' && start != null && start < goal.target) {
          pct = clamp((value - start) / (goal.target - start));
          text = `${fmt(value)} of ${fmt(goal.target)}${unit ? ` ${unit}` : ''}`;
        } else {
          pct = goal.target > 0 ? clamp(value / goal.target) : value >= goal.target ? 1 : 0;
          text = `${fmt(value)} of ${fmt(goal.target)}${unit ? ` ${unit}` : ''}`;
        }
        // For a running total, what keeps you on track.
        if (m.kind === 'sum' && value < goal.target && today <= goal.due) {
          const weeks = Math.max(1, days(today, goal.due) / 7);
          pace = `About ${fmt((goal.target - value) / weeks)}${unit ? ` ${unit}` : ''} a week gets you there.`;
        }
      }
    }
  } else if (goal.kind === 'group') {
    const members = data.metrics.filter((m) => m.grp === goal.grp && !m.archived);
    unit = members[0]?.unit || '';
    const bests = members.map((m) => {
      const es = between(data.entries, m.id, goal.starts, to);
      if (es.length) return Math.max(...es.map((e) => e.value));
      // A lift you haven't re-tested still counts at your last best.
      const old = data.entries.filter((e) => e.metricId === m.id && e.day < goal.starts);
      return old.length ? Math.max(...old.map((e) => e.value)) : null;
    });
    if (bests.some((b) => b != null)) {
      value = bests.reduce((a, b) => a + (b || 0), 0);
      pct = goal.target > 0 ? clamp(value / goal.target) : null;
      text = `${fmt(value)} of ${fmt(goal.target)}${unit ? ` ${unit}` : ''} across ${members.length}`;
    }
  } else if (goal.kind === 'project') {
    const item = (data.items || []).find((i) => i.id === goal.itemId);
    const p = progress(data.steps || [], goal.itemId);
    if (item && item.doneAt) { pct = 1; text = 'Done'; }
    else if (p) { pct = p.done / p.total; value = p.done; text = `${p.done} of ${p.total} steps${p.milestone ? ` · next milestone: ${p.milestone.title}` : ''}`; }
    else { pct = 0; text = item ? 'Add steps to the project to see progress' : 'Project removed'; }
  }

  let state;
  if (goal.doneAt || pct === 1) state = 'achieved';
  else if (today > goal.due) state = 'missed';
  else if (pct == null) state = 'waiting';
  else if (pct >= expected + 0.1) state = 'ahead';
  else if (pct >= expected - 0.05) state = 'on-pace';
  else state = 'behind';
  if (state === 'achieved') pace = '';
  return { value, target: goal.target, unit, pct: pct ?? 0, expected, state, left: timeLeft(today, goal.due), text: text || 'Nothing logged yet', pace };
}

export const STATE_LABEL = { achieved: 'Achieved', ahead: 'Ahead', 'on-pace': 'On pace', behind: 'Behind', missed: 'Ended', waiting: 'Not started' };

/** Goals in the order worth looking at: behind first, then on pace, then the rest; achieved last. */
export function sortGoals(list) {
  const rank = { behind: 0, waiting: 1, 'on-pace': 2, ahead: 3, missed: 4, achieved: 5 };
  return [...list].sort((a, b) => rank[a.status.state] - rank[b.status.state] || (a.goal.due < b.goal.due ? -1 : 1));
}

/* ---------- the year view ---------- */

/** Every week (Monday) that touches the year, each with its seven days. */
export function yearWeeks(year) {
  const out = [];
  for (let w = weekOf(`${year}-01-01`); w <= `${year}-12-31`; w = addDays(w, 7)) {
    out.push({ week: w, days: Array.from({ length: 7 }, (_, i) => addDays(w, i)) });
  }
  return out;
}

/**
 * What happened on each day: entries (with their measurement) and projects worked on.
 * Returns Map day -> { entries: [{ id, name, unit, value, metricId }], moved: [title] }.
 */
export function dayIndex(data) {
  const out = new Map();
  const get = (d) => { let x = out.get(d); if (!x) { x = { entries: [], moved: [] }; out.set(d, x); } return x; };
  const names = new Map(data.metrics.map((m) => [m.id, m]));
  for (const e of data.entries) {
    const m = names.get(e.metricId);
    if (!m || m.archived) continue;
    get(e.day).entries.push({ id: e.id, metricId: m.id, name: m.name, unit: m.unit, value: e.value });
  }
  for (const t of data.touched || []) get(t.day).moved.push(t.title);
  return out;
}

/** A short label for a day cell: the first measurement's value, or a count of what moved. */
export function cellLabel(info) {
  if (!info) return '';
  if (info.entries.length) {
    const e = info.entries[0];
    return `${fmt(e.value)}${e.unit && e.unit.length <= 3 ? e.unit : ''}${info.entries.length > 1 ? '+' : ''}`;
  }
  return info.moved.length ? '•'.repeat(Math.min(3, info.moved.length)) : '';
}

/** How full a day was, 0-4, for the cell's shade. */
export function cellLevel(info) {
  if (!info) return 0;
  return Math.min(4, info.entries.length + info.moved.length);
}

/* ---------- social stats ---------- */

export const PLATFORMS = [
  ['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['youtube', 'YouTube'], ['x', 'X'],
  ['spotify', 'Spotify'], ['soundcloud', 'SoundCloud'], ['other', 'Other'],
];
export const platformLabel = (k) => (PLATFORMS.find(([v]) => v === k) || [, 'Other'])[1];

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, '0');

/** "2026-11-01", "11/01/2026", "2026/11/01" or "Nov 1, 2026" as YYYY-MM-DD, or null. */
export function parseDay(raw) {
  const t = String(raw ?? '').trim().replace(/^"|"$/g, '');
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(t);
  if (m) return valid(m[1], m[2], m[3]);
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t);
  if (m) return valid(m[3], m[1], m[2]); // month first, as exports from US sites write it
  m = /^([A-Za-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})/.exec(t);
  if (m && MONTHS[m[1].toLowerCase()]) return valid(m[3], MONTHS[m[1].toLowerCase()], m[2]);
  return null;
}
function valid(y, mo, d) {
  const s = `${y}-${pad(mo)}-${pad(d)}`;
  const dt = new Date(`${s}T12:00:00`);
  return !Number.isNaN(dt.getTime()) && dayKey(dt.getTime()) === s ? s : null;
}

/**
 * Read a follower history from a CSV: a date column and a number column, with or without a header.
 * With a header, a column named like followers / subscribers / listeners / count / value wins.
 * Returns { rows: [{ day, value }], skipped }.
 */
export function parseSocialCsv(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return { rows: [], skipped: 0 };
  const split = splitCsvLine;
  let first = split(lines[0]);
  let dateCol = 0, valueCol = 1, start = 0;
  if (!parseDay(first[0]) && !first.some((c) => parseDay(c))) {
    start = 1;
    const h = first.map((c) => c.toLowerCase());
    const d = h.findIndex((c) => /date|day|time/.test(c));
    const v = h.findIndex((c) => /follower|subscriber|listener|fan|count|value|total/.test(c));
    if (d >= 0) dateCol = d;
    if (v >= 0) valueCol = v;
    else valueCol = dateCol === 0 ? 1 : 0;
  }
  const rows = [];
  let skipped = 0;
  for (const l of lines.slice(start)) {
    const c = split(l);
    const day = parseDay(c[dateCol]);
    const value = Number(String(c[valueCol] ?? '').replace(/[ ,_]/g, ''));
    if (day && Number.isFinite(value) && String(c[valueCol] ?? '').trim() !== '') rows.push({ day, value });
    else skipped++;
  }
  return { rows, skipped };
}

/** One CSV line into cells: commas, semicolons or tabs, with "quoted, cells" kept whole. */
function splitCsvLine(line) {
  const cells = [];
  let cur = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { cur += '"'; i++; } else quoted = !quoted;
    } else if (!quoted && (ch === ',' || ch === ';' || ch === '\t')) { cells.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

/** Growth over the last 30 days for a social measurement: { now, change } or null. */
export function socialGrowth(metricId, entries, today = dayKey()) {
  const es = entries.filter((e) => e.metricId === metricId && e.day <= today).sort((a, b) => (a.day < b.day ? -1 : 1));
  if (!es.length) return null;
  const last = es[es.length - 1];
  const from = addDays(today, -30);
  const base = [...es].reverse().find((e) => e.day <= from) || es[0];
  return { now: last.value, change: base === last ? null : last.value - base.value };
}

/* ---------- the AI weekly review ---------- */

/**
 * What the AI weekly review reads: plain text about the last 7 days, the goals, and the projects you
 * could pick from (by id). Titles and numbers only; nothing from the journal but the week's one line.
 */
export function reviewContext({ back, candidates, goals = [], journalLine = '', stuck = [] }) {
  const lines = [];
  lines.push(`Last 7 days: ${back.moved} thing${back.moved === 1 ? '' : 's'} moved, ${back.sessions} focus session${back.sessions === 1 ? '' : 's'}${back.minutes ? ` (${back.minutes} min)` : ''}.`);
  if (back.quiet && back.quiet.length) lines.push(`Sections that went quiet: ${back.quiet.join(', ')}.`);
  if (journalLine) lines.push(`Their journal line for the week: ${String(journalLine).slice(0, 200)}`);
  if (stuck.length) lines.push(`Passed on a lot: ${stuck.slice(0, 5).join(', ')}.`);
  if (goals.length) {
    lines.push('Goals:');
    for (const g of goals.slice(0, 6)) lines.push(`- ${g.title}: ${STATE_LABEL[g.state] || g.state}, ${g.text}, ${g.left.toLowerCase()}`);
  }
  lines.push('Projects they could focus on (id: title, section, days since touched, first step):');
  for (const c of candidates.slice(0, 25)) {
    lines.push(`- ${c.id}: ${c.title} | ${c.section} | ${c.idle == null ? 'never touched' : `${c.idle} days`} | ${c.step || 'no first step'}`);
  }
  return lines.join('\n');
}
