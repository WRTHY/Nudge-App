// Desktop: how the shared intents meet the Electron app under e2e.
//
// Same world as the scripted suite and the Playwright MCP runner: a fresh data folder per test
// (e2e's own per-test user-data dir, handed to Nudge as NUDGE_DATA_DIR), seeded with the app's own
// data layer, scripted-suite settings, and the app's AI client pointed at a dead local address.

import fs from 'node:fs';
import path from 'node:path';
import { test as base } from '@e2e-dev/electron';
import { E2E_SETTINGS } from '../../e2e/support/settings';
import { seedDatabase } from '../../e2e/support/seed';
import { readBack } from '../../e2e/support/readback';
import { World, type Intent } from '../intent';

export const test = base.extend<{
  /** Seed, write settings and launch Nudge on them. Call once, before acting. */
  open: (intent: Pick<Intent, 'seed' | 'settings'>) => Promise<void>;
  /** The saved database and the final screen, for an intent's outcomes. */
  world: () => Promise<World>;
}>({
  open: async ({ electron, screen }, use) => {
    await use(async (intent) => {
      const dir = electron.userDataDir;
      fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ ...E2E_SETTINGS, ...intent.settings }, null, 2));
      if (intent.seed) await seedDatabase(dir, intent.seed);
      await electron.launch({ env: { NUDGE_DATA_DIR: dir, NODE_ENV: 'test', ANTHROPIC_BASE_URL: 'http://127.0.0.1:9' } });
      await screen.getByRole('tab', 'Today').waitFor();
    });
  },
  world: async ({ electron, screen }, use) => {
    await use(async () => new World(await readBack(electron.userDataDir), await screen.tree()));
  },
});
