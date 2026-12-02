import { test, expect, withData } from '../fixtures';

// First-run setup on a fresh install: sections, projects, the Year Calendar, focus.
test.describe('first-run setup', () => {
  test.use({ settings: { onboarded: false } });

  test('takes a fresh install from empty to projects with a focus', async ({ nudge, relaunch }) => {
    const setup = nudge.page.getByTestId('setup');
    await expect(setup).toBeVisible();
    await expect(setup.getByRole('list', { name: 'Setup steps' }).locator('[aria-current=step]')).toHaveText('Sections');

    // 1. Sections: rename one, add one.
    await setup.getByLabel('Section 1 name').fill('Day job');
    await setup.getByRole('button', { name: '+ Add a section' }).click();
    await setup.getByLabel('Section 4 name').fill('Fitness');
    await setup.getByRole('button', { name: 'Next' }).click();

    // 2. Projects, one per line.
    await setup.getByLabel('Projects in Day job').fill('Quarterly report\n- Team offsite');
    await setup.getByLabel('Projects in Music').fill('Finish the song');
    await setup.getByLabel('Projects in Fitness').fill('1000 lb club');
    await setup.getByRole('button', { name: 'Next' }).click();

    // 3. History is optional.
    await expect(setup.getByTestId('setup-import')).toHaveText('Optional.');
    await setup.getByRole('button', { name: 'Back' }).click();
    await expect(setup.getByLabel('Projects in Day job')).toHaveValue('Quarterly report\n- Team offsite');
    await setup.getByRole('button', { name: 'Next' }).click();
    await setup.getByRole('button', { name: 'Next' }).click();

    // 4. Focus: up to three.
    const picks = setup.getByTestId('setup-pick');
    await expect(picks).toHaveText(['Quarterly report', 'Team offsite', 'Finish the song', '1000 lb club']);
    await picks.filter({ hasText: 'Finish the song' }).click();
    await expect(picks.filter({ hasText: 'Finish the song' })).toHaveAttribute('aria-pressed', 'true');
    await setup.getByRole('button', { name: 'Start using Nudge' }).click();

    await expect(setup).toBeHidden();
    await nudge.toast.expectMessage("You're set: 4 projects, 1 in focus.");
    expect(await nudge.sections.names()).toEqual(['Day job', 'Personal', 'Music', 'Fitness']);
    await nudge.sections.expectRowIn('Team offsite', 'Day job');
    await nudge.sections.expectRowIn('1000 lb club', 'Fitness');
    await expect(nudge.sections.row('Finish the song')).toHaveAttribute('data-marks', /\bfocus\b/);
    await nudge.upNext.expectSuggesting('Finish the song');

    // Done once: it doesn't come back.
    const again = await relaunch();
    await expect(again.page.getByTestId('setup')).toBeHidden();
  });

  test('Skip leaves everything as it was and stays skipped', async ({ nudge, relaunch }) => {
    await nudge.page.getByTestId('setup').getByRole('button', { name: 'Skip setup' }).click();
    await expect(nudge.page.getByTestId('setup')).toBeHidden();
    expect(await nudge.sections.names()).toEqual(['Work', 'Personal', 'Music']);
    const again = await relaunch();
    await expect(again.page.getByTestId('setup')).toBeHidden();
  });

  test('can be run again from Settings → Data', async ({ nudge }) => {
    await nudge.page.getByTestId('setup').getByRole('button', { name: 'Skip setup' }).click();
    await nudge.openSettings('Data');
    await nudge.page.getByRole('button', { name: 'Run first-time setup again…' }).click();
    await expect(nudge.page.getByTestId('setup')).toBeVisible();
  });
});

test.describe('an install that already has projects', () => {
  test.use({ settings: { onboarded: false } });
  test.use(withData((s) => { s.item('Website', { section: 'Personal' }); }));

  test('never sees the setup', async ({ nudge }) => {
    await expect(nudge.page.getByTestId('setup')).toBeHidden();
    await nudge.sections.expectRowIn('Website', 'Personal');
  });
});
