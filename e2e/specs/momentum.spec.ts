import { test, expect, withData, useKeyStorage } from '../fixtures';
import type { Seeder } from '../support/seed';

// Phase 3 "Momentum": milestones, celebrations and badges, themes, music for dull tasks, the evening
// AI check-in, learned suggestions, insights and daily variety. Everything that depends on the
// clock or past data is off by default (see E2E_SETTINGS); each block turns on what it covers.

const FAKE_KEY = 'sk-ant-e2e-0000000000000000';
const PLAYLIST = 'https://open.spotify.com/playlist/e2e';

/** The words the app uses for the part of the day it is right now. */
function partOfDay(h = new Date().getHours()) {
  const x = h < 5 ? h + 24 : h;
  return x < 12 ? 'in the morning' : x < 17 ? 'in the afternoon' : x < 22 ? 'in the evening' : 'after 10 pm';
}

/** A song with four steps, the first one done, and a milestone third. */
const song = (s: Seeder) => {
  s.withoutStarterRoutine();
  const id = s.item('Finish the song', { section: 'Music', nextStep: null });
  s.on(6).steps(id, ['x Write lyrics', 'Record vocals', '*Demo done', 'Mix it']);
  s.on(0);
  s.touchOn(s.item('Quarterly report', { section: 'Work' }), [2]);
  return id;
};

test.describe('milestones', () => {
  test.use(withData((s) => { song(s); }));

  test('a project shows how far along it is, and Up next starts with the next open step', async ({ nudge }) => {
    await nudge.upNext.expectSuggesting('Finish the song');
    await expect(nudge.upNext.firstStep).toHaveText('Record vocals');
    await expect(nudge.upNext.root.getByTestId('up-next-progress')).toContainText('1 of 4 steps · next milestone: Demo done');
    await expect(nudge.sections.row('Finish the song').getByTestId('item-progress')).toContainText('1/4');
  });

  test('ticking the step on Up next counts as moving the project', async ({ nudge }) => {
    await nudge.upNext.root.getByRole('button', { name: 'Tick off this step' }).click();
    await nudge.toast.expectMessage('Step done. 2 to go on Finish the song.');
    await expect(nudge.sections.row('Finish the song').getByTestId('item-progress')).toContainText('2/4');
    await expect(nudge.sections.row('Finish the song').locator('.row-step')).toHaveText('Mix it');
    await nudge.upNext.expectSuggesting('Quarterly report');
  });

  test('a milestone goes into this week\'s journal; steps can be added and starred', async ({ nudge }) => {
    const steps = await nudge.steps('Finish the song');
    await steps.tick('Demo done');
    await nudge.toast.expectMessage("Milestone: Demo done. It's in this week's journal.");

    await steps.add('Master it', { milestone: true });
    await expect(steps.milestone('Master it')).toHaveAttribute('aria-pressed', 'true');
    await steps.milestone('Mix it').click();
    await expect(steps.milestone('Mix it')).toHaveAttribute('aria-pressed', 'true');
    await expect(nudge.sections.row('Finish the song').getByTestId('item-progress')).toContainText('2/5');

    await nudge.goTo('Review');
    await expect(nudge.thisWeek.root.getByTestId('journal').getByLabel('Milestone')).toHaveValue('Demo done (Finish the song)');
    await nudge.goTo('Progress');
    await expect(nudge.trends.milestones().first()).toContainText('Demo done (Finish the song)');
  });
});

test.describe('celebrations and badges', () => {
  test.use({
    ...withData((s) => { s.withoutStarterRoutine(); s.session(s.item('Finish the song', { section: 'Music' }), 12); s.item('Website', { section: 'Personal' }); }),
    settings: { celebrations: true },
  });

  test('a new badge is announced once, and ticking something gives a short burst', async ({ nudge, relaunch }) => {
    await expect(nudge.unlock).toHaveText('Badge unlocked: First start.');
    await nudge.sections.tick('Website');
    await expect(nudge.page.getByTestId('celebration').first()).toBeAttached();

    const again = await relaunch();
    await expect(again.unlock).toBeHidden();
    await again.openSettings('Look & badges');
    await expect(again.momentum.badge('First start')).toHaveClass(/earned/);
    await expect(again.momentum.badge('Ten starts')).toContainText('1 of 10');
  });
});

test.describe('themes', () => {
  test.use(withData((s) => {
    s.withoutStarterRoutine();
    s.touchOn(s.item('Run', { section: 'Personal' }), [0, 1, 2, 3, 4, 5, 6]);
    s.item('Website', { section: 'Personal' });
  }));

  test('a 7-day streak unlocks Sunset; Ocean stays locked; the pick survives a restart', async ({ nudge, relaunch }) => {
    await nudge.openSettings('Look & badges');
    await expect(nudge.momentum.badge('Full week')).toHaveClass(/earned/);
    await expect(nudge.momentum.theme('Ocean')).toBeDisabled();
    await nudge.momentum.theme('Sunset').click();
    await expect(nudge.momentum.theme('Sunset')).toHaveAttribute('aria-pressed', 'true');
    await expect(nudge.page.locator('html')).toHaveAttribute('data-accent', 'sunset');
    await nudge.momentum.close();

    const again = await relaunch();
    await expect(again.page.locator('html')).toHaveAttribute('data-accent', 'sunset');
  });
});

