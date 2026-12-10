// One known way through each intent on desktop, as exact e2e steps. The agent never sees these;
// checks.e2e.ts uses them to prove each intent's outcomes can pass. Like the scripted suite, they
// follow the UI, so a redesign may need them updated. Mobile gets its own file next to this one.
import { expect } from 'e2e';
import type { test } from './fixture';

type Fixtures = Parameters<Parameters<typeof test>[1]>[0];
type Path = (f: Pick<Fixtures, 'screen' | 'electron'>) => Promise<void>;

export const referencePaths: Record<string, Path> = {
  'start-the-next-thing': async ({ screen }) => {
    // Up next already has Nudge's pick selected; Start goes with it.
    const upNext = screen.getByTestId('up-next');
    await upNext.getByRole('button', 'Start').tap();
    await upNext.getByRole('button', 'Start').waitFor({ state: 'hidden' });
  },
  'catch-a-thought': async ({ screen, electron }) => {
    await electron.keyboard.press('Control+d');
    const dump = screen.getByRole('textbox', 'Brain dump, one thing per line');
    await dump.fill('Email the landlord about the boiler');
    await dump.press('Control+Enter');
    await dump.waitFor({ state: 'hidden' });
  },
  'log-a-lift': async ({ screen }) => {
    const add = screen.getByRole('combobox', 'New item');
    await add.fill('squat 315');
    await add.press('Enter');
    await expect(add).toHaveValue('');
    await screen.getByRole('tab', 'Progress').tap();
    await screen.getByTestId('metric').filter({ hasText: 'Squat' }).getByText('315 lb').waitFor();
  },
  'add-a-ticket-review': async ({ screen }) => {
    const add = screen.getByRole('combobox', 'New item');
    await add.fill('review QA-1423');
    await add.press('Enter');
    await screen.getByTestId('item-row').getByRole('button', 'Review QA-1423').waitFor();
  },
  'weekly-review': async ({ screen }) => {
    await screen.getByRole('tab', 'Progress').tap();
    await screen.getByRole('button', 'Weekly review').tap();
    await screen.getByRole('button', 'Park').tap();
    await screen.getByRole('button', 'Website').tap();
    await screen.getByRole('textbox', 'First step for Website').fill('Sketch the home page');
    await screen.getByRole('button', 'Start the week').tap();
    await screen.getByRole('button', 'Start the week').waitFor({ state: 'hidden' });
  },
  'mark-it-done': async ({ screen }) => {
    // Let go in the green: the keyboard's End on the card's progress bar finishes it.
    const bar = screen.getByRole('slider', 'How close Quarterly report is to done');
    await bar.press('Home');
    await bar.press('End');
    await bar.waitFor({ state: 'hidden' });
  },
  'jot-it-down': async ({ screen }) => {
    const add = screen.getByRole('combobox', 'New item');
    await add.fill('#music Book the studio');
    await add.press('Enter');
    await screen.getByTestId('item-row').getByRole('button', 'Book the studio').waitFor();
  },
  'get-going-on-music': async ({ screen }) => {
    await screen.getByRole('button', 'Start Mix the EP opener').tap();
    await screen.getByTestId('done-today').getByText('Mix the EP opener').waitFor();
  },
};
