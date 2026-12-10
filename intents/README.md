# Shared intent library

One catalog of intents for every Nudge client. An intent is a goal in the person's own words
("Just back from the gym. I squatted 315 for the first time! Log it, then show me it on my
progress.") plus plain-language outcomes, each with a check in code against the saved data and the
final screen. The agent only ever sees the goal.

It runs on [e2e](https://e2e.com), an open-source (Apache-2.0) test runner that drives Electron,
browsers and iOS/Android with the same `screen` API, and mixes plain-language `agent.act` steps
with exact locators and `expect`. The older Playwright MCP runner in [`e2e/intents`](../e2e/intents)
reads the same catalog and still runs nightly.

```
intents/
  intent.ts                 what an intent is, and the World its outcomes are checked against
  catalog.ts                the intents (platform-neutral: goal, seed, outcomes)
  checks.e2e.ts             no model: each intent's outcomes can fail (untouched app) and can pass (reference path)
  desktop.e2e.ts            the agent-driven intents on desktop
  desktop/fixture.ts        seed + launch Nudge under e2e's Electron engine, read the database back
  desktop/reference-paths.ts  one known way through each intent, as exact steps
  phone-checks.e2e.ts       the same checks on the phone web app
  phone.e2e.ts              the agent-driven intents on the phone
  phone/fixture.ts          seed a desktop database, sync it through the relay, join the phone with its sync link
  phone/serve.mjs           builds the phone app and plays the relay (same protocol as relay/src), in memory
  phone/reference-paths.ts  one known way through each phone intent
```

There are two targets in [`e2e.config.ts`](../e2e.config.ts): `desktop` (Electron) and `phone`
(WebKit at an iPhone's size). `--target desktop` or `--target phone` runs one.

## Running

```powershell
npx e2e run --exclude-tag agent   # the checks: no model, about 10 seconds
npm run intents:record            # the agent-driven intents, recording new or changed ones
npm run test:intents:e2e          # everything
```

On Linux, wrap the run in `xvfb-run -a`. The phone target needs WebKit (`npx playwright install webkit`),
or set `E2E_PHONE_CDP` to a running Chrome's DevTools WebSocket URL to use that instead. `npx e2e doctor` checks the setup. Each test writes a
readable `trace.md` (every step, what changed on screen, the screen at failure) under `.e2e/results/`.

## Staying free

Agent steps run on **Claude Code with your own `claude` login** (`@e2e-dev/acp`), so there is no
API key and no bill beyond the plan you already have. e2e records what the agent did, once its
outcomes pass, into `.e2e/cache/`. Those recordings are committed, and CI replays them with
`--strict-cache`: no model, no key. When the UI changes, a recording goes stale and CI fails with
`REPLAY_STALE`. Re-run `npm run intents:record` on a machine signed in to Claude Code and commit
the updated `.e2e/cache/`.

To record: install Claude Code, run `claude` once to sign in, then `npm run intents:record`.

## Adding an intent

1. Add it to [`catalog.ts`](catalog.ts): the goal as the person would say it, the seed, and the outcomes.
2. Say where it makes sense with `platforms` (default desktop only), and add a reference path for
   each (`desktop/reference-paths.ts`, `phone/reference-paths.ts`, and the Playwright MCP runner's
   `e2e/intents/reference-paths.ts`).
3. `npx e2e run --exclude-tag agent` must pass: that proves the outcomes can both fail and pass.
4. `npm run intents:record`, then commit `.e2e/cache/`.

## Phone

The phone app is a web app (an installable PWA), so it runs on e2e's web engine in WebKit at an
iPhone's size. It has no data of its own: it gets everything from the computer over sync. So the
phone fixture seeds a desktop database with the same Seeder, runs the desktop's own sync code
against a local relay, and joins the phone with a sync link, the way James does. Outcomes are read
from that desktop database after the phone's edits sync back, so a phone change only counts if it
really reaches the computer. The phone reuses the desktop's test ids and labels where the thing is
the same, so goals and outcomes are shared; only the adapter and the reference paths differ.

Shared on both: `mark-it-done`, `jot-it-down`, `get-going-on-music`. Logging, the weekly review and
the brain dump are desktop-only, since the phone doesn't have them.

## Why outcomes are checked in code

`agent.assert` would ask a model whether it worked, which costs a call on every run and lets the
agent's own view of success leak into the verdict. Outcome checks read the database instead, so a
confident "done" can't pass a test on its own, and replay needs no model at all.
