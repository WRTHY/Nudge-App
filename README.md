# Nudge test health

Written by the [Health workflow](https://github.com/WRTHY/desktop-task-tracker/actions/workflows/health.yml) after each CI or Mutation run on `main`. Don't edit by hand: [`scripts/health/record.mjs`](https://github.com/WRTHY/desktop-task-tracker/blob/main/scripts/health/record.mjs) on `main` rewrites it.

Last updated 2026-12-08 16:58 UTC from [e3cb1a4](https://github.com/WRTHY/desktop-task-tracker/commit/e3cb1a4307b14cd8a4fdddac79a8f5371ef8646f) ([run](https://github.com/WRTHY/desktop-task-tracker/actions/runs/48110199974)).

| | Now | What it means |
|---|---|---|
| Unit tests | 220 / 220 passing | Logic in isolation: scoring, rhythm, the data layer, the AI client |
| Unit line coverage | 87% (branches 85.5%) | Lines covered in the modules the unit tests load (UI glue is left to e2e) |
| E2E tests | 185 / 185 passing | Playwright driving the real Electron app on Windows |
| E2E flaky | 0 in the last run | Failed, then passed on the retry. Should be 0 |
| E2E duration | 5.5 min | Whole suite, 2 workers |
| Intents | off | Needs an `ANTHROPIC_API_KEY` repository secret, so for now only the harness self-tests run ([how](https://github.com/WRTHY/desktop-task-tracker/blob/main/e2e/intents/README.md)) |
| Intent harness self-tests | 19 / 20 passing | The intent harness and each intent's checks, with a scripted stand-in for Claude. No key needed |
| E2E mutation score | 40.9% | Share of deliberate bugs the e2e specs catch ([how](https://github.com/WRTHY/desktop-task-tracker/blob/main/e2e/mutation/README.md)) |

## Trends

```mermaid
xychart-beta
    title "Tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-04", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-08"]
    y-axis 0 --> 213
    line [122, 127, 127, 127, 131, 135, 140, 142, 145, 145, 145, 147, 147, 148, 150, 150, 157, 160, 166, 172, 176, 180, 185, 185, 185, 185, 185]
```


```mermaid
xychart-beta
    title "Unit tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-04", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-08"]
    y-axis 0 --> 253
    line [130, 132, 132, 132, 134, 135, 143, 143, 148, 148, 148, 150, 150, 168, 170, 170, 188, 190, 199, 204, 213, 216, 219, 217, 219, 219, 220]
```


```mermaid
xychart-beta
    title "Unit line coverage (%)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-04", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-08"]
    y-axis 0 --> 100
    line [97.6, 97.6, 97.6, 97.6, 94.1, 94.1, 94.2, 94.2, 94, 94, 94, 94, 94, 94.4, 94.4, 94.4, 91.4, 91.5, 89, 89.3, 89.2, 89.3, 86.7, 87.9, 86.7, 87, 87]
```


```mermaid
xychart-beta
    title "E2E suite duration (minutes)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-04", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-08"]
    y-axis 0 --> 7
    line [3.8, 3.8, 2.9, 3.9, 3.2, 2.4, 3.4, 4.2, 3.5, 4.5, 2.7, 4.5, 2.5, 4, 4.2, 2.8, 4.1, 4.4, 4.7, 3.2, 5.3, 4.2, 3.3, 4.2, 5.1, 4.3, 5.5]
```


```mermaid
xychart-beta
    title "Flaky e2e tests per run"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-04", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-07", "12-08"]
    y-axis 0 --> 2
    bar [0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0]
```


```mermaid
xychart-beta
    title "E2E mutation score (%)"
    x-axis ["12-04", "12-04", "12-05", "12-06", "12-08"]
    y-axis 0 --> 100
    line [41.8, 41.8, 41.5, 41.6, 40.9]
```


```mermaid
xychart-beta
    title "Intents achieved"
    x-axis ["12-04", "12-04", "12-05", "12-06", "12-08"]
    y-axis 0 --> 1
    line [0, 0, 0, 0, 0]
    line [0, 0, 0, 0, 0]
```

First line: achieved. Second line: intents.


## Mutation score by area

Each target pairs app modules with the specs meant to cover them. *Not reached* means no test in those specs runs that code at all.

| Area | Score | Caught | Missed | Not reached | Last run |
|---|---|---|---|---|---|
| breakdown | 60% | 30 | 15 | 5 | 2026-12-08 |
| horizon | 46.6% | 402 | 324 | 136 | 2026-12-08 |
| life | 32.6% | 227 | 264 | 206 | 2026-12-08 |
| momentum | 37.8% | 320 | 295 | 232 | 2026-12-08 |
| quick-add | 26.3% | 103 | 167 | 122 | 2026-12-08 |
| rhythm | 40.8% | 384 | 346 | 212 | 2026-12-08 |
| streaks | 54% | 224 | 170 | 21 | 2026-12-08 |
| time-bar | 52.9% | 45 | 39 | 1 | 2026-12-08 |
| up-next | 35.1% | 138 | 191 | 64 | 2026-12-08 |
| windows | 62.9% | 127 | 60 | 15 | 2026-12-08 |

## Slowest e2e tests (last run)

| Test | Seconds |
|---|---|
| sync.spec.ts › sync between PCs › a second PC picks the shared folder, gets the first PC's projects, and edits flow back | 9.3 |
| horizon.spec.ts › AI weekly review (Anthropic API mocked) › reads the week, talks it through and fills in the focus projects | 6.4 |
| layout.spec.ts › responsive layout › on a narrow window the gear stays in the header | 6 |
| rhythm.spec.ts › rewards › the reward menu can be edited and keeps after a restart | 6 |
| momentum.spec.ts › themes › a 7-day streak unlocks Sunset; Ocean stays locked; the pick survives a restart | 5.9 |

The raw numbers are in [`history.json`](history.json); badge data is in [`badges/`](badges).
