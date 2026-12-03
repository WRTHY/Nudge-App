# Nudge test health

Written by the [Health workflow](https://github.com/WRTHY/desktop-task-tracker/actions/workflows/health.yml) after each CI or Mutation run on `main`. Don't edit by hand: [`scripts/health/record.mjs`](https://github.com/WRTHY/desktop-task-tracker/blob/main/scripts/health/record.mjs) on `main` rewrites it.

Last updated 2026-12-03 23:14 UTC from [300a5fc](https://github.com/WRTHY/desktop-task-tracker/commit/300a5fc2e0b12a7a28da497585cd22a813c6f1f6) ([run](https://github.com/WRTHY/desktop-task-tracker/actions/runs/47223738977)).

| | Now | What it means |
|---|---|---|
| Unit tests | 188 / 188 passing | Logic in isolation: scoring, rhythm, the data layer, the AI client |
| Unit line coverage | 91.4% (branches 84.8%) | Lines covered in the modules the unit tests load (UI glue is left to e2e) |
| E2E tests | 157 / 157 passing | Playwright driving the real Electron app on Windows |
| E2E flaky | 0 in the last run | Failed, then passed on the retry. Should be 0 |
| E2E duration | 4.1 min | Whole suite, 2 workers |

## Trends

```mermaid
xychart-beta
    title "Tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 181
    line [122, 127, 127, 127, 131, 135, 140, 142, 145, 145, 145, 147, 147, 148, 150, 150, 157]
```


```mermaid
xychart-beta
    title "Unit tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 217
    line [130, 132, 132, 132, 134, 135, 143, 143, 148, 148, 148, 150, 150, 168, 170, 170, 188]
```


```mermaid
xychart-beta
    title "Unit line coverage (%)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 100
    line [97.6, 97.6, 97.6, 97.6, 94.1, 94.1, 94.2, 94.2, 94, 94, 94, 94, 94, 94.4, 94.4, 94.4, 91.4]
```


```mermaid
xychart-beta
    title "E2E suite duration (minutes)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 6
    line [3.8, 3.8, 2.9, 3.9, 3.2, 2.4, 3.4, 4.2, 3.5, 4.5, 2.7, 4.5, 2.5, 4, 4.2, 2.8, 4.1]
```


```mermaid
xychart-beta
    title "Flaky e2e tests per run"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 2
    bar [0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 0, 0]
```


_Mutation score: the chart starts after two runs._


_Intents achieved: the chart starts after two runs._


## Slowest e2e tests (last run)

| Test | Seconds |
|---|---|
| sync.spec.ts › sync between PCs › a second PC picks the shared folder, gets the first PC's projects, and edits flow back | 9.1 |
| drag-drop.spec.ts › drag and drop › reorders rows inside a section, and the order sticks | 5.8 |
| horizon.spec.ts › social stats › add an account and import its history from a CSV | 5.2 |
| setup.spec.ts › first-run setup › takes a fresh install from empty to projects with a focus | 5.2 |
| rhythm.spec.ts › rewards › the reward menu can be edited and keeps after a restart | 5.1 |

The raw numbers are in [`history.json`](history.json); badge data is in [`badges/`](badges).
