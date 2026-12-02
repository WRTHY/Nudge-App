import { expect, type Locator, type Page } from '@playwright/test';
import { dragAndDrop } from '../support/drag';

/** The section cards (Work, Personal, Music…) and their item rows. */
export class Sections {
  readonly root: Locator;
  constructor(private readonly page: Page) { this.root = page.getByTestId('sections'); }

  section(name: string) {
    return this.root.getByTestId('section').filter({ has: this.page.getByRole('heading', { name, exact: true }) });
  }
  /** Section names in on-screen order. */
  async names() { return this.root.getByTestId('section').locator('h2').allInnerTexts(); }

  row(title: string, within?: string) {
    const scope = within ? this.section(within) : this.root;
    return scope.getByTestId('item-row').filter({ has: this.page.locator('.title', { hasText: title }) });
  }
  /** Row titles of one section, in on-screen order (tags stripped). */
  async titles(section: string) {
    return this.section(section).getByTestId('item-row').locator('.title').evaluateAll((els) =>
      els.map((e) => (e.firstChild?.textContent ?? '').trim()));
  }

  async tick(title: string) { await this.row(title).getByRole('button', { name: /^(Did it today|Mark done)$/ }).click(); }
  async open(title: string) { await this.row(title).locator('.title').click(); }

  /** Drag a row onto another row (lands above it) or onto a section (lands at its end). */
  async dragRow(title: string, target: { before: string } | { section: string }) {
    const handle = this.row(title).locator('.title');
    if ('before' in target) await dragAndDrop(this.page, handle, this.row(target.before), (b) => ({ x: 20, y: b.height * 0.2 }));
    else await dragAndDrop(this.page, handle, this.section(target.section), (b) => ({ x: 40, y: b.height - 8 }));
  }

  async dragSection(name: string, before: string) {
    await dragAndDrop(this.page, this.section(name).locator('.section-head h2'), this.section(before).locator('.section-head'), () => ({ x: 40, y: 2 }));
  }

  async expectRowIn(title: string, section: string) { await expect(this.row(title, section)).toBeVisible(); }
}
