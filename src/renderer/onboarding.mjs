// First-run setup: five short steps that take a fresh install from empty to useful, and turn one
// person's routine into their own choices instead of code.
//   1. Sections   the areas of your life; tick the one that's the day job
//   2. Projects   what keeps slipping, one per line, per section
//   3. Your day   when project time starts and when to wind down
//   4. Add-ons    optional packs: weekly release, body log, work tickets; import history
//   5. Focus      pick up to three projects for this week
// Nothing is saved until "Start using Nudge", so Skip leaves the database and settings untouched.
import { reviewWeek, rhythmSettings, isWorkSection } from './rhythm.mjs';
import { bodyConfig } from './week.mjs';

const FOCUS_MAX = 3;
const STEPS = ['Sections', 'Projects', 'Your day', 'Add-ons', 'Focus'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const isTime = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v ?? ''));

/** "Bench, deadlift; squat" as a lift list: trimmed, capitalised, no repeats, at most six. */
export function liftList(text) {
  const out = [];
  for (const raw of String(text || '').split(/[,;\n]/)) {
    const t = raw.trim().slice(0, 30);
    const name = t.charAt(0).toUpperCase() + t.slice(1);
    if (name && !out.some((x) => x.toLowerCase() === name.toLowerCase())) out.push(name);
  }
  return out.slice(0, 6);
}

/**
 * What finishing setup saves besides sections and projects: the settings (day job, evening times,
 * body log) and the packs to turn on, from the choices on the screens. Pure, so it's tested.
 */
export function setupPlan(rows, day, addOns) {
  const named = rows.filter((r) => r.name.trim());
  const settings = {
    dayJob: named.filter((r) => r.job).map((r) => r.name.trim()),
    bodyLog: { ...addOns.body.cfg, on: !!addOns.body.on, lifts: liftList(addOns.body.lifts) },
  };
  if (isTime(day.projectTime)) settings.projectTime = day.projectTime;
  if (isTime(day.windDownTime)) settings.windDownTime = day.windDownTime;
  const packs = [];
  const r = addOns.release;
  if (r.on) packs.push(['weekly-release', { title: r.title.trim() || 'Weekly release', section: r.section.trim() || 'Creative', day: Number(r.day), time: isTime(r.time) ? r.time : '' }]);
  if (addOns.tickets.on) packs.push(['work-tickets', { section: named.find((x) => x.job)?.name.trim() || 'Work' }]);
  return { settings, packs };
}

/** Lines a person typed, cleaned: trimmed, no blanks, no bullets, no repeats. */
export function projectLines(text) {
  const seen = new Set();
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const t = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim().slice(0, 140);
    const k = t.toLowerCase();
    if (t && !seen.has(k)) { seen.add(k); out.push(t); }
  }
  return out;
}

/** A fresh install: nothing but the Inbox and starter routines. */
export function needsSetup(settings, state) {
  if (settings.onboarded) return false;
  const inbox = new Set(state.sections.filter((s) => s.name === 'Inbox').map((s) => s.id));
  return !state.items.some((i) => !inbox.has(i.sectionId) && !i.repeatDays);
}

