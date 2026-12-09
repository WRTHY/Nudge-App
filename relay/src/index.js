// Nudge sync relay. Each device keeps one encrypted document here (its own change file, the same one
// Nudge writes to a shared folder), and the relay pushes it to the person's other devices the moment it
// arrives. The relay never sees the sync code, so it can't read anything: it only stores and forwards
// opaque blobs.
//
// A "room" is one person's set of devices. Its id is derived from the sync code on each device (a
// 64-character hash), so knowing it is what lets you in. One Durable Object per room.
//
//   GET  /                         -> the phone app (relay/public, served before this runs)
//   GET  /health                   -> "Nudge sync relay" (a health check)
//   GET  /v1/rooms/<room>/ws       -> WebSocket (see Room below)
//   GET  /v1/rooms/<room>/docs     -> [{ device, body, at }]   (for clients without WebSockets)
//   PUT  /v1/rooms/<room>/docs/<device>  body: the encrypted document

import { DurableObject } from 'cloudflare:workers';

const ROOM = /^[0-9a-f]{64}$/;
const DEVICE = /^[A-Za-z0-9-]{4,64}$/;
const MAX_BODY = 7 * 1024 * 1024; // Durable Object rows top out at 8 MB
const MAX_DEVICES = 20;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/' || url.pathname === '' || url.pathname === '/health') return new Response('Nudge sync relay\n', { headers: { 'content-type': 'text/plain' } });
    const m = url.pathname.match(/^\/v1\/rooms\/([^/]+)\/(ws|docs)(?:\/([^/]+))?$/);
    if (!m || !ROOM.test(m[1])) return new Response('Not found', { status: 404 });
    const stub = env.ROOMS.get(env.ROOMS.idFromName(m[1]));
    return stub.fetch(req);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS docs (device TEXT PRIMARY KEY, body TEXT NOT NULL, at INTEGER NOT NULL)');
    // Keeps idle sockets alive without waking the object (and without counting as work).
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  all() {
    return this.sql.exec('SELECT device, body, at FROM docs ORDER BY device').toArray();
  }

  /** Store a device's document and push it to every other socket. Returns the stored time, or an error. */
  put(device, body, from = null) {
    if (!DEVICE.test(String(device))) return { error: 'bad device' };
    if (typeof body !== 'string' || !body.length) return { error: 'empty' };
    if (body.length > MAX_BODY) return { error: 'too big' };
    const known = this.sql.exec('SELECT COUNT(*) AS n FROM docs WHERE device = ?', device).one().n;
    if (!known && this.sql.exec('SELECT COUNT(*) AS n FROM docs').one().n >= MAX_DEVICES) return { error: 'too many devices' };
    const at = Date.now();
    this.sql.exec('INSERT OR REPLACE INTO docs (device, body, at) VALUES (?, ?, ?)', device, body, at);
    const msg = JSON.stringify({ type: 'doc', device, body, at });
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === from) continue;
      try { ws.send(msg); } catch { /* closing */ }
    }
    return { at };
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname.endsWith('/ws')) {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server); // hibernates between messages, so idle devices cost nothing
      server.send(JSON.stringify({ type: 'all', docs: this.all() }));
      return new Response(null, { status: 101, webSocket: client });
    }
    const device = url.pathname.match(/\/docs\/([^/]+)$/)?.[1];
    if (req.method === 'GET' && !device) return Response.json(this.all());
    if (req.method === 'PUT' && device) {
      const r = this.put(decodeURIComponent(device), await req.text());
      return Response.json(r, { status: r.error ? 400 : 200 });
    }
    return new Response('Not found', { status: 404 });
  }

  // Messages from a device: { type: 'put', id, device, body } -> { type: 'ok', id, at } (or 'error')
  async webSocketMessage(ws, data) {
    let msg;
    try { msg = JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data)); } catch { return; }
    if (msg && msg.type === 'put') {
      const r = this.put(msg.device, msg.body, ws);
      ws.send(JSON.stringify(r.error ? { type: 'error', id: msg.id, error: r.error } : { type: 'ok', id: msg.id, at: r.at }));
    } else if (msg && msg.type === 'all') {
      ws.send(JSON.stringify({ type: 'all', docs: this.all() }));
    }
  }

  async webSocketClose(ws, code) {
    try { ws.close(code >= 1000 && code < 5000 && ![1005, 1006, 1015].includes(code) ? code : 1000, 'bye'); } catch { /* already closed */ }
  }
}
