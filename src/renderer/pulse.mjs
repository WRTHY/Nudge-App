// Numbers for the at-a-glance dashboard under Up next: streak, this week's coverage,
// section health and the momentum chart. Pure functions so they can be tested.
import { dayKey, daysSince, sectionQuiet, isRecurring } from './scoring.mjs';

const DAY = 86400000;

/** Items moved on each of the last `n` days, oldest first. */
export function dailyMoves(items, n = 14, now = Date.now()) {
  const out = [];
  for (let k = n - 1; k >= 0; k--) {
    const key = dayKey(now - k * DAY);
    out.push(items.filter((i) => (i.recentDays || []).includes(key)).length);
  }
  return out;
}

/** Days in a row with at least one thing moved. Today counts if it has a move; an empty today doesn't break it yet. */
export function streak(items, now = Date.now()) {
  const days = new Set(items.flatMap((i) => i.recentDays || []));
  let k = days.has(dayKey(now)) ? 0 : 1;
  let n = 0;
  while (days.has(dayKey(now - k * DAY))) { n++; k++; }
  return n;
}

/** Share of live projects and tasks touched in the last 7 days. */
export function weekCoverage(items, now = Date.now()) {
  const live = items.filter((i) => !i.doneAt && !isRecurring(i));
  const moved = live.filter((i) => { const d = daysSince(i.lastTouched, now); return d != null && d < 7; }).length;
  return { moved, total: live.length, pct: live.length ? Math.round((moved / live.length) * 100) : 0 };
}

/** One row per section: how long it's been quiet, as a status for a coloured dot. */
export function sectionHealth(items, sections, now = Date.now()) {
  const quiet = sectionQuiet(items, sections, now);
  return sections.filter((s) => s.name !== 'Inbox').map((s) => {
    const d = quiet[s.id];
    const status = d == null ? 'empty' : d === 0 ? 'fresh' : d < 4 ? 'ok' : d < 8 ? 'slipping' : 'stale';
    const text = d == null ? 'Empty' : d === 0 ? 'Active today' : d === 1 ? 'Quiet 1 day' : `Quiet ${d} days`;
    return { id: s.id, name: s.name, days: d, status, text };
  });
}

/** SVG path data for a smooth area + line over `values`, in a w × h box. */
export function areaPaths(values, w = 280, h = 64, pad = 4) {
  const top = Math.max(1, ...values);
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const pts = values.map((v, i) => [i * step, h - pad - (v / top) * (h - pad * 2)]);
  let line = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    const cx = (x0 + x1) / 2;
    line += ` C${cx.toFixed(1)},${y0.toFixed(1)} ${cx.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  return { line, area: `${line} L${w},${h} L0,${h} Z`, last: pts[pts.length - 1] };
}

export function greeting(now = new Date()) {
  const h = now.getHours();
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}
