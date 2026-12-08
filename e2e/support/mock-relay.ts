// A local stand-in for Nudge's Cloudflare sync relay (relay/src/index.js), speaking the same messages
// over a real WebSocket, so the instant-sync tests run offline. `docs` is what the relay would store:
// tests check it only ever holds ciphertext.

import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';

type Doc = { body: string; at: number };

export class MockRelay {
  readonly rooms = new Map<string, Map<string, Doc>>();
  private sockets = new Map<WebSocket, string>();
  private server = http.createServer((_req, res) => { res.writeHead(200); res.end('Nudge sync relay\n'); });
  private wss = new WebSocketServer({ noServer: true });
  url = '';

  async start() {
    this.server.on('upgrade', (req, socket, head) => {
      const m = (req.url || '').match(/^\/v1\/rooms\/([0-9a-f]{64})\/ws$/);
      if (!m) { socket.destroy(); return; }
      this.wss.handleUpgrade(req, socket, head, (ws) => this.join(ws, m[1]));
    });
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }

  async stop() {
    for (const ws of this.sockets.keys()) ws.terminate();
    this.server.closeAllConnections();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  /** Every stored document, all rooms, as one string. */
  stored() {
    return [...this.rooms.values()].flatMap((r) => [...r.values()].map((d) => d.body)).join('\n');
  }

  private room(id: string) {
    if (!this.rooms.has(id)) this.rooms.set(id, new Map());
    return this.rooms.get(id)!;
  }

  private join(ws: WebSocket, id: string) {
    this.sockets.set(ws, id);
    ws.on('close', () => this.sockets.delete(ws));
    ws.send(JSON.stringify({ type: 'all', docs: [...this.room(id)].map(([device, d]) => ({ device, ...d })) }));
    ws.on('message', (raw) => {
      const text = raw.toString();
      if (text === 'ping') { ws.send('pong'); return; }
      let msg: any;
      try { msg = JSON.parse(text); } catch { return; }
      if (msg?.type !== 'put') return;
      const at = Date.now();
      this.room(id).set(msg.device, { body: msg.body, at });
      ws.send(JSON.stringify({ type: 'ok', id: msg.id, at }));
      for (const [other, room] of this.sockets) {
        if (other !== ws && room === id) other.send(JSON.stringify({ type: 'doc', device: msg.device, body: msg.body, at }));
      }
    });
  }
}
