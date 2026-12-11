import { test, expect, withData } from '../fixtures';
import { dayKey } from '../support/seed';

// Projects: north stars broken into cards, and a brainstorm for ideas that aren't projects yet.
// The tab is a wall of tiles; each project opens on its own page.
test.describe('projects', () => {
  test.use(withData((s) => { s.withoutStarterRoutine(); }));

  test('a project breaks into cards that show up on Today, and finishing them fills it in', async ({ nudge }) => {
    const page = nudge.page;
    const g = nudge.goals;
    await nudge.goTo('Projects');
    await g.add('Release a 4-song EP');
    const ep = g.project;
    await expect(ep.getByTestId('goal-progress')).toContainText('No cards yet');
    await expect(ep.getByTestId('project-quiet')).toHaveText('Nothing to start yet');

    await g.addCards('Release a 4-song EP', ['Song 1', 'Cover art']);
    await expect(ep.getByTestId('aim-card')).toHaveText(['Song 1', 'Cover art']);
    await expect(ep.getByTestId('goal-progress')).toContainText('0 of 2 cards done');
    await expect(ep.getByTestId('project-pct')).toHaveText('0%there');
    await expect(ep.getByTestId('project-next')).toContainText('Song 1');

    // A card opens on Today, where it's an ordinary card (in the first section outside the day job,
    // since no project has cards anywhere yet).
    await ep.getByRole('button', { name: 'Song 1', exact: true }).click();
    await expect(nudge.sections.row('Song 1', 'Personal').getByTestId('task-edit')).toBeVisible();
    await nudge.sections.finish('Song 1');

    await nudge.goTo('Projects');
    const tile = g.tile('Release a 4-song EP');
    await expect(tile.getByTestId('goal-progress')).toContainText('50% · 1 of 2 done');
    await expect(tile.getByTestId('project-quiet')).toHaveText('Worked on today');
    await expect(tile.getByTestId('project-next')).toContainText('Cover art');
    const p = await g.open('Release a 4-song EP');
    await expect(p.getByTestId('project-cards').getByText('Done (1)')).toBeVisible();
    await expect(p.getByTestId('project-activity')).toContainText('1 day in the last 12 weeks');
  });

  test('Start on a tile starts the next card, and its progress bar on the project page rolls up', async ({ nudge }) => {
    const g = nudge.goals;
    await nudge.goTo('Projects');
    await g.add('Release a 4-song EP');
    await g.addCards('Release a 4-song EP', ['Song 1', 'Song 2']);
    await g.back();

    const tile = g.tile('Release a 4-song EP');
    await tile.getByRole('button', { name: 'Start Song 1' }).click();
    await nudge.toast.expectMessage(/Song 1: Ongoing/);
    await expect(tile.getByTestId('project-quiet')).toHaveText('Worked on today');
    await expect(tile.getByTestId('goal-progress')).toContainText('5% · 0 of 2 done'); // Ongoing reads as 10%, averaged over 2

    // Clicking anywhere on the tile opens its page; the bar there is the card's own.
    await tile.locator('.proj-meta').click();
    const p = g.project;
    await expect(p).toBeVisible();
    const bar = p.getByTestId('aim-card').filter({ hasText: 'Song 2' }).getByTestId('progress');
    await bar.focus();
    for (let k = 0; k < 6; k++) await bar.press('ArrowRight');
    await expect(bar).not.toHaveAttribute('aria-valuenow', '0');
    await expect(p.getByTestId('project-pct')).not.toHaveText('5%there');

    // Projects again (or Escape) goes back to the wall.
    await nudge.page.keyboard.press('Escape');
    await expect(p).toBeHidden();
    await expect(tile).toBeVisible();
  });

  test('ideas wait in the brainstorm until one becomes a project; deleting a project can be undone', async ({ nudge }) => {
    const g = nudge.goals;
    await nudge.goTo('Projects');
    const bs = g.root.getByTestId('brainstorm');
    await bs.getByLabel('New idea').fill('Monthly live set');
    await bs.getByLabel('New idea').press('Enter');
    await expect(bs.getByTestId('idea')).toHaveText([/Monthly live set/]);
    await bs.getByTestId('idea').getByRole('button', { name: 'Make it a project' }).click();
    await expect(bs.getByTestId('idea')).toHaveCount(0);
    await expect(g.tile('Monthly live set')).toBeVisible();

    const p = await g.open('Monthly live set');
    await p.getByRole('button', { name: 'Delete Monthly live set' }).click();
    await expect(g.goal('Monthly live set')).toHaveCount(0);
    await nudge.toast.undo();
    await expect(g.tile('Monthly live set')).toBeVisible();
  });

  test('a card made on Today can join a project from its Goal picker', async ({ nudge }) => {
    const page = nudge.page;
    await nudge.goTo('Projects');
    await nudge.goals.add('Release a 4-song EP');
    await nudge.goTo('Today');
    await nudge.add('Mix song 3', { section: 'Music', kind: 'One-off' });
    const panel = await nudge.sections.edit('Mix song 3');
    await panel.getByLabel('Goal').selectOption({ label: 'Release a 4-song EP' });
    await nudge.goTo('Projects');
    const p = await nudge.goals.open('Release a 4-song EP');
    await expect(p.getByTestId('aim-card')).toHaveText(['Mix song 3']);
  });
});

