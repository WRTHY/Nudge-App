# Nudge test health

Written by the [Health workflow](https://github.com/WRTHY/Nudge-App/actions/workflows/health.yml) after each CI or Mutation run on `main`. Don't edit by hand: [`scripts/health/record.mjs`](https://github.com/WRTHY/Nudge-App/blob/main/scripts/health/record.mjs) on `main` rewrites it.

Last updated 2026-12-31 18:21 UTC from [7b3688f](https://github.com/WRTHY/Nudge-App/commit/7b3688f3b0b1786c685730d0500a72fc41c19294) ([run](https://github.com/WRTHY/Nudge-App/actions/runs/53015854075)).

| | Now | What it means |
|---|---|---|
| Unit tests | 282 / 282 passing | Logic in isolation: scoring, rhythm, the data layer, the AI client |
| Unit line coverage | 84.8% (branches 85.9%) | Lines covered in the modules the unit tests load (UI glue is left to e2e) |
| E2E tests | 188 / 188 passing | Playwright driving the real Electron app on Windows |
| E2E flaky | 1 in the last run | Failed, then passed on the retry. Should be 0 |
| E2E duration | 7.7 min | Whole suite, 2 workers |
| Intents | off | Needs an `ANTHROPIC_API_KEY` repository secret, so for now only the harness self-tests run ([how](https://github.com/WRTHY/Nudge-App/blob/main/e2e/intents/README.md)) |
| Intent harness self-tests | 29 / 29 passing | The intent harness and each intent's checks, with a scripted stand-in for Claude. No key needed |
| Mutation score, unit + e2e | 68.8% | Share of deliberate bugs that some test catches, unit or e2e: the rest could ship unnoticed ([how](https://github.com/WRTHY/Nudge-App/blob/main/e2e/mutation/README.md#test-layers)) |
| E2E mutation score | 45.9% | Share of deliberate bugs the e2e specs alone catch ([how](https://github.com/WRTHY/Nudge-App/blob/main/e2e/mutation/README.md)) |

## Trends

```mermaid
xychart-beta
    title "Tests"
    x-axis ["12-03", "12-04", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-08", "12-08", "12-08", "12-09", "12-09", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-11", "12-11", "12-11", "12-11", "12-17", "12-17"]
    y-axis 0 --> 217
    line [160, 166, 172, 176, 180, 185, 185, 185, 185, 185, 177, 178, 178, 178, 178, 179, 179, 179, 182, 182, 182, 182, 182, 182, 184, 187, 187, 188, 188, 188]
```


```mermaid
xychart-beta
    title "Unit tests"
    x-axis ["12-03", "12-04", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-08", "12-08", "12-08", "12-09", "12-09", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-11", "12-11", "12-11", "12-11", "12-17", "12-17"]
    y-axis 0 --> 328
    line [190, 199, 204, 213, 216, 219, 217, 219, 219, 220, 227, 233, 233, 239, 239, 243, 243, 243, 254, 254, 254, 254, 256, 256, 260, 268, 268, 285, 282, 282]
```


```mermaid
xychart-beta
    title "Unit line coverage (%)"
    x-axis ["12-03", "12-04", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-08", "12-08", "12-08", "12-09", "12-09", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-11", "12-11", "12-11", "12-11", "12-17", "12-17"]
    y-axis 0 --> 100
    line [91.5, 89, 89.3, 89.2, 89.3, 86.7, 87.9, 86.7, 87, 87, 87.2, 87.6, 87.6, 87.6, 87.6, 84.3, 84.3, 84.3, 84.9, 84.9, 84.9, 84.9, 84.9, 84.9, 84.9, 84.9, 84.9, 84.9, 84.8, 84.8]
```


```mermaid
xychart-beta
    title "E2E suite duration (minutes)"
    x-axis ["12-03", "12-04", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-08", "12-08", "12-08", "12-09", "12-09", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-11", "12-11", "12-11", "12-11", "12-17", "12-17"]
    y-axis 0 --> 9
    line [4.4, 4.7, 3.2, 5.3, 4.2, 3.3, 4.2, 5.1, 4.3, 5.5, 5, 4, 5.2, 5.2, 4.8, 5.4, 5.2, 5.2, 5.5, 3.4, 5.8, 5, 4.2, 4.2, 5.5, 4.5, 3.7, 5.3, 5.5, 7.7]
```


```mermaid
xychart-beta
    title "Flaky e2e tests per run"
    x-axis ["12-03", "12-04", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-08", "12-08", "12-08", "12-09", "12-09", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-10", "12-11", "12-11", "12-11", "12-11", "12-17", "12-17"]
    y-axis 0 --> 3
    bar [0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 2, 0, 1, 0, 1, 0, 1, 2, 0, 0, 1, 1]
```


```mermaid
xychart-beta
    title "Mutation score (%)"
    x-axis ["12-04", "12-04", "12-05", "12-06", "12-08", "12-08", "12-09", "12-11", "12-12", "12-13", "12-14", "12-15", "12-16", "12-16", "12-17", "12-18", "12-19", "12-20", "12-21", "12-22", "12-23", "12-24", "12-25", "12-26", "12-27", "12-28", "12-29", "12-30", "12-31"]
    y-axis 0 --> 100
    line [41.8, 41.8, 41.5, 41.6, 40.9, 39, 39, 39, 42.3, 44.1, 46, 45.9, 45.7, 45.5, 45.6, 45.9, 45.9, 46, 46, 46, 45.9, 45.9, 45.9, 45.9, 46, 46, 45.9, 45.9, 45.9]
    line [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 69.1, 69.2, 69.1, 69, 69, 68.8, 68.8, 68.9, 68.8, 68.8, 68.8, 68.8, 68.8, 68.8, 68.8, 68.8, 68.8, 68.8, 68.8]
```

First line: e2e specs alone. Second line: caught by unit or e2e tests (0 before it was measured).


```mermaid
xychart-beta
    title "Intents achieved"
    x-axis ["12-04", "12-04", "12-05", "12-06", "12-08", "12-08", "12-10", "12-11", "12-12", "12-13", "12-14", "12-15", "12-16", "12-16", "12-17", "12-18", "12-19", "12-20", "12-21", "12-22", "12-23", "12-24", "12-25", "12-26", "12-27", "12-28", "12-29", "12-30", "12-31"]
    y-axis 0 --> 1
    line [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    line [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
```

First line: achieved. Second line: intents.


## Mutation score by area

Each target pairs app modules with the specs meant to cover them. *Not reached* means no test in those specs runs that code at all. *Unit + e2e* counts a mutant as caught when the unit tests or the specs kill it.

| Area | E2E score | Caught | Missed | Not reached | Unit + e2e | Last run |
|---|---|---|---|---|---|---|
| breakdown | 57.4% | 31 | 18 | 5 | 87% | 2026-12-31 |
| horizon | 54.8% | 472 | 302 | 88 | 74.8% | 2026-12-31 |
| life | 34.3% | 238 | 327 | 129 | 46.3% | 2026-12-31 |
| momentum | 47% | 362 | 255 | 154 | 60.3% | 2026-12-31 |
| quick-add | 27% | 107 | 180 | 109 | 69.9% | 2026-12-31 |
| rhythm | 46.3% | 395 | 322 | 137 | 71.1% | 2026-12-30 |
| streaks | 62.4% | 262 | 142 | 16 | 88.8% | 2026-12-31 |
| time-bar | 52.9% | 45 | 39 | 1 | 87.1% | 2026-12-31 |
| up-next | 34.1% | 134 | 230 | 29 | 76.1% | 2026-12-31 |
| windows | 59.2% | 151 | 92 | 12 | 72.2% | 2026-12-31 |

## Slowest e2e tests (last run)

| Test | Seconds |
|---|---|
| momentum.spec.ts › themes › a 7-day streak unlocks Sunset; Ocean stays locked; the pick survives a restart | 90.2 |
| momentum.spec.ts › music for dull tasks › a saved playlist opens when a project marked for music starts | 70.5 |
| momentum.spec.ts › steps on a routine › tick, star, add and remove steps, with a count, a burst and Undo | 56.7 |
| momentum.spec.ts › celebrations and badges › a new badge is announced once, and ticking something gives a short burst | 55.6 |
| momentum.spec.ts › evening check-in (Anthropic API mocked) › says one line as the session starts and one as it ends, with a step for next time | 48.9 |

## Flaky in the last run

- momentum.spec.ts › themes › a 7-day streak unlocks Sunset; Ocean stays locked; the pick survives a restart

The raw numbers are in [`history.json`](history.json); badge data is in [`badges/`](badges).
