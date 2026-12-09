// The phone's copy of Nudge. There's no database here: the phone keeps the same portable picture the
// desktop's sync engine (src/main/sync.js) writes, every row keyed by its global id with each field
// stamped, and edits it directly. Merging another device's document is the desktop's own rule (newest
// stamp wins per field, a delete sticks), so the phone is just one more device in the room.
//
// Pure: no DOM, no network, no storage. app.mjs wires it to the relay and to IndexedDB.

/** Local calendar day as YYYY-MM-DD (scoring.mjs's dayKey; kept here so this file stands alone). */
export function dayKey(ts = Date.now()) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const FORMAT = 1;
/** Synced tables, as in sync.js. Keyed tables use a natural key instead of a gid. */
export const TABLES = ['sections', 'templates', 'aims', 'items', 'metrics', 'rewards', 'sessions', 'touches', 'starts',
  'entries', 'skips', 'earned', 'nudges', 'stuck', 'steps', 'goals', 'journal', 'energy', 'moments', 'unlocks'];

const newer = (a, b) => (a || '') > (b || '');
const same = (a, b) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** sync.js's mergeRow, unchanged: the newest stamp wins for each field; a delete sticks. */
export function mergeRow(a, b) {
  if (!a) return b;
  if (!b) return a;
  const out = { f: { ...a.f }, t: { ...a.t }, d: newer(b.d, a.d) ? b.d : a.d || null };
  for (const c of Object.keys(b.t || {})) {
    if (!(c in out.t) || newer(b.t[c], out.t[c])) { out.f[c] = b.f[c] ?? null; out.t[c] = b.t[c]; }
  }
  return out;
}
const rowEqual = (a, b) => same(a.d || null, b.d || null) && same(a.t, b.t) && same(a.f, b.f);

const uuid = () => globalThis.crypto.randomUUID();

/**
 * One phone's store. `saved` is what toJSON() returned last time (or nothing on a first run).
 * deviceId must be stable and unique ("phone-…"); deviceName is what other devices show.
 */
