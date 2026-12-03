import { test, expect, withData } from '../fixtures';
import type { Page } from '@playwright/test';

// The window is used edge to edge at every size, with no sideways scrolling. Today is one column
// on a narrow window and two on a wide one (Up next on the left third, sections on the right two).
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
/** How far right the furthest piece of Today reaches, as a share of the window. */
const reach = (page: Page) => page.evaluate(() => {
  const right = Math.max(...[...document.querySelectorAll('#view-today > :not([hidden])')].map((e) => e.getBoundingClientRect().right));
  return right / document.documentElement.clientWidth;
});
/** Today's two columns: the share of Today's width the sections take, and whether Up next is beside them. */
const split = (page: Page) => page.evaluate(() => {
  const today = document.getElementById('view-today')!.getBoundingClientRect();
  const sections = document.getElementById('sections')!.getBoundingClientRect();
  const next = document.getElementById('next')!.getBoundingClientRect();
  return { share: sections.width / today.width, beside: next.right <= sections.left };
});

const SIZES: Array<[string, number, number]> = [
  ['narrow side panel', 380, 800],
  ['half a laptop screen', 720, 800],
  ['laptop', 1280, 800],
  ['full HD', 1920, 1080],
  ['ultrawide', 2560, 1080],
];

test.describe('responsive layout', () => {
  test.use(many);

  for (const [name, width, height] of SIZES) {
    test(`${name} (${width}px) uses the whole width, with sections in one list`, async ({ nudge }) => {
      await nudge.page.setViewportSize({ width, height });
      await expect.poll(() => noSideScroll(nudge.page)).toBe(true);
      await expect.poll(() => reach(nudge.page)).toBeGreaterThan(0.94);
      // Sections never spread into columns of their own: one card under another.
      await expect.poll(() => sectionColumns(nudge.page)).toBe(1);
      const { share, beside } = await split(nudge.page);
      if (width >= 900) {
        // Up next and the add box on the left third, sections on the right two thirds.
        expect(beside).toBe(true);
        expect(share).toBeGreaterThan(0.6);
        expect(share).toBeLessThan(0.7);
      } else {
        expect(beside).toBe(false);
      }
    });
  }

  test('the sidebar ends with the light/dark toggle, Settings and the version', async ({ nudge }) => {
    await nudge.page.setViewportSize({ width: 1280, height: 800 });
    const foot = nudge.page.getByTestId('nav-foot');
    const top = async (l: ReturnType<typeof foot.getByRole>) => (await l.boundingBox())!.y;
    const theme = foot.getByRole('radiogroup', { name: 'Light or dark' });
    const settings = foot.getByRole('button', { name: 'Settings' });
    const version = foot.getByTestId('version');
    await expect(version).toHaveText(/^Version \d+\.\d+\.\d+/);
    expect(await top(theme)).toBeLessThan(await top(settings));
    expect(await top(settings)).toBeLessThan(await top(version));
    // The gear is gone from the header on a wide window; the sidebar's Settings opens it.
    await expect(nudge.page.getByTestId('settings-button')).toBeHidden();
    await settings.click();
    await expect(nudge.settings).toBeVisible();
    await nudge.closeSettings();

    await theme.getByRole('button', { name: 'Dark' }).click();
    await expect(nudge.page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(theme.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('on a narrow window the gear stays in the header', async ({ nudge }) => {
    await nudge.page.setViewportSize({ width: 420, height: 800 });
    await expect(nudge.page.getByTestId('settings-button')).toBeVisible();
    await expect(nudge.page.getByTestId('nav-foot')).toBeHidden();
  });

  test('Progress fills the width on a big screen', async ({ nudge }) => {
    await nudge.page.setViewportSize({ width: 1920, height: 1080 });
    await nudge.goTo('Progress');
    // Progress is a bento: the cards themselves reach the right edge, with no sideways scroll.
    await expect.poll(() => nudge.page.locator('#view-progress .panel, #view-progress .tile').evaluateAll((els) =>
      Math.max(...els.map((e) => e.getBoundingClientRect().right)) / 1920)).toBeGreaterThan(0.94);
    await expect.poll(() => noSideScroll(nudge.page)).toBe(true);
    // Snug: no card starts more than 24px below the one above it in the same column.
    const holes = await nudge.page.locator('#view-progress .panel, #view-progress .tile, #view-progress .week-nav, #view-progress .trend-head, #view-progress .review-line').evaluateAll((els) => {
      const boxes = els.map((e) => [e.className, e.getBoundingClientRect()] as const).filter(([, b]) => b.height > 0);
      let worst = 0;
      for (const [, b] of boxes) {
        const above = boxes.filter(([, o]) => o !== b && o.bottom <= b.top + 1 && o.left < b.right - 4 && o.right > b.left + 4);
        if (!above.length) continue;
        const gap = b.top - Math.max(...above.map(([, o]) => o.bottom));
        worst = Math.max(worst, gap);
      }
      return worst;
    });
    expect(holes).toBeLessThanOrEqual(24);
  });
});
