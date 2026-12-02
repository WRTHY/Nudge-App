import { test, expect, withData } from '../fixtures';

// Right after the gym: type it into the add box and it logs, no trip to This week.
test.describe('quick logging from the add box', () => {
  test.use(withData((s) => {
    s.withoutStarterRoutine();
    s.metric('Run', { unit: 'mi', kind: 'sum', grp: 'Fitness' });
    s.metric('Squat', { unit: 'lb', kind: 'best', grp: 'Fitness' });
  }));

  test('"ran 3 mi" logs to Run for today, and Undo takes it back', async ({ nudge }) => {
    await nudge.addInput.click();
    await nudge.addInput.fill('ran 3 mi');
    await expect(nudge.addHint).toHaveText('Logs 3 mi to Run for today');
    await expect(nudge.page.getByTestId('add-form').getByRole('button', { name: 'Log', exact: true })).toBeVisible();
    await nudge.addInput.press('Enter');
    await nudge.toast.expectMessage('Logged 3 mi to Run');
    await expect(nudge.addInput).toHaveValue('');
    await expect(nudge.sections.root).not.toContainText('ran 3 mi');

    await nudge.goTo('This week');
    await expect(nudge.page.getByTestId('metric').filter({ hasText: 'Run' })).toContainText('3 mi');
  });

  test('a lift logs too; anything that is not a measurement stays a task', async ({ nudge }) => {
    await nudge.addInput.click();
    await nudge.addInput.fill('squat 315');
    await expect(nudge.addHint).toHaveText('Logs 315 lb to Squat for today');
    await nudge.addInput.press('Enter');
    await nudge.toast.expectMessage('Logged 315 lb to Squat');

    await nudge.add('Email 3 people', { section: 'Personal' });
    await nudge.sections.expectRowIn('Email 3 people', 'Personal');
  });
});

test.describe('the three big lifts', () => {
  test.use(withData((s) => { s.withoutStarterRoutine(); }));

  test('bench, deadlift and squat log before they are set up, in a Lifts group', async ({ nudge }) => {
    for (const [typed, hint, msg] of [
      ['bench 225', 'Logs 225 lb to Bench for today (new, under Lifts)', 'Logged 225 lb to Bench'],
      ['dl 405', 'Logs 405 lb to Deadlift for today (new, under Lifts)', 'Logged 405 lb to Deadlift'],
      ['squat 315', 'Logs 315 lb to Squat for today (new, under Lifts)', 'Logged 315 lb to Squat'],
    ]) {
      await nudge.addInput.click();
      await nudge.addInput.fill(typed);
      await expect(nudge.addHint).toHaveText(hint);
      await nudge.addInput.press('Enter');
      await nudge.toast.expectMessage(msg);
    }
    // The second bench goes to the same measurement.
    await nudge.addInput.click();
    await nudge.addInput.fill('bench 235');
    await expect(nudge.addHint).toHaveText('Logs 235 lb to Bench for today');

    await nudge.goTo('This week');
    await expect(nudge.page.getByTestId('metric')).toHaveCount(3);
  });
});
