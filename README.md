# Nudge test health

Written by the [Health workflow](https://github.com/WRTHY/desktop-task-tracker/actions/workflows/health.yml) after each CI or Mutation run on `main`. Don't edit by hand: [`scripts/health/record.mjs`](https://github.com/WRTHY/desktop-task-tracker/blob/main/scripts/health/record.mjs) on `main` rewrites it.

Last updated 2026-12-02 21:46 UTC from [a2b87f5](https://github.com/WRTHY/desktop-task-tracker/commit/a2b87f58ae68f1a492001c7a0a50b047c161f896) ([run](https://github.com/WRTHY/desktop-task-tracker/actions/runs/46976208187)).

| | Now | What it means |
|---|---|---|
| Unit tests | 132 / 132 passing | Logic in isolation: scoring, rhythm, the data layer, the AI client |
| Unit line coverage | 97.6% (branches 82.9%) | Lines covered in the modules the unit tests load (UI glue is left to e2e) |
| E2E tests | 127 / 127 passing | Playwright driving the real Electron app on Windows |
| E2E flaky | 0 in the last run | Failed, then passed on the retry. Should be 0 |
| E2E duration | 3.9 min | Whole suite, 2 workers |

## Trends

```mermaid
xychart-beta
    title "Tests"
    x-axis ["12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 147
    line [122, 127, 127, 127]
```


```mermaid
xychart-beta
    title "Unit tests"
    x-axis ["12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 152
    line [130, 132, 132, 132]
```


```mermaid
xychart-beta
    title "Unit line coverage (%)"
    x-axis ["12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 100
    line [97.6, 97.6, 97.6, 97.6]
```


```mermaid
xychart-beta
    title "E2E suite duration (minutes)"
    x-axis ["12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 5
    line [3.8, 3.8, 2.9, 3.9]
```


```mermaid
xychart-beta
    title "Flaky e2e tests per run"
    x-axis ["12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 1
    bar [0, 0, 0, 0]
```


_Mutation score: the chart starts after two runs._


## Slowest e2e tests (last run)

| Test | Seconds |
|---|---|
| horizon.spec.ts › life goals › a project goal follows its steps | 9.3 |
| drag-drop.spec.ts › drag and drop › reorders rows inside a section, and the order sticks | 8.1 |
| horizon.spec.ts › year view › a day takes a log and the week's journal, which show on the grid | 7.5 |
| horizon.spec.ts › AI weekly review (Anthropic API mocked) › reads the week, talks it through and fills in the focus projects | 6.3 |
| up-next.spec.ts › Up next › the session length you pick is remembered after a restart | 6.1 |

The raw numbers are in [`history.json`](history.json); badge data is in [`badges/`](badges).
