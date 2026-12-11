// Phase 2 "Rhythm": the daily and weekly loop around the work. Pure logic, no DOM, so it can be
// tested and shared with the main process (which loads it with a dynamic import).
//
// Evenings run late, so an "evening" belongs to the day it started on: 1 am on Wednesday is still
// Tuesday evening. Every time window here ends at EVENING_ENDS_HOUR.

const DAY_MS = 86400000;
export const EVENING_ENDS_HOUR = 4;

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const minutesOf = (hhmm) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm ?? '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

export const DEFAULTS = {
  launch: true,          // show the evening launch card
  projectTime: '21:00',  // when evening project time starts
  windDown: true,        // show the wind-down card
  windDownTime: '23:30',
  reviewDay: 0,          // 0 = Sunday, 1 = Monday
  nudgeStyle: 'auto',    // 'off' | 'gentle' | 'firm' | 'auto' (alternate by day and compare)
};

/** Settings with defaults filled in and junk dropped. */
export function rhythmSettings(s = {}) {
  const time = (v, d) => (minutesOf(v) != null ? v : d);
  return {
    launch: s.launch !== false,
    projectTime: time(s.projectTime, DEFAULTS.projectTime),
    windDown: s.windDown !== false,
    windDownTime: time(s.windDownTime, DEFAULTS.windDownTime),
    reviewDay: s.reviewDay === 1 ? 1 : 0,
    nudgeStyle: ['off', 'gentle', 'firm', 'auto'].includes(s.nudgeStyle) ? s.nudgeStyle : DEFAULTS.nudgeStyle,
  };
}

/** The evening `now` belongs to, as YYYY-MM-DD: before 4 am counts as the day before. */
export function eveningDay(now = Date.now()) {
  const d = new Date(now);
  if (d.getHours() < EVENING_ENDS_HOUR) d.setDate(d.getDate() - 1);
  return dayKey(d.getTime());
}

/** Minutes since the start of the evening's day, running past midnight (1 am = 25 * 60). */
function eveningMinutes(now) {
  const d = new Date(now);
  const m = d.getHours() * 60 + d.getMinutes();
  return d.getHours() < EVENING_ENDS_HOUR ? m + 24 * 60 : m;
}

/** Is it at or after `hhmm` this evening (and before 4 am)? Early-morning times count as after midnight. */
export function isAfter(hhmm, now = Date.now()) {
  let at = minutesOf(hhmm);
  if (at == null) return false;
  if (at < EVENING_ENDS_HOUR * 60) at += 24 * 60;
  return eveningMinutes(now) >= at;
}

const done = (moments, kind, day) => (moments || []).some((m) => m.kind === kind && m.day === day);

/**
 * Which evening card to show, if any: 'winddown' once its time comes, else 'launch' once project
 * time starts. Each shows until it's done or dismissed for the evening, and never during a session.
 */
export function eveningCard({ now = Date.now(), settings = {}, moments = [], focusing = false } = {}) {
  if (focusing) return null;
  const s = rhythmSettings(settings);
  const day = eveningDay(now);
  if (s.windDown && isAfter(s.windDownTime, now) && !done(moments, 'winddown', day)) return 'winddown';
  if (s.launch && isAfter(s.projectTime, now) && !done(moments, 'launch', day) && !(s.windDown && isAfter(s.windDownTime, now))) return 'launch';
  return null;
}

/* ---------- the evening launch: one personal project ---------- */

/*
 * Day-job sections are left out of the evening pick and the starting streak. First-run setup asks
 * which they are (settings.dayJob, a list of section names); until then a section counts as the
 * day job if its name starts with Work, Job or Office.
 */
let dayJob = null;
/** Set from settings.dayJob each time settings load. Anything but a list goes back to the name rule. */
export function setDayJob(names) {
  dayJob = Array.isArray(names) ? new Set(names.map((n) => String(n).trim().toLowerCase())) : null;
}
export const isWorkSection = (section) => !!section
  && (dayJob ? dayJob.has(String(section.name).trim().toLowerCase()) : /^(work|job|office)\b/i.test(section.name));

/** The personal project to offer at project time: the top suggestion outside work sections. */
export function launchPick(suggestions, sections) {
  const byId = Object.fromEntries(sections.map((s) => [s.id, s]));
  return suggestions.find((s) => s.item.kind !== 'task' && !isWorkSection(byId[s.item.sectionId])) || suggestions[0] || null;
}

/** The last thing you wrote about how a session on this item felt, or failing that, on anything in its section. */
export function lastFelt(item, sessions, items) {
  const own = sessions.find((s) => s.itemId === item.id && s.felt);
  if (own) return own.felt;
  const sameSection = new Set(items.filter((i) => i.sectionId === item.sectionId).map((i) => i.id));
  const near = sessions.find((s) => sameSection.has(s.itemId) && s.felt);
  return near ? near.felt : null;
}

/* ---------- rewards, sized to the effort ---------- */

