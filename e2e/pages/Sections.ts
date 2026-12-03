import { expect, type Locator, type Page } from '@playwright/test';
import { Drag, dragAndDrop } from '../support/drag';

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

  /** The folded Done list at the bottom of a section. */
  doneList(section: string) { return this.section(section).getByTestId('done-list'); }
  doneRow(title: string, section: string) {
    return this.doneList(section).getByTestId('done-row').filter({ hasText: title });
  }
  /** Open a row's edit panel and its More fold (kind, cue, steps, playlist, priority, park). */
  async more(title: string) {
    const row = this.row(title);
    if (!(await row.getByTestId('edit-more').isVisible())) await this.open(title);
    const more = row.getByTestId('edit-more');
    if ((await more.getAttribute('open')) === null) await more.locator('summary').click();
    return more;
  }
  /** The New / Ongoing / Finished meter on a card. */
  meter(title: string) { return this.row(title).getByTestId('meter'); }
  async setStage(title: string, stage: 'New' | 'Ongoing' | 'Finished') {
    await this.meter(title).getByRole('radio', { name: stage, exact: true }).click();
  }
  async finish(title: string) { await this.setStage(title, 'Finished'); }

  /** Work on it today: the tick on a project, or Finished on a one-off (which has no tick). */
  async tick(title: string) {
    const check = this.row(title).getByRole('button', { name: 'Did it today' });
    if (await check.count()) await check.click();
    else await this.setStage(title, 'Finished');
  }
  async open(title: string) { await this.row(title).locator('.title').click(); }

  /** A row's drag handle. */
  grip(title: string) { return this.row(title).getByRole('button', { name: `Drag to reorder ${title}` }); }
  sectionGrip(name: string) { return this.section(name).getByRole('button', { name: `Drag to reorder ${name}` }); }

  /** Drag a row onto another row (lands above it) or onto a section (lands at its end). */
  async dragRow(title: string, target: { before: string } | { section: string }) {
    if ('before' in target) await dragAndDrop(this.page, this.grip(title), this.row(target.before), (b) => ({ x: 40, y: b.height * 0.2 }));
    else await dragAndDrop(this.page, this.grip(title), this.section(target.section), (b) => ({ x: 40, y: b.height - 8 }));
  }
  /** Pick a row up and keep holding it, to look at the page mid-drag. */
  async pickUp(title: string) { return Drag.start(this.page, this.grip(title)); }
  async pickUpSection(name: string) { return Drag.start(this.page, this.sectionGrip(name)); }

  /** Drop a section where another one is, by passing over it. */
  async dragSection(name: string, onto: string) {
    await dragAndDrop(this.page, this.sectionGrip(name), this.section(onto).locator('.section-head'), (b) => ({ x: b.width / 2, y: b.height / 2 }));
  }

  /** Where each section card sits on the page, as "top,left" (scrolling doesn't change it). */
  async positions() {
    return this.root.getByTestId('section').evaluateAll((els) => els.map((e) => {
      const r = e.getBoundingClientRect();
      return `${Math.round(r.top + window.scrollY)},${Math.round(r.left + window.scrollX)}`;
    }));
  }

  /** What one section shows mid-drag, top to bottom: row titles, with '[gap]' where the dragged one will land. */
  async layoutMidDrag(section: string) {
    return this.section(section).locator('.row[data-id], .inbox-row[data-id]').evaluateAll((els) =>
      els.map((e) => (e.classList.contains('drag-source') ? '[gap]' : (e.querySelector('.title')?.firstChild?.textContent ?? '').trim())));
  }

  async expectRowIn(title: string, section: string) { await expect(this.row(title, section)).toBeVisible(); }
}
