// Phase 4 "Horizon" in the window: the Year tab (life goals and a full-year calendar you can log
// into), Social stats on This week, and the AI weekly review chat inside the weekly review.
// The logic lives in horizon.mjs; app.mjs owns the shared state and calls in.
import {
  goalStatus, sortGoals, STATE_LABEL, yearWeeks, dayIndex, cellLabel, cellLevel,
  PLATFORMS, platformLabel, parseSocialCsv, socialGrowth, reviewContext,
} from './horizon.mjs';
import { lookBack } from './rhythm.mjs';
import { dayKey, daysSince } from './scoring.mjs';
import { fmt, weekOf } from './stats.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (id) => document.getElementById(id);
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const longDate = (day) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
const shortDate = (day) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const GOAL_KINDS = [['metric', 'A measurement'], ['group', 'A group (e.g. 1000 lb club)'], ['project', 'A project']];

/**
 * deps: api, life (createLife's object), getState, toast(msg, undo), act(fn), load(), aiReady(),
 *       cleanErr(e), rhythm (createRhythm's object), notInbox(items)
 */
export function createHorizon(deps) {
  const { api, toast } = deps;
  const life = () => deps.life.data();
  let year = Number(dayKey().slice(0, 4));
  let picked = null;       // day open in the year view
  let goalForm = null;     // null, or the draft of a new goal
  const socialOpen = { add: false };

  async function refresh(el, fn) {
    try { await fn(); } catch (e) { toast(`Couldn't save: ${deps.cleanErr(e)}`); }
    await deps.load();
    if (el) renderYear(el);
  }

  /* ---------- goals ---------- */

  const goalData = () => ({ metrics: life().metrics, entries: life().entries, items: deps.getState().items, steps: deps.getState().steps || [] });
  const goalsWithStatus = () => (life().goals || []).map((goal) => ({ goal, status: goalStatus(goal, goalData()) }));

  function goalsHtml() {
    const list = sortGoals(goalsWithStatus());
    return `<section class="panel goals" data-testid="goals">
      <div class="card-head"><h3>Targets</h3><button type="button" class="btn-sm" data-hz="newGoal">${goalForm ? 'Cancel' : '+ Target'}</button></div>
      ${goalForm ? goalFormHtml() : ''}
      ${list.length ? list.map(({ goal, status }) => `<div class="goal" data-testid="goal" data-id="${goal.id}" data-state="${status.state}">
        <div class="goal-head"><b>${esc(goal.title)}</b><span class="goal-state" data-testid="goal-state">${STATE_LABEL[status.state]}</span></div>
        <div class="goal-bar" role="progressbar" aria-label="${esc(goal.title)} progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(status.pct * 100)}"><i data-pct="${Math.round(status.pct * 100)}"></i><b data-pct="${Math.round(status.expected * 100)}" title="Where you'd be at an even pace"></b></div>
        <p class="goal-text"><span data-testid="goal-text">${esc(status.text)}</span> · ${esc(status.left)} (${esc(shortDate(goal.due))})</p>
        ${status.pace ? `<p class="goal-pace">${esc(status.pace)}</p>` : ''}
        <div class="goal-actions">
          <button type="button" class="chip-btn" data-hz="achieve" aria-pressed="${!!goal.doneAt}">${goal.doneAt ? 'Achieved' : 'Mark achieved'}</button>
          <button type="button" class="icon-btn" data-hz="deleteGoal" aria-label="Delete goal ${esc(goal.title)}">×</button>
        </div></div>`).join('')
        : goalForm ? '' : '<p class="empty-state">A target ties a number to a date: run 500 miles this year, the 1000 lb club by December. Nudge shows whether you\'re on pace. Bigger goals you break into cards live on the Goals page.</p>'}
    </section>`;
  }

  function goalFormHtml() {
    const g = goalForm;
    const ms = life().metrics.filter((m) => !m.archived);
    const groups = [...new Set(ms.map((m) => m.grp).filter(Boolean))];
    const items = deps.notInbox(deps.getState().items).filter((i) => !i.doneAt && i.kind !== 'task' && !i.repeatDays);
    const m = ms.find((x) => x.id === Number(g.metricId));
    return `<form class="goal-form" data-testid="goal-form" autocomplete="off">
      <label class="wide">Goal<input class="field" name="title" maxlength="80" required value="${esc(g.title || '')}" placeholder="e.g. Run 500 miles this year"></label>
      <label>Tracks<select class="field" name="kind" aria-label="Tracks">${GOAL_KINDS.map(([v, l]) => `<option value="${v}"${g.kind === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      ${g.kind === 'metric' ? `<label>Measurement<select class="field" name="metricId" aria-label="Measurement">${ms.map((x) => `<option value="${x.id}"${x.id === Number(g.metricId) ? ' selected' : ''}>${esc(x.name)}</option>`).join('') || '<option value="">Add one on Review first</option>'}</select></label>` : ''}
      ${g.kind === 'group' ? `<label>Group<select class="field" name="grp" aria-label="Group">${groups.map((x) => `<option${x === g.grp ? ' selected' : ''}>${esc(x)}</option>`).join('') || '<option value="">Give measurements a group first</option>'}</select></label>` : ''}
      ${g.kind === 'project' ? `<label>Project<select class="field" name="itemId" aria-label="Project">${items.map((x) => `<option value="${x.id}"${x.id === Number(g.itemId) ? ' selected' : ''}>${esc(x.title)}</option>`).join('')}</select></label>` : ''}
      ${g.kind !== 'project' ? `<label>Target<input class="field" name="target" inputmode="decimal" required value="${esc(g.target ?? '')}" placeholder="${m && m.unit ? esc(m.unit) : 'number'}"></label>` : ''}
      ${g.kind === 'metric' ? `<label>Means<select class="field" name="dir" aria-label="Means"><option value="up"${g.dir !== 'down' ? ' selected' : ''}>Reach it</option><option value="down"${g.dir === 'down' ? ' selected' : ''}>Get down to it</option></select></label>` : ''}
      <label>From<input class="field" type="date" name="starts" value="${esc(g.starts)}"></label>
      <label>By<input class="field" type="date" name="due" required value="${esc(g.due)}"></label>
      <div class="metric-actions"><button class="btn-sm primary">Add goal</button></div>
    </form>`;
  }

  function newGoalDraft() {
    const ms = life().metrics.filter((m) => !m.archived);
    return { title: '', kind: ms.length ? 'metric' : 'project', metricId: ms[0]?.id ?? '', grp: '', itemId: '', target: '', dir: 'up', starts: dayKey(), due: `${year}-12-31` < dayKey() ? `${year + 1}-12-31` : `${year}-12-31` };
  }
  const readForm = (f) => {
    const d = { ...goalForm };
    for (const k of ['title', 'kind', 'metricId', 'grp', 'itemId', 'target', 'dir', 'starts', 'due']) if (f.elements[k]) d[k] = f.elements[k].value;
    return d;
  };

  /* ---------- the year view ---------- */

  function renderYear(el) {
    const data = life();
    const today = dayKey();
    const years = [...new Set([Number(today.slice(0, 4)), ...data.entries.map((e) => Number(e.day.slice(0, 4))), ...data.journal.map((j) => Number(j.week.slice(0, 4)))])].sort((a, b) => b - a);
    const idx = dayIndex(data);
    const journal = new Map(data.journal.map((j) => [j.week, j]));
    const weeks = yearWeeks(year);
    el.innerHTML = `
      <div class="trend-head" data-bento="side"><h2>${year}</h2>
        <select class="field" id="yearPick" aria-label="Year">${years.map((y) => `<option${y === year ? ' selected' : ''}>${y}</option>`).join('')}</select></div>
      ${goalsHtml()}
      ${picked ? dayHtml(picked, idx.get(picked), journal.get(weekOf(picked))) : ''}
      <section class="panel year-grid" data-testid="year-grid" data-bento="side">
        <div class="yg-head"><span></span>${DAYS.map((d) => `<span>${d}</span>`).join('')}<span>Week</span></div>
        ${weeks.map(({ week, days }) => {
          const j = journal.get(week);
          const note = j && (j.milestone || j.events);
          return `<div class="yg-row${week === weekOf(today) ? ' now' : ''}">
            <span class="yg-week">${esc(shortDate(week))}</span>
            ${days.map((d) => {
              const info = idx.get(d);
              const out = d.slice(0, 4) !== String(year) || d > today;
              return `<button type="button" class="yg-day${d === today ? ' today' : ''}${d === picked ? ' on' : ''}" data-day="${d}" data-l="${cellLevel(info)}"${out ? ' data-out' : ''} aria-label="${esc(longDate(d))}${info ? `: ${info.entries.length} logged, ${info.moved.length} moved` : ''}">${esc(cellLabel(info))}</button>`;
            }).join('')}
            <span class="yg-note${j && j.milestone ? ' milestone' : ''}" title="${esc(note || '')}">${esc(note ? String(note).split('\n')[0] : '')}</span>
          </div>`;
        }).join('')}
      </section>`;
    for (const i of el.querySelectorAll('[data-pct]')) i.style.setProperty('--pct', `${i.dataset.pct}%`);
    el.querySelector('#yearPick').onchange = (e) => { year = Number(e.target.value); picked = null; renderYear(el); };
  }

  /** The day editor: what was logged and what moved, a quick log, and the week's journal. */
  function dayHtml(day, info, j) {
    const ms = life().metrics.filter((m) => !m.archived);
    return `<section class="panel year-day" data-testid="year-day" data-day="${day}">
      <div class="card-head"><h3>${esc(longDate(day))}</h3><button type="button" class="icon-btn" data-hz="closeDay" aria-label="Close day">×</button></div>
      ${info && info.entries.length ? `<div class="chips">${info.entries.map((e) => `<span class="chip-e">${esc(e.name)} ${fmt(e.value)}${e.unit ? ` ${esc(e.unit)}` : ''}<button type="button" data-hz-del="${e.id}" aria-label="Remove ${esc(e.name)} ${fmt(e.value)}">×</button></span>`).join('')}</div>` : '<p class="hint">Nothing logged.</p>'}
      ${info && info.moved.length ? `<p class="hint">Moved: ${info.moved.map(esc).join(', ')}</p>` : ''}
      ${ms.length ? `<form class="log-row yd-log" data-hz-log="${day}">
        <select class="field" name="metric" aria-label="Measurement">${ms.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select>
        <input class="field" name="value" inputmode="decimal" aria-label="Value" placeholder="value">
        <button class="btn-sm primary">Log</button></form>` : ''}
      <label class="yd-label" for="ydEvents">Week of ${esc(shortDate(weekOf(day)))}: what happened</label>
      <textarea class="field" id="ydEvents" data-hz-journal="events" rows="2">${esc(j ? j.events : '')}</textarea>
      <label class="yd-label" for="ydMilestone">Milestone</label>
      <input class="field" id="ydMilestone" data-hz-journal="milestone" value="${esc(j ? j.milestone : '')}">
    </section>`;
  }

  // One set of listeners for the Year tab (it's redrawn often).
  const yearEl = $('view-year');
  yearEl.addEventListener('click', (e) => {
    const day = e.target.closest('.yg-day');
    if (day) { picked = picked === day.dataset.day ? null : day.dataset.day; renderYear(yearEl); if (picked) yearEl.querySelector('[data-testid=year-day]')?.scrollIntoView({ block: 'nearest' }); return; }
    const hz = e.target.closest('[data-hz]');
    const del = e.target.closest('[data-hz-del]');
    if (del) { refresh(yearEl, () => api.deleteEntry(Number(del.dataset.hzDel))); return; }
    if (!hz) return;
    const g = hz.closest('[data-testid=goal]');
    const goal = g && (life().goals || []).find((x) => x.id === Number(g.dataset.id));
    if (hz.dataset.hz === 'newGoal') { goalForm = goalForm ? null : newGoalDraft(); renderYear(yearEl); yearEl.querySelector('.goal-form input')?.focus(); }
    if (hz.dataset.hz === 'closeDay') { picked = null; renderYear(yearEl); }
    if (hz.dataset.hz === 'achieve' && goal) refresh(yearEl, () => api.goals.achieve(goal.id, !goal.doneAt));
    if (hz.dataset.hz === 'deleteGoal' && goal) {
      refresh(yearEl, () => api.goals.remove(goal.id));
      toast(`Deleted ${goal.title}`, () => api.goals.add(goal));
    }
  });
  yearEl.addEventListener('change', (e) => {
    const f = e.target.closest('.goal-form');
    if (f && ['kind', 'metricId'].includes(e.target.name)) { goalForm = readForm(f); renderYear(yearEl); return; }
    if (f) { goalForm = readForm(f); return; }
    const k = e.target.dataset.hzJournal;
    if (k && picked) refresh(yearEl, () => api.setJournal(weekOf(picked), { [k]: e.target.value }));
  });
  // Keep the goal draft as it's typed, so a background refresh never wipes it.
  yearEl.addEventListener('input', (e) => { const f = e.target.closest('.goal-form'); if (f) goalForm = readForm(f); });
  yearEl.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    if (f.classList.contains('goal-form')) {
      const draft = readForm(f);
      refresh(yearEl, async () => { await api.goals.add(draft); goalForm = null; toast(`Goal set: ${draft.title}`); });
      return;
    }
    if (f.dataset.hzLog) {
      const value = parseFloat(String(f.value.value).replace(',', '.'));
      if (!Number.isFinite(value)) { f.value.focus(); return; }
      refresh(yearEl, () => api.logEntry(Number(f.metric.value), value, f.dataset.hzLog));
    }
  });

  /* ---------- social stats, on This week ---------- */

  function socialHtml() {
    const ms = life().metrics.filter((m) => m.social && !m.archived);
    return `<section class="panel social" data-testid="social">
      <div class="card-head"><h3>Social</h3><button type="button" class="btn-sm" data-hz="addSocial">${socialOpen.add ? 'Cancel' : '+ Account'}</button></div>
      ${socialOpen.add ? `<form class="social-add" data-hz-form="addSocial" autocomplete="off">
        <select class="field" name="platform" aria-label="Platform">${PLATFORMS.map(([v, l]) => `<option value="${v}"${socialOpen.platform === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <input class="field" name="name" maxlength="40" aria-label="What to track" placeholder="e.g. Instagram followers" required value="${esc(socialOpen.name || '')}">
        <button class="btn-sm primary">Add</button></form>` : ''}
      ${ms.map((m) => {
        const g = socialGrowth(m.id, life().entries);
        return `<div class="social-row" data-testid="social-row" data-id="${m.id}">
          <span class="sr-name"><b>${esc(m.name)}</b><small>${esc(platformLabel(m.social))}</small></span>
          <span class="sr-val">${g ? fmt(g.now, 0) : '–'}${g && g.change != null ? `<small class="${g.change >= 0 ? 'up' : 'down'}">${g.change >= 0 ? '+' : ''}${fmt(g.change, 0)} in 30 days</small>` : ''}</span>
          <form class="sr-log" data-hz-social="${m.id}"><input class="field" name="value" inputmode="numeric" aria-label="Today's number for ${esc(m.name)}" placeholder="today"><button class="btn-sm primary">Log</button></form>
          <label class="btn-sm sr-import">Import CSV<input type="file" accept=".csv,text/csv,text/plain" data-hz-csv="${m.id}" aria-label="Import a CSV for ${esc(m.name)}"></label>
        </div>`;
      }).join('') || (socialOpen.add ? '' : '<p class="empty-state">Follow your numbers here: followers, subscribers, monthly listeners. Log them now and then, or import a CSV export (a date column and a number column). They show on Progress and can be goals.</p>')}
    </section>`;
  }
  const weekEl = $('view-week');
  const rerenderWeek = async (fn) => {
    try { await fn(); } catch (e) { toast(`Couldn't save: ${deps.cleanErr(e)}`); }
    await deps.load();
  };
  weekEl.addEventListener('click', (e) => {
    if (e.target.closest('[data-hz=addSocial]')) { socialOpen.add = !socialOpen.add; socialOpen.name = ''; socialOpen.platform = ''; deps.life.renderWeek(weekEl); weekEl.querySelector('.social-add input')?.focus(); }
  });
  // A background refresh redraws This week; keep what's typed in the add form.
  const keepDraft = (e) => {
    const f = e.target.closest('[data-hz-form=addSocial]');
    if (f) { socialOpen.name = f.elements.name.value; socialOpen.platform = f.elements.platform.value; }
  };
  weekEl.addEventListener('input', keepDraft);
  weekEl.addEventListener('change', keepDraft);
  weekEl.addEventListener('submit', (e) => {
    const f = e.target;
    if (f.dataset.hzForm === 'addSocial') {
      const name = f.elements.name.value, platform = f.elements.platform.value;
      socialOpen.add = false; socialOpen.name = ''; socialOpen.platform = '';
      rerenderWeek(() => api.addSocial(platform, name));
    }
    if (f.dataset.hzSocial) {
      const v = Number(String(f.elements.value.value).replace(/[ ,_]/g, ''));
      if (!Number.isFinite(v) || f.elements.value.value.trim() === '') { f.elements.value.focus(); return; }
      rerenderWeek(() => api.logEntry(Number(f.dataset.hzSocial), v, dayKey()));
    }
  });
  weekEl.addEventListener('change', async (e) => {
    const input = e.target.closest('[data-hz-csv]');
    if (!input || !input.files || !input.files[0]) return;
    const text = await input.files[0].text();
    const { rows, skipped } = parseSocialCsv(text);
    if (!rows.length) { toast("Couldn't find dates and numbers in that file."); return; }
    let n = 0;
    await rerenderWeek(async () => { n = await api.importSocial(Number(input.dataset.hzCsv), rows); });
    toast(`Imported ${n} day${n === 1 ? '' : 's'}${skipped ? ` (skipped ${skipped} line${skipped === 1 ? '' : 's'})` : ''}.`);
  });

  /* ---------- the AI weekly review ---------- */

  let chat = null; // { history: [{role, content}], loading, error, last: { message, picks } }

  function reviewHtml() {
    if (!deps.aiReady()) return '';
    if (!chat) return '<p><button type="button" class="chip-btn" data-hz="aiReview">Talk it through with AI</button> <span class="rv-note">Claude reads your week and suggests up to three.</span></p>';
    const names = new Map(deps.rhythm.reviewCandidates().map((i) => [i.id, i.title]));
    const turns = chat.history.slice(1);
    return `<div class="ai-review" data-testid="ai-review">
      ${turns.map((t) => `<p class="ar-${t.role === 'assistant' ? 'ai' : 'you'}">${esc(t.role === 'assistant' ? JSON.parse(t.content).message : t.content)}</p>`).join('')}
      ${chat.loading ? '<p class="ai-wait">Reading your week…</p>' : ''}
      ${chat.error ? `<p class="ai-err">${esc(chat.error)}</p>` : ''}
      ${chat.last && chat.last.picks.length ? `<div class="ar-picks"><span>Suggested:</span>${chat.last.picks.map((p) => `<span class="chip">${esc(names.get(p.id) || '')}</span>`).join('')}
        <button type="button" class="btn-sm primary" data-hz="usePicks">Use these</button></div>` : ''}
      ${!chat.loading && turns.length < 12 ? `<div class="step-inline ar-reply"><input maxlength="400" data-hz-reply aria-label="Reply to the AI" placeholder="e.g. Work is slammed, keep it to music"><button type="button" class="btn-sm" data-hz="aiSend">Send</button></div>` : ''}
    </div>`;
  }

  function context() {
    const s = deps.getState();
    const listed = deps.notInbox(s.items);
    const back = lookBack({ items: listed, sections: s.sections, sessions: s.sessions, now: Date.now() });
    const names = Object.fromEntries(s.sections.map((x) => [x.id, x.name]));
    const candidates = deps.rhythm.reviewCandidates().map((i) => ({ id: i.id, title: i.title, section: names[i.sectionId] || '', idle: daysSince(i.lastTouched), step: i.nextStep || '' }));
    const goals = sortGoals(goalsWithStatus()).filter((g) => g.status.state !== 'achieved' && g.status.state !== 'missed')
      .map(({ goal, status }) => ({ title: goal.title, state: status.state, text: status.text, left: status.left }));
    const j = (life().journal || []).find((x) => x.week === weekOf(dayKey()));
    const stuck = listed.filter((i) => i.skips14 >= 3).map((i) => i.title);
    return { text: reviewContext({ back, candidates, goals, journalLine: j ? j.events.split('\n')[0] : '', stuck }), ids: candidates.map((c) => c.id) };
  }

  async function ask(reply) {
    if (!chat) await deps.life.load(); // goals and the journal, when the Year/Week tabs haven't loaded them yet
    const ctx = context();
    if (!chat) chat = { history: [{ role: 'user', content: ctx.text }], loading: false, error: null, last: null };
    if (reply) chat.history.push({ role: 'user', content: reply });
    chat.loading = true; chat.error = null;
    deps.rhythm.renderReview();
    try {
      const res = await api.ai.review({ context: chat.history[0].content, history: chat.history.slice(1), ids: ctx.ids });
      chat.history.push({ role: 'assistant', content: JSON.stringify(res) });
      chat.last = res;
    } catch (e) {
      chat.error = deps.cleanErr(e);
      if (reply) chat.history.pop();
    }
    chat.loading = false;
    deps.rhythm.renderReview();
    $('reviewBody').querySelector('[data-hz-reply]')?.focus();
  }

  const reviewBody = $('reviewBody');
  reviewBody.addEventListener('click', (e) => {
    const b = e.target.closest('[data-hz]');
    if (!b) return;
    if (b.dataset.hz === 'aiReview') ask();
    if (b.dataset.hz === 'aiSend') { const v = reviewBody.querySelector('[data-hz-reply]').value.trim(); if (v) ask(v); }
    if (b.dataset.hz === 'usePicks' && chat?.last) { deps.rhythm.applyPicks(chat.last.picks); toast('Picked. Change anything before you start the week.'); }
  });
  reviewBody.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('[data-hz-reply]')) { e.preventDefault(); const v = e.target.value.trim(); if (v) ask(v); }
  });

  return {
    renderYear: () => renderYear(yearEl),
    socialHtml,
    reviewHtml,
    resetReview() { chat = null; },
  };
}
