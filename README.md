# Nudge test health

Written by the [Health workflow](https://github.com/WRTHY/desktop-task-tracker/actions/workflows/health.yml) after each CI or Mutation run on `main`. Don't edit by hand: [`scripts/health/record.mjs`](https://github.com/WRTHY/desktop-task-tracker/blob/main/scripts/health/record.mjs) on `main` rewrites it.

Last updated 2026-12-02 23:39 UTC from [e3392cc](https://github.com/WRTHY/desktop-task-tracker/commit/e3392ccdb5efee77f786bfa54c3155aacf8abf92) ([run](https://github.com/WRTHY/desktop-task-tracker/actions/runs/46995174748)).

| | Now | What it means |
|---|---|---|
| Unit tests | 143 / 143 passing | Logic in isolation: scoring, rhythm, the data layer, the AI client |
| Unit line coverage | 94.2% (branches 82.9%) | Lines covered in the modules the unit tests load (UI glue is left to e2e) |
| E2E tests | 142 / 142 passing | Playwright driving the real Electron app on Windows |
| E2E flaky | 0 in the last run | Failed, then passed on the retry. Should be 0 |
| E2E duration | 4.2 min | Whole suite, 2 workers |

## Trends

```mermaid
xychart-beta
    title "Tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 164
    line [122, 127, 127, 127, 131, 135, 140, 142]
```


```mermaid
xychart-beta
    title "Unit tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 165
    line [130, 132, 132, 132, 134, 135, 143, 143]
```


```mermaid
xychart-beta
    title "Unit line coverage (%)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 100
    line [97.6, 97.6, 97.6, 97.6, 94.1, 94.1, 94.2, 94.2]
```


```mermaid
xychart-beta
    title "E2E suite duration (minutes)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 5
    line [3.8, 3.8, 2.9, 3.9, 3.2, 2.4, 3.4, 4.2]
```


```mermaid
xychart-beta
    title "Flaky e2e tests per run"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02"]
    y-axis 0 --> 2
    bar [0, 0, 0, 0, 0, 1, 0, 0]
```


_Mutation score: the chart starts after two runs._


## Slowest e2e tests (last run)

| Test | Seconds |
|---|---|
| rhythm.spec.ts › stuck › Boring turns it into a 5-minute race | 15.4 |
| rhythm.spec.ts › welcome back › a dropped project comes back as a fresh start, not a guilt count | 15 |
| setup.spec.ts › first-run setup › Skip leaves everything as it was and stays skipped | 14.8 |
| setup.spec.ts › first-run setup › takes a fresh install from empty to projects with a focus | 14 |
| settings.spec.ts › settings › Today extras › the energy check and time guesses are off until switched on, and stay on after a restart | 7.4 |

The raw numbers are in [`history.json`](history.json); badge data is in [`badges/`](badges).
