import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The "Up next" hero card (2026-12-08): a task picker, a time picker on a dashed clock ring, and
 * Start. Running, the ring is the clock. When the time is up or you stop, it asks how close the
 * task is on the red-to-green progress bar.
 */
export class UpNextCard {
  readonly root: Locator;
  /** The task: the picked one in the picker, or the line at the top while a timer runs. */
  readonly title: Locator;
  readonly taskPick: Locator;
  readonly timePick: Locator;
  readonly startButton: Locator;
  readonly clock: Locator;
  /** "How close is it?": the big progress bar after a session. */
  readonly progressAsk: Locator;
  readonly progress: Locator;

  constructor(private readonly page: Page) {
    this.root = page.getByTestId('up-next');
    this.title = this.root.locator('.next-title, .task-pick selectedcontent .tp-title');
    this.taskPick = this.root.getByTestId('task-pick');
    this.timePick = this.root.getByTestId('time-pick');
    this.startButton = this.root.getByRole('button', { name: 'Start', exact: true });
    this.clock = this.root.getByTestId('focus-clock');
    this.progressAsk = this.root.getByTestId('progress-ask');
    this.progress = this.progressAsk.getByTestId('progress');
  }

  async expectSuggesting(title: string) {
    await expect(this.root.locator('.next-label')).toContainText('Up next');
    await expect(this.title).toHaveText(title);
  }

  button(name: string | RegExp) { return this.root.getByRole('button', { name, exact: typeof name === 'string' }); }

  /** The titles the task picker offers, in order. */
  async options() {
    return this.taskPick.locator('option .tp-title').allTextContents();
  }

  /** Pick a task by its title. */
  async pick(title: string) {
    const value = await this.taskPick.locator('option').filter({ has: this.page.locator('.tp-title', { hasText: title }) }).first().getAttribute('value');
    await this.taskPick.selectOption(value!);
    await expect(this.title).toHaveText(title);
  }

  /** Pick how long: minutes, or 'pomo' for pomodoro rounds. */
  async setTime(v: 5 | 10 | 25 | 45 | 60 | 'pomo') {
    await this.timePick.selectOption(String(v));
    await expect(this.timePick).toHaveValue(String(v));
  }

  async start() { await this.startButton.click(); await expect(this.clock).toBeVisible(); }
  async stop() { await this.button('Stop').click(); await expect(this.progressAsk).toBeVisible(); }

  /** Set the big bar with the keyboard: Home, then right arrow steps of 5. End finishes the task. */
  async markProgress(p: number | 'done') {
    await this.progress.focus();
    await this.progress.press('Home');
    if (p === 'done') { await this.progress.press('End'); return; }
    for (let i = 0; i < Math.round(p / 5); i++) await this.progress.press('ArrowRight');
    await expect(this.progress).toHaveAttribute('data-value', String(Math.round(p / 5) * 5));
  }
}
