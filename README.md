# Nudge test health

Written by the [Health workflow](https://github.com/WRTHY/Nudge-App/actions/workflows/health.yml) after each CI or Mutation run on `main`. Don't edit by hand: [`scripts/health/record.mjs`](https://github.com/WRTHY/Nudge-App/blob/main/scripts/health/record.mjs) on `main` rewrites it.

Last updated 2026-12-11 19:25 UTC from [d0e5934](https://github.com/WRTHY/Nudge-App/commit/d0e59348af51cb83d2aa1fff153f356984446c65) ([run](https://github.com/WRTHY/Nudge-App/actions/runs/48856056956)).

| | Now | What it means |
|---|---|---|
| Unit tests | 268 / 268 passing | Logic in isolation: scoring, rhythm, the data layer, the AI client |
| Unit line coverage | 84.9% (branches 86.4%) | Lines covered in the modules the unit tests load (UI glue is left to e2e) |
| E2E tests | 187 / 187 passing | Playwright driving the real Electron app on Windows |
| E2E flaky | 2 in the last run | Failed, then passed on the retry. Should be 0 |
| E2E duration | 4.5 min | Whole suite, 2 workers |
| Intents | off | Needs an `ANTHROPIC_API_KEY` repository secret, so for now only the harness self-tests run ([how](https://github.com/WRTHY/Nudge-App/blob/main/e2e/intents/README.md)) |
| Intent harness self-tests | 29 / 29 passing | The intent harness and each intent's checks, with a scripted stand-in for Claude. No key needed |
| E2E mutation score | 39% | Share of deliberate bugs the e2e specs alone catch ([how](https://github.com/WRTHY/Nudge-App/blob/main/e2e/mutation/README.md)) |

## Trends

```mermaid
xychart-beta
    title "Tests"
    x-axis ["12-03", "12-03", "12-03", "12-03", "12-03", "12-04", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-08", "12-08", "12-08", "12-09", "12-09", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-11", "12-11"]
    y-axis 0 --> 216
    line [148, 150, 150, 157, 160, 166, 172, 176, 180, 185, 185, 185, 185, 185, 177, 178, 178, 178, 178, 179, 179, 179, 182, 182, 182, 182, 182, 182, 184, 187]
```


```mermaid
xychart-beta
    title "Unit tests"
    x-axis ["12-03", "12-03", "12-03", "12-03", "12-03", "12-04", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-08", "12-08", "12-08", "12-09", "12-09", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-11", "12-11"]
    y-axis 0 --> 309
    line [168, 170, 170, 188, 190, 199, 204, 213, 216, 219, 217, 219, 219, 220, 227, 233, 233, 239, 239, 243, 243, 243, 254, 254, 254, 254, 256, 256, 260, 268]
```


```mermaid
xychart-beta
    title "Unit line coverage (%)"
    x-axis ["12-03", "12-03", "12-03", "12-03", "12-03", "12-04", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-08", "12-08", "12-08", "12-09", "12-09", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-11", "12-11"]
    y-axis 0 --> 100
    line [94.4, 94.4, 94.4, 91.4, 91.5, 89, 89.3, 89.2, 89.3, 86.7, 87.9, 86.7, 87, 87, 87.2, 87.6, 87.6, 87.6, 87.6, 84.3, 84.3, 84.3, 84.9, 84.9, 84.9, 84.9, 84.9, 84.9, 84.9, 84.9]
```


```mermaid
xychart-beta
    title "E2E suite duration (minutes)"
    x-axis ["12-03", "12-03", "12-03", "12-03", "12-03", "12-04", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-08", "12-08", "12-08", "12-09", "12-09", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-11", "12-11"]
    y-axis 0 --> 7
    line [4, 4.2, 2.8, 4.1, 4.4, 4.7, 3.2, 5.3, 4.2, 3.3, 4.2, 5.1, 4.3, 5.5, 5, 4, 5.2, 5.2, 4.8, 5.4, 5.2, 5.2, 5.5, 3.4, 5.8, 5, 4.2, 4.2, 5.5, 4.5]
```


```mermaid
xychart-beta
    title "Flaky e2e tests per run"
    x-axis ["12-03", "12-03", "12-03", "12-03", "12-03", "12-04", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-08", "12-08", "12-08", "12-09", "12-09", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-11", "12-11"]
    y-axis 0 --> 3
    bar [0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 2, 0, 1, 0, 1, 0, 1, 2]
```


```mermaid
xychart-beta
    title "E2E mutation score (%)"
    x-axis ["12-04", "12-04", "12-05", "12-06", "12-08", "12-08", "12-09", "12-11"]
    y-axis 0 --> 100
    line [41.8, 41.8, 41.5, 41.6, 40.9, 39, 39, 39]
```


```mermaid
xychart-beta
    title "Intents achieved"
    x-axis ["12-04", "12-04", "12-05", "12-06", "12-08", "12-08", "12-10", "12-11"]
    y-axis 0 --> 1
    line [0, 0, 0, 0, 0, 0, 0, 0]
    line [0, 0, 0, 0, 0, 0, 0, 0]
```

First line: achieved. Second line: intents.


## Mutation score by area

Each target pairs app modules with the specs meant to cover them. *Not reached* means no test in those specs runs that code at all. *Unit + e2e* counts a mutant as caught when the unit tests or the specs kill it.

| Area | E2E score | Caught | Missed | Not reached | Unit + e2e | Last run |
|---|---|---|---|---|---|---|
| breakdown | 57.4% | 31 | 18 | 5 | – | 2026-12-11 |
| horizon | 46.8% | 403 | 323 | 136 | – | 2026-12-11 |
| life | 32.3% | 224 | 264 | 206 | – | 2026-12-09 |
| momentum | 32% | 272 | 310 | 268 | – | 2026-12-11 |
| quick-add | 26.3% | 103 | 167 | 122 | – | 2026-12-11 |
| rhythm | 39.1% | 368 | 353 | 221 | – | 2026-12-11 |
| streaks | 56.2% | 236 | 160 | 24 | – | 2026-12-11 |
| time-bar | 52.9% | 45 | 39 | 1 | – | 2026-12-11 |
| up-next | 25.7% | 101 | 226 | 66 | – | 2026-12-11 |
| windows | 62.9% | 127 | 60 | 15 | – | 2026-12-11 |

## Slowest e2e tests (last run)

| Test | Seconds |
|---|---|
| momentum.spec.ts › steps on a routine › tick, star, add and remove steps, with a count, a burst and Undo | 15.8 |
| rhythm.spec.ts › wind-down › shows what moved, saves a journal line and tomorrow's first step | 12.5 |
| sync.spec.ts › sync between PCs › a second PC picks the shared folder, gets the first PC's projects, and edits flow back | 8.1 |
| states.spec.ts › project states › Undo after finishing puts the handle back where it was | 7.8 |
| states.spec.ts › project states › a finished project folds into Done, can be undone and reopened | 6.2 |

## Flaky in the last run

- momentum.spec.ts › steps on a routine › tick, star, add and remove steps, with a count, a burst and Undo
- rhythm.spec.ts › wind-down › shows what moved, saves a journal line and tomorrow's first step

The raw numbers are in [`history.json`](history.json); badge data is in [`badges/`](badges).
