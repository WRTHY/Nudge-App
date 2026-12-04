// The focus screen: the painting pool (main process) and how a painting comes into focus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { revealStyle, studyFor, STUDIES } from '../src/renderer/cover.mjs';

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

test('the painting starts as a soft wash and ends sharp, full colour and full light', () => {
  const start = revealStyle(0), mid = revealStyle(0.5), end = revealStyle(1);
  assert.equal(start.blur, 36);
  assert.ok(mid.blur < start.blur && mid.blur > end.blur);
  assert.deepEqual(end, { blur: 0, saturate: 1, bright: 1, scale: 1 });
  assert.deepEqual(revealStyle(7), end);
  assert.deepEqual(revealStyle(-1), start);
});

test('a session keeps the same colour study', () => {
  assert.equal(studyFor(12345), studyFor(12345));
  assert.ok(STUDIES.includes(studyFor(-3)));
});
