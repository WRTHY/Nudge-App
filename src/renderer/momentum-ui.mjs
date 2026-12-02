// Phase 3 "Momentum" in the window: steps and progress bars on projects, celebrations, badges and
// themes, the playlist for dull tasks, the evening AI check-in, insights on Trends, and the daily
// variety. The logic lives in momentum.mjs; app.mjs owns the shared state and calls in from render().
import {
  momentumSettings, progress, badges, themes, newlyEarned, unlockLine, burst, CELEBRATE, insights, novelty,
  wantsCheckIn, isPlaylistUrl,
} from './momentum.mjs';
import { rhythmSettings, isAfter, lastFelt } from './rhythm.mjs';
import { streakInfo } from './pulse.mjs';
import { dayKey } from './scoring.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (id) => document.getElementById(id);
const CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * deps: api, getState, getSettings, setSetting(key, value), act(fn), load(), render(), toast(msg, undo),
 *       notInbox(items), aiReady(), cleanErr(e)
 */
export function createMomentum(deps) {
  const { api, act, toast } = deps;
  const state = () => deps.getState();
  const settings = () => momentumSettings(deps.getSettings());
  const steps = () => state().steps || [];

  /* ---------- steps and milestones ---------- */

  const progressOf = (item) => progress(steps(), item.id);

  /** The thin bar on a project row: how many steps are done. */
  function rowProgressHtml(item) {
    const p = progressOf(item);
    if (!p) return '';
    return `<span class="row-progress" data-testid="item-progress" title="${p.done} of ${p.total} steps done">
      <span class="bar" role="progressbar" aria-label="Steps done" aria-valuemin="0" aria-valuemax="${p.total}" aria-valuenow="${p.done}"><i data-pct="${p.pct}"></i></span>
      <span class="count">${p.done}/${p.total}</span></span>`;
  }

  /** On Up next: the bar, and the next milestone to aim for. */
  function upNextProgressHtml(item) {
    const p = progressOf(item);
    if (!p) return '';
    return `<div class="next-progress" data-testid="up-next-progress">
      <span class="bar" role="progressbar" aria-label="Steps done" aria-valuemin="0" aria-valuemax="${p.total}" aria-valuenow="${p.done}"><i data-pct="${p.pct}"></i></span>
      <span class="np-text">${p.done} of ${p.total} steps${p.milestone ? ` · next milestone: <b>${esc(p.milestone.title)}</b>` : p.done === p.total ? ' · all done' : ''}</span></div>`;
  }

  /** The open step that matches the item's "start with" step, so Up next can tick it off. */
  const currentStep = (item) => steps().find((s) => s.itemId === item.id && s.doneAt == null && s.title === item.nextStep) || null;

  /** In a project's edit panel: its steps and milestones. */
  function stepsEditHtml(item) {
    const own = steps().filter((s) => s.itemId === item.id);
    return `<div class="steps-edit" data-testid="steps" data-item="${item.id}">
      <div class="steps-head"><b>Steps</b><span>${own.length ? `${own.filter((s) => s.doneAt != null).length} of ${own.length} done` : 'Break it into small steps. Mark the big moments as milestones.'}</span></div>
      ${own.map((s) => `<div class="step-row${s.doneAt != null ? ' done' : ''}${s.milestone ? ' milestone' : ''}" data-testid="step-row" data-step="${s.id}">
        <button type="button" class="check${s.doneAt != null ? ' on' : ''}" data-st="toggle" aria-label="${s.doneAt != null ? 'Undo' : 'Done'}: ${esc(s.title)}">${CHECK}</button>
        <span class="st-title">${esc(s.title)}</span>
        <button type="button" class="st-mile" data-st="milestone" aria-pressed="${!!s.milestone}" title="${s.milestone ? 'Milestone. Click to make it a normal step.' : 'Make it a milestone'}" aria-label="Milestone: ${esc(s.title)}">★</button>
        <button type="button" class="icon-btn" data-st="remove" aria-label="Remove step ${esc(s.title)}">×</button>
      </div>`).join('')}
      <form class="step-add" data-st-add="${item.id}">
        <input maxlength="140" aria-label="New step" placeholder="Add a step, e.g. Rough mix of the chorus">
        <label class="st-mile-pick"><input type="checkbox" aria-label="New step is a milestone"> Milestone</label>
        <button class="btn-sm primary">Add</button>
      </form>
    </div>`;
  }

  async function toggleStep(stepId, done, anchor) {
    try {
      const res = await api.steps.toggle(stepId, done);
      await deps.load();
      if (!res.done) return;
      if (res.milestone) {
        celebrate('milestone', anchor);
        toast(`Milestone: ${res.title}. It's in this week's journal.`);
      } else {
        celebrate('step', anchor);
        toast(res.left ? `Step done. ${res.left} to go on ${res.itemTitle}.` : `Every step of ${res.itemTitle} is done.`, () => api.steps.toggle(stepId, false));
      }
    } catch (e) { toast(`Couldn't save: ${deps.cleanErr(e)}`); }
  }

  // Steps live inside the project's edit panel, in #sections.
  $('sections').addEventListener('click', (e) => {
    const b = e.target.closest('[data-st]');
    if (!b) return;
    const row = b.closest('[data-step]');
    const st = row && steps().find((s) => s.id === Number(row.dataset.step));
    if (!st) return;
    if (b.dataset.st === 'toggle') toggleStep(st.id, st.doneAt == null, b);
    if (b.dataset.st === 'milestone') act(() => api.steps.update(st.id, { milestone: !st.milestone }));
    if (b.dataset.st === 'remove') {
      act(() => api.steps.remove(st.id));
      toast(`Removed ${st.title}`, () => api.steps.add(st.itemId, st.title, !!st.milestone));
    }
  });
  $('sections').addEventListener('submit', (e) => {
    const f = e.target.closest('[data-st-add]');
    if (!f) return;
    e.preventDefault();
    const title = f.querySelector('input:not([type])').value.trim();
    if (!title) return;
    const milestone = f.querySelector('input[type=checkbox]').checked;
    act(() => api.steps.add(Number(f.dataset.stAdd), title, milestone)).then(() => {
      document.querySelector(`[data-st-add="${f.dataset.stAdd}"] input:not([type])`)?.focus();
    });
  });

  /* ---------- celebrations ---------- */

  let seed = 1;
  /** A short burst of colour from an element (or the middle of the window). No sound, ever. */
  function celebrate(kind, anchor = null) {
    if (!settings().celebrations) return;
    const layer = $('confetti');
    const r = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
    const x = r && r.width ? r.left + r.width / 2 : innerWidth / 2;
    const y = r && r.height ? r.top + r.height / 2 : innerHeight / 3;
    const box = document.createElement('div');
    box.className = `burst burst-${kind}`;
    box.dataset.testid = 'celebration';
    box.style.setProperty('--x', `${Math.round(x)}px`);
    box.style.setProperty('--y', `${Math.round(y)}px`);
    if (!reducedMotion()) {
      for (const p of burst(CELEBRATE[kind] || 12, seed++)) {
        const i = document.createElement('i');
        i.style.setProperty('--a', `${p.angle}deg`);
        i.style.setProperty('--d', `${p.dist * (kind === 'milestone' ? 1.6 : 1)}px`);
        i.style.setProperty('--s', `${p.size}px`);
        i.style.setProperty('--t', `${p.delay}ms`);
        i.dataset.h = String(p.hue);
        box.appendChild(i);
      }
    }
    layer.appendChild(box);
    setTimeout(() => box.remove(), 1300);
  }

  /* ---------- badges and themes ---------- */

  const sent = new Set(); // keys already sent to be recorded, so a quick re-render doesn't repeat them
  function badgeList() {
    const s = state();
    return badges({ totals: s.momentum?.totals || {}, streak: streakInfo(deps.notInbox(s.items)).days });
  }
  const unlockedKeys = () => (state().momentum?.unlocks || []).map((u) => u.key);

  /** After each load: record newly earned badges and say so once. */
  async function checkBadges() {
    const fresh = newlyEarned(badgeList(), state().momentum?.unlocks || []).filter((b) => !sent.has(b.key));
    if (!fresh.length) return;
    fresh.forEach((b) => sent.add(b.key));
    const keys = await api.unlock(fresh.map((b) => b.key)).catch(() => []);
    if (!keys.length) return;
    state().momentum.unlocks.push(...keys.map((key) => ({ key, at: Date.now() })));
    if (!settings().celebrations) return;
    const el = $('unlock');
    el.textContent = unlockLine(keys);
    el.hidden = false;
    celebrate('badge', el);
    clearTimeout(checkBadges.timer);
    checkBadges.timer = setTimeout(() => { el.hidden = true; }, 6000);
    renderPanel();
  }
  $('unlock').onclick = () => { $('unlock').hidden = true; openPanel(); };

  /** The colour theme and the day's texture go on <html> and <body>. */
  function applyLook() {
    const s = settings();
    const unlocked = themes(unlockedKeys()).find((t) => t.key === s.accent)?.unlocked;
    document.documentElement.dataset.accent = unlocked ? s.accent : 'violet';
    document.body.dataset.pattern = look().pattern;
  }
  const look = () => novelty(dayKey(), settings().novelty);

  function openPanel() {
    $('menu').hidden = true;
    $('momentumPanel').hidden = false;
    renderPanel();
  }

  function renderPanel() {
    if ($('momentumPanel').hidden) return;
    const s = settings();
    const list = badgeList();
    const th = themes(unlockedKeys());
    const earned = list.filter((b) => b.earned).length;
    $('momentumBody').innerHTML = `
      <h3 class="rs-h">Theme</h3>
      <div class="theme-picks" role="radiogroup" aria-label="Colour theme">${th.map((t) => `<button type="button" class="theme-pick" data-accent="${t.key}" data-testid="theme-pick" aria-pressed="${s.accent === t.key}"${t.unlocked ? '' : ' disabled'} title="${t.unlocked ? t.label : `Unlock with the ${esc(t.needs)} badge`}"><i></i><span>${t.label}</span>${t.unlocked ? '' : `<small>${esc(t.needs)}</small>`}</button>`).join('')}</div>
      <h3 class="rs-h">Badges <span class="muted">${earned} of ${list.length}</span></h3>
      <div class="badge-grid">${list.map((b) => `<div class="badge${b.earned ? ' earned' : ''}" data-testid="badge" data-key="${b.key}" aria-label="${esc(b.label)}${b.earned ? ', earned' : `, ${b.have} of ${b.need}`}">
        <b>${esc(b.label)}</b><span>${esc(b.desc)}</span>
        ${b.earned ? '<em>Earned</em>' : `<span class="bar"><i data-pct="${Math.round((b.have / b.need) * 100)}"></i></span><small>${b.have} of ${b.need}</small>`}</div>`).join('')}</div>
      <h3 class="rs-h">Music for dull tasks</h3>
      <p class="panel-sub">Paste a playlist link (Spotify, Apple Music, YouTube). It opens when you start a project marked "Play my playlist", and a project you call boring gets marked for you.</p>
      <form class="rs-inline" id="playlistForm" autocomplete="off">
        <input id="playlistUrl" value="${esc(s.playlist)}" placeholder="https://open.spotify.com/playlist/…" aria-label="Playlist link" spellcheck="false">
        <button class="btn-sm primary">Save</button>
        ${s.playlist ? '<button type="button" class="btn-sm" id="playlistTest">Play</button>' : ''}
      </form>
      <h3 class="rs-h">Extras</h3>
      <div class="rs-grid">
        <label for="mxCelebrate">Celebrations</label><span class="rs-inline"><input id="mxCelebrate" type="checkbox"${s.celebrations ? ' checked' : ''}><span class="muted">A short burst when something moves</span></span>
        <label for="mxLearn">Learn from my history</label><span class="rs-inline"><input id="mxLearn" type="checkbox"${s.learning ? ' checked' : ''}><span class="muted">Suggest what usually moves at this time of day</span></span>
        <label for="mxCheckIn">Evening check-in</label><span class="rs-inline"><input id="mxCheckIn" type="checkbox"${s.checkIn ? ' checked' : ''}><span class="muted">${deps.aiReady() ? 'A line from the AI as an evening session starts and ends' : 'Needs the AI helper (⋯ → AI helper)'}</span></span>
        <label for="mxNovelty">Daily variety</label><span class="rs-inline"><input id="mxNovelty" type="checkbox"${s.novelty ? ' checked' : ''}><span class="muted">New wording and textures from day to day</span></span>
      </div>`;
    for (const i of $('momentumBody').querySelectorAll('[data-pct]')) i.style.setProperty('--pct', `${i.dataset.pct}%`);
  }

  const saveSetting = async (key, value) => {
    try { await deps.setSetting(key, value); applyLook(); deps.render(); } catch (err) { toast(`Couldn't save: ${deps.cleanErr(err)}`); }
    renderPanel();
  };
  $('momentumBody').addEventListener('click', (e) => {
    const t = e.target.closest('[data-accent]');
    if (t && !t.disabled) saveSetting('accent', t.dataset.accent);
    if (e.target.closest('#playlistTest')) api.openPlaylist();
  });
  $('momentumBody').addEventListener('change', (e) => {
    const map = { mxCelebrate: 'celebrations', mxLearn: 'learning', mxCheckIn: 'checkIn', mxNovelty: 'novelty' };
    if (map[e.target.id]) saveSetting(map[e.target.id], e.target.checked);
  });
  $('momentumBody').addEventListener('submit', (e) => {
    if (e.target.id !== 'playlistForm') return;
    e.preventDefault();
    const v = $('playlistUrl').value.trim();
    if (v && !isPlaylistUrl(v)) { toast('That link needs to start with https:// (or spotify:).'); return; }
    saveSetting('playlist', v).then(() => toast(v ? 'Playlist saved.' : 'Playlist removed.'));
  });
  $('momentumClose').onclick = () => { $('momentumPanel').hidden = true; };

  /* ---------- the evening check-in ---------- */

  let checkin = null; // { itemId, start: {loading|message|error}, intent, end: {...} }

  const isEvening = () => isAfter(rhythmSettings(deps.getSettings()).projectTime);

  /** A session just started: if it's evening and the AI is on, ask for a send-off line. */
  async function beginCheckIn(item, minutes) {
    checkin = null;
    if (!wantsCheckIn({ settings: deps.getSettings(), hasKey: deps.aiReady(), evening: isEvening() })) return;
    const s = state();
    const sec = s.sections.find((x) => x.id === item.sectionId);
    const ctx = { phase: 'start', title: item.title, section: sec ? sec.name : '', step: item.nextStep || '', energy: s.energy, minutes, felt: lastFelt(item, s.sessions, s.items) || '' };
    checkin = { itemId: item.id, ctx, start: { loading: true }, intent: '', end: null };
    deps.render();
    try { checkin.start = await api.ai.checkIn(ctx); } catch (e) { checkin.start = { error: deps.cleanErr(e) }; }
    if (checkin && checkin.itemId === item.id) deps.render();
  }

  /** On the focus card: the AI's line and "what do you want done by the bell?" */
  function focusCheckInHtml(itemId) {
    if (!checkin || checkin.itemId !== itemId) return '';
    const st = checkin.start;
    const line = st.loading ? '<span class="ai-wait">Checking in…</span>' : st.error ? `<span class="ai-err">${esc(st.error)}</span>` : `<p class="ci-line">${esc(st.message)}</p>`;
    return `<div class="checkin" data-testid="check-in">${line}
      ${checkin.intent
        ? `<p class="ci-intent">Your aim: <q>${esc(checkin.intent)}</q></p>`
        : `<form class="step-inline ci-form"><input maxlength="140" aria-label="What do you want done when the timer goes?" placeholder="What do you want done when the timer goes?"><button class="btn-sm primary">Set</button></form>`}</div>`;
  }
  function wireFocusCheckIn(el) {
    const inp = el.querySelector('.ci-form input');
    if (inp && checkin) {
      // A re-render (the AI's line arriving) keeps what you've typed.
      if (checkin.draft) { inp.value = checkin.draft; inp.focus(); }
      inp.oninput = () => { checkin.draft = inp.value; };
    }
    el.querySelector('.ci-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = e.target.querySelector('input').value.trim();
      if (!v || !checkin) return;
      checkin.intent = v;
      api.setIntent(v).catch(() => {});
      deps.render();
    });
  }

  /** The session ended: ask for a closing line and a step for next time. */
  async function endCheckIn(itemId, worked) {
    if (!checkin || checkin.itemId !== itemId || checkin.end) return;
    checkin.end = { loading: true };
    deps.render();
    try { checkin.end = await api.ai.checkIn({ ...checkin.ctx, phase: 'end', worked, intent: checkin.intent }); } catch (e) { checkin.end = { error: deps.cleanErr(e) }; }
    deps.render();
  }
  /** On the "Nice, that counts" card. */
  function afterCheckInHtml(itemId) {
    if (!checkin || checkin.itemId !== itemId || !checkin.end) return '';
    const st = checkin.end;
    if (st.loading) return '<div class="checkin" data-testid="check-in"><span class="ai-wait">Checking in…</span></div>';
    if (st.error) return `<div class="checkin" data-testid="check-in"><span class="ai-err">${esc(st.error)}</span></div>`;
    return `<div class="checkin" data-testid="check-in"><p class="ci-line">${esc(st.message)}</p>
      ${st.step ? `<button type="button" class="chip-btn" data-ci-step="${esc(st.step)}">Use: ${esc(st.step)}</button>` : ''}</div>`;
  }
  function wireAfterCheckIn(el, input) {
    el.querySelector('[data-ci-step]')?.addEventListener('click', (e) => { input.value = e.currentTarget.dataset.ciStep; input.focus(); });
  }
  const clearCheckIn = () => { checkin = null; };

  /* ---------- insights, for Trends ---------- */

  function insightsHtml() {
    const s = state();
    const list = insights({ momentum: s.momentum, sessions: s.sessions, sections: s.sections });
    return `<section class="panel insights" data-testid="insights"><h3>Insights</h3>
      ${list.length ? `<ul>${list.map((x) => `<li data-testid="insight">${esc(x.text)}</li>`).join('')}</ul>` : '<p class="empty-state">A couple of weeks of use and patterns show up here, like when each section usually moves.</p>'}</section>`;
  }

  /** Bars are sized through the CSSOM: the page's CSP doesn't allow inline style attributes. */
  function sizeBars(root = document) {
    for (const i of root.querySelectorAll('.row-progress i[data-pct], .next-progress i[data-pct]')) i.style.setProperty('--pct', `${i.dataset.pct}%`);
  }

  return {
    rowProgressHtml, upNextProgressHtml, stepsEditHtml, currentStep, toggleStep, sizeBars,
    celebrate, checkBadges, applyLook, look, openPanel,
    beginCheckIn, focusCheckInHtml, wireFocusCheckIn, endCheckIn, afterCheckInHtml, wireAfterCheckIn, clearCheckIn,
    insightsHtml,
    closeAll() { $('momentumPanel').hidden = true; },
  };
}
