# Stage 02: routes

Work backward from the outcome to several different options.

## Inputs

| Source | File/Location | Section/Scope | Why |
| --- | --- | --- | --- |
| Previous stage | `icm/stages/01-brief/output/<run>/<run>.brief` | Full file | The agreed outcome |
| Settings | `icm/_config/planner.md` | Full file | Number of options |
| Method | `docs/agents/planning-assistant.md` | 2. Propose routes | How to build a route |
| Example | `examples/coffee/kiosk.brief` | From the first `option` | Syntax |

## Process

1. Copy the brief to this stage's output folder.
2. Add the options, their steps and their values to the copy as the method section says.
3. Run `node src/cli.ts compare <brief>` and fix every error.

## Checkpoints

| After step | Agent presents | Human decides |
| --- | --- | --- |
| 3 | Each option in one sentence, with the values you assumed or do not know | Whether an option is missing or pointless |

## Outputs

| Artifact | Location | Format |
| --- | --- | --- |
| Brief with options | `icm/stages/02-routes/output/<run>/<run>.brief` | `.brief` |
