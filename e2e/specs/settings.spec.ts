import { test, expect, withData } from '../fixtures';
import { readSettings } from '../support/seed';

// One Settings page behind the gear replaces the ⋯ menu and its separate panels.
test.describe('settings', () => {
  test('the gear opens one page with a section per job, and Done closes it', async ({ nudge }) => {
    await expect(nudge.page.getByTestId('menu-button')).toHaveCount(0);
    await nudge.openSettings();
    await expect(nudge.settings.getByRole('tab')).toHaveText(['General', 'Evenings & rewards', 'Data']);
    await expect(nudge.page.getByTestId('general-settings')).toBeVisible();
    // Look & badges and the AI helper are parts of General, not tabs of their own.
    await expect(nudge.settings.getByRole('heading', { name: 'Look & badges' })).toBeAttached();
    await expect(nudge.settings.getByRole('heading', { name: 'AI helper' })).toBeAttached();
    await expect(nudge.page.getByTestId('ai-helper')).toBeAttached();

    await nudge.openSettings('Evenings & rewards');
    await expect(nudge.rhythmSettings.root).toBeVisible();
    await expect(nudge.page.getByTestId('general-settings')).toBeHidden();
    await expect(nudge.page.getByTestId('momentum-settings')).toBeHidden();
    await nudge.openSettings('Data');
    await expect(nudge.settings.getByRole('button', { name: 'Export backup…' })).toBeVisible();

    await nudge.closeSettings();
    await nudge.openSettings();
    await nudge.page.keyboard.press('Escape');
    await expect(nudge.settings).toBeHidden();
  });

  test.describe('Today extras', () => {
    test.use(withData((s) => { s.withoutStarterRoutine(); s.touchOn(s.item('Write the newsletter', { section: 'Work', nextStep: 'Open the draft' }), [3]); }));
    test('the energy check and time guesses are off until switched on, and stay on after a restart', async ({ nudge, dataDir, relaunch }) => {
      await expect(nudge.upNext.startButton).toBeVisible();
      await expect(nudge.energy).toBeHidden();
      await expect(nudge.upNext.root.getByRole('group', { name: 'Optional: guess how long this takes' })).toHaveCount(0);

      await nudge.setSetting('Energy check', true);
      await nudge.setSetting('Time guesses', true);
      await nudge.closeSettings();
      await expect(nudge.energy).toBeVisible();
      await expect(nudge.upNext.root.getByRole('group', { name: 'Optional: guess how long this takes' })).toBeVisible();
      expect(readSettings(dataDir)).toMatchObject({ showEnergy: true, showGuess: true });

      const again = await relaunch();
      await expect(again.energy).toBeVisible();
    });
  });

  test('the strip can be switched on from Settings', async ({ app, nudge, dataDir }) => {
    await nudge.setSetting('Next-up strip', true);
    await expect.poll(() => readSettings(dataDir).strip).toBe(true);
    await expect.poll(() => app.windows().some((w) => w.url().endsWith('/renderer/strip.html'))).toBe(true);
    await nudge.setSetting('Next-up strip', false);
    await expect.poll(() => readSettings(dataDir).strip).toBe(false);
  });

  test('two places: Today and Progress (this week, and the weekly review); + New section after the sections', async ({ nudge }) => {
    await expect(nudge.page.getByRole('tab')).toHaveText(['Today', 'Goals', 'Progress']);
    await expect(nudge.page.getByTestId('new-section')).toHaveText('+ New section');
    await nudge.openReview();
    await expect(nudge.review.root).toBeVisible();
    await nudge.review.root.getByRole('button', { name: 'Later' }).click();
    await expect(nudge.page.getByTestId('view-week')).toBeVisible();
    await expect(nudge.page.getByTestId('progress-pulse').getByTestId('momentum')).toBeVisible();
    await expect(nudge.page.getByTestId('view-year')).toBeVisible();
    await expect(nudge.page.getByTestId('view-trends')).toBeVisible();
  });
});

test('due reminders: pick how long before, or off', async ({ nudge, relaunch }) => {
  await nudge.openSettings('General');
  const group = nudge.settings.getByRole('radiogroup', { name: 'Due reminders' });
  await expect(group.getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true'); // tests start with it off
  await group.getByRole('button', { name: '1 h' }).click();
  await expect(group.getByRole('button', { name: '1 h' })).toHaveAttribute('aria-pressed', 'true');
  const again = await relaunch();
  await again.openSettings('General');
  await expect(again.settings.getByRole('radiogroup', { name: 'Due reminders' }).getByRole('button', { name: '1 h' })).toHaveAttribute('aria-pressed', 'true');
});
