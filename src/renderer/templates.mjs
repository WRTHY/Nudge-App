// Templates in the add box: "review QA-1423" or a bare "QA-1423" makes "Review QA-1423";
// "mix" makes this week's mix project with its steps. Pure, so it's easy to test.
// The database fills titles the same way (fillTemplate in src/main/db.js); keep the two in step.

/** A ticket number as trackers write it: QA-1423, ENG-7. Capitals, so "covid-19" stays a task. */
export const TICKET = /^[A-Z][A-Z0-9]{1,9}-\d{1,7}$/;

/** The title a template makes: {} is what you typed after the word, {date} the day ("Dec 7"). */
export function fillTitle(title, arg = '', now = Date.now()) {
  const date = new Date(now).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  let out = String(title).replace(/\{date\}/g, date);
  const a = String(arg ?? '').trim();
  out = out.includes('{}') ? out.replace(/\{\}/g, a) : a ? `${out} ${a}` : out;
  return out.replace(/\s+/g, ' ').trim().slice(0, 140);
}

/** "QA-1, QA-2 QA-3" as a list of ticket numbers (repeats dropped), or null if anything else is in it. */
export function ticketList(text) {
  const toks = String(text ?? '').split(/[\s,;]+/).filter(Boolean);
  return toks.length && toks.every((t) => TICKET.test(t)) ? [...new Set(toks)] : null;
}

/**
 * What the add box text means as a template, or null.
 * Returns { template, arg, title, args, titles } (several when you typed several ticket numbers), or
 * { template, arg: '', missing: true } when the template needs something after its word and nothing was typed yet.
 * The database matches Quick capture the same way (matchTemplate in src/main/db.js); keep the two in step.
 */
export function matchTemplate(text, templates = [], now = Date.now()) {
  const t = String(text ?? '').trim();
  if (!t || /\n/.test(t)) return null;
  const [word, ...rest] = t.split(/\s+/);
  const made = (template, args) => {
    const titles = args.map((a) => fillTitle(template.title, a, now));
    return { template, arg: args[0], title: titles[0], args, titles };
  };
  const byWord = templates.find((x) => x.trigger === word.toLowerCase());
  if (byWord) {
    const arg = rest.join(' ');
    if (byWord.title.includes('{}') && !arg) return { template: byWord, arg: '', missing: true };
    const many = byWord.title.includes('{}') && rest.length > 1 ? ticketList(arg) : null;
    return made(byWord, many || [arg]);
  }
  const tickets = templates.find((x) => x.tickets);
  const many = tickets ? ticketList(t) : null;
  return many ? made(tickets, many) : null;
}

/** A short line on what a template makes, for the add box hint and Settings. */
export function describeTemplate(tpl, sections = []) {
  const sec = sections.find((s) => s.id === tpl.sectionId);
  const bits = [sec ? sec.name : 'first section', tpl.kind === 'task' ? 'one-off' : 'ongoing'];
  if (tpl.steps && tpl.steps.length) bits.push(`${tpl.steps.length} step${tpl.steps.length === 1 ? '' : 's'}`);
  return bits.join(' · ');
}

/** Monday 00:00 of the week `now` falls in. */
function weekStart(now) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

/**
 * This week for the ticket template (or `tpl`): how many of its tasks got done since Monday and
 * how many are still open. Null when there's nothing to show.
 */
export function templateWeek(items = [], templates = [], now = Date.now(), tpl = templates.find((t) => t.tickets)) {
  if (!tpl) return null;
  const from = weekStart(now);
  const mine = items.filter((i) => i.templateId === tpl.id);
  const done = mine.filter((i) => i.doneAt != null && i.doneAt >= from).length;
  const open = mine.filter((i) => i.doneAt == null).length;
  if (!done && !open) return null;
  const word = tpl.trigger.charAt(0).toUpperCase() + tpl.trigger.slice(1);
  return { label: `${word}s this week`, done, open };
}
