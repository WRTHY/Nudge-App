// Art for the focus screen: public-domain paintings from the Art Institute of Chicago's open API
// (free, no key, CC0 images). A small pool is downloaded in the background and kept on disk, so a
// focus session never waits on the network and works offline once the pool has been filled.
// With nothing cached (first run offline), the renderer paints its own colour study instead.

const fs = require('fs');
const path = require('path');

const API = 'https://api.artic.edu/api/v1/artworks/search';
const FIELDS = ['id', 'title', 'artist_title', 'date_display', 'image_id', 'thumbnail'];
const POOL = 12;        // paintings kept on disk
const HEADERS = { 'AIC-User-Agent': 'Nudge desktop focus app', Accept: 'application/json' };

const filters = (...extra) => ({ bool: { filter: [{ term: { is_public_domain: true } }, ...extra] } });
/** Most famous first: the museum's highlighted paintings, then any public-domain painting. */
const QUERIES = [
  filters({ term: { is_boosted: true } }, { term: { 'artwork_type_title.keyword': 'Painting' } }),
  filters({ term: { 'artwork_type_title.keyword': 'Painting' } }),
  filters({ term: { is_boosted: true } }),
];

/** Keep landscape-ish works that fill a window well; skip tall, narrow ones. */
function fits(a) {
  if (!a || !a.image_id) return false;
  const t = a.thumbnail;
  if (!t || !t.width || !t.height) return true;
  const r = t.width / t.height;
  return r >= 0.6 && r <= 2.4;
}

function createArt({ dir, fetch, now = () => Date.now(), offline = false }) {
  const artDir = path.join(dir, 'art');
  const poolFile = path.join(artDir, 'pool.json');
  let filling = null;

  const read = () => { try { return JSON.parse(fs.readFileSync(poolFile, 'utf8')).filter((p) => fs.existsSync(path.join(artDir, p.file))); } catch { return []; } };
  const write = (pool) => { fs.mkdirSync(artDir, { recursive: true }); fs.writeFileSync(poolFile, JSON.stringify(pool, null, 2)); };

  async function search(page) {
    for (const query of QUERIES) {
      const params = encodeURIComponent(JSON.stringify({ query, fields: FIELDS, limit: 40, page }));
      const res = await fetch(`${API}?params=${params}`, { headers: HEADERS });
      if (!res.ok) throw new Error(`The museum said ${res.status}`);
      const body = await res.json();
      const found = (body.data || []).filter(fits);
      if (found.length) return { found, iiif: (body.config && body.config.iiif_url) || 'https://www.artic.edu/iiif/2' };
    }
    return { found: [], iiif: '' };
  }

  async function download(iiif, a) {
    for (const size of ['1686,', '843,']) {
      const res = await fetch(`${iiif}/${a.image_id}/full/${size}/0/default.jpg`, { headers: { 'AIC-User-Agent': HEADERS['AIC-User-Agent'] } });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 1000) continue;
      const file = `${a.id}.jpg`;
      fs.mkdirSync(artDir, { recursive: true });
      fs.writeFileSync(path.join(artDir, file), buf);
      return file;
    }
    return null;
  }

  /** Top the pool up to POOL paintings. Quiet on failure: it tries again next time. */
  function fill() {
    if (offline) return Promise.resolve(read().length);
    if (filling) return filling;
    filling = (async () => {
      try {
        let pool = read();
        if (pool.length >= POOL) return pool.length;
        const { found, iiif } = await search(1 + (pool.length % 3));
        const have = new Set(pool.map((p) => p.id));
        for (const a of found.sort(() => Math.random() - 0.5)) {
          if (pool.length >= POOL) break;
          if (have.has(a.id)) continue;
          const file = await download(iiif, a).catch(() => null);
          if (!file) continue;
          pool = [...pool, { id: a.id, title: a.title || 'Untitled', artist: a.artist_title || '', date: a.date_display || '', file, shownAt: null }];
          write(pool);
        }
        return pool.length;
      } catch {
        return read().length;
      } finally {
        filling = null;
      }
    })();
    return filling;
  }

  /**
   * The painting for the next focus session: the one shown longest ago (never-shown first).
   * Once every painting has had a turn, the oldest is swapped out so the pool keeps changing.
   */
  function next() {
    const pool = read();
    if (!pool.length) { fill(); return null; }
    const pick = [...pool].sort((a, b) => (a.shownAt || 0) - (b.shownAt || 0))[0];
    const seenAll = pool.every((p) => p.shownAt);
    const updated = pool.map((p) => (p.id === pick.id ? { ...p, shownAt: now() } : p));
    if (seenAll && pool.length >= POOL) {
      const oldest = updated.filter((p) => p.id !== pick.id).sort((a, b) => a.shownAt - b.shownAt)[0];
      if (oldest) { try { fs.unlinkSync(path.join(artDir, oldest.file)); } catch { /* gone already */ } }
      write(updated.filter((p) => !oldest || p.id !== oldest.id));
    } else {
      write(updated);
    }
    fill();
    const data = fs.readFileSync(path.join(artDir, pick.file));
    return { id: pick.id, title: pick.title, artist: pick.artist, date: pick.date, src: `data:image/jpeg;base64,${data.toString('base64')}` };
  }

  return { fill, next, count: () => read().length };
}

module.exports = { createArt, fits, QUERIES, POOL };
