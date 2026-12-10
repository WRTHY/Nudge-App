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

// The final frame of the launch animation: a white mark with a soft violet glow on a near-black
// violet ground (the "dark" motion palette), lit slightly above centre.
const DEFS = `<radialGradient id="g" cx=".5" cy=".46" r=".75">
  <stop offset="0" stop-color="#1A0B33"/><stop offset=".45" stop-color="#0A0514"/><stop offset="1" stop-color="#050208"/></radialGradient>`;

// inset: transparent margin around the tile (desktop icons keep one); mark: share of the tile the mark spans.
function icon({ size, inset = 0, radius = 0.225, mark = 0.78 }) {
  const t = size * (1 - 2 * inset), o = size * inset, sc = (t * mark) / (2 * E);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
  <defs>${DEFS}
    <clipPath id="tile"><rect x="${o}" y="${o}" width="${t}" height="${t}" rx="${t * radius}"/></clipPath>
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${size * 0.03}"/></filter></defs>
  <g clip-path="url(#tile)">
    <rect x="${o}" y="${o}" width="${t}" height="${t}" fill="url(#g)"/>
    <path fill="#7C4DFF" opacity=".75" filter="url(#glow)" transform="translate(${size / 2} ${size / 2}) scale(${sc})" d="${D}"/>
    <path fill="#fff" transform="translate(${size / 2} ${size / 2}) scale(${sc})" d="${D}"/>
  </g></svg>`;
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
