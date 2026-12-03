# Nudge test health

Written by the [Health workflow](https://github.com/WRTHY/desktop-task-tracker/actions/workflows/health.yml) after each CI or Mutation run on `main`. Don't edit by hand: [`scripts/health/record.mjs`](https://github.com/WRTHY/desktop-task-tracker/blob/main/scripts/health/record.mjs) on `main` rewrites it.

Last updated 2026-12-03 05:19 UTC from [0114bef](https://github.com/WRTHY/desktop-task-tracker/commit/0114bef9ad80f18fdb05e445b0cfe2ad5b57d494) ([run](https://github.com/WRTHY/desktop-task-tracker/actions/runs/47040580911)).

| | Now | What it means |
|---|---|---|
| Unit tests | 148 / 148 passing | Logic in isolation: scoring, rhythm, the data layer, the AI client |
| Unit line coverage | 94% (branches 83.6%) | Lines covered in the modules the unit tests load (UI glue is left to e2e) |
| E2E tests | 145 / 145 passing | Playwright driving the real Electron app on Windows |
| E2E flaky | 0 in the last run | Failed, then passed on the retry. Should be 0 |
| E2E duration | 3.5 min | Whole suite, 2 workers |

## Trends

```mermaid
xychart-beta
    title "Tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03"]
    y-axis 0 --> 167
    line [122, 127, 127, 127, 131, 135, 140, 142, 145]
```


```mermaid
xychart-beta
    title "Unit tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03"]
    y-axis 0 --> 171
    line [130, 132, 132, 132, 134, 135, 143, 143, 148]
```


```mermaid
xychart-beta
    title "Unit line coverage (%)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03"]
    y-axis 0 --> 100
    line [97.6, 97.6, 97.6, 97.6, 94.1, 94.1, 94.2, 94.2, 94]
```


```mermaid
xychart-beta
    title "E2E suite duration (minutes)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03"]
    y-axis 0 --> 5
    line [3.8, 3.8, 2.9, 3.9, 3.2, 2.4, 3.4, 4.2, 3.5]
```


```mermaid
xychart-beta
    title "Flaky e2e tests per run"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03"]
    y-axis 0 --> 2
    bar [0, 0, 0, 0, 0, 1, 0, 0, 0]
```


_Mutation score: the chart starts after two runs._


_Intents achieved: the chart starts after two runs._


## Slowest e2e tests (last run)

| Test | Seconds |
|---|---|
| horizon.spec.ts › life goals › a project goal follows its steps | 5.8 |
| capture.spec.ts › quick capture › the box trims what you type and closes itself after saving | 5.4 |
| drag-drop.spec.ts › drag and drop › reorders rows inside a section, and the order sticks | 5.3 |
| drag-drop.spec.ts › drag and drop › moves a row to another section, with undo | 5.1 |
| work.spec.ts › Start opens the work › a file that no longer exists does not open anything | 5.1 |

The raw numbers are in [`history.json`](history.json); badge data is in [`badges/`](badges).
