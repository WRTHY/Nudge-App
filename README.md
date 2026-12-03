# Nudge test health

Written by the [Health workflow](https://github.com/WRTHY/desktop-task-tracker/actions/workflows/health.yml) after each CI or Mutation run on `main`. Don't edit by hand: [`scripts/health/record.mjs`](https://github.com/WRTHY/desktop-task-tracker/blob/main/scripts/health/record.mjs) on `main` rewrites it.

Last updated 2026-12-03 20:17 UTC from [c274b93](https://github.com/WRTHY/desktop-task-tracker/commit/c274b93a8a06034a6f97d216840126fddb9b7dd8) ([run](https://github.com/WRTHY/desktop-task-tracker/actions/runs/47192921111)).

| | Now | What it means |
|---|---|---|
| Unit tests | 170 / 170 passing | Logic in isolation: scoring, rhythm, the data layer, the AI client |
| Unit line coverage | 94.4% (branches 84.7%) | Lines covered in the modules the unit tests load (UI glue is left to e2e) |
| E2E tests | 150 / 150 passing | Playwright driving the real Electron app on Windows |
| E2E flaky | 0 in the last run | Failed, then passed on the retry. Should be 0 |
| E2E duration | 2.8 min | Whole suite, 2 workers |

## Trends

```mermaid
xychart-beta
    title "Tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 173
    line [122, 127, 127, 127, 131, 135, 140, 142, 145, 145, 145, 147, 147, 148, 150, 150]
```


```mermaid
xychart-beta
    title "Unit tests"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 196
    line [130, 132, 132, 132, 134, 135, 143, 143, 148, 148, 148, 150, 150, 168, 170, 170]
```


```mermaid
xychart-beta
    title "Unit line coverage (%)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 100
    line [97.6, 97.6, 97.6, 97.6, 94.1, 94.1, 94.2, 94.2, 94, 94, 94, 94, 94, 94.4, 94.4, 94.4]
```


```mermaid
xychart-beta
    title "E2E suite duration (minutes)"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 6
    line [3.8, 3.8, 2.9, 3.9, 3.2, 2.4, 3.4, 4.2, 3.5, 4.5, 2.7, 4.5, 2.5, 4, 4.2, 2.8]
```


```mermaid
xychart-beta
    title "Flaky e2e tests per run"
    x-axis ["12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-02", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03", "12-03"]
    y-axis 0 --> 2
    bar [0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 0]
```


_Mutation score: the chart starts after two runs._


_Intents achieved: the chart starts after two runs._


## Slowest e2e tests (last run)

| Test | Seconds |
|---|---|
| sync.spec.ts › sync between PCs › a second PC picks the shared folder, gets the first PC's projects, and edits flow back | 6.4 |
| rhythm.spec.ts › rewards › the reward menu can be edited and keeps after a restart | 4.1 |
| drag-drop.spec.ts › drag and drop › reorders rows inside a section, and the order sticks | 4 |
| horizon.spec.ts › life goals › a project goal follows its steps | 3.9 |
| horizon.spec.ts › year view › a day takes a log and the week's journal, which show on the grid | 3.7 |

The raw numbers are in [`history.json`](history.json); badge data is in [`badges/`](badges).
