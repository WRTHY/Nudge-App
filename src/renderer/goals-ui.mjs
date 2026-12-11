// Projects: north stars that cards break down ("Release a 4-song EP" -> Song 1, Song 2, Cover art),
// and a brainstorm for ideas that aren't projects yet. One page, next to Today and Progress.
// The page is a wall of project tiles (how far along, how long it's been quiet, the next card with
// Start); open one for its own page: every card with its progress bar, the weeks you worked on it,
// time in focus, its numbers and notes. (In the code and the database a project is still an "aim".)
// A goal can also track a number with a pace ("Run 300 miles", "1000 lb club"): the old Targets
// from Progress live here now, so there is one goal system. A goal is cards, a number, or both.

import { dueLabel, progressOf, linkName } from './task.mjs';
import { goalStatus, STATE_LABEL } from './horizon.mjs';
import { dayKey, daysSince, freshness, isRecurring } from './scoring.mjs';
import { rowState } from './order.mjs';
import { isWorkSection } from './rhythm.mjs';
import { progressHtml, paintAll } from './progress.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** How far a goal has come: its cards, finished ones counted. Pure, for tests. */
export function aimProgress(aim, items) {
  const cards = items.filter((i) => i.aimId === aim.id);
  const done = cards.filter((i) => i.doneAt).length;
  return { cards, done, total: cards.length, pct: cards.length ? Math.round((done / cards.length) * 100) : 0 };
}

/**
 * The section a new card for this goal goes into: where most of its cards are, else where most
 * goal cards of any goal are, else the first section outside the day job, else the first.
 */
export function aimSection(aim, items, sections) {
  const open = sections.filter((s) => s.name !== 'Inbox');
  const most = (keep) => {
    const count = {};
    for (const i of items) if (keep(i)) count[i.sectionId] = (count[i.sectionId] || 0) + 1;
    const ranked = Object.entries(count).sort((a, b) => b[1] - a[1]);
    for (const [id] of ranked) { const s = open.find((x) => x.id === Number(id)); if (s) return s; }
    return null;
  };
  return most((i) => i.aimId === aim.id) || most((i) => i.aimId != null && !isWorkSection(open.find((x) => x.id === i.sectionId)))
    || open.find((s) => !isWorkSection(s)) || open[0] || null;
}

/** A card's progress as its bar shows it (an Ongoing card never reads as untouched). */
export const cardPct = (i) => progressOf(i, rowState(i) === 'doing');

/**
 * The card to pick up next on a project: open ones only; something due soonest first, then one
 * already under way (the furthest along), then the order they were added. Pure, for tests.
 */
export function nextCard(cards) {
  const open = cards.filter((c) => !c.doneAt && !c.parked);
  const rank = (c) => [c.due ? 0 : 1, String(c.due || ''), rowState(c) === 'doing' ? 0 : 1, -cardPct(c), c.position ?? 0, c.id];
  return open.sort((a, b) => {
    const x = rank(a); const y = rank(b);
    for (let k = 0; k < x.length; k++) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
    return 0;
  })[0] || null;
}

/**
 * Everything a project tile and page show, from its cards: how far along (the average of the
 * cards' progress bars, finished ones counting 100), when it was last touched, the next card, the
 * minutes in focus on it (the last 60 days of sessions) and the days you worked on it. Pure, for tests.
 */
export function projectStats(aim, items, sessions = [], now = Date.now()) {
  const cards = items.filter((i) => i.aimId === aim.id);
  const done = cards.filter((i) => i.doneAt).length;
  const pct = cards.length ? Math.round(cards.reduce((n, c) => n + cardPct(c), 0) / cards.length) : 0;
  const touched = cards.map((c) => c.lastTouched).filter((t) => t != null);
  const lastTouched = touched.length ? Math.max(...touched) : null;
  const ids = new Set(cards.map((c) => c.id));
  const minutes = Math.round(sessions.filter((x) => ids.has(x.itemId) && x.endedAt && x.startedAt)
    .reduce((n, x) => n + Math.min(4 * 60, Math.max(0, (x.endedAt - x.startedAt) / 60000)), 0));
  const days = [...new Set(cards.flatMap((c) => c.recentDays || []))].sort();
  return { cards, done, total: cards.length, pct, lastTouched, quiet: daysSince(lastTouched, now), fresh: freshness({ lastTouched }, now), next: nextCard(cards), minutes, days };
}

