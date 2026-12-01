// Local SQLite database, stored as a single file on disk.
// Uses sql.js (SQLite compiled to WebAssembly), so there is nothing native to build on Windows.

const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

const MIGRATIONS = [
  `CREATE TABLE sections (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL UNIQUE,
     position INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL
   );
   CREATE TABLE items (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     section_id INTEGER NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
     title TEXT NOT NULL,
     kind TEXT NOT NULL DEFAULT 'project' CHECK (kind IN ('project','task')),
     priority INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL,
     done_at INTEGER,
     snoozed_until TEXT
   );
   CREATE TABLE touches (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
     day TEXT NOT NULL,
     at INTEGER NOT NULL
   );
   CREATE INDEX touches_item ON touches(item_id, at);`,
];

const DEFAULT_SECTIONS = ['Work', 'Personal', 'Music'];

function localDay(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function openDatabase(file, { wasmPath, now = () => Date.now() } = {}) {
  const SQL = await initSqlJs(wasmPath ? { locateFile: () => wasmPath } : undefined);
  const exists = file && fs.existsSync(file);
  const db = exists ? new SQL.Database(fs.readFileSync(file)) : new SQL.Database();
  db.run('PRAGMA foreign_keys = ON;');

  const all = (sql, params = []) => {
    const st = db.prepare(sql);
    st.bind(params);
    const rows = [];
    while (st.step()) rows.push(st.getAsObject());
    st.free();
    return rows;
  };
  const one = (sql, params) => all(sql, params)[0];
  const run = (sql, params = []) => db.run(sql, params);

  // Writes go to a temp file first, then replace the real one, so a crash can't leave half a database.
  const persist = () => {
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, Buffer.from(db.export()));
    fs.renameSync(tmp, file);
  };
  const tx = (fn) => {
    run('BEGIN');
    try { const r = fn(); run('COMMIT'); persist(); return r; }
    catch (e) { run('ROLLBACK'); throw e; }
  };

  // migrations
  const version = one('PRAGMA user_version').user_version;
  if (version < MIGRATIONS.length) {
    tx(() => {
      for (let v = version; v < MIGRATIONS.length; v++) db.exec(MIGRATIONS[v]);
      run(`PRAGMA user_version = ${MIGRATIONS.length}`);
      if (version === 0) {
        DEFAULT_SECTIONS.forEach((name, i) =>
          run('INSERT INTO sections (name, position, created_at) VALUES (?, ?, ?)', [name, i, now()]));
      }
    });
  }

  const lastId = () => one('SELECT last_insert_rowid() AS id').id;

  const api = {
    snapshot() {
      const sections = all('SELECT id, name, position FROM sections ORDER BY position, id');
      const items = all(`
        SELECT i.id, i.section_id AS sectionId, i.title, i.kind, i.priority,
               i.created_at AS createdAt, i.done_at AS doneAt, i.snoozed_until AS snoozedUntil,
               (SELECT MAX(at) FROM touches t WHERE t.item_id = i.id) AS lastTouched,
               (SELECT COUNT(DISTINCT day) FROM touches t WHERE t.item_id = i.id AND t.at > ?) AS touches30
        FROM items i ORDER BY i.id`, [now() - 30 * 86400000]);
      return { sections, items };
    },

    addSection(name) {
      name = String(name || '').trim().slice(0, 40);
      if (!name) throw new Error('Section name is empty');
      return tx(() => {
        const pos = one('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM sections').p;
        run('INSERT INTO sections (name, position, created_at) VALUES (?, ?, ?)', [name, pos, now()]);
        return lastId();
      });
    },
    renameSection(id, name) {
      name = String(name || '').trim().slice(0, 40);
      if (!name) throw new Error('Section name is empty');
      tx(() => run('UPDATE sections SET name = ? WHERE id = ?', [name, id]));
    },
    deleteSection(id) {
      tx(() => run('DELETE FROM sections WHERE id = ?', [id]));
    },

    addItem({ sectionId, title, kind = 'project', priority = 0 }) {
      title = String(title || '').trim().slice(0, 140);
      if (!title) throw new Error('Title is empty');
      return tx(() => {
        run('INSERT INTO items (section_id, title, kind, priority, created_at) VALUES (?, ?, ?, ?, ?)',
          [sectionId, title, kind === 'task' ? 'task' : 'project', priority ? 1 : 0, now()]);
        return lastId();
      });
    },
    updateItem(id, fields) {
      const allowed = { title: 'title', sectionId: 'section_id', kind: 'kind', priority: 'priority', snoozedUntil: 'snoozed_until', doneAt: 'done_at' };
      const sets = [], vals = [];
      for (const [k, col] of Object.entries(allowed)) {
        if (k in fields) { sets.push(`${col} = ?`); vals.push(fields[k]); }
      }
      if (!sets.length) return;
      tx(() => run(`UPDATE items SET ${sets.join(', ')} WHERE id = ?`, [...vals, id]));
    },
    deleteItem(id) {
      tx(() => run('DELETE FROM items WHERE id = ?', [id]));
    },
    restoreItem(item, touches) {
      // used by Undo after a delete
      tx(() => {
        run(`INSERT INTO items (id, section_id, title, kind, priority, created_at, done_at, snoozed_until)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [item.id, item.sectionId, item.title, item.kind, item.priority, item.createdAt, item.doneAt ?? null, item.snoozedUntil ?? null]);
        for (const t of touches || []) run('INSERT INTO touches (item_id, day, at) VALUES (?, ?, ?)', [item.id, t.day, t.at]);
      });
    },
    touchesFor(id) {
      return all('SELECT day, at FROM touches WHERE item_id = ? ORDER BY at', [id]);
    },

    /** Log work today. One-off tasks are marked done. Returns the touch id (for undo). */
    touch(id) {
      return tx(() => {
        const t = now();
        run('INSERT INTO touches (item_id, day, at) VALUES (?, ?, ?)', [id, localDay(t), t]);
        const touchId = lastId();
        const item = one('SELECT kind FROM items WHERE id = ?', [id]);
        if (item && item.kind === 'task') run('UPDATE items SET done_at = ? WHERE id = ?', [t, id]);
        return touchId;
      });
    },
    /** Remove today's touches (and un-complete a task finished today). */
    untouchToday(id) {
      tx(() => {
        const today = localDay(now());
        run('DELETE FROM touches WHERE item_id = ? AND day = ?', [id, today]);
        run(`UPDATE items SET done_at = NULL WHERE id = ? AND done_at IS NOT NULL AND done_at >= ?`,
          [id, new Date(`${today}T00:00:00`).getTime()]);
      });
    },

    /** Full JSON export, for backups. */
    exportJson() {
      return {
        version: MIGRATIONS.length,
        exportedAt: new Date(now()).toISOString(),
        sections: all('SELECT * FROM sections'),
        items: all('SELECT * FROM items'),
        touches: all('SELECT * FROM touches'),
      };
    },

    close() { db.close(); },
    file,
  };
  return api;
}

module.exports = { openDatabase, localDay };
