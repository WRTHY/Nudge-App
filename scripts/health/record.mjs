// Test health: turn one CI run's results into a row of history, then redraw the dashboard.
//
//   node scripts/health/record.mjs --results <dir> --out <dir> --sha <sha> --run <url> [--date <iso>]
//
// <dir> holds whatever the run produced (any may be missing):
//   unit-results/junit.xml, unit-results/lcov.info      from `npm run test:ci`
//   e2e-results/e2e.json                                Playwright's JSON report from the e2e job
//   mutation-report-<target>/mutation.json              Stryker reports from the Mutation workflow
//
// <out> is a checkout of the `health` branch. This updates history.json there, writes shields.io
// badge files to badges/, and rewrites README.md with charts of the trends. No dependencies.

import fs from 'node:fs';
import path from 'node:path';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const results = path.resolve(arg('results', 'health-input'));
const out = path.resolve(arg('out', 'health'));
const sha = arg('sha', 'local');
const runUrl = arg('run', '');
const date = arg('date', new Date().toISOString());
const REPO = `https://github.com/${process.env.GITHUB_REPOSITORY || 'WRTHY/desktop-task-tracker'}`;
const KEEP = 400; // rows of history kept; the charts show the last 30
const SHOWN = 30;

const read = (...p) => { const f = path.join(results, ...p); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null; };

function unit() {
  const xml = read('unit-results', 'junit.xml');
  if (!xml) return null;
  const tests = (xml.match(/<testcase\b/g) || []).length;
  const failed = (xml.match(/<failure\b/g) || []).length;
  const skipped = (xml.match(/<skipped\b/g) || []).length;
  let found = 0, hit = 0, foundBranches = 0, hitBranches = 0;
  for (const line of (read('unit-results', 'lcov.info') || '').split('\n')) {
    const [k, v] = line.split(':');
    if (k === 'LF') found += Number(v); else if (k === 'LH') hit += Number(v);
    else if (k === 'BRF') foundBranches += Number(v); else if (k === 'BRH') hitBranches += Number(v);
  }
  return {
    tests, failed, skipped,
    lines: found ? round((100 * hit) / found) : null,
    branches: foundBranches ? round((100 * hitBranches) / foundBranches) : null,
  };
}

function e2e() {
  const text = read('e2e-results', 'e2e.json');
  if (!text) return null;
  const report = JSON.parse(text);
  const s = report.stats;
  const slow = [];
  const walk = (suite, titles) => {
    for (const spec of suite.specs || []) {
      for (const t of spec.tests) {
        const ms = (t.results || []).reduce((sum, r) => sum + (r.duration || 0), 0);
        slow.push({ name: [...titles, spec.title].join(' › '), file: spec.file, seconds: round(ms / 1000), flaky: t.status === 'flaky' });
      }
    }
    for (const c of suite.suites || []) walk(c, [...titles, c.title]);
  };
  for (const f of report.suites || []) walk(f, []);
  return {
    tests: s.expected + s.unexpected + s.flaky + s.skipped,
    passed: s.expected, failed: s.unexpected, flaky: s.flaky, skipped: s.skipped,
    minutes: round(s.duration / 60000),
    flakyTests: slow.filter((t) => t.flaky).map((t) => `${t.file} › ${t.name}`),
    slowest: slow.sort((a, b) => b.seconds - a.seconds).slice(0, 5),
  };
}

function mutation() {
  if (!fs.existsSync(results)) return null;
  const targets = {};
  for (const dir of fs.readdirSync(results).filter((d) => d.startsWith('mutation-report-'))) {
    const file = path.join(results, dir, 'mutation.json');
    if (!fs.existsSync(file)) continue;
    const c = { Killed: 0, Timeout: 0, Survived: 0, NoCoverage: 0 };
    for (const f of Object.values(JSON.parse(fs.readFileSync(file, 'utf8')).files)) for (const m of f.mutants) if (m.status in c) c[m.status]++;
    targets[dir.replace('mutation-report-', '')] = { killed: c.Killed + c.Timeout, survived: c.Survived, noCoverage: c.NoCoverage };
  }
  return Object.keys(targets).length ? { targets } : null;
}

const round = (n) => Math.round(n * 10) / 10;

