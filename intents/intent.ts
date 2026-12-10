// What an intent is, and the World its outcomes are checked against.
//
// This folder is the shared intent library: one catalog of goals and outcome checks that every
// runner uses. Today that's the e2e runner (intents/desktop.e2e.ts, and mobile once the app exists)
// and the older Playwright MCP runner in e2e/intents. See intents/README.md.
//
// An intent says what a person wants, in their words. The agent is told that and nothing else: no
// selectors, no steps, no hint of where things are. Whether it worked is not the agent's call. Each
// outcome is a plain-language claim with a check in code, run against the saved database and the
// final screen once the agent stops. The agent never sees the outcomes, so it can't steer towards them.

import type { SeedFn } from '../e2e/support/seed';
import { dayKey } from '../e2e/support/seed';
import type { NudgeExport } from '../e2e/support/readback';

export type Flow = 'Today' | 'Review' | 'Progress';
/** Where an intent can be done. The phone app does cards and Up next; logging, reviews and the brain dump are desktop-only. */
export type Platform = 'desktop' | 'phone';

export interface Intent {
  /** Kebab-case, unique. Names the test and the files it writes. */
  id: string;
  /** Which of the three pages the flow belongs to, for grouping in the report. */
  flow: Flow;
  /** What the person wants, as they'd say it. This is the whole of the agent's brief. */
  goal: string;
  /** The world before the person sits down. Same seeding as the scripted suite. */
  seed?: SeedFn;
  /** Settings on top of the scripted suite's defaults (clock-driven cards and nudges off). */
  settings?: Record<string, unknown>;
  /**
   * What must be true afterwards, each as a sentence a person would agree with. Every one must hold.
   * A check returns true, or false (or a string saying what it found instead).
   */
  outcomes: Record<string, (world: World) => boolean | string>;
  /** The clients this goal makes sense on. Default: desktop only. */
  platforms?: Platform[];
  /** Tool calls the agent gets before it's asked to wrap up. Default 25. */
  maxSteps?: number;
}

export const defineIntent = (intent: Intent) => intent;

export const runsOn = (intent: Intent, platform: Platform) => (intent.platforms ?? ['desktop']).includes(platform);

/** Run one outcome check. A check that throws (say, no item matched) reports why, rather than crashing the run. */
export function safely(check: (w: World) => boolean | string, w: World): boolean | string {
  try { return check(w); } catch (e) { return (e as Error).message; }
}

type Item = NudgeExport['items'][number];

/** The saved data and the final screen, with the lookups outcomes need. */
export class World {
  readonly today = dayKey(Date.now());
  /** `screen` is the final screen as text: e2e's screen.tree(), or a Playwright MCP snapshot. Both write `tab "Name" [selected]`. */
  constructor(readonly data: NudgeExport, readonly screen: string) {}

  /** The one item whose title matches. Throws when none or several do, so a vague check fails loudly. */
  item(title: string | RegExp): Item {
    const hits = this.items(title);
    if (hits.length !== 1) throw new Error(`Expected one item matching ${title}, found ${hits.length}: ${hits.map((i) => i.title).join(', ') || 'none'}`);
    return hits[0];
  }

  items(title: string | RegExp): Item[] {
    const match = typeof title === 'string' ? (t: string) => t === title : (t: string) => title.test(t);
    return this.data.items.filter((i) => match(i.title));
  }

  sectionOf(item: Item): string {
    return this.data.sections.find((s) => s.id === item.section_id)?.name ?? '?';
  }

  workedOnToday(item: Item): boolean {
    return this.data.touches.some((t) => t.item_id === item.id && t.day === this.today);
  }

  sessionsOn(item: Item) {
    return this.data.sessions.filter((s) => s.item_id === item.id);
  }

  /** Values logged today to the measurement whose name matches. */
  loggedToday(metric: RegExp): number[] {
    const ids = this.data.metrics.filter((m) => metric.test(m.name)).map((m) => m.id);
    return this.data.entries.filter((e) => ids.includes(e.metric_id) && e.day === this.today).map((e) => e.value);
  }

  /** The page the person ended on, from the final accessibility snapshot. */
  selectedTab(): string | null {
    return /tab "([^"]+)"[^\n]*\[[^\]]*\bselected\b[^\]]*\]/.exec(this.screen)?.[1] ?? null;
  }
}
