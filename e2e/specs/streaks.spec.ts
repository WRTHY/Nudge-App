import { test, expect, withData } from '../fixtures';

test.describe('streaks and freezes', () => {
  test.describe('a week in a row', () => {
    // Seven days in a row up to yesterday: a 7-day streak that has just earned a freeze.
    test.use(withData((s) => { s.withoutStarterRoutine(); s.touchOn(s.item('Run'), [7, 6, 5, 4, 3, 2, 1]); }));

    test('earns a streak freeze', async ({ nudge }) => {
      await expect(nudge.pulse.streakCount).toHaveText('7 days');
      await expect(nudge.pulse.freezes).toHaveAttribute('aria-label', '1 streak freezes');
      await expect(nudge.page.locator('#todayLine')).toContainText('7-day streak');
    });

    test('moving something today extends the streak', async ({ nudge }) => {
      await nudge.sections.tick('Run');
      await expect(nudge.pulse.streakCount).toHaveText('8 days');
      await expect(nudge.pulse.streakDays.last()).toHaveClass(/\bon\b.*\btoday\b/);
    });
  });

  test.describe('a missed day', () => {
    // 9 to 3 days ago, nothing 2 days ago, then yesterday: the freeze covers the gap.
    test.use(withData((s) => { s.withoutStarterRoutine(); s.touchOn(s.item('Run'), [9, 8, 7, 6, 5, 4, 3, 1]); }));

    test('spends a freeze instead of breaking the streak', async ({ nudge }) => {
      await expect(nudge.pulse.streakCount).toHaveText('8 days');
      await expect(nudge.pulse.freezes).toHaveAttribute('aria-label', '0 streak freezes');
      // Segments are the last 7 days, oldest first: 2 days ago is index 4.
      await expect(nudge.pulse.streakDays.nth(4)).toHaveClass('frz');
      await expect(nudge.pulse.streakDays.nth(4)).toHaveAttribute('title', 'Covered by a streak freeze');
    });
  });

  test.describe('without a freeze', () => {
    test.use(withData((s) => { s.withoutStarterRoutine(); s.touchOn(s.item('Run'), [4, 3, 1]); }));

    test('a missed day resets the streak', async ({ nudge }) => {
      await expect(nudge.pulse.streakCount).toHaveText('1 day');
    });
  });
});

test.describe('the pulse dashboard', () => {
  test.use(withData((s) => {
    s.withoutStarterRoutine();
    s.touchOn(s.item('Newsletter', { section: 'Work' }), [2]);
    s.touchOn(s.item('Website', { section: 'Personal' }), [20]);
  }));

  test('shows how much moved this week and which sections are slipping', async ({ nudge }) => {
    // The streak and this week's ring are on Progress; Today keeps the streak in its date line.
    await nudge.goTo('Progress');
    await expect(nudge.pulse.weekCoverage).toContainText('1 of 2 moved');
    await expect(nudge.pulse.weekCoverage.getByRole('img')).toHaveAttribute('aria-label', '50% of your projects moved this week');
    await nudge.goTo('Today');
    // Each section's card says how it's doing (the dashboard's Sections list is gone).
    const health = (name: string) => nudge.sections.section(name).getByTestId('section-health');
    await expect(health('Work')).toHaveAttribute('data-s', 'ok');
    await expect(health('Personal')).toHaveAttribute('data-s', 'stale');
    await expect(health('Music')).toHaveText('Empty');
    await expect(nudge.page.getByTestId('pulse').getByTestId('momentum')).toHaveCount(0);

    await nudge.sections.tick('Website');
    await expect(nudge.pulse.weekCoverage).toContainText('2 of 2 moved');
    await expect(health('Personal')).toHaveText(/active today/i);
  });
});
