# Nudge test health

Written by the [Health workflow](https://github.com/WRTHY/desktop-task-tracker/actions/workflows/health.yml) after each CI or Mutation run on `main`. Don't edit by hand: [`scripts/health/record.mjs`](https://github.com/WRTHY/desktop-task-tracker/blob/main/scripts/health/record.mjs) on `main` rewrites it.

Last updated 2026-12-02 23:38 UTC from [53a0d7a](https://github.com/WRTHY/desktop-task-tracker/commit/53a0d7ad36ae1e2c5608daab532c44a99590631c) ([run](https://github.com/WRTHY/desktop-task-tracker/actions/runs/46995143045)).

| | Now | What it means |
|---|---|---|
| Unit tests | 143 / 143 passing | Logic in isolation: scoring, rhythm, the data layer, the AI client |
| Unit line coverage | 94.2% (branches 82.9%) | Lines covered in the modules the unit tests load (UI glue is left to e2e) |
| E2E tests | 140 / 140 passing | Playwright driving the real Electron app on Windows |
| E2E flaky | 0 in the last run | Failed, then passed on the retry. Should be 0 |
| E2E duration | 3.4 min | Whole suite, 2 workers |

## Trends

```mermaid
xychart-beta
    title "Tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 161
    line [122, 127, 127, 127, 131, 135, 140]
```


```mermaid
xychart-beta
    title "Unit tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 165
    line [130, 132, 132, 132, 134, 135, 143]
```


```mermaid
xychart-beta
    title "Unit line coverage (%)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 100
    line [97.6, 97.6, 97.6, 97.6, 94.1, 94.1, 94.2]
```


```mermaid
xychart-beta
    title "E2E suite duration (minutes)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 5
    line [3.8, 3.8, 2.9, 3.9, 3.2, 2.4, 3.4]
```


```mermaid
xychart-beta
    title "Flaky e2e tests per run"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 2
    bar [0, 0, 0, 0, 0, 1, 0]
```


_Mutation score: the chart starts after two runs._


## Slowest e2e tests (last run)

| Test | Seconds |
|---|---|
| ai.spec.ts › AI breakdown (Anthropic API mocked) › with a key saved › breaks a project into a first move, and Use saves it as the first step | 5.5 |
| drag-drop.spec.ts › drag and drop › reorders rows inside a section, and the order sticks | 5.3 |
| horizon.spec.ts › life goals › a project goal follows its steps | 5.1 |
| ai.spec.ts › AI breakdown (Anthropic API mocked) › with a key saved › the key can be removed again | 5 |
| rhythm.spec.ts › rewards › the reward menu can be edited and keeps after a restart | 5 |

The raw numbers are in [`history.json`](history.json); badge data is in [`badges/`](badges).
