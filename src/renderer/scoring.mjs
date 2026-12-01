// Pure logic for "what should I pick up next". No DOM, no database: easy to test.

const DAY_MS = 86400000;

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(ts = Date.now()) {
  const d = new Date(ts);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Whole calendar days between ts and now (0 = today). null when ts is empty. */
export function daysSince(ts, now = Date.now()) {
  if (ts == null) return null;
  const a = new Date(ts); a.setHours(0, 0, 0, 0);
  const b = new Date(now); b.setHours(0, 0, 0, 0);
  return Math.round((b - a) / DAY_MS);
}

export const WEIGHTS = {
  section: 0.6,   // how much a quiet section pulls its items up
  priority: 4,    // flat boost, in "days", for priority items
  sectionCap: 30, // a long-dead section shouldn't drown everything else
};

/** Items still in play (one-off tasks drop out once done). */
export function active(items) {
  return items.filter((i) => !i.doneAt);
}

/** Days since anything in each section was touched (or created, if never touched). */
export function sectionQuiet(items, sections, now = Date.now()) {
  const out = {};
  for (const s of sections) {
    const stamps = active(items)
      .filter((i) => i.sectionId === s.id)
      .map((i) => i.lastTouched ?? i.createdAt);
    out[s.id] = stamps.length
      ? Math.min(WEIGHTS.sectionCap, daysSince(Math.max(...stamps), now))
      : null;
  }
  return out;
}

export function idleDays(item, now = Date.now()) {
  const d = daysSince(item.lastTouched, now);
  return d ?? daysSince(item.createdAt, now) + 1;
}

export function score(item, quiet, now = Date.now()) {
  const own = idleDays(item, now);
  const sec = quiet[item.sectionId] ?? own;
  return own + WEIGHTS.section * sec + (item.priority ? WEIGHTS.priority : 0);
}

/**
 * Ranked suggestions. Skips anything touched or snoozed today.
 * Returns [{ item, score, reason }] best first.
 */
export function suggest(items, sections, now = Date.now()) {
  const today = dayKey(now);
  const quiet = sectionQuiet(items, sections, now);
  const names = Object.fromEntries(sections.map((s) => [s.id, s.name]));
  return active(items)
    .filter((i) => i.snoozedUntil !== today && daysSince(i.lastTouched, now) !== 0)
    .map((item) => ({ item, score: score(item, quiet, now), reason: reason(item, quiet, names, now) }))
    .sort((a, b) => b.score - a.score || a.item.createdAt - b.item.createdAt);
}

export function reason(item, quiet, names, now = Date.now()) {
  const d = daysSince(item.lastTouched, now);
  const q = quiet[item.sectionId];
  if (d == null) return `Added ${ago(daysSince(item.createdAt, now))}, not started yet.`;
  if (q != null && q >= d && q >= 3) return `Nothing in ${names[item.sectionId] ?? 'this section'} for ${q} days.`;
  return `${item.priority ? 'Priority. ' : ''}Last touched ${ago(d)}.`;
}

export function ago(d) {
  if (d === 0) return 'today';
  if (d === 1) return 'yesterday';
  return `${d} days ago`;
}

/** Colour band for an item's idle time: fresh, ok, slipping, stale. */
export function freshness(item, now = Date.now()) {
  const d = daysSince(item.lastTouched, now);
  if (d == null) return 'new';
  if (d === 0) return 'fresh';
  if (d < 4) return 'ok';
  if (d < 8) return 'slipping';
  return 'stale';
}

/** Parse quick-add text. A trailing "!" marks priority. */
export function parseQuickAdd(text) {
  let t = String(text ?? '').trim();
  const priority = /!\s*$/.test(t);
  t = t.replace(/!+\s*$/, '').trim().slice(0, 140);
  return t ? { title: t, priority } : null;
}
