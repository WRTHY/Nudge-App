import { test, expect, withData } from '../fixtures';
import type { Seeder } from '../support/seed';

// Evening cards follow the clock. A time of 04:00 is the start of the "evening day", so a card set
// to 04:00 shows whatever the real time is.
const BASE = { strip: false, theme: 'light', launch: false, windDown: false, nudgeStyle: 'off' };
const ALWAYS = '04:00';

// A stale work project and a quieter personal one: the evening pick skips work.
const evening = (s: Seeder) => {
  s.withoutStarterRoutine();
  const report = s.item('Quarterly report', { section: 'Work' });
  const song = s.item('Finish the song', { section: 'Music', nextStep: 'Open the session' });
  s.touchOn(report, [10]).touchOn(song, [5]);
};

test.describe('evening launch', () => {
  test.use({ ...withData(evening), settings: { ...BASE, launch: true, projectTime: ALWAYS, showEnergy: true } });

  test('offers one personal project in place of Up next, and Start begins the session', async ({ nudge }) => {
    await expect(nudge.launch.root).toBeVisible();
    await expect(nudge.launch.item).toHaveText('Finish the song');
    await expect(nudge.launch.step).toContainText('Open the session');
    await expect(nudge.launch.root).not.toContainText(/earns/);
    await expect(nudge.upNext.root).toBeHidden();
    await expect(nudge.energy).toBeHidden();

    await nudge.launch.energy('Charged').click();
    await expect(nudge.launch.energy('Charged')).toHaveAttribute('aria-pressed', 'true');

    await nudge.launch.start();
    await expect(nudge.upNext.clock).toBeVisible();
    await expect(nudge.upNext.title).toHaveText('Finish the song');
    await expect(nudge.launch.root).toBeHidden();
  });

  test('Not tonight puts Up next back, and it stays dismissed after a restart', async ({ nudge, relaunch }) => {
    await nudge.launch.notTonight();
    await expect(nudge.launch.root).toBeHidden();
    await nudge.upNext.expectSuggesting('Quarterly report');
    const again = await relaunch();
    await expect(again.launch.root).toBeHidden();
  });

  test('Something else passes on the pick for tonight', async ({ nudge }) => {
    await nudge.launch.button('Something else').click();
    await expect(nudge.launch.item).toHaveText('Quarterly report');
    await nudge.toast.expectMessage('Passed on Finish the song for tonight');
  });
});

test.describe('evening launch: your own words from last time', () => {
  test.use({
    ...withData((s) => { evening(s); s.session(s.item('Write lyrics', { section: 'Music' }), 12, 'Glad I started, it flowed'); }),
    settings: { ...BASE, launch: true, projectTime: ALWAYS },
  });

  test('shows how a session in that section felt', async ({ nudge }) => {
    await expect(nudge.launch.felt).toContainText('Glad I started, it flowed');
  });
});

test.describe('wind-down', () => {
  test.use({
    ...withData((s) => { s.withoutStarterRoutine(); s.touchOn(s.item('Finish the song', { section: 'Music' }), [0]); }),
    settings: { ...BASE, windDown: true, windDownTime: ALWAYS },
  });

  test('shows what moved, saves a journal line and tomorrow\'s first step', async ({ nudge }) => {
    await expect(nudge.windDown.heading).toHaveText('1 thing moved today');
    await expect(nudge.windDown.step).toHaveValue('Open the file');
    await nudge.windDown.journal.fill('Chorus finally works');
    await nudge.windDown.step.fill('Record the second verse');
    await nudge.windDown.save();
    await nudge.toast.expectMessage("Good night. Tomorrow's start is ready.");
    await expect.poll(() => nudge.sections.nextStep('Finish the song')).toBe('Record the second verse');
    await nudge.goTo('Progress');
    await expect(nudge.page.getByTestId('journal').locator('#jEvents')).toHaveValue(/: Chorus finally works$/);
  });
});

test.describe('weekly review', () => {
  test.use(withData((s) => {
    s.withoutStarterRoutine();
    s.touchOn(s.item('Quarterly report', { section: 'Work' }), [2]);
    s.touchOn(s.item('Website', { section: 'Personal' }), [9]);
    s.touchOn(s.item('Old podcast idea', { section: 'Personal' }), [40]);
  }));

  test('looks back, parks a dead project and sets a focus project with a step', async ({ nudge }) => {
    await nudge.openReview();
    await expect(nudge.review.lookBack).toContainText('1 thing moved');

    await nudge.review.parkRow('Old podcast idea').getByRole('button', { name: 'Park' }).click();
    await expect(nudge.review.parkRow('Old podcast idea').getByRole('button', { name: 'Unpark' })).toBeVisible();

    await nudge.review.pick('Website').click();
    await expect(nudge.review.pick('Website')).toHaveAttribute('aria-pressed', 'true');
    await nudge.review.focusRow('Website').getByLabel('First step for Website').fill('Sketch the home page');
    await nudge.review.finish();
    await nudge.toast.expectMessage('Fresh week. 1 focus project set.');
    await expect(nudge.page.locator('#view-today')).toBeVisible();

    await nudge.upNext.expectSuggesting('Website');
    expect(await nudge.sections.nextStep('Website')).toBe('Sketch the home page');
    await expect(nudge.sections.row('Website')).toHaveAttribute('data-marks', 'focus');
    await expect(nudge.sections.row('Old podcast idea')).toHaveAttribute('data-marks', 'parked');
  });
});

