import { test, expect, withData } from '../fixtures';

// To do / In progress / Done inside each section.
test.describe('project states', () => {
  test.use(withData((s) => {
    s.withoutStarterRoutine();
    s.item('Start a podcast', { section: 'Personal' });              // never touched: To do
    s.touchOn(s.item('Website', { section: 'Personal' }), [3]);      // started: In progress
    s.touchOn(s.item('Quarterly report', { section: 'Work' }), [1]); // Work has only open, started work
  }));

  test('a section groups In progress above To do; one of a kind needs no labels', async ({ nudge }) => {
    await expect(nudge.sections.groupLabels('Personal')).toHaveText(['In progress', 'To do']);
    expect(await nudge.sections.titles('Personal')).toEqual(['Website', 'Start a podcast']);
    await expect(nudge.sections.groupLabels('Work')).toHaveCount(0);
    await expect(nudge.sections.doneList('Work')).toHaveCount(0);
  });

  test('starting something moves it to In progress', async ({ nudge }) => {
    await nudge.sections.tick('Start a podcast');
    await expect(nudge.sections.groupLabels('Personal')).toHaveCount(0);
    expect(await nudge.sections.titles('Personal')).toEqual(['Website', 'Start a podcast']); // stalest first
  });

  test('a finished project folds into Done, can be undone and reopened', async ({ nudge }) => {
    await nudge.sections.finish('Website');
    await nudge.toast.expectMessage('Finished: Website');
    await expect(nudge.sections.row('Website')).toHaveCount(0);
    await expect(nudge.sections.doneList('Personal').locator('summary')).toHaveText('Done 1');
    await expect(nudge.sections.groupLabels('Personal')).toHaveText(['To do']);

    // Folded by default; opening it shows the row, and it stays open across a re-render.
    await expect(nudge.sections.doneRow('Website', 'Personal')).toBeHidden();
    await nudge.sections.doneList('Personal').locator('summary').click();
    await expect(nudge.sections.doneRow('Website', 'Personal')).toContainText('today');
    await nudge.sections.tick('Start a podcast');
    await expect(nudge.sections.doneRow('Website', 'Personal')).toBeVisible();

    await nudge.sections.doneRow('Website', 'Personal').getByRole('button', { name: 'Reopen Website' }).click();
    await nudge.toast.expectMessage('Reopened Website');
    await expect(nudge.sections.row('Website')).toBeVisible();
    await expect(nudge.sections.doneList('Personal')).toHaveCount(0);
  });

  test('a finished project is no longer suggested', async ({ nudge }) => {
    await nudge.sections.finish('Start a podcast');
    await nudge.sections.finish('Website');
    await nudge.upNext.expectSuggesting('Quarterly report');
  });

  test('a one-off task ticked off lands in Done', async ({ nudge }) => {
    await nudge.add('Book the vet', { section: 'Personal', kind: 'One-off' });
    await expect(nudge.sections.row('Book the vet')).toBeVisible();
    await nudge.sections.tick('Book the vet');
    await expect(nudge.sections.row('Book the vet')).toHaveCount(0);
    await nudge.sections.doneList('Personal').locator('summary').click();
    await expect(nudge.sections.doneRow('Book the vet', 'Personal')).toBeVisible();
  });
});
