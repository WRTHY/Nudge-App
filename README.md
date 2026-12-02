# Nudge test health

Written by the [Health workflow](https://github.com/WRTHY/desktop-task-tracker/actions/workflows/health.yml) after each CI or Mutation run on `main`. Don't edit by hand: [`scripts/health/record.mjs`](https://github.com/WRTHY/desktop-task-tracker/blob/main/scripts/health/record.mjs) on `main` rewrites it.

Last updated 2026-12-02 21:28 UTC from [8694e8b](https://github.com/WRTHY/desktop-task-tracker/commit/8694e8b7fd3fb052cf760bd1098e6a6445fa7225) ([run](https://github.com/WRTHY/desktop-task-tracker/actions/runs/46972845734)).

| | Now | What it means |
|---|---|---|
| Unit tests | 132 / 132 passing | Logic in isolation: scoring, rhythm, the data layer, the AI client |
| Unit line coverage | 97.6% (branches 82.9%) | Lines covered in the modules the unit tests load (UI glue is left to e2e) |
| E2E tests | 127 / 127 passing | Playwright driving the real Electron app on Windows |
| E2E flaky | 0 in the last run | Failed, then passed on the retry. Should be 0 |
| E2E duration | 3.8 min | Whole suite, 2 workers |

## Trends

```mermaid
xychart-beta
    title "Tests"
    x-axis ["12-02", "12-02"]
    y-axis 0 --> 147
    line [122, 127]
```


```mermaid
xychart-beta
    title "Unit tests"
    x-axis ["12-02", "12-02"]
    y-axis 0 --> 152
    line [130, 132]
```


```mermaid
xychart-beta
    title "Unit line coverage (%)"
    x-axis ["12-02", "12-02"]
    y-axis 0 --> 100
    line [97.6, 97.6]
```


```mermaid
xychart-beta
    title "E2E suite duration (minutes)"
    x-axis ["12-02", "12-02"]
    y-axis 0 --> 5
    line [3.8, 3.8]
```


```mermaid
xychart-beta
    title "Flaky e2e tests per run"
    x-axis ["12-02", "12-02"]
    y-axis 0 --> 1
    bar [0, 0]
```


_Mutation score: the chart starts after two runs._


## Slowest e2e tests (last run)

| Test | Seconds |
|---|---|
| drag-drop.spec.ts › drag and drop › reorders rows inside a section, and the order sticks | 6.8 |
| capture.spec.ts › quick capture › Esc, or Enter on an empty box, closes it without saving | 6.5 |
| settings.spec.ts › settings › Today extras › the energy check and time guesses are off until switched on, and stay on after a restart | 6.5 |
| momentum.spec.ts › themes › a 7-day streak unlocks Sunset; Ocean stays locked; the pick survives a restart | 6.1 |
| ai.spec.ts › AI breakdown (Anthropic API mocked) › with a key saved › breaks a project into a first move, and Use saves it as the first step | 6 |

The raw numbers are in [`history.json`](history.json); badge data is in [`badges/`](badges).
