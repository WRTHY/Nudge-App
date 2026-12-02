import { test, expect, withData } from '../fixtures';
import { Strip } from '../pages/Strip';

test.describe('next-up strip', () => {
  test.use({ settings: { strip: true, theme: 'light', launch: false, windDown: false, nudgeStyle: 'off' } });
  test.use(withData((s) => { s.withoutStarterRoutine(); s.touchOn(s.item('Write the newsletter', { nextStep: 'Open the draft' }), [5]); }));

  test('shows the same pick as Up next, with its first step', async ({ app, nudge }) => {
    const strip = await Strip.find(app);
    await expect(strip.label).toHaveText('Start with');
    await expect(strip.title).toHaveText('Open the draft · Write the newsletter');
    await nudge.upNext.expectSuggesting('Write the newsletter');
  });

  test('starting from the strip starts the focus session in the main window too', async ({ app, nudge }) => {
    const strip = await Strip.find(app);
    await strip.button('Start a focus session on Write the newsletter').click();
    await expect(strip.label).toHaveText('Focusing');
    await expect(strip.clock).toHaveText(/^\d+:\d\d$/);
    await expect(nudge.upNext.clock).toBeVisible();

    await strip.button('Stop').click();
    await expect(nudge.upNext.nextStepForm).toBeVisible();
  });
});
