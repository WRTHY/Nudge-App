import { defineConfig } from '@playwright/test';

// Intent tests (e2e/intents): Claude uses the real app through Playwright MCP, from a plain-language
// goal. Slow and costs money, so they run nightly and on demand, never on pull requests. See
// e2e/intents/README.md. harness.spec.ts needs no key and runs anywhere.
export default defineConfig({
  testDir: './e2e/intents',
  outputDir: './test-results/intents',
  // An agent can take a few minutes; the step budget usually stops it well before this.
  timeout: 10 * 60_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // A second attempt shows up as "flaky" in the report and on the dashboard, rather than hiding.
  retries: process.env.CI ? 1 : 0,
  // INTENT_REPEAT=5 runs each intent five times, to measure how often it passes.
  repeatEach: Number(process.env.INTENT_REPEAT || 1),
  workers: process.env.CI ? 2 : 1,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report/intents' }],
    ['json', { outputFile: 'test-results/intents/intents.json' }],
    ...(process.env.CI ? [['github'] as ['github']] : []),
  ],
});
