// Builds Nudge's phone app into relay/public, where the relay serves it (see relay/wrangler.toml):
// mobile/ as it is, plus the desktop's own pure modules it shares (scoring, task cards, the theme),
// and a service worker stamped with a version so phones pick up each deploy.
//
//   node scripts/build-mobile.mjs [outDir]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] || path.join(root, 'relay', 'public'));
const SHARED = ['src/renderer/scoring.mjs', 'src/renderer/task.mjs', 'src/renderer/theme.css'];

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'shared'), { recursive: true });
fs.cpSync(path.join(root, 'mobile'), out, { recursive: true, filter: (src) => !src.endsWith('sw.js') });
// _headers is for Cloudflare (security headers), not a file the app asks for.
for (const f of SHARED) fs.copyFileSync(path.join(root, f), path.join(out, 'shared', path.basename(f)));

const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p); else files.push(path.relative(out, p).split(path.sep).join('/'));
  }
})(out);
files.sort();
const hash = crypto.createHash('sha256');
for (const f of files) hash.update(f).update(fs.readFileSync(path.join(out, f)));
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const stamp = `${version}-${hash.digest('hex').slice(0, 10)}`;
const sw = fs.readFileSync(path.join(root, 'mobile', 'sw.js'), 'utf8')
  .replace('__VERSION__', stamp)
  .replace('__FILES__', JSON.stringify(['./', ...files.filter((f) => f !== 'index.html' && f !== '_headers')], null, 2));
fs.writeFileSync(path.join(out, 'sw.js'), sw);
console.log(`Nudge phone app ${stamp}: ${files.length + 1} files in ${path.relative(process.cwd(), out) || '.'}`);
