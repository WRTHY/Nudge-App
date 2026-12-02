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

/**
 * What the add box text means as a template, or null.
 * Returns { template, arg, title } or { template, arg: '', missing: true } when the template
 * needs something after its word and nothing was typed yet.
 */
export function matchTemplate(text, templates = [], now = Date.now()) {
  const t = String(text ?? '').trim();
  if (!t || /\n/.test(t)) return null;
  const [word, ...rest] = t.split(/\s+/);
  const byWord = templates.find((x) => x.trigger === word.toLowerCase());
  if (byWord) {
    const arg = rest.join(' ');
    if (byWord.title.includes('{}') && !arg) return { template: byWord, arg: '', missing: true };
    return { template: byWord, arg, title: fillTitle(byWord.title, arg, now) };
  }
  const tickets = templates.find((x) => x.tickets);
  if (tickets && TICKET.test(t)) return { template: tickets, arg: t, title: fillTitle(tickets.title, t, now) };
  return null;
}

/** A short line on what a template makes, for the add box hint and Settings. */
export function describeTemplate(tpl, sections = []) {
  const sec = sections.find((s) => s.id === tpl.sectionId);
  const bits = [sec ? sec.name : 'first section', tpl.kind === 'task' ? 'one-off' : 'ongoing'];
  if (tpl.steps && tpl.steps.length) bits.push(`${tpl.steps.length} step${tpl.steps.length === 1 ? '' : 's'}`);
  return bits.join(' · ');
}
