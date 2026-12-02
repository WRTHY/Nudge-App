// Mutation testing for the e2e suite: does each spec fail when the code it covers is broken?
//
//   npm run test:mutation                 every target
//   npm run test:mutation -- up-next      one target (see targets.mjs), or several
//   npm run test:mutation -- --list       list the targets
//   npm run test:mutation -- --changed origin/main
//                                         only targets whose source or specs changed since that ref
//   node e2e/mutation/run.mjs --matrix [--changed ref]   target names as JSON, for CI
//
// Runs Stryker once per target with a Playwright + Electron test runner (playwright-electron-runner.mjs). Results are incremental:
// reports/mutation/<target>/incremental.json remembers each mutant's result, so a rerun only
// tests mutants in code (or specs) that changed. Delete it, or pass --full, to start over.
// On Linux without a display, run it under `xvfb-run -a`.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { TARGETS, EXCLUDED_MUTATORS } from './targets.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const OUT = path.join(ROOT, 'reports', 'mutation');
const args = process.argv.slice(2);

if (args.includes('--list')) {
  for (const t of TARGETS) console.log(`${t.name.padEnd(10)} ${t.mutate.join(', ')}  →  ${t.specs.join(', ')}`);
  process.exit(0);
}

const changedRef = args.includes('--changed') ? args[args.indexOf('--changed') + 1] : null;
const names = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--changed');
const unknown = names.filter((n) => !TARGETS.some((t) => t.name === n));
if (unknown.length) { console.error(`Unknown target: ${unknown.join(', ')}. Try --list.`); process.exit(2); }
let chosen = names.length ? TARGETS.filter((t) => names.includes(t.name)) : TARGETS;

if (changedRef) {
  const diff = spawnSync('git', ['diff', '--name-only', `${changedRef}...HEAD`], { cwd: ROOT, encoding: 'utf8' });
  if (diff.status !== 0) { console.error(diff.stderr); process.exit(2); }
  const changed = new Set(diff.stdout.split('\n').filter(Boolean));
  const harness = [...changed].some((f) => f.startsWith('e2e/mutation/'));
  chosen = chosen.filter((t) => harness || [...t.mutate.map((f) => f.replace(/:\d.*$/, "")), ...t.specs.map((s) => `e2e/specs/${s}.spec.ts`)].some((f) => changed.has(f)));
}
if (args.includes('--matrix')) { console.log(JSON.stringify(chosen.map((t) => t.name))); process.exit(0); }
if (!chosen.length) { console.log('No mutation targets affected.'); process.exit(0); }

function configFor(t) {
  const dir = path.join(OUT, t.name);
  fs.mkdirSync(dir, { recursive: true });
  return {
    $schema: '../../../node_modules/@stryker-mutator/core/schema/stryker-schema.json',
    plugins: ['./e2e/mutation/playwright-electron-runner.mjs'],
    testRunner: 'playwright-electron',
    // Only the tests that reach a mutant run against it; mutants no test reaches are reported, not run.
    coverageAnalysis: 'perTest',
    // One Electron suite at a time: Playwright already runs the specs in parallel.
    concurrency: 1,
    mutate: t.mutate,
    mutator: { excludedMutations: t.excludedMutations ?? EXCLUDED_MUTATORS },
    ignorePatterns: ['dist', 'reports', 'test-results', 'playwright-report', 'blob-report'],
    incremental: !args.includes('--full'),
    incrementalFile: path.relative(ROOT, path.join(dir, 'incremental.json')),
    // A mutant that hangs a window shows up as a Playwright timeout long before this.
    timeoutMS: 60_000,
    reporters: ['clear-text', 'html', 'json', 'progress'],
    htmlReporter: { fileName: path.relative(ROOT, path.join(dir, 'index.html')) },
    jsonReporter: { fileName: path.relative(ROOT, path.join(dir, 'mutation.json')) },
    thresholds: { high: 80, low: 60, break: t.break ?? null },
    tempDirName: '.stryker-tmp',
    cleanTempDir: 'always',
  };
}

const rows = [];
let failed = false;
for (const t of chosen) {
  console.log(`\n=== ${t.name}: ${t.mutate.join(', ')} → ${t.specs.join(', ')} ===\n`);
  const file = path.join(OUT, t.name, 'stryker.config.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(configFor(t), null, 2));
  const started = Date.now();
  const run = spawnSync('npx', ['stryker', 'run', path.relative(ROOT, file)], {
    cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32',
    env: { ...process.env, MUTATION_SPECS: t.specs.join(',') },
  });
  const minutes = ((Date.now() - started) / 60_000).toFixed(1);
  if (run.status !== 0) failed = true;
  rows.push({ t, minutes, ok: run.status === 0, ...summarise(path.join(OUT, t.name, 'mutation.json')) });
}

function summarise(file) {
  if (!fs.existsSync(file)) return { counts: {}, survivors: [] };
  const report = JSON.parse(fs.readFileSync(file, 'utf8'));
  const counts = {};
  const survivors = [];
  for (const [name, f] of Object.entries(report.files)) {
    for (const m of f.mutants) {
      counts[m.status] = (counts[m.status] || 0) + 1;
      if (m.status === 'Survived') survivors.push(`${name}:${m.location.start.line} ${m.mutatorName} → \`${(m.replacement ?? '').replace(/\s+/g, ' ').slice(0, 60)}\``);
    }
  }
  return { counts, survivors };
}

// Detected / (detected + undetected). Timeouts count as detected; no-coverage and errors don't apply here.
const score = ({ Killed = 0, Timeout = 0, Survived = 0, NoCoverage = 0 }) => {
  const total = Killed + Timeout + Survived + NoCoverage;
  return total ? (100 * (Killed + Timeout)) / total : NaN;
};

const lines = ['| Target | Score | Killed | Timeout | Survived | Minutes | Gate |', '|---|---|---|---|---|---|---|'];
for (const r of rows) {
  const c = r.counts;
  lines.push(`| ${r.t.name} | ${score(c).toFixed(1)}% | ${c.Killed ?? 0} | ${c.Timeout ?? 0} | ${c.Survived ?? 0} | ${r.minutes} | ${r.ok ? `ok (≥ ${r.t.break ?? '—'})` : '**below threshold or error**'} |`);
}
const survivorList = rows.filter((r) => r.survivors.length).map((r) =>
  `\n<details><summary>${r.t.name}: ${r.survivors.length} surviving mutants</summary>\n\n${r.survivors.map((s) => `- ${s}`).join('\n')}\n</details>`).join('\n');
const summary = `## E2E mutation testing\n\n${lines.join('\n')}\n${survivorList}\n\nFull reports: reports/mutation/<target>/index.html\n`;
console.log(`\n${summary}`);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
process.exit(failed ? 1 : 0);
