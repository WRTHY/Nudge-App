// A stand-in for the Messages API that plays a fixed script of tool calls, so the harness itself
// (launch, MCP, the tool loop, the withheld tools, judging) can be tested offline, with no key and
// no model in the loop. Each move sees the text of the last tool result, to pick refs out of it.

import http from 'node:http';
import type { AddressInfo } from 'node:net';
import Anthropic from '@anthropic-ai/sdk';

export type Move = (lastResult: string) => { tool: string; input: Record<string, unknown> } | { text: string };

export class ScriptedModel {
  readonly requests: any[] = [];
  private server = http.createServer((req, res) => this.handle(req, res));
  private url = '';
  constructor(private moves: Move[]) {}

  async start() {
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }

  async stop() {
    this.server.closeAllConnections();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  client() {
    return new Anthropic({ baseURL: this.url, apiKey: 'scripted', maxRetries: 0 });
  }

  private handle(req: http.IncomingMessage, res: http.ServerResponse) {
    let raw = '';
    req.on('data', (d) => { raw += d; });
    req.on('end', () => {
      const body = JSON.parse(raw || '{}');
      this.requests.push(body);
      const move = this.moves.shift();
      const last = lastToolResult(body.messages ?? []);
      const next = move ? move(last) : { text: 'Out of script.' };
      const content = 'tool' in next
        ? [{ type: 'tool_use', id: `toolu_${this.requests.length}`, name: next.tool, input: next.input }]
        : [{ type: 'text', text: next.text }];
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        id: `msg_${this.requests.length}`, type: 'message', role: 'assistant', model: 'scripted',
        content, stop_reason: 'tool' in next ? 'tool_use' : 'end_turn', stop_sequence: null,
        usage: { input_tokens: 100, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
      }));
    });
  }
}

function lastToolResult(messages: Array<{ role: string; content: unknown }>): string {
  const last = messages[messages.length - 1];
  if (!last || !Array.isArray(last.content)) return '';
  return last.content
    .filter((b: any) => b.type === 'tool_result')
    .flatMap((b: any) => (typeof b.content === 'string' ? [b.content] : (b.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text)))
    .join('\n');
}

/** The ref of the first element in a snapshot whose line matches, e.g. ref(snap, /combobox "New item"/). */
export function ref(snapshot: string, line: RegExp): string {
  const hit = snapshot.split('\n').find((l) => line.test(l));
  const m = hit && /\[ref=(\w+)\]/.exec(hit);
  if (!m) throw new Error(`No element matching ${line} in the snapshot`);
  return m[1];
}