// ---- history ----
fs.mkdirSync(path.join(out, 'badges'), { recursive: true });
const historyFile = path.join(out, 'history.json');
const history = fs.existsSync(historyFile) ? JSON.parse(fs.readFileSync(historyFile, 'utf8')) : [];
const row = { date, sha: sha.slice(0, 7), run: runUrl, unit: unit(), e2e: e2e(), mutation: mutation() };
if (row.unit || row.e2e || row.mutation) history.push(row);
while (history.length > KEEP) history.shift();
fs.writeFileSync(historyFile, JSON.stringify(history, null, 1));

// Latest known value of each kind (a mutation run doesn't carry unit results, and so on).
const latest = (key) => [...history].reverse().find((r) => r[key]);
// Mutation targets run separately (PRs only run some), so the overall score merges each target's latest.
function mutationNow(rows = history) {
  const targets = {};
  for (const r of rows) for (const [name, t] of Object.entries(r.mutation?.targets || {})) targets[name] = { ...t, date: r.date };
  const killed = Object.values(targets).reduce((s, t) => s + t.killed, 0);
  const total = Object.values(targets).reduce((s, t) => s + t.killed + t.survived + t.noCoverage, 0);
  return { targets, score: total ? round((100 * killed) / total) : null };
}

// ---- badges (shields.io endpoint format) ----
const colour = (pct, good, ok) => (pct == null ? 'lightgrey' : pct >= good ? 'brightgreen' : pct >= ok ? 'yellow' : 'red');
const badge = (name, label, message, color) =>
  fs.writeFileSync(path.join(out, 'badges', `${name}.json`), JSON.stringify({ schemaVersion: 1, label, message: String(message), color }));
const U = latest('unit')?.unit, E = latest('e2e')?.e2e, M = mutationNow();
if (U) {
  badge('unit', 'unit tests', U.failed ? `${U.failed} of ${U.tests} failing` : `${U.tests} passing`, U.failed ? 'red' : 'brightgreen');
  badge('coverage', 'unit coverage', U.lines == null ? 'n/a' : `${U.lines}%`, colour(U.lines, 80, 60));
}
if (E) {
  badge('e2e', 'e2e tests', E.failed ? `${E.failed} of ${E.tests} failing` : `${E.passed + E.flaky} passing`, E.failed ? 'red' : 'brightgreen');
  // Flaky: tests that failed once and then passed on retry, over the last 10 e2e runs.
  const recent = history.filter((r) => r.e2e).slice(-10);
  const flaky = recent.reduce((s, r) => s + r.e2e.flaky, 0);
  badge('flaky', 'flaky (last 10 runs)', flaky, flaky === 0 ? 'brightgreen' : flaky <= 2 ? 'yellow' : 'red');
}
if (M.score != null) badge('mutation', 'e2e mutation score', `${M.score}%`, colour(M.score, 80, 60));

// ---- dashboard ----
const label = (r) => r.date.slice(5, 10);
function chart(title, key, series, { yMax, type = 'line' } = {}) {
  const rows = history.filter((r) => r[key]).slice(-SHOWN);
  if (rows.length < 2) return `_${title}: the chart starts after two runs._\n`;
  const lines = series.map((s) => `    ${type} [${rows.map((r) => s.value(r) ?? 0).join(', ')}]`).join('\n');
  const values = rows.flatMap((r) => series.map((s) => s.value(r) ?? 0));
  const top = yMax ?? Math.max(1, Math.ceil(Math.max(...values) * 1.15));
  return ['```mermaid', 'xychart-beta', `    title "${title}"`, `    x-axis [${rows.map((r) => `"${label(r)}"`).join(', ')}]`,
    `    y-axis 0 --> ${top}`, lines, '```',
    series.length > 1 ? `\n${series.map((s, i) => `${['First', 'Second', 'Third'][i]} line: ${s.name}.`).join(' ')}\n` : ''].join('\n');
}

const mutationHistory = history.map((r, i) => ({ date: r.date, mutation: r.mutation ? { score: mutationNow(history.slice(0, i + 1)).score } : null }));
const mutationChart = (() => {
  const rows = mutationHistory.filter((r) => r.mutation).slice(-SHOWN);
  if (rows.length < 2) return '_Mutation score: the chart starts after two runs._\n';
  return ['```mermaid', 'xychart-beta', '    title "E2E mutation score (%)"', `    x-axis [${rows.map((r) => `"${label(r)}"`).join(', ')}]`,
    '    y-axis 0 --> 100', `    line [${rows.map((r) => r.mutation.score ?? 0).join(', ')}]`, '```', ''].join('\n');
})();

