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

test.describe('steps on a routine', () => {
  // A routine's steps reopen each time it comes round; they live in its edit panel.
  test.use({
    ...withData((s) => {
      s.withoutStarterRoutine();
      s.steps(s.item('Practise piano', { section: 'Music', repeatDays: [0, 1, 2, 3, 4, 5, 6] }), ['x Warm up', 'Scales', '*Play it through']);
    }),
    settings: { celebrations: true },
  });

  test('tick, star, add and remove steps, with a count, a burst and Undo', async ({ nudge }) => {
    const steps = await nudge.steps('Practise piano');
    const count = steps.root.locator('.steps-head span');
    await expect(count).toHaveText('1 of 3 done');
    await expect(steps.row('Warm up')).toHaveClass(/\bdone\b/);
    await expect(steps.row('Scales')).not.toHaveClass(/\bdone\b/);
    await expect(steps.milestone('Play it through')).toHaveAttribute('aria-pressed', 'true');
    await expect(steps.milestone('Scales')).toHaveAttribute('aria-pressed', 'false');

    await steps.tick('Scales');
    await nudge.toast.expectMessage('Step done. 1 to go on Practise piano.');
    await expect(nudge.page.getByTestId('celebration').first()).toBeAttached();
    await expect(count).toHaveText('2 of 3 done');
    await nudge.toast.undo();
    await expect(steps.row('Scales').getByRole('button', { name: 'Done: Scales' })).toBeVisible();
    await expect(count).toHaveText('1 of 3 done');

    await steps.tick('Play it through');
    await nudge.toast.expectMessage("Milestone: Play it through. It's in this week's journal.");
    await steps.untick('Play it through');

    await steps.milestone('Scales').click();
    await expect(steps.milestone('Scales')).toHaveAttribute('aria-pressed', 'true');

    await steps.add('Record a take', { milestone: true });
    await expect(steps.milestone('Record a take')).toHaveAttribute('aria-pressed', 'true');
    await expect(count).toHaveText('1 of 4 done');
    // An empty step isn't added.
    await steps.root.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(steps.root.getByTestId('step-row')).toHaveCount(4);

    await steps.row('Warm up').getByRole('button', { name: 'Remove step Warm up' }).click();
    await nudge.toast.expectMessage('Removed Warm up');
    await expect(steps.row('Warm up')).toHaveCount(0);
    await nudge.toast.undo();
    await expect(steps.row('Warm up')).toBeVisible();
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
    s.db.updateItem(filing, { music: true });
  }));

  test('a saved playlist opens when a project marked for music starts', async ({ app, nudge }) => {
    await app.evaluate(({ shell }) => {
      (globalThis as any).opened = [];
      shell.openExternal = async (url: string) => { (globalThis as any).opened.push(url); };
    });
    await nudge.openSettings('Look & badges');
    await nudge.momentum.savePlaylist(PLAYLIST);
    await nudge.toast.expectMessage('Playlist saved.');
    await nudge.momentum.close();

    await nudge.upNext.startButton.click();
    await expect(nudge.upNext.clock).toBeVisible();
    await expect.poll(() => app.evaluate(() => (globalThis as any).opened)).toEqual([PLAYLIST]);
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
    await nudge.upNext.button('Stop').click();
    await expect(checkIn).toContainText('You got the chorus moving. That counts.');
    await checkIn.getByRole('button', { name: 'Use: Listen back to the chorus once' }).click();
    await expect.poll(() => nudge.sections.nextStep('Finish the song')).toBe('Listen back to the chorus once');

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
    test('favours what usually moves at this time of day', async ({ nudge }) => {
      await nudge.upNext.expectSuggesting('Make a beat');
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
