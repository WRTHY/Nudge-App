// The shared intents, run on the phone web app: same goals, same outcome checks as desktop, read
// from the desktop's database once the phone's edits have synced to it.
import { expect } from 'e2e';
import { test } from './phone/fixture';
import { intents } from './catalog';
import { runsOn, safely } from './intent';

test.describe('intents on the phone', { tags: ['agent'], platforms: ['web'] }, () => {
  for (const intent of intents.filter((i) => runsOn(i, 'phone'))) {
    test(intent.id, { tags: [intent.flow.toLowerCase()] }, async ({ open, world, agent, screen }) => {
      await open(intent);

      await agent.act(intent.goal, { maxSteps: intent.maxSteps ?? 25 });

      const w = await world();
      for (const [claim, check] of Object.entries(intent.outcomes)) {
        expect(safely(check, w), claim).toBe(true);
      }
      // A locator check, so e2e keeps the recording (see desktop.e2e.ts).
      await screen.getByTestId('up-next').waitFor();
    });
  }
});
