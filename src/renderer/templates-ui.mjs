// Settings → General → Templates: the words you type in the add box, what they make, and
// which ones make their project by themselves each week. Also "Save as template" on a project.
import { WEEKDAY_SHORT } from './scoring.mjs';

const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first

export function createTemplatesUi(deps) {
  const { api, $, esc, toast, load } = deps;
  const body = () => $('templatesBody');

  function render() {
    const { templates = [], sections = [] } = deps.getState();
    const secs = sections.filter((s) => s.name !== 'Inbox');
    body().innerHTML = `<p class="panel-sub">Type a template's word in the add box to make it, like <b>review QA-1423</b>, or several tickets at once: <b>QA-1, QA-2</b>. Quick capture knows them too. In the title, <b>{}</b> is what you type after the word and <b>{date}</b> is the day.</p>
      ${templates.map((t) => `<div class="tp" data-testid="template" data-tp="${t.id}">
        <div class="tp-row">
          <input data-tf="trigger" value="${esc(t.trigger)}" aria-label="Word to type" class="tp-word" maxlength="24">
          <input data-tf="title" value="${esc(t.title)}" aria-label="Title it makes" maxlength="140">
        </div>
        <div class="tp-row">
          <select data-tf="sectionId" aria-label="Section">${secs.map((s) => `<option value="${s.id}"${s.id === t.sectionId ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
          <select data-tf="kind" aria-label="Kind"><option value="task"${t.kind === 'task' ? ' selected' : ''}>One-off</option><option value="project"${t.kind === 'project' ? ' selected' : ''}>Ongoing</option></select>
          <button type="button" class="link danger" data-tp-del aria-label="Delete template ${esc(t.trigger)}">Delete</button>
        </div>
        <textarea data-tf="steps" rows="${Math.max(2, Math.min(6, t.steps.length + 1))}" aria-label="Steps, one per line" placeholder="Steps, one per line (optional)">${esc(t.steps.join('\n'))}</textarea>
        <div class="tp-row tp-opts">
          <span class="muted">Makes it by itself on</span>
          <div class="days" role="group" aria-label="Makes it by itself on">${ORDER.map((d) => `<button type="button" data-tp-day="${d}" aria-pressed="${days(t).includes(d)}">${WEEKDAY_SHORT[d]}</button>`).join('')}</div>
        </div>
        <label class="tp-tickets"><input type="checkbox" data-tf="tickets"${t.tickets ? ' checked' : ''}> A bare ticket number (like QA-1423) uses this one</label>
      </div>`).join('')}
      <p><button type="button" class="btn-sm" data-tp-new>+ New template</button></p>`;
  }

  const days = (t) => (t.repeatDays ? String(t.repeatDays).split(',').map(Number) : []);
  const find = (id) => (deps.getState().templates || []).find((t) => t.id === id);

  async function save(id, fields) {
    try { await api.templates.update(id, fields); } catch (err) { toast(deps.cleanErr(err)); }
    await load();
    render();
  }

  function wire() {
    body().addEventListener('change', (e) => {
      const f = e.target.dataset.tf;
      const card = e.target.closest('[data-tp]');
      if (!f || !card) return;
      const id = Number(card.dataset.tp);
      const v = f === 'tickets' ? e.target.checked : f === 'sectionId' ? Number(e.target.value) : e.target.value;
      save(id, { [f]: v });
    });
    body().addEventListener('click', async (e) => {
      const card = e.target.closest('[data-tp]');
      const id = card ? Number(card.dataset.tp) : null;
      const day = e.target.closest('[data-tp-day]');
      if (day && id) {
        const d = Number(day.dataset.tpDay);
        const cur = days(find(id));
        save(id, { repeatDays: cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d] });
      }
      if (e.target.closest('[data-tp-del]') && id) {
        const t = find(id);
        await api.templates.remove(id);
        await load(); render();
        toast(`Deleted the "${t.trigger}" template`, () => api.templates.add(t));
      }
      if (e.target.closest('[data-tp-new]')) {
        try {
          const sec = deps.getState().sections.find((s) => s.name !== 'Inbox');
          await api.templates.add({ trigger: freeWord('new'), title: 'New task {}', kind: 'task', sectionId: sec?.id });
          await load(); render();
          const last = [...body().querySelectorAll('[data-tf=trigger]')].find((x) => x.value.startsWith('new'));
          last?.focus(); last?.select();
        } catch (err) { toast(deps.cleanErr(err)); }
      }
    });
  }

  /** A trigger word nobody uses yet: "mix", then "mix2", "mix3"… */
  function freeWord(base) {
    const used = new Set((deps.getState().templates || []).map((t) => t.trigger));
    const w = String(base).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20) || 'template';
    if (!used.has(w)) return w;
    for (let n = 2; ; n++) if (!used.has(`${w}${n}`)) return `${w}${n}`;
  }

  /** "Save as template" on a project: its title, section, kind and steps. */
  async function saveFrom(item) {
    const steps = (deps.getState().steps || []).filter((s) => s.itemId === item.id).sort((a, b) => a.position - b.position).map((s) => s.title);
    const trigger = freeWord(item.title.split(/\s+/)[0]);
    try {
      await api.templates.add({ trigger, title: item.title, sectionId: item.sectionId, kind: item.kind === 'task' ? 'task' : 'project', steps });
      await load();
      toast(`Saved as a template. Type "${trigger}" in the add box to make it again.`, null, ['Edit', () => deps.showSettings('templates')]);
    } catch (err) { toast(deps.cleanErr(err)); }
  }

  wire();
  return { render, saveFrom };
}
