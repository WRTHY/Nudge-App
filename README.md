# Nudge test health

Written by the [Health workflow](https://github.com/WRTHY/desktop-task-tracker/actions/workflows/health.yml) after each CI or Mutation run on `main`. Don't edit by hand: [`scripts/health/record.mjs`](https://github.com/WRTHY/desktop-task-tracker/blob/main/scripts/health/record.mjs) on `main` rewrites it.

Last updated 2026-12-02 21:26 UTC from [7b5bb18](https://github.com/WRTHY/desktop-task-tracker/commit/7b5bb1855cefb79e020e0a85062ec4b9704532b0) ([run](https://github.com/WRTHY/desktop-task-tracker/actions/runs/46972802803)).

| | Now | What it means |
|---|---|---|
| Unit tests | 130 / 130 passing | Logic in isolation: scoring, rhythm, the data layer, the AI client |
| Unit line coverage | 97.6% (branches 82.8%) | Lines covered in the modules the unit tests load (UI glue is left to e2e) |
| E2E tests | 122 / 122 passing | Playwright driving the real Electron app on Windows |
| E2E flaky | 0 in the last run | Failed, then passed on the retry. Should be 0 |
| E2E duration | 3.8 min | Whole suite, 2 workers |

## Trends

_Tests: the chart starts after two runs._


_Unit tests: the chart starts after two runs._


_Unit line coverage (%): the chart starts after two runs._


_E2E suite duration (minutes): the chart starts after two runs._


_Flaky e2e tests per run: the chart starts after two runs._


_Mutation score: the chart starts after two runs._


## Slowest e2e tests (last run)

| Test | Seconds |
|---|---|
| drag-drop.spec.ts › drag and drop › reorders rows inside a section, and the order sticks | 7.9 |
| momentum.spec.ts › themes › a 7-day streak unlocks Sunset; Ocean stays locked; the pick survives a restart | 6.5 |
| horizon.spec.ts › life goals › a project goal follows its steps | 6.2 |
| rhythm.spec.ts › rewards › the reward menu can be edited and keeps after a restart | 6.1 |
| capture.spec.ts › quick capture › the box trims what you type and closes itself after saving | 6 |

The raw numbers are in [`history.json`](history.json); badge data is in [`badges/`](badges).
