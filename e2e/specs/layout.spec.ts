import { test, expect, withData } from '../fixtures';
import type { Page } from '@playwright/test';

// The window is used edge to edge at every size: no centred column, no sideways scrolling,
// and sections spread into more columns as the window gets wider.
const many = withData((s) => {
  s.withoutStarterRoutine();
  for (const sec of ['Work', 'Personal', 'Music', 'Fitness', 'Home', 'Learning']) {
    s.touchOn(s.item(`${sec} project`, { section: sec }), [3]);
    s.touchOn(s.item(`Another ${sec.toLowerCase()} thing`, { section: sec }), [5]);
  }
});

/** Distinct left edges of the visible section cards: how many columns they sit in. */
const sectionColumns = (page: Page) => page.getByTestId('section').evaluateAll(
  (els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().left))).size,
);
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
/** How far right the furthest piece of the Projects view reaches, as a share of the window. */
const reach = (page: Page) => page.evaluate(() => {
  const right = Math.max(...[...document.querySelectorAll('#view-today > :not([hidden])')].map((e) => e.getBoundingClientRect().right));
  return right / document.documentElement.clientWidth;
});

const SIZES: Array<[string, number, number, number]> = [
  // name, width, height, minimum section columns
  ['narrow side panel', 380, 800, 1],
  ['half a laptop screen', 720, 800, 2],
  ['laptop', 1280, 800, 2],
  ['full HD', 1920, 1080, 4],
  ['ultrawide', 2560, 1080, 5],
];

test.describe('responsive layout', () => {
  test.use(many);

  for (const [name, width, height, cols] of SIZES) {
    test(`${name} (${width}px) uses the whole width`, async ({ nudge }) => {
      await nudge.page.setViewportSize({ width, height });
      await expect.poll(() => noSideScroll(nudge.page)).toBe(true);
      await expect.poll(() => reach(nudge.page)).toBeGreaterThan(0.94);
      await expect.poll(() => sectionColumns(nudge.page)).toBeGreaterThanOrEqual(cols);
    });
  }

  test('This week and Trends fill the width on a big screen', async ({ nudge }) => {
    await nudge.page.setViewportSize({ width: 1920, height: 1080 });
    for (const tab of ['This week', 'Trends'] as const) {
      await nudge.goTo(tab);
      const view = nudge.page.locator(tab === 'This week' ? '#view-week' : '#view-trends');
      await expect.poll(async () => {
        const box = await view.boundingBox();
        return box ? (box.x + box.width) / 1920 : 0;
      }).toBeGreaterThan(0.94);
      await expect.poll(() => noSideScroll(nudge.page)).toBe(true);
    }
  });
});
