// The agent: Claude, given a person's goal and the Playwright MCP tools, using Nudge until it's done
// or stuck, then saying which with the `finish` tool.
//
// Runs on the Messages API with the SDK's tool runner. The MCP tools are passed through with the
// SDK's `mcpTools` helper, so whatever the server offers is what Claude sees, minus the withheld ones.

import Anthropic from '@anthropic-ai/sdk';
import { mcpTools, type MCPCallToolResultLike } from '@anthropic-ai/sdk/helpers/beta/mcp';
import { betaTool } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import type { BetaRunnableTool } from '@anthropic-ai/sdk/lib/tools/BetaRunnableTool';
import { AGENT_TOOLS, refuse, text, type McpClient } from './mcp';

export const DEFAULT_MODEL = 'claude-opus-5-5';

/** What the agent says happened. It is reported, and compared with the outcomes, never trusted alone. */
export interface Verdict {
  achieved: boolean;
  /** What it did, in a sentence or two. */
  summary: string;
  /** What on screen showed it worked (or why it couldn't). */
  evidence: string;
  /** Anything a person would have stumbled on: unclear labels, hidden controls, surprises. Empty if none. */
  friction: string;
}

export interface Step { tool: string; input: Record<string, unknown>; result: string; refused?: boolean }

export interface AgentRun {
  verdict: Verdict | null;
  steps: Step[];
  /** Model turns (requests). */
  turns: number;
  model: string;
  stopReason: string | null;
  /** Its words between actions, in order. */
  notes: string[];
  usage: { input: number; output: number; cacheRead: number; cacheWrite: number };
  /** Estimated cost in US dollars, when the model's price is known. */
  costUsd: number | null;
}

const SYSTEM = `You are using Nudge, a desktop app that tracks someone's projects and suggests what to pick up next. You act for its owner: they tell you what they want, and you do it through the app's window, the way they would, with the browser tools you have. browser_snapshot shows the window as an accessibility tree; refer to elements by their ref. Actions don't show the page afterwards, so take a fresh snapshot to see what changed.

Work it out from what's on screen. If something is unclear, try what a sensible person would try. Don't go beyond what they asked: no extra items, no tidying up, no changing settings unless the goal needs it.

When it's done, or you're sure it can't be done, call finish once and stop. Say achieved only if you saw on screen that it took effect. In friction, note anything that slowed you down or that a person could easily get wrong (a vague label, a control you had to hunt for, a result that wasn't confirmed). Leave it empty if nothing did.`;

/** Dollars per million tokens. Cache writes are the 5-minute kind (1.25x input). */
const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01 },
};

export async function runAgent(opts: {
  goal: string;
  mcp: McpClient;
  client?: Anthropic;
  model?: string;
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  maxSteps?: number;
}): Promise<AgentRun> {
  const client = opts.client ?? new Anthropic();
  const model = opts.model ?? DEFAULT_MODEL;
  const maxSteps = opts.maxSteps ?? 25;
  const steps: Step[] = [];
  const notes: string[] = [];
  let verdict: Verdict | null = null;

  const offered = (await opts.mcp.listTools()).tools.filter((t) => (AGENT_TOOLS as readonly string[]).includes(t.name));
  const browserTools: BetaRunnableTool[] = mcpTools(offered, {
    // The MCP SDK's result type still allows the pre-2025 `toolResult` shape, which Playwright MCP never sends.
    callTool: (p) => opts.mcp.callTool(p) as Promise<MCPCallToolResultLike>,
  }).map((tool) => ({
    ...tool,
    run: async (input: Record<string, unknown>, context) => {
      const name = tool.name;
      const why = refuse(name, input);
      if (why) { steps.push({ tool: name, input, result: why, refused: true }); return why; }
      if (steps.length >= maxSteps) {
        const out = `That's the step budget (${maxSteps}) used up. Call finish now with what you have.`;
        steps.push({ tool: name, input, result: out, refused: true });
        return out;
      }
      try {
        const result = await tool.run(input, context);
        steps.push({ tool: name, input, result: typeof result === 'string' ? result : text({ content: result }) });
        return result;
      } catch (e) {
        // A failed action (a stale ref, a timeout) goes back to the agent as an error result.
        steps.push({ tool: name, input, result: `Error: ${(e as Error).message}` });
        throw e;
      }
    },
  }));

  const finish = betaTool({
    name: 'finish',
    description: 'Report the outcome once, when the goal is done or cannot be done. Call nothing after it.',
    strict: true,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['achieved', 'summary', 'evidence', 'friction'],
      properties: {
        achieved: { type: 'boolean', description: 'True only if you saw on screen that the goal took effect.' },
        summary: { type: 'string', description: 'What you did, in one or two sentences.' },
        evidence: { type: 'string', description: 'What on screen showed it worked, or why it could not be done.' },
        friction: { type: 'string', description: 'What slowed you down or could trip a person up. Empty string if nothing.' },
      },
    },
    run: (input) => {
      verdict = input as Verdict;
      return 'Recorded. You are done; do not call any more tools.';
    },
  });

  const runner = client.beta.messages.toolRunner({
    model,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01', 'context-management-2025-06-27'],
    // On a policy decline the API re-runs the turn on a fallback model instead of stopping the test.
    fallbacks: 'default',
    thinking: { type: 'adaptive' },
    output_config: { effort: opts.effort ?? 'medium' },
    // Every snapshot is the whole window, so older ones go stale fast. Clear them as the
    // transcript grows; the agent can always take a new snapshot.
    context_management: {
      edits: [{
        type: 'clear_tool_uses_20250919',
        trigger: { type: 'input_tokens', value: 40_000 },
        keep: { type: 'tool_uses', value: 4 },
        exclude_tools: ['finish'],
      }],
    },
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    tools: [...browserTools, finish],
    messages: [{ role: 'user', content: opts.goal }],
    // A hard stop well past the soft budget, in case it never calls finish.
    max_iterations: maxSteps + 8,
  });

  const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  let turns = 0;
  let stopReason: string | null = null;
  let served = model;
  for await (const message of runner) {
    turns++;
    served = message.model;
    stopReason = message.stop_reason;
    usage.input += message.usage.input_tokens;
    usage.output += message.usage.output_tokens;
    usage.cacheRead += message.usage.cache_read_input_tokens ?? 0;
    usage.cacheWrite += message.usage.cache_creation_input_tokens ?? 0;
    for (const block of message.content) if (block.type === 'text' && block.text.trim()) notes.push(block.text.trim());
    if (verdict) break;
  }

  const price = PRICES[model];
  const costUsd = price
    ? Math.round(((usage.input + usage.cacheWrite * 1.25) * price.input + usage.output * price.output + usage.cacheRead * price.cacheRead) / 1e4) / 100
    : null;
  return { verdict, steps, turns, model: served, stopReason, notes, usage, costUsd };
}
