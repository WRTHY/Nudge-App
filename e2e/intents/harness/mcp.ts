// The Playwright MCP server, attached to a running Nudge over CDP.
//
// The agent gets a person's toolset: look (snapshot, screenshot, find), and act (click, type, press
// keys, pick, drag, wait, switch windows). It does not get anything a person couldn't do from the
// window: no navigating to URLs, no running JavaScript, no network or console access, no closing or
// resizing. Those would let it reach the outcome without going through the UI, which is the thing
// under test. The harness keeps the full set for itself (readiness and the final screen).

import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const CLI = path.resolve(__dirname, '../../../node_modules/@playwright/mcp/cli.js');

/** Tools the agent may call. Everything else the server offers is withheld. */
export const AGENT_TOOLS = [
  'browser_snapshot', 'browser_take_screenshot', 'browser_find',
  'browser_click', 'browser_type', 'browser_press_key', 'browser_fill_form', 'browser_select_option',
  'browser_hover', 'browser_drag', 'browser_wait_for', 'browser_tabs', 'browser_handle_dialog',
] as const;

/** Inputs the agent may not use even on an allowed tool. Returns why, or null when it's fine. */
export function refuse(name: string, input: Record<string, unknown>): string | null {
  if (name === 'browser_tabs' && !['list', 'select'].includes(String(input.action))) {
    return 'Only "list" and "select" are available: windows open and close through the app itself.';
  }
  if ('filename' in input) return 'Saving to a file is not available. Leave out "filename".';
  return null;
}

export type McpClient = Client;

export async function connectMcp(endpoint: string, outputDir: string): Promise<Client> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [CLI, '--cdp-endpoint', endpoint, '--output-dir', outputDir, '--image-responses', 'allow'],
    stderr: 'ignore',
  });
  const client = new Client({ name: 'nudge-intents', version: '1.0.0' });
  await client.connect(transport);
  await selectMainWindow(client);
  return client;
}

/** Make the main window the current tab, and wait until the app says it has loaded. */
async function selectMainWindow(client: Client) {
  const tabs = text(await client.callTool({ name: 'browser_tabs', arguments: { action: 'list' } }));
  const line = tabs.split('\n').find((l) => l.includes('/renderer/index.html'));
  const index = line && /- (\d+):/.exec(line)?.[1];
  if (index) await client.callTool({ name: 'browser_tabs', arguments: { action: 'select', index: Number(index) } });
  // The renderer sets body[data-ready] once its first render is done (the scripted suite waits on it too).
  const until = Date.now() + 20_000;
  while (Date.now() < until) {
    const r = await client.callTool({ name: 'browser_evaluate', arguments: { function: "() => document.body.dataset.ready === 'true'" } });
    if (/^true$/m.test(text(r))) return;
    await new Promise((res) => setTimeout(res, 200));
  }
  throw new Error('Nudge did not finish loading within 20s.');
}

/** The page as the accessibility tree the agent sees, read by the harness after the agent stops. */
export async function finalScreen(client: Client): Promise<string> {
  return text(await client.callTool({ name: 'browser_snapshot', arguments: {} }));
}

export async function screenshot(client: Client): Promise<Buffer | null> {
  const result = await client.callTool({ name: 'browser_take_screenshot', arguments: { type: 'png' } }).catch(() => null);
  const image = (result?.content as Array<{ type: string; data?: string }> | undefined)?.find((c) => c.type === 'image');
  return image?.data ? Buffer.from(image.data, 'base64') : null;
}

export function text(result: unknown): string {
  const content = (result as { content?: Array<{ type: string; text?: string }> }).content ?? [];
  return content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
}
