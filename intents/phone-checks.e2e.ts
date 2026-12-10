// The intent checks again, on the phone web app: each phone intent's outcomes must not all hold on
// the untouched app, and must all hold after its phone reference path. No model.
import { expect } from 'e2e';
import { test } from './phone/fixture';
import { intents } from './catalog';
import { referencePaths } from './phone/reference-paths';
import { runsOn, safely } from './intent';

test.describe('intent checks on the phone', { platforms: ['web'] }, () => {
  for (const intent of intents.filter((i) => runsOn(i, 'phone'))) {
    test(`${intent.id}: its outcomes do not all hold on the untouched app`, async ({ open, world }) => {
      await open(intent);

      const w = await world();
      const holding = Object.entries(intent.outcomes).filter(([, check]) => safely(check, w) === true);
      expect(holding.length).toBeLessThan(Object.keys(intent.outcomes).length);
    });

    test(`${intent.id}: every outcome holds after the reference path`, async ({ open, world, screen }) => {
      await open(intent);
      await referencePaths[intent.id]({ screen });

      const w = await world();
      for (const [claim, check] of Object.entries(intent.outcomes)) {
        expect(safely(check, w), claim).toBe(true);
      }
    });
  }
});
