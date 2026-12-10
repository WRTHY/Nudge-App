// Checks on the intents themselves, with no model: each intent's outcomes must not all hold on the
// untouched app, and must all hold after its reference path. So a red intent means the agent or the app,
// never a check that can't pass or can't fail.
import { expect } from 'e2e';
import { test } from './desktop/fixture';
import { intents } from './catalog';
import { referencePaths } from './desktop/reference-paths';
import { runsOn, safely } from './intent';

test.describe('intent checks on desktop', { platforms: ['electron'] }, () => {
  for (const intent of intents.filter((i) => runsOn(i, 'desktop'))) {
    test(`${intent.id}: its outcomes do not all hold on the untouched app`, async ({ open, world }) => {
      await open(intent);

      const w = await world();
      const holding = Object.entries(intent.outcomes).filter(([, check]) => safely(check, w) === true).map(([claim]) => claim);
      expect(holding.length).toBeLessThan(Object.keys(intent.outcomes).length);
    });

    test(`${intent.id}: every outcome holds after the reference path`, async ({ open, world, screen, electron }) => {
      await open(intent);
      await referencePaths[intent.id]({ screen, electron });

      const w = await world();
      for (const [claim, check] of Object.entries(intent.outcomes)) {
        expect(safely(check, w), claim).toBe(true);
      }
    });
  }
});

