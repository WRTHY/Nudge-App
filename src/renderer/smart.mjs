// The smarter task adder: reads what you type, guesses where it goes, completes from
// what you've added before, and offers a few things worth adding. All local, no network.
import { daysSince, sectionQuiet, isRecurring } from './scoring.mjs';

const STOP = new Set('a an the to of for and or on in at with my me i it is be do get make up out off new some'.split(' '));

/** Meaningful lowercase words of a title. */
export function words(t) {
  return (String(t || '').toLowerCase().match(/[a-z0-9']+/g) || []).filter((w) => w.length > 1 && !STOP.has(w));
}

const DAYS = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const DAY = '(?:sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day)?';
const LIST = `${DAY}(?:\\s*(?:,|/|&|and)\\s*${DAY})*`;
const dayNum = (w) => DAYS[w.toLowerCase().slice(0, 3)];
const listDays = (s) => [...new Set((s.match(new RegExp(DAY, 'gi')) || []).map(dayNum))].sort();

// Trailing repeat phrases. Bare "Monday" is left alone ("Gym Monday" is a one-off).
const REPEATS = [
  [/\s+(?:daily|every\s*day|each\s*day)$/i, () => [0, 1, 2, 3, 4, 5, 6]],
  [/\s+(?:every\s+)?weekdays$/i, () => [1, 2, 3, 4, 5]],
  [/\s+(?:every\s+weekend|weekends)$/i, () => [0, 6]],
  [new RegExp(`\\s+(?:every|each)\\s+(${LIST})s?$`, 'i'), (m) => listDays(m[1])],
  [new RegExp(`\\s+(?:on\\s+)?((?:${DAY})s(?:\\s*(?:,|/|&|and)\\s*${DAY}s?)*)$`, 'i'), (m) => listDays(m[1])],
];

/**
 * Read the adder text. "#music Finish chorus every mon !" ->
 * { title: 'Finish chorus', sectionId: <Music>, repeatDays: [1], priority: true }
 */
export function parseSmart(text, sections) {
  let t = String(text ?? '').trim();
  let sectionId = null;
  t = t.replace(/(^|\s)#(\S+)(?=\s|$)/, (m, pre, tag) => {
    const s = sections.find((x) => x.name.toLowerCase().startsWith(tag.toLowerCase()));
    if (!s) return m;
    sectionId = s.id;
    return pre;
  }).trim();
  const priority = /!\s*$/.test(t);
  t = t.replace(/!+\s*$/, '').trim();
  let repeatDays = null;
  for (const [re, days] of REPEATS) {
    const m = re.exec(t);
    if (m) { const d = days(m); if (d.length) { repeatDays = d; t = t.slice(0, m.index).trim(); } break; }
  }
  return { title: t.slice(0, 140), sectionId, repeatDays, priority };
}

/**
 * Which section does a new title probably belong in? Scores each section by how often the
 * title's words appear in what's already there (done items count too). Needs a clear winner.
 */
export function guessSection(title, items, sections) {
  const want = new Set(words(title));
  if (!want.size) return null;
  const real = sections.filter((s) => s.name !== 'Inbox');
  const df = {};
  for (const i of items) for (const w of new Set(words(i.title))) df[w] = (df[w] || 0) + 1;
  const score = {};
  for (const i of items) {
    if (!real.some((s) => s.id === i.sectionId)) continue;
    for (const w of new Set(words(i.title))) if (want.has(w)) score[i.sectionId] = (score[i.sectionId] || 0) + 1 / df[w];
  }
  // A section's own name in the title is a strong hint ("music video edit" -> Music).
  for (const s of real) for (const w of words(s.name)) if (want.has(w)) score[s.id] = (score[s.id] || 0) + 1;
  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return null;
  const [best, second] = ranked;
  if (best[1] < 0.5 || (second && best[1] < second[1] * 1.5)) return null;
  return Number(best[0]);
}

const norm = (t) => String(t || '').trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Autocomplete for the adder.
 *  - section: finishing a "#mu" tag
 *  - open:    it's already on your list (jump to it instead of adding a duplicate)
 *  - again:   a one-off you finished before (add it again, same section)
 */
export function completions(text, items, sections, now = Date.now()) {
  const raw = String(text ?? '');
  const tag = /(?:^|\s)#(\S*)$/.exec(raw);
  if (tag) {
    return sections.filter((s) => s.name !== 'Inbox' && s.name.toLowerCase().startsWith(tag[1].toLowerCase()))
      .slice(0, 6).map((s) => ({ type: 'section', section: s, label: s.name, value: raw.slice(0, raw.length - tag[1].length) + s.name.toLowerCase().replace(/\s+/g, '') + ' ' }));
  }
  const q = norm(parseSmart(raw, sections).title);
  if (q.length < 2) return [];
  const names = Object.fromEntries(sections.map((s) => [s.id, s.name]));
  const hit = (i) => { const t = norm(i.title); return t.startsWith(q) ? 2 : t.split(' ').some((w) => w.startsWith(q)) ? 1 : t.includes(q) ? 0.5 : 0; };
  const seen = new Set();
  const out = [];
  const ranked = items.map((i) => ({ i, h: hit(i) })).filter((x) => x.h > 0)
    .sort((a, b) => Number(!!a.i.doneAt) - Number(!!b.i.doneAt) || b.h - a.h || (b.i.doneAt || b.i.lastTouched || b.i.createdAt) - (a.i.doneAt || a.i.lastTouched || a.i.createdAt));
  for (const { i } of ranked) {
    const key = norm(i.title);
    if (seen.has(key)) continue;
    seen.add(key);
    if (!i.doneAt) {
      out.push({ type: 'open', item: i, label: i.title, hint: `Already in ${names[i.sectionId] || 'a section'}` });
    } else if (i.kind === 'task' && !items.some((x) => !x.doneAt && norm(x.title) === key)) {
      const d = daysSince(i.doneAt, now);
      out.push({ type: 'again', item: i, label: i.title, hint: `Done ${d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`} · add again` });
    }
    if (out.length >= 5) break;
  }
  return out;
}

/**
 * A few things worth adding right now, shown as chips under the empty adder:
 *  - again: one-offs you keep coming back to (done twice or more, none open now)
 *  - quiet: a section that's gone quiet, prefilled with its #tag
 *  - step:  the stalest project with no next tiny step
 */
export function suggestedTasks(items, sections, now = Date.now(), limit = 4) {
  const out = [];
  const real = sections.filter((s) => s.name !== 'Inbox');

  const done = {};
  for (const i of items) if (i.doneAt && i.kind === 'task') (done[norm(i.title)] ||= []).push(i);
  const again = Object.values(done)
    .filter((list) => list.length >= 2 && !items.some((x) => !x.doneAt && norm(x.title) === norm(list[0].title)))
    .map((list) => list.sort((a, b) => b.doneAt - a.doneAt)[0])
    .sort((a, b) => a.doneAt - b.doneAt)
    .slice(0, 2);
  for (const i of again) out.push({ type: 'again', item: i, label: `Add again: ${i.title}` });

  const quiet = sectionQuiet(items, real, now);
  const quietest = real
    .map((s) => ({ s, q: quiet[s.id], empty: !items.some((i) => i.sectionId === s.id && !i.doneAt) }))
    .filter((x) => x.empty || x.q >= 5)
    .sort((a, b) => Number(b.empty) - Number(a.empty) || b.q - a.q)[0];
  if (quietest) {
    const tag = `#${quietest.s.name.toLowerCase().replace(/\s+/g, '')} `;
    out.push({ type: 'quiet', section: quietest.s, value: tag,
      label: quietest.empty ? `Something for ${quietest.s.name}?` : `${quietest.s.name} has been quiet ${quietest.q} days` });
  }

  const step = items
    .filter((i) => !i.doneAt && i.kind !== 'task' && !isRecurring(i) && !i.nextStep && real.some((s) => s.id === i.sectionId))
    .map((i) => ({ i, idle: daysSince(i.lastTouched, now) ?? daysSince(i.createdAt, now) }))
    .filter((x) => x.idle >= 3)
    .sort((a, b) => b.idle - a.idle)[0];
  if (step) out.push({ type: 'step', item: step.i, label: `Tiny first step for ${step.i.title}?` });

  return out.slice(0, limit);
}

/* ---------- quick logging: "ran 3 mi", "squat 315", "weight 182.4" ----------
   Only when the words name a measurement you track, so ordinary tasks never get logged. */

const PAST = { ran: 'run', jogged: 'jog', walked: 'walk', swam: 'swim', rode: 'ride', biked: 'bike', cycled: 'cycle', rowed: 'row', lifted: 'lift', weighed: 'weight', weigh: 'weight', benched: 'bench', squatted: 'squat', deadlifted: 'deadlift', dl: 'deadlift', dead: 'deadlift', deads: 'deadlift' };

// The Body log's lifts (bench, deadlift, squat unless set otherwise). Logging one you haven't set up
// yet creates it (best weight, in the log's unit) in a Lifts group.
const CLASSIC_LIFTS = ['Bench', 'Deadlift', 'Squat'];
const logWord = (w) => { const x = w.toLowerCase(); return PAST[x] || x.replace(/(?<=..)s$/, ''); };
const unitOk = (typed, unit) => {
  if (!typed) return true;
  const a = typed.toLowerCase().replace(/s$/, '').replace(/\.$/, '');
  const b = String(unit || '').toLowerCase().replace(/s$/, '');
  if (!b) return false;
  const same = { mile: 'mi', kilometer: 'km', kilometre: 'km', pound: 'lb', kilo: 'kg', minute: 'min', hour: 'h', hr: 'h' };
  const ca = same[a] || a, cb = same[b] || b;
  return ca === cb || ca.startsWith(cb) || cb.startsWith(ca);
};

/**
 * "ran 3 mi" -> { metric, value: 3 } when a live measurement is called Run (or "Run miles", …).
 * Matches the first word against the measurement's words; the unit, if typed, must agree.
 * The Body log's lifts (`lifts`, in `unit`) work before they exist: the result then carries `create`.
 */
export function parseLog(text, metrics, lifts = CLASSIC_LIFTS, unit = 'lb') {
  const LIFTS = Object.fromEntries((lifts || []).map((n) => [logWord(String(n).split(/\s+/)[0]), n]));
  const m = /^\s*([a-z][a-z'-]*(?:\s+[a-z][a-z'-]*)?)\s+(\d+(?:\.\d+)?)\s*([a-z]+\.?)?\s*$/i.exec(String(text ?? ''));
  if (!m) return null;
  const said = m[1].split(/\s+/).map(logWord);
  const value = Number(m[2]);
  const live = (metrics || []).filter((x) => !x.archived && !x.social);
  const metric = live.find((x) => { const n = x.name.toLowerCase().split(/\s+/).map(logWord); return said.every((w) => n.includes(w)); })
    || live.find((x) => logWord(x.name.split(/\s+/)[0]) === said[0]);
  if (!metric) {
    const lift = LIFTS[said[0]];
    if (!lift || (said[1] && said[1] !== logWord('press')) || !unitOk(m[3], unit)) return null;
    return { create: { name: lift, unit, kind: 'best', grp: 'Lifts' }, metric: { name: lift, unit }, value };
  }
  if (!unitOk(m[3], metric.unit)) return null;
  return { metric, value };
}
