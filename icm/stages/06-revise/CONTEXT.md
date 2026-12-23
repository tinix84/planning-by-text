# Stage 06: revise

Apply a correction or a change without touching the accepted draft.

## Inputs

| Source | File/Location | Section/Scope | Why |
| --- | --- | --- | --- |
| Previous stage | `icm/stages/05-draft/output/<run>/plan/` | Full folder | The draft to change |
| Brief | `icm/stages/04-estimate/output/<run>/<run>.brief` | Full file | The conditions to keep |
| Method | `docs/agents/planning-assistant.md` | 6. Revise | How to propose a change |

## Process

1. On the first revision, copy the draft to `plan/` in this stage's output folder. Later revisions start from that `plan/`.
2. Copy `plan/` to `proposed-<change>/` and edit that copy. Use one copy per change.
3. Run `node src/cli.ts diff <plan> <proposed>`.
4. After the planner agrees, run the same command with `--accept`, then `lint` and `review` on `plan/`.

## Checkpoints

| After step | Agent presents | Human decides |
| --- | --- | --- |
| 3 | The changed lines, the affected tasks and the new problems | Whether to accept each change |

## Outputs

| Artifact | Location | Format |
| --- | --- | --- |
| Current plan | `icm/stages/06-revise/output/<run>/plan/` | `.pbt` folder |
| Proposed changes | `icm/stages/06-revise/output/<run>/proposed-<change>/` | `.pbt` folder |
