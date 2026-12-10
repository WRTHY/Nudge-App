// Reads a test's saved database back, for checks that look at what was actually stored.

import fs from 'node:fs';
import path from 'node:path';
import { loadDataLayer } from './db';

/** Everything in the database, as `Settings → Data → Export backup` writes it. */
export interface NudgeExport {
  sections: Array<{ id: number; name: string }>;
  items: Array<{ id: number; section_id: number; title: string; kind: 'project' | 'task'; priority: number; done_at: number | null;
    next_step: string | null; focus_week: string | null; parked: number }>;
  touches: Array<{ item_id: number; day: string }>;
  metrics: Array<{ id: number; name: string; unit: string; kind: string; grp: string | null }>;
  entries: Array<{ metric_id: number; day: string; value: number }>;
  sessions: Array<{ item_id: number | null; started_at: number; ended_at: number | null; planned_min: number }>;
  skips: Array<{ item_id: number }>;
  moments: Array<{ kind: string; day: string }>;
  [table: string]: unknown;
}

export async function readBack(dataDir: string): Promise<NudgeExport> {
  const file = path.join(dataDir, 'tracker.sqlite');
  // Open a copy: the data layer may migrate or write on open, and the app still owns the real file.
  const copy = path.join(dataDir, `readback-${Date.now()}.sqlite`);
  fs.copyFileSync(file, copy);
  const { openDatabase } = loadDataLayer<{ openDatabase: (file: string) => Promise<{ exportJson(): NudgeExport; close(): void }> }>();
  const db = await openDatabase(copy);
  try { return db.exportJson(); } finally { db.close(); fs.rmSync(copy, { force: true }); }
}
