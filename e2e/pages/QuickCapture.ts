import { expect, type ElectronApplication, type Locator, type Page } from '@playwright/test';

/** The frameless quick-capture box (global hotkey, or Settings → General → Open quick capture). It is its own window. */
export class QuickCapture {
  readonly input: Locator;
  readonly hint: Locator;
  constructor(readonly page: Page, private readonly app: ElectronApplication) {
    this.input = page.getByRole('textbox', { name: 'Quick capture' });
    this.hint = page.locator('#capHint');
  }

  /** Resolve the capture window once it has been opened. */
  static async find(app: ElectronApplication) {
    const isCapture = (p: Page) => p.url().endsWith('/renderer/capture.html');
    const page = app.windows().find(isCapture) ?? (await app.waitForEvent('window', { predicate: isCapture }));
    await page.waitForLoadState('domcontentloaded');
    return new QuickCapture(page, app);
  }

  /** Whether the box is on screen. It hides rather than closes, so the page itself stays. */
  isShown() {
    return this.app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().some((w) => w.webContents.getURL().endsWith('/renderer/capture.html') && w.isVisible()));
  }

  /**
   * The box also hides when it loses focus. Parallel tests open windows of their own, which can take
   * focus and hide it, so a test that checks the box closes *because of something it did* turns that
   * off first. Otherwise a broken Esc would pass whenever another window stole focus.
   */
  async keepOpenOnFocusLoss() {
    await this.app.evaluate(({ BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows()) if (w.webContents.getURL().endsWith('/renderer/capture.html')) w.removeAllListeners('blur');
    });
  }

  async capture(text: string) {
    await this.input.fill(text);
    await this.input.press('Enter');
    await expect(this.hint).toHaveText(/^(Saved to|Made) /);
  }
}
