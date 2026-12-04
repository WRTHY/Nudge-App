# Nudge test health

Written by the [Health workflow](https://github.com/WRTHY/desktop-task-tracker/actions/workflows/health.yml) after each CI or Mutation run on `main`. Don't edit by hand: [`scripts/health/record.mjs`](https://github.com/WRTHY/desktop-task-tracker/blob/main/scripts/health/record.mjs) on `main` rewrites it.

Last updated 2026-12-04 17:37 UTC from [dde1cf1](https://github.com/WRTHY/desktop-task-tracker/commit/dde1cf1c346406553a36e92f6c072a2621b8be89) ([run](https://github.com/WRTHY/desktop-task-tracker/actions/runs/47388420349)).

| | Now | What it means |
|---|---|---|
| Unit tests | 190 / 190 passing | Logic in isolation: scoring, rhythm, the data layer, the AI client |
| Unit line coverage | 91.5% (branches 84.9%) | Lines covered in the modules the unit tests load (UI glue is left to e2e) |
| E2E tests | 160 / 160 passing | Playwright driving the real Electron app on Windows |
| E2E flaky | 0 in the last run | Failed, then passed on the retry. Should be 0 |
| E2E duration | 4.4 min | Whole suite, 2 workers |
| Intents | off | Needs an `ANTHROPIC_API_KEY` repository secret, so for now only the harness self-tests run ([how](https://github.com/WRTHY/desktop-task-tracker/blob/main/e2e/intents/README.md)) |
| Intent harness self-tests | 19 / 20 passing | The intent harness and each intent's checks, with a scripted stand-in for Claude. No key needed |
| E2E mutation score | 41.8% | Share of deliberate bugs the e2e specs catch ([how](https://github.com/WRTHY/desktop-task-tracker/blob/main/e2e/mutation/README.md)) |

## Trends

```mermaid
xychart-beta
    title "Tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 184
    line [122, 127, 127, 127, 131, 135, 140, 142, 145, 145, 145, 147, 147, 148, 150, 150, 157, 160]
```


```mermaid
xychart-beta
    title "Unit tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 219
    line [130, 132, 132, 132, 134, 135, 143, 143, 148, 148, 148, 150, 150, 168, 170, 170, 188, 190]
```


```mermaid
xychart-beta
    title "Unit line coverage (%)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 100
    line [97.6, 97.6, 97.6, 97.6, 94.1, 94.1, 94.2, 94.2, 94, 94, 94, 94, 94, 94.4, 94.4, 94.4, 91.4, 91.5]
```


```mermaid
xychart-beta
    title "E2E suite duration (minutes)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 6
    line [3.8, 3.8, 2.9, 3.9, 3.2, 2.4, 3.4, 4.2, 3.5, 4.5, 2.7, 4.5, 2.5, 4, 4.2, 2.8, 4.1, 4.4]
```


```mermaid
xychart-beta
    title "Flaky e2e tests per run"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 2
    bar [0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 0, 0, 0]
```


```mermaid
xychart-beta
    title "E2E mutation score (%)"
    x-axis ["12-04", "12-04"]
    y-axis 0 --> 100
    line [41.8, 41.8]
```


_Intents achieved: the chart starts after two runs._


## Mutation score by area

Each target pairs app modules with the specs meant to cover them. *Not reached* means no test in those specs runs that code at all.

| Area | Score | Caught | Missed | Not reached | Last run |
|---|---|---|---|---|---|
| horizon | 54.6% | 547 | 358 | 96 | 2026-12-04 |
| life | 32.6% | 227 | 264 | 206 | 2026-12-04 |
| momentum | 38.3% | 324 | 289 | 234 | 2026-12-04 |
| quick-add | 26.3% | 103 | 167 | 122 | 2026-12-04 |
| rhythm | 41.9% | 377 | 337 | 185 | 2026-12-04 |
| streaks | 45.1% | 175 | 189 | 24 | 2026-12-04 |
| up-next | 33.9% | 134 | 187 | 74 | 2026-12-04 |
| windows | 68% | 119 | 46 | 10 | 2026-12-04 |

## Slowest e2e tests (last run)

| Test | Seconds |
|---|---|
| sync.spec.ts › sync between PCs › a second PC picks the shared folder, gets the first PC's projects, and edits flow back | 8.3 |
| drag-drop.spec.ts › drag and drop › reorders rows inside a section, and the order sticks | 6.5 |
| rhythm.spec.ts › rewards › the reward menu can be edited and keeps after a restart | 6 |
| setup.spec.ts › first-run setup › takes a fresh install from empty to projects with a focus | 5.6 |
| horizon.spec.ts › year view › a day takes a log and the week's journal, which show on the grid | 5.2 |

The raw numbers are in [`history.json`](history.json); badge data is in [`badges/`](badges).
