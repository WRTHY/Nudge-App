import { test, expect, withData } from '../fixtures';
import { dragAndDrop } from '../support/drag';

test.describe('drag and drop', () => {
  test.use(withData((s) => {
    s.withoutStarterRoutine();
    // Stalest first: Alpha (9 days), Bravo (6), Charlie (3).
    s.touchOn(s.item('Alpha', { section: 'Work' }), [9]);
    s.touchOn(s.item('Bravo', { section: 'Work' }), [6]);
    s.touchOn(s.item('Charlie', { section: 'Work' }), [3]);
    // Started too, so it shares Charlie's In progress group once Charlie lands in Music.
    s.touchOn(s.item('Guitar practice', { section: 'Music' }), [12]);
  }));

  test('reorders rows inside a section, and the order sticks', async ({ nudge, relaunch }) => {
    expect(await nudge.sections.titles('Work')).toEqual(['Alpha', 'Bravo', 'Charlie']);
    await nudge.sections.dragRow('Charlie', { before: 'Alpha' });
    await nudge.toast.expectMessage('Moved Charlie');
    await expect.poll(() => nudge.sections.titles('Work')).toEqual(['Charlie', 'Alpha', 'Bravo']);

    const again = await relaunch();
    expect(await again.sections.titles('Work')).toEqual(['Charlie', 'Alpha', 'Bravo']);
  });

  test('the sort button puts a hand-ordered section back to stalest first', async ({ nudge }) => {
    await nudge.sections.dragRow('Charlie', { before: 'Alpha' });
    await expect.poll(() => nudge.sections.titles('Work')).toEqual(['Charlie', 'Alpha', 'Bravo']);
    await nudge.sections.section('Work').getByRole('button', { name: 'Sort stalest first' }).click();
    await expect.poll(() => nudge.sections.titles('Work')).toEqual(['Alpha', 'Bravo', 'Charlie']);
  });

  test('moves a row to another section, with undo', async ({ nudge }) => {
    await nudge.sections.dragRow('Bravo', { section: 'Music' });
    await nudge.toast.expectMessage('Moved Bravo to Music');
    await nudge.sections.expectRowIn('Bravo', 'Music');
    expect(await nudge.sections.titles('Work')).toEqual(['Alpha', 'Charlie']);

    await nudge.toast.undo();
    await expect.poll(() => nudge.sections.titles('Work')).toEqual(['Alpha', 'Bravo', 'Charlie']);
  });

  test('drags an Inbox item straight into a section', async ({ nudge }) => {
    await nudge.brainDump.openWithShortcut();
    await nudge.brainDump.dump(['Call the plumber']);
    await nudge.dragInboxItem('Call the plumber', 'Personal');
    await nudge.sections.expectRowIn('Call the plumber', 'Personal');
    await expect(nudge.inbox).toBeHidden();
  });

  test('reorders sections by their headers', async ({ nudge }) => {
    await nudge.sections.dragSection('Music', 'Work');
    await nudge.toast.expectMessage('Sections reordered');
    await expect.poll(() => nudge.sections.names()).toEqual(['Music', 'Work', 'Personal']);
  });

  test('every row and section has a visible drag handle', async ({ nudge }) => {
    for (const t of ['Alpha', 'Bravo', 'Charlie', 'Guitar practice']) await expect(nudge.sections.grip(t)).toBeVisible();
    for (const n of ['Work', 'Personal', 'Music']) await expect(nudge.sections.sectionGrip(n)).toBeVisible();
  });

  test('leaves a gap where the row will land, and the others make room', async ({ nudge }) => {
    const drag = await nudge.sections.pickUp('Charlie');
    // Picked up: the gap stays where it was.
    expect(await nudge.sections.layoutMidDrag('Work')).toEqual(['Alpha', 'Bravo', '[gap]']);
    await drag.over(nudge.sections.row('Alpha'), (b) => ({ x: 40, y: b.height * 0.2 }));
    await expect.poll(() => nudge.sections.layoutMidDrag('Work')).toEqual(['[gap]', 'Alpha', 'Bravo']);
    // Over another section, the gap moves there.
    await drag.over(nudge.sections.section('Music'), (b) => ({ x: 40, y: b.height - 8 }));
    await expect.poll(() => nudge.sections.layoutMidDrag('Music')).toEqual(['Guitar practice', '[gap]']);
    expect(await nudge.sections.layoutMidDrag('Work')).toEqual(['Alpha', 'Bravo']);
    await drag.drop();
    await nudge.toast.expectMessage('Moved Charlie to Music');
    await expect.poll(() => nudge.sections.titles('Music')).toEqual(['Guitar practice', 'Charlie']);
  });

  test('Esc puts it back where it was', async ({ nudge }) => {
    const drag = await nudge.sections.pickUp('Charlie');
    await drag.over(nudge.sections.row('Alpha'), (b) => ({ x: 40, y: b.height * 0.2 }));
    await expect.poll(() => nudge.sections.layoutMidDrag('Work')).toEqual(['[gap]', 'Alpha', 'Bravo']);
    await drag.cancel();
    expect(await nudge.sections.titles('Work')).toEqual(['Alpha', 'Bravo', 'Charlie']);
    await expect(nudge.toast.root).toBeHidden();
  });

  // PR #21: a refresh mid-drag (window focus, the strip, the 30-minute tick) used to cancel it.
  test('a background refresh mid-drag does not cancel it', async ({ nudge, app }) => {
    const drag = await nudge.sections.pickUp('Charlie');
    await drag.over(nudge.sections.row('Alpha'), (b) => ({ x: 40, y: b.height * 0.2 }));
    await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send('refresh'); });
    // Give the refresh time to land, then check the drag is still going.
    await nudge.page.evaluate(() => new Promise((r) => setTimeout(r, 300)));
    expect(await nudge.sections.layoutMidDrag('Work')).toEqual(['[gap]', 'Alpha', 'Bravo']);
    await drag.drop();
    await expect.poll(() => nudge.sections.titles('Work')).toEqual(['Charlie', 'Alpha', 'Bravo']);
  });

  test('clicking a title still opens it, and a click on the handle does nothing', async ({ nudge }) => {
    await nudge.sections.grip('Bravo').click();
    expect(await nudge.sections.titles('Work')).toEqual(['Alpha', 'Bravo', 'Charlie']);
    await nudge.sections.open('Bravo');
    await expect(nudge.sections.row('Bravo').getByLabel('Title')).toBeVisible();
  });

  test('arrow keys on a handle move the row one place', async ({ nudge }) => {
    await nudge.sections.grip('Charlie').focus();
    await nudge.page.keyboard.press('ArrowUp');
    await expect.poll(() => nudge.sections.titles('Work')).toEqual(['Alpha', 'Charlie', 'Bravo']);
    await expect(nudge.sections.grip('Charlie')).toBeFocused();
    await nudge.page.keyboard.press('ArrowUp');
    await expect.poll(() => nudge.sections.titles('Work')).toEqual(['Charlie', 'Alpha', 'Bravo']);
  });

  test.describe('on a wide window, where sections are one list on the right', () => {
    test.beforeEach(async ({ nudge }) => { await nudge.page.setViewportSize({ width: 1400, height: 900 }); });

    test('moves a row into another section further down the list', async ({ nudge }) => {
      await dragAndDrop(nudge.page, nudge.sections.grip('Bravo'), nudge.sections.section('Personal'), (b) => ({ x: 40, y: b.height / 2 }));
      await nudge.toast.expectMessage('Moved Bravo to Personal');
      await nudge.sections.expectRowIn('Bravo', 'Personal');
    });

    test('reorders sections in the list without the others jumping around mid-drag', async ({ nudge }) => {
      const spots = () => nudge.sections.positions();
      const before = await spots();
      const drag = await nudge.sections.pickUpSection('Music');
      // Picking it up leaves every section exactly where it was.
      expect(await spots()).toEqual(before);
      await drag.over(nudge.sections.section('Work').locator('.section-head'), (b) => ({ x: b.width / 2, y: b.height / 2 }));
      await drag.drop();
      await nudge.toast.expectMessage('Sections reordered');
      await expect.poll(() => nudge.sections.names()).toEqual(['Music', 'Work', 'Personal']);
    });
  });
});
