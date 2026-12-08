# Nudge sync relay

A tiny [Cloudflare Worker](https://developers.cloudflare.com/workers/) with one [Durable Object](https://developers.cloudflare.com/durable-objects/) per person. Each device keeps one encrypted document here, and the relay pushes it to the other devices over a WebSocket the moment it lands. It never sees the sync code, so it can't read anything.

## Deploy it (once, about 5 minutes)

You need Node.js and a free Cloudflare account (no card needed for the Workers Free plan).

```sh
cd relay
npm install
npx wrangler login     # opens the browser to sign in to Cloudflare
npx wrangler deploy
```

The last line prints the address, like `https://nudge-sync.<your-subdomain>.workers.dev`. Open it in a browser: it should say `Nudge sync relay`. Paste that address into **Settings → Data → Instant sync** in Nudge.

To run it locally instead: `npx wrangler dev` serves it at `http://localhost:8787`, which Nudge accepts too.

## What it costs

Nothing. The Workers Free plan allows 100,000 requests and 13,000 GB-seconds of Durable Object time a day, and 5 GB of storage ([limits](https://developers.cloudflare.com/durable-objects/platform/pricing/)). Nudge uses a handful of requests per change; idle connections hibernate and don't count. On the free plan, going over a limit makes requests fail until the next day rather than billing you, and Nudge keeps working offline and catches up.

## What it stores

`docs(device, body, at)` per room: one row per device, where `body` is `v1.` + base64 of AES-256-GCM ciphertext of the gzipped change file. The room id is a hash derived from the sync code, so the relay can tell your devices belong together but nothing else. A room holds at most 20 devices and 7 MB per device.

## Protocol

- `GET /v1/rooms/<room>/ws`: WebSocket. The relay sends `{ type: "all", docs: [{ device, body, at }] }` on connect. The device sends `{ type: "put", id, device, body }`; the relay answers `{ type: "ok", id, at }` and sends `{ type: "doc", device, body, at }` to the room's other sockets. `ping` is answered with `pong` without waking the object.
- `GET /v1/rooms/<room>/docs` and `PUT /v1/rooms/<room>/docs/<device>`: the same over plain HTTP, for a client without WebSockets (a phone shortcut, say).
