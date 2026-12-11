// The focus screen: the painting pool (main process) and how a painting is pieced together.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { planStrokes, strokesDue, settle, seeded, PASSES, STROKES_BY, SETTLE_FROM, studyFor, STUDIES } from '../src/renderer/cover.mjs';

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

// A painting with a soft left-to-right brightness ramp, for planning strokes without a canvas.
const ramp = (u, v) => ({ r: u, g: v, b: 0.5, gx: 1, gy: 0 });
const small = [{ n: 60, w: [14, 22], len: [34, 70] }, { n: 200, w: [7, 12], len: [18, 40] }, { n: 600, w: [2.5, 5], len: [7, 18] }];

test('brushstrokes: nothing at the start, every stroke down before the end, and only ever more', () => {
  const strokes = planStrokes({ w: 720, h: 540, seed: 42, sample: ramp, passes: small });
  assert.equal(strokes.length, 860);
  assert.equal(strokesDue(strokes, 0), 0, 'a bare canvas the moment you start');
  assert.equal(strokesDue(strokes, -1), 0);
  assert.equal(strokesDue(strokes, STROKES_BY), strokes.length);
  assert.equal(strokesDue(strokes, 1), strokes.length);
  let last = 0;
  for (let i = 0; i <= 100; i++) { const n = strokesDue(strokes, i / 100); assert.ok(n >= last, `grows at ${i}`); last = n; }
  for (let i = 1; i < strokes.length; i++) assert.ok(strokes[i].at >= strokes[i - 1].at, 'in time order');
});

test('brushstrokes: broad strokes come first and spread out from the middle', () => {
  const strokes = planStrokes({ w: 720, h: 540, seed: 7, sample: ramp, passes: small });
  const first = strokes.slice(0, 60), last = strokes.slice(-60);
  const avg = (l, f) => l.reduce((t, s) => t + f(s), 0) / l.length;
  assert.ok(avg(first, (s) => s.width) > avg(last, (s) => s.width) * 2, 'broad first, fine last');
  const fromMiddle = (s) => Math.hypot(s.x - 360, s.y - 270);
  const early = strokes.filter((s) => s.width >= 14).slice(0, 20);
  const late = strokes.filter((s) => s.width >= 14).slice(-20);
  assert.ok(avg(early, fromMiddle) < avg(late, fromMiddle), 'the first broad strokes sit nearer the middle');
});

test('brushstrokes follow the forms: across the slope of the brightness', () => {
  const strokes = planStrokes({ w: 720, h: 540, seed: 3, sample: ramp, passes: small });
  // brightness rises left to right, so strokes run mostly up and down
  const upright = strokes.filter((s) => Math.abs(s.dy) > Math.abs(s.dx)).length;
  assert.ok(upright / strokes.length > 0.9);
});

test('brushstrokes: the same session paints the same way, and they scale with the canvas', () => {
  const a = planStrokes({ w: 720, h: 540, seed: 99, sample: ramp, passes: small });
  const b = planStrokes({ w: 720, h: 540, seed: 99, sample: ramp, passes: small });
  assert.deepEqual(a, b);
  const big = planStrokes({ w: 1440, h: 1080, seed: 99, sample: ramp, passes: small });
  assert.ok(Math.abs(big[0].width - a[0].width * 2) < 1e-9);
  assert.equal(seeded(5)(), seeded(5)());
  assert.equal(PASSES.length, 3);
});

test('the painting itself settles in over the last stretch only', () => {
  assert.equal(settle(0), 0);
  assert.equal(settle(SETTLE_FROM), 0);
  assert.equal(settle(1), 1);
  assert.equal(settle(2), 1);
  assert.ok(settle(0.85) > 0 && settle(0.85) < 1);
});

test('a session keeps the same colour study', () => {
  assert.equal(studyFor(12345), studyFor(12345));
  assert.ok(STUDIES.includes(studyFor(-3)));
});
