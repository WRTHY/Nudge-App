// Phone: how the shared intents meet the phone web app under e2e's web engine.
//
// The phone has no data of its own: everything comes from the desktop over sync. So a test seeds a
// desktop database with the same Seeder as the desktop runner, runs the desktop's own sync code
// against the local relay (serve.mjs), and joins the phone to it with a sync link, the way James
// does. Outcomes are checked against that desktop database once the phone's edits have synced back,
// so a phone change only counts if it really reaches the computer.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { test as base } from 'e2e';
import { seedDatabase } from '../../e2e/support/seed';
import { loadDataLayer } from '../../e2e/support/db';
import type { NudgeExport } from '../../e2e/support/readback';
import { World, type Intent } from '../intent';

type Db = { exportJson(): NudgeExport; close(): void };
type Relay = { whenReady(ms?: number): Promise<void>; close(): void };
const { openDatabase } = loadDataLayer<{ openDatabase: (file: string) => Promise<Db> }>();
const { createRelay, newCode, linkOf } = loadDataLayer<{
  createRelay: (o: Record<string, unknown>) => Relay; newCode: () => string; linkOf: (url: string, code: string) => string;
}>('./src/main/relay');
const { createSync } = loadDataLayer<{ createSync: (db: Db, o: Record<string, unknown>) => { sync(): unknown } }>('./src/main/sync');

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The computer at the other end of sync: James's desktop Nudge, minus the window. */
async function desktop(url: string, intent: Pick<Intent, 'seed'>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nudge-phone-desk-'));
  if (intent.seed) await seedDatabase(dir, intent.seed);
  const db = await openDatabase(path.join(dir, 'tracker.sqlite'));
  const code = newCode();
  let sync: { sync(): unknown } | null = null;
  const relay = createRelay({ url, code, deviceId: 'pc-intents', WebSocket, onChange: () => sync?.sync() });
  sync = createSync(db, { relay, deviceId: 'pc-intents', deviceName: 'Desk' });
  await relay.whenReady();
  sync.sync();
  return {
    link: linkOf(url, code),
    /** Pull in what the phone sent until two reads in a row agree, then read the database. */
    async readBack(): Promise<NudgeExport> {
      let last = '';
      for (let i = 0; i < 20; i++) {
        sync!.sync();
        const now = JSON.stringify(db.exportJson());
        if (now === last) break;
        last = now;
        await pause(250);
      }
      return JSON.parse(last);
    },
    stop() {
      relay.close();
      db.close();
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}

export const test = base.extend<{
  pc: { current: Awaited<ReturnType<typeof desktop>> | null };
  /** Seed the desktop, sync it to the relay, and join the phone with its sync link. */
  open: (intent: Pick<Intent, 'seed'>) => Promise<void>;
  /** The desktop's database after the phone's edits have synced, and the phone's final screen. */
  world: () => Promise<World>;
}>({
  pc: async ({}, use) => {
    const holder: { current: Awaited<ReturnType<typeof desktop>> | null } = { current: null };
    await use(holder);
    holder.current?.stop();
  },
  open: async ({ app, screen, pc }, use) => {
    await use(async (intent) => {
      pc.current = await desktop(app.baseUrl.replace(/\/+$/, ''), intent);
      await app.open('/');
      await screen.getByTestId('join-link').fill(pc.current.link);
      await screen.getByTestId('join-submit').tap();
      await screen.getByTestId('up-next').waitFor();
    });
  },
  world: async ({ screen, pc }, use) => {
    await use(async () => new World(await pc.current!.readBack(), await screen.tree()));
  },
});
