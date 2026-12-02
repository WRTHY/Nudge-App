import type { Locator, Page } from '@playwright/test';

type Box = { x: number; y: number; width: number; height: number };

/**
 * HTML5 drag and drop with real mouse input, for a window too short to show both ends at once.
 * `locator.dragTo` can't scroll mid-drag; this picks the source up, scrolls the target into
 * view (as a person would with the wheel), then drops at `at(box)` inside the target.
 */
export async function dragAndDrop(page: Page, source: Locator, target: Locator, at: (b: Box) => { x: number; y: number } = (b) => ({ x: 40, y: b.height / 2 })) {
  // If a re-render swaps the source out between mouse-down and the first move, no drag starts.
  // Confirm the browser fired dragstart, and pick it up again if it didn't.
  for (let attempt = 1; ; attempt++) {
    const started = page.evaluate(() => new Promise<boolean>((resolve) => {
      document.addEventListener('dragstart', () => resolve(true), { once: true, capture: true });
      setTimeout(() => resolve(false), 1500);
    }));
    // hover() scrolls into view and retries if the element is replaced underneath it.
    await source.hover({ position: { x: 10, y: 8 } });
    const s = (await source.boundingBox())!;
    await page.mouse.down();
    await page.mouse.move(s.x + 20, s.y + 14, { steps: 3 });
    if (await started) break;
    await page.mouse.up();
    if (attempt === 3) throw new Error('Drag never started: dragstart did not fire after 3 attempts');
  }
  await target.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const t = (await target.boundingBox())!;
  const p = at(t);
  await page.mouse.move(t.x + p.x, t.y + p.y, { steps: 6 });
  await page.mouse.up();
}
