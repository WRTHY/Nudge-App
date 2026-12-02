import { expect, type Locator, type Page } from '@playwright/test';

/** The steps list in a project's edit panel: tick, star as milestone, add, remove. */
export class StepsEditor {
  constructor(readonly root: Locator) {}
  row(title: string) { return this.root.getByTestId('step-row').filter({ hasText: title }); }
  // Each waits for the list to redraw after the change, so the next action doesn't land on a part
  // of the panel that's about to be replaced (a new step typed mid-redraw was being lost).
  async tick(title: string) {
    await this.row(title).getByRole('button', { name: `Done: ${title}` }).click();
    await expect(this.row(title).getByRole('button', { name: `Undo: ${title}` })).toBeVisible();
  }
  async untick(title: string) {
    await this.row(title).getByRole('button', { name: `Undo: ${title}` }).click();
    await expect(this.row(title).getByRole('button', { name: `Done: ${title}` })).toBeVisible();
  }
  milestone(title: string) { return this.row(title).getByRole('button', { name: `Milestone: ${title}` }); }
  async add(title: string, opts: { milestone?: boolean } = {}) {
    await this.root.getByLabel('New step', { exact: true }).fill(title);
    if (opts.milestone) await this.root.getByLabel('New step is a milestone').check();
    await this.root.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(this.row(title)).toBeVisible();
  }
}

/** Settings → Look & badges: colour themes, badges, the playlist and the Phase 3 switches. */
export class MomentumSettings {
  readonly root: Locator;
  readonly playlist: Locator;
  constructor(private readonly page: Page) {
    this.root = page.getByTestId('momentum-settings');
    this.playlist = this.root.getByLabel('Playlist link');
  }
  theme(label: string) { return this.root.getByTestId('theme-pick').filter({ hasText: label }); }
  badge(label: string) { return this.root.getByTestId('badge').filter({ has: this.page.locator('b', { hasText: label }) }); }
  toggle(label: 'Celebrations' | 'Learn from my history' | 'Evening check-in' | 'Daily variety') { return this.root.getByLabel(label, { exact: true }); }
  async savePlaylist(url: string) {
    await this.playlist.fill(url);
    await this.root.getByRole('button', { name: 'Save', exact: true }).click();
  }
  async close() { await this.page.getByTestId('settings').getByRole('button', { name: 'Done', exact: true }).click(); }
}
