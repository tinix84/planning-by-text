# Stage 05: draft

Turn the chosen option into a plan that can be reviewed.

## Inputs

| Source | File/Location | Section/Scope | Why |
| --- | --- | --- | --- |
| Previous stage | `icm/stages/04-estimate/output/<run>/<run>.brief` | Full file | The work and its efforts |
| Decision | `icm/stages/03-compare/output/<run>/decision.md` | Option ID | Which option to draft |
| Method | `docs/agents/planning-assistant.md` | 5. Draft the selected option | How to draft and review |

## Process

1. Run `node src/cli.ts draft <brief> --option <ID> -o icm/stages/05-draft/output/<run>/plan`. The folder must be new. Add `--start <date>` when the start day is known.
2. Run `node src/cli.ts lint <plan>` and `node src/cli.ts review <plan> --brief <brief>`. Fix what they report.
3. If an event needs clock times, write `<run>.slots` and run `node src/cli.ts slots <file>`.

## Checkpoints

| After step | Agent presents | Human decides |
| --- | --- | --- |
| 3 | The dates, everything still open, and any conflict | Whether to accept the draft or revise it |

## Outputs

| Artifact | Location | Format |
| --- | --- | --- |
| Draft plan | `icm/stages/05-draft/output/<run>/plan/` | `.pbt` folder |
| Clock times, if needed | `icm/stages/05-draft/output/<run>/<run>.slots` | `.slots` |
