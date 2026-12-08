import { test, expect, withData } from '../fixtures';

// Two projects in one section: the newsletter went quiet longer ago, so it is suggested first.
const twoProjects = (s: import('../support/seed').Seeder) => {
  s.withoutStarterRoutine();
  const stale = s.item('Write the newsletter', { section: 'Work', nextStep: 'Open last month’s draft' });
  const fresher = s.item('Fix the invoice template', { section: 'Work', nextStep: 'Open the template' });
  s.touchOn(stale, [10]).touchOn(fresher, [6]);
};

test.describe('Up next', () => {
  test.use(withData(twoProjects));

  test('is two fields and Start: the suggested task is picked, the rest are a click away', async ({ nudge }) => {
    await nudge.upNext.expectSuggesting('Write the newsletter');
    await expect(nudge.upNext.taskPick.locator('selectedcontent .tp-sec')).toHaveText('Suggested');
    expect(await nudge.upNext.options()).toEqual(['Write the newsletter', 'Fix the invoice template']);
    await expect(nudge.upNext.timePick).toHaveValue('10');
    await expect(nudge.upNext.root.locator('.next-actions').getByRole('button')).toHaveText(['Start']);
    // None of the old extra text.
    await expect(nudge.upNext.root.locator('.next-why, .step, [data-a=pass]')).toHaveCount(0);
  });

  test('picking another task starts that one', async ({ nudge }) => {
    await nudge.upNext.pick('Fix the invoice template');
    await nudge.upNext.start();
    await expect(nudge.upNext.title).toHaveText('Fix the invoice template');
  });

  test('Start runs a focus session on the dial; stopping still counts and asks how close it is', async ({ nudge }) => {
    await nudge.upNext.start();
    await expect(nudge.upNext.root.locator('.next-label')).toContainText('Focus');
    await expect(nudge.upNext.clock.locator('#clock')).toHaveText(/^(10:00|9:5\d)$/);
    // Starting counts as working on it today.
    await expect(nudge.page.locator('#todayLine')).toContainText('1 moved today');

    await nudge.upNext.stop();
    await expect(nudge.upNext.root.locator('.next-label')).toContainText('That counts');
    await nudge.upNext.markProgress(40);
    await expect(nudge.sections.progress('Write the newsletter')).toHaveAttribute('aria-valuenow', '40');
    await nudge.upNext.button('Done').click();
    await expect(nudge.upNext.progressAsk).toHaveCount(0);
    await expect(nudge.upNext.startButton).toBeVisible();
  });

  test('+10 min extends a running session', async ({ nudge }) => {
    await nudge.upNext.setTime(5);
    await nudge.upNext.start();
    await expect(nudge.upNext.clock.locator('#clock')).toHaveText(/^(5:00|4:5\d)$/);
    await nudge.upNext.button('+10 min').click();
    await expect(nudge.upNext.clock.locator('#clock')).toHaveText(/^(15:00|14:5\d)$/);
  });

  test('the time you pick is remembered after a restart, and Settings follows', async ({ nudge, relaunch }) => {
    await nudge.upNext.setTime(45);
    await nudge.openSettings('General');
    await expect(nudge.lengthButton(25)).toHaveAttribute('aria-pressed', 'false');
    await nudge.closeSettings();

    const again = await relaunch();
    await expect(again.upNext.timePick).toHaveValue('45');
    await again.upNext.start();
    await expect(again.upNext.clock.locator('#clock')).toHaveText(/^(45:00|44:5\d)$/);
  });
});

test.describe('when the time is up', () => {
  test.use(withData((s) => { s.withoutStarterRoutine(); s.item('Book the venue', { section: 'Personal', kind: 'task' }); }));
  const finish = (app: import('@playwright/test').ElectronApplication) => app.evaluate(() => (globalThis as any).nudgeTimer.finish());

  test('starting a timer on a one-off does not finish it; the bar asks how close it is', async ({ app, nudge }) => {
    await nudge.upNext.start();
    await finish(app);
    await expect(nudge.upNext.progressAsk).toBeVisible();
    await expect(nudge.upNext.progress).toHaveAttribute('aria-valuenow', '10'); // under way: a little past the start
    await expect(nudge.sections.row('Book the venue')).toBeVisible();
    await nudge.upNext.markProgress(60);
    await expect(nudge.sections.progress('Book the venue')).toHaveAttribute('aria-valuenow', '60');
    await nudge.upNext.button('Finish').click();
    await nudge.upNext.expectSuggesting('Book the venue');
  });

  test('moving into the green finishes the task and ends the session, with Undo', async ({ app, nudge }) => {
    await nudge.upNext.start();
    await finish(app);
    await nudge.upNext.markProgress('done');
    await nudge.toast.expectMessage('Done: Book the venue');
    await expect(nudge.sections.row('Book the venue')).toHaveCount(0);
    await expect(nudge.upNext.clock).toHaveCount(0);
    await expect(nudge.upNext.title).toHaveText('Add something to get started');
    await nudge.toast.undo();
    await expect(nudge.sections.row('Book the venue')).toBeVisible();
    await expect(nudge.sections.progress('Book the venue')).toHaveAttribute('aria-valuenow', '10');
  });
});

test.describe('energy switch', () => {
  // On an OK day the stale, step-less project wins. On a Low day the one with a ready step wins.
  test.use({ settings: { showEnergy: true } });
  test.use(withData((s) => {
    s.withoutStarterRoutine();
    const big = s.item('Rewrite the website', { section: 'Personal', nextStep: null });
    const small = s.item('Tidy the desk', { section: 'Personal', nextStep: 'Clear the left corner' });
    s.touchOn(big, [10]).touchOn(small, [6]);
  }));

  test('Low energy shortens sessions and favours things with a ready first step', async ({ nudge }) => {
    await nudge.upNext.expectSuggesting('Rewrite the website');
    await nudge.setEnergy('Low');
    await expect(nudge.energyButton('Low')).toHaveAttribute('aria-pressed', 'true');
    await nudge.toast.expectMessage(/Low tank/);
    await nudge.upNext.expectSuggesting('Tidy the desk');
    await expect(nudge.upNext.timePick).toHaveValue('5');

    // Tapping it again clears it.
    await nudge.setEnergy('Low');
    await expect(nudge.energyButton('Low')).toHaveAttribute('aria-pressed', 'false');
    await nudge.upNext.expectSuggesting('Rewrite the website');
  });
});

test.describe('when everything is done', () => {
  test.use(withData((s) => { s.withoutStarterRoutine(); s.item('Only thing', { section: 'Work', kind: 'task' }); }));

  test('says so instead of suggesting', async ({ nudge }) => {
    await nudge.add('Another thing', { section: 'Work', kind: 'One-off' });
    await nudge.sections.finish('Only thing');
    await nudge.sections.finish('Another thing');
    await expect(nudge.upNext.title).toHaveText('Add something to get started');
  });
});
