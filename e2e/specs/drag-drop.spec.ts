import { test, expect, withData } from '../fixtures';

test.describe('drag and drop', () => {
  test.use(withData((s) => {
    s.withoutStarterRoutine();
    // Stalest first: Alpha (9 days), Bravo (6), Charlie (3).
    s.touchOn(s.item('Alpha', { section: 'Work' }), [9]);
    s.touchOn(s.item('Bravo', { section: 'Work' }), [6]);
    s.touchOn(s.item('Charlie', { section: 'Work' }), [3]);
    s.item('Guitar practice', { section: 'Music' });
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
});