/** How long a project has been quiet, in words. */
export function quietText(stats) {
  const d = stats.quiet;
  if (d == null) return stats.total ? 'Not started yet' : 'Nothing to start yet';
  if (d === 0) return 'Worked on today';
  if (d === 1) return 'Worked on yesterday';
  return `Quiet for ${d} days`;
}

/** Minutes as "45 min" or "3 h 20 min". */
export function focusText(min) {
  if (!min) return 'No focus time yet';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}

/**
 * The last `weeks` weeks as columns of days, Monday first, ending with the current week: each day
 * says whether you worked on the project and whether it's still ahead. Pure, for tests.
 */
export function activityWeeks(days, now = Date.now(), weeks = 12) {
  const on = new Set(days);
  const today = new Date(now); today.setHours(12, 0, 0, 0);
  const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const out = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const col = [];
    for (let d = 0; d < 7; d++) {
      const day = new Date(monday); day.setDate(monday.getDate() - w * 7 + d);
      const k = dayKey(day.getTime());
      col.push({ day: k, on: on.has(k), future: day > today });
    }
    out.push(col);
  }
  return out;
}

const shortDate = (day) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const NUMBER_KINDS = [['metric', 'A measurement'], ['group', 'A group (e.g. 1000 lb club)']];

/** The numbers (old Targets) a goal tracks. Pure, for tests. */
export const aimNumbers = (aim, numbers = []) => numbers.filter((g) => g.aimId === aim.id);

/**
 * life(): createLife's data ({ metrics, entries, goals }); the numbers come from there.
 */
