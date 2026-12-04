// Playwright fixtures for Nudge.
//
//  dataDir    a fresh temp folder per test (NUDGE_DATA_DIR), so no test sees another's data
//  seed       optional, per describe: `test.use({ seed: (s) => { ... } })` builds the database first
//  settings   settings.json written before launch (the next-up strip is off unless a test turns it on)
//  anthropic  a local mock of the Anthropic API; the app is always pointed at it
//  app        the launched Electron app, traced; trace + screenshot attached on failure
//  window     the main window (not the strip or the capture box)
//  nudge      the page object for the main window

import { test as base, expect, _electron as electron, type ElectronApplication, type Page, type TestInfo } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { seedDatabase, type SeedFn } from './support/seed';
import { MockAnthropic } from './support/mock-anthropic';
import { NudgePage } from './pages/NudgePage';

const ROOT = path.resolve(__dirname, '..');

/**
 * Settings every test starts from. Anything that follows the clock, rotates by day or depends on
 * past data is off: evening cards and nudges, daily variety, learned suggestions, celebrations
 * (and the badge banner) and the evening AI check-in. A test turns on what it covers.
 */
export const E2E_SETTINGS = {
  strip: false, theme: 'light', launch: false, windDown: false, nudgeStyle: 'off',
  novelty: false, learning: false, celebrations: false, checkIn: false, onboarded: true, dueReminder: 0, artFocus: false,
};

type Fixtures = {
  /** Wrapped in an object: Playwright would treat a bare function option as a fixture. Use `withData`. */
  seed: { build: SeedFn } | undefined;
  settings: Record<string, unknown>;
  dataDir: string;
  anthropic: MockAnthropic;
  app: ElectronApplication;
  window: Page;
  nudge: NudgePage;
  /** Quit and launch again on the same data folder; returns the new main window's page object. */
  relaunch: () => Promise<NudgePage>;
};

/** Wait for the main window: the strip ("Next up") and capture box are separate windows. */
export async function mainWindow(app: ElectronApplication): Promise<Page> {
  const isMain = (p: Page) => p.url().endsWith('/renderer/index.html');
  const existing = app.windows().find(isMain);
  const page = existing ?? (await app.waitForEvent('window', { predicate: isMain }));
  await page.waitForLoadState('domcontentloaded');
  return page;
}

export async function launch(dataDir: string, anthropic: MockAnthropic) {
  const args = [ROOT];
  // Linux CI containers run as root without a setuid sandbox; Windows doesn't need this.
  if (process.platform === 'linux') args.push('--no-sandbox', '--password-store=basic');
  const env: Record<string, string> = { ...(process.env as Record<string, string>) };
  delete env.ANTHROPIC_API_KEY;
  delete env.ELECTRON_RUN_AS_NODE;
  return electron.launch({
    args,
    env: { ...env, NUDGE_DATA_DIR: dataDir, ANTHROPIC_BASE_URL: anthropic.url, NODE_ENV: 'test' },
    timeout: 30_000,
  });
}

async function startTracing(app: ElectronApplication) {
  await app.context().tracing.start({ screenshots: true, snapshots: true, sources: true });
}

/** One launch of the app within a test. A test that relaunches has several runs; each keeps its own trace. */
interface Run { app: ElectronApplication; trace: string }
const runsOf = new WeakMap<TestInfo, Run[]>();

/**
 * Mutation testing only (npm run test:mutation): record which mutants this test's app reached, read
 * from Stryker's counters in the main process and every open window. Each test launches a fresh app,
 * so the counters belong to this test alone. See e2e/mutation/playwright-electron-runner.mjs.
 */
async function recordMutantCoverage(app: ElectronApplication, testInfo: TestInfo) {
  const dir = process.env.STRYKER_COVERAGE_DIR;
  if (!dir) return;
  type Coverage = { static?: Record<string, number>; perTest?: Record<string, Record<string, number>> } | undefined;
  const read = () => {
    const cov = (globalThis as { __stryker__?: { mutantCoverage?: unknown } }).__stryker__?.mutantCoverage;
    return cov ? JSON.parse(JSON.stringify(cov)) : undefined;
  };
  const all: Coverage[] = [await app.evaluate(read).catch(() => undefined)];
  for (const page of app.windows()) all.push(await page.evaluate(read).catch(() => undefined));
  const file = path.join(dir, `${testInfo.testId}.json`);
  const hits: Record<string, number> = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  for (const cov of all) {
    for (const counts of [cov?.static, ...Object.values(cov?.perTest ?? {})]) {
      for (const [id, n] of Object.entries(counts ?? {})) hits[id] = (hits[id] ?? 0) + n;
    }
  }
  fs.writeFileSync(file, JSON.stringify(hits));
}

