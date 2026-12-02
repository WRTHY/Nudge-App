// First-run setup: four short steps that take a fresh install from empty to useful.
//   1. Sections   rename the starter ones, add your own
//   2. Projects   one per line, per section
//   3. History    optionally import the Year Calendar
//   4. Focus      pick up to three projects for this week
// Nothing is saved until "Start using Nudge", so Skip leaves the database untouched.
import { reviewWeek } from './rhythm.mjs';

const FOCUS_MAX = 3;
const STEPS = ['Sections', 'Projects', 'History', 'Focus'];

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
  let rows = [];        // [{ id|null, name, text }]
  let picks = new Set(); // "rowIndex:line"
  let imported = null;

  function open() {
    const { sections } = deps.getState();
    rows = sections.filter((s) => s.name !== 'Inbox').map((s) => ({ id: s.id, name: s.name, text: '' }));
    if (!rows.length) rows = [{ id: null, name: 'Work', text: '' }, { id: null, name: 'Personal', text: '' }];
    step = 0; picks = new Set(); imported = null;
    $('setup').hidden = false;
    render();
  }

  const named = () => rows.map((r, idx) => ({ ...r, idx })).filter((r) => r.name.trim());
  const projects = () => named().flatMap((r) => projectLines(r.text).map((t) => ({ key: `${r.idx}:${t}`, title: t, section: r.name.trim() })));

  function render() {
    $('setupSteps').innerHTML = STEPS.map((s, i) => `<li class="${i === step ? 'ob-on' : i < step ? 'ob-done' : ''}" aria-current="${i === step ? 'step' : 'false'}">${s}</li>`).join('');
    $('setupBack').hidden = step === 0;
    $('setupNext').textContent = step === STEPS.length - 1 ? 'Start using Nudge' : 'Next';
    const body = $('setupBody');
    if (step === 0) {
      body.innerHTML = `<p class="panel-sub">Sections are the areas of your life you want to keep moving. Most people need three or four.</p>
        <div class="ob-list">${rows.map((r, i) => `<div class="ob-sec"><input data-ob-name="${i}" value="${esc(r.name)}" maxlength="40" aria-label="Section ${i + 1} name" placeholder="Section name">
          ${r.id ? '' : `<button type="button" class="icon-btn" data-ob-del="${i}" aria-label="Remove section ${i + 1}" title="Remove">×</button>`}</div>`).join('')}</div>
        <button type="button" class="btn-sm" data-ob="addSection">+ Add a section</button>`;
    } else if (step === 1) {
      body.innerHTML = `<p class="panel-sub">What's on the go? One project per line. Rough is fine; you can tidy up later.</p>
        ${named().map((r) => `<label class="ob-proj"><b>${esc(r.name.trim())}</b>
          <textarea data-ob-text="${r.idx}" rows="3" aria-label="Projects in ${esc(r.name.trim())}" placeholder="${r.idx === 0 ? 'Quarterly report\nUpdate the portfolio' : 'One per line'}">${esc(r.text)}</textarea></label>`).join('')}`;
    } else if (step === 2) {
      body.innerHTML = `<p class="panel-sub">Already track runs, lifts or weight in your Excel Year Calendar? Bring it in so Progress starts with your history. You can also do this later from Settings → Data.</p>
        <button type="button" class="btn-sm" data-ob="import">Import Year Calendar (.xlsx)…</button>
        <p class="ob-note" data-testid="setup-import">${imported ? esc(imported) : 'Optional.'}</p>`;
    } else {
      const list = projects();
      body.innerHTML = `<p class="panel-sub">Pick up to ${FOCUS_MAX} focus projects for this week. Up next favours them. You'll pick again in each Sunday review.</p>
        <div class="rv-picks">${list.map((p) => `<button type="button" class="chip-btn" data-testid="setup-pick" data-ob-pick="${esc(p.key)}" aria-pressed="${picks.has(p.key)}">${esc(p.title)}</button>`).join('') || '<span class="ob-note">No projects yet. That\'s fine: add them from Today whenever you like.</span>'}</div>`;
    }
    const first = body.querySelector('input, textarea');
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
      await api.setSetting('onboarded', true);
      deps.setSettings({ onboarded: true });
    } catch (err) { toast(`Couldn't save: ${err.message || err}`); return; }
    $('setup').hidden = true;
    await load();
    toast(added ? `You're set: ${added} project${added === 1 ? '' : 's'}${picks.size ? `, ${picks.size} in focus` : ''}.` : "You're set. Add projects from Today.");
  }

  async function skip() {
    $('setup').hidden = true;
    try { await api.setSetting('onboarded', true); deps.setSettings({ onboarded: true }); } catch { /* shows again next time */ }
  }

  $('setupBody').addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.obName != null) rows[Number(t.dataset.obName)].name = t.value;
    if (t.dataset.obText != null) rows[Number(t.dataset.obText)].text = t.value;
  });
  $('setupBody').addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.ob === 'addSection') { rows.push({ id: null, name: '', text: '' }); render(); $('setupBody').querySelectorAll('[data-ob-name]').item(rows.length - 1).focus(); }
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
