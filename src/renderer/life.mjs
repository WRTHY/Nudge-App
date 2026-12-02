// "This week" and "Trends" views: measurements, the weekly journal, and long-term trends.

import { dayKey, isRecurring, routineStatus, repeatLabel } from './scoring.mjs';
import {
  weekOf, addDays, weeksOfYear, weeklySeries, yearSummary, sameDayLastYear, pctChange,
  groups, goalProgress, sectionWeeks, lastWeeks, fmt,
} from './stats.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const KIND_LABEL = { sum: 'Adds up over the week', latest: 'Latest value counts', best: 'Personal best' };

// The page's security policy blocks inline style attributes, so bar widths are set from data-w.
function applyWidths(el) {
  el.querySelectorAll('[data-w]').forEach((i) => { i.style.width = `${i.dataset.w}%`; });
}

const shortDate = (day) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export function createLife({ api, getProjects, toast, trendsExtra = () => '', weekExtra = () => '' }) {
  let data = { metrics: [], entries: [], journal: [], touchDays: [] };
  let week = weekOf(dayKey());
  let year = Number(dayKey().slice(0, 4));
  let editing = null; // metric id being edited, or 'new'

  async function load() { data = await api.lifeSnapshot(); }
  const live = () => data.metrics.filter((m) => !m.archived);

  async function run(fn, el, render) {
    try { await fn(); } catch (e) { toast(`Couldn't save: ${e.message || e}`); }
    await load();
    render(el);
  }

  /* ------------------------------ this week ------------------------------ */

  function renderWeek(el) {
    const today = dayKey();
    const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
    const isThisWeek = week === weekOf(today);
    const j = data.journal.find((x) => x.week === week) || { events: '', milestone: '' };
    const items = getProjects().items.filter((i) => !i.doneAt);

    const metricHtml = live().filter((m) => !m.social).map((m) => {
      const es = data.entries.filter((e) => e.metricId === m.id && days.includes(e.day));
      const [cur] = weeklySeries(m, es, [week]).map((x) => x.value);
      let val = '', of = '', progress = null;
      if (m.kind === 'sum') {
        val = `${fmt(cur ?? 0)} ${esc(m.unit)}`;
        if (m.goal != null) { of = `of ${fmt(m.goal)} this week`; progress = goalProgress(cur ?? 0, m.goal); }
      } else if (m.kind === 'latest') {
        const last = [...data.entries].reverse().find((e) => e.metricId === m.id && e.day <= days[6]);
        val = last ? `${fmt(last.value)} ${esc(m.unit)}` : '–';
        if (m.goal != null) of = `goal ${fmt(m.goal)}`;
      } else {
        const s = yearSummary(m, data.entries, days[6].slice(0, 4), days[6]);
        val = cur != null ? `${fmt(cur)} ${esc(m.unit)}` : '–';
        of = s ? `year best ${fmt(s.best)}` : '';
      }
      const linked = m.itemId && items.find((i) => i.id === m.itemId);
      const defaultDay = isThisWeek ? today : days[0];
      const chips = es.map((e) => `<span class="chip-e" title="${esc(e.note || '')}">${DAYS[days.indexOf(e.day)]} ${fmt(e.value)}<button data-del-entry="${e.id}" aria-label="Remove">×</button></span>`).join('');
      if (editing === m.id) return metricForm(m, items);
      return `<div class="metric" data-testid="metric" data-metric="${m.id}">
        <div class="metric-head"><b>${esc(m.name)}</b><span class="val">${val}</span><span class="of">${esc(of)}</span>
          <button class="icon-btn" data-edit-metric="${m.id}" title="Edit" aria-label="Edit ${esc(m.name)}"><svg viewBox="0 0 24 24"><path d="M4 17.5V20h2.5L17 9.5 14.5 7zM19.7 6.8a1 1 0 0 0 0-1.4l-1.1-1.1a1 1 0 0 0-1.4 0l-1 1 2.5 2.5z"/></svg></button></div>
        ${progress != null ? `<div class="bar${progress >= 1 ? ' done' : ''}"><i data-w="${Math.round(progress * 100)}"></i></div>` : ''}
        <form class="log-row" data-log="${m.id}">
          <input class="field" name="value" inputmode="decimal" placeholder="${esc(m.unit || 'value')}" aria-label="Value for ${esc(m.name)}">
          <select class="field" name="day" aria-label="Day">${days.map((d, i) => `<option value="${d}"${d === defaultDay ? ' selected' : ''}>${DAYS[i]} ${shortDate(d)}</option>`).join('')}</select>
          <button class="btn-sm primary">Log</button>
        </form>
        ${chips ? `<div class="chips">${chips}</div>` : ''}
        ${linked ? `<div class="link-note">Counts as working on ${esc(linked.title)}</div>` : ''}
      </div>`;
    }).join('');

    el.innerHTML = `
      <div class="week-nav">
        <button class="icon-btn" data-week="-1" aria-label="Previous week"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>
        <h2>${isThisWeek ? 'This week' : `Week of ${shortDate(week)}`}<span class="range"> · ${shortDate(days[0])} – ${shortDate(days[6])}</span></h2>
        <button class="icon-btn" data-week="1" aria-label="Next week"${isThisWeek ? ' disabled' : ''}><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>
      </div>
      <section class="panel">
        <div class="card-head"><h3>Measurements</h3><button class="btn-sm" data-add-metric>+ Add</button></div>
        ${editing === 'new' ? metricForm(null, items) : ''}
        ${metricHtml || (editing === 'new' ? '' : '<p class="empty-state">Track anything with a number: miles run, weight, lifts, hours practised. Add one, or import your Year Calendar from Settings → Data.</p>')}
      </section>
      ${weekExtra(week)}
      <section class="panel journal" data-testid="journal">
        <h3>Journal</h3>
        <label for="jEvents">What happened this week</label>
        <textarea class="field" id="jEvents" data-journal="events" placeholder="Trips, people, work news…">${esc(j.events)}</textarea>
        <label for="jMilestone">Milestone</label>
        <input class="field" id="jMilestone" data-journal="milestone" value="${esc(j.milestone)}" placeholder="Anything worth remembering">
      </section>`;
    applyWidths(el);

    el.onclick = (e) => {
      const wk = e.target.closest('[data-week]');
      if (wk && !wk.disabled) { week = addDays(week, 7 * Number(wk.dataset.week)); editing = null; renderWeek(el); return; }
      if (e.target.closest('[data-add-metric]')) { editing = editing === 'new' ? null : 'new'; renderWeek(el); return; }
      const ed = e.target.closest('[data-edit-metric]');
      if (ed) { editing = Number(ed.dataset.editMetric); renderWeek(el); return; }
      if (e.target.closest('[data-cancel]')) { editing = null; renderWeek(el); return; }
      const del = e.target.closest('[data-del-entry]');
      if (del) run(() => api.deleteEntry(Number(del.dataset.delEntry)), el, renderWeek);
      const dm = e.target.closest('[data-delete-metric]');
      if (dm) {
        if (dm.dataset.armed) { editing = null; run(() => api.deleteMetric(Number(dm.dataset.deleteMetric)), el, renderWeek); }
        else { dm.dataset.armed = '1'; dm.textContent = 'Delete it and all its history?'; }
      }
    };
    el.onsubmit = (e) => {
      e.preventDefault();
      const f = e.target;
      if (f.dataset.log) {
        const value = parseFloat(String(f.value.value).replace(',', '.'));
        if (!Number.isFinite(value)) { f.value.focus(); return; }
        run(() => api.logEntry(Number(f.dataset.log), value, f.day.value), el, renderWeek);
      }
      if (f.dataset.metricForm != null) {
        const fields = {
          name: f.mname.value, unit: f.unit.value, kind: f.kind.value, goal: f.goal.value,
          goalDir: f.goalDir.value, itemId: Number(f.itemId.value) || null, grp: f.grp.value, grpGoal: f.grpGoal.value,
        };
        const id = f.dataset.metricForm;
        editing = null;
        run(() => (id ? api.updateMetric(Number(id), fields) : api.addMetric(fields)), el, renderWeek);
      }
    };
    el.onchange = (e) => {
      const k = e.target.dataset.journal;
      if (k) run(() => api.setJournal(week, { [k]: e.target.value }), el, () => {});
    };
  }

  function metricForm(m, items) {
    const v = m || { name: '', unit: '', kind: 'sum', goal: null, goalDir: 'up', itemId: null, grp: '', grpGoal: null };
    return `<form class="metric-form" data-testid="metric-form" data-metric-form="${m ? m.id : ''}">
      <label>Name<input class="field" name="mname" value="${esc(v.name)}" required placeholder="Running"></label>
      <label>Unit<input class="field" name="unit" value="${esc(v.unit)}" placeholder="mi"></label>
      <label class="wide">How it counts<select class="field" name="kind">${Object.entries(KIND_LABEL).map(([k, l]) => `<option value="${k}"${v.kind === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Goal<input class="field" name="goal" inputmode="decimal" value="${v.goal ?? ''}" placeholder="optional"></label>
      <label>Goal means<select class="field" name="goalDir"><option value="up"${v.goalDir !== 'down' ? ' selected' : ''}>Reach or beat it</option><option value="down"${v.goalDir === 'down' ? ' selected' : ''}>Get down to it</option></select></label>
      <label class="wide">Counts as working on<select class="field" name="itemId"><option value="">No project</option>${items.map((i) => `<option value="${i.id}"${i.id === v.itemId ? ' selected' : ''}>${esc(i.title)}</option>`).join('')}</select></label>
      <label>Group<input class="field" name="grp" value="${esc(v.grp || '')}" placeholder="e.g. 1000 lb club"></label>
      <label>Group goal<input class="field" name="grpGoal" inputmode="decimal" value="${v.grpGoal ?? ''}" placeholder="optional"></label>
      <div class="metric-actions">
        ${m ? `<button type="button" class="btn-sm danger-btn" data-delete-metric="${m.id}">Delete</button>` : ''}
        <button type="button" class="btn-sm" data-cancel>Cancel</button>
        <button class="btn-sm primary">${m ? 'Save' : 'Add'}</button>
      </div>
    </form>`;
  }

  /* ------------------------------ trends ------------------------------ */

  function chart(series, prevSeries, kind, goal) {
    const vals = [...series, ...(prevSeries || [])].map((s) => s.value).filter((v) => v != null);
    if (goal != null) vals.push(goal);
    if (!vals.length) return '';
    const n = Math.max(series.length, prevSeries ? prevSeries.length : 0, 52);
    let lo = kind === 'sum' ? 0 : Math.min(...vals), hi = Math.max(...vals);
    if (kind !== 'sum') { const pad = (hi - lo) * 0.15 || 1; lo -= pad; hi += pad; }
    if (hi === lo) hi = lo + 1;
    const H = 40, y = (v) => H - ((v - lo) / (hi - lo)) * H;
    let svg = '';
    if (kind === 'sum') {
      const bw = 0.7;
      (prevSeries || []).forEach((s, i) => { if (s.value) svg += `<rect class="b prev" x="${i + 0.15}" y="${y(s.value)}" width="${bw}" height="${H - y(s.value)}"/>`; });
      series.forEach((s, i) => { if (s.value) svg += `<rect class="b" x="${i + 0.15 + (prevSeries ? 0.1 : 0)}" y="${y(s.value)}" width="${bw}" height="${H - y(s.value)}"/>`; });
    } else {
      const path = (ser) => {
        let d = '', run = kind === 'best' ? null : undefined;
        ser.forEach((s, i) => {
          let v = s.value;
          if (kind === 'best') { if (v != null) run = Math.max(run ?? v, v); v = run; }
          if (v == null) return;
          d += `${d ? 'L' : 'M'}${i + 0.5},${y(v).toFixed(2)}`;
        });
        return d;
      };
      if (prevSeries) { const d = path(prevSeries); if (d) svg += `<path class="l prev" d="${d}"/>`; }
      const d = path(series); if (d) svg += `<path class="l" d="${d}"/>`;
    }
    if (goal != null && kind !== 'sum') svg += `<line class="g" x1="0" x2="${n}" y1="${y(goal)}" y2="${y(goal)}"/>`;
    if (goal != null && kind === 'sum') svg += `<line class="g" x1="0" x2="${n}" y1="${y(goal)}" y2="${y(goal)}"/>`;
    return `<svg class="chart" viewBox="0 0 ${n} ${H}" preserveAspectRatio="none" aria-hidden="true">${svg}</svg>
      <div class="axis"><span>Jan</span><span>Apr</span><span>Jul</span><span>Oct</span><span>Dec</span></div>`;
  }

  function delta(pct, goodWhenUp = true) {
    if (pct == null) return '';
    const good = goodWhenUp ? pct >= 0 : pct <= 0;
    return `<span class="delta ${good ? 'good' : 'bad'}">${pct > 0 ? '+' : ''}${pct}% vs last year</span>`;
  }

  function renderTrends(el) {
    const today = dayKey();
    const thisYear = Number(today.slice(0, 4));
    const years = [...new Set([thisYear, ...data.entries.map((e) => Number(e.day.slice(0, 4))), ...data.journal.map((j) => Number(j.week.slice(0, 4)))])].sort((a, b) => b - a);
    if (!years.includes(year)) year = thisYear;
    const isCur = year === thisYear;
    const until = isCur ? today : `${year}-12-31`;
    const weeks = weeksOfYear(year);
    const prevWeeks = weeksOfYear(year - 1);

    const cards = live().filter((m) => !m.grp || m.kind !== 'best').map((m) => {
      const s = yearSummary(m, data.entries, year, until);
      const p = yearSummary(m, data.entries, year - 1, isCur ? sameDayLastYear(today) : undefined);
      const series = weeklySeries(m, data.entries, weeks);
      const prevSeries = p ? weeklySeries(m, data.entries, prevWeeks) : null;
      let big = '', facts = '', d = '';
      if (!s) {
        // Nothing this year: point at the last year it was done, so slipped habits are obvious.
        const lastYear = data.entries.filter((e) => e.metricId === m.id && e.day < `${year}`).map((e) => e.day.slice(0, 4)).pop();
        const ly = lastYear && yearSummary(m, data.entries, lastYear);
        const was = ly ? (m.kind === 'sum' ? `${fmt(ly.total)} ${esc(m.unit)}` : m.kind === 'best' ? `best ${fmt(ly.best)}` : `${fmt(ly.last)} ${esc(m.unit)}`) : '';
        return `<section class="panel quiet"><div class="card-head"><h3>${esc(m.name)}</h3><span class="delta bad">${lastYear ? `Last done in ${lastYear}` : 'Not started'}</span></div>
          <p class="hint">Nothing logged in ${year}${ly ? `. ${lastYear}: ${was}` : ''}</p></section>`;
      }
      if (s && m.kind === 'sum') {
        big = `${fmt(s.total)}<small>${esc(m.unit)} ${isCur ? 'so far' : `in ${year}`}</small>`;
        facts = `<span><b>${s.days}</b> days</span><span><b>${s.weeks}</b> active weeks</span><span><b>${fmt(s.total / Math.max(1, series.filter((x) => x.week <= until).length))}</b> ${esc(m.unit)}/week avg</span>${p ? `<span>${isCur ? 'Same point' : 'All of'} ${year - 1}: <b>${fmt(p.total)}</b></span>` : ''}`;
        d = delta(pctChange(s.total, p && p.total));
      } else if (s && m.kind === 'latest') {
        big = `${fmt(s.last)}<small>${esc(m.unit)} ${isCur ? 'now' : `at end of ${year}`}</small>`;
        const prog = m.goal != null ? goalProgress(s.last, m.goal, m.goalDir, s.high) : null;
        facts = `<span>Low <b>${fmt(s.low)}</b></span><span>High <b>${fmt(s.high)}</b></span><span>Started <b>${fmt(s.first)}</b></span>${m.goal != null ? `<span>Goal <b>${fmt(m.goal)}</b> · ${fmt(Math.abs(s.last - m.goal))} to go</span>` : ''}`;
        if (p) { const diff = s.last - p.last; const good = m.goalDir === 'down' ? diff <= 0 : diff >= 0; d = `<span class="delta ${good ? 'good' : 'bad'}">${diff > 0 ? '+' : ''}${fmt(diff)} vs last year</span>`; }
        void prog;
      } else if (s && m.kind === 'best') {
        big = `${fmt(s.best)}<small>${esc(m.unit)} best</small>`;
        d = delta(pctChange(s.best, p && p.best));
      }
      return `<section class="panel" data-testid="trend-card"><div class="card-head"><h3>${esc(m.name)}</h3>${d}</div>
        <div class="big">${big}</div>
        ${chart(series.map((x) => (x.week > until ? { ...x, value: null } : x)), prevSeries, m.kind, m.kind === 'sum' ? m.goal : m.goal)}
        ${facts ? `<div class="facts">${facts}</div>` : ''}</section>`;
    }).join('');

    const groupCards = groups(live(), data.entries, year).map((g) => {
      const prev = groups(live(), data.entries, year - 1).find((x) => x.name === g.name);
      const prog = g.goal ? Math.min(1, g.total / g.goal) : null;
      return `<section class="panel"><div class="card-head"><h3>${esc(g.name)}</h3>${prev && prev.total ? delta(pctChange(g.total, prev.total)) : ''}</div>
        <div class="big">${fmt(g.total, 0)}<small>${g.goal ? `of ${fmt(g.goal, 0)} · ${fmt(Math.max(0, g.goal - g.total), 0)} to go` : 'total'}</small></div>
        ${prog != null ? `<div class="bar${prog >= 1 ? ' done' : ''}"><i data-w="${Math.round(prog * 100)}"></i></div>` : ''}
        <div class="lifts">${g.members.map((x) => `<div><span>${esc(x.metric.name)}</span><b>${x.best != null ? fmt(x.best, 0) : '–'}</b></div>`).join('')}</div></section>`;
    }).join('');

    const { sections } = getProjects();
    const sw = sectionWeeks(data.touchDays);
    const w26 = lastWeeks(26, today);
    const heat = sections.length ? `<section class="panel"><h3>Time on each section</h3><p class="hint">Days worked per week, last 26 weeks</p>
      <div class="heat">${sections.map((s) => {
        const m = sw.get(s.id) || new Map();
        return `<span class="name">${esc(s.name)}</span><div class="cells">${w26.map((w) => { const n = m.get(w) || 0; return `<i data-n="${Math.min(4, n)}" title="Week of ${shortDate(w)}: ${n} day${n === 1 ? '' : 's'}"></i>`; }).join('')}</div>`;
      }).join('')}</div></section>` : '';

    const routines = getProjects().items.filter((i) => !i.doneAt && isRecurring(i)).map((i) => ({ item: i, st: routineStatus(i) })).filter((r) => r.st);
    const routineCard = routines.length ? `<section class="panel"><h3>Routines</h3><p class="hint">Last 12 times each was due</p>
      ${routines.map(({ item, st }) => `<div class="routine-trend"><div class="card-head"><b>${esc(item.title)}</b><span class="muted">${esc(repeatLabel(item))}</span></div>
        <div class="dots">${st.history.slice(-12).map((h) => `<i class="${h.done ? 'hit' : h.due === dayKey() ? 'open' : 'miss'}" title="${shortDate(h.due)}: ${h.done ? 'done' : 'missed'}"></i>`).join('')}</div>
        <div class="facts"><span><b>${st.streak}</b> in a row</span>${st.rate != null ? `<span><b>${Math.round(st.rate * 100)}%</b> since you added it</span>` : ''}</div></div>`).join('')}</section>` : '';

    const ms = data.journal.filter((j) => j.milestone && j.week.startsWith(String(year))).reverse();
    const timeline = `<section class="panel"><h3>Milestones in ${year}</h3>
      ${ms.length ? `<ul class="timeline">${ms.map((j) => `<li><time>${shortDate(j.week)}</time><span>${esc(j.milestone).replace(/\n/g, '<br>')}</span></li>`).join('')}</ul>` : '<p class="empty-state">Nothing yet. Add one from Review.</p>'}</section>`;

    el.innerHTML = `
      <div class="trend-head"><h2>Trends</h2>
        <select class="field" id="trendYear" aria-label="Year">${years.map((y) => `<option${y === year ? ' selected' : ''}>${y}</option>`).join('')}</select></div>
      ${trendsExtra()}${routineCard}${groupCards}${cards || '<section class="panel"><p class="empty-state">Add a measurement on Review, type one into the add box (&ldquo;ran 3 mi&rdquo;), or import your Year Calendar from Settings → Data, and your trends will show up here.</p></section>'}
      ${heat}${timeline}`;
    applyWidths(el);
    el.querySelector('#trendYear').onchange = (e) => { year = Number(e.target.value); renderTrends(el); };
  }

  return { load, renderWeek, renderTrends, data: () => data };
}