export function createStore({ deviceId, deviceName = 'Phone', now = () => Date.now(), saved = null } = {}) {
  if (!/^[A-Za-z0-9-]{4,64}$/.test(String(deviceId))) throw new Error('Bad device id');
  const state = {};
  for (const t of TABLES) state[t] = new Map(Object.entries(saved?.tables?.[t] || {}));
  let lastMs = Number(saved?.clock) || 0;
  let schema = Number(saved?.schema) || 0;
  const devices = new Map(Object.entries(saved?.devices || {})); // id -> { name, updatedAt }
  let dirty = false; // something here the relay hasn't got yet

  const stamp = () => { lastMs = Math.max(now(), lastMs + 1); return `${String(lastMs).padStart(15, '0')}.${deviceId}`; };
  const seeStamp = (s) => { const ms = Number(String(s || '').split('.')[0]); if (ms > lastMs) lastMs = ms; };

  /** Fold another device's document (the decrypted JSON text) in. Returns true if anything changed. */
  function merge(text) {
    const data = typeof text === 'string' ? JSON.parse(text) : text;
    if (!data || data.format !== FORMAT || !data.tables) throw new Error('not a Nudge sync file');
    if (data.device === deviceId) return false;
    devices.set(data.device, { name: data.name || data.device, updatedAt: data.updatedAt || 0 });
    if (Number(data.schema) > schema) schema = Number(data.schema); // write what the newest desktop knows
    let changed = false;
    for (const t of TABLES) {
      const rows = data.tables[t];
      if (!rows || typeof rows !== 'object') continue;
      for (const [gid, row] of Object.entries(rows)) {
        if (!row || typeof row.f !== 'object' || typeof row.t !== 'object') continue;
        for (const s of Object.values(row.t)) seeStamp(s);
        if (row.d) seeStamp(row.d);
        const cur = state[t].get(gid);
        const m = mergeRow(cur, { f: row.f, t: row.t, d: row.d || null });
        if (!cur || !rowEqual(cur, m)) { state[t].set(gid, m); changed = true; }
      }
    }
    return changed;
  }

  /** Change fields on a row (making it if it's new). Each changed field gets a fresh stamp. */
  function set(t, gid, fields) {
    const cur = state[t].get(gid);
    const row = cur ? { f: { ...cur.f }, t: { ...cur.t }, d: cur.d || null } : { f: {}, t: {}, d: null };
    let changed = !cur;
    for (const [c, v] of Object.entries(fields)) {
      if (cur && c in cur.f && same(cur.f[c], v)) continue;
      row.f[c] = v ?? null; row.t[c] = stamp(); changed = true;
    }
    if (changed) { state[t].set(gid, row); dirty = true; }
    return gid;
  }
  const create = (t, fields) => set(t, uuid(), fields);
  function remove(t, gid) {
    const cur = state[t].get(gid);
    if (!cur || cur.d) return;
    state[t].set(gid, { ...cur, d: stamp() });
    dirty = true;
  }
  const live = (t) => [...state[t]].filter(([, r]) => !r.d);

  /* ---------- reading: the same shapes the desktop's snapshot() gives, ids being gids ---------- */

  function view() {
    const t = now();
    const sections = live('sections')
      .map(([gid, r]) => ({ id: gid, name: r.f.name, position: r.f.position ?? 0, createdAt: r.f.created_at ?? 0 }))
      .sort((a, b) => a.position - b.position || a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
    const secIds = new Set(sections.map((s) => s.id));
    const touchAt = new Map(), recent = new Map();
    for (const [, r] of live('touches')) {
      const i = r.f.item_id;
      if (!i) continue;
      if ((touchAt.get(i) ?? -1) < r.f.at) touchAt.set(i, r.f.at);
      if (r.f.at > t - 200 * 86400000) { if (!recent.has(i)) recent.set(i, new Set()); recent.get(i).add(r.f.day); }
    }
    const skipAt = new Map();
    for (const [, r] of live('skips')) if ((skipAt.get(r.f.item_id) ?? -1) < r.f.at) skipAt.set(r.f.item_id, r.f.at);
    const items = live('items')
      .filter(([, r]) => secIds.has(r.f.section_id) && r.f.title)
      .map(([gid, r]) => {
        const f = r.f;
        return {
          id: gid, sectionId: f.section_id, title: f.title, kind: f.kind || 'project', priority: f.priority || 0,
          createdAt: f.created_at ?? 0, doneAt: f.done_at ?? null, snoozedUntil: f.snoozed_until ?? null,
          repeatDays: f.repeat_days ?? null, nextStep: f.next_step ?? null, position: f.position ?? null,
          cue: f.cue ?? null, cueTime: f.cue_time ?? null, focusWeek: f.focus_week ?? null, parked: f.parked || 0,
          music: f.music || 0, work: f.work ?? null, stage: f.stage ?? null, stageAt: f.stage_at ?? null,
          due: f.due ?? null, aimId: f.aim_id ?? null, progress: f.progress ?? null,
          lastTouched: touchAt.get(gid) ?? null, lastSkipped: skipAt.get(gid) ?? null,
          recentDays: [...(recent.get(gid) || [])].sort(),
        };
      });
    const energy = state.energy.get(dayKey(t));
    return { sections, items, energy: energy && !energy.d ? energy.f.level ?? null : null };
  }

  /* ---------- the things you can do on the phone, each the same edit the desktop makes ---------- */

  const touchedToday = (gid) => live('touches').some(([, r]) => r.f.item_id === gid && r.f.day === dayKey(now()));
  const item = (gid) => { const r = state.items.get(gid); if (!r || r.d) throw new Error('That card is gone'); return r.f; };

  const actions = {
    addSection(name) {
      name = String(name || '').trim().slice(0, 40);
      if (!name) throw new Error('Section name is empty');
      const existing = live('sections').find(([, r]) => r.f.name === name);
      if (existing) return existing[0];
      const pos = Math.max(-1, ...live('sections').map(([, r]) => r.f.position ?? 0)) + 1;
      return create('sections', { name, position: pos, created_at: now() });
    },
    /** A new card, like the desktop's addItem. Returns its gid. */
    addItem({ sectionId, title, priority = false, kind = 'project', due = null }) {
      title = String(title || '').trim().slice(0, 140);
      if (!title) throw new Error('Title is empty');
      if (!state.sections.get(sectionId) || state.sections.get(sectionId).d) throw new Error('Pick a section');
      return create('items', {
        section_id: sectionId, title, kind: kind === 'task' ? 'task' : 'project', priority: priority ? 1 : 0, created_at: now(),
        done_at: null, parked: 0, music: 0, due,
      });
    },
    /** Start: Ongoing, worked on today, and a press toward the starting streak (desktop startItem). */
    start(gid) {
      const f = item(gid), t = now();
      set('items', gid, { stage: 'ongoing', stage_at: t });
      if (!f.repeat_days && !touchedToday(gid)) create('touches', { item_id: gid, day: dayKey(t), at: t });
      create('starts', { item_id: gid, day: dayKey(t), at: t });
      return f.work || null;
    },
    /** Drag the bar (task.mjs progressUpdate's fields, in column names). Returns true if it finished the card. */
    setProgress(gid, fields, done) {
      const t = now();
      const cols = {};
      if ('progress' in fields) cols.progress = fields.progress;
      if ('doneAt' in fields) cols.done_at = fields.doneAt;
      if ('stage' in fields) cols.stage = fields.stage;
      if ('stageAt' in fields) cols.stage_at = fields.stageAt;
      if (done) cols.done_at = t;
      set('items', gid, cols);
      return !!done;
    },
    finish(gid) { item(gid); set('items', gid, { done_at: now(), progress: 100 }); },
    reopen(gid) { item(gid); set('items', gid, { done_at: null }); },
    /** Tick a repeating card off for today, or untick it. */
    tick(gid, on = true) {
      item(gid);
      const t = now(), day = dayKey(t);
      if (on) { if (!touchedToday(gid)) create('touches', { item_id: gid, day, at: t }); return; }
      for (const [tg, r] of live('touches')) if (r.f.item_id === gid && r.f.day === day) remove('touches', tg);
    },
    /** "Not now": hide it from Up next for a few hours (a skip, as on the desktop). */
    skip(gid) {
      const t = now();
      create('skips', { item_id: gid, day: dayKey(t), at: t, energy: view().energy });
    },
    rename(gid, title) {
      title = String(title || '').trim().slice(0, 140);
      if (title) set('items', gid, { title });
    },
    setDue(gid, due) { set('items', gid, { due: due || null }); },
    /**
     * Delete a card and what hangs off it (the desktop cascades the same way). A delete sticks once it
     * syncs, so the screen waits a few seconds for Undo before calling this.
     */
    deleteItem(gid) {
      remove('items', gid);
      for (const t of ['touches', 'starts', 'skips', 'steps', 'nudges', 'stuck', 'sessions']) {
        for (const [g, r] of live(t)) if (r.f.item_id === gid) remove(t, g);
      }
    },
  };

  /** This phone's document, for the relay: the whole picture, like the desktop's own file. */
  function doc() {
    const tables = {};
    for (const t of TABLES) {
      const o = tables[t] = {};
      for (const [gid, row] of state[t]) o[gid] = row.d ? { f: row.f, t: row.t, d: row.d } : { f: row.f, t: row.t };
    }
    dirty = false;
    return JSON.stringify({ format: FORMAT, app: 'Nudge', device: deviceId, name: deviceName, schema, updatedAt: now(), tables });
  }

  /** Everything to keep between visits (IndexedDB). */
  function toJSON() {
    const tables = {};
    for (const t of TABLES) tables[t] = Object.fromEntries(state[t]);
    return { tables, clock: lastMs, schema, devices: Object.fromEntries(devices) };
  }

  return {
    merge, view, actions, doc, toJSON, set, remove,
    get dirty() { return dirty; },
    /** Other devices this phone has heard from: [{ id, name, updatedAt }]. */
    devices: () => [...devices].map(([id, d]) => ({ id, ...d })),
    /** True before anything has arrived (a brand-new phone). */
    get empty() { return TABLES.every((t) => state[t].size === 0); },
  };
}
