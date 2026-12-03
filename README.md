# Nudge test health

Written by the [Health workflow](https://github.com/WRTHY/desktop-task-tracker/actions/workflows/health.yml) after each CI or Mutation run on `main`. Don't edit by hand: [`scripts/health/record.mjs`](https://github.com/WRTHY/desktop-task-tracker/blob/main/scripts/health/record.mjs) on `main` rewrites it.

Last updated 2026-12-03 05:21 UTC from [f905387](https://github.com/WRTHY/desktop-task-tracker/commit/f9053875880f438a83d9452ef3d738d9fb951157) ([run](https://github.com/WRTHY/desktop-task-tracker/actions/runs/47040553849)).

| | Now | What it means |
|---|---|---|
| Unit tests | 148 / 148 passing | Logic in isolation: scoring, rhythm, the data layer, the AI client |
| Unit line coverage | 94% (branches 83.6%) | Lines covered in the modules the unit tests load (UI glue is left to e2e) |
| E2E tests | 145 / 145 passing | Playwright driving the real Electron app on Windows |
| E2E flaky | 1 in the last run | Failed, then passed on the retry. Should be 0 |
| E2E duration | 4.5 min | Whole suite, 2 workers |

## Trends

```mermaid
xychart-beta
    title "Tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03"]
    y-axis 0 --> 167
    line [122, 127, 127, 127, 131, 135, 140, 142, 145, 145]
```


```mermaid
xychart-beta
    title "Unit tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03"]
    y-axis 0 --> 171
    line [130, 132, 132, 132, 134, 135, 143, 143, 148, 148]
```


```mermaid
xychart-beta
    title "Unit line coverage (%)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03"]
    y-axis 0 --> 100
    line [97.6, 97.6, 97.6, 97.6, 94.1, 94.1, 94.2, 94.2, 94, 94]
```


```mermaid
xychart-beta
    title "E2E suite duration (minutes)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03"]
    y-axis 0 --> 6
    line [3.8, 3.8, 2.9, 3.9, 3.2, 2.4, 3.4, 4.2, 3.5, 4.5]
```


```mermaid
xychart-beta
    title "Flaky e2e tests per run"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03"]
    y-axis 0 --> 2
    bar [0, 0, 0, 0, 0, 1, 0, 0, 0, 1]
```


_Mutation score: the chart starts after two runs._


_Intents achieved: the chart starts after two runs._


## Slowest e2e tests (last run)

| Test | Seconds |
|---|---|
| momentum.spec.ts › evening check-in (Anthropic API mocked) › says one line as the session starts and one as it ends, with a step for next time | 18.9 |
| quick-log.spec.ts › quick logging from the add box › a lift logs too; anything that is not a measurement stays a task | 8.9 |
| quick-log.spec.ts › the three big lifts › bench, deadlift and squat log before they are set up, in a Lifts group | 8.1 |
| drag-drop.spec.ts › drag and drop › reorders rows inside a section, and the order sticks | 7.4 |
| setup.spec.ts › first-run setup › takes a fresh install from empty to projects with a focus | 6.6 |

## Flaky in the last run

- momentum.spec.ts › evening check-in (Anthropic API mocked) › says one line as the session starts and one as it ends, with a step for next time

The raw numbers are in [`history.json`](history.json); badge data is in [`badges/`](badges).