export function createOnboarding(deps) {
  const { api, $, esc, toast, load } = deps;
  let step = 0;
  let rows = [];        // [{ id|null, name, text, job }]
  let picks = new Set(); // "rowIndex:line"
  let imported = null;
  let day = {};          // { projectTime, windDownTime }
  let addOns = {};       // { release, body, tickets }

  function open() {
    const { sections } = deps.getState();
    const settings = deps.getSettings();
    const job = (name) => (Array.isArray(settings.dayJob)
      ? settings.dayJob.some((n) => n.toLowerCase() === name.toLowerCase())
      : isWorkSection({ name }));
    rows = sections.filter((s) => s.name !== 'Inbox').map((s) => ({ id: s.id, name: s.name, text: '', job: job(s.name) }));
    if (!rows.length) rows = [{ id: null, name: 'Work', text: '', job: true }, { id: null, name: 'Personal', text: '', job: false }];
    const rhythm = rhythmSettings(settings);
    day = { projectTime: rhythm.projectTime, windDownTime: rhythm.windDownTime };
    const body = bodyConfig(settings.bodyLog);
    addOns = {
      release: { on: false, title: 'Weekly release', section: 'Creative', day: 1, time: '' },
      body: { on: body.on, lifts: body.lifts.join(', '), cfg: body },
      tickets: { on: false },
    };
    step = 0; picks = new Set(); imported = null;
    $('setup').hidden = false;
    render();
  }

  const named = () => rows.map((r, idx) => ({ ...r, idx })).filter((r) => r.name.trim());
  const projects = () => named().flatMap((r) => projectLines(r.text).map((t) => ({ key: `${r.idx}:${t}`, title: t, section: r.name.trim() })));
  const dayOptions = (sel) => DAYS.map((d, i) => `<option value="${i}"${Number(sel) === i ? ' selected' : ''}>${d}</option>`).join('');
  const check = (key, on, label) => `<label class="ob-check"><input type="checkbox" data-ob-on="${key}"${on ? ' checked' : ''}> <b>${label}</b></label>`;

  function render() {
    $('setupSteps').innerHTML = STEPS.map((s, i) => `<li class="${i === step ? 'ob-on' : i < step ? 'ob-done' : ''}" aria-current="${i === step ? 'step' : 'false'}">${s}</li>`).join('');
    $('setupBack').hidden = step === 0;
    $('setupNext').textContent = step === STEPS.length - 1 ? 'Start using Nudge' : 'Next';
    const body = $('setupBody');
    if (step === 0) {
      body.innerHTML = `<p class="panel-sub">Sections are the areas of your life you want to keep moving. Most people need three or four. Tick the day job: evenings leave it out so your own projects get a turn.</p>
        <div class="ob-list">${rows.map((r, i) => `<div class="ob-sec"><input data-ob-name="${i}" value="${esc(r.name)}" maxlength="40" aria-label="Section ${i + 1} name" placeholder="Section name">
          <label class="ob-job"><input type="checkbox" data-ob-job="${i}"${r.job ? ' checked' : ''} aria-label="Section ${i + 1} is the day job"> Day job</label>
          ${r.id ? '' : `<button type="button" class="icon-btn" data-ob-del="${i}" aria-label="Remove section ${i + 1}" title="Remove">×</button>`}</div>`).join('')}</div>
        <button type="button" class="btn-sm" data-ob="addSection">+ Add a section</button>`;
    } else if (step === 1) {
      body.innerHTML = `<p class="panel-sub">What keeps slipping? One project per line, the things you mean to start and don't. Rough is fine; you can tidy up later.</p>
        ${named().map((r) => `<label class="ob-proj"><b>${esc(r.name.trim())}</b>
          <textarea data-ob-text="${r.idx}" rows="3" aria-label="Projects in ${esc(r.name.trim())}" placeholder="${r.idx === 0 ? 'Quarterly report\nUpdate the portfolio' : 'One per line'}">${esc(r.text)}</textarea></label>`).join('')}`;
    } else if (step === 2) {
      body.innerHTML = `<p class="panel-sub">When do you usually get time for your own projects, and when should Nudge tell you to wind down? You can change both in Settings.</p>
        <label class="ob-field">Project time starts <input type="time" data-ob-day="projectTime" value="${esc(day.projectTime)}" aria-label="Project time starts"></label>
        <label class="ob-field">Wind down at <input type="time" data-ob-day="windDownTime" value="${esc(day.windDownTime)}" aria-label="Wind down at"></label>`;
    } else if (step === 3) {
      const r = addOns.release, b = addOns.body;
      body.innerHTML = `<p class="panel-sub">Optional add-ons. Turn on what fits; run this setup again from Settings → Data any time.</p>
        <div class="ob-addon" data-testid="addon-release">${check('release', r.on, 'Weekly release')}
          <span class="ob-note">A project that comes round every week, with steps that reopen each time: a show, a mix, a newsletter.</span>
          ${r.on ? `<div class="ob-fields"><input data-ob-rel="title" value="${esc(r.title)}" maxlength="140" aria-label="Weekly release name">
            <input data-ob-rel="section" value="${esc(r.section)}" maxlength="40" aria-label="Weekly release section">
            <select data-ob-rel="day" aria-label="Weekly release day">${dayOptions(r.day)}</select>
            <input type="time" data-ob-rel="time" value="${esc(r.time)}" aria-label="Weekly release time"></div>` : ''}</div>
        <div class="ob-addon" data-testid="addon-body">${check('body', b.on, 'Body log')}
          <span class="ob-note">Log a weigh-in and workouts on the week bar: your lifts in rotation, and runs.</span>
          ${b.on ? `<div class="ob-fields"><input data-ob-body="lifts" value="${esc(b.lifts)}" aria-label="Lifts, in order" placeholder="Bench, Deadlift, Squat">
            <select data-ob-body="weighDay" aria-label="Weigh-in day"><option value=""${b.cfg.weighDay == null ? ' selected' : ''}>No weigh-in</option>${dayOptions(b.cfg.weighDay)}</select>
            <select data-ob-body="weightUnit" aria-label="Weight unit">${['lb', 'kg'].map((u) => `<option${b.cfg.weightUnit === u ? ' selected' : ''}>${u}</option>`).join('')}</select>
            <select data-ob-body="distUnit" aria-label="Distance unit">${['mi', 'km'].map((u) => `<option${b.cfg.distUnit === u ? ' selected' : ''}>${u}</option>`).join('')}</select></div>` : ''}</div>
        <div class="ob-addon" data-testid="addon-tickets">${check('tickets', addOns.tickets.on, 'Work tickets')}
          <span class="ob-note">Type a ticket number like ABC-123 in the add box to make a "Review ABC-123" task in your day job.</span></div>
        <div class="ob-addon"><b>History</b>
          <span class="ob-note">Already track runs, lifts or weight in a Year Calendar spreadsheet? Bring it in so Progress starts with your history.</span>
          <button type="button" class="btn-sm" data-ob="import">Import Year Calendar (.xlsx)…</button>
          <p class="ob-note" data-testid="setup-import">${imported ? esc(imported) : 'Optional.'}</p></div>`;
    } else {
      const list = projects();
      body.innerHTML = `<p class="panel-sub">Pick up to ${FOCUS_MAX} focus projects for this week. Up next favours them. You'll pick again in each Sunday review.</p>
        <div class="rv-picks">${list.map((p) => `<button type="button" class="chip-btn" data-testid="setup-pick" data-ob-pick="${esc(p.key)}" aria-pressed="${picks.has(p.key)}">${esc(p.title)}</button>`).join('') || '<span class="ob-note">No projects yet. That\'s fine: add them from Today whenever you like.</span>'}</div>`;
    }
    const first = body.querySelector('input:not([type=checkbox]), textarea');
    if (first && step < 2) first.focus();
  }

  async function finish() {
    const week = reviewWeek();
    let added = 0;
    try {
      const ids = [];
      for (const r of rows) {
        const name = r.name.trim();
        if (r.id && name && name !== deps.getState().sections.find((s) => s.id === r.id)?.name) await api.renameSection(r.id, name);
        ids.push(r.id ?? (name ? await api.addSection(name) : null));
      }
      for (const [idx, r] of rows.entries()) {
        if (!ids[idx]) continue;
        for (const title of projectLines(r.text)) {
          const id = await api.addItem({ sectionId: ids[idx], title, kind: 'project' });
          added++;
          if (picks.has(`${idx}:${title}`)) await api.updateItem(id, { focusWeek: week });
        }
      }
      const plan = setupPlan(rows, day, addOns);
      for (const [id, opts] of plan.packs) await api.applyPack(id, opts);
      const saved = {};
      for (const [k, v] of Object.entries(plan.settings)) saved[k] = await api.setSetting(k, v);
      await api.setSetting('onboarded', true);
      deps.setSettings({ ...saved, onboarded: true });
    } catch (err) { toast(`Couldn't save: ${err.message || err}`); return; }
    $('setup').hidden = true;
    await load();
    toast(added ? `You're set: ${added} project${added === 1 ? '' : 's'}${picks.size ? `, ${picks.size} in focus` : ''}.` : "You're set. Add projects from Today.");
  }

  async function skip() {
    $('setup').hidden = true;
    try { await api.setSetting('onboarded', true); deps.setSettings({ onboarded: true }); } catch { /* shows again next time */ }
  }

  const setupBody = $('setupBody');
  const onInput = (e) => {
    const t = e.target;
    if (t.dataset.obName != null) rows[Number(t.dataset.obName)].name = t.value;
    if (t.dataset.obText != null) rows[Number(t.dataset.obText)].text = t.value;
    if (t.dataset.obJob != null) rows[Number(t.dataset.obJob)].job = t.checked;
    if (t.dataset.obDay) day[t.dataset.obDay] = t.value;
    if (t.dataset.obRel) addOns.release[t.dataset.obRel] = t.value;
    if (t.dataset.obBody === 'lifts') addOns.body.lifts = t.value;
    else if (t.dataset.obBody === 'weighDay') addOns.body.cfg = { ...addOns.body.cfg, weighDay: t.value === '' ? null : Number(t.value) };
    else if (t.dataset.obBody) addOns.body.cfg = { ...addOns.body.cfg, [t.dataset.obBody]: t.value };
  };
  setupBody.addEventListener('input', onInput);
  setupBody.addEventListener('change', (e) => {
    onInput(e);
    const on = e.target.dataset.obOn;
    if (on) { addOns[on].on = e.target.checked; render(); }
  });
  setupBody.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.ob === 'addSection') { rows.push({ id: null, name: '', text: '', job: false }); render(); setupBody.querySelectorAll('[data-ob-name]').item(rows.length - 1).focus(); }
    if (b.dataset.obDel != null) { rows.splice(Number(b.dataset.obDel), 1); render(); }
    if (b.dataset.obPick) {
      const k = b.dataset.obPick;
      if (picks.has(k)) picks.delete(k);
      else if (picks.size >= FOCUS_MAX) { toast(`Up to ${FOCUS_MAX}. Unpick one first.`); return; }
      else picks.add(k);
      render();
    }
    if (b.dataset.ob === 'import') {
      try {
        const res = await api.importCalendar();
        if (res) { imported = `Imported ${res.entries} entries and ${res.journal} journal weeks.`; render(); }
      } catch (err) { imported = `Import failed: ${err.message || err}`; render(); }
    }
  });
  $('setupForm').onsubmit = (e) => {
    e.preventDefault();
    if (step === 0 && !named().length) { toast('Name at least one section'); return; }
    if (step === 3 && addOns.body.on && !liftList(addOns.body.lifts).length && addOns.body.cfg.weighDay == null) {
      toast('Add a lift or a weigh-in day, or turn the body log off'); return;
    }
    if (step < STEPS.length - 1) {
      // Keep only the picks that still exist after edits.
      const keys = new Set(projects().map((p) => p.key));
      picks = new Set([...picks].filter((k) => keys.has(k)));
      step++; render(); return;
    }
    finish();
  };
  $('setupBack').onclick = () => { step = Math.max(0, step - 1); render(); };
  $('setupSkip').onclick = skip;

  return { open, needsSetup: () => needsSetup(deps.getSettings(), deps.getState()) };
}
