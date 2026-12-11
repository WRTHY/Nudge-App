// The focus screen: the painting pool (main process) and how a painting is pieced together.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { areaInside, revealRadius, studyFor, STUDIES } from '../src/renderer/cover.mjs';

const require = createRequire(import.meta.url);
const { createArt, fits, POOL } = require('../src/main/art.js');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nudge-art-'));
const json = (body, ok = true) => ({ ok, status: ok ? 200 : 503, json: async () => body });
const jpeg = () => ({ ok: true, status: 200, arrayBuffer: async () => new Uint8Array(4000).fill(7).buffer });
const works = (n, from = 1) => Array.from({ length: n }, (_, i) => ({ id: from + i, title: `Work ${from + i}`, artist_title: 'Georges Seurat', date_display: '1884', image_id: `img${from + i}`, thumbnail: { width: 300, height: 200 } }));

function fakeMuseum(data) {
  const calls = [];
  const fetch = async (url) => {
    calls.push(url);
    if (url.includes('/search')) return json({ data, config: { iiif_url: 'https://iiif.test' } });
    return jpeg();
  };
  return { fetch, calls };
}

test('fills a pool of public-domain paintings on disk, asking only for public-domain works', async () => {
  const dir = tmp();
  const museum = fakeMuseum(works(20));
  const art = createArt({ dir, fetch: museum.fetch });
  assert.equal(await art.fill(), POOL);
  const search = decodeURIComponent(museum.calls[0].split('params=')[1]);
  assert.match(search, /"is_public_domain":true/);
  assert.ok(museum.calls.some((u) => u.startsWith('https://iiif.test/img') && u.endsWith('/full/1686,/0/default.jpg')));
  assert.equal(fs.readdirSync(path.join(dir, 'art')).filter((f) => f.endsWith('.jpg')).length, POOL);
});

test('next() hands out the painting shown longest ago, as a data URL with its credit', async () => {
  const dir = tmp();
  let t = 1000;
  const art = createArt({ dir, fetch: fakeMuseum(works(3)).fetch, now: () => t++ });
  await art.fill();
  const seen = [art.next(), art.next(), art.next()].map((p) => p.id);
  assert.equal(new Set(seen).size, 3);
  const p = art.next();
  assert.equal(p.id, seen[0]);
  assert.match(p.src, /^data:image\/jpeg;base64,/);
  assert.equal(p.artist, 'Georges Seurat');
});

test('offline or failing, it never throws: no painting yet means the window paints its own', async () => {
  const down = createArt({ dir: tmp(), fetch: async () => { throw new Error('offline'); } });
  assert.equal(await down.fill(), 0);
  assert.equal(down.next(), null);
  const busy = createArt({ dir: tmp(), fetch: async () => json({}, false) });
  assert.equal(await busy.fill(), 0);
  const tests = createArt({ dir: tmp(), fetch: async () => { throw new Error('should not be called'); }, offline: true });
  assert.equal(await tests.fill(), 0);
});

test('falls back to a broader search when the famous-paintings one comes back empty', async () => {
  const calls = [];
  const fetch = async (url) => {
    calls.push(url);
    if (url.includes('/search')) return json({ data: calls.length === 1 ? [] : works(2) });
    return jpeg();
  };
  const art = createArt({ dir: tmp(), fetch });
  assert.equal(await art.fill(), 2);
  assert.equal(calls.filter((u) => u.includes('/search')).length, 2);
});

test('skips works with no image and very tall or very wide ones', () => {
  assert.equal(fits({ image_id: null }), false);
  assert.equal(fits({ image_id: 'a', thumbnail: { width: 100, height: 400 } }), false);
  assert.equal(fits({ image_id: 'a', thumbnail: { width: 1000, height: 300 } }), false);
  assert.equal(fits({ image_id: 'a', thumbnail: { width: 400, height: 300 } }), true);
  assert.equal(fits({ image_id: 'a' }), true);
});

test('the share of the picture inside the oval: none at the centre, all once it reaches the corners', () => {
  assert.equal(areaInside(0), 0);
  assert.ok(Math.abs(areaInside(Math.SQRT1_2) - Math.PI / 4) < 1e-9); // touches the middle of each side
  assert.equal(areaInside(1), 1);
  assert.equal(areaInside(3), 1);
  for (let r = 0.05; r < 1; r += 0.05) assert.ok(areaInside(r) < areaInside(r + 0.05) || areaInside(r) === 1);
});

test('the focus grows evenly with time: half the time, about half the picture in focus', () => {
  const plain = (p) => revealRadius(p, 0); // with no soft edge, the half-sharp line is the whole story
  for (const p of [0.1, 0.25, 0.5, 0.75, 0.9]) assert.ok(Math.abs(areaInside(plain(p)) - p) < 0.01, `at ${p}`);
});

test('all obscured at the start, every corner sharp at the end, and it only ever grows', () => {
  const f = 0.4;
  assert.ok(revealRadius(0, f) + f / 2 <= 1e-9, 'not even the soft edge has reached the centre yet');
  assert.ok(revealRadius(0.02, f) + f / 2 > 0, 'but it starts coming in right away');
  assert.ok(Math.abs(revealRadius(1, f) - f / 2 - 1) < 1e-6, 'the soft edge has cleared the corners');
  let last = -1;
  for (let i = 0; i <= 200; i++) { const r = revealRadius(i / 200, f); assert.ok(r > last, `grows at ${i}`); last = r; }
  assert.equal(revealRadius(-1, f), revealRadius(0, f));
  assert.equal(revealRadius(5, f), revealRadius(1, f));
});

test('a session keeps the same colour study', () => {
  assert.equal(studyFor(12345), studyFor(12345));
  assert.ok(STUDIES.includes(studyFor(-3)));
});
