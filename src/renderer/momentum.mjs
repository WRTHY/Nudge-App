// Phase 3 "Momentum": pure logic for steps and milestones, badges and themes, learning from your
// history, plain-language insights, and the small rotations that keep the app from going stale.
// No DOM, no database: easy to test.

import { dayKey } from './scoring.mjs';

const DAY_MS = 86400000;

/* ---------- settings ---------- */

export const DEFAULTS = {
  celebrations: true, // a short burst when something moves, and a toast for each badge
  learning: true,     // let your history nudge the suggestions
  checkIn: true,      // the AI check-in at the start and end of evening sessions (needs a key)
  novelty: true,      // rotate wording and small visuals day to day
  accent: 'violet',   // colour theme, from the ones you've unlocked
  playlist: '',       // opens when you start an item marked "play music"
};

export function momentumSettings(s = {}) {
  return {
    celebrations: s.celebrations !== false,
    learning: s.learning !== false,
    checkIn: s.checkIn !== false,
    novelty: s.novelty !== false,
    accent: THEMES.some((t) => t.key === s.accent) ? s.accent : DEFAULTS.accent,
    playlist: isPlaylistUrl(s.playlist) ? s.playlist : '',
  };
}

/** A playlist link the app will open: https, or a Spotify / Apple Music app link. */
export function isPlaylistUrl(v) {
  const t = String(v ?? '').trim();
  return t.length <= 500 && /^(https:\/\/\S+|spotify:\S+|music:\/\/\S+)$/i.test(t);
}

/* ---------- steps and milestones ---------- */

/** How far a project is: steps done of total, the next open step and the next milestone. */
export function progress(steps, itemId) {
  const own = steps.filter((s) => s.itemId === itemId);
  if (!own.length) return null;
  const done = own.filter((s) => s.doneAt != null).length;
  const open = own.filter((s) => s.doneAt == null);
  return {
    done,
    total: own.length,
    pct: Math.round((done / own.length) * 100),
    next: open.find((s) => !s.milestone) || null,
    milestone: open.find((s) => s.milestone) || null,
    milestones: own.filter((s) => s.milestone).length,
  };
}

/* ---------- badges and themes ---------- */

/**
 * Badges are worked out from what you've done, so nothing has to be kept in step. Each has a
 * target and how far along you are. `ctx`: { totals, streak }.
 */
export const BADGES = [
  { key: 'first-start', label: 'First start', desc: 'Start a focus session', of: (c) => [c.totals.sessions, 1] },
  { key: 'ten-starts', label: 'Ten starts', desc: 'Start 10 focus sessions', of: (c) => [c.totals.sessions, 10] },
  { key: 'fifty-starts', label: 'Fifty starts', desc: 'Start 50 focus sessions', of: (c) => [c.totals.sessions, 50] },
  { key: 'week-streak', label: 'Full week', desc: 'Keep a 7-day streak', of: (c) => [c.streak, 7] },
  { key: 'month-streak', label: 'Full month', desc: 'Keep a 30-day streak', of: (c) => [c.streak, 30] },
  { key: 'first-milestone', label: 'Milestone', desc: 'Reach a milestone on a project', of: (c) => [c.totals.milestones, 1] },
  { key: 'five-milestones', label: 'Five milestones', desc: 'Reach 5 milestones', of: (c) => [c.totals.milestones, 5] },
  { key: 'twenty-steps', label: 'Step by step', desc: 'Tick off 20 steps', of: (c) => [c.totals.steps, 20] },
  { key: 'night-owl', label: 'Night owl', desc: 'Start 5 sessions after 10 pm', of: (c) => [c.totals.lateSessions, 5] },
  { key: 'big-day', label: 'Big day', desc: 'Focus for an hour in one day', of: (c) => [c.totals.bestDayMin, 60] },
  { key: 'four-reviews', label: 'Planner', desc: 'Do 4 weekly reviews', of: (c) => [c.totals.reviews, 4] },
];

export function badges(ctx) {
  return BADGES.map((b) => {
    const [have, need] = b.of(ctx);
    const n = Math.max(0, Number(have) || 0);
    return { key: b.key, label: b.label, desc: b.desc, have: Math.min(n, need), need, earned: n >= need };
  });
}

