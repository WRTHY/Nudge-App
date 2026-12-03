import { test, expect, withData } from '../fixtures';

test.describe('projects and the smart adder', () => {
  test('starts on a fresh database with the default sections', async ({ nudge }) => {
    expect(await nudge.sections.names()).toEqual(['Work', 'Personal', 'Music']);
    await expect(nudge.page).toHaveTitle('Nudge');
  });

  test('adds an ongoing project to the chosen section', async ({ nudge }) => {
    await nudge.add('Portfolio case study', { section: 'Personal' });
    await nudge.sections.expectRowIn('Portfolio case study', 'Personal');
    await expect(nudge.sections.meter('Portfolio case study').getByRole('radio', { checked: true })).toHaveText('New');
  });

  test('understands #tags, "every Mon" and a trailing ! while typing', async ({ nudge }) => {
    await nudge.addInput.fill('#mus Practice scales every Mon !');
    await expect(nudge.addHint).toHaveText(/→ Music.*Mon.*priority/);
    await expect(nudge.page.getByTestId('add-form').getByRole('button', { name: 'Repeats' })).toHaveAttribute('aria-pressed', 'true');
    await nudge.page.getByTestId('add-form').getByRole('button', { name: 'Add', exact: true }).click();

    const row = nudge.sections.row('Practice scales', 'Music');
    await expect(row).toBeVisible();
    // The row shows priority as a quiet mark; the repeat days are in its edit panel.
    await expect(row).toHaveAttribute('data-marks', 'priority');
    await nudge.sections.open('Practice scales');
    await nudge.sections.more('Practice scales');
    await expect(row.getByRole('group', { name: 'Repeat on' }).getByRole('button', { name: 'Mon' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('a one-off is done once and leaves the list; undo brings it back', async ({ nudge }) => {
    await nudge.add('Reply to the venue', { section: 'Work', kind: 'One-off' });
    await nudge.sections.finish('Reply to the venue');
    await nudge.toast.expectMessage('Done: Reply to the venue');
    await expect(nudge.sections.row('Reply to the venue')).toHaveCount(0);
    await expect(nudge.doneToday).toContainText('Reply to the venue');

    await nudge.toast.undo();
    await expect(nudge.sections.row('Reply to the venue')).toBeVisible();
  });

  test.describe('with existing items', () => {
    test.use(withData((s) => { s.withoutStarterRoutine(); s.item('Write the newsletter', { section: 'Work' }); }));

    test('Start moves a card to Ongoing and counts as moving it today; Undo puts it back', async ({ nudge }) => {
      const status = nudge.sections.meter('Write the newsletter').getByRole('radio', { checked: true });
      await expect(status).toHaveText('New');
      await nudge.sections.start('Write the newsletter');
      await nudge.toast.expectMessage('Write the newsletter: Ongoing');
      await expect(status).toHaveText('Ongoing');
      await expect(nudge.page.locator('#todayLine')).toContainText('1 moved today');

      await nudge.toast.undo();
      await expect(status).toHaveText('New');
      await expect(nudge.page.locator('#todayLine')).toContainText('nothing moved yet');
    });

    test('Start without a link offers to add one', async ({ nudge }) => {
      await nudge.sections.start('Write the newsletter');
      await nudge.page.getByTestId('toast').getByRole('button', { name: 'Add a link' }).click();
      await expect(nudge.sections.row('Write the newsletter').getByLabel('Start opens')).toBeFocused();
    });

    test('the card is just title, description, due date and what Start opens', async ({ nudge }) => {
      const panel = await nudge.sections.edit('Write the newsletter');
      const title = panel.getByLabel('Title');
      await title.fill('Write the December newsletter');
      await title.press('Enter');
      const row = nudge.sections.row('Write the December newsletter');
      await expect(row).toBeVisible();

      await row.getByLabel('Description').fill('Three links, one photo, a sign-off.');
      await row.getByLabel('Description').blur();
      await row.getByLabel('Due').fill('2031-01-17T18:30');
      await row.getByLabel('Due').blur();
      await expect(nudge.sections.due('Write the December newsletter')).toHaveText('Jan 17, 2031');
      // Nothing else to fill in: no kind, cue, priority, playlist or steps on a card.
      await expect(row.getByTestId('edit-more')).toHaveCount(0);
      await expect(row.getByRole('button', { name: 'Mark priority' })).toHaveCount(0);

      const again = await nudge.sections.edit('Write the December newsletter');
      await expect(again.getByLabel('Description')).toHaveValue('Three links, one photo, a sign-off.');
      await expect(again.getByLabel('Due')).toHaveValue('2031-01-17T18:30');
    });

    test('deleting asks for nothing but can be undone, history included', async ({ nudge }) => {
      await nudge.sections.start('Write the newsletter');
      await nudge.sections.open('Write the newsletter');
      await nudge.sections.row('Write the newsletter').getByRole('button', { name: 'Delete' }).click();
      await nudge.toast.expectMessage('Deleted Write the newsletter');
      await expect(nudge.sections.row('Write the newsletter')).toHaveCount(0);

      await nudge.toast.undo();
      await expect(nudge.sections.meter('Write the newsletter').getByRole('radio', { checked: true })).toHaveText('Ongoing');
      await expect(nudge.page.locator('#todayLine')).toContainText('1 moved today');
    });

    test('typing something already on the list opens it instead of adding a twin', async ({ nudge }) => {
      await nudge.addInput.fill('newsl');
      const option = nudge.page.getByRole('listbox', { name: 'Suggestions' }).getByRole('option', { name: /Write the newsletter/ });
      await expect(option).toBeVisible();
      await option.click();
      await expect(nudge.sections.row('Write the newsletter').getByLabel('Title')).toBeVisible();
      await expect(nudge.sections.row('Write the newsletter')).toHaveCount(1);
    });
  });

  test('adds and renames a section', async ({ nudge }) => {
    await nudge.newSection();
    const name = nudge.sections.root.getByLabel('Section name');
    await expect(name).toBeFocused();
    await name.fill('Gym');
    await name.press('Enter');
    expect(await nudge.sections.names()).toContain('Gym');
  });
});
