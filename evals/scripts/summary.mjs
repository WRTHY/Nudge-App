// Turn promptfoo's JSON results into a small scorecard (Markdown), printed and, in CI, added to
// the job summary. Usage: node scripts/summary.mjs [results/*.json ...]
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from 'node:fs';

const files = process.argv.slice(2).length ? process.argv.slice(2) : ['results/starter.json', 'results/pasted.json'];
const pct = (x) => `${Math.round(x * 100)}%`;
const out = ['## Break it down: scored evals', ''];
const fails = [];

for (const f of files.filter((p) => existsSync(p))) {
  const data = JSON.parse(readFileSync(f, 'utf8'));
  const rows = data.results.results;
  const passed = rows.filter((r) => r.success).length;
  const metrics = {};
  for (const r of rows) for (const c of r.gradingResult?.componentResults ?? []) {
    const m = c.assertion?.metric;
    if (!m) continue;
    (metrics[m] ??= []).push(c.score ?? (c.pass ? 1 : 0));
  }
  out.push(`### ${data.config?.description ?? f}`, '', `**${passed}/${rows.length} cases pass** (${pct(rows.length ? passed / rows.length : 0)})`, '',
    '| Rubric check | Score |', '| --- | --- |',
    ...Object.entries(metrics).map(([m, s]) => `| ${m} | ${pct(s.reduce((a, b) => a + b, 0) / s.length)} |`), '');
  for (const r of rows.filter((x) => !x.success)) {
    const name = r.testCase?.description || r.vars?.title || '(case)';
    const why = (r.gradingResult?.componentResults ?? []).filter((c) => !c.pass).map((c) => c.reason).join('; ') || r.error;
    fails.push(`- **${name}**: ${why}`);
  }
}
if (fails.length) out.push('### Failing cases', '', ...fails, '');

const md = out.join('\n');
console.log(md);
mkdirSync('results', { recursive: true });
writeFileSync('results/scorecard.md', md);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
