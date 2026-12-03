import { expect, type Locator, type Page } from '@playwright/test';

/** The Year tab: life goals, the open day and the full-year grid. */
export class YearView {
  readonly root: Locator;
  readonly goals: Locator;
  readonly goalForm: Locator;
  readonly grid: Locator;
  readonly day: Locator;
  readonly yearPick: Locator;
  constructor(private readonly page: Page) {
    this.root = page.getByTestId('view-year');
    this.goals = this.root.getByTestId('goals');
    this.goalForm = this.root.getByTestId('goal-form');
    this.grid = this.root.getByTestId('year-grid');
    this.day = this.root.getByTestId('year-day');
    this.yearPick = this.root.getByLabel('Year', { exact: true });
  }

  goal(title: string) { return this.goals.getByTestId('goal').filter({ has: this.page.locator('.goal-head b', { hasText: title }) }); }
  goalState(title: string) { return this.goal(title).getByTestId('goal-state'); }
  goalText(title: string) { return this.goal(title).getByTestId('goal-text'); }

  /** Add a goal through the form. `tracks` is the measurement, group or project, by its name. */
  async addGoal(g: { title: string; kind?: 'A measurement' | 'A group (e.g. 1000 lb club)' | 'A project'; tracks?: string; target?: number; by: string; from?: string }) {
    await this.goals.getByRole('button', { name: '+ Target' }).click();
    await this.goalForm.getByLabel('Goal', { exact: true }).fill(g.title);
    if (g.kind) await this.goalForm.getByLabel('Tracks').selectOption({ label: g.kind });
    if (g.tracks) {
      const field = this.goalForm.getByLabel(g.kind === 'A project' ? 'Project' : g.kind?.startsWith('A group') ? 'Group' : 'Measurement');
      await field.selectOption({ label: g.tracks });
    }
    if (g.target != null) await this.goalForm.getByLabel('Target').fill(String(g.target));
    if (g.from) await this.goalForm.getByLabel('From').fill(g.from);
    await this.goalForm.getByLabel('By').fill(g.by);
    await this.goalForm.getByRole('button', { name: 'Add goal' }).click();
    await expect(this.goal(g.title)).toBeVisible();
  }

  /** A day cell in the grid, by YYYY-MM-DD. */
  cell(day: string) { return this.grid.locator(`.yg-day[data-day="${day}"]`); }
  /** Open a day in the editor (clicking an open day closes it, so only click when it isn't open). */
  async openDay(day: string) {
    const open = (await this.day.count()) ? await this.day.getAttribute('data-day') : null;
    if (open !== day) await this.cell(day).click();
    await expect(this.day).toHaveAttribute('data-day', day);
  }

  /** Log a value on the open day and wait for it to land. */
  async log(measurement: string, value: number) {
    const chips = this.day.locator('.chip-e');
    const before = await chips.count();
    await this.day.getByLabel('Measurement').selectOption({ label: measurement });
    await this.day.getByLabel('Value').fill(String(value));
    await this.day.getByRole('button', { name: 'Log' }).click();
    await expect(chips).toHaveCount(before + 1);
  }
}

/** Social stats on This week: accounts, today's number and CSV imports. */
export class Social {
  readonly root: Locator;
  constructor(private readonly page: Page) { this.root = page.getByTestId('view-week').getByTestId('social'); }
  row(name: string) { return this.root.getByTestId('social-row').filter({ has: this.page.locator('.sr-name b', { hasText: name }) }); }
  value(name: string) { return this.row(name).locator('.sr-val'); }

  async addAccount(platform: string, name: string) {
    await this.root.getByRole('button', { name: '+ Account' }).click();
    await this.root.getByLabel('Platform').selectOption({ label: platform });
    await this.root.getByLabel('What to track').fill(name);
    await this.root.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(this.row(name)).toBeVisible();
  }

  async logToday(name: string, value: number) {
    await this.row(name).getByLabel(`Today's number for ${name}`).fill(String(value));
    await this.row(name).getByRole('button', { name: 'Log' }).click();
  }

  async importCsv(name: string, csv: string) {
    await this.row(name).getByLabel(`Import a CSV for ${name}`).setInputFiles({ name: 'export.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  }
}

/** The AI chat inside the weekly review. */
export class AiReview {
  readonly root: Locator;
  readonly start: Locator;
  readonly reply: Locator;
  constructor(page: Page) {
    const review = page.getByTestId('weekly-review');
    this.root = review.getByTestId('ai-review');
    this.start = review.getByRole('button', { name: 'Talk it through with AI' });
    this.reply = this.root.getByLabel('Reply to the AI');
  }
  aiTurns() { return this.root.locator('.ar-ai'); }
  picks() { return this.root.locator('.ar-picks .chip'); }
  async send(text: string) { await this.reply.fill(text); await this.root.getByRole('button', { name: 'Send' }).click(); }
  async usePicks() { await this.root.getByRole('button', { name: 'Use these' }).click(); }
}
