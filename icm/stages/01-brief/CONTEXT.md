# Stage 01: brief

Turn the planner's words into an agreed definition of success.

## Inputs

| Source | File/Location | Section/Scope | Why |
| --- | --- | --- | --- |
| Planner | The conversation | The described outcome | What to plan |
| Method | `docs/agents/planning-assistant.md` | 1. Agree on success | How to sort statements |
| Example | `examples/coffee/kiosk.brief` | Lines above the first `option` | Syntax |

## Process

1. Agree on the run name and create the output folder.
2. Write the brief as the method section says. Leave the options out.
3. Run `node src/cli.ts compare <brief>` to check the syntax.

## Checkpoints

| After step | Agent presents | Human decides |
| --- | --- | --- |
| 3 | The mandatory conditions, the preferences, and the one fact most likely to rule options out | Whether this is what success means |

## Outputs

| Artifact | Location | Format |
| --- | --- | --- |
| Brief without options | `icm/stages/01-brief/output/<run>/<run>.brief` | `.brief` |
