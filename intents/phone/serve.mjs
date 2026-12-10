// A local stand-in for the sync relay, for the phone intents: serves the built phone app and passes
// encrypted documents between devices, over the same /v1/rooms/<room>/ws protocol as the Cloudflare
// Worker (relay/src/index.js). It keeps rooms in memory, which is all a test needs. The Worker itself
// is covered by its own tests; this lets the phone run offline with no Cloudflare account.
//
//   node intents/mobile/serve.mjs            PORT=8787 by default
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const pub = fs.mkdtempSync(path.join(os.tmpdir(), 'nudge-phone-'));
execFileSync(process.execPath, [path.join(root, 'scripts/build-mobile.mjs'), pub], { stdio: 'inherit' });

// The same security headers the Worker serves (mobile/_headers), so a CSP slip shows up here too.
const headers = {};
for (const line of fs.readFileSync(path.join(root, 'mobile/_headers'), 'utf8').split('\n')) {
  const m = /^\s+([\w-]+):\s*(.+)$/.exec(line);
  if (m) headers[m[1]] = m[2];
}
const TYPES = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/health') return void res.end('Nudge sync relay\n');
  const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
  const file = path.join(pub, rel);
  if (!file.startsWith(pub) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return void res.end('Not found'); }
  res.writeHead(200, { ...headers, 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const rooms = new Map(); // room -> Map(device -> { body, at })
const sockets = new Map(); // ws -> room
const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, socket, head) => {
  const m = /^\/v1\/rooms\/([0-9a-f]{64})\/ws$/.exec(new URL(req.url, 'http://x').pathname);
  if (!m) return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => {
    const room = m[1];
    if (!rooms.has(room)) rooms.set(room, new Map());
    sockets.set(ws, room);
    const all = () => JSON.stringify({ type: 'all', docs: [...rooms.get(room)].sort().map(([device, d]) => ({ device, ...d })) });
    ws.send(all());
    ws.on('message', (data) => {
      const text = data.toString();
      if (text === 'ping') return void ws.send('pong');
      let msg;
      try { msg = JSON.parse(text); } catch { return; }
      if (msg?.type === 'all') return void ws.send(all());
      if (msg?.type !== 'put' || typeof msg.body !== 'string' || !msg.body) return;
      const at = Date.now();
      rooms.get(room).set(String(msg.device), { body: msg.body, at });
      ws.send(JSON.stringify({ type: 'ok', id: msg.id, at }));
      const doc = JSON.stringify({ type: 'doc', device: msg.device, body: msg.body, at });
      for (const [other, r] of sockets) if (other !== ws && r === room) other.send(doc);
    });
    ws.on('close', () => sockets.delete(ws));
  });
});

const port = Number(process.env.PORT || 8787);
server.listen(port, '127.0.0.1', () => console.log(`Phone app and relay on http://127.0.0.1:${port}`));
const stop = () => { fs.rmSync(pub, { recursive: true, force: true }); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
