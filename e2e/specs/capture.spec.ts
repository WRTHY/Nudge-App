import { test, expect } from '../fixtures';
import { QuickCapture } from '../pages/QuickCapture';
import type { NudgePage } from '../pages/NudgePage';
import type { ElectronApplication } from '@playwright/test';

/**
 * Open the box with focus-loss hiding turned off. The box only exists after its first opening, and
 * another test's window can take focus before the listener is gone, so open it again after.
 */
async function openSteady(app: ElectronApplication, nudge: NudgePage) {
  await nudge.openQuickCapture();
  const capture = await QuickCapture.find(app);
  await capture.keepOpenOnFocusLoss();
  await nudge.openQuickCapture();
  await expect.poll(() => capture.isShown()).toBe(true);
  return capture;
}

test.describe('quick capture', () => {
  test('captures into the Inbox, and one click files it into a section', async ({ app, nudge }) => {
    await nudge.openQuickCapture();
    const capture = await QuickCapture.find(app);
    await expect(capture.input).toBeFocused();
    await capture.capture('Email the venue !');
    await expect(capture.hint).toHaveText('Saved to Inbox.');

    const row = nudge.inboxRow('Email the venue');
    await expect(row).toBeVisible();
    await expect(row.locator('.tag.pri')).toHaveText('priority');
    await expect(nudge.inbox).toContainText('1 to sort');

    await nudge.fileInboxItem('Email the venue', 'Personal');
    await expect(nudge.inbox).toBeHidden();
    await nudge.sections.expectRowIn('Email the venue', 'Personal');
  });

  test('ticket numbers and template words make what the add box would', async ({ app, nudge }) => {
    await nudge.openQuickCapture();
    const capture = await QuickCapture.find(app);
    await capture.capture('QA-1423, QA-1430');
    await expect(capture.hint).toHaveText('Made 2 in Work: Review QA-1423, Review QA-1430.');
    await nudge.sections.expectRowIn('Review QA-1423', 'Work');
    await nudge.sections.expectRowIn('Review QA-1430', 'Work');
    await expect(nudge.inbox).toBeHidden();
  });

  test('a #tag files it straight into that section', async ({ app, nudge }) => {
    await nudge.openQuickCapture();
    const capture = await QuickCapture.find(app);
    await capture.capture('#music try the new vocal chain');
    await expect(capture.hint).toHaveText('Saved to Music.');
    await nudge.sections.expectRowIn('try the new vocal chain', 'Music');
    await expect(nudge.inbox).toBeHidden();
  });

  test('the box trims what you type and closes itself after saving', async ({ app, nudge }) => {
    const capture = await openSteady(app, nudge);
    await capture.capture('   Call the plumber   ');
    await expect.poll(() => capture.isShown()).toBe(false);
    await expect(nudge.inbox.getByTestId('inbox-row').locator('.title')).toHaveText(['Call the plumber']);
  });

  test('Esc, or Enter on an empty box, closes it without saving', async ({ app, nudge }) => {
    const capture = await openSteady(app, nudge);
    // Typed key by key: the box must not close on ordinary keys.
    await capture.input.pressSequentially('Half a thought');
    await expect.poll(() => capture.isShown()).toBe(true);
    await capture.input.press('Escape');
    await expect.poll(() => capture.isShown()).toBe(false);

    await nudge.openQuickCapture();
    await expect.poll(() => capture.isShown()).toBe(true);
    // Opening again starts from a clean box.
    await expect(capture.input).toHaveValue('');
    await capture.input.fill('   ');
    await capture.input.press('Enter');
    await expect.poll(() => capture.isShown()).toBe(false);
    await expect(nudge.inbox).toBeHidden();
  });

  test('Inbox items can be deleted with undo', async ({ app, nudge }) => {
    await nudge.openQuickCapture();
    await (await QuickCapture.find(app)).capture('Buy dog food');
    await nudge.inboxRow('Buy dog food').getByRole('button', { name: 'Delete Buy dog food' }).click();
    await nudge.toast.expectMessage('Deleted Buy dog food');
    await expect(nudge.inbox).toBeHidden();
    await nudge.toast.undo();
    await expect(nudge.inboxRow('Buy dog food')).toBeVisible();
  });
});

test.describe('brain dump', () => {
  test('Ctrl+D takes many lines at once, strips bullets, and honours #tags', async ({ nudge }) => {
    await nudge.brainDump.openWithShortcut();
    await expect(nudge.brainDump.text).toBeFocused();
    await nudge.brainDump.dump(['- Email the venue', '2. Book the dentist', '', '#music try the new vocal chain']);

    await nudge.toast.expectMessage('Saved 3 thoughts, 2 in the Inbox to sort.');
    await expect(nudge.inbox.getByTestId('inbox-row').locator('.title')).toHaveText(['Email the venue', 'Book the dentist']);
    await nudge.sections.expectRowIn('try the new vocal chain', 'Music');
  });

  test('Cancel saves nothing', async ({ nudge }) => {
    await nudge.brainDump.openWithShortcut();
    await expect(nudge.brainDump.root).toBeVisible();
    await nudge.brainDump.text.fill('Something');
    await nudge.brainDump.root.getByRole('button', { name: 'Cancel' }).click();
    await expect(nudge.brainDump.root).toBeHidden();
    await expect(nudge.inbox).toBeHidden();
  });

  test('pasting a list into the add box saves every line, like a brain dump', async ({ nudge }) => {
    await nudge.pasteIntoAdd('- Email the venue\n- Book the dentist\n#music try the new vocal chain\n');
    await nudge.toast.expectMessage('Saved 3 thoughts, 2 in the Inbox to sort.');
    await expect(nudge.addInput).toHaveValue('');
    await expect(nudge.inbox.getByTestId('inbox-row').locator('.title')).toHaveText(['Email the venue', 'Book the dentist']);
    await nudge.sections.expectRowIn('try the new vocal chain', 'Music');
  });

  test('pasting one line just fills the box', async ({ nudge }) => {
    await nudge.addInput.fill('');
    await nudge.pasteIntoAdd('Call the venue');
    // It lands in the box for you to finish, and nothing is saved yet.
    await expect(nudge.addInput).toHaveValue('Call the venue');
    await expect(nudge.inbox).toBeHidden();
  });
});
