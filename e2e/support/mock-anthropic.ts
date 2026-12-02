// A local stand-in for the Anthropic Messages API. The app's SDK client honours ANTHROPIC_BASE_URL,
// so every test points it here: no real key, no network, and the request the app sent can be asserted.

import http from 'node:http';
import type { AddressInfo } from 'node:net';

export interface RecordedRequest { method: string; path: string; headers: http.IncomingHttpHeaders; body: any }
type Reply = { status: number; body: unknown; delayMs?: number };

export class MockAnthropic {
  readonly requests: RecordedRequest[] = [];
  private queue: Reply[] = [];
  private server = http.createServer((req, res) => this.handle(req, res));
  url = '';

  async start() {
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }

  async stop() {
    this.server.closeAllConnections();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  /** Reply to the next call with a structured-output message holding this breakdown. */
  replyWithSteps(first: string, next: string[], opts: { delayMs?: number } = {}) {
    this.queue.push({
      status: 200,
      delayMs: opts.delayMs,
      body: {
        id: 'msg_mock', type: 'message', role: 'assistant', model: 'mock',
        content: [{ type: 'text', text: JSON.stringify({ first, next }) }],
        stop_reason: 'end_turn', stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 10 },
      },
    });
  }

  /** Reply to the next call with an evening check-in: a line, and (at the end) a next step. */
  replyWithCheckIn(message: string, step = '', opts: { delayMs?: number } = {}) {
    this.queue.push({
      status: 200,
      delayMs: opts.delayMs,
      body: {
        id: 'msg_mock', type: 'message', role: 'assistant', model: 'mock',
        content: [{ type: 'text', text: JSON.stringify({ message, step }) }],
        stop_reason: 'end_turn', stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 10 },
      },
    });
  }

  /** Reply to the next turn of the AI weekly review: a message and up to three picks (project ids). */
  replyWithReview(message: string, picks: Array<{ id: number; step: string }> = [], opts: { delayMs?: number } = {}) {
    this.queue.push({
      status: 200,
      delayMs: opts.delayMs,
      body: {
        id: 'msg_mock', type: 'message', role: 'assistant', model: 'mock',
        content: [{ type: 'text', text: JSON.stringify({ message, picks }) }],
        stop_reason: 'end_turn', stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 10 },
      },
    });
  }

  /** Reply to the next call with an API error (e.g. 401 bad key, 429 rate limit). */
  replyWithError(status: number, message = 'mock error') {
    this.queue.push({ status, body: { type: 'error', error: { type: 'api_error', message } } });
  }

  private handle(req: http.IncomingMessage, res: http.ServerResponse) {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      let body: unknown = raw;
      try { body = JSON.parse(raw); } catch { /* keep raw */ }
      this.requests.push({ method: req.method || '', path: req.url || '', headers: req.headers, body });
      // Nothing queued means the app called the API when the test didn't expect it: fail loudly.
      const reply = this.queue.shift() ?? { status: 418, body: { type: 'error', error: { type: 'unexpected', message: 'No mock reply queued' } } };
      setTimeout(() => {
        res.writeHead(reply.status, { 'content-type': 'application/json', 'x-should-retry': 'false' });
        res.end(JSON.stringify(reply.body));
      }, reply.delayMs ?? 0);
    });
  }
}
