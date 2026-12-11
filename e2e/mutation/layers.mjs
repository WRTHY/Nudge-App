// The same mutants, tested by the unit tests, and the two layers' results put together.
//
// The e2e specs are not meant to pin every branch of the pure logic modules (scoring, smart adder,
// streak maths): the unit tests in test/ do that, in milliseconds. So an e2e-only score undersells
// the suite. The question that matters is "if this bug shipped, would any test fail?", and that's
// the combined score: a mutant counts as caught when the e2e specs or the unit tests kill it.
//
//   npm run test:mutation -- --unit       the unit tests against every target's mutants (a few minutes)
//   npm run test:mutation -- --combine    e2e + unit, from the reports already in reports/mutation/
//
// Both runs mutate the same files with the same mutators, so a mutant has the same file, place,
// mutator and replacement in both reports, and that is how they are matched.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CAUGHT = new Set(['Killed', 'Timeout']);
const COUNTED = new Set(['Killed', 'Timeout', 'Survived', 'NoCoverage']);
const files = (t) => t.mutate.map((m) => m.replace(/:\d.*$/, ''));
const key = (file, m) => [file, m.location.start.line, m.location.start.column, m.location.end.line, m.location.end.column, m.mutatorName, m.replacement ?? ''].join('|');

/** One Stryker run of the unit tests (node:test, through the TAP runner) over every target's files. */
export function runUnit({ root, out, targets, excluded, full }) {
  const dir = path.join(out, 'unit');
  fs.mkdirSync(dir, { recursive: true });
  const config = {
    $schema: '../../../node_modules/@stryker-mutator/core/schema/stryker-schema.json',
    plugins: ['@stryker-mutator/tap-runner'],
    testRunner: 'tap',
    tap: { testFiles: ['test/*.test.js', 'test/*.test.mjs'] },
    coverageAnalysis: 'perTest',
    mutate: [...new Set(targets.flatMap((t) => t.mutate))],
    mutator: { excludedMutations: excluded },
    ignorePatterns: ['dist', 'reports', 'test-results', 'playwright-report', 'blob-report', 'e2e'],
    incremental: !full,
    incrementalFile: path.relative(root, path.join(dir, 'incremental.json')),
    reporters: ['html', 'json', 'progress'],
    htmlReporter: { fileName: path.relative(root, path.join(dir, 'index.html')) },
    jsonReporter: { fileName: path.relative(root, path.join(dir, 'mutation.json')) },
    tempDirName: '.stryker-tmp-unit',
    cleanTempDir: 'always',
  };
  const file = path.join(dir, 'stryker.config.json');
  fs.writeFileSync(file, JSON.stringify(config, null, 2));
  const run = spawnSync('npx', ['stryker', 'run', path.relative(root, file)], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  return run.status === 0;
}

/** Each mutant's status in the unit run, by its file, place, mutator and replacement. */
export function unitIndex(unitReport) {
  const status = new Map();
  for (const [file, f] of Object.entries(unitReport?.files || {})) for (const m of f.mutants) status.set(key(file, m), m.status);
  return status;
}

/**
 * One e2e target's report against the unit index: counts, plus the mutants neither layer catches.
 * `only` limits it to the target's own files (Stryker reports list just those anyway).
 */
export function compareTarget(e2eReport, unitStatus, only = null) {
  const c = { total: 0, e2e: 0, unit: 0, either: 0, unmatched: 0 };
  const missed = [];
  for (const [file, f] of Object.entries(e2eReport.files)) {
    if (only && !only.includes(file)) continue;
    for (const m of f.mutants) {
      if (!COUNTED.has(m.status)) continue;
      c.total++;
      const u = unitStatus.get(key(file, m));
      if (u === undefined) c.unmatched++;
      const byE2e = CAUGHT.has(m.status), byUnit = CAUGHT.has(u);
      if (byE2e) c.e2e++;
      if (byUnit) c.unit++;
      if (byE2e || byUnit) c.either++;
      else missed.push(`${file}:${m.location.start.line} ${m.mutatorName} → \`${(m.replacement ?? '').replace(/\s+/g, ' ').slice(0, 60)}\``);
    }
  }
  return { counts: c, missed };
}

/** Per target: what the e2e specs catch, what the unit tests catch, and what either catches. */
export function combine({ out, targets }) {
  const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);
  const unit = read(path.join(out, 'unit', 'mutation.json'));
  const unitStatus = unitIndex(unit);
  const rows = [];
  const missed = []; // caught by neither: the real gaps
  for (const t of targets) {
    const e2e = read(path.join(out, t.name, 'mutation.json'));
    if (!e2e) continue;
    const r = compareTarget(e2e, unitStatus, files(t));
    rows.push({ name: t.name, ...r.counts });
    missed.push(...r.missed);
  }
  return { rows, missed, haveUnit: !!unit };
}

export function combinedMarkdown({ rows, missed, haveUnit }) {
  if (!rows.length) return '';
  const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(1)}%` : '–');
  const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
  const lines = [
    '## Mutation score by test layer',
    '',
    haveUnit ? 'A mutant is caught when a test fails because of it. **Any layer** is the share that the e2e specs or the unit tests catch: the bugs that could ship unnoticed are the rest.' : '_No unit-test report: run with `--unit` for the combined score._',
    '',
    '| Target | Mutants | E2E | Unit | Any layer |',
    '|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.name} | ${r.total} | ${pct(r.e2e, r.total)} | ${haveUnit ? pct(r.unit, r.total) : '–'} | ${haveUnit ? pct(r.either, r.total) : '–'} |`),
    `| **All** | ${sum('total')} | **${pct(sum('e2e'), sum('total'))}** | **${haveUnit ? pct(sum('unit'), sum('total')) : '–'}** | **${haveUnit ? pct(sum('either'), sum('total')) : '–'}** |`,
  ];
  if (haveUnit && sum('unmatched')) lines.push('', `${sum('unmatched')} e2e mutants had no unit-run twin (the reports come from different commits?).`);
  if (haveUnit && missed.length) lines.push('', `<details><summary>${missed.length} mutants no test catches</summary>\n\n${missed.map((s) => `- ${s}`).join('\n')}\n</details>`);
  return `${lines.join('\n')}\n`;
}
