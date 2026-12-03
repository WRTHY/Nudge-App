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
    await nudge.sections.tick('Reply to the venue');
    await nudge.toast.expectMessage('Done: Reply to the venue');
    await expect(nudge.sections.row('Reply to the venue')).toHaveCount(0);
    await expect(nudge.doneToday).toContainText('Reply to the venue');

    await nudge.toast.undo();
    await expect(nudge.sections.row('Reply to the venue')).toBeVisible();
  });

  test.describe('with existing items', () => {
    test.use(withData((s) => { s.withoutStarterRoutine(); s.item('Write the newsletter', { section: 'Work' }); }));

    test('ticking a project logs today and ticking again undoes it', async ({ nudge }) => {
      const row = nudge.sections.row('Write the newsletter');
      await nudge.sections.tick('Write the newsletter');
      await nudge.toast.expectMessage('Logged: Write the newsletter');
      await expect(row.locator('.check')).toHaveClass(/\bon\b/);
      await expect(nudge.page.locator('#todayLine')).toContainText('1 moved today');

      await row.getByRole('button', { name: 'Did it today' }).click();
      await expect(row.locator('.check')).not.toHaveClass(/\bon\b/);
    });

    test('renames, prioritises and moves a project from its edit panel', async ({ nudge }) => {
      await nudge.sections.open('Write the newsletter');
      const row = nudge.sections.row('Write the newsletter');
      const title = row.getByLabel('Title');
      await title.fill('Write the December newsletter');
      await title.press('Enter');
      await expect(nudge.sections.row('Write the December newsletter')).toBeVisible();

      const edited = nudge.sections.row('Write the December newsletter');
      // Only the everyday fields show at first; the rest is under More.
      await expect(edited.getByRole('button', { name: 'Mark priority' })).toBeHidden();
      await nudge.sections.more('Write the December newsletter');
      await edited.getByRole('button', { name: 'Mark priority' }).click();
      // More stays open while you work in the panel.
      await expect(edited.getByTestId('edit-more')).toHaveAttribute('open', '');
      await expect(edited).toHaveAttribute('data-marks', 'priority');
      await edited.getByRole('combobox', { name: 'Section' }).selectOption({ label: 'Personal' });
      await nudge.sections.expectRowIn('Write the December newsletter', 'Personal');
    });

    test('deleting asks for nothing but can be undone, history included', async ({ nudge }) => {
      await nudge.sections.tick('Write the newsletter');
      await nudge.sections.open('Write the newsletter');
      await nudge.sections.row('Write the newsletter').getByRole('button', { name: 'Delete' }).click();
      await nudge.toast.expectMessage('Deleted Write the newsletter');
      await expect(nudge.sections.row('Write the newsletter')).toHaveCount(0);

      await nudge.toast.undo();
      await expect(nudge.sections.row('Write the newsletter').locator('.check')).toHaveClass(/\bon\b/);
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
