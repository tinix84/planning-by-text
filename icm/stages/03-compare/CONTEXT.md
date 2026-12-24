# Stage 03: compare

Compare the options and record the planner's choice.

## Inputs

| Source | File/Location | Section/Scope | Why |
| --- | --- | --- | --- |
| Previous stage | `icm/stages/02-routes/output/<run>/<run>.brief` | Full file | The options |
| Method | `docs/agents/planning-assistant.md` | 3. Compare and decide | How to report and ask |

## Process

1. Copy the brief to this stage's output folder.
2. Run `node src/cli.ts compare <brief> -o icm/stages/03-compare/output/<run>/alternatives.html`.
3. Present the result. Enter answers from the planner in the copy, with their source, and run step 2 again.
4. Write the decision note.

## Checkpoints

| After step | Agent presents | Human decides |
| --- | --- | --- |
| 3 | The verdicts, blockers, missing evidence and open questions | Which option to plan, or that none is ready |

## Outputs

| Artifact | Location | Format |
| --- | --- | --- |
| Compared brief | `icm/stages/03-compare/output/<run>/<run>.brief` | `.brief` |
| Comparison page | `icm/stages/03-compare/output/<run>/alternatives.html` | HTML |
| Decision | `icm/stages/03-compare/output/<run>/decision.md` | Option ID, the planner's reason, open points |
