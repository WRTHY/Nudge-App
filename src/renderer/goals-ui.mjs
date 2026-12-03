// Goals: north stars that cards break down ("Release a 4-song EP" -> Song 1, Song 2, Cover art),
// and a brainstorm for ideas that aren't goals yet. One page, next to Today and Progress.

import { dueLabel } from './task.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** How far a goal has come: its cards, finished ones counted. Pure, for tests. */
export function aimProgress(aim, items) {
  const cards = items.filter((i) => i.aimId === aim.id);
  const done = cards.filter((i) => i.doneAt).length;
  return { cards, done, total: cards.length, pct: cards.length ? Math.round((done / cards.length) * 100) : 0 };
}

/** The section a new card for this goal goes into: where most of its cards are, else Music, else the first. */
export function aimSection(aim, items, sections) {
  const open = sections.filter((s) => s.name !== 'Inbox');
  const count = {};
  for (const i of items) if (i.aimId === aim.id) count[i.sectionId] = (count[i.sectionId] || 0) + 1;
  const best = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
  return (best && open.find((s) => s.id === Number(best[0]))) || open.find((s) => s.name === 'Music') || open[0] || null;
}

export function createGoals({ api, act, toast, getState, openCard }) {
  const el = () => document.getElementById('view-goals');

  function cardRow(i) {
    const due = !i.doneAt && dueLabel(i.due);
    const st = i.doneAt ? 'done' : i.stage === 'ongoing' || i.lastTouched ? 'doing' : 'todo';
    return `<li class="aim-card" data-testid="aim-card" data-id="${i.id}" data-st="${st}">
      <span class="aim-dot" aria-hidden="true"></span>
      <button type="button" class="aim-card-title" data-g="open">${esc(i.title)}</button>
      ${due ? `<span class="due-chip" data-due="${due.state}">${esc(due.text)}</span>` : ''}
    </li>`;
  }

  function goalHtml(a, state) {
    const p = aimProgress(a, state.items);
    const sec = aimSection(a, state.items, state.sections);
    const sorted = [...p.cards].sort((x, y) => Number(!!x.doneAt) - Number(!!y.doneAt) || String(x.due || '9').localeCompare(String(y.due || '9')) || x.id - y.id);
    return `<article class="aim${a.doneAt ? ' achieved' : ''}" data-testid="goal" data-id="${a.id}">
      <div class="aim-head">
        <input class="aim-title" data-af="title" value="${esc(a.title)}" aria-label="Goal">
        <label class="aim-target" title="Target date (optional)"><span aria-hidden="true">Target</span><input type="date" data-af="target" value="${esc(a.target || '')}" aria-label="Target date for ${esc(a.title)}"></label>
      </div>
      <div class="aim-meter" data-testid="goal-progress" role="img" aria-label="${p.done} of ${p.total} cards done">
        <span class="aim-bar"><i data-pct="${p.pct}"></i></span>
        <span class="aim-count">${p.total ? `${p.done} of ${p.total} done` : 'No cards yet'}</span>
      </div>
      ${sorted.length ? `<ul class="aim-cards">${sorted.map(cardRow).join('')}</ul>` : ''}
      <form class="aim-add" data-g="addCard">
        <input placeholder="Break it down: the next piece" aria-label="New card for ${esc(a.title)}">
        <select aria-label="Section for the new card">${state.sections.filter((s) => s.name !== 'Inbox').map((s) => `<option value="${s.id}"${sec && s.id === sec.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
        <button class="btn-sm">Add</button>
      </form>
      <textarea class="aim-notes" data-af="notes" rows="2" placeholder="Why it matters, what done looks like" aria-label="Notes for ${esc(a.title)}">${esc(a.notes || '')}</textarea>
      <div class="aim-foot">
        <button type="button" class="link" data-g="achieve">${a.doneAt ? 'Not done yet' : 'Mark achieved'}</button>
        <button type="button" class="link danger" data-g="delete" aria-label="Delete goal ${esc(a.title)}">Delete</button>
      </div>
    </article>`;
  }

  function render() {
    // Don't redraw under someone typing (a refresh from another window, the 30-minute tick).
    const f = document.activeElement;
    if (f && el().contains(f) && /^(INPUT|TEXTAREA)$/.test(f.tagName) && f.type !== 'date' && f.value) return;
    const state = getState();
    const aims = state.aims || [];
    const goals = aims.filter((a) => a.kind === 'goal');
    const ideas = aims.filter((a) => a.kind === 'idea');
    el().innerHTML = `
      <div class="goals-head"><h2>Goals</h2><p class="sub">North stars. Break each one into cards; they show up on Today like any other.</p></div>
      <div class="goals-grid">
        <div class="goals-side">
        <form class="aim aim-new" data-g="addGoal" data-testid="new-goal">
          <h3>New goal</h3>
          <input placeholder="Release a 4-song EP" aria-label="New goal">
          <div class="aim-new-row"><input type="date" aria-label="Target date (optional)"><button class="primary">Add goal</button></div>
        </form>
        <section class="aim brainstorm" data-testid="brainstorm">
          <h3>Brainstorm</h3>
          <p class="sub">Half-formed is fine. Make one a goal when it's ready.</p>
          <form data-g="addIdea" class="aim-add idea-add"><input placeholder="An idea…" aria-label="New idea"><button class="btn-sm">Add</button></form>
          ${ideas.length ? `<ul class="ideas">${ideas.map((i) => `<li class="idea" data-testid="idea" data-id="${i.id}">
            <span class="idea-text">${esc(i.title)}</span>
            <button type="button" class="link" data-g="promote">Make it a goal</button>
            <button type="button" class="icon-x" data-g="delete" aria-label="Delete idea ${esc(i.title)}">×</button></li>`).join('')}</ul>` : ''}
        </section>
        </div>
        <div class="goals-list">${goals.map((a) => goalHtml(a, state)).join('') || '<p class="goals-empty">No goals yet. Add one on the left: something big enough to steer by, like a 4-song EP.</p>'}</div>
      </div>`;
    // The CSP blocks inline styles, so bar widths go on through the CSSOM.
    for (const bar of el().querySelectorAll('.aim-bar i')) bar.style.width = `${bar.dataset.pct}%`;
  }

  const aimOf = (node) => (getState().aims || []).find((a) => a.id === Number(node.closest('[data-id]')?.dataset.id));

  function bind() {
    const root = el();
    root.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const input = f.querySelector('input');
      const title = input.value.trim();
      if (!title) return;
      input.value = ''; // cleared first, so the redraw after saving isn't held back for a half-typed box
      if (f.dataset.g === 'addGoal') {
        const target = f.querySelector('input[type=date]').value || null;
        await act(() => api.aims.add({ title, target }));
        toast(`Goal added: ${title}. Break it into cards.`);
        root.querySelector('.aim:last-of-type .aim-add input')?.focus();
      }
      if (f.dataset.g === 'addIdea') await act(() => api.aims.add({ kind: 'idea', title }));
      if (f.dataset.g === 'addCard') {
        const aim = aimOf(f);
        const sectionId = Number(f.querySelector('select').value);
        let id;
        await act(async () => { id = await api.addItem({ title, sectionId, kind: 'task', aimId: aim.id }); });
        toast(`Added ${title} to ${aim.title}`, () => api.deleteItem(id));
        root.querySelector(`[data-testid=goal][data-id="${aim.id}"] .aim-add input`)?.focus();
      }
    });
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-g]');
      if (!b || b.tagName === 'FORM') return;
      if (b.dataset.g === 'open') { openCard(Number(b.closest('[data-id]').dataset.id)); return; }
      const aim = aimOf(b);
      if (!aim) return;
      if (b.dataset.g === 'achieve') {
        act(() => api.aims.update(aim.id, { doneAt: aim.doneAt ? null : Date.now() }));
        if (!aim.doneAt) toast(`Achieved: ${aim.title}`, () => api.aims.update(aim.id, { doneAt: null }));
      }
      if (b.dataset.g === 'promote') {
        act(() => api.aims.update(aim.id, { kind: 'goal' }));
        toast(`${aim.title} is a goal now`, () => api.aims.update(aim.id, { kind: 'idea' }));
      }
      if (b.dataset.g === 'delete') {
        let undo;
        act(async () => { undo = await api.aims.remove(aim.id); });
        toast(`Deleted ${aim.title}`, () => api.aims.restore(undo));
      }
    });
    root.addEventListener('change', (e) => {
      const f = e.target.dataset.af;
      if (!f) return;
      const aim = aimOf(e.target);
      if (aim) act(() => api.aims.update(aim.id, { [f]: e.target.value }));
    });
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.dataset.af === 'title') e.target.blur();
    });
  }

  return { render, bind };
}
