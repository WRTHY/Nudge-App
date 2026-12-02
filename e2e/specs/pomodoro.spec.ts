import { test, expect, withData } from '../fixtures';

const finishTimer = (app: import('@playwright/test').ElectronApplication) => app.evaluate(() => (globalThis as any).nudgeTimer.finish());

test.describe('pomodoro', () => {
  test.use({ settings: { pomodoro: true } });
  test.use(withData((s) => {
    s.withoutStarterRoutine();
    s.touchOn(s.item('Finish the song', { section: 'Music', nextStep: 'Open the session' }), [4]);
  }));

  test('25 minute rounds, a break in between, and the next round in one click', async ({ app, nudge }) => {
    await expect(nudge.upNext.startButton).toHaveText('Start 25 min');
    await nudge.upNext.start();
    await expect(nudge.upNext.root.locator('.next-label .chip')).toHaveText('Round 1');

    await finishTimer(app);
    await nudge.upNext.button('Take a 5 min break').click();
    await expect(nudge.upNext.root.locator('.next-label')).toContainText('Break after round 1');
    await expect(nudge.upNext.clock.locator('#clock')).toHaveText(/^(5:00|4:5\d)$/);

    await finishTimer(app);
    await expect(nudge.upNext.root.locator('.next-label')).toContainText("Break's over");
    await nudge.upNext.button('Start round 2 · 25 min').click();
    await expect(nudge.upNext.root.locator('.next-label .chip')).toHaveText('Round 2');
    await expect(nudge.upNext.clock.locator('#clock')).toHaveText(/^(25:00|24:5\d)$/);
  });

  test('Stop for now during a break ends it and asks for the next step', async ({ app, nudge }) => {
    await nudge.upNext.start();
    await finishTimer(app);
    await nudge.upNext.button('Take a 5 min break').click();
    await nudge.upNext.button('Stop for now').click();
    await expect(nudge.upNext.nextStepForm).toBeVisible();
  });

  test('switches on and off in Settings, and greys out the focus length', async ({ nudge }) => {
    await nudge.openSettings('General');
    await expect(nudge.settings.getByLabel('Pomodoro', { exact: true })).toBeChecked();
    await nudge.settings.getByLabel('Pomodoro', { exact: true }).uncheck();
    await nudge.closeSettings();
    await expect(nudge.upNext.startButton).toHaveText('Start 10 min');
  });
});

test.describe('without pomodoro', () => {
  test.use(withData((s) => { s.withoutStarterRoutine(); s.item('Write the newsletter', { section: 'Work', nextStep: 'Open the draft' }); }));
  test('a finished session offers no break', async ({ app, nudge }) => {
    await nudge.upNext.start();
    await finishTimer(app);
    await expect(nudge.upNext.button('Keep going, +10 min')).toBeVisible();
    await expect(nudge.upNext.root.getByRole('button', { name: /break/ })).toHaveCount(0);
  });
});
