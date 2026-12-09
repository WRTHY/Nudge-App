// Nudge on the phone. One screen: what to pick up next, today's routines, and your cards, with a sheet
// for each card. Everything is kept on the phone (IndexedDB) and synced live through your own relay,
// so it works offline and catches up when it's back.
//
// Test ids (data-testid) name every control the intent tests drive; keep them stable.

import { createStore } from './store.mjs';
import { connectRelay } from './relay-client.mjs';
import { parseLink } from './seal.mjs';
import { suggest, checklist, parseQuickAdd, repeatLabel, dayKey } from './shared/scoring.mjs';
import { dueLabel, progressOf, progressHue, progressText, progressUpdate, GREEN, toDueValue, dueDate } from './shared/task.mjs';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- storage: one IndexedDB key-value store ---------- */

const kv = (() => {
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('nudge', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('kv', mode); const q = fn(t.objectStore('kv')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  return {
    get: (k) => tx('readonly', (s) => s.get(k)),
    set: (k, v) => tx('readwrite', (s) => s.put(v, k)),
    del: (k) => tx('readwrite', (s) => s.delete(k)),
  };
})();

/* ---------- state ---------- */

let store = null, relay = null, link = null;
let filter = 'all';
let openCard = null; // gid of the card whose sheet is up
const hidden = new Set(); // cards deleted on screen, waiting out Undo
let syncStatus = { connected: false, ready: false, error: null };

function deviceName() {
  const ua = navigator.userAgent;
  return /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android phone' : 'Phone';
}

async function boot() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  let deviceId = await kv.get('device');
  if (!deviceId) { deviceId = `phone-${crypto.randomUUID().slice(0, 18)}`; await kv.set('device', deviceId); }

  // Opened from a sync link: join with it, and take the code out of the address bar right away.
  if (location.hash.length > 1) {
    try {
      const fromHash = parseLink(`${location.origin}${location.pathname.replace(/\/index\.html$/, '').replace(/\/$/, '')}/${location.hash}`);
      await kv.set('link', fromHash);
    } catch { /* fall through to the paste screen */ }
    history.replaceState(null, '', location.pathname);
  }
  link = await kv.get('link');
  if (!link) return showJoin();
  await start(deviceId);
}

function showJoin(message = '') {
  $('#app').hidden = true;
  $('#join').hidden = false;
  $('#join-error').textContent = message;
}

$('#join-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    link = parseLink($('#join-link').value);
  } catch (err) { $('#join-error').textContent = err.message; return; }
  await kv.set('link', link);
  $('#join-error').textContent = '';
  await start(await kv.get('device'));
});

async function start(deviceId) {
  const saved = await kv.get(`store:${link.url}`);
  store = createStore({ deviceId, deviceName: deviceName(), saved });
  $('#join').hidden = true;
  $('#app').hidden = false;
  render();
  relay = await connectRelay({
    url: link.url, code: link.code, store, deviceId,
    onChange: () => { save(); render(); },
    onStatus: (s) => { syncStatus = s; renderSync(); },
    log: (m) => console.warn(m),
  });
}

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => kv.set(`store:${link.url}`, store.toJSON()).catch((e) => console.warn(e)), 150);
}

/** Do something to the store, then keep it, send it, and redraw. */
function act(fn) {
  let out;
  try { out = fn(); } catch (e) { toast(e.message); return undefined; }
  save();
  relay?.changed();
  render();
  return out;
}

/* ---------- feel: a light tap on Android (no sounds anywhere) ---------- */
const buzz = (ms = 8) => { try { navigator.vibrate?.(ms); } catch { /* not supported */ } };

/* ---------- drawing ---------- */

function sectionName(view, id) { return view.sections.find((s) => s.id === id)?.name || ''; }
const isOpen = (i) => !i.doneAt && !hidden.has(i.id);

function render() {
  if (!store) return;
  const view = store.view();
  const now = Date.now();
  $('#date').textContent = new Date(now).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  renderHero(view, now);
  renderRoutines(view, now);
  renderChips(view);
  renderList(view, now);
  renderSync();
  if (openCard) {
    const it = view.items.find((i) => i.id === openCard);
    if (it && $('#sheet').dataset.kind === 'card') fillCardSheet(it, view);
  }
}

