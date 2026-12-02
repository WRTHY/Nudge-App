# Nudge test health

Written by the [Health workflow](https://github.com/WRTHY/desktop-task-tracker/actions/workflows/health.yml) after each CI or Mutation run on `main`. Don't edit by hand: [`scripts/health/record.mjs`](https://github.com/WRTHY/desktop-task-tracker/blob/main/scripts/health/record.mjs) on `main` rewrites it.

Last updated 2026-12-02 22:03 UTC from [fa8f138](https://github.com/WRTHY/desktop-task-tracker/commit/fa8f138fd7d07e25a44b6ef0c2db7f3352278d66) ([run](https://github.com/WRTHY/desktop-task-tracker/actions/runs/46979382030)).

| | Now | What it means |
|---|---|---|
| Unit tests | 134 / 134 passing | Logic in isolation: scoring, rhythm, the data layer, the AI client |
| Unit line coverage | 94.1% (branches 83.1%) | Lines covered in the modules the unit tests load (UI glue is left to e2e) |
| E2E tests | 131 / 131 passing | Playwright driving the real Electron app on Windows |
| E2E flaky | 0 in the last run | Failed, then passed on the retry. Should be 0 |
| E2E duration | 3.2 min | Whole suite, 2 workers |

## Trends

```mermaid
xychart-beta
    title "Tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 151
    line [122, 127, 127, 127, 131]
```


```mermaid
xychart-beta
    title "Unit tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 155
    line [130, 132, 132, 132, 134]
```


```mermaid
xychart-beta
    title "Unit line coverage (%)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 100
    line [97.6, 97.6, 97.6, 97.6, 94.1]
```


```mermaid
xychart-beta
    title "E2E suite duration (minutes)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 5
    line [3.8, 3.8, 2.9, 3.9, 3.2]
```


```mermaid
xychart-beta
    title "Flaky e2e tests per run"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 1
    bar [0, 0, 0, 0, 0]
```


_Mutation score: the chart starts after two runs._


## Slowest e2e tests (last run)

| Test | Seconds |
|---|---|
| ai.spec.ts › AI breakdown (Anthropic API mocked) › with a key saved › shows a readable error when the API rejects the key | 6.8 |
| ai.spec.ts › AI breakdown (Anthropic API mocked) › with a key saved › the key can be removed again | 5.6 |
| horizon.spec.ts › life goals › a project goal follows its steps | 5.2 |
| settings.spec.ts › settings › Today extras › the energy check and time guesses are off until switched on, and stay on after a restart | 5.2 |
| setup.spec.ts › first-run setup › takes a fresh install from empty to projects with a focus | 5 |

The raw numbers are in [`history.json`](history.json); badge data is in [`badges/`](badges).