async function finishRun(run: Run, failed: boolean, testInfo: TestInfo, label: string) {
  await recordMutantCoverage(run.app, testInfo);
  if (failed) {
    for (const [i, page] of run.app.windows().entries()) {
      const shot = await page.screenshot().catch(() => null);
      if (shot) await testInfo.attach(`${label}-window-${i}.png`, { body: shot, contentType: 'image/png' });
    }
  }
  await run.app.context().tracing.stop({ path: run.trace }).catch(() => {});
  await run.app.close().catch(() => {});
}

export const test = base.extend<Fixtures>({
  seed: [undefined, { option: true }],
  // Evening cards and nudges follow the real clock, so they're off unless a test turns them on.
  settings: [{ ...E2E_SETTINGS }, { option: true }],

  dataDir: async ({ seed, settings }, use) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nudge-e2e-'));
    // A test's settings go on top of the defaults, so turning one thing on keeps the rest steady.
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ ...E2E_SETTINGS, ...settings }, null, 2));
    if (seed) await seedDatabase(dir, seed.build);
    await use(dir);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  },

  anthropic: async ({}, use) => {
    const mock = await new MockAnthropic().start();
    await use(mock);
    await mock.stop();
  },

  app: async ({ dataDir, anthropic }, use, testInfo) => {
    const runs: Run[] = [];
    runsOf.set(testInfo, runs);
    const first = { app: await launch(dataDir, anthropic), trace: testInfo.outputPath('trace-run1.zip') };
    runs.push(first);
    await startTracing(first.app);
    await use(first.app);
    const failed = testInfo.status !== testInfo.expectedStatus;
    const last = runs[runs.length - 1];
    await finishRun(last, failed, testInfo, `run${runs.length}`);
    // Traces are kept for failures (or always with E2E_TRACE=on); open with `npx playwright show-trace`.
    for (const [i, run] of runs.entries()) {
      if (!fs.existsSync(run.trace)) continue;
      if (failed || process.env.E2E_TRACE === 'on') await testInfo.attach(`trace-run${i + 1}`, { path: run.trace, contentType: 'application/zip' });
      else fs.rmSync(run.trace, { force: true });
    }
  },

  window: async ({ app }, use) => { await use(await mainWindow(app)); },

  nudge: async ({ window }, use) => {
    const nudge = new NudgePage(window);
    await nudge.ready();
    await use(nudge);
  },

  relaunch: async ({ app, dataDir, anthropic }, use, testInfo) => {
    void app; // depends on app so the first run exists before any relaunch
    await use(async () => {
      const runs = runsOf.get(testInfo)!;
      await finishRun(runs[runs.length - 1], false, testInfo, `run${runs.length}`);
      const next = { app: await launch(dataDir, anthropic), trace: testInfo.outputPath(`trace-run${runs.length + 1}.zip`) };
      runs.push(next);
      await startTracing(next.app);
      const nudge = new NudgePage(await mainWindow(next.app));
      await nudge.ready();
      return nudge;
    });
  },
});

/**
 * The AI key is encrypted with the OS (Electron safeStorage: DPAPI on Windows). Windows runners
 * have it; a headless Linux box often has no keyring. There, swap in a reversible stand-in inside
 * the main process so the rest of the flow still runs for real. Returns which one is in use.
 */
export async function useKeyStorage(app: ElectronApplication): Promise<'os' | 'stand-in'> {
  return app.evaluate(({ safeStorage }) => {
    if (safeStorage.isEncryptionAvailable()) return 'os' as const;
    Object.assign(safeStorage, {
      isEncryptionAvailable: () => true,
      encryptString: (s: string) => Buffer.from(`e2e:${s}`),
      decryptString: (b: Buffer) => b.toString().replace(/^e2e:/, ''),
    });
    return 'stand-in' as const;
  });
}

/** Seed the database for every test in a describe block: `test.use(withData((s) => { ... }))`. */
export const withData = (build: SeedFn) => ({ seed: { build } });

export { expect };
