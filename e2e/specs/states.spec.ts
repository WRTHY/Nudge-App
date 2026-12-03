import { test, expect, withData } from '../fixtures';

// New / Ongoing / Finished: the meter on each card, one click each.
test.describe('project states', () => {
  test.use(withData((s) => {
    s.withoutStarterRoutine();
    s.item('Start a podcast', { section: 'Personal' });              // never touched: To do
    s.touchOn(s.item('Website', { section: 'Personal' }), [3]);      // started: In progress
    s.touchOn(s.item('Quarterly report', { section: 'Work' }), [1]); // Work has only open, started work
  }));

  const at = (nudge: { sections: { meter(t: string): import('@playwright/test').Locator } }, title: string) =>
    nudge.sections.meter(title).getByRole('radio', { checked: true });

  test('each card shows where it stands; Ongoing sits above New', async ({ nudge }) => {
    await expect(at(nudge, 'Website')).toHaveText('Ongoing');
    await expect(at(nudge, 'Start a podcast')).toHaveText('New');
    expect(await nudge.sections.titles('Personal')).toEqual(['Website', 'Start a podcast']);
    await expect(nudge.sections.doneList('Work')).toHaveCount(0);
  });

  test('working on something moves it to Ongoing', async ({ nudge }) => {
    await nudge.sections.tick('Start a podcast');
    await expect(at(nudge, 'Start a podcast')).toHaveText('Ongoing');
    expect(await nudge.sections.titles('Personal')).toEqual(['Website', 'Start a podcast']); // stalest first
  });

  test('one click sets Ongoing or New, without opening the card, and Undo puts it back', async ({ nudge }) => {
    await nudge.sections.setStage('Start a podcast', 'Ongoing');
    await expect(at(nudge, 'Start a podcast')).toHaveText('Ongoing');
    await expect(nudge.sections.row('Start a podcast').getByLabel('Title')).toBeHidden();
    await nudge.sections.setStage('Website', 'New');
    await expect(at(nudge, 'Website')).toHaveText('New');
    expect(await nudge.sections.titles('Personal')).toEqual(['Start a podcast', 'Website']);
    await nudge.toast.undo();
    await expect(at(nudge, 'Website')).toHaveText('Ongoing');
  });

  test('working on a card set back to New moves it on again', async ({ nudge }) => {
    await nudge.sections.setStage('Website', 'New');
    await expect(at(nudge, 'Website')).toHaveText('New');
    await nudge.sections.tick('Website');
    await expect(at(nudge, 'Website')).toHaveText('Ongoing');
  });

  test('a finished project folds into Done, can be undone and reopened', async ({ nudge }) => {
    await nudge.sections.finish('Website');
    await nudge.toast.expectMessage('Finished: Website');
    await expect(nudge.sections.row('Website')).toHaveCount(0);
    await expect(nudge.sections.doneList('Personal').locator('summary')).toHaveText('Done 1');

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
    await nudge.sections.finish('Book the vet');
    await expect(nudge.sections.row('Book the vet')).toHaveCount(0);
    await nudge.sections.doneList('Personal').locator('summary').click();
    await expect(nudge.sections.doneRow('Book the vet', 'Personal')).toBeVisible();
  });
});
