import { defineConfig } from '@playwright/test';

// End-to-end tests drive the real Electron app (see e2e/fixtures.ts). Each test launches its own
// copy against a fresh temp data folder, so tests are independent and can run in parallel.
export default defineConfig({
  testDir: './e2e/specs',
  outputDir: './test-results',
  timeout: 45_000,
  expect: { timeout: 7_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Each worker runs a whole Electron app; keep CI runners comfortable.
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never' }], ['junit', { outputFile: 'test-results/junit.xml' }], ['json', { outputFile: 'test-results/e2e.json' }], ['github']]
    : [['list'], ['html', { open: 'never' }]],
  // Traces and failure screenshots are recorded by the fixture (Electron isn't a browser project,
  // so `use.trace` doesn't apply). E2E_TRACE=on keeps traces for passing tests too.
});