const lastRun = history[history.length - 1];
const md = [];
md.push('# Nudge test health', '');
md.push(`Written by the [Health workflow](${REPO}/actions/workflows/health.yml) after each CI or Mutation run on \`main\`. Don't edit by hand: [\`scripts/health/record.mjs\`](${REPO}/blob/main/scripts/health/record.mjs) on \`main\` rewrites it.`, '');
md.push(`Last updated ${date.slice(0, 16).replace('T', ' ')} UTC from [${lastRun?.sha ?? sha.slice(0, 7)}](${REPO}/commit/${sha})${runUrl ? ` ([run](${runUrl}))` : ''}.`, '');
md.push('| | Now | What it means |', '|---|---|---|');
if (U) md.push(`| Unit tests | ${U.tests - U.failed} / ${U.tests} passing | Logic in isolation: scoring, rhythm, the data layer, the AI client |`);
if (U) md.push(`| Unit line coverage | ${U.lines ?? 'n/a'}% (branches ${U.branches ?? 'n/a'}%) | Lines covered in the modules the unit tests load (UI glue is left to e2e) |`);
if (E) md.push(`| E2E tests | ${E.passed + E.flaky} / ${E.tests} passing | Playwright driving the real Electron app on Windows |`);
if (E) md.push(`| E2E flaky | ${E.flaky} in the last run | Failed, then passed on the retry. Should be 0 |`);
if (E) md.push(`| E2E duration | ${E.minutes} min | Whole suite, 2 workers |`);
if (M.score != null) md.push(`| E2E mutation score | ${M.score}% | Share of deliberate bugs the e2e specs catch ([how](${REPO}/blob/main/e2e/mutation/README.md)) |`);
md.push('');

md.push('## Trends', '');
md.push(chart('Tests', 'e2e', [{ name: 'e2e tests', value: (r) => r.e2e?.tests }]), '');
md.push(chart('Unit tests', 'unit', [{ name: 'unit tests', value: (r) => r.unit?.tests }]), '');
md.push(chart('Unit line coverage (%)', 'unit', [{ name: 'lines', value: (r) => r.unit?.lines }], { yMax: 100 }), '');
md.push(chart('E2E suite duration (minutes)', 'e2e', [{ name: 'minutes', value: (r) => r.e2e?.minutes }]), '');
md.push(chart('Flaky e2e tests per run', 'e2e', [{ name: 'flaky', value: (r) => r.e2e?.flaky }], { type: 'bar' }), '');
md.push(mutationChart, '');

if (Object.keys(M.targets).length) {
  md.push('## Mutation score by area', '', 'Each target pairs app modules with the specs meant to cover them. *Not reached* means no test in those specs runs that code at all.', '');
  md.push('| Area | Score | Caught | Missed | Not reached | Last run |', '|---|---|---|---|---|---|');
  for (const [name, t] of Object.entries(M.targets).sort()) {
    const total = t.killed + t.survived + t.noCoverage;
    md.push(`| ${name} | ${total ? round((100 * t.killed) / total) : 'n/a'}% | ${t.killed} | ${t.survived} | ${t.noCoverage} | ${t.date.slice(0, 10)} |`);
  }
  md.push('');
}
if (E) {
  md.push('## Slowest e2e tests (last run)', '', '| Test | Seconds |', '|---|---|');
  for (const t of E.slowest) md.push(`| ${t.file} › ${t.name} | ${t.seconds} |`);
  md.push('');
  if (E.flakyTests.length) md.push('## Flaky in the last run', '', ...E.flakyTests.map((t) => `- ${t}`), '');
}
md.push('The raw numbers are in [`history.json`](history.json); badge data is in [`badges/`](badges).', '');
fs.writeFileSync(path.join(out, 'README.md'), md.join('\n'));
console.log(`Recorded ${[row.unit && 'unit', row.e2e && 'e2e', row.mutation && 'mutation'].filter(Boolean).join(', ') || 'nothing'} for ${sha.slice(0, 7)}.`);