function bar(item, { big = false, id = '' } = {}) {
  const p = progressOf(item, item.stage === 'ongoing');
  return `<div class="bar${big ? ' big' : ''}" ${id ? `id="${id}"` : ''} role="slider" aria-label="How close it is to done" aria-valuemin="0" aria-valuemax="100"
    aria-valuenow="${p}" aria-valuetext="${progressText(p)}" tabindex="${big ? 0 : -1}" data-testid="${big ? 'card-progress' : 'item-progress'}" style="--p:${p};--h:${progressHue(p)}">
    <span class="bar-fill"></span>${big ? '<span class="bar-green"></span><span class="bar-knob"></span>' : ''}</div>`;
}

function renderHero(view, now) {
  const open = view.items.filter(isOpen);
  const ranked = suggest(open, view.sections, now, { energy: view.energy });
  const top = ranked[0];
  const el = $('#hero');
  if (!top) {
    const anything = open.some((i) => !i.repeatDays);
    el.innerHTML = `<p class="eyebrow">Up next</p><h2 class="hero-title" data-testid="up-next-title">${anything ? "You've touched everything today" : store.empty ? 'Waiting for your computer…' : 'Nothing open'}</h2>
      <p class="reason">${anything ? 'Nice. Anything else can wait for tomorrow.' : store.empty ? 'Open Nudge on your computer with Instant sync on.' : 'Add a card with the + button.'}</p>`;
    el.dataset.state = 'empty';
    return;
  }
  const it = top.item;
  const due = dueLabel(it.due, now);
  el.dataset.state = 'ready';
  el.innerHTML = `
    <p class="eyebrow">Up next <span class="sec">${esc(sectionName(view, it.sectionId))}</span></p>
    <h2 class="hero-title" data-testid="up-next-title">${esc(it.title)}</h2>
    <p class="reason" data-testid="up-next-reason">${esc(top.reason)}</p>
    ${due && !/^(Due|Carried)/.test(top.reason) ? `<p class="due ${due.state}">${esc(due.text)}</p>` : ''}
    ${bar(it)}
    <div class="hero-actions">
      <button class="btn primary big press" type="button" data-act="start" data-id="${it.id}" data-testid="up-next-start">Start</button>
      <button class="btn ghost press" type="button" data-act="skip" data-id="${it.id}" data-testid="up-next-skip">Not now</button>
    </div>`;
}

