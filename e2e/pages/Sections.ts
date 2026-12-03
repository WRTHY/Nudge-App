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
  /** A task card's edit panel (title, description, due, what Start opens, delete), opened if it isn't. */
  async edit(title: string) {
    const row = this.row(title);
    if (!(await row.getByTestId('task-edit').isVisible())) await this.open(title);
    return row.getByTestId('task-edit');
  }
  /** A routine's edit panel and its More fold (kind, repeat days, cue). Task cards have no More. */
  async more(title: string) {
    const row = this.row(title);
    if (!(await row.getByTestId('edit-more').isVisible())) await this.open(title);
    const more = row.getByTestId('edit-more');
    if ((await more.getAttribute('open')) === null) await more.locator('summary').click();
    return more;
  }
  /** The square Start button on a task card: moves it to Ongoing and opens its link. */
  startButton(title: string) { return this.row(title).getByTestId('start-task'); }
  async start(title: string) { await this.startButton(title).click(); }
  /** The due date on a collapsed card. */
  due(title: string) { return this.row(title).getByTestId('due'); }
  /** The step Up next shows for an item, read from the app's data (cards don't show steps). */
  async nextStep(title: string) {
    return this.page.evaluate((t) => (window as unknown as { tracker: { snapshot(): Promise<{ items: Array<{ title: string; nextStep: string | null }> }> } })
      .tracker.snapshot().then((s) => s.items.find((i) => i.title === t)?.nextStep ?? null), title);
  }
  /** The New / Ongoing / Finished meter on a card. */
  meter(title: string) { return this.row(title).getByTestId('meter'); }
  async setStage(title: string, stage: 'New' | 'Ongoing' | 'Finished') {
    await this.meter(title).getByRole('radio', { name: stage, exact: true }).click();
  }
  async finish(title: string) { await this.setStage(title, 'Finished'); }

  /** Work on it today: the tick on a routine, or Start on a task card (which logs today and moves it to Ongoing). */
  async tick(title: string) {
    const check = this.row(title).getByRole('button', { name: 'Did it today' });
    if (await check.count()) await check.click();
    else await this.start(title);
  }
  async open(title: string) { await this.row(title).locator('.title').first().click(); }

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
