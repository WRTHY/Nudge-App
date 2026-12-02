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

  test('suggests the stalest project with its first step and why', async ({ nudge }) => {
    await nudge.upNext.expectSuggesting('Write the newsletter');
    await expect(nudge.upNext.firstStep).toHaveText('Open last month’s draft');
    await expect(nudge.upNext.reason).not.toBeEmpty();
    await expect(nudge.upNext.root.locator('.chip')).toHaveText('Work');
    await expect(nudge.upNext.root.locator('.next-meter b')).toHaveText('10');
  });

  test('Up next keeps to three choices: Start, Did it today, Not now', async ({ nudge }) => {
    await expect(nudge.upNext.root.locator('.next-actions').getByRole('button')).toHaveText(['Start 10 min', 'Did it today', 'Not now']);
    await expect(nudge.upNext.root.getByRole('radiogroup', { name: 'Session length in minutes' })).toHaveCount(0);
  });

  test('Not now shows the next suggestion, and Undo brings it back', async ({ nudge }) => {
    await nudge.upNext.notNow();
    await nudge.upNext.expectSuggesting('Fix the invoice template');
    await nudge.toast.expectMessage('Passed on Write the newsletter for a few hours');

    await nudge.toast.undo();
    await nudge.upNext.expectSuggesting('Write the newsletter');
  });

  test('Not today, from the Not now toast, hides it until tomorrow', async ({ nudge }) => {
    await nudge.upNext.notToday();
    await nudge.upNext.expectSuggesting('Fix the invoice template');
    await nudge.toast.expectMessage('Write the newsletter is off until tomorrow');
    await expect(nudge.sections.row('Write the newsletter')).toBeVisible();
    await nudge.toast.undo();
    await nudge.upNext.expectSuggesting('Write the newsletter');
  });

  test('Did it today logs it and asks for the next tiny step', async ({ nudge }) => {
    await nudge.upNext.didIt();
    await expect(nudge.upNext.nextStepForm).toBeVisible();
    await nudge.upNext.saveNextStep('Write the intro paragraph');
    await nudge.upNext.expectSuggesting('Fix the invoice template');
    await expect(nudge.sections.row('Write the newsletter').locator('.row-step')).toHaveText('Write the intro paragraph');
    await expect(nudge.doneToday.getByTestId('done-chip')).toHaveText(['Write the newsletter']);
  });

  test('Start runs a focus session; stopping still counts and asks for the next step', async ({ nudge }) => {
    await expect(nudge.upNext.startButton).toHaveText('Start 10 min');
    await nudge.setSetting('Time guesses', true);
    await nudge.closeSettings();
    await nudge.upNext.guess('30m');
    await nudge.upNext.start();
    await expect(nudge.upNext.root.locator('.next-label')).toContainText('Focusing');
    await expect(nudge.upNext.clock.locator('#clock')).toHaveText(/^(10:00|9:5\d)$/);
    // Starting counts as working on it today.
    await expect(nudge.sections.row('Write the newsletter').locator('.age')).toHaveText('today');

    await nudge.upNext.stop();
    await expect(nudge.upNext.root.locator('.worked')).toHaveText('You worked 1 min. You guessed 30 min.');
    await nudge.upNext.saveNextStep('Pick three links');
    await expect(nudge.sections.row('Write the newsletter').locator('.row-step')).toHaveText('Pick three links');
  });

  test('+10 min extends a running session', async ({ nudge }) => {
    await nudge.chooseLength(5);
    await nudge.upNext.start();
    await expect(nudge.upNext.clock.locator('#clock')).toHaveText(/^(5:00|4:5\d)$/);
    await nudge.upNext.button('+10 min').click();
    await expect(nudge.upNext.clock.locator('#clock')).toHaveText(/^(15:00|14:5\d)$/);
  });

  test('the session length you pick is remembered after a restart', async ({ nudge, relaunch }) => {
    await nudge.chooseLength(25);
    await expect(nudge.upNext.startButton).toHaveText('Start 25 min');

    const again = await relaunch();
    await expect(again.upNext.startButton).toHaveText('Start 25 min');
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
    await expect(nudge.upNext.startButton).toHaveText('Start 5 min');

    // Tapping it again clears it.
    await nudge.setEnergy('Low');
    await expect(nudge.energyButton('Low')).toHaveAttribute('aria-pressed', 'false');
    await nudge.upNext.expectSuggesting('Rewrite the website');
  });

  test('a project with no first step asks for one before Start', async ({ nudge }) => {
    await nudge.upNext.expectSuggesting('Rewrite the website');
    await expect(nudge.upNext.startButton).toBeVisible();
    await expect(nudge.upNext.firstStepInput).toBeVisible();
    await nudge.upNext.saveFirstStep('Open the repo');
    await expect(nudge.upNext.firstStep).toHaveText('Open the repo');
  });
});

test.describe('music projects', () => {
  test.use(withData((s) => { s.withoutStarterRoutine(); s.item('Finish the remix', { section: 'Music', nextStep: null }); }));

  test('offer a ready-made first step', async ({ nudge }) => {
    await nudge.upNext.expectSuggesting('Finish the remix');
    await nudge.upNext.button("Open the session. That's it.").click();
    await expect(nudge.upNext.firstStep).toHaveText("Open the session. That's it.");
  });
});

test.describe('when everything is done', () => {
  test.use(withData((s) => { s.withoutStarterRoutine(); s.item('Only thing', { section: 'Work' }); }));

  test('says so instead of suggesting', async ({ nudge }) => {
    await nudge.upNext.didIt();
    await nudge.upNext.button('Skip').click();
    await expect(nudge.upNext.title).toHaveText('All caught up for today');
  });
});
