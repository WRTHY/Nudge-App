// Setups and packs: everything that makes Nudge "yours" as plain data, so one person's routine is
// a file instead of code.
//
// A setup is the shape of an install without its history: section names, repeating routines (with
// their steps and time), add-box templates, the reward menu, measurement definitions and a few
// settings. Settings → Data → Export setup writes one; Import setup merges one in (nothing is ever
// removed or duplicated). A pack is a small setup made from a few choices, offered in first-run
// setup: a weekly release routine, a body log, a ticket template.

const SETUP_KIND = 'nudge-setup';
const SETUP_VERSION = 1;

/** Settings that travel with a setup. Everything else in settings.json stays on its own computer. */
const SETUP_SETTINGS = ['projectTime', 'windDownTime', 'windDown', 'reviewDay', 'focusMinutes', 'pomodoro', 'dayJob', 'bodyLog'];

/** The body log as first built: bench, deadlift, squat in that order, weigh-in Mondays, lb and miles. */
const CLASSIC_BODY = { on: true, lifts: ['Bench', 'Deadlift', 'Squat'], weighDay: 1, weightUnit: 'lb', distUnit: 'mi' };
const BODY_OFF = { ...CLASSIC_BODY, on: false };

const WEIGHT_UNITS = ['lb', 'kg'];
const DIST_UNITS = ['mi', 'km'];

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const isTime = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v ?? ''));
const day = (v, fallback) => (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 6 && v !== '' && v != null ? Number(v) : fallback);

/** A body log setting, cleaned. Missing or broken means the classic one (so existing installs don't change). */
function cleanBody(v) {
  if (!v || typeof v !== 'object') return { ...CLASSIC_BODY };
  const lifts = (Array.isArray(v.lifts) ? v.lifts : []).map((x) => str(x, 30)).filter(Boolean);
  return {
    on: v.on !== false,
    lifts: [...new Set(lifts)].slice(0, 6),
    weighDay: v.weighDay === null ? null : day(v.weighDay, 1),
    weightUnit: WEIGHT_UNITS.includes(v.weightUnit) ? v.weightUnit : 'lb',
    distUnit: DIST_UNITS.includes(v.distUnit) ? v.distUnit : 'mi',
  };
}

/** Day-job section names: evenings and the passion pick leave these out. */
const cleanDayJob = (v) => (Array.isArray(v) ? [...new Set(v.map((x) => str(x, 40)).filter(Boolean))].slice(0, 10) : null);

/* ---------- packs ---------- */

const PACKS = {
  'weekly-release': {
    name: 'Weekly release',
    about: 'A project that comes round every week, with steps that reopen each time. For a show, a mix, a newsletter, a video.',
    defaults: { title: 'Weekly release', section: 'Creative', day: 1, time: '', steps: ['Plan it', 'Make it', 'Finish it', 'Put it out'] },
    make: (o) => ({
      sections: [o.section],
      routines: [{ title: o.title, section: o.section, repeatDays: String(o.day), cueTime: isTime(o.time) ? o.time : null, steps: o.steps }],
    }),
  },
  'body-log': {
    name: 'Body log',
    about: 'Log a weigh-in and workouts on the week bar: your lifts in rotation, and runs.',
    defaults: { lifts: ['Bench', 'Deadlift', 'Squat'], weighDay: 1, weightUnit: 'lb', distUnit: 'mi' },
    make: (o) => ({ settings: { bodyLog: cleanBody({ on: true, ...o }) } }),
  },
  'work-tickets': {
    name: 'Work tickets',
    about: 'Type a ticket number like ABC-123 in the add box to make a "Review ABC-123" task.',
    defaults: { section: 'Work', verb: 'review' },
    make: (o) => ({
      sections: [o.section],
      templates: [{ trigger: str(o.verb, 30).toLowerCase() || 'review', title: `${cap(str(o.verb, 30) || 'review')} {}`, section: o.section, kind: 'task', tickets: true }],
    }),
  },
};
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** The setup a pack adds, from the person's choices (anything left out takes the pack's default). */
function packSetup(id, opts = {}) {
  const pack = PACKS[id];
  if (!pack) throw new Error(`Unknown pack: ${id}`);
  const o = { ...pack.defaults };
  for (const [k, v] of Object.entries(opts || {})) if (v !== undefined && v !== null && v !== '') o[k] = v;
  if (typeof o.section === 'string') o.section = str(o.section, 40) || pack.defaults.section;
  if (typeof o.title === 'string') o.title = str(o.title, 140) || pack.defaults.title;
  if (Array.isArray(o.steps)) o.steps = o.steps.map((x) => str(x, 140)).filter(Boolean).slice(0, 12);
  return normalize({ kind: SETUP_KIND, version: SETUP_VERSION, ...pack.make(o) });
}

/** Fill in every list so code reading a setup never checks for missing keys. */
function normalize(s) {
  return {
    kind: SETUP_KIND,
    version: SETUP_VERSION,
    sections: (s.sections || []).filter(Boolean),
    routines: s.routines || [],
    templates: s.templates || [],
    rewards: s.rewards || [],
    metrics: s.metrics || [],
    settings: s.settings || {},
  };
}

/** A file someone picked, checked: a setup, or an Error that says what's wrong. */
function parseSetup(text) {
  let s;
  try { s = typeof text === 'string' ? JSON.parse(text) : text; } catch { throw new Error("That file isn't a Nudge setup (not JSON)."); }
  if (!s || s.kind !== SETUP_KIND) throw new Error("That file isn't a Nudge setup.");
  if (!(Number(s.version) >= 1)) throw new Error('That setup has no version.');
  if (Number(s.version) > SETUP_VERSION) throw new Error('That setup is from a newer Nudge. Update first.');
  return normalize(s);
}

/** Only the settings a setup may carry, each checked. */
function setupSettings(raw = {}) {
  const out = {};
  for (const k of SETUP_SETTINGS) {
    if (!(k in raw)) continue;
    const v = raw[k];
    if ((k === 'projectTime' || k === 'windDownTime') && isTime(v)) out[k] = v;
    if ((k === 'windDown' || k === 'pomodoro') && typeof v === 'boolean') out[k] = v;
    if (k === 'reviewDay' && (v === 0 || v === 1)) out[k] = v;
    if (k === 'focusMinutes' && [5, 10, 25, 45, 60].includes(v)) out[k] = v;
    if (k === 'dayJob' && cleanDayJob(v)) out[k] = cleanDayJob(v);
    if (k === 'bodyLog' && v && typeof v === 'object') out[k] = cleanBody(v);
  }
  return out;
}

module.exports = {
  SETUP_KIND, SETUP_VERSION, SETUP_SETTINGS, CLASSIC_BODY, BODY_OFF, PACKS,
  packSetup, parseSetup, setupSettings, cleanBody, cleanDayJob, normalize,
};
