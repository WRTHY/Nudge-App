// A Stryker test runner that runs the Playwright e2e specs against the Electron app.
//
// How a mutant gets switched on. Stryker compiles every mutant into the sandbox copy of the source
// at once, each behind `if (activeMutant === id)`. The main process reads the active id from the
// __STRYKER_ACTIVE_MUTANT__ environment variable, which Playwright passes through to Electron. The
// renderer windows can't read the environment, so the runner writes the id into a small script
// (stryker-mutant.js) that each window in the sandbox loads before anything else.
//
// Coverage. In the dry run, every test records which mutants its app reached: the fixture reads
// Stryker's counters from the main process and every window before closing (see fixtures.ts,
// STRYKER_COVERAGE_DIR). Each test launches a fresh app, so a process's counters belong to that
// one test. Stryker then runs only the tests that reach a mutant, and skips mutants none reach.
//
// One mutant at a time (concurrency 1): the switch script lives in the shared sandbox.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { commonTokens, declareClassPlugin, PluginKind, tokens } from '@stryker-mutator/api/plugin';
import { DryRunStatus, MutantRunStatus, TestStatus } from '@stryker-mutator/api/test-runner';

const SWITCH = 'stryker-mutant.js';

export class PlaywrightElectronRunner {
  static inject = tokens(commonTokens.logger);

  constructor(logger) {
    this.log = logger;
    this.root = process.cwd(); // Stryker starts test runners inside the sandbox
    this.specs = (process.env.MUTATION_SPECS || '').split(',').filter(Boolean).map((s) => `e2e/specs/${s}.spec.ts`);
    this.work = fs.mkdtempSync(path.join(os.tmpdir(), 'nudge-mutation-'));
    // test id → its line in a Playwright --test-list file. Saved in the sandbox, because Stryker may
    // start a fresh runner process after the dry run.
    this.listFile = path.join(this.root, '.mutation-tests.json');
    this.listLines = new Map(fs.existsSync(this.listFile) ? JSON.parse(fs.readFileSync(this.listFile, 'utf8')) : []);
  }

  capabilities() { return { reloadEnvironment: true }; }

  async init() {
    if (!this.root.split(path.sep).includes('.stryker-tmp')) throw new Error('This runner edits HTML and only runs inside a Stryker sandbox.');
    const renderer = path.join(this.root, 'src', 'renderer');
    for (const html of fs.readdirSync(renderer).filter((f) => f.endsWith('.html'))) {
      const file = path.join(renderer, html);
      const text = fs.readFileSync(file, 'utf8');
      if (!text.includes(SWITCH)) fs.writeFileSync(file, text.replace('</head>', `  <script src="${SWITCH}"></script>\n</head>`));
    }
    this.setActive(undefined);
  }

  setActive(id) {
    const body = id === undefined ? '' : `(globalThis.__stryker__ = globalThis.__stryker__ || {}).activeMutant = ${JSON.stringify(String(id))};\n`;
    fs.writeFileSync(path.join(this.root, 'src', 'renderer', SWITCH), body);
  }

  async dryRun({ timeout }) {
    const coverageDir = fs.mkdtempSync(path.join(this.work, 'coverage-'));
    const run = await this.playwright({ args: this.specs, env: { STRYKER_COVERAGE_DIR: coverageDir }, timeout, bail: false });
    if (run.timedOut) return { status: DryRunStatus.Timeout, reason: 'Initial run timed out' };
    if (!run.report) return { status: DryRunStatus.Error, errorMessage: run.output.slice(-4000) };
    const tests = this.results(run.report);
    if (!tests.length) return { status: DryRunStatus.Error, errorMessage: `No tests ran for ${this.specs.join(', ')}` };
    const perTest = {};
    for (const t of tests) {
      const file = path.join(coverageDir, `${t.id}.json`);
      perTest[t.id] = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    }
    fs.writeFileSync(this.listFile, JSON.stringify([...this.listLines]));
    if (process.env.MUTATION_REACH_FILE) this.writeReach(tests, perTest);
    return { status: DryRunStatus.Complete, tests, mutantCoverage: { static: {}, perTest } };
  }

  async mutantRun({ activeMutant, testFilter, timeout, disableBail }) {
    this.setActive(activeMutant.id);
    try {
      let args = this.specs;
      if (testFilter) {
        const list = path.join(this.work, 'tests.txt');
        fs.writeFileSync(list, testFilter.map((id) => this.listLines.get(id)).filter(Boolean).join('\n') + '\n');
        args = ['--test-list', list];
        if (!testFilter.every((id) => this.listLines.has(id))) args = this.specs; // unknown id: run them all
      }
      const run = await this.playwright({ args, env: { __STRYKER_ACTIVE_MUTANT__: String(activeMutant.id) }, timeout, bail: !disableBail });
      if (run.timedOut) return { status: MutantRunStatus.Timeout, reason: `Took longer than ${timeout} ms` };
      // No report means Playwright itself fell over, not a test: an error, which doesn't count either way.
      if (!run.report) return { status: MutantRunStatus.Error, errorMessage: run.output.slice(-1000) };
      const tests = this.results(run.report);
      if (testFilter?.length && !tests.length) return { status: MutantRunStatus.Error, errorMessage: 'The selected tests were not found' };
      const failed = tests.filter((t) => t.status === TestStatus.Failed);
      const ran = tests.filter((t) => t.status !== TestStatus.Skipped);
      const duration = ran.reduce((sum, t) => sum + t.timeSpentMs, 0);
      if (failed.length) return { status: MutantRunStatus.Killed, killedBy: failed.map((t) => t.id), failureMessage: failed[0].failureMessage, nrOfTests: ran.length, duration };
      return { status: MutantRunStatus.Survived, nrOfTests: ran.length, duration };
    } finally {
      this.setActive(undefined);
    }
  }