/** Colour themes. Violet is yours from the start; the rest come with a badge. */
export const THEMES = [
  { key: 'violet', label: 'Violet', badge: null },
  { key: 'sunset', label: 'Sunset', badge: 'week-streak' },
  { key: 'ocean', label: 'Ocean', badge: 'ten-starts' },
  { key: 'forest', label: 'Forest', badge: 'first-milestone' },
  { key: 'midnight', label: 'Midnight', badge: 'month-streak' },
];

export function themes(unlockedKeys) {
  const have = new Set(unlockedKeys);
  return THEMES.map((t) => ({ ...t, unlocked: !t.badge || have.has(t.badge), needs: t.badge ? BADGES.find((b) => b.key === t.badge).label : null }));
}

/** Earned badges that haven't been recorded yet. */
export function newlyEarned(list, unlocks) {
  const have = new Set(unlocks.map((u) => u.key));
  return list.filter((b) => b.earned && !have.has(b.key));
}

/** What a badge unlocks, for the toast. */
export function unlockLine(keys) {
  const names = keys.map((k) => BADGES.find((b) => b.key === k)?.label).filter(Boolean);
  if (!names.length) return '';
  const themeNames = THEMES.filter((t) => keys.includes(t.badge)).map((t) => t.label);
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `Badge unlocked: ${list}.${themeNames.length ? ` New theme: ${themeNames.join(', ')}.` : ''}`;
}

/* ---------- celebrations ---------- */

/** How big a celebration each kind of win gets. */
export const CELEBRATE = { touch: 10, step: 14, session: 22, milestone: 40, badge: 32 };

/** Particles for a burst: angle, distance, size, delay and colour slot, from a seed so it's testable. */
export function burst(n, seed = 1) {
  // The random spread is decoration: tests pin the count and that a seed repeats, not the maths.
  // Stryker disable next-line all: cosmetic randomness
  let x = seed >>> 0 || 1;
  // Stryker disable next-line all: cosmetic randomness
  const rnd = () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 10000) / 10000; };
  // Stryker disable all: cosmetic particle geometry (restored right after this function)
  const particle = (i) => ({
    angle: Math.round((360 / n) * i + rnd() * 24 - 12),
    dist: Math.round(40 + rnd() * 70),
    size: Math.round(5 + rnd() * 6),
    delay: Math.round(rnd() * 90),
    hue: i % 4,
  });
  // Stryker restore all
  return Array.from({ length: n }, (_, i) => particle(i));
}

/* ---------- learning from your history ---------- */

/** Parts of the day, as the app talks about them. Late runs past midnight. */
export const BUCKETS = [
  { key: 'morning', from: 5, to: 12, words: 'in the morning' },
  { key: 'afternoon', from: 12, to: 17, words: 'in the afternoon' },
  { key: 'evening', from: 17, to: 22, words: 'in the evening' },
  { key: 'late', from: 22, to: 29, words: 'after 10 pm' },
];
export function bucketOf(ts) {
  let h = new Date(ts).getHours();
  if (h < 5) h += 24;
  return BUCKETS.find((b) => h >= b.from && h < b.to).key;
}

/** Fewest moves in a section before its pattern counts for anything. */
export const LEARN_MIN = 8;
export const LEARN_WEIGHTS = { time: 6, energy: 4, skipped: 4 };

/**
 * What your history says, per section: the share of its moves in each part of the day, and on days
 * of each energy level. Per item: how often it's been passed on in each part of the day.
 */
export function learn(m, now = Date.now()) {
  const since = now - 90 * DAY_MS;
  const energyOf = Object.fromEntries((m.energy || []).map((e) => [e.day, e.level]));
  const sections = {};
  for (const t of m.touches || []) {
    if (t.at < since) continue;
    const s = (sections[t.sectionId] ||= { n: 0, time: {}, energy: {}, energyN: 0 });
    s.n++;
    const b = bucketOf(t.at);
    s.time[b] = (s.time[b] || 0) + 1;
    const lvl = energyOf[t.day];
    if (lvl) { s.energy[lvl] = (s.energy[lvl] || 0) + 1; s.energyN++; }
  }
  const skips = {};
  for (const k of m.skips || []) {
    if (k.at < now - 30 * DAY_MS) continue;
    const it = (skips[k.itemId] ||= {});
    const b = bucketOf(k.at);
    it[b] = (it[b] || 0) + 1;
  }
  return { sections, skips };
}

