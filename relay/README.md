# Nudge sync relay

A tiny [Cloudflare Worker](https://developers.cloudflare.com/workers/) with one [Durable Object](https://developers.cloudflare.com/durable-objects/) per person. Each device keeps one encrypted document here, and the relay pushes it to the other devices over a WebSocket the moment it lands. It never sees the sync code, so it can't read anything.

It also serves **Nudge for your phone** (the web app in `../mobile`), at the relay's own address.

## Deploy it (once, about 5 minutes)

You need Node.js and a free Cloudflare account (no card needed for the Workers Free plan).

```sh
cd relay
npm install
npx wrangler login     # opens the browser to sign in to Cloudflare
npm run deploy         # builds the phone app into ./public, then deploys
```

Run `npm run deploy` again after pulling a new version to update the phone app (phones pick it up the next time they open it).

The last line prints the address, like `https://nudge-sync.<your-subdomain>.workers.dev`. Open `<address>/health` in a browser: it should say `Nudge sync relay`. Paste that address into **Settings → Data → Instant sync** in Nudge.

## Nudge on your phone

1. In Nudge on your computer: **Settings → Data → Instant sync → Copy sync link**.
2. Get the link to your phone (a note to yourself, AirDrop, or a message to yourself) and open it. Nudge opens and joins straight away. The code after `#` never reaches the server.
3. Add it to your home screen: Safari's Share button, then **Add to Home Screen** (Android: Chrome's menu, **Install app**).
4. On iPhone, the home screen app keeps its own storage apart from Safari, so the first time you open it, paste the same sync link once more.

It works offline and catches up when it's back. Everything stays on your phone and your relay; no app store, no accounts.

To run it locally instead: `npm run dev` serves it at `http://localhost:8787`, which Nudge accepts too.

## What it costs

Nothing. The Workers Free plan allows 100,000 requests and 13,000 GB-seconds of Durable Object time a day, and 5 GB of storage ([limits](https://developers.cloudflare.com/durable-objects/platform/pricing/)). Nudge uses a handful of requests per change; idle connections hibernate and don't count. On the free plan, going over a limit makes requests fail until the next day rather than billing you, and Nudge keeps working offline and catches up.

## What it stores

`docs(device, body, at)` per room: one row per device, where `body` is `v1.` + base64 of AES-256-GCM ciphertext of the gzipped change file. The room id is a hash derived from the sync code, so the relay can tell your devices belong together but nothing else. A room holds at most 20 devices and 7 MB per device.

## Protocol

- `GET /v1/rooms/<room>/ws`: WebSocket. The relay sends `{ type: "all", docs: [{ device, body, at }] }` on connect. The device sends `{ type: "put", id, device, body }`; the relay answers `{ type: "ok", id, at }` and sends `{ type: "doc", device, body, at }` to the room's other sockets. `ping` is answered with `pong` without waking the object.
- `GET /v1/rooms/<room>/docs` and `PUT /v1/rooms/<room>/docs/<device>`: the same over plain HTTP, for a client without WebSockets (a phone shortcut, say).