function renderRoutines(view, now) {
  const list = checklist(view.items.filter((i) => !hidden.has(i.id)), now);
  const el = $('#routines');
  el.hidden = !list.length;
  if (!list.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<h3 class="label">Today</h3>${list.map(({ item, status }) => `
    <button class="routine press${status.done ? ' done' : ''}" type="button" data-act="tick" data-id="${item.id}" aria-pressed="${status.done}" data-testid="routine">
      <span class="check" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
      <span class="r-title">${esc(item.title)}</span>
      <span class="r-meta">${status.late && !status.done ? 'from earlier' : esc(repeatLabel(item))}</span>
    </button>`).join('')}`;
}

function renderChips(view) {
  if (filter !== 'all' && !view.sections.some((s) => s.id === filter)) filter = 'all';
  const chips = [{ id: 'all', name: 'All' }, ...view.sections];
  $('#chips').innerHTML = chips.map((s) => `<button type="button" class="chip press" data-filter="${s.id}" aria-pressed="${filter === s.id}" data-testid="section-chip">${esc(s.name)}</button>`).join('');
}

function renderList(view, now) {
  const order = new Map(view.sections.map((s, i) => [s.id, i]));
  const cards = view.items
    .filter((i) => !i.repeatDays && !hidden.has(i.id) && (filter === 'all' || i.sectionId === filter))
    .filter((i) => !i.doneAt || dayKey(i.doneAt) === dayKey(now)) // finished today stays, struck through
    .sort((a, b) => (order.get(a.sectionId) - order.get(b.sectionId))
      || (!!a.doneAt - !!b.doneAt)
      || ((a.position ?? 1e9) - (b.position ?? 1e9))
      || (a.createdAt - b.createdAt));
  if (!cards.length) {
    $('#list').innerHTML = `<p class="empty" data-testid="list-empty">${store.empty ? '' : 'No cards here yet.'}</p>`;
    return;
  }
  // Same test ids and labels as the desktop's rows (section, item-row, start-task, item-progress), so one
  // intent test reads the same on both.
  let html = '', last = null;
  for (const it of cards) {
    if (filter === 'all' && it.sectionId !== last) {
      if (last !== null) html += '</section>';
      html += `<section class="group" data-testid="section"><h3 class="label">${esc(sectionName(view, it.sectionId))}</h3>`;
      last = it.sectionId;
    }
    const due = dueLabel(it.due, now);
    const meta = [it.doneAt ? 'Finished' : it.stage === 'ongoing' ? 'Ongoing' : 'New', due && !it.doneAt ? due.text : null].filter(Boolean);
    html += `<div class="card${it.doneAt ? ' done' : ''}${it.priority ? ' pri' : ''}" data-testid="item-row" data-id="${it.id}">
      <button type="button" class="card-open press" data-card="${it.id}" aria-label="Open ${esc(it.title)}">
        <span class="c-title" data-testid="card-title">${esc(it.title)}</span>
        <span class="c-meta${due && !it.doneAt ? ` ${due.state}` : ''}">${meta.map(esc).join(' · ')}</span>
        ${bar(it)}
      </button>
      ${it.doneAt ? '' : `<button type="button" class="start-sq press" data-act="start" data-id="${it.id}" data-testid="start-task" aria-label="Start ${esc(it.title)}">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg></button>`}
    </div>`;
  }
  if (last !== null && filter === 'all') html += '</section>';
  if (filter !== 'all') html = `<section class="group" data-testid="section">${html}</section>`;
  $('#list').innerHTML = html;
}

function renderSync() {
  const el = $('#sync');
  if (!el) return;
  const s = syncStatus;
  const state = s.connected && s.ready ? (s.unsent ? 'sending' : 'live') : s.error ? 'offline' : 'connecting';
  el.dataset.state = state;
  el.querySelector('.sync-text').textContent = { live: 'Synced', sending: 'Syncing', offline: 'Offline', connecting: 'Connecting' }[state];
}

/* ---------- sheets ---------- */

function openSheet(kind, html) {
  const sh = $('#sheet');
  sh.dataset.kind = kind;
  sh.innerHTML = `<div class="grab" aria-hidden="true"></div>${html}`;
  sh.hidden = false; $('#scrim').hidden = false;
  requestAnimationFrame(() => { sh.classList.add('up'); $('#scrim').classList.add('up'); });
}
function closeSheet() {
  const sh = $('#sheet');
  openCard = null;
  sh.classList.remove('up'); $('#scrim').classList.remove('up');
  setTimeout(() => { if (!sh.classList.contains('up')) { sh.hidden = true; $('#scrim').hidden = true; sh.innerHTML = ''; delete sh.dataset.kind; } }, 260);
}
$('#scrim').addEventListener('click', closeSheet);

function showCard(gid) {
  const view = store.view();
  const it = view.items.find((i) => i.id === gid);
  if (!it) return;
  openCard = gid;
  openSheet('card', '<div id="card-body"></div>');
  fillCardSheet(it, view);
}

function fillCardSheet(it, view) {
  const body = $('#card-body');
  if (!body || document.activeElement?.closest?.('#card-body input')) return; // don't redraw under the keyboard
  const due = dueDate(it.due);
  body.innerHTML = `
    <p class="eyebrow">${esc(sectionName(view, it.sectionId))}${it.repeatDays ? ` · ${esc(repeatLabel(it))}` : ''}</p>
    <input class="title-input" id="card-title" value="${esc(it.title)}" aria-label="Card name" maxlength="140" data-testid="card-name">
    ${bar(it, { big: true, id: 'card-bar' })}
    <p class="bar-caption" id="bar-caption">${progressText(progressOf(it, it.stage === 'ongoing'))}${it.doneAt ? '' : ' · drag to the green to finish'}</p>
    <div class="row-actions">
      <button class="btn primary big press" type="button" data-act="start" data-id="${it.id}" data-testid="card-start">Start</button>
      ${it.doneAt
        ? `<button class="btn press" type="button" data-act="reopen" data-id="${it.id}" data-testid="card-reopen">Reopen</button>`
        : `<button class="btn press" type="button" data-act="finish" data-id="${it.id}" data-testid="card-finish">Done</button>`}
    </div>
    <label class="field-label" for="card-due">Due</label>
    <div class="due-row">
      <input type="datetime-local" id="card-due" value="${due ? toDueValue(due) : ''}" data-testid="card-due">
      ${due ? `<button class="btn ghost press" type="button" data-act="clear-due" data-id="${it.id}" data-testid="card-clear-due">Clear</button>` : ''}
    </div>
    ${it.work ? `<p class="work">Start opens <a href="${esc(it.work)}" target="_blank" rel="noopener">${esc(it.work.replace(/^https?:\/\/(www\.)?/, ''))}</a></p>` : ''}
    <button class="btn danger ghost press" type="button" data-act="delete" data-id="${it.id}" data-testid="card-delete">Delete card</button>`;
  const title = $('#card-title');
  title.addEventListener('change', () => act(() => store.actions.rename(it.id, title.value)));
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') title.blur(); });
  $('#card-due').addEventListener('change', (e) => act(() => store.actions.setDue(it.id, e.target.value || null)));
  dragBar($('#card-bar'), it);
}

function showAdd() {
  const view = store.view();
  if (!view.sections.length) { toast('Waiting for your sections to sync'); return; }
  const pick = filter !== 'all' ? filter : (view.sections[0]?.id);
  openSheet('add', `
    <form id="add-form" class="add-form" data-testid="add-form" autocomplete="off">
      <p class="eyebrow">New card</p>
      <input class="title-input" id="add-title" placeholder="What's the next thing?" aria-label="New item" maxlength="140" autocomplete="off" enterkeyhint="done" data-testid="add-title" required>
      <div class="chips wrap" role="radiogroup" aria-label="Section">${view.sections.map((s) => `
        <button type="button" class="chip press" role="radio" data-section="${s.id}" aria-checked="${s.id === pick}" data-testid="add-section">${esc(s.name)}</button>`).join('')}
      </div>
      <p class="hint">End with ! to mark it a priority.</p>
      <button class="btn primary big press" type="submit" data-testid="add-submit">Add</button>
    </form>`);
  let section = pick;
  $('#add-form').addEventListener('click', (e) => {
    const b = e.target.closest('[data-section]');
    if (!b) return;
    section = b.dataset.section;
    for (const c of $('#add-form').querySelectorAll('[data-section]')) c.setAttribute('aria-checked', String(c === b));
  });
  $('#add-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = parseQuickAdd($('#add-title').value);
    if (!q) return;
    const gid = act(() => store.actions.addItem({ sectionId: section, title: q.title, priority: q.priority }));
    if (gid) { buzz(); closeSheet(); toast(`Added ${q.title}`); }
  });
  setTimeout(() => $('#add-title')?.focus(), 60);
}

function showSync() {
  const s = syncStatus;
  const devices = store.devices();
  openSheet('sync', `
    <div data-testid="sync-settings">
    <p class="eyebrow">Sync</p>
    <h2 class="sheet-title" data-testid="sync-title">${s.connected && s.ready ? 'Live with your relay' : s.error ? esc(s.error) : 'Connecting…'}</h2>
    <p class="hint">${esc(link.url.replace(/^https?:\/\//, ''))}. Changes are encrypted on this phone before they leave it.</p>
    <h3 class="label">Your devices</h3>
    <ul class="devices" data-testid="devices">${devices.length ? devices.map((d) => `<li><b>${esc(d.name)}</b><span>${d.updatedAt ? esc(new Date(d.updatedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) : ''}</span></li>`).join('') : '<li>None yet</li>'}</ul>
    <button class="btn danger ghost press" type="button" id="disconnect" data-testid="disconnect">Disconnect this phone</button>
    </div>`);
  $('#disconnect').addEventListener('click', async () => {
    relay?.close(); relay = null;
    await kv.del(`store:${link.url}`); await kv.del('link');
    store = null; link = null;
    closeSheet(); showJoin();
  });
}

/* ---------- the progress bar: drag it, let go in the green to finish ---------- */

function dragBar(el, item) {
  if (!el) return;
  const valueAt = (x) => { const r = el.getBoundingClientRect(); return Math.max(0, Math.min(100, ((x - r.left) / r.width) * 100)); };
  const show = (p) => {
    el.style.setProperty('--p', p); el.style.setProperty('--h', progressHue(p));
    el.classList.toggle('green', p >= GREEN);
    el.setAttribute('aria-valuenow', Math.round(p));
    const cap = $('#bar-caption'); if (cap) cap.textContent = p >= GREEN ? 'Let go to finish' : progressText(p);
  };
  let dragging = false, wasGreen = false;
  el.addEventListener('pointerdown', (e) => { dragging = true; el.setPointerCapture(e.pointerId); el.classList.add('dragging'); show(valueAt(e.clientX)); });
  el.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const p = valueAt(e.clientX);
    if ((p >= GREEN) !== wasGreen) { wasGreen = p >= GREEN; buzz(wasGreen ? 14 : 4); }
    show(p);
  });
  const end = (e) => {
    if (!dragging) return;
    dragging = false; el.classList.remove('dragging');
    commit(valueAt(e.clientX));
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', () => { dragging = false; el.classList.remove('dragging'); render(); });
  el.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 10, ArrowUp: 10, ArrowLeft: -10, ArrowDown: -10 }[e.key];
    if (step == null) return;
    e.preventDefault();
    commit(Math.max(0, Math.min(100, Number(el.getAttribute('aria-valuenow')) + step)));
  });
  function commit(p) {
    const before = { progress: item.progress, stage: item.stage, stageAt: item.stageAt, doneAt: item.doneAt };
    const { done, fields } = progressUpdate(item, p);
    act(() => store.actions.setProgress(item.id, fields, done));
    if (done) {
      buzz(20);
      closeSheet();
      toast(`Finished: ${item.title}`, () => act(() => store.actions.setProgress(item.id, { ...before, doneAt: null }, false)));
    }
    item = store.view().items.find((i) => i.id === item.id) || item;
  }
}

/* ---------- taps ---------- */

document.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-filter]');
  if (chip) { filter = chip.dataset.filter; render(); return; }
  const card = e.target.closest('[data-card]');
  if (card) { showCard(card.dataset.card); return; }
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const id = b.dataset.id;
  const item = store.view().items.find((i) => i.id === id);
  switch (b.dataset.act) {
    case 'start': {
      const work = act(() => store.actions.start(id));
      buzz(12);
      if (work && /^https?:\/\//i.test(work)) window.open(work, '_blank', 'noopener');
      closeSheet();
      toast(`Started ${item?.title ?? ''}. The first minute is the hard one.`);
      break;
    }
    case 'skip':
      act(() => store.actions.skip(id));
      toast('Okay, not now. It will come back later.');
      break;
    case 'tick': {
      const on = b.getAttribute('aria-pressed') !== 'true';
      act(() => store.actions.tick(id, on));
      if (on) buzz(10);
      break;
    }
    case 'finish':
      act(() => store.actions.finish(id));
      buzz(20); closeSheet();
      toast(`Finished: ${item?.title ?? ''}`, () => act(() => store.actions.setProgress(id, { progress: item.progress, doneAt: null }, false)));
      break;
    case 'reopen':
      act(() => store.actions.reopen(id));
      break;
    case 'clear-due':
      act(() => store.actions.setDue(id, null));
      break;
    case 'delete': {
      hidden.add(id); closeSheet(); render();
      const timer = setTimeout(() => { hidden.delete(id); act(() => store.actions.deleteItem(id)); }, 5000);
      toast(`Deleted ${item?.title ?? ''}`, () => { clearTimeout(timer); hidden.delete(id); render(); }, 5000);
      break;
    }
    default:
  }
});
$('#fab').addEventListener('click', showAdd);
$('#sync').addEventListener('click', showSync);

/* ---------- toast ---------- */

let toastTimer = null;
function toast(text, undo = null, ms = 3200) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(text)}</span>${undo ? '<button type="button" class="toast-undo" data-testid="toast-undo">Undo</button>' : ''}`;
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('up'));
  if (undo) el.querySelector('button').onclick = () => { undo(); hideToast(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, ms);
}
function hideToast() { const el = $('#toast'); el.classList.remove('up'); setTimeout(() => { if (!el.classList.contains('up')) el.hidden = true; }, 220); }

/* ---------- coming back to the app ---------- */

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  relay?.wake();
  render(); // the day may have turned
});
setInterval(() => { if (document.visibilityState === 'visible') render(); }, 60_000);

boot().catch((e) => { console.error(e); showJoin(e.message); });