/** Extra score from what's been learned, and a reason when it's the thing that tipped it. */
export function learnedBoost(item, model, now = Date.now(), energy = null) {
  if (!model) return { boost: 0, why: null };
  const s = model.sections[item.sectionId];
  const b = bucketOf(now);
  let boost = 0, why = null;
  if (s && s.n >= LEARN_MIN) {
    const share = (s.time[b] || 0) / s.n;
    const t = Math.max(-1, Math.min(1, (share - 0.25) / 0.5));
    boost += LEARN_WEIGHTS.time * t;
    if (share >= 0.5) why = 'time';
    if (energy && s.energyN >= LEARN_MIN) {
      const eShare = (s.energy[energy] || 0) / s.energyN;
      boost += LEARN_WEIGHTS.energy * Math.max(-1, Math.min(1, (eShare - 1 / 3) / (2 / 3)));
      if (!why && eShare >= 0.6) why = 'energy';
    }
  }
  const sk = model.skips[item.id];
  if (sk && (sk[b] || 0) >= 2) boost -= LEARN_WEIGHTS.skipped;
  return { boost, why };
}

const ENERGY_WORDS = { low: 'low-energy', ok: 'OK', high: 'charged' };
export function learnedReason(why, sectionName, now = Date.now(), energy = null) {
  const b = BUCKETS.find((x) => x.key === bucketOf(now));
  if (why === 'time') return `${sectionName} usually moves ${b.words}.`;
  if (why === 'energy') return `${sectionName} tends to move on ${ENERGY_WORDS[energy]} days.`;
  return null;
}

/* ---------- insights ---------- */

const WEEKDAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

/**
 * A few plain findings from the last three months, strongest first. Each is { key, text }.
 * Nothing is said without enough data behind it.
 */
