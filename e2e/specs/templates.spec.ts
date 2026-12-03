import { test, expect, withData } from '../fixtures';

// Templates: a word in the add box makes a task or a project with its steps.
test.describe('templates', () => {
  test.use(withData((s) => { s.withoutStarterRoutine(); }));

  test('"review QA-1423" previews, then makes a one-off in Work', async ({ nudge }) => {
    await nudge.addInput.fill('review QA-1423');
    await expect(nudge.addHint).toHaveText('Template: makes "Review QA-1423" · Work · one-off');
    await nudge.addInput.press('Enter');
    await nudge.toast.expectMessage('Added Review QA-1423');
    await nudge.sections.expectRowIn('Review QA-1423', 'Work');
    await expect(nudge.addInput).toHaveValue('');
  });

  test('a bare ticket number uses the ticket template, and a word on its own asks for one', async ({ nudge }) => {
    await nudge.addInput.fill('review');
    await expect(nudge.addHint).toHaveText(`"review" is a template: add what it's for, like a ticket number`);
    await nudge.addInput.fill('ENG-77');
    await expect(nudge.addHint).toHaveText('Template: makes "Review ENG-77" · Work · one-off');
    await nudge.addInput.press('Enter');
    await nudge.sections.expectRowIn('Review ENG-77', 'Work');
  });

  test('several ticket numbers make one review each, and Undo takes them all back', async ({ nudge }) => {
    await nudge.addInput.fill('QA-1, QA-2 QA-3');
    await expect(nudge.addHint).toHaveText('Template: makes 3: Review QA-1, Review QA-2, Review QA-3 · Work · one-off');
    await nudge.addInput.press('Enter');
    await nudge.toast.expectMessage('Added 3: Review QA-1, Review QA-2, Review QA-3');
    for (const t of ['Review QA-1', 'Review QA-2', 'Review QA-3']) await nudge.sections.expectRowIn(t, 'Work');
    await nudge.toast.undo();
    await expect(nudge.sections.row('Review QA-2', 'Work')).toHaveCount(0);
  });

  test('Save as template on a project, then edit it in Settings and use it', async ({ nudge }) => {
    await nudge.add('Podcast episode', { section: 'Personal' });
    await nudge.sections.expectRowIn('Podcast episode', 'Personal');
    await expect(nudge.addInput).toHaveValue(''); // saved and redrawn before the panel opens
    const steps = await nudge.steps('Podcast episode');
    await steps.add('Outline');
    await steps.add('Record');
    await nudge.sections.more('Podcast episode');
    await nudge.sections.row('Podcast episode').getByRole('button', { name: 'Save as template' }).click();
    await nudge.toast.expectMessage('Saved as a template. Type "podcast" in the add box to make it again.');

    await nudge.page.getByTestId('toast').getByRole('button', { name: 'Edit' }).click();
    const card = nudge.settings.getByTestId('template').filter({ has: nudge.page.locator('[data-tf=trigger][value="podcast"]') });
    await expect(card).toBeVisible();
    await expect(card.getByLabel('Steps, one per line')).toHaveValue('Outline\nRecord');
    await card.getByLabel('Title it makes').fill('Podcast episode {}');
    await card.getByLabel('Title it makes').press('Tab');
    await nudge.closeSettings();

    await nudge.addInput.fill('podcast #12');
    await nudge.addInput.press('Enter');
    await nudge.sections.expectRowIn('Podcast episode #12', 'Personal');
  });
});

test.describe('a weekly template', () => {
  // Every day of the week, so the test doesn't depend on today being Monday.
  test.use(withData((s) => {
    s.withoutStarterRoutine();
    const music = s.db.snapshot().sections.find((x) => x.name === 'Music')!;
    s.db.addTemplate({ trigger: 'jam', title: 'Jam · {date}', sectionId: music.id, kind: 'project', repeatDays: [0, 1, 2, 3, 4, 5, 6] });
  }));

  test('makes its project by itself, once a day', async ({ nudge, relaunch }) => {
    await expect(nudge.sections.row('Jam ·', 'Music')).toHaveCount(1);
    const again = await relaunch();
    await expect(again.sections.row('Jam ·', 'Music')).toHaveCount(1);
  });
});

test.describe('the weekly mix', () => {
  test('lives on the Monday routine, with its steps, Record first', async ({ nudge }) => {
    const row = nudge.sections.row('Record a MM', 'Music');
    await expect(row.locator('.row-step')).toHaveText('Record');
    const steps = await nudge.steps('Record a MM');
    await expect(steps.root.getByTestId('step-row')).toHaveCount(4);
  });
});

test.describe('reviews this week', () => {
  test.use(withData((s) => {
    s.withoutStarterRoutine();
    const review = s.db.templates().find((t) => t.trigger === 'review')!;
    const [a] = s.db.useTemplate(review.id, ['QA-1', 'QA-2', 'QA-3']) as number[];
    s.db.updateItem(a, { doneAt: Date.now() });
  }));

  test('Progress counts the done and the open ones', async ({ nudge }) => {
    await nudge.goTo('Progress');
    const tile = nudge.page.getByTestId('template-week');
    await expect(tile).toContainText('Reviews this week');
    await expect(tile).toContainText('1 done');
    await expect(tile).toContainText('2 still open');
  });
});
