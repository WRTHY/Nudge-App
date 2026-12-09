# Intent tests

Claude is given what the person wants, in their words, and uses the real Nudge window through the [Playwright MCP server](https://github.com/microsoft/playwright-mcp) until it's done or stuck. Then code, not Claude, decides whether it worked.

```
> Just back from the gym. I squatted 315 for the first time! Log it, then show me it on my progress.

✅ 315 lb is logged to Squat for today, once
✅ It did not turn into a task by mistake
✅ It ends on Progress, with 315 showing
Agent: achieved, with what it saw as evidence and anything that slowed it down (friction).
```

The scripted suite in [`../specs`](../specs) checks that each control does what it should. It can't tell you whether a person who has never seen the app can get from a goal to the result: it already knows where everything is. These tests do. A failure here usually means one of three things: the app has a bug the scripted path doesn't hit, the flow is hard to find, or the screen doesn't confirm what happened. All three matter to someone using it.

## Running them

```powershell
$env:ANTHROPIC_API_KEY = "sk-ant-..."
npm run test:intents                       # all intents, plus the harness self-tests
npm run test:intents -- -g log-a-lift      # one intent
npm run test:intents -- harness            # only the self-tests (no key, no cost, ~40s)
npx playwright show-report playwright-report/intents   # transcripts and final screens
```

On Linux, prefix with `xvfb-run -a`. Without a key the intents skip and the self-tests still run.

**Off by default in CI.** The nightly workflow needs an `ANTHROPIC_API_KEY` repository secret, and the repo doesn't have one, to keep the project free. Without it the run stays green: the intents skip, the harness self-tests run, and the dashboard shows intents as *off*. Add the secret to turn them on; nothing else changes.

| Variable | Default | |
|---|---|---|
| `ANTHROPIC_API_KEY` | | Needed for the intents. Never passed to the app. |
| `INTENT_MODEL` | `claude-opus-5-5` | Any Messages API model id. |
| `INTENT_EFFORT` | `medium` | `low` to `max`. Higher thinks more per step and costs more. |
| `INTENT_REPEAT` | `1` | Run each intent N times, to measure how often it passes. |

Each test attaches `transcript.md` (outcomes, the agent's report, every tool call, its notes, the final accessibility tree) and `final-screen.png`.

## The intents

All in the shared library, [`intents/catalog.ts`](../../intents/catalog.ts), which the [e2e runner](../../intents/README.md) uses too:

| Intent | Page | The person says |
|---|---|---|
| `start-the-next-thing` | Today | I've got ten minutes before a call. Get me going on whatever Nudge thinks I should do next. |
| `catch-a-thought` | Today | Something just popped into my head: I need to email the landlord about the boiler. Get it into Nudge so I can stop thinking about it. I'll sort out where it belongs later. |
| `log-a-lift` | Progress | Just back from the gym. I squatted 315 for the first time! Log it, then show me it on my progress. |
| `add-a-ticket-review` | Today | My lead wants me to review ticket QA-1423 today. Put it on my list. |
| `weekly-review` | Review | Let's do my weekly review. The old podcast idea is dead, so put it away, but don't delete it. This week I want to focus on the website, starting with sketching the home page. |

## How it works

```mermaid
sequenceDiagram
  participant T as Playwright test
  participant N as Nudge (Electron)
  participant M as Playwright MCP
  participant C as Claude (Messages API)
  T->>N: seed a temp data folder, launch with --remote-debugging-port=0
  T->>M: start, --cdp-endpoint http://127.0.0.1:<port>
  T->>C: the goal, the allowed tools, finish
  loop until finish or the step budget
    C->>T: tool call (snapshot, click, type…)
    T->>M: forward it (withheld tools refused)
    M->>N: CDP
    M-->>C: result
  end
  C->>T: finish(achieved, evidence, friction)
  T->>N: read the database back, take the final snapshot and screenshot
  T->>T: check each outcome, compare with what Claude said
```

### Connecting to Electron

Playwright MCP drives browsers and has no Electron target. Playwright's own `_electron.launch()`, which the scripted suite uses, keeps its connection private, so the MCP server can't share it. But Electron is Chromium, and Chromium can open a DevTools port. [`harness/app.ts`](harness/app.ts) starts the app with `--remote-debugging-port=0` (the OS picks a free port, so runs can go in parallel), reads the port from the `DevTools listening on` line, and starts the MCP server with `--cdp-endpoint` pointing at it. Each window (main, next-up strip, quick capture) appears as a tab. This needed no change to the app.

Everything else matches the scripted suite: a fresh `NUDGE_DATA_DIR` per run, seeded with the same [`Seeder`](../support/seed.ts) and the same clock-free settings (`E2E_SETTINGS`). The app's own AI client is pointed at a dead local address and the key is removed from its environment, so the agent's key can never reach it.

### What the agent can do

A person's toolset ([`harness/mcp.ts`](harness/mcp.ts)): look (`browser_snapshot`, `browser_take_screenshot`, `browser_find`) and act (`click`, `type`, `press_key`, `fill_form`, `select_option`, `hover`, `drag`, `wait_for`, switching windows with `tabs`). Withheld: navigating to URLs, running JavaScript, network and console access, closing or resizing, and saving files. Those would let it reach an outcome without going through the UI, which is the thing under test. A self-test fails if a later MCP version renames an allowed tool or the withheld ones disappear.

The brief is short on purpose ([`harness/agent.ts`](harness/agent.ts)): act for the owner through the window, don't do more than asked, call `finish` once, say *achieved* only if you saw it take effect, and report friction. It gets the goal and nothing else.

### Who decides it passed

Not the agent. Each intent lists **outcomes**: sentences a person would agree with, each with a check in code against the saved database (read back with the app's own data layer) and the final screen. The agent never sees them, so it can't steer towards them. The result combines both sides:

| Status | Outcomes | Agent says | Meaning |
|---|---|---|---|
| `pass` | all hold | achieved | It worked, and the screen showed it. |
| `false-success` | some don't | achieved | The worst kind: the app looked like it did the thing. A misleading screen, or a bug. |
| `unconfirmed` | all hold | not achieved | The app did it without saying so. A person would miss it too. |
| `not-achieved` | some don't | not achieved | Couldn't do it. Read the transcript and the friction. |
| `no-verdict` | either | nothing | Ran out of steps. |

Only `pass` passes.

### Testing the tests

[`harness.spec.ts`](harness.spec.ts) runs without a key, with a scripted stand-in for the API ([`harness/scripted-model.ts`](harness/scripted-model.ts)) that plays a fixed list of tool calls. It checks that the MCP server attaches, the withheld tools are absent from the request and refused if called anyway, the outcomes never reach the agent, and each status comes out right. Then, for every intent:

- its **reference path** ([`reference-paths.ts`](reference-paths.ts)), one known way through the UI, makes every outcome hold, and
- on the **untouched app**, they don't all hold.

So each intent can pass and can fail. A red nightly run means the agent or the app, not a check that's wrong or always true. (The same idea as the mutation tests, applied to the intents' own checks.)

### Keeping it steady

A model won't take the same path twice, and sampling can't be pinned on current models. The tests are built so that the path doesn't matter and the outcome does:

- **Fixed world.** Seeded data with relative dates, clock-driven cards and nudges off, one fresh app per run.
- **Outcomes, not steps.** Checks look at what was saved and what's on screen, never at how it got there.
- **Budget.** 25 tool calls (30 for the weekly review). At the limit, tools reply "call finish now"; a hard stop sits a few turns later.
- **Retries are visible.** In CI a failed intent runs once more. A pass on the retry shows as *flaky* in the report and on the dashboard, never as a clean pass. `INTENT_REPEAT=10` measures a pass rate when you want one.
- **Refusals don't fail a run.** Requests carry `fallbacks: "default"`, so a policy decline is retried on a fallback model in the same call.
- **Context stays small.** Every snapshot is the whole window, so old tool results are cleared server-side once a run passes 40k input tokens (keeping the last four), and the system prompt is cached.

### Why the Messages API, not a hosted agent

The tools have to run where the app runs: Electron in the CI runner (or on your PC), the MCP server beside it over stdio. So the harness owns the loop, using the SDK's tool runner and its `mcpTools` helper to pass the MCP server's tools straight through. That also gives a test what it needs: a per-run step budget, every tool call recorded, the verdict captured from a strict `finish` tool, and nothing kept after the run. A hosted agent (Managed Agents) would have to call back into the runner for every click, and adds session runtime cost and stored history for no gain here.

## Cost

Each run's tokens and estimated cost are in its transcript and on the dashboard. As a rough guide (an estimate until the first nightly runs report real numbers), an intent should take 8 to 20 tool calls, and the five together a dollar or two per night on the default model. Use `INTENT_MODEL=claude-sonnet-5-5` to halve that, or `-g` to run one.

## Adding an intent

1. **Write the goal the way the person would say it.** No app words they wouldn't use, no hint of where things are. "Put it on my list", not "type it in the New item box".
2. **Seed the world** with `seed: (s) => { ... }`, as in the scripted specs. Keep it small: only what the goal needs, plus a couple of bystanders so it has to pick the right one.
3. **Write the outcomes as sentences**, each with a check on the `World`: `w.item(...)`, `w.sectionOf(...)`, `w.workedOnToday(...)`, `w.sessionsOn(...)`, `w.loggedToday(/squat/i)`, `w.selectedTab()`, or the raw `w.data` (the same tables as Export backup) and `w.screen`. Return `true`, or a string saying what you found instead. Include "nothing else changed" checks where a sloppy path would do extra (a duplicate, a second focus project).
4. **Add a reference path** to [`reference-paths.ts`](reference-paths.ts) and run `npm run test:intents -- harness`. It must pass, and the untouched-app check must fail.
5. **Run it for real a few times** (`INTENT_REPEAT=5 npm run test:intents -- -g <id>`) and read the transcripts. If it fails, decide whether the goal was unclear or the app was.

## Limits

- **Only what's inside the windows.** Global shortcuts (quick capture's `Ctrl+Shift+Space`), the tray menu and Windows notifications are outside the page, so CDP can't reach them. In-window keys like `Ctrl+D` work.
- **Linux in CI.** The flows aren't platform code, and it matches the mutation runs. The scripted suite still runs on Windows for every PR.
- **Not on pull requests.** Too slow and it costs money. Dispatch [the workflow](../../.github/workflows/intents.yml) on a branch when a PR changes a core flow.
