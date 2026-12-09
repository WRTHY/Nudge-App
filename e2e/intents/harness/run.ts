// One intent, end to end: seed and launch Nudge, attach Playwright MCP, let the agent work, then
// judge the outcomes against what was saved and what's on screen.

import type Anthropic from '@anthropic-ai/sdk';
import { World, type Intent } from '../../../intents/intent';
import { launchApp } from './app';
import { connectMcp, finalScreen, screenshot } from './mcp';
import { runAgent, type AgentRun } from './agent';

/**
 * pass            every outcome holds, and the agent saw it work
 * not-achieved    an outcome doesn't hold, and the agent says it couldn't do it
 * false-success   the agent says it worked, but an outcome doesn't hold. The worst kind: the app
 *                 looked like it did the thing. A misleading screen, or a bug.
 * unconfirmed     every outcome holds, but the agent couldn't tell from the screen. The app did it
 *                 without saying so, which a person would also miss.
 * no-verdict      it ran out of steps (or stopped) without calling finish
 */
export type Status = 'pass' | 'not-achieved' | 'false-success' | 'unconfirmed' | 'no-verdict';

export interface OutcomeResult { outcome: string; ok: boolean; detail?: string }

export interface IntentResult {
  id: string;
  status: Status;
  outcomes: OutcomeResult[];
  agent: AgentRun;
  screen: string;
  screenshot: Buffer | null;
  seconds: number;
  /** One line for the test failure message. */
  explanation: string;
}

export async function runIntent(intent: Intent, opts: {
  outputDir: string;
  client?: Anthropic;
  model?: string;
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
}): Promise<IntentResult> {
  const started = Date.now();
  const app = await launchApp({ seed: intent.seed, settings: intent.settings });
  try {
    const mcp = await connectMcp(app.endpoint, opts.outputDir);
    try {
      const agent = await runAgent({
        goal: intent.goal, mcp, client: opts.client, model: opts.model, effort: opts.effort, maxSteps: intent.maxSteps,
      });
      const screen = await finalScreen(mcp);
      const shot = await screenshot(mcp);
      const world = new World(await app.readBack(), screen);
      const outcomes = Object.entries(intent.outcomes).map(([outcome, check]) => judge(outcome, () => check(world)));
      const status = classify(agent, outcomes);
      return {
        id: intent.id, status, outcomes, agent, screen, screenshot: shot,
        seconds: Math.round((Date.now() - started) / 1000),
        explanation: explain(status, agent, outcomes),
      };
    } finally {
      await mcp.close().catch(() => {});
    }
  } finally {
    await app.stop();
  }
}

function judge(outcome: string, check: () => boolean | string): OutcomeResult {
  try {
    const r = check();
    return r === true ? { outcome, ok: true } : { outcome, ok: false, detail: typeof r === 'string' ? r : undefined };
  } catch (e) {
    return { outcome, ok: false, detail: (e as Error).message };
  }
}

export function classify(agent: Pick<AgentRun, 'verdict'>, outcomes: OutcomeResult[]): Status {
  const held = outcomes.every((o) => o.ok);
  if (!agent.verdict) return 'no-verdict';
  if (agent.verdict.achieved) return held ? 'pass' : 'false-success';
  return held ? 'unconfirmed' : 'not-achieved';
}

function explain(status: Status, agent: AgentRun, outcomes: OutcomeResult[]): string {
  const missed = outcomes.filter((o) => !o.ok).map((o) => `"${o.outcome}"${o.detail ? ` (${o.detail})` : ''}`).join('; ');
  switch (status) {
    case 'pass': return `Achieved in ${agent.steps.length} steps.`;
    case 'false-success': return `The agent reported success, but these don't hold: ${missed}. It said: ${agent.verdict?.evidence}`;
    case 'not-achieved': return `Not achieved: ${missed}. The agent said: ${agent.verdict?.evidence}`;
    case 'unconfirmed': return `Every outcome holds, but the agent couldn't see that it worked: ${agent.verdict?.evidence}`;
    case 'no-verdict': return `The agent stopped after ${agent.steps.length} steps without reporting (${agent.stopReason}).${missed ? ` Missing: ${missed}.` : ''}`;
  }
}
