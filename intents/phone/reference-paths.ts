// One known way through each phone intent, as exact e2e steps. The agent never sees these;
// phone-checks.e2e.ts uses them to prove each intent's outcomes can pass on the phone.
import type { test } from './fixture';

type Fixtures = Parameters<Parameters<typeof test>[1]>[0];
type Path = (f: Pick<Fixtures, 'screen'>) => Promise<void>;

const card = (screen: Fixtures['screen'], title: string) =>
  screen.getByTestId('item-row').filter({ has: screen.getByTestId('card-title').filter({ hasText: title }) });

export const referencePaths: Record<string, Path> = {
  'mark-it-done': async ({ screen }) => {
    await screen.getByRole('button', 'Open Quarterly report').tap();
    await screen.getByTestId('card-finish').tap();
    await screen.getByTestId('toast').waitFor();
  },
  'jot-it-down': async ({ screen }) => {
    await screen.getByTestId('add-open').tap();
    await screen.getByTestId('add-title').fill('Book the studio');
    await screen.getByTestId('add-section').filter({ hasText: 'Music' }).tap();
    await screen.getByTestId('add-submit').tap();
    await card(screen, 'Book the studio').waitFor();
  },
  'get-going-on-music': async ({ screen }) => {
    await screen.getByRole('button', 'Start Mix the EP opener').tap();
    await screen.getByTestId('toast').waitFor();
  },
};
