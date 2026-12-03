# Nudge test health

Written by the [Health workflow](https://github.com/WRTHY/desktop-task-tracker/actions/workflows/health.yml) after each CI or Mutation run on `main`. Don't edit by hand: [`scripts/health/record.mjs`](https://github.com/WRTHY/desktop-task-tracker/blob/main/scripts/health/record.mjs) on `main` rewrites it.

Last updated 2026-12-03 06:48 UTC from [3ea74ae](https://github.com/WRTHY/desktop-task-tracker/commit/3ea74ae3d20f36b21a931d9437aba68e1b7834ed) ([run](https://github.com/WRTHY/desktop-task-tracker/actions/runs/47051777663)).

| | Now | What it means |
|---|---|---|
| Unit tests | 150 / 150 passing | Logic in isolation: scoring, rhythm, the data layer, the AI client |
| Unit line coverage | 94% (branches 83.7%) | Lines covered in the modules the unit tests load (UI glue is left to e2e) |
| E2E tests | 147 / 147 passing | Playwright driving the real Electron app on Windows |
| E2E flaky | 1 in the last run | Failed, then passed on the retry. Should be 0 |
| E2E duration | 2.5 min | Whole suite, 2 workers |

## Trends

```mermaid
xychart-beta
    title "Tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 170
    line [122, 127, 127, 127, 131, 135, 140, 142, 145, 145, 145, 147, 147]
```


```mermaid
xychart-beta
    title "Unit tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 173
    line [130, 132, 132, 132, 134, 135, 143, 143, 148, 148, 148, 150, 150]
```


```mermaid
xychart-beta
    title "Unit line coverage (%)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 100
    line [97.6, 97.6, 97.6, 97.6, 94.1, 94.1, 94.2, 94.2, 94, 94, 94, 94, 94]
```


```mermaid
xychart-beta
    title "E2E suite duration (minutes)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 6
    line [3.8, 3.8, 2.9, 3.9, 3.2, 2.4, 3.4, 4.2, 3.5, 4.5, 2.7, 4.5, 2.5]
```


```mermaid
xychart-beta
    title "Flaky e2e tests per run"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 2
    bar [0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1]
```


_Mutation score: the chart starts after two runs._


_Intents achieved: the chart starts after two runs._


## Slowest e2e tests (last run)

| Test | Seconds |
|---|---|
| rhythm.spec.ts › wind-down › shows what moved, saves a journal line and tomorrow's first step | 11.6 |
| drag-drop.spec.ts › drag and drop › reorders rows inside a section, and the order sticks | 3.8 |
| horizon.spec.ts › life goals › a project goal follows its steps | 3.8 |
| capture.spec.ts › quick capture › the box trims what you type and closes itself after saving | 3.3 |
| settings.spec.ts › settings › Today extras › the energy check and time guesses are off until switched on, and stay on after a restart | 3.3 |

## Flaky in the last run

- rhythm.spec.ts › wind-down › shows what moved, saves a journal line and tomorrow's first step

The raw numbers are in [`history.json`](history.json); badge data is in [`badges/`](badges).
