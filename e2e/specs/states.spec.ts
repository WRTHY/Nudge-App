import { test, expect, withData } from '../fixtures';

// Each card's progress bar: red (new) to green (done). Anything past the start is Ongoing; the green finishes it.
test.describe('project states', () => {
  test.use(withData((s) => {
    s.withoutStarterRoutine();
    s.item('Start a podcast', { section: 'Personal' });              // never touched: To do
    s.touchOn(s.item('Website', { section: 'Personal' }), [3]);      // started: In progress
    s.touchOn(s.item('Quarterly report', { section: 'Work' }), [1]); // Work has only open, started work
  }));

  const at = (nudge: { sections: { row(t: string): import('@playwright/test').Locator } }, title: string) => nudge.sections.row(title);
  const ONGOING = ['data-state', 'doing'] as const;
  const NEW = ['data-state', 'todo'] as const;

  test('each card is its name over a progress bar; Ongoing sits above New', async ({ nudge }) => {
    await expect(at(nudge, 'Website')).toHaveAttribute(...ONGOING);
    await expect(at(nudge, 'Start a podcast')).toHaveAttribute(...NEW);
    await expect(nudge.sections.progress('Start a podcast')).toHaveAttribute('aria-valuenow', '0');
    await expect(nudge.sections.progress('Start a podcast')).toHaveAttribute('aria-valuetext', 'Not started');
    await expect(nudge.sections.row('Start a podcast').getByTestId('meter')).toHaveCount(0);
    expect(await nudge.sections.titles('Personal')).toEqual(['Website', 'Start a podcast']);
    await expect(nudge.sections.doneList('Work')).toHaveCount(0);
  });

  test('working on something moves it to Ongoing', async ({ nudge }) => {
    await nudge.sections.tick('Start a podcast');
    await expect(at(nudge, 'Start a podcast')).toHaveAttribute(...ONGOING);
    expect(await nudge.sections.titles('Personal')).toEqual(['Website', 'Start a podcast']); // stalest first
  });

  test('dragging the handle sets how close it is, without opening the card; back to the start is New again', async ({ nudge }) => {
    await nudge.sections.dragProgress('Start a podcast', 50);
    await expect(nudge.sections.progress('Start a podcast')).toHaveAttribute('aria-valuenow', /^(4[6-9]|5[0-4])$/);
    await expect(at(nudge, 'Start a podcast')).toHaveAttribute(...ONGOING);
    await expect(nudge.sections.row('Start a podcast').getByLabel('Title')).toBeHidden();
    await nudge.sections.setProgress('Website', 0);
    await expect(at(nudge, 'Website')).toHaveAttribute(...NEW);
    expect(await nudge.sections.titles('Personal')).toEqual(['Start a podcast', 'Website']);
  });

  test('the handle keeps its place after a restart', async ({ nudge, relaunch }) => {
    await nudge.sections.setProgress('Website', 35);
    const again = await relaunch();
    await expect(again.sections.progress('Website')).toHaveAttribute('aria-valuenow', '35');
    await expect(again.sections.progress('Website')).toHaveAttribute('aria-valuetext', '35% there');
  });

  test('working on a card set back to New moves it on again', async ({ nudge }) => {
    await nudge.sections.setProgress('Website', 0);
    await expect(at(nudge, 'Website')).toHaveAttribute(...NEW);
    await nudge.sections.tick('Website');
    await expect(at(nudge, 'Website')).toHaveAttribute(...ONGOING);
  });

  test('a finished project folds into Done, can be undone and reopened', async ({ nudge }) => {
    await nudge.sections.dragProgress('Website', 97);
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
    // Back, just short of the green.
    await expect(nudge.sections.progress('Website')).toHaveAttribute('aria-valuenow', '89');
  });

  test('Undo after finishing puts the handle back where it was', async ({ nudge }) => {
    await nudge.sections.setProgress('Website', 60);
    await nudge.sections.finish('Website');
    await nudge.toast.expectMessage('Finished: Website');
    await nudge.toast.undo();
    await expect(nudge.sections.progress('Website')).toHaveAttribute('aria-valuenow', '60');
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
