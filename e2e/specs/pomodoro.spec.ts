import { test, expect, withData } from '../fixtures';

const finishTimer = (app: import('@playwright/test').ElectronApplication) => app.evaluate(() => (globalThis as any).nudgeTimer.finish());

test.describe('pomodoro', () => {
  test.use({ settings: { pomodoro: true } });
  test.use(withData((s) => {
    s.withoutStarterRoutine();
    s.touchOn(s.item('Finish the song', { section: 'Music', nextStep: 'Open the session' }), [4]);
  }));

  test('25 minute rounds, a break in between, and the next round in one click', async ({ app, nudge }) => {
    await expect(nudge.upNext.timePick).toHaveValue('pomo');
    await nudge.upNext.start();
    await expect(nudge.upNext.root.locator('.next-label')).toContainText('Round 1');
    await expect(nudge.upNext.root.getByTestId('pomo-dots')).toHaveAttribute('aria-label', '0 of 4 rounds done');

    await finishTimer(app);
    // Time's up: how close is it, then the break.
    await expect(nudge.upNext.progressAsk).toBeVisible();
    await nudge.upNext.button('Take a 5 min break').click();
    await expect(nudge.upNext.root.locator('.next-label')).toContainText('Break');
    await expect(nudge.upNext.clock.locator('#clock')).toHaveText(/^(5:00|4:5\d)$/);
    await expect(nudge.upNext.root.getByTestId('pomo-dots')).toHaveAttribute('aria-label', '1 of 4 rounds done');
    // No reward talk on the dashboard: the break is just the clock.
    await expect(nudge.upNext.root).not.toContainText(/earn|reward/i);

    await finishTimer(app);
    await expect(nudge.upNext.root.locator('.next-label')).toContainText("Break's over");
    await nudge.upNext.button('Start round 2').click();
    await expect(nudge.upNext.root.locator('.next-label')).toContainText('Round 2');
    await expect(nudge.upNext.clock.locator('#clock')).toHaveText(/^(25:00|24:5\d)$/);
  });

  test('Pause holds the clock, Resume carries on from the same time', async ({ app, nudge }) => {
    await nudge.upNext.start();
    const clock = nudge.upNext.clock.locator('#clock');
    await nudge.upNext.button('Pause').click();
    await expect(nudge.upNext.root.locator('.next-label')).toContainText('Paused');
    const held = await clock.textContent();
    await nudge.page.waitForTimeout(2200);
    await expect(clock).toHaveText(held!);
    expect(await app.evaluate(() => (globalThis as any).nudgeTimer.get().paused)).toBe(true);
    await nudge.upNext.button('Resume').click();
    await expect(nudge.upNext.root.locator('.next-label')).not.toContainText('Paused');
    await expect(nudge.upNext.button('Pause')).toBeVisible();
    expect(await app.evaluate(() => (globalThis as any).nudgeTimer.get().paused)).toBe(false);
  });

  test('Stop for now during a break ends it and asks how close it is', async ({ app, nudge }) => {
    await nudge.upNext.start();
    await finishTimer(app);
    await nudge.upNext.button('Take a 5 min break').click();
    await nudge.upNext.button('Stop for now').click();
    await expect(nudge.upNext.progressAsk).toBeVisible();
  });

  test('switches off in Settings, and the time picker follows', async ({ nudge }) => {
    await nudge.openSettings('General');
    await expect(nudge.settings.getByLabel('Pomodoro', { exact: true })).toBeChecked();
    await nudge.settings.getByLabel('Pomodoro', { exact: true }).uncheck();
    await nudge.closeSettings();
    await expect(nudge.upNext.timePick).toHaveValue('10');
  });
});

