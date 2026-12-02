# Mutation testing for the e2e suite

A green test run only proves the tests passed. It doesn't prove they would have failed if the app were broken. Mutation testing checks that: [Stryker](https://stryker-mutator.io/) makes hundreds of small deliberate bugs ("mutants") in the app, such as flipping a `>` to `>=`, swapping `&&` for `||`, emptying a function body or returning `true` instead of a check. Then it runs the specs against each one. A mutant the specs catch is **killed**; one they miss **survived**, and points at a test that passes without really checking that behaviour.

```bash
npm run test:mutation                        # every target
npm run test:mutation -- windows             # one target (or several)
npm run test:mutation -- --list              # what each target mutates and which specs it runs
npm run test:mutation -- --changed origin/main   # only targets touched since main
npm run test:mutation -- windows --full      # forget earlier results and test every mutant again
```

On Linux, run it under a virtual display: `xvfb-run -a npm run test:mutation`. Reports land in `reports/mutation/<target>/`: open `index.html` to see each surviving mutant in the source.

## How it works with Electron

Stryker has runners for Jest, Mocha, Vitest and others, but not for Playwright driving Electron, so [`playwright-electron-runner.mjs`](playwright-electron-runner.mjs) is a small Stryker test runner plugin for it.

- **Mutant switching.** Stryker compiles every mutant into a sandbox copy of the app at once, each behind `if (activeMutant === id)`, so nothing is rebuilt between mutants. The main process reads the active id from the `__STRYKER_ACTIVE_MUTANT__` environment variable, which Playwright passes to Electron. Renderer windows can't read the environment, so the runner writes the id into a tiny script that each window in the sandbox loads first. The real `src/` is never touched.
- **Per-test coverage.** In the first run, the fixture ([`fixtures.ts`](../fixtures.ts), `recordMutantCoverage`) reads Stryker's hit counters from the main process and every window before the app closes. Every test launches its own app, so those counters belong to that one test. After that, each mutant only runs the tests that actually reach it, and stops at the first failure.
- **Targets.** [`targets.mjs`](targets.mjs) pairs app modules with the specs meant to cover them, so a mutant in the strip doesn't run the whole suite. Mutants that none of a target's specs reach are reported as *no coverage*.
- **Incremental.** Each target's results are saved in `reports/mutation/<target>/incremental.json`. A rerun only tests mutants whose code, or whose covering tests, changed.
- **What isn't mutated.** String literals (UI copy and HTML templates) and regexes are left alone: the specs deliberately don't pin wording. `app.mjs` isn't a target yet because it's being reshaped.

## In CI

[`mutation.yml`](../../.github/workflows/mutation.yml) runs on Linux under Xvfb:

- **Nightly** on `main`, and **on demand** from the Actions tab (any branch, any targets): every target, one parallel job each. Each starts from the previous night's results, so only mutants in changed code or specs run again.
- **Not on pull requests.** A first full run of a big target takes hours, so it never holds up a PR. `npm run test:mutation -- --changed origin/main` runs just the touched areas locally. The scores feed the [test health dashboard](https://github.com/WRTHY/desktop-task-tracker/blob/health/README.md).

Each target can have a `break` threshold: a run whose score drops below it fails, so a change that weakens the specs shows up as a red check. They start as report-only and get set from the first nightly baseline.

## When a mutant survives

1. Open the report, find the mutant, and ask: *what would a person notice if this bug shipped?*
2. If something visible, add or tighten an assertion for it. Typical gaps: a regex that matches any `m:ss` when the countdown should read `9:5x`, a test that checks something is *hidden* but never that the action happened, or a path (Esc, an empty submit) no test takes.
3. If nothing visible changes (dead code, a redundant call, an equivalent mutant), leave it, or remove the dead code. Don't write a test that pins an implementation detail just to kill a mutant.