export const REWARD_SIZES = [['small', 'Small'], ['medium', 'Medium'], ['big', 'Big']];
export const EARN = { small: 10, medium: 25, bigDay: 60 };

/** What a reward size takes to earn, in words. */
export function earnRule(size) {
  if (size === 'small') return `${EARN.small} minutes of focus`;
  if (size === 'medium') return `a ${EARN.medium}-minute session`;
  return `${EARN.bigDay} minutes of focus in one day`;
}

/**
 * Where today's focus stands against the big reward (60 minutes in a day), for the pomodoro break.
 * Counts finished sessions that started today. `big` is the big reward that would come next, if any.
 */
export function bigDayProgress({ sessions = [], rewards = [], earned = [], now = Date.now() } = {}) {
  const d = new Date(now);
  const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const minutes = sessions
    .filter((s) => s.endedAt && s.startedAt >= dayStart)
    .reduce((a, s) => a + Math.round((s.endedAt - s.startedAt) / 60000), 0);
  const got = earned.find((e) => e.size === 'big' && e.earnedAt >= dayStart) || null;
  const big = rewards.find((r) => r.size === 'big') || null;
  return { minutes, left: Math.max(0, EARN.bigDay - minutes), earned: got, big };
}

/** Pomodoro rounds go in sets of four: how many of this set are done. Mid-round, the current one isn't. */
export function roundsDone(round = 1, onBreak = false) {
  const r = Math.max(1, round);
  return onBreak ? ((r - 1) % 4) + 1 : (r - 1) % 4;
}

/* ---------- wind-down ---------- */

/** The project to set tomorrow's step for: the last one you worked on today, else the top personal pick. */
export function windDownItem(items, moved, pick) {
  const projects = moved.filter((i) => i.kind !== 'task' && !i.repeatDays);
  return projects[projects.length - 1] || (pick && pick.item) || null;
}

/** "Tue: line" appended to the week's journal, keeping what's there. */
export function journalAppend(existing, line, now = Date.now()) {
  const t = String(line || '').trim();
  if (!t) return existing || '';
  const tag = new Date(now).toLocaleDateString('en-GB', { weekday: 'short' });
  return [String(existing || '').trim(), `${tag}: ${t}`].filter(Boolean).join('\n');
}

/* ---------- weekly review ---------- */

/** Monday (YYYY-MM-DD) of the week containing `now`. */
export function mondayOf(now = Date.now()) {
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dayKey(d.getTime());
}

/** The week a review plans: on Sunday that's the week starting tomorrow, otherwise this one. */
export function reviewWeek(now = Date.now()) {
  return new Date(now).getDay() === 0 ? mondayOf(now + DAY_MS) : mondayOf(now);
}

/** Show the review prompt on the review day and the day after, until the review for that week is done. */
export function reviewDue({ now = Date.now(), settings = {}, moments = [] } = {}) {
  const s = rhythmSettings(settings);
  const wd = new Date(now).getDay();
  const window = s.reviewDay === 0 ? [0, 1] : [1, 2];
  return window.includes(wd) && !done(moments, 'review', reviewWeek(now));
}

export const FOCUS_MAX = 3;
/** Projects that have been quiet this long are offered for parking in the review. */
export const PARK_AFTER_DAYS = 21;

/** Numbers for "Look back": the last 7 days. */
export function lookBack({ items, sections, sessions, now = Date.now() }) {
  const since = now - 7 * DAY_MS;
  const days = new Set(Array.from({ length: 7 }, (_, k) => dayKey(now - k * DAY_MS)));
  const moved = items.filter((i) => (i.recentDays || []).some((d) => days.has(d)));
  const recent = sessions.filter((s) => s.startedAt >= since && s.endedAt);
  const minutes = recent.reduce((a, s) => a + Math.max(1, Math.round((s.endedAt - s.startedAt) / 60000)), 0);
  const quiet = sections.filter((s) => s.name !== 'Inbox').filter((s) => {
    const own = items.filter((i) => i.sectionId === s.id && !i.doneAt);
    return own.length && !own.some((i) => (i.recentDays || []).some((d) => days.has(d)));
  });
  return { moved: moved.length, sessions: recent.length, minutes, quiet: quiet.map((s) => s.name) };
}

/** Projects to offer for parking: live, not routines, not parked, quiet three weeks or more. */
export function parkCandidates(items, now = Date.now()) {
  return items.filter((i) => !i.doneAt && !i.parked && !i.repeatDays && i.kind !== 'task')
    .filter((i) => (now - (i.lastTouched ?? i.createdAt)) / DAY_MS >= PARK_AFTER_DAYS);
}

/* ---------- stuck and welcome back ---------- */

export const STUCK_SKIPS = 3;
const STUCK_QUIET_MS = 14 * DAY_MS;

