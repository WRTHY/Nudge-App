# Nudge evals

Scored evals for Nudge's AI features, built on [promptfoo](https://promptfoo.dev). The first one
grades **Break it down**: the steps Nudge suggests when a project feels too big to start.

They're free. The CI suites are graded by code, so there's no model call and no API key.
A local model can add a judged score through Ollama, which is optional.

## What gets graded

Each breakdown is scored against a rubric taken from the prompt Nudge sends to Claude
(`buildPrompt` in `src/renderer/breakdown.mjs`):

| Check | Passes when |
| --- | --- |
| `count` | 1 to 5 steps |
| `verb-first` | every step opens with an action verb ("Open the doc", not "The doc") |
| `concrete` | no vague steps like "Work on", "Think about", "Brainstorm", or one-word steps |
| `quick-start` | the first step is one small action, 10 minutes or less, with no chaining |
| `short` | every step is under 80 characters, so it fits on the card |
| `right-kind` | (starter library only) it picked moves for the right kind of project |

Each check is its own promptfoo metric, so a run reports a score per check, not just pass/fail.
Steps that partly fail get partial credit (for example, 3 of 4 verb-first = 75%).

## Suites

| Suite | Input | Graded output | Runs in CI |
| --- | --- | --- | --- |
| `starter.promptfoo.yaml` | task titles in `tests/starter-tasks.yaml` (music, fitness, code, writing, work, home) | the free starter moves | yes |
| `pasted.promptfoo.yaml` | saved Claude replies in `fixtures/claude-replies/*.txt` | what Nudge's parser puts on the card | yes |
| `local.promptfoo.yaml` | the same task titles, sent to a local model as Nudge's real prompt | code rubric plus a model-graded rubric | no, local only |

## Run it

From this folder:

```sh
npm install
npm run eval      # both free suites, then a scorecard in results/scorecard.md
npm test          # tests for the rubric itself
npm run view      # browse results in promptfoo's web viewer
```

Run one suite with `npm run eval:starter` or `npm run eval:pasted`. A failing case exits non-zero,
which is what fails CI.

## Grow it

- **New task title:** add a line to `tests/starter-tasks.yaml` with the `kind` it should get.
- **Grade a real Claude reply:** in Nudge, use Break it down, then Ask Claude. Copy Claude's reply
  into a new `.txt` file in `fixtures/claude-replies/`, exactly as you'd paste it. It's graded on
  the next run. No config change is needed.

## Optional: model-graded rubric with Ollama (free, local)

This lets a local model answer Nudge's real "Ask Claude" prompt and judge the result with
promptfoo's `llm-rubric`, all on your own machine with no key.

1. Install [Ollama](https://ollama.com) and pull a model: `ollama pull llama3.2`
2. `npm run eval:local`

To try another model, change `llama3.2` in both places in `local.promptfoo.yaml`. Small local
models are noisy judges, so this suite stays out of CI.

## What it has found so far

The first run caught three real bugs, all fixed in the same change:

- Lift days ("Bench day", "Squat session") and "Weigh in Monday morning" in the Personal section
  got home-chore moves instead of fitness ones.
- A chatty opener ("Sure! Let's make this easy to start.") became the first step on the card,
  the one step that matters most.
- A bold heading like `**Steps**` became a step.

## Layout

```
lib/rubric.mjs        the rubric as plain functions (also used by test/rubric.test.mjs)
lib/asserts.cjs       promptfoo assertion wrappers, one per check
lib/transform.mjs     runs a model reply through Nudge's parser before grading
providers/            the starter library and the pasted-reply parser as promptfoo providers
prompts/breakdown.mjs Nudge's real Ask Claude prompt, for the local suite
tests/                task titles and the fixture loader
scripts/summary.mjs   scorecard for the terminal and the CI job summary
promptfoo.env         keeps runs local: no telemetry, sharing or update checks
```

The same setup can grade other AI features later, such as answers from a RAG search over notes,
by adding a provider and a rubric.
