import type { Locator, Page } from '@playwright/test';

type Box = { x: number; y: number; width: number; height: number };
type At = (b: Box) => { x: number; y: number };

/**
 * A drag in progress, started from a grip with real mouse input (see src/renderer/sortable.mjs).
 * Move it over things, look at the page mid-drag, then drop or cancel.
 */
export class Drag {
  constructor(private readonly page: Page) {}

  /** Press the grip and move far enough to lift. Retries if a re-render swapped the grip out. */
  static async start(page: Page, grip: Locator) {
    for (let attempt = 1; ; attempt++) {
      // Centre it first: a grip at the window's edge would start the drag's auto-scroll.
      await grip.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await grip.hover();
      const g = (await grip.boundingBox())!;
      await page.mouse.down();
      await page.mouse.move(g.x + g.width / 2 + 2, g.y + g.height / 2 + 12, { steps: 4 });
      if (await page.locator('.drag-ghost').count()) return new Drag(page);
      await page.mouse.up();
      if (attempt === 3) throw new Error('Drag never started: no lifted copy after 3 attempts');
    }
  }

  /** Move over `target`, at `at(box)` inside it. Scrolls it into view first, as a person would with the wheel. */
  async over(target: Locator, at: At = (b) => ({ x: 40, y: b.height / 2 })) {
    await target.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const t = (await target.boundingBox())!;
    const p = at(t);
    await this.page.mouse.move(t.x + p.x, t.y + p.y, { steps: 8 });
  }

  async drop() {
    await this.page.mouse.up();
    await this.page.locator('.drag-ghost').waitFor({ state: 'detached' });
  }

  async cancel() {
    await this.page.keyboard.press('Escape');
    await this.page.locator('.drag-ghost').waitFor({ state: 'detached' });
    await this.page.mouse.up();
  }
}

/** Pick `grip` up, move over `target` and drop at `at(box)` inside it. */
export async function dragAndDrop(page: Page, grip: Locator, target: Locator, at?: At) {
  const d = await Drag.start(page, grip);
  await d.over(target, at);
  await d.drop();
}
