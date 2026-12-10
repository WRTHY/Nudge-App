// The Break it down rubric as plain code, so it runs free in CI with no model and no API key.
//
// A breakdown is a list of steps (strings). Each check returns { pass, score, reason }, the shape
// promptfoo expects from a JavaScript assertion, and is reported as its own named metric.
//
// The rubric (from the prompt Nudge sends to Claude, src/renderer/breakdown.mjs buildPrompt):
//  1. count       1 to 5 steps
//  2. verbFirst   every step starts with an action verb ("Open the doc", not "The doc")
//  3. concrete    no vague verbs ("work on", "think about", "brainstorm") and each step names a thing
//  4. quickStart  the first step is one small physical action, doable in about 10 minutes
//  5. short       every step under 80 characters, so it fits on the card

export const MAX_STEPS = 5;
export const MAX_CHARS = 80;
export const QUICK_MINUTES = 10;

// Imperative verbs a step can open with. Kept as a list on purpose: no NLP library, and a miss is
// easy to fix by adding a word here.
export const VERBS = new Set(`
add adjust answer apply archive arrange ask attach back book bounce box bring browse buy call cancel
change check choose circle clean clear click close collect comment compare confirm copy count cut
delete do download drag draft drink drop dust eat edit email empty export fill find finish fix fold
follow format gather get grab hang highlight import install jot label lay lay-out learn list listen
load loop log look make mark measure merge message move mute name note open order pack paste pay pick
pin place plug post pour press print pull push put read record rename render reply reread review run
save schedule scroll select send set share sign skim sort split start stretch submit swap sweep take
tag text tidy time toss turn type unpack update upload use vacuum walk warm wash watch wipe write
`.trim().split(/\s+/));

// Openers that sound like a step but leave the hard part (deciding) to the person.
const VAGUE = [
  /^work on\b/i, /^think\b/i, /^consider\b/i, /^brainstorm\b/i, /^plan\b/i, /^research\b/i,
  /^explore\b/i, /^focus\b/i, /^try to\b/i, /^figure out\b/i, /^get started\b/i, /^start working\b/i,
  /^be\b/i, /^keep\b/i, /^continue\b/i, /^improve\b/i, /^reflect\b/i, /^visuali[sz]e\b/i,
  /^deal with\b/i, /^handle\b/i, /^tackle\b/i, /^organi[sz]e everything\b/i,
];
// Anywhere in a step, these turn it abstract.
const FUZZY = /\b(somehow|stuff|things in general|as needed|etc\.?|and so on|whatever feels right)\b/i;

const firstWord = (s) => String(s).trim().split(/\s+/)[0].toLowerCase().replace(/[^a-z-]/g, '');
const ok = (pass, reason, score = pass ? 1 : 0) => ({ pass, score, reason });

/** Turn a provider output (JSON array or one step per line) into a list of steps. */
export function toSteps(output) {
  if (Array.isArray(output)) return output.map(String);
  const text = String(output ?? '').trim();
  if (text.startsWith('[')) {
    try { return JSON.parse(text).map(String); } catch { /* fall through to lines */ }
  }
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

export function count(steps) {
  const n = steps.length;
  return ok(n >= 1 && n <= MAX_STEPS, `${n} step${n === 1 ? '' : 's'} (want 1 to ${MAX_STEPS})`);
}

export function verbFirst(steps) {
  const bad = steps.filter((s) => !VERBS.has(firstWord(s)));
  const score = steps.length ? (steps.length - bad.length) / steps.length : 0;
  return ok(steps.length > 0 && bad.length === 0,
    bad.length ? `Not verb-first: ${bad.map((s) => `"${s}"`).join(', ')}` : 'Every step starts with a verb', score);
}

export function concrete(steps) {
  const bad = steps.filter((s) => VAGUE.some((r) => r.test(s.trim())) || FUZZY.test(s) || s.trim().split(/\s+/).length < 2);
  const score = steps.length ? (steps.length - bad.length) / steps.length : 0;
  return ok(steps.length > 0 && bad.length === 0,
    bad.length ? `Vague: ${bad.map((s) => `"${s}"`).join(', ')}` : 'Every step is a concrete action', score);
}

/** Minutes a step says it takes, if it says. "for 10 minutes" -> 10, "an hour" -> 60. */
export function statedMinutes(step) {
  const s = String(step).toLowerCase();
  if (/\b(an|one|1) hour\b/.test(s)) return 60;
  const h = s.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hours?)\b/);
  if (h) return Number(h[1]) * 60;
  const m = s.match(/(\d+)\s*(?:-|to)?\s*(?:\d+\s*)?(?:m|min|mins|minutes?)\b/);
  return m ? Number(m[1]) : null;
}

export function quickStart(steps) {
  const first = steps[0];
  if (!first) return ok(false, 'No first step');
  const why = [];
  const mins = statedMinutes(first);
  if (mins !== null && mins > QUICK_MINUTES) why.push(`says ${mins} minutes`);
  if (first.split(/\s+/).length > 14) why.push('too long to be one small action');
  if (/\b(and then|then|after that|;)\b/i.test(first) || /;/.test(first)) why.push('chains more than one action');
  if (/\b(finish|complete|all of|entire|whole)\b/i.test(first)) why.push('asks for the whole job');
  if (!VERBS.has(firstWord(first))) why.push('does not open with an action verb');
  return ok(why.length === 0, why.length ? `First step "${first}" ${why.join(', ')}` : `First step "${first}" is a quick start`);
}

export function short(steps) {
  const bad = steps.filter((s) => s.length >= MAX_CHARS);
  return ok(bad.length === 0, bad.length ? `Over ${MAX_CHARS} chars: ${bad.map((s) => `"${s}"`).join(', ')}` : `All under ${MAX_CHARS} chars`);
}

export const CHECKS = { count, verbFirst, concrete, quickStart, short };

/** Every check at once, for plain Node tests and the summary script. */
export function grade(steps) {
  const results = Object.fromEntries(Object.entries(CHECKS).map(([k, fn]) => [k, fn(steps)]));
  const score = Object.values(results).reduce((a, r) => a + r.score, 0) / Object.keys(results).length;
  return { pass: Object.values(results).every((r) => r.pass), score, results };
}
