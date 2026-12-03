import { test, expect } from '../fixtures';

test.describe('This week and Trends', () => {
  test('logs a measurement this week and sees it on Trends', async ({ nudge }) => {
    await nudge.goTo('Progress');
    await expect(nudge.thisWeek.root.getByRole('heading', { level: 2 })).toContainText('This week');
    await nudge.thisWeek.addMeasurement({ name: 'Running', unit: 'mi', counts: 'Adds up over the week', goal: 20 });
    await nudge.thisWeek.log('Running', 5);
    await nudge.thisWeek.log('Running', 3.5);

    const card = nudge.thisWeek.metric('Running');
    await expect(card.locator('.val')).toHaveText('8.5 mi');
    await expect(card.locator('.of')).toHaveText('of 20 this week');
    await expect(card.locator('.chip-e')).toHaveCount(2);

    await nudge.goTo('Progress');
    const trend = nudge.trends.card('Running');
    await expect(trend.locator('.big')).toContainText('8.5');
    await expect(trend.locator('.big')).toContainText('mi so far');
  });

  test('a milestone written in the journal shows on the Trends timeline', async ({ nudge }) => {
    await nudge.goTo('Progress');
    await nudge.thisWeek.setMilestone('Played the first gig');
    await nudge.goTo('Progress');
    await expect(nudge.trends.milestones()).toHaveCount(1);
    await expect(nudge.trends.milestones().first()).toContainText('Played the first gig');
  });

  test('tabs switch views and come back to Projects', async ({ nudge }) => {
    await nudge.goTo('Progress');
    await expect(nudge.trends.root).toBeVisible();
    await expect(nudge.upNext.root).toBeHidden();
    await nudge.goTo('Today');
    await expect(nudge.upNext.root).toBeVisible();
    await expect(nudge.trends.root).toBeHidden();
  });
});