export function insights({ momentum = {}, sessions = [], sections = [] }, now = Date.now()) {
  const out = [];
  const names = Object.fromEntries(sections.map((s) => [s.id, s.name]));
  const touches = (momentum.touches || []).filter((t) => t.at > now - 90 * DAY_MS && names[t.sectionId] && names[t.sectionId] !== 'Inbox');

  // When each section moves.
  const bySection = {};
  for (const t of touches) (bySection[t.sectionId] ||= []).push(t);
  for (const [id, list] of Object.entries(bySection)) {
    if (list.length < 6) continue;
    const counts = {};
    for (const t of list) { const b = bucketOf(t.at); counts[b] = (counts[b] || 0) + 1; }
    const [top, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    const share = n / list.length;
    if (share >= 0.5) {
      const words = BUCKETS.find((b) => b.key === top).words;
      out.push({ key: `time-${id}`, weight: share * list.length, text: `${names[id]} ${share >= 0.75 ? 'mostly' : 'usually'} moves ${words}.` });
    }
  }

  // Busiest weekday.
  const days = new Map();
  for (const t of touches) days.set(t.day, (days.get(t.day) || 0) + 1);
  if (touches.length >= 20) {
    const wd = Array(7).fill(0);
    for (const t of touches) wd[new Date(`${t.day}T12:00:00`).getDay()]++;
    const best = wd.indexOf(Math.max(...wd));
    const share = wd[best] / touches.length;
    if (share >= 0.22) out.push({ key: 'weekday', weight: share * 40, text: `${WEEKDAYS[best]} are your busiest day: ${Math.round(share * 100)}% of everything that moves.` });
  }

  // Energy and starting.
  const energyOf = Object.fromEntries((momentum.energy || []).map((e) => [e.day, e.level]));
  const perDay = {};
  for (const s of sessions) { const d = dayKey(s.startedAt); perDay[d] = (perDay[d] || 0) + 1; }
  const avg = (lvl) => {
    const ds = Object.keys(energyOf).filter((d) => energyOf[d] === lvl);
    return ds.length >= 3 ? ds.reduce((a, d) => a + (perDay[d] || 0), 0) / ds.length : null;
  };
  const lo = avg('low'), hi = avg('high');
  if (lo != null && hi != null && Math.abs(hi - lo) >= 0.5) {
    out.push({ key: 'energy', weight: 12, text: hi > lo
      ? `You start about ${round1(hi)} sessions on charged days and ${round1(lo)} on low ones. Low days are for tiny steps.`
      : `You start more on low-energy days (${round1(lo)}) than charged ones (${round1(hi)}). Short sessions work for you.` });
  }

  // Sessions: do you keep going past the bell?
  const ran = sessions.filter((s) => s.endedAt && s.plannedMin);
  if (ran.length >= 5) {
    const worked = ran.reduce((a, s) => a + (s.endedAt - s.startedAt) / 60000, 0) / ran.length;
    const planned = ran.reduce((a, s) => a + s.plannedMin, 0) / ran.length;
    if (worked >= planned * 1.25) out.push({ key: 'past-bell', weight: 14, text: `Once you start, you keep going: sessions run ${Math.round(worked)} minutes on average, against ${Math.round(planned)} planned.` });
    else out.push({ key: 'session-length', weight: 6, text: `Your sessions run ${Math.round(worked)} minutes on average.` });
  }

  // Guesses.
  const guessed = ran.filter((s) => s.guessMin);
  if (guessed.length >= 3) {
    const ratio = guessed.reduce((a, s) => a + s.guessMin / Math.max(1, (s.endedAt - s.startedAt) / 60000), 0) / guessed.length;
    if (ratio >= 1.5) out.push({ key: 'guess', weight: 10, text: `Things take less time than you guess: about ${round1(ratio)}× less, on average.` });
    else if (ratio <= 0.67) out.push({ key: 'guess', weight: 10, text: `Things take longer than you guess: about ${round1(1 / ratio)}× longer, on average.` });
  }

  return out.sort((a, b) => b.weight - a.weight).slice(0, 5).map(({ key, text }) => ({ key, text }));
}
const round1 = (n) => (Math.round(n * 10) / 10).toString();

/* ---------- novelty ---------- */

export const LABELS = ['Up next', 'Your move', 'Next up', 'On deck', "Tonight's pick"];
export const FOCUS_LABELS = ['Focusing', 'Heads down', 'In the zone', 'On it'];
export const PATTERNS = ['dots', 'grid', 'waves', 'rings'];
export const FOCUS_MODES = ['ring', 'bar', 'digits'];

/**
 * The day's small changes: the label on Up next, the word while focusing, the hero's texture and
 * the focus card's look. Same all day, different tomorrow. Off: the originals.
 */
export function novelty(day = dayKey(), on = true, hour = new Date().getHours()) {
  if (!on) return { label: LABELS[0], focusLabel: FOCUS_LABELS[0], pattern: PATTERNS[0], mode: FOCUS_MODES[0] };
  const n = Math.round(new Date(`${day}T12:00:00`).getTime() / DAY_MS);
  const label = LABELS[n % LABELS.length];
  return {
    // "Tonight's pick" only makes sense at night.
    label: label === "Tonight's pick" && hour < 17 ? LABELS[0] : label,
    focusLabel: FOCUS_LABELS[n % FOCUS_LABELS.length],
    pattern: PATTERNS[Math.floor(n / 7) % PATTERNS.length], // the texture changes weekly
    mode: FOCUS_MODES[n % FOCUS_MODES.length],
  };
}

/* ---------- the AI check-in ---------- */

/**
 * For scoring.suggest: `opts.learned(item)` gives the boost and, when it tipped the pick, the reason.
 * `names` maps section id to name.
 */
export function learner(model, names, now = Date.now(), energy = null) {
  return (item) => {
    const { boost, why } = learnedBoost(item, model, now, energy);
    return { boost, reason: why && boost > 0 ? learnedReason(why, names[item.sectionId] || 'This', now, energy) : null };
  };
}

/** Sessions after project time get a check-in at the start and the end. */
export function wantsCheckIn({ settings, hasKey, evening }) {
  return !!hasKey && momentumSettings(settings).checkIn && !!evening;
}

/** Options for scoring.suggest from a snapshot and settings: today's energy, plus learning if it's on. */
export function suggestOptions(snap, settings = {}, now = Date.now()) {
  // Energy only counts while the Energy check is switched on: a hidden "Low" must not keep steering.
  const energy = settings.showEnergy ? snap.energy ?? null : null;
  if (!momentumSettings(settings).learning || !snap.momentum) return { energy };
  const names = Object.fromEntries((snap.sections || []).map((s) => [s.id, s.name]));
  return { energy, learned: learner(learn(snap.momentum, now), names, now, energy) };
}
