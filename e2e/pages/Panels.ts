import { expect, type Locator, type Page } from '@playwright/test';

/** Brain dump overlay (Ctrl+D or ⋯ → Brain dump). */
export class BrainDump {
  readonly root: Locator;
  readonly text: Locator;
  constructor(private readonly page: Page) {
    this.root = page.getByTestId('brain-dump');
    this.text = this.root.getByRole('textbox', { name: 'Brain dump, one thing per line' });
  }
  async openWithShortcut() { await this.page.keyboard.press('Control+D'); await expect(this.root).toBeVisible(); }
  async dump(lines: string[]) {
    await this.text.fill(lines.join('\n'));
    await this.text.press('Control+Enter');
    await expect(this.root).toBeHidden();
  }
}

/** AI helper settings overlay (⋯ → AI helper…). */
export class AiHelper {
  readonly root: Locator;
  readonly keyInput: Locator;
  readonly state: Locator;
  constructor(private readonly page: Page) {
    this.root = page.getByTestId('ai-helper');
    this.keyInput = this.root.getByLabel('Anthropic API key');
    this.state = this.root.getByRole('status');
  }
  async saveKey(key: string) {
    await this.keyInput.fill(key);
    await this.root.getByRole('button', { name: 'Save key' }).click();
  }
}

/** The pulse dashboard under Up next: streak, this week's ring, section health, momentum. */
export class Pulse {
  readonly streak: Locator;
  readonly streakCount: Locator;
  readonly freezes: Locator;
  readonly streakDays: Locator;
  readonly weekCoverage: Locator;
  readonly sectionHealth: Locator;
  constructor(page: Page) {
    const root = page.getByTestId('pulse');
    this.streak = root.getByTestId('streak');
    this.streakCount = this.streak.locator('b');
    this.freezes = this.streak.getByTestId('streak-freezes');
    this.streakDays = this.streak.getByTestId('streak-days').locator('i');
    this.weekCoverage = root.getByTestId('week-coverage');
    this.sectionHealth = root.getByTestId('section-health');
  }
}

/** The undo toast. */
export class Toast {
  readonly root: Locator;
  constructor(page: Page) { this.root = page.getByTestId('toast'); }
  async expectMessage(text: string | RegExp) { await expect(this.root).toBeVisible(); await expect(this.root.locator('#toastMsg')).toHaveText(text); }
  async undo() { await this.root.getByRole('button', { name: 'Undo' }).click(); }
}
