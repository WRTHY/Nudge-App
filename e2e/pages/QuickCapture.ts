import { expect, type ElectronApplication, type Locator, type Page } from '@playwright/test';

/** The frameless quick-capture box (global hotkey, or Settings → General → Open quick capture). It is its own window. */
export class QuickCapture {
  readonly input: Locator;
  readonly hint: Locator;
  constructor(readonly page: Page) {
    this.input = page.getByRole('textbox', { name: 'Quick capture' });
    this.hint = page.locator('#capHint');
  }

  /** Resolve the capture window once it has been opened. */
  static async find(app: ElectronApplication) {
    const isCapture = (p: Page) => p.url().endsWith('/renderer/capture.html');
    const page = app.windows().find(isCapture) ?? (await app.waitForEvent('window', { predicate: isCapture }));
    await page.waitForLoadState('domcontentloaded');
    return new QuickCapture(page);
  }

  async capture(text: string) {
    await this.input.fill(text);
    await this.input.press('Enter');
    await expect(this.hint).toHaveText(/^Saved to /);
  }
}