test.describe('weekly review: at most three focus projects', () => {
  test.use(withData((s) => {
    s.withoutStarterRoutine();
    s.touchOn(s.item('Quarterly report', { section: 'Work' }), [2]);
    s.touchOn(s.item('Website', { section: 'Personal' }), [3]);
    s.item('Finish the song', { section: 'Music' });
    s.item('Mix Monday', { section: 'Music' });
  }));

  test('a fourth pick is refused, a pick can be taken back, and only the picks get the focus mark', async ({ nudge }) => {
    await nudge.openReview();
    await expect(nudge.review.lookBack).toContainText('2 things moved');

    for (const title of ['Quarterly report', 'Website', 'Finish the song']) await nudge.review.pick(title).click();
    await nudge.review.pick('Mix Monday').click();
    await nudge.toast.expectMessage('Up to 3 focus projects. Fewer is easier.');
    await expect(nudge.review.pick('Mix Monday')).toHaveAttribute('aria-pressed', 'false');
    await expect(nudge.review.lookAhead.getByTestId('focus-row')).toHaveCount(3);

    await nudge.review.pick('Quarterly report').click();
    await expect(nudge.review.pick('Quarterly report')).toHaveAttribute('aria-pressed', 'false');
    await expect(nudge.review.focusRow('Quarterly report')).toHaveCount(0);
    await nudge.review.finish();
    await nudge.toast.expectMessage('Fresh week. 2 focus projects set.');

    await expect(nudge.sections.row('Website')).toHaveAttribute('data-marks', 'focus');
    await expect(nudge.sections.row('Finish the song')).toHaveAttribute('data-marks', 'focus');
    await expect(nudge.sections.row('Quarterly report')).not.toHaveAttribute('data-marks', 'focus');
    await expect(nudge.sections.row('Mix Monday')).not.toHaveAttribute('data-marks', 'focus');
  });
});

test.describe('evening settings', () => {
  test('project time, wind-down and the review day are saved and survive a restart', async ({ nudge, relaunch }) => {
    await nudge.openSettings('Evenings & rewards');
    const rs = nudge.rhythmSettings.root;
    // Both are off in the test defaults, and their times stay locked until they're switched on.
    await expect(rs.getByLabel('Project time starts')).toBeDisabled();
    await rs.getByLabel('Project time', { exact: true }).check();
    await rs.getByLabel('Project time starts').fill('20:30');
    await rs.getByLabel('Wind-down', { exact: true }).check();
    await expect(nudge.rhythmSettings.timeBar()).toBeEnabled();
    await rs.getByLabel('Wind-down time').fill('23:15');
    await rs.getByLabel('Weekly review').selectOption({ label: 'Monday' });
    await expect(rs.getByLabel('Weekly review')).toHaveValue('1');
    // Without a wind-down there's no end to count down to, so its time and the time bar switch off.
    await rs.getByLabel('Wind-down', { exact: true }).uncheck();
    await expect(rs.getByLabel('Wind-down time')).toBeDisabled();
    await expect(nudge.rhythmSettings.timeBar()).toBeDisabled();
    await nudge.rhythmSettings.close();

    const again = await relaunch();
    await again.openSettings('Evenings & rewards');
    const rs2 = again.rhythmSettings.root;
    await expect(rs2.getByLabel('Project time starts')).toHaveValue('20:30');
    await expect(rs2.getByLabel('Wind-down time')).toHaveValue('23:15');
    await expect(rs2.getByLabel('Wind-down', { exact: true })).not.toBeChecked();
    await expect(rs2.getByLabel('Weekly review')).toHaveValue('1');
    await expect(rs2.getByLabel('Project time', { exact: true })).toBeChecked();
  });
});

test.describe('rewards', () => {
  test.use(withData((s) => { s.withoutStarterRoutine(); s.session(s.item('Finish the song', { section: 'Music' }), 15); }));

  test('a session still earns in the background, but the dashboard never mentions rewards', async ({ nudge }) => {
    await expect(nudge.page.getByTestId('earned-reward')).toHaveCount(0);
    await expect(nudge.page.locator('#todayMain')).not.toContainText(/earned|reward/i);
  });

  test('the reward menu can be edited and keeps after a restart', async ({ nudge, relaunch }) => {
    await nudge.openSettings('Evenings & rewards');
    await nudge.rhythmSettings.addReward('A Spindrift', 'Small');
    await expect(nudge.rhythmSettings.rewards.last().getByLabel('Reward')).toHaveValue('A Spindrift');
    await nudge.rhythmSettings.nudge('Gentle').click();
    await expect(nudge.rhythmSettings.nudge('Gentle')).toHaveAttribute('aria-pressed', 'true');
    await nudge.rhythmSettings.close();

    const again = await relaunch();
    await again.openSettings('Evenings & rewards');
    await expect(again.rhythmSettings.rewards.last().getByLabel('Reward')).toHaveValue('A Spindrift');
    await expect(again.rhythmSettings.nudge('Gentle')).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('welcome back', () => {
  test.use(withData((s) => { s.withoutStarterRoutine(); s.touchOn(s.item('Finish the song', { section: 'Music', nextStep: null }), [20]); }));

  test('a dropped project comes back as a fresh start, not a guilt count', async ({ nudge }) => {
    await expect(nudge.upNext.root.locator('.next-label')).toContainText('Welcome back');
    await expect(nudge.upNext.title).toHaveText('Finish the song');
  });
});