  /**
   * `run.mjs --reach`: which spec files reach which mutants. Used to pick a target's specs from
   * evidence rather than by name (a spec that never touches the code can't kill its mutants).
   */
  writeReach(tests, perTest) {
    // Which source file each mutant id lives in, read from the instrumented sandbox copy.
    const fileOf = {};
    const walkDir = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walkDir(p);
        else if (/\.(m?js)$/.test(e.name)) {
          for (const m of fs.readFileSync(p, 'utf8').matchAll(/stryCov_\w+\(([^)]*)\)/g)) {
            for (const id of m[1].match(/\d+/g) || []) fileOf[id] = path.relative(this.root, p).split(path.sep).join('/');
          }
        }
      }
    };
    walkDir(path.join(this.root, 'src'));
    const reach = {}; // file → spec → mutant ids reached
    for (const t of tests) {
      const spec = path.basename(t.fileName).replace(/\.spec\.ts$/, '');
      for (const id of Object.keys(perTest[t.id] || {})) {
        const file = fileOf[id] || '?';
        ((reach[file] ||= {})[spec] ||= new Set()).add(id);
      }
    }
    const total = {};
    for (const id of Object.keys(fileOf)) total[fileOf[id]] = (total[fileOf[id]] || 0) + 1;
    const out = Object.fromEntries(Object.entries(reach).map(([f, specs]) => [f, Object.fromEntries(Object.entries(specs).map(([k, v]) => [k, [...v]]))]));
    fs.writeFileSync(process.env.MUTATION_REACH_FILE, JSON.stringify({ total, reach: out }));
  }

  async dispose() { fs.rmSync(this.work, { recursive: true, force: true }); }

  /** Flatten Playwright's JSON report into Stryker test results, and remember how to select each test. */
  results(report) {
    const out = [];
    const walk = (suite, titles) => {
      for (const spec of suite.specs || []) {
        const name = [...titles, spec.title].join(' › ');
        this.listLines.set(spec.id, `${spec.file} › ${name}`);
        for (const test of spec.tests) {
          const results = test.results || [];
          const last = results[results.length - 1];
          const base = { id: spec.id, name, fileName: path.join('e2e', 'specs', spec.file), timeSpentMs: results.reduce((s, r) => s + (r.duration || 0), 0), startPosition: { line: spec.line - 1, column: spec.column } };
          if (!last || last.status === 'skipped') out.push({ ...base, status: TestStatus.Skipped });
          else if (last.status === 'passed') out.push({ ...base, status: TestStatus.Success });
          else out.push({ ...base, status: TestStatus.Failed, failureMessage: (last.error?.message || last.status).slice(0, 2000) });
        }
      }
      for (const child of suite.suites || []) walk(child, [...titles, child.title]);
    };
    for (const fileSuite of report.suites || []) walk(fileSuite, []);
    return out;
  }

  /** Run Playwright once and return its JSON report (null if it crashed before writing one). */
  playwright({ args, env, timeout, bail }) {
    const reportFile = path.join(this.work, `report-${Date.now()}.json`);
    const childEnv = { ...process.env, ...env, PLAYWRIGHT_JSON_OUTPUT_NAME: reportFile };
    delete childEnv.CI; // no retries and no CI reporters: the first failure is the answer
    if (!env.__STRYKER_ACTIVE_MUTANT__) delete childEnv.__STRYKER_ACTIVE_MUTANT__;
    const cli = path.join(this.root, 'node_modules', '@playwright', 'test', 'cli.js');
    const argv = [cli, 'test', ...args, '--reporter=json', '--retries=0', ...(bail ? ['--max-failures=1'] : [])];
    return new Promise((resolve) => {
      const child = spawn(process.execPath, argv, { cwd: this.root, env: childEnv, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
      let output = '';
      child.stdout.on('data', (d) => { output += d; });
      child.stderr.on('data', (d) => { output += d; });
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        try { process.platform === 'win32' ? spawn('taskkill', ['/pid', String(child.pid), '/t', '/f']) : process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ }
      }, timeout);
      child.on('close', () => {
        clearTimeout(timer);
        let report = null;
        if (!timedOut && fs.existsSync(reportFile)) {
          try { report = JSON.parse(fs.readFileSync(reportFile, 'utf8')); } catch { /* half-written */ }
          fs.rmSync(reportFile, { force: true });
        }
        resolve({ timedOut, report, output });
      });
    });
  }
}

export const strykerPlugins = [declareClassPlugin(PluginKind.TestRunner, 'playwright-electron', PlaywrightElectronRunner)];