/** Passed on three or more times in two weeks, and not asked about in the last two weeks. */
export function isStuck(item, now = Date.now()) {
  return (item.skips14 || 0) >= STUCK_SKIPS && !(item.lastStuck && now - item.lastStuck < STUCK_QUIET_MS);
}

export const STUCK_REASONS = [
  ['big', 'Too big'],
  ['unclear', 'Not sure what\'s next'],
  ['boring', 'Boring'],
  ['notnow', 'Not now'],
];
/** "Not now" from the stuck card hides an item for this many days, without counting against it. */
export const NOT_NOW_DAYS = 3;

export const WELCOME_BACK_DAYS = 14;
/** A project you worked on before, then dropped for two weeks or more. */
export function isWelcomeBack(item, now = Date.now()) {
  return item.lastTouched != null && item.kind !== 'task' && (now - item.lastTouched) / DAY_MS >= WELCOME_BACK_DAYS;
}

/* ---------- the nudge experiment ---------- */

/** The style for today's nudges. 'auto' alternates by day so the two can be compared. */
export function nudgeStyleFor(setting, day) {
  if (setting === 'gentle' || setting === 'firm') return setting;
  if (setting === 'off') return null;
  const n = Math.round(new Date(`${day}T12:00:00`).getTime() / DAY_MS);
  return n % 2 === 0 ? 'gentle' : 'firm';
}

/** Notification text for a nudge. kind: 'launch' | 'winddown' | 'cue'. */
export function nudgeCopy(kind, style, { title = '', step = '', cue = '' } = {}) {
  const firm = style === 'firm';
  if (kind === 'launch') {
    return firm
      ? { title: 'Project time. Start now.', body: title ? `${title}: ${step || 'two minutes, starting now.'}` : 'Pick one thing and start two minutes now.' }
      : { title: 'Project time, whenever you\'re ready', body: title ? `${title}. ${step ? `Just: ${step}` : 'Two minutes is plenty.'}` : 'How\'s the tank tonight?' };
  }
  if (kind === 'winddown') {
    return firm
      ? { title: 'Wind down now', body: 'Two lines: what moved, and tomorrow\'s first step.' }
      : { title: 'Time to wind down', body: 'Note what moved today and leave tomorrow an easy start.' };
  }
  const head = cue ? `${cue}: ` : '';
  return firm
    ? { title: `${head}${title}. Now.`, body: step ? `Do this: ${step}` : 'Open Nudge and start 5 minutes.' }
    : { title: `${head}time for ${title}`, body: step ? `Start with: ${step}` : 'Open Nudge and start 10 minutes. Starting is the win.' };
}

export const COMPARE_AFTER_DAYS = 14;
/** How often each style led to a start within the hour. `ready` once two weeks of nudges are in. */
export function nudgeStats(nudges, now = Date.now()) {
  const out = { gentle: { sent: 0, started: 0 }, firm: { sent: 0, started: 0 }, ready: false };
  for (const n of nudges) {
    if (!out[n.style]) continue;
    out[n.style].sent++;
    if (n.startedAt) out[n.style].started++;
  }
  const first = nudges.reduce((m, n) => Math.min(m, n.sentAt), Infinity);
  out.ready = Number.isFinite(first) && now - first >= COMPARE_AFTER_DAYS * DAY_MS && out.gentle.sent > 0 && out.firm.sent > 0;
  return out;
}

/** One line on the experiment so far. */
export function nudgeSummary(stats) {
  const part = (k, label) => `${label}: ${stats[k].started} of ${stats[k].sent} led to a start`;
  if (!stats.gentle.sent && !stats.firm.sent) return 'No nudges sent yet.';
  const line = `${part('gentle', 'Gentle')}. ${part('firm', 'Firm')}.`;
  if (!stats.ready) return `${line} Results settle after two weeks.`;
  const rate = (k) => (stats[k].sent ? stats[k].started / stats[k].sent : 0);
  const g = rate('gentle'), f = rate('firm');
  if (Math.abs(g - f) < 0.1) return `${line} About the same so far.`;
  return `${line} ${g > f ? 'Gentle' : 'Firm'} works better for you so far.`;
}

/* ---------- the warming tray dot ---------- */

/**
 * How long the quietest personal project has been left: drives the tray dot's colour.
 * Returns { days, item, level } where level is 0 (none) to 3 (hot).
 */
export function trayWarmth(items, sections, now = Date.now()) {
  const byId = Object.fromEntries(sections.map((s) => [s.id, s]));
  let worst = null, days = 0;
  for (const i of items) {
    const sec = byId[i.sectionId];
    if (i.doneAt || i.parked || i.repeatDays || i.kind === 'task' || !sec || sec.name === 'Inbox' || isWorkSection(sec)) continue;
    const d = Math.floor((now - (i.lastTouched ?? i.createdAt)) / DAY_MS);
    if (d > days) { days = d; worst = i; }
  }
  const level = days >= 14 ? 3 : days >= 7 ? 2 : days >= 3 ? 1 : 0;
  return { days, item: worst, level };
}