test.describe('picking the time where you start', () => {
  test.use(withData((s) => { s.withoutStarterRoutine(); s.item('Write the newsletter', { section: 'Work', nextStep: 'Open the draft' }); }));

  test('the time picker switches between a plain session and pomodoro, and Settings follows', async ({ nudge }) => {
    await expect(nudge.upNext.timePick).toHaveValue('10');
    await nudge.upNext.setTime('pomo');
    await nudge.openSettings('General');
    await expect(nudge.settings.getByLabel('Pomodoro', { exact: true })).toBeChecked();
    await nudge.closeSettings();
    await nudge.upNext.setTime(25);
    await nudge.openSettings('General');
    await expect(nudge.settings.getByLabel('Pomodoro', { exact: true })).not.toBeChecked();
    await nudge.closeSettings();
  });

  test('Start on a card picks it on Up next, ready for a round', async ({ nudge }) => {
    await nudge.sections.start('Write the newsletter');
    await expect(nudge.upNext.root.locator('.next-label')).toContainText('You started it');
    await expect(nudge.upNext.title).toHaveText('Write the newsletter');
    await nudge.upNext.setTime('pomo');
    await nudge.upNext.start();
    await expect(nudge.upNext.clock.locator('#clock')).toHaveText(/^(25:00|24:5\d)$/);
    await expect(nudge.upNext.root.locator('.next-label')).toContainText('Round 1');
    await nudge.upNext.stop();
  });
});

test.describe('without pomodoro', () => {
  test.use(withData((s) => { s.withoutStarterRoutine(); s.item('Write the newsletter', { section: 'Work', nextStep: 'Open the draft' }); }));
  test('a finished session offers no break', async ({ app, nudge }) => {
    await nudge.upNext.start();
    await finishTimer(app);
    await expect(nudge.upNext.button('+10 min')).toBeVisible();
    await expect(nudge.upNext.button('Finish')).toBeVisible();
    await expect(nudge.upNext.root.getByRole('button', { name: /break/ })).toHaveCount(0);
  });
});

test.describe('focus screen', () => {
  test.use({ settings: { pomodoro: true, artFocus: true } });
  test.use(withData((s) => { s.withoutStarterRoutine(); s.item('Finish the song', { section: 'Music', nextStep: 'Open the session' }); }));

  test('covers the app while a round runs, names the painting at the end, and steps back for the break', async ({ app, nudge }) => {
    const cover = nudge.page.getByTestId('focus-cover');
    await nudge.upNext.start();
    await expect(cover).toBeVisible();
    await expect(cover.getByTestId('cover-time')).toHaveText(/^(25:00|24:5\d)$/);
    // Nothing under the clock while it runs: the painting speaks for itself.
    await expect(cover.getByTestId('cover-caption')).toHaveText('');
    // Offline in tests, so it paints its own colour study.
    await expect(cover).toHaveAttribute('data-source', 'study');
    await expect(cover.getByTestId('cover-art')).toHaveClass(/ready/);

    await finishTimer(app);
    await expect(cover.getByTestId('cover-time')).toHaveText('25 minutes done');
    await expect(cover.getByTestId('cover-caption')).toContainText('A colour study painted by Nudge');
    await cover.getByRole('button', { name: 'Take a 5 min break' }).click();
    await expect(cover).toBeHidden();
    await expect(nudge.upNext.root.locator('.next-label')).toContainText('Break');
  });

  test('Esc goes back to the app with the timer still running, and Focus screen brings it back', async ({ nudge }) => {
    const cover = nudge.page.getByTestId('focus-cover');
    await nudge.upNext.start();
    await expect(cover).toBeVisible();
    await nudge.page.keyboard.press('Escape');
    await expect(cover).toBeHidden();
    await expect(nudge.upNext.clock).toBeVisible();
    await nudge.upNext.button('Focus screen').click();
    await expect(cover).toBeVisible();
    await cover.hover();
    await nudge.page.mouse.move(10, 10);
    await cover.getByRole('button', { name: 'Stop (still counts)' }).click();
    await expect(cover).toBeHidden();
    await expect(nudge.upNext.progressAsk).toBeVisible();
  });

  test('can be switched off in Settings', async ({ nudge }) => {
    await nudge.openSettings('General');
    await nudge.settings.getByLabel('Focus screen', { exact: true }).uncheck();
    await nudge.closeSettings();
    await nudge.upNext.start();
    await expect(nudge.page.getByTestId('focus-cover')).toBeHidden();
  });
});
