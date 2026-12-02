import { expect, type Locator, type Page } from '@playwright/test';

/** The "Up next" hero card: the one suggestion, its first step, and the focus timer when running. */
export class UpNextCard {
  readonly root: Locator;
  readonly title: Locator;
  readonly reason: Locator;
  readonly firstStep: Locator;
  readonly firstStepInput: Locator;
  readonly startButton: Locator;
  readonly clock: Locator;
  readonly aiSteps: Locator;
  readonly nextStepForm: Locator;

  constructor(private readonly page: Page) {
    this.root = page.getByTestId('up-next');
    this.title = this.root.locator('.next-title');
    this.reason = this.root.locator('.next-why');
    this.firstStep = this.root.locator('.step-text');
    this.firstStepInput = this.root.getByLabel("First, what's a 2-minute first move?");
    this.startButton = this.root.getByRole('button', { name: /^Start \d+ min$/ });
    this.clock = this.root.getByTestId('focus-clock');
    this.aiSteps = this.root.getByTestId('ai-steps');
    this.nextStepForm = this.root.getByTestId('next-step-form');
  }

  async expectSuggesting(title: string) {
    await expect(this.root.locator('.next-label')).toContainText('Up next');
    await expect(this.title).toHaveText(title);
  }

  button(name: string | RegExp) { return this.root.getByRole('button', { name, exact: typeof name === 'string' }); }

  async notThis() { await this.button('Not this').click(); }
  async notToday() { await this.button('Not today').click(); }
  async didIt() { await this.root.getByRole('button', { name: /^(Did it today|Done)$/ }).click(); }

  /** Pick a session length on the 5 / 10 / 25 switch. */
  async chooseLength(minutes: 5 | 10 | 25) {
    await this.root.getByRole('radiogroup', { name: 'Session length in minutes' }).getByRole('button', { name: String(minutes), exact: true }).click();
  }
  lengthButton(minutes: number) {
    return this.root.getByRole('radiogroup', { name: 'Session length in minutes' }).getByRole('button', { name: String(minutes), exact: true });
  }

  async guess(label: '15m' | '30m' | '1h' | '2h+') {
    await this.root.getByRole('group', { name: 'Optional: guess how long this takes' }).getByRole('button', { name: label, exact: true }).click();
  }

  async saveFirstStep(text: string) {
    await this.firstStepInput.fill(text);
    await this.firstStepInput.press('Enter');
  }

  async start() { await this.startButton.click(); await expect(this.clock).toBeVisible(); }
  async stop() { await this.button('Stop (still counts)').click(); await expect(this.nextStepForm).toBeVisible(); }

  async saveNextStep(text: string) {
    await this.nextStepForm.getByLabel(/next tiny step/).fill(text);
    await this.nextStepForm.getByRole('button', { name: 'Save step' }).click();
  }

  async breakItDown() { await this.button('Break it down for me').click(); }
  aiStep(index: number) { return this.aiSteps.locator('li').nth(index); }
}
