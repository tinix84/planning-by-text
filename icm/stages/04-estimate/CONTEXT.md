# Stage 04: estimate

Ground the efforts of the chosen option in past work.

## Inputs

| Source | File/Location | Section/Scope | Why |
| --- | --- | --- | --- |
| Previous stage | `icm/stages/03-compare/output/<run>/<run>.brief` | Full file | The efforts to check |
| Decision | `icm/stages/03-compare/output/<run>/decision.md` | Option ID | Which option matters |
| Settings | `icm/_config/planner.md` | Full file | The history folder |
| Method | `docs/agents/planning-assistant.md` | 4. Ground the efforts | How to use the evidence |

## Process

1. Copy the brief to this stage's output folder.
2. Run `node src/cli.ts estimate <brief> --history <history folder>`. Leave `--history` out if the folder does not exist yet.
3. Update the efforts in the copy after the planner's decision, then run `compare` on it again.

## Checkpoints

| After step | Agent presents | Human decides |
| --- | --- | --- |
| 2 | Each effort with its trace, and the efforts without a record | Which figure to use where there is a range |

## Outputs

| Artifact | Location | Format |
| --- | --- | --- |
| Brief with grounded efforts | `icm/stages/04-estimate/output/<run>/<run>.brief` | `.brief` |
