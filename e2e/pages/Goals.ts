import { expect, type Locator, type Page } from '@playwright/test';

type NumberKind = 'A measurement' | 'A group (e.g. 1000 lb club)';

/**
 * The Projects tab (the "goals" view in the code): a wall of project tiles, and a page per project
 * with its cards, momentum, numbers and notes. A project breaks into cards, tracks a number with a
 * pace (the old Targets from Progress), or both.
 */
export class GoalsPage {
  readonly root: Locator;
  /** The open project's page. */
  readonly project: Locator;
  constructor(private readonly page: Page) {
    this.root = page.getByTestId('view-goals');
    this.project = this.root.getByTestId('project');
  }

  /** A project by its title: its tile on the wall, or its page when that's open. */
  goal(title: string) { return this.root.locator(`[data-title="${title.replace(/"/g, '\\"')}"]`); }
  /** Its tile on the wall. */
  tile(title: string) { return this.root.getByTestId('goal').and(this.goal(title)); }
  /** The numbers a project tracks (usually one). */
  numbers(title: string) { return this.goal(title).getByTestId('number'); }
  numberState(title: string) { return this.numbers(title).first().getByTestId('goal-state'); }
  numberText(title: string) { return this.numbers(title).first().getByTestId('goal-text'); }

  /** Back to the wall of tiles, from a project's page. */
  async back() {
    if (await this.project.isVisible()) await this.root.getByRole('button', { name: 'All projects' }).click();
    await expect(this.project).toBeHidden();
  }

  /** Open a project's page. Returns it. */
  async open(title: string) {
    const page = this.project.and(this.goal(title));
    if (await page.isVisible()) return page;
    await this.back();
    await this.root.getByRole('button', { name: `Open ${title}` }).click();
    await expect(page).toBeVisible();
    return page;
  }

  /** Add a project: it opens on its own page, ready for its first card. */
  async add(title: string) {
    await this.back();
    await this.root.getByLabel('New goal').fill(title);
    await this.root.getByRole('button', { name: 'Add project' }).click();
    await expect(this.project.and(this.goal(title))).toBeVisible();
  }

  /** Add cards to a project from its page. */
  async addCards(title: string, cards: string[]) {
    const page = await this.open(title);
    for (const t of cards) {
      await page.getByLabel(`New card for ${title}`).fill(t);
      await page.getByLabel(`New card for ${title}`).press('Enter');
      await expect(page.getByTestId('aim-card').filter({ hasText: t })).toBeVisible();
    }
  }

  /** "Track a number" on a project: a measurement (or a group of them) and the number to reach. */
  async trackNumber(title: string, n: { kind?: NumberKind; tracks: string; target: number }) {
    const goal = await this.open(title);
    await goal.getByRole('button', { name: /^Track (a|another) number$/ }).click();
    const form = goal.getByTestId('number-form');
    if (n.kind) await form.getByLabel('Tracks').selectOption({ label: n.kind });
    await form.getByLabel(n.kind?.startsWith('A group') ? 'Group' : 'Measurement').selectOption({ label: n.tracks });
    await form.getByLabel('Target').fill(String(n.target));
    await form.getByRole('button', { name: 'Track it' }).click();
    await expect(form).toBeHidden();
  }
}
