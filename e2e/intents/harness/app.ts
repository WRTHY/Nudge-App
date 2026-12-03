// Launch Nudge so the Playwright MCP server can drive it.
//
// Playwright MCP drives browsers. It has no Electron mode, and Playwright's own `_electron.launch()`
// keeps its connection to itself. Electron is Chromium underneath, though, so the app is started
// with `--remote-debugging-port=0` and the MCP server attaches over the Chrome DevTools Protocol
// (`--cdp-endpoint`). Each window (main, next-up strip, quick capture) shows up as a tab.
//
// Everything else matches the scripted suite: a fresh data folder per run (NUDGE_DATA_DIR), seeded
// with the app's own data layer, and the app's own AI client pointed at a dead local address so the
// agent's API key can never reach it.

import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { seedDatabase, type SeedFn } from '../../support/seed';
import { E2E_SETTINGS } from '../../fixtures';

const ROOT = path.resolve(__dirname, '../../..');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const electronPath = require('electron') as unknown as string;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { openDatabase } = require('../../../src/main/db') as {
  openDatabase: (file: string) => Promise<{ exportJson(): NudgeExport; close(): void }>;
};

/** Everything in the database, as `Settings → Data → Export backup` writes it. */
export interface NudgeExport {
  sections: Array<{ id: number; name: string }>;
  items: Array<{ id: number; section_id: number; title: string; kind: 'project' | 'task'; priority: number; done_at: number | null;
    next_step: string | null; focus_week: string | null; parked: number }>;
  touches: Array<{ item_id: number; day: string }>;
  metrics: Array<{ id: number; name: string; unit: string; kind: string; grp: string | null }>;
  entries: Array<{ metric_id: number; day: string; value: number }>;
  sessions: Array<{ item_id: number | null; started_at: number; ended_at: number | null; planned_min: number }>;
  skips: Array<{ item_id: number }>;
  moments: Array<{ kind: string; day: string }>;
  [table: string]: unknown;
}

export interface RunningApp {
  /** The DevTools endpoint the MCP server connects to, e.g. http://127.0.0.1:41234 */
  endpoint: string;
  dataDir: string;
  /** Read the saved database back. The app writes each change straight to disk, so this is current. */
  readBack(): Promise<NudgeExport>;
  /** What the app printed, for the report when something goes wrong. */
  log(): string;
  stop(): Promise<void>;
}

export async function launchApp(opts: { seed?: SeedFn; settings?: Record<string, unknown> } = {}): Promise<RunningApp> {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nudge-intent-'));
  fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({ ...E2E_SETTINGS, ...opts.settings }, null, 2));
  if (opts.seed) await seedDatabase(dataDir, opts.seed);

  const env: Record<string, string> = { ...(process.env as Record<string, string>) };
  for (const key of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ELECTRON_RUN_AS_NODE']) delete env[key];
  Object.assign(env, { NUDGE_DATA_DIR: dataDir, NODE_ENV: 'test', ANTHROPIC_BASE_URL: 'http://127.0.0.1:9' });

  const args = [ROOT, '--remote-debugging-port=0'];
  if (process.platform === 'linux') args.push('--no-sandbox', '--password-store=basic');
  const child = spawn(electronPath, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout!.on('data', (d) => { output += d; });

  const endpoint = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Nudge did not open a DevTools port within 30s.\n${output}`)), 30_000);
    child.stderr!.on('data', (d) => {
      output += d;
      const m = /DevTools listening on ws:\/\/([\d.]+:\d+)\//.exec(output);
      if (m) { clearTimeout(timer); resolve(`http://${m[1]}`); }
    });
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`Nudge exited (${code}) before it was ready.\n${output}`)); });
  });
  await waitForMainWindow(endpoint);

  return {
    endpoint,
    dataDir,
    log: () => output,
    readBack: () => readBack(dataDir),
    stop: () => stop(child, dataDir),
  };
}

/** The main window is a page whose URL ends in renderer/index.html. */
async function waitForMainWindow(endpoint: string) {
  const until = Date.now() + 30_000;
  while (Date.now() < until) {
    try {
      const pages = (await (await fetch(`${endpoint}/json/list`)).json()) as Array<{ type: string; url: string }>;
      if (pages.some((p) => p.type === 'page' && p.url.endsWith('/renderer/index.html'))) return;
    } catch { /* not listening yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('The main window did not open within 30s.');
}

async function readBack(dataDir: string): Promise<NudgeExport> {
  const file = path.join(dataDir, 'tracker.sqlite');
  // Open a copy: the data layer may migrate or write on open, and the app still owns the real file.
  const copy = path.join(dataDir, `readback-${Date.now()}.sqlite`);
  fs.copyFileSync(file, copy);
  const db = await openDatabase(copy);
  try { return db.exportJson(); } finally { db.close(); fs.rmSync(copy, { force: true }); }
}

async function stop(child: ChildProcess, dataDir: string) {
  if (child.exitCode === null) {
    const exited = new Promise((r) => child.once('exit', r));
    child.kill();
    await Promise.race([exited, new Promise((r) => setTimeout(r, 5_000))]);
    if (child.exitCode === null) child.kill('SIGKILL');
  }
  fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
