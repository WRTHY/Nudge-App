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
import { E2E_SETTINGS } from '../../support/settings';
import { readBack } from '../../support/readback';

const ROOT = path.resolve(__dirname, '../../..');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const electronPath = require('electron') as unknown as string;

export type { NudgeExport } from '../../support/readback';
import type { NudgeExport } from '../../support/readback';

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


async function stop(child: ChildProcess, dataDir: string) {
  if (child.exitCode === null) {
    const exited = new Promise((r) => child.once('exit', r));
    child.kill();
    await Promise.race([exited, new Promise((r) => setTimeout(r, 5_000))]);
    if (child.exitCode === null) child.kill('SIGKILL');
  }
  fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
