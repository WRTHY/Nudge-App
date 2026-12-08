import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect, launch, mainWindow, E2E_SETTINGS } from '../fixtures';
import { NudgePage } from '../pages/NudgePage';
import { readSettings } from '../support/seed';
import { MockRelay } from '../support/mock-relay';

// Two PCs, one shared folder (standing in for OneDrive). Each PC is its own copy of the app with its
// own data folder; the folder picker is answered from the test.
test.describe('sync between PCs', () => {
  test('a second PC picks the shared folder, gets the first PC\'s projects, and edits flow back', async ({ app, nudge, dataDir, anthropic }) => {
    const shared = fs.mkdtempSync(path.join(os.tmpdir(), 'nudge-shared-'));
    const pickFolder = (a: typeof app) => a.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [dir] })) as typeof dialog.showOpenDialog;
    }, shared);

    // PC 1 has a project and turns sync on.
    await nudge.add('Finish the chorus', { section: 'Music' });
    await expect(nudge.sections.row('Finish the chorus')).toBeVisible();
    await pickFolder(app);
    await nudge.openSettings('Data');
    const sync1 = nudge.page.getByTestId('sync-settings');
    await sync1.getByRole('button', { name: 'Choose sync folder…' }).click();
    await expect(sync1.getByText(/this PC/)).toBeVisible();
    await expect(sync1.getByRole('button', { name: 'Stop syncing' })).toBeVisible();
    expect(readSettings(dataDir).syncFolder).toBe(shared);
    expect(fs.readdirSync(path.join(shared, 'Nudge Sync', 'devices'))).toHaveLength(1);

    // PC 2 is a fresh install: it takes the synced copy without asking.
    const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'nudge-e2e-pc2-'));
    fs.writeFileSync(path.join(dir2, 'settings.json'), JSON.stringify({ ...E2E_SETTINGS, syncDevice: { id: 'second-pc', host: os.hostname() } }));
    const app2 = await launch(dir2, anthropic);
    try {
      const pc2 = new NudgePage(await mainWindow(app2));
      await pickFolder(app2);
      await pc2.openSettings('Data');
      await pc2.page.getByTestId('sync-settings').getByRole('button', { name: 'Choose sync folder…' }).click();
      await expect(pc2.page.getByTestId('sync-settings').locator('#syncDevices li')).toHaveCount(2);
      await pc2.closeSettings();
      await expect(pc2.sections.row('Finish the chorus')).toBeVisible();

      // PC 2 adds something; PC 1 sees it once it syncs (here: coming back to the window).
      await pc2.add('Book the studio', { section: 'Music' });
      await expect(pc2.sections.row('Book the studio')).toBeVisible();
      await expect.poll(() => fs.readFileSync(path.join(shared, 'Nudge Sync', 'devices', 'second-pc.json'), 'utf8').includes('Book the studio'), { timeout: 10_000 }).toBe(true);
      await nudge.page.getByTestId('sync-settings').getByRole('button', { name: 'Sync now' }).click();
      await nudge.closeSettings();
      await expect(nudge.sections.row('Book the studio')).toBeVisible();
      await expect(nudge.sections.row('Finish the chorus')).toBeVisible();
    } finally {
      await app2.close().catch(() => {});
      fs.rmSync(dir2, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      fs.rmSync(shared, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
});

// Two PCs and a relay (a local stand-in for the Cloudflare Worker). No "Sync now": changes are pushed.
test.describe('instant sync through a relay', () => {
  test('the first PC turns it on, the second pastes the sync link, and edits show up on their own', async ({ app, nudge, anthropic }) => {
    const relay = await new MockRelay().start();
    const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'nudge-e2e-pc2-'));
    try {
      await nudge.add('Finish the chorus', { section: 'Music' });
      await nudge.openSettings('Data');
      const sync1 = nudge.page.getByTestId('sync-settings');
      await sync1.getByLabel('Relay address or sync link').fill(relay.url);
      await sync1.getByRole('button', { name: 'Turn on' }).click();
      await expect(sync1.getByText(/Live through 127\.0\.0\.1/)).toBeVisible();
      await expect(sync1.getByRole('button', { name: 'Copy sync link' })).toBeVisible();
      const link = await app.evaluate(async ({ ipcMain }) => {
        // The same handler the Copy button calls.
        const h = (ipcMain as any)._invokeHandlers.get('sync:link');
        return h({});
      });
      expect(link).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/#[A-Za-z0-9_-]{43}$/);
      await expect.poll(() => relay.stored().length).toBeGreaterThan(0);
      expect(relay.stored()).not.toContain('Finish the chorus');
      expect(relay.stored()).not.toContain(link.split('#')[1]);

      fs.writeFileSync(path.join(dir2, 'settings.json'), JSON.stringify({ ...E2E_SETTINGS, syncDevice: { id: 'second-pc', host: os.hostname() } }));
      const app2 = await launch(dir2, anthropic);
      try {
        const pc2 = new NudgePage(await mainWindow(app2));
        await pc2.openSettings('Data');
        const sync2 = pc2.page.getByTestId('sync-settings');
        await sync2.getByLabel('Relay address or sync link').fill(link);
        await sync2.getByRole('button', { name: 'Turn on' }).click();
        await expect(sync2.locator('#syncDevices li')).toHaveCount(2);
        await pc2.closeSettings();
        await expect(pc2.sections.row('Finish the chorus')).toBeVisible();

        // PC 2 adds something; PC 1 shows it without anyone pressing anything.
        await nudge.closeSettings();
        await pc2.add('Book the studio', { section: 'Music' });
        await expect(nudge.sections.row('Book the studio')).toBeVisible({ timeout: 5_000 });
        expect(relay.stored()).not.toContain('Book the studio');
      } finally {
        await app2.close().catch(() => {});
      }
    } finally {
      await relay.stop();
      fs.rmSync(dir2, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
});
