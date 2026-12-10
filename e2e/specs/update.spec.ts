import { test, expect, withData } from '../fixtures';
import type { ElectronApplication } from '@playwright/test';

// The packaged app's updater pushes its state to the window; from source it's off, so the tests push it.
const pushUpdate = (app: ElectronApplication, state: object) =>
  app.evaluate(({ BrowserWindow }, s) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send('update', s); }, state);

const ready = { version: '0.26.0', mode: 'auto', status: 'ready', next: '0.27.0', percent: 100, how: 'restart' };

test.describe('in-app updates', () => {
  test.use(withData((s) => {
    s.withoutStarterRoutine();
    s.item('Finish the song', { section: 'Music', nextStep: 'Open the session' });
  }));

  test('a downloaded update waits quietly in a bar, and Later puts it away', async ({ app, nudge }) => {
    const bar = nudge.page.getByTestId('update-bar');
    await pushUpdate(app, { ...ready, status: 'downloading', percent: 40 });
    await expect(bar).toBeHidden(); // downloading is silent
    await pushUpdate(app, ready);
    await expect(bar).toBeVisible();
    await expect(bar).toContainText('Nudge 0.27.0 is ready');
    await expect(bar.getByRole('button', { name: 'Restart to update' })).toBeVisible();
    await bar.getByRole('button', { name: 'Later' }).click();
    await expect(bar).toBeHidden();
    await pushUpdate(app, ready);
    await expect(bar).toBeHidden(); // same version stays put away
    await pushUpdate(app, { ...ready, next: '0.28.0' });
    await expect(bar).toContainText('0.28.0');
  });

  test('the Mac installer fallback asks to open it', async ({ app, nudge }) => {
    await pushUpdate(app, { ...ready, mode: 'mac', how: 'dmg' });
    const bar = nudge.page.getByTestId('update-bar');
    await expect(bar).toContainText('drag Nudge into Applications');
    await expect(bar.getByRole('button', { name: 'Open installer' })).toBeVisible();
  });

  test('never shows during a focus run', async ({ app, nudge }) => {
    await nudge.upNext.start();
    await pushUpdate(app, ready);
    const bar = nudge.page.getByTestId('update-bar');
    await expect(bar).toBeHidden();
    await app.evaluate(() => (globalThis as any).nudgeTimer.stop());
    await expect(bar).toBeVisible();
  });
});