// One goal system: the Targets that used to sit on Progress are goals here that track a number.
// Seeded numbers run from 50 days ago to 50 days ahead, so today is exactly half way.
test.describe('goals that track a number', () => {
  test.use(withData((s) => {
    s.withoutStarterRoutine();
    const run = s.metric('Run', { unit: 'mi' });
    s.log(run, 50, 10);
    s.goal('Run 100 miles', { metricId: run, target: 100 });
    const swim = s.metric('Swim', { unit: 'laps' });
    s.log(swim, 5, 10);
    s.goal('Swim 100 laps', { metricId: swim, target: 100 });
    for (const [n, v] of [['Squat', 315], ['Bench', 225], ['Deadlift', 405]] as const) s.log(s.metric(n, { unit: 'lb', kind: 'best', grp: '1000 lb club' }), v, 20);
    s.goal('1000 lb club', { kind: 'group', grp: '1000 lb club', target: 1000 });
    const ep = s.item('Finish the EP', { section: 'Music', nextStep: null });
    s.steps(ep, ['Write', 'Record']);
    s.goal('EP out', { kind: 'project', itemId: ep });
  }));

  test('old targets are goals now, each showing where it stands against an even pace', async ({ nudge }) => {
    await nudge.goTo('Progress');
    await expect(nudge.page.getByTestId('view-progress').getByText('Targets', { exact: true })).toHaveCount(0);

    await nudge.goTo('Projects');
    const g = nudge.goals;
    await expect(g.root.getByTestId('goal')).toHaveCount(4);
    await expect(g.numberState('Swim 100 laps')).toHaveText('Behind');
    await expect(g.numberState('Run 100 miles')).toHaveText('On pace');
    await expect(g.numberText('Run 100 miles')).toHaveText('50 of 100 mi');
    await expect(g.numbers('Run 100 miles')).toContainText(/About 7(\.\d)? mi a week gets you there\./);
    await expect(g.numbers('Run 100 miles').getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
    await expect(g.numberState('1000 lb club')).toHaveText('Ahead');
    await expect(g.numberText('1000 lb club')).toHaveText('945 of 1,000 lb across 3');
    // A number-only goal doesn't nag about cards.
    await expect(g.tile('Run 100 miles').getByTestId('goal-progress')).toHaveCount(0);
  });

  test('a project target became a goal with that project as its card, and still follows its steps', async ({ nudge }) => {
    await nudge.goTo('Projects');
    await expect(nudge.goals.tile('EP out').getByTestId('project-next')).toContainText('Finish the EP');
    await expect((await nudge.goals.open('EP out')).getByTestId('aim-card')).toHaveText(['Finish the EP']);
    await expect(nudge.goals.numberText('EP out')).toHaveText('0 of 2 steps');

    await nudge.goTo('Today');
    // Steps are ticked off on the evening card or by the app; here, straight through the app's own API.
    await nudge.page.evaluate(async () => {
      const t = (window as any).tracker;
      const snap = await t.snapshot();
      const ep = snap.items.find((i: any) => i.title === 'Finish the EP');
      const step = snap.steps.find((x: any) => x.itemId === ep.id && !x.doneAt);
      await t.steps.toggle(step.id, true);
    });
    await nudge.goTo('Projects');
    await expect(nudge.goals.numberText('EP out')).toHaveText('1 of 2 steps');
  });

  test('a goal can track a number from today, and logging on Progress moves it', async ({ nudge }) => {
    await nudge.goTo('Projects');
    await nudge.goals.add('Run 200 miles');
    await nudge.goals.trackNumber('Run 200 miles', { tracks: 'Run', target: 200 });
    await nudge.toast.expectMessage('Run 200 miles tracks a number now');
    await expect(nudge.goals.numberText('Run 200 miles')).toHaveText('0 of 200 mi');
    // Cards and a number together: the card meter comes back once there are cards.
    await nudge.goals.addCards('Run 200 miles', ['Sign up for the half marathon']);
    await expect(nudge.goals.project.getByTestId('goal-progress')).toContainText('0 of 1 cards done');

    await nudge.goTo('Progress');
    await nudge.year.openDay(dayKey(Date.now()));
    await nudge.year.log('Run', 12);
    await nudge.goTo('Projects');
    await expect(nudge.goals.numberText('Run 200 miles')).toHaveText('12 of 200 mi');
    await expect(nudge.goals.numberText('Run 100 miles')).toHaveText('62 of 100 mi');
  });

  test('the number form explains what is wrong instead of saving it', async ({ nudge }) => {
    await nudge.goTo('Projects');
    const goal = await nudge.goals.open('Swim 100 laps');
    await goal.getByRole('button', { name: 'Track another number' }).click();
    const form = goal.getByTestId('number-form');
    await form.getByLabel('Target').fill('lots');
    await form.getByRole('button', { name: 'Track it' }).click();
    await nudge.toast.expectMessage('Give the goal a number to reach');
    await expect(nudge.goals.numbers('Swim 100 laps')).toHaveCount(1);
    await form.getByRole('button', { name: 'Cancel' }).click();
    await expect(form).toBeHidden();
  });

  test('achieving a goal achieves its number; deleting one takes its number and Undo brings both back', async ({ nudge }) => {
    await nudge.goTo('Projects');
    await (await nudge.goals.open('Swim 100 laps')).getByRole('button', { name: 'Mark achieved' }).click();
    await expect(nudge.goals.numberState('Swim 100 laps')).toHaveText('Achieved');

    await (await nudge.goals.open('Run 100 miles')).getByRole('button', { name: 'Delete Run 100 miles' }).click();
    await expect(nudge.goals.goal('Run 100 miles')).toHaveCount(0);
    await nudge.toast.undo();
    await expect(nudge.goals.numberState('Run 100 miles')).toHaveText('On pace');
  });

  test('a number can be dropped from a goal, and Undo puts it back', async ({ nudge }) => {
    await nudge.goTo('Projects');
    await nudge.goals.numbers('1000 lb club').getByRole('button', { name: 'Stop tracking 1000 lb club' }).click();
    await expect(nudge.goals.numbers('1000 lb club')).toHaveCount(0);
    await expect(nudge.goals.tile('1000 lb club')).toBeVisible();
    await nudge.toast.undo();
    await expect(nudge.goals.numberText('1000 lb club')).toHaveText('945 of 1,000 lb across 3');
  });
});
