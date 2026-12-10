// The shared intents, run on the desktop app. The agent gets the goal as James would say it and
// nothing else. Whether it worked is decided in code, from the saved database and the final
// screen, against the intent's outcomes; the agent never sees them.
import { expect } from 'e2e';
import { test } from './desktop/fixture';
import { intents } from './catalog';
import { runsOn, safely } from './intent';

test.describe('intents on desktop', { tags: ['agent'], platforms: ['electron'] }, () => {
  for (const intent of intents.filter((i) => runsOn(i, 'desktop'))) {
    test(intent.id, { tags: [intent.flow.toLowerCase()] }, async ({ open, world, agent, screen }) => {
      await open(intent);

      await agent.act(intent.goal, { maxSteps: intent.maxSteps ?? 25 });

      const w = await world();
      for (const [claim, check] of Object.entries(intent.outcomes)) {
        expect(safely(check, w), claim).toBe(true);
      }
      // e2e saves an agent step's recording only after a locator check passes. The outcomes above
      // are the real verdict; this just confirms the app is still up so the recording is kept.
      await screen.getByRole('tablist').waitFor();
    });
  }
});
