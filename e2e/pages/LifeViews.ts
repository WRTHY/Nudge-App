import { expect, type Locator, type Page } from '@playwright/test';

/** The "This week" tab: measurements and the weekly journal. */
export class ThisWeek {
  readonly root: Locator;
  constructor(private readonly page: Page) { this.root = page.getByTestId('view-week'); }

  metric(name: string) { return this.root.getByTestId('metric').filter({ has: this.page.locator('.metric-head b', { hasText: name }) }); }

  async addMeasurement(m: { name: string; unit?: string; counts?: 'Adds up over the week' | 'Latest value counts' | 'Personal best'; goal?: number }) {
    await this.root.getByRole('button', { name: '+ Add' }).click();
    const form = this.root.getByTestId('metric-form');
    await form.getByLabel('Name').fill(m.name);
    if (m.unit) await form.getByLabel('Unit').fill(m.unit);
    if (m.counts) await form.getByLabel('How it counts').selectOption({ label: m.counts });
    if (m.goal != null) await form.getByLabel('Goal', { exact: true }).fill(String(m.goal));
    await form.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(this.metric(m.name)).toBeVisible();
  }

  /**
   * Log a value and wait for it to land. The view re-renders after each save (and once more after a
   * new measurement is added), and a re-render between typing and clicking Log wipes the value, so
   * the form submits empty and nothing is logged. Retry until the entry shows, but never log twice.
   */
  async log(name: string, value: number) {
    const card = this.metric(name);
    const entries = card.locator('.chip-e');
    const before = await entries.count();
    await expect(async () => {
      if ((await entries.count()) === before) {
        await card.getByLabel(`Value for ${name}`).fill(String(value));
        await card.getByRole('button', { name: 'Log' }).click();
      }
      await expect(entries).toHaveCount(before + 1, { timeout: 1_000 });
    }).toPass();
  }

  async setMilestone(text: string) {
    const field = this.root.getByTestId('journal').getByLabel('Milestone');
    await field.fill(text);
    await field.blur(); // saved on change
  }
}

/** The "Trends" tab: year totals, charts, the section heatmap and milestones. */
export class Trends {
  readonly root: Locator;
  constructor(private readonly page: Page) { this.root = page.getByTestId('view-trends'); }
  card(name: string) { return this.root.getByTestId('trend-card').filter({ has: this.page.getByRole('heading', { name, exact: true }) }); }
  milestones() { return this.root.locator('.timeline li'); }
}
