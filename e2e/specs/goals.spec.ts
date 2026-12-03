import { test, expect, withData } from '../fixtures';

// Goals: north stars broken into cards, and a brainstorm for ideas that aren't goals yet.
test.describe('goals', () => {
  test.use(withData((s) => { s.withoutStarterRoutine(); }));

  const goals = (page: import('@playwright/test').Page) => page.getByTestId('view-goals');
  const goal = (page: import('@playwright/test').Page, title: string) =>
    goals(page).getByTestId('goal').filter({ has: page.locator(`.aim-title[value="${title}"]`) });

  test('a goal breaks into cards that show up on Today, and finishing them fills it in', async ({ nudge }) => {
    const page = nudge.page;
    await page.getByRole('tab', { name: 'Goals' }).click();
    await goals(page).getByLabel('New goal').fill('Release a 4-song EP');
    await goals(page).getByRole('button', { name: 'Add goal' }).click();
    const ep = goal(page, 'Release a 4-song EP');
    await expect(ep.getByTestId('goal-progress')).toContainText('No cards yet');

    for (const t of ['Song 1', 'Cover art']) {
      await ep.getByLabel('New card for Release a 4-song EP').fill(t);
      await ep.getByLabel('New card for Release a 4-song EP').press('Enter');
    }
    await expect(ep.getByTestId('aim-card')).toHaveText(['Song 1', 'Cover art']);
    await expect(ep.getByTestId('goal-progress')).toContainText('0 of 2 done');

    // A card opens on Today, where it's an ordinary card.
    await ep.getByRole('button', { name: 'Song 1' }).click();
    await expect(nudge.sections.row('Song 1', 'Music').getByTestId('task-edit')).toBeVisible();
    await nudge.sections.finish('Song 1');

    await page.getByRole('tab', { name: 'Goals' }).click();
    await expect(ep.getByTestId('goal-progress')).toContainText('1 of 2 done');
  });

  test('ideas wait in the brainstorm until one becomes a goal; deleting a goal can be undone', async ({ nudge }) => {
    const page = nudge.page;
    await page.getByRole('tab', { name: 'Goals' }).click();
    const bs = goals(page).getByTestId('brainstorm');
    await bs.getByLabel('New idea').fill('Monthly live set');
    await bs.getByLabel('New idea').press('Enter');
    await expect(bs.getByTestId('idea')).toHaveText([/Monthly live set/]);
    await bs.getByTestId('idea').getByRole('button', { name: 'Make it a goal' }).click();
    await expect(bs.getByTestId('idea')).toHaveCount(0);
    await expect(goal(page, 'Monthly live set')).toBeVisible();

    await goal(page, 'Monthly live set').getByRole('button', { name: 'Delete goal Monthly live set' }).click();
    await expect(goal(page, 'Monthly live set')).toHaveCount(0);
    await nudge.toast.undo();
    await expect(goal(page, 'Monthly live set')).toBeVisible();
  });

  test('a card made on Today can join a goal from its Goal picker', async ({ nudge }) => {
    const page = nudge.page;
    await page.getByRole('tab', { name: 'Goals' }).click();
    await goals(page).getByLabel('New goal').fill('Release a 4-song EP');
    await goals(page).getByRole('button', { name: 'Add goal' }).click();
    await page.getByRole('tab', { name: 'Today' }).click();
    await nudge.add('Mix song 3', { section: 'Music', kind: 'One-off' });
    const panel = await nudge.sections.edit('Mix song 3');
    await panel.getByLabel('Goal').selectOption({ label: 'Release a 4-song EP' });
    await page.getByRole('tab', { name: 'Goals' }).click();
    await expect(goal(page, 'Release a 4-song EP').getByTestId('aim-card')).toHaveText(['Mix song 3']);
  });
});
