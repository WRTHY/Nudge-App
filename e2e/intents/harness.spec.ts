// Tests of the intent harness itself, with a scripted stand-in for Claude. No key, no model, no
// cost: these check that the app launches with a DevTools port, Playwright MCP attaches, the tool
// loop runs, withheld tools stay withheld, and the judge goes by the outcomes, not the agent's word.

import { test, expect } from '@playwright/test';
import { intents } from '../../intents/catalog';
import { defineIntent } from '../../intents/intent';
import { launchApp } from './harness/app';
import { AGENT_TOOLS, connectMcp, refuse } from './harness/mcp';
import { runIntent } from './harness/run';
import { transcript } from './harness/report';
import { ScriptedModel, ref, type Move } from './harness/scripted-model';
import { referencePaths } from './reference-paths';

const ticket = intents.find((i) => i.id === 'add-a-ticket-review')!;
const finish = (achieved: boolean, evidence = 'scripted'): Move => () =>
  ({ tool: 'finish', input: { achieved, summary: 'scripted', evidence, friction: '' } });

async function play(moves: Move[], intent = ticket, outputDir = test.info().outputPath('mcp')) {
  const model = await new ScriptedModel(moves).start();
  try {
    const result = await runIntent(intent, { outputDir, client: model.client() });
    await test.info().attach('transcript.md', { body: transcript(intent, result), contentType: 'text/markdown' });
    return { result, requests: model.requests };
  } finally {
    await model.stop();
  }
}

test('Playwright MCP attaches to Nudge over CDP, and the agent gets a person\'s toolset', async ({}, testInfo) => {
  const app = await launchApp({ seed: ticket.seed });
  try {
    const mcp = await connectMcp(app.endpoint, testInfo.outputPath('mcp'));
    const offered = (await mcp.listTools()).tools.map((t) => t.name);
    // Every tool the agent is meant to have still exists under that name in this MCP version...
    expect(offered).toEqual(expect.arrayContaining([...AGENT_TOOLS]));
    // ...and the ones that would skip the UI are on offer, so withholding them is doing something.
    expect(offered).toEqual(expect.arrayContaining(['browser_navigate', 'browser_evaluate', 'browser_run_code_unsafe']));
    for (const t of ['browser_navigate', 'browser_evaluate', 'browser_run_code_unsafe', 'browser_close']) expect(AGENT_TOOLS).not.toContain(t);

    const snap = await mcp.callTool({ name: 'browser_snapshot', arguments: {} });
    expect(JSON.stringify(snap)).toContain('Quarterly report');
    await mcp.close();
  } finally {
    await app.stop();
  }
  expect(refuse('browser_tabs', { action: 'new', url: 'https://example.com' })).toContain('Only "list" and "select"');
  expect(refuse('browser_tabs', { action: 'select', index: 0 })).toBeNull();
  expect(refuse('browser_snapshot', { filename: 'x.md' })).toContain('Saving to a file');
});

test('a run that does the work through the UI passes', async () => {
  const { result, requests } = await play([
    () => ({ tool: 'browser_snapshot', input: {} }),
    (snap) => ({ tool: 'browser_type', input: { element: 'New item box', target: ref(snap, /combobox "New item"/), text: 'review QA-1423', submit: true } }),
    () => ({ tool: 'browser_snapshot', input: {} }),
    finish(true, 'Review QA-1423 shows in Work'),
    () => ({ text: 'Done.' }),
  ]);
  expect(result.outcomes.filter((o) => !o.ok)).toEqual([]);
  expect(result.status, result.explanation).toBe('pass');
  expect(result.agent.steps.map((s) => s.tool)).toEqual(['browser_snapshot', 'browser_type', 'browser_snapshot']);
  expect(result.screen).toContain('Review QA-1423');
  expect(result.agent.steps[2].result).toContain('Review QA-1423'); // the agent saw it land

  // The request Claude would get: the goal alone, the withheld tools absent, finish strict.
  const first = requests[0];
  expect(first.messages[0].content).toBe(ticket.goal);
  const names = first.tools.map((t: { name: string }) => t.name);
  expect(names).toEqual(expect.arrayContaining([...AGENT_TOOLS, 'finish']));
  expect(names).not.toContain('browser_navigate');
  expect(names).not.toContain('browser_evaluate');
  expect(first.tools.find((t: { name: string }) => t.name === 'finish').strict).toBe(true);
  expect(JSON.stringify(first)).not.toContain('It is in Work'); // outcomes never reach the agent
});

test('saying it worked without doing it is a false success, not a pass', async () => {
  const { result } = await play([finish(true, 'I added it'), () => ({ text: 'Done.' })]);
  expect(result.status).toBe('false-success');
  expect(result.outcomes.every((o) => !o.ok)).toBe(true);
  expect(result.explanation).toContain('The agent reported success, but these don\'t hold');
});

test('a tool used to skip the UI is refused and logged; giving up is not achieved', async () => {
  const { result } = await play([
    () => ({ tool: 'browser_tabs', input: { action: 'new', url: 'https://example.com' } }),
    finish(false, 'could not find a way'),
    () => ({ text: 'Done.' }),
  ]);
  expect(result.agent.steps).toEqual([expect.objectContaining({ tool: 'browser_tabs', refused: true })]);
  expect(result.status).toBe('not-achieved');
});

test('running out of steps without reporting is no verdict', async () => {
  const short = defineIntent({ ...ticket, id: 'short', maxSteps: 1 });
  const { result } = await play([
    () => ({ tool: 'browser_snapshot', input: {} }),
    () => ({ tool: 'browser_snapshot', input: {} }),
    () => ({ text: 'I give up.' }),
  ], short);
  expect(result.agent.steps.map((s) => !!s.refused)).toEqual([false, true]);
  expect(result.agent.steps[1].result).toContain('step budget (1) used up');
  expect(result.status).toBe('no-verdict');
});

// Testing the tests: every intent can pass, and can fail.
for (const intent of intents) {
  test.describe(`intent ${intent.id}`, () => {
    test('has a reference path', () => {
      expect(referencePaths[intent.id], 'add one to reference-paths.ts').toBeDefined();
    });

    test('its outcomes hold after the reference path', async () => {
      test.skip(!referencePaths[intent.id]);
      const { result } = await play([...referencePaths[intent.id], finish(true), () => ({ text: 'Done.' })], intent);
      expect(result.outcomes.filter((o) => !o.ok)).toEqual([]);
      expect(result.status).toBe('pass');
    });

    test('its outcomes do not all hold on the untouched app', async () => {
      const { result } = await play([finish(false), () => ({ text: 'Done.' })], intent);
      expect(result.outcomes.some((o) => !o.ok)).toBe(true);
      expect(result.status).toBe('not-achieved');
    });
  });
}
