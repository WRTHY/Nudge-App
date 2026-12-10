// Renders Nudge's app, tray and phone icons from the mark in build/brand/mark.svg.
// The mark is four quarter rings (R 100, r 59), each pivoted on a corner of a 41-unit square.
//
//   node scripts/build-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const D = fs.readFileSync(path.join(root, 'build/brand/mark.svg'), 'utf8').match(/ d="([^"]+)"/)[1];
const E = 120.5; // half the mark's width in its own units

// The app's hero purple (zones.css --hero, light): violet to deep purple at 150deg,
// with an orchid glow in the top right and a deep indigo pool in the bottom left.
const GRADIENT = `<linearGradient id="g" x1=".25" y1="0" x2=".75" y2="1">
  <stop offset="0" stop-color="#7C3AED"/><stop offset=".45" stop-color="#6D28D9"/><stop offset="1" stop-color="#4C1D95"/></linearGradient>
  <radialGradient id="glow" cx="1" cy="0" r=".9"><stop offset="0" stop-color="#F0ABFC" stop-opacity=".5"/><stop offset=".55" stop-color="#F0ABFC" stop-opacity="0"/></radialGradient>
  <radialGradient id="pool" cx="0" cy="1" r=".8"><stop offset="0" stop-color="#312E81" stop-opacity=".55"/><stop offset=".7" stop-color="#312E81" stop-opacity="0"/></radialGradient>`;

// inset: transparent margin around the tile (desktop icons keep one); mark: share of the tile the mark spans.
function icon({ size, inset = 0, radius = 0.225, mark = 0.78 }) {
  const t = size * (1 - 2 * inset), o = size * inset, sc = (t * mark) / (2 * E);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
  <defs>${GRADIENT}</defs>
  ${['g', 'glow', 'pool'].map((id) => `<rect x="${o}" y="${o}" width="${t}" height="${t}" rx="${t * radius}" fill="url(#${id})"/>`).join('')}
  <path fill="#fff" transform="translate(${size / 2} ${size / 2}) scale(${sc})" d="${D}"/></svg>`;
}

const OUT = [
  ['build/icon.svg', 'svg', { size: 1024, inset: 0.047 }],
  ['build/icon.png', 'png', { size: 1024, inset: 0.047 }],
  ['build/tray.png', 'png', { size: 64, inset: 0, mark: 0.84 }],
  // Phone icons are full bleed (the OS rounds them); the mark stays inside the maskable safe zone (80% circle).
  ['mobile/icons/icon-512.png', 'flat', { size: 512, radius: 0, mark: 0.74 }],
  ['mobile/icons/icon-192.png', 'flat', { size: 192, radius: 0, mark: 0.74 }],
  ['mobile/icons/icon-180.png', 'flat', { size: 180, radius: 0, mark: 0.74 }],
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, kind, opts] of OUT) {
  const svg = icon(opts);
  const dest = path.join(root, file);
  if (kind === 'svg') { fs.writeFileSync(dest, svg + '\n'); continue; }
  await page.setViewportSize({ width: opts.size, height: opts.size });
  await page.setContent(`<body style="margin:0;background:transparent">${svg}</body>`);
  // Phone icons are flat (no alpha); desktop icons keep a transparent margin.
  await page.screenshot({ path: dest, omitBackground: kind === 'png' });
}
await browser.close();
console.log('icons written');
