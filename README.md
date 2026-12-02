# Nudge test health

Written by the [Health workflow](https://github.com/WRTHY/desktop-task-tracker/actions/workflows/health.yml) after each CI or Mutation run on `main`. Don't edit by hand: [`scripts/health/record.mjs`](https://github.com/WRTHY/desktop-task-tracker/blob/main/scripts/health/record.mjs) on `main` rewrites it.

Last updated 2026-12-02 22:44 UTC from [985872a](https://github.com/WRTHY/desktop-task-tracker/commit/985872addf9d8f3d16f547e451c09bfa11f60b00) ([run](https://github.com/WRTHY/desktop-task-tracker/actions/runs/46986587279)).

| | Now | What it means |
|---|---|---|
| Unit tests | 135 / 135 passing | Logic in isolation: scoring, rhythm, the data layer, the AI client |
| Unit line coverage | 94.1% (branches 83.1%) | Lines covered in the modules the unit tests load (UI glue is left to e2e) |
| E2E tests | 135 / 135 passing | Playwright driving the real Electron app on Windows |
| E2E flaky | 1 in the last run | Failed, then passed on the retry. Should be 0 |
| E2E duration | 2.4 min | Whole suite, 2 workers |

## Trends

```mermaid
xychart-beta
    title "Tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 156
    line [122, 127, 127, 127, 131, 135]
```


```mermaid
xychart-beta
    title "Unit tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 156
    line [130, 132, 132, 132, 134, 135]
```


```mermaid
xychart-beta
    title "Unit line coverage (%)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 100
    line [97.6, 97.6, 97.6, 97.6, 94.1, 94.1]
```


```mermaid
xychart-beta
    title "E2E suite duration (minutes)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 5
    line [3.8, 3.8, 2.9, 3.9, 3.2, 2.4]
```


```mermaid
xychart-beta
    title "Flaky e2e tests per run"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 2
    bar [0, 0, 0, 0, 0, 1]
```


_Mutation score: the chart starts after two runs._


## Slowest e2e tests (last run)

| Test | Seconds |
|---|---|
| drag-drop.spec.ts › drag and drop › moves a row to another section, with undo | 4.3 |
| drag-drop.spec.ts › drag and drop › reorders rows inside a section, and the order sticks | 3.9 |
| setup.spec.ts › first-run setup › takes a fresh install from empty to projects with a focus | 3.8 |
| ai.spec.ts › AI breakdown (Anthropic API mocked) › with a key saved › breaks a project into a first move, and Use saves it as the first step | 3.7 |
| rhythm.spec.ts › rewards › the reward menu can be edited and keeps after a restart | 3.7 |

## Flaky in the last run

- drag-drop.spec.ts › drag and drop › moves a row to another section, with undo

The raw numbers are in [`history.json`](history.json); badge data is in [`badges/`](badges).
