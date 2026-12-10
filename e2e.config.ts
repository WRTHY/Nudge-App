// e2e (https://e2e.com) runs the shared intent library in intents/. See intents/README.md.
//
// Agent steps run on Claude Code with your own `claude` login, so recording costs nothing extra.
// Recordings are committed under .e2e/cache, and CI replays them with --strict-cache: no model,
// no API key. Only a new or changed intent needs a local recording run.
import { claudeCode } from '@e2e-dev/acp';
import { electron } from '@e2e-dev/electron';
import type { E2EConfig } from 'e2e';

export default {
  tests: 'intents/**/*.e2e.ts',
  targets: [
    {
      name: 'desktop',
      engine: electron(),
      app: { appPath: '.', launchArguments: ['--lang=en-US', ...(process.platform === 'linux' ? ['--password-store=basic'] : [])] },
    },
  ],
  agents: {
    // The goal is the whole brief, as in the Playwright MCP runner: no selectors, no steps.
    default: {
      executor: claudeCode({
        model: 'sonnet',
        system: "You are using Nudge, a desktop app, as its owner would. Do what the person asks through the app's own screens, and stop when it is done.",
      }),
    },
  },
  cache: { mode: process.env.CI ? 'read-only' : 'read-write', dir: '.e2e/cache', strict: !!process.env.CI },
} satisfies E2EConfig;