test.describe('music for dull tasks', () => {
  test.use(withData((s) => {
    s.withoutStarterRoutine();
    const filing = s.item('Do the filing', { section: 'Personal' });
    s.touchOn(filing, [10]);
    s.on(3).skip(filing).on(2).skip(filing).on(1).skip(filing).on(0);
  }));

  test('a saved playlist opens when a project marked for music starts; Boring marks it', async ({ app, nudge }) => {
    await app.evaluate(({ shell }) => {
      (globalThis as any).opened = [];
      shell.openExternal = async (url: string) => { (globalThis as any).opened.push(url); };
    });
    await nudge.openSettings('Look & badges');
    await nudge.momentum.savePlaylist(PLAYLIST);
    await nudge.toast.expectMessage('Playlist saved.');
    await nudge.momentum.close();

    await nudge.upNext.button('Boring').click();
    await nudge.toast.expectMessage('Make it a race: 5 minutes with your playlist on, then you are free to stop.');
    await expect(nudge.upNext.root.getByTestId('music-on')).toBeVisible();
    await nudge.upNext.startButton.click();
    await expect(nudge.upNext.clock).toBeVisible();
    await expect.poll(() => app.evaluate(() => (globalThis as any).opened)).toEqual([PLAYLIST]);
  });

  test('the edit panel can turn it on for any project', async ({ nudge }) => {
    await nudge.sections.open('Do the filing');
    const box = nudge.sections.row('Do the filing').getByLabel(/Play my playlist when I start this/);
    await box.check();
    await expect(box).toBeChecked();
  });
});

test.describe('evening check-in (Anthropic API mocked)', () => {
  test.use({
    ...withData((s) => { s.withoutStarterRoutine(); s.touchOn(s.item('Finish the song', { section: 'Music', nextStep: 'Open the session' }), [4]); }),
    settings: { checkIn: true, projectTime: '04:00' },
  });

  test('says one line as the session starts and one as it ends, with a step for next time', async ({ app, nudge, anthropic }) => {
    await useKeyStorage(app);
    await nudge.openSettings('AI helper');
    await nudge.aiHelper.saveKey(FAKE_KEY);
    await expect(nudge.aiHelper.root).toBeHidden();

    anthropic.replyWithCheckIn('Just open the session. That is the whole job for now.');
    await nudge.upNext.startButton.click();
    const checkIn = nudge.upNext.root.getByTestId('check-in');
    await expect(checkIn).toContainText('Just open the session. That is the whole job for now.');
    await checkIn.getByLabel('What do you want done when the timer goes?').fill('Rough out the chorus');
    await checkIn.getByRole('button', { name: 'Set' }).click();
    await expect(checkIn).toContainText('Your aim: Rough out the chorus');

    anthropic.replyWithCheckIn('You got the chorus moving. That counts.', 'Listen back to the chorus once');
    await nudge.upNext.root.getByRole('button', { name: 'Stop (still counts)' }).click();
    await expect(checkIn).toContainText('You got the chorus moving. That counts.');
    await checkIn.getByRole('button', { name: 'Use: Listen back to the chorus once' }).click();
    await expect(nudge.upNext.root.getByLabel(/next tiny step/)).toHaveValue('Listen back to the chorus once');

    const [start, end] = anthropic.requests.map((r) => r.body.messages[0].content as string);
    expect(start).toContain('Moment: start of the session');
    expect(start).toContain('Project: Finish the song');
    expect(end).toContain('Moment: end of the session');
    expect(end).toContain('What they meant to do: Rough out the chorus');
  });
});

/** Music has moved at this time of day on nine days; Work is a little staler but has no pattern. */
const habits = (s: Seeder) => {
  s.withoutStarterRoutine();
  const beat = s.item('Make a beat', { section: 'Music' });
  s.touchAtHour(beat, [2, 3, 4, 5, 6, 7, 8, 9, 10], new Date().getHours());
  s.touchOn(s.item('Quarterly report', { section: 'Work' }), [3]);
};

test.describe('learned suggestions', () => {
  test.describe('off', () => {
    test.use(withData(habits));
    test('suggests by staleness alone', async ({ nudge }) => {
      await nudge.upNext.expectSuggesting('Quarterly report');
    });
  });
  test.describe('on', () => {
    test.use({ ...withData(habits), settings: { learning: true } });
    test('favours what usually moves at this time of day, and says why', async ({ nudge }) => {
      await nudge.upNext.expectSuggesting('Make a beat');
      await expect(nudge.upNext.reason).toHaveText(`Music usually moves ${partOfDay()}.`);
    });
  });
});

test.describe('insights', () => {
  test.use(withData(habits));
  test('Trends shows plain findings from your history', async ({ nudge }) => {
    await nudge.goTo('Progress');
    await expect(nudge.insights.getByTestId('insight').first()).toHaveText(`Music mostly moves ${partOfDay()}.`);
  });
});

test.describe('daily variety', () => {
  test.use({ ...withData((s) => { s.withoutStarterRoutine(); s.touchOn(s.item('Website', { section: 'Personal' }), [3]); }), settings: { novelty: true } });
  test('rotates the Up next wording and the hero texture, and keeps the layout', async ({ nudge }) => {
    await expect(nudge.upNext.root.locator('.next-label > span').first()).toHaveText(/^(Up next|Your move|Next up|On deck|Tonight's pick)$/);
    await expect(nudge.page.locator('body')).toHaveAttribute('data-pattern', /^(dots|grid|waves|rings)$/);
    await expect(nudge.upNext.startButton).toBeVisible();
  });
});
