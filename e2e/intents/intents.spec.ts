// One test per intent in catalog.ts: Claude uses the real app through Playwright MCP, and the test
// passes only if every outcome holds and Claude saw it work. Needs ANTHROPIC_API_KEY; without it
// these skip (harness.spec.ts still runs).

import { test, expect } from '@playwright/test';
import { intents } from '../../intents/catalog';
import { runIntent } from './harness/run';
import { transcript, summary } from './harness/report';
import { DEFAULT_MODEL } from './harness/agent';

const hasKey = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
const model = process.env.INTENT_MODEL || DEFAULT_MODEL;
const effort = (process.env.INTENT_EFFORT || 'medium') as 'low' | 'medium' | 'high' | 'xhigh' | 'max';

test.describe('intents', () => {
  test.skip(!hasKey, 'Set ANTHROPIC_API_KEY to run the intent tests.');

  for (const intent of intents) {
    test(`${intent.id}`, { tag: [`@${intent.flow.toLowerCase()}`], annotation: { type: 'goal', description: intent.goal } }, async ({}, testInfo) => {
      const result = await runIntent(intent, { outputDir: testInfo.outputPath('mcp'), model, effort });

      await testInfo.attach('transcript.md', { body: transcript(intent, result), contentType: 'text/markdown' });
      if (result.screenshot) await testInfo.attach('final-screen.png', { body: result.screenshot, contentType: 'image/png' });
      testInfo.annotations.push({ type: 'intent', description: JSON.stringify(summary(intent, result)) });
      if (result.agent.verdict?.friction) testInfo.annotations.push({ type: 'friction', description: result.agent.verdict.friction });

      expect(result.status, result.explanation).toBe('pass');
    });
  }
});