export function createGoals({ api, act, toast, getState, openCard, startCard = () => {}, life = () => ({ metrics: [], entries: [], goals: [] }) }) {
  const el = () => document.getElementById('view-goals');
  let numberFor = null; // { aimId, kind, metricId, grp, target, dir }: the "Track a number" form that's open

  const lifeData = () => { const l = life() || {}; return { metrics: l.metrics || [], entries: l.entries || [], goals: l.goals || [] }; };
  const statusOf = (goal) => {
    const l = lifeData();
    const st = getState();
    return goalStatus(goal, { metrics: l.metrics, entries: l.entries, items: st.items, steps: st.steps || [] });
  };

  function numberHtml(goal) {
    const status = statusOf(goal);
    const pct = Math.round(status.pct * 100);
    return `<div class="goal aim-num" data-testid="number" data-id="${goal.id}" data-state="${status.state}">
      <div class="goal-head"><span class="goal-text" data-testid="goal-text">${esc(status.text || 'Nothing logged yet')}</span>
        <span class="goal-state" data-testid="goal-state">${STATE_LABEL[status.state]}</span>
        <button type="button" class="icon-x" data-g="dropNumber" aria-label="Stop tracking ${esc(goal.title)}">×</button></div>
      <div class="goal-bar" role="progressbar" aria-label="${esc(goal.title)} progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i data-pct="${pct}"></i><b data-pct="${Math.round(status.expected * 100)}" title="Where you'd be at an even pace"></b></div>
      <p class="goal-pace">${esc(status.left)} (${esc(shortDate(goal.due))})${status.pace ? ` · ${esc(status.pace)}` : ''}</p>
    </div>`;
  }

  function numberFormHtml(aim) {
    const g = numberFor;
    const ms = lifeData().metrics.filter((m) => !m.archived);
    const groups = [...new Set(ms.map((m) => m.grp).filter(Boolean))];
    if (!ms.length) {
      return `<div class="number-form" data-testid="number-form"><p class="sub">Nothing to measure yet. Log something in the add box on Today (like "ran 3 mi") or add a measurement on Progress, then come back.</p>
        <div class="nf-actions"><button type="button" class="link" data-g="cancelNumber">Close</button></div></div>`;
    }
    const m = ms.find((x) => x.id === Number(g.metricId));
    return `<form class="number-form" data-testid="number-form" data-g="addNumber" autocomplete="off">
      <label>Tracks<select name="kind" aria-label="Tracks">${NUMBER_KINDS.map(([v, l]) => `<option value="${v}"${g.kind === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      ${g.kind === 'group'
        ? `<label>Group<select name="grp" aria-label="Group">${groups.map((x) => `<option${x === g.grp ? ' selected' : ''}>${esc(x)}</option>`).join('') || '<option value="">Give measurements a group first</option>'}</select></label>`
        : `<label>Measurement<select name="metricId" aria-label="Measurement">${ms.map((x) => `<option value="${x.id}"${x.id === Number(g.metricId) ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>`}
      <label>Target<input name="target" inputmode="decimal" required value="${esc(g.target ?? '')}" placeholder="${m && m.unit ? esc(m.unit) : 'number'}" aria-label="Target"></label>
      ${g.kind === 'metric' ? `<label>Means<select name="dir" aria-label="Means"><option value="up"${g.dir !== 'down' ? ' selected' : ''}>Reach it</option><option value="down"${g.dir === 'down' ? ' selected' : ''}>Get down to it</option></select></label>` : ''}
      <p class="sub nf-by">By ${esc(shortDate(byDate(aim)))}${aim.target ? '' : ', the end of the year. Set a target date on the goal to change it'}.</p>
      <div class="nf-actions"><button type="button" class="link" data-g="cancelNumber">Cancel</button><button class="btn-sm primary">Track it</button></div>
    </form>`;
  }

  /** A goal's numbers run until its target date, or the end of the year without one. */
  function byDate(aim) {
    const today = dayKey();
    if (aim.target && aim.target >= today) return aim.target;
    const y = Number(today.slice(0, 4));
    return `${y}-12-31`;
  }
  const readNumberForm = (f) => {
    const d = { ...numberFor };
    for (const k of ['kind', 'metricId', 'grp', 'target', 'dir']) if (f.elements[k]) d[k] = f.elements[k].value;
    return d;
  };

  const START_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
  const sessions = () => getState().sessions || [];
  const daysTo = (day) => Math.round((new Date(`${day}T12:00:00`) - new Date(`${dayKey()}T12:00:00`)) / 86_400_000);

  /** "12 days left", "Due today", "3 days past". */
  function daysLeft(day) {
    const d = daysTo(day);
    return d === 0 ? 'Due today' : d > 0 ? `${d} day${d === 1 ? '' : 's'} left` : `${-d} day${d === -1 ? '' : 's'} past`;
  }
  /** The target date on a project tile, in words: "Mar 1 · 82 days left". */
  const targetText = (a) => (a.target ? `${shortDate(a.target)} · ${daysLeft(a.target).toLowerCase()}` : '');

  /** The next card with its Start button: the one thing to do on this project. */
  function nextHtml(st, big = false) {
    const n = st.next;
    if (!n) return '';
    const due = dueLabel(n.due);
    return `<div class="proj-next${big ? ' big' : ''}" data-testid="project-next" data-id="${n.id}">
      <span class="proj-next-label">Next</span>
      <span class="proj-next-title">${esc(n.title)}</span>
      ${due ? `<span class="due-chip" data-due="${due.state}">${esc(due.text)}</span>` : ''}
      <button type="button" class="start-sq${big ? ' wide' : ''}" data-g="start" data-testid="start-task" aria-label="Start ${esc(n.title)}" title="${n.work ? `Start: opens ${esc(linkName(n.work))} and moves it to Ongoing` : 'Start: moves it to Ongoing'}">${START_ICON}${big ? '<span>Start</span>' : ''}</button>
    </div>`;
  }

  function meterHtml(a, st, nums, hero = false) {
    if (!st.total && nums.length) return ''; // a number-only goal doesn't nag about cards
    return `<div class="aim-meter" data-testid="goal-progress" role="img" aria-label="${st.pct}% there, ${st.done} of ${st.total} cards done">
      <span class="aim-bar"><i data-pct="${a.doneAt ? 100 : st.pct}"></i></span>
      <span class="aim-count">${!st.total ? 'No cards yet' : hero ? `${st.done} of ${st.total} cards done` : `<b>${st.pct}%</b> · ${st.done} of ${st.total} done`}</span>
    </div>`;
  }

  /** A project on the wall: how far along, how quiet, and the next card to start. Open it for the rest. */
  function tileHtml(a, state) {
    const st = projectStats(a, state.items, sessions());
    const nums = aimNumbers(a, lifeData().goals);
    const quiet = a.doneAt ? 'Achieved' : quietText(st);
    return `<article class="aim proj-tile${a.doneAt ? ' achieved' : ''}" data-testid="goal" data-id="${a.id}" data-title="${esc(a.title)}" data-f="${a.doneAt ? 'done' : st.fresh}">
      <div class="proj-tile-head">
        <button type="button" class="proj-open" data-g="openAim" aria-label="Open ${esc(a.title)}">${esc(a.title)}</button>
        <span class="proj-chev" aria-hidden="true">›</span>
      </div>
      ${meterHtml(a, st, nums)}
      ${nums.map(numberHtml).join('')}
      ${st.total || a.doneAt || !nums.length ? `<p class="proj-meta"><span class="proj-quiet" data-testid="project-quiet"><i class="proj-pulse" aria-hidden="true"></i>${esc(quiet)}</span>${a.target ? `<span class="proj-when">${esc(targetText(a))}</span>` : ''}</p>` : ''}
      ${a.doneAt ? '' : nextHtml(st)}
    </article>`;
  }

  function cardRow(i) {
    const due = !i.doneAt && dueLabel(i.due);
    const st = i.doneAt ? 'done' : rowState(i);
    const routine = isRecurring(i);
    return `<li class="aim-card" data-testid="aim-card" data-id="${i.id}" data-st="${st}">
      <div class="aim-card-main">
        <button type="button" class="aim-card-title" data-g="open" title="Open on Today">${esc(i.title)}</button>
        ${routine ? '' : progressHtml(i, cardPct(i), { where: 'project' })}
      </div>
      ${due ? `<span class="due-chip" data-due="${due.state}">${esc(due.text)}</span>` : '<span></span>'}
      ${i.doneAt ? '<span class="aim-card-done">Done</span>' : `<button type="button" class="start-sq sm" data-g="start" data-testid="start-task" aria-label="Start ${esc(i.title)}">${START_ICON}</button>`}
    </li>`;
  }

  /** A week-by-week grid of the days you worked on it, like a streak calendar. */
  function activityHtml(st) {
    const weeks = activityWeeks(st.days);
    const n = weeks.flat().filter((d) => d.on).length;
    return `<section class="aim proj-activity" data-testid="project-activity">
      <h3>Momentum</h3>
      <div class="proj-grid" role="img" aria-label="Worked on ${n} day${n === 1 ? '' : 's'} in the last 12 weeks">
        ${weeks.map((w) => `<span class="proj-week">${w.map((d) => `<i${d.on ? ' class="on"' : d.future ? ' class="ahead"' : ''} title="${esc(shortDate(d.day))}${d.on ? ': worked on it' : ''}"></i>`).join('')}</span>`).join('')}
      </div>
      <p class="sub">${n ? `${n} day${n === 1 ? '' : 's'} in the last 12 weeks` : 'Start a card and the days fill in here.'}</p>
    </section>`;
  }

  /** A project's own page. */
  function pageHtml(a, state) {
    const st = projectStats(a, state.items, sessions());
    const nums = aimNumbers(a, lifeData().goals);
    const sec = aimSection(a, state.items, state.sections);
    const open = st.cards.filter((c) => !c.doneAt).sort((x, y) => String(x.due || '9').localeCompare(String(y.due || '9')) || (x.position ?? 0) - (y.position ?? 0) || x.id - y.id);
    const done = st.cards.filter((c) => c.doneAt).sort((x, y) => y.doneAt - x.doneAt);
    const formOpen = numberFor && numberFor.aimId === a.id;
    return `<div class="proj-page" data-testid="project" data-id="${a.id}" data-title="${esc(a.title)}">
      <button type="button" class="proj-back" data-g="back"><span aria-hidden="true">‹</span> All projects</button>
      <section class="aim proj-hero${a.doneAt ? ' achieved' : ''}" data-f="${a.doneAt ? 'done' : st.fresh}">
        <div class="aim-head">
          <input class="aim-title" data-af="title" value="${esc(a.title)}" aria-label="Project name">
          <label class="aim-target" title="Target date (optional)"><span aria-hidden="true">Target</span><input type="date" data-af="target" value="${esc(a.target || '')}" aria-label="Target date for ${esc(a.title)}"></label>
        </div>
        <div class="proj-hero-row">
          <div class="proj-big" data-testid="project-pct"><b>${a.doneAt ? 100 : st.pct}%</b><span>there</span></div>
          <dl class="proj-stats">
            <div><dt>Last worked on</dt><dd class="proj-quiet" data-testid="project-quiet"><i class="proj-pulse" aria-hidden="true"></i>${esc(a.doneAt ? 'Achieved' : quietText(st))}</dd></div>
            <div><dt>In focus</dt><dd data-testid="project-focus">${esc(focusText(st.minutes))}</dd></div>
            ${a.target ? `<div><dt>Time left</dt><dd>${esc(daysLeft(a.target))}</dd></div>` : ''}
          </dl>
        </div>
        ${meterHtml(a, st, nums, true)}
        ${a.doneAt ? '' : nextHtml(st, true)}
      </section>
      <div class="proj-cols">
        <section class="aim proj-cards" data-testid="project-cards">
          <h3>Cards</h3>
          ${open.length ? `<ul class="aim-cards">${open.map(cardRow).join('')}</ul>` : `<p class="sub">${st.total ? 'Every card is done. Add the next piece, or mark it achieved.' : 'Break it into pieces small enough to start: Song 1, Cover art, Master.'}</p>`}
          <form class="aim-add" data-g="addCard">
            <input placeholder="Break it down: the next piece" aria-label="New card for ${esc(a.title)}">
            <select aria-label="Section for the new card">${state.sections.filter((s) => s.name !== 'Inbox').map((s) => `<option value="${s.id}"${sec && s.id === sec.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
            <button class="btn-sm">Add</button>
          </form>
          ${done.length ? `<details class="proj-done"><summary>Done (${done.length})</summary><ul class="aim-cards">${done.map(cardRow).join('')}</ul></details>` : ''}
        </section>
        <div class="proj-side">
          ${activityHtml(st)}
          <section class="aim proj-numbers">
            <h3>Numbers</h3>
            ${nums.map(numberHtml).join('') || (formOpen ? '' : '<p class="sub">Track a number with a pace, like miles run or followers.</p>')}
            ${formOpen ? numberFormHtml(a) : ''}
            ${a.doneAt || formOpen ? '' : `<button type="button" class="link" data-g="trackNumber">${nums.length ? 'Track another number' : 'Track a number'}</button>`}
          </section>
          <section class="aim">
            <h3>Notes</h3>
            <textarea class="aim-notes" data-af="notes" rows="3" placeholder="Why it matters, what done looks like" aria-label="Notes for ${esc(a.title)}">${esc(a.notes || '')}</textarea>
          </section>
          <div class="aim-foot">
            <button type="button" class="link" data-g="achieve">${a.doneAt ? 'Not done yet' : 'Mark achieved'}</button>
            <button type="button" class="link danger" data-g="delete" aria-label="Delete ${esc(a.title)}">Delete project</button>
          </div>
        </div>
      </div>
    </div>`;
  }

  let openAim = null; // the project whose page is open, else the wall of tiles

  function render() {
    // Don't redraw under someone typing (a refresh from another window, the 30-minute tick).
    const f = document.activeElement;
    if (f && el().contains(f) && /^(INPUT|TEXTAREA)$/.test(f.tagName) && f.type !== 'date' && f.value) return;
    const state = getState();
    const aims = state.aims || [];
    const goals = aims.filter((a) => a.kind === 'goal');
    const ideas = aims.filter((a) => a.kind === 'idea');
    const page = openAim != null && goals.find((a) => a.id === openAim);
    if (!page) openAim = null;
    el().dataset.page = page ? 'project' : 'all';
    el().innerHTML = page ? pageHtml(page, state) : `
      <div class="goals-head"><h2>Projects</h2><p class="sub">What you're building toward. Open one to see every card, how far along it is, and when you last touched it.</p></div>
      <div class="goals-grid">
        <div class="goals-side">
        <form class="aim aim-new" data-g="addGoal" data-testid="new-goal">
          <h3>New project</h3>
          <input placeholder="Release a 4-song EP" aria-label="New goal">
          <div class="aim-new-row"><input type="date" aria-label="Target date (optional)"><button class="primary">Add project</button></div>
        </form>
        <section class="aim brainstorm" data-testid="brainstorm">
          <h3>Brainstorm</h3>
          <p class="sub">Half-formed is fine. Make one a project when it's ready.</p>
          <form data-g="addIdea" class="aim-add idea-add"><input placeholder="An idea…" aria-label="New idea"><button class="btn-sm">Add</button></form>
          ${ideas.length ? `<ul class="ideas">${ideas.map((i) => `<li class="idea" data-testid="idea" data-id="${i.id}">
            <span class="idea-text">${esc(i.title)}</span>
            <button type="button" class="link" data-g="promote">Make it a project</button>
            <button type="button" class="icon-x" data-g="delete" aria-label="Delete idea ${esc(i.title)}">×</button></li>`).join('')}</ul>` : ''}
        </section>
        </div>
        <div class="goals-list">${goals.map((a) => tileHtml(a, state)).join('') || `<p class="goals-empty">No projects yet. Add one under New project: something big enough to steer by, like a 4-song EP or running 300 miles this year.</p>`}</div>
      </div>`;
    // The CSP blocks inline styles, so bar widths go on through the CSSOM.
    for (const bar of el().querySelectorAll('.aim-bar i')) bar.style.width = `${bar.dataset.pct}%`;
    for (const i of el().querySelectorAll('.goal-bar [data-pct]')) i.style.setProperty('--pct', `${i.dataset.pct}%`);
    paintAll(el());
  }

  function show(id) {
    openAim = id;
    numberFor = null;
    render();
    el().scrollIntoView?.({ block: 'start' });
    el().querySelector(id == null ? '.proj-open' : '.proj-back')?.focus({ preventScroll: true });
  }

  const aimOf = (node) => { const box = node?.closest('[data-testid=goal], [data-testid=idea], [data-testid=project]'); return box ? (getState().aims || []).find((a) => a.id === Number(box.dataset.id)) : undefined; };
  const itemOf = (node) => getState().items.find((i) => i.id === Number(node.closest('[data-id]')?.dataset.id));

  function bind() {
    const root = el();
    root.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      if (f.dataset.g === 'addNumber') {
        const aim = aimOf(f);
        const d = readNumberForm(f);
        try {
          await api.goals.add({ title: aim.title, kind: d.kind, metricId: d.metricId, grp: d.grp, target: d.target, dir: d.dir, starts: dayKey(), due: byDate(aim), aimId: aim.id });
          numberFor = null;
          toast(`${aim.title} tracks a number now`);
        } catch (err) { toast(String(err?.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); }
        await act(() => {});
        return;
      }
      const input = f.querySelector('input');
      const title = input.value.trim();
      if (!title) return;
      input.value = ''; // cleared first, so the redraw after saving isn't held back for a half-typed box
      if (f.dataset.g === 'addGoal') {
        const target = f.querySelector('input[type=date]').value || null;
        let id;
        await act(async () => { id = await api.aims.add({ title, target }); });
        toast(`Project added: ${title}. Break it into cards.`);
        // Straight onto its page, ready for the first card.
        const made = id ?? (getState().aims || []).filter((a) => a.kind === 'goal' && a.title === title).pop()?.id;
        if (made != null) { show(made); root.querySelector('.aim-add input')?.focus(); }
      }
      if (f.dataset.g === 'addIdea') await act(() => api.aims.add({ kind: 'idea', title }));
      if (f.dataset.g === 'addCard') {
        const aim = aimOf(f);
        const sectionId = Number(f.querySelector('select').value);
        let id;
        await act(async () => { id = await api.addItem({ title, sectionId, kind: 'task', aimId: aim.id }); });
        toast(`Added ${title} to ${aim.title}`, () => api.deleteItem(id));
        root.querySelector('[data-testid=project] .aim-add input')?.focus();
      }
    });
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-g]');
      if (!b || b.tagName === 'FORM') {
        // Anywhere on a tile that isn't a control opens the project.
        const tile = e.target.closest('.proj-tile');
        if (tile && !e.target.closest('button, a, input, select, textarea, .prog')) show(Number(tile.dataset.id));
        return;
      }
      if (b.dataset.g === 'openAim') { show(Number(b.closest('[data-id]').dataset.id)); return; }
      if (b.dataset.g === 'back') { show(null); return; }
      if (b.dataset.g === 'open') { openCard(Number(b.closest('[data-id]').dataset.id)); return; }
      if (b.dataset.g === 'start') { const item = itemOf(b); if (item) startCard(item, b); return; }
      if (b.dataset.g === 'dropNumber') {
        const goal = lifeData().goals.find((g) => g.id === Number(b.closest('[data-testid=number]').dataset.id));
        if (!goal) return;
        act(() => api.goals.remove(goal.id));
        toast(`Stopped tracking ${goal.title}`, () => api.goals.add(goal));
        return;
      }
      if (b.dataset.g === 'cancelNumber') { numberFor = null; render(); return; }
      const aim = aimOf(b);
      if (!aim) return;
      if (b.dataset.g === 'trackNumber') {
        const ms = lifeData().metrics.filter((m) => !m.archived);
        numberFor = { aimId: aim.id, kind: 'metric', metricId: ms[0]?.id ?? '', grp: ms.find((m) => m.grp)?.grp ?? '', target: '', dir: 'up' };
        render();
        el().querySelector('[data-testid=number-form] [name=target]')?.focus();
        return;
      }
      if (b.dataset.g === 'achieve') {
        act(() => api.aims.update(aim.id, { doneAt: aim.doneAt ? null : Date.now() }));
        if (!aim.doneAt) toast(`Achieved: ${aim.title}`, () => api.aims.update(aim.id, { doneAt: null }));
      }
      if (b.dataset.g === 'promote') {
        act(() => api.aims.update(aim.id, { kind: 'goal' }));
        toast(`${aim.title} is a project now`, () => api.aims.update(aim.id, { kind: 'idea' }));
      }
      if (b.dataset.g === 'delete') {
        let undo;
        if (aim.id === openAim) openAim = null;
        act(async () => { undo = await api.aims.remove(aim.id); });
        toast(`Deleted ${aim.title}`, () => api.aims.restore(undo));
      }
    });
    root.addEventListener('change', (e) => {
      const nf = e.target.closest('[data-testid=number-form]');
      if (nf && nf.tagName === 'FORM') {
        numberFor = readNumberForm(nf);
        if (['kind', 'metricId'].includes(e.target.name)) render();
        return;
      }
      const f = e.target.dataset.af;
      if (!f) return;
      const aim = aimOf(e.target);
      if (aim) act(() => api.aims.update(aim.id, { [f]: e.target.value }));
    });
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.dataset.af === 'title') e.target.blur();
      if (e.key === 'Escape' && openAim != null && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) show(null);
    });
  }

  return { render, bind, show, isOpen: () => openAim != null, reset: () => { openAim = null; numberFor = null; } };
}
