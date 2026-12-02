import { test, expect } from '../fixtures';
import { readSettings } from '../support/seed';

test.describe('theme', () => {
  test('Settings switches light and dark, and it survives a restart', async ({ nudge, dataDir, relaunch }) => {
    expect(await nudge.appliedTheme()).toBe('light');
    await nudge.pickTheme('Dark');
    await expect(nudge.page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(nudge.page.getByRole('radiogroup', { name: 'Theme' }).getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
    expect(readSettings(dataDir).theme).toBe('dark');

    const again = await relaunch();
    expect(await again.appliedTheme()).toBe('dark');
  });

  test('Auto follows the system', async ({ nudge, dataDir }) => {
    await nudge.pickTheme('Dark');
    await expect(nudge.page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await nudge.page.getByRole('radiogroup', { name: 'Theme' }).getByRole('button', { name: 'Auto' }).click();
    await expect(nudge.page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
    await expect(nudge.page.getByRole('radiogroup', { name: 'Theme' }).getByRole('button', { name: 'Auto' })).toHaveAttribute('aria-pressed', 'true');
    expect(readSettings(dataDir).theme).toBe('system');
  });

  test('dark mode really changes the colours', async ({ nudge }) => {
    const ink = () => nudge.page.evaluate(() => getComputedStyle(document.body).color);
    const light = await ink();
    await nudge.pickTheme('Dark');
    await expect.poll(ink).not.toBe(light);
  });
});
