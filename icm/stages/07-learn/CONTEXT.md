# Stage 07: learn

Record what the work really took, so that stage 04 can use it next time.

## Inputs

| Source | File/Location | Section/Scope | Why |
| --- | --- | --- | --- |
| Current plan | `icm/stages/06-revise/output/<run>/plan/`, or stage 05 if nothing was revised | Full folder | The planned efforts |
| Hours | The Excel file or timesheet CSV from the planner | Full file | The actual efforts |
| Settings | `icm/_config/planner.md` | Full file | The history folder |
| Method | `docs/agents/planning-assistant.md` | 7. Learn | How to record lessons and trials |
| Example | `examples/coffee/history/first-kiosk.past` | Full file | Syntax |

## Process

1. Create the history folder if it is missing. Write the `job` lines in `<run>.past` in the history folder.
2. Run `node src/cli.ts history <history folder> --import <file>`.
3. Ask about each overrun that is reported as open, and record the answers.
4. Run `node src/cli.ts history <history folder>` and write the summary.

## Checkpoints

| After step | Agent presents | Human decides |
| --- | --- | --- |
| 2 | Planned against actual hours, with the unexplained part | What caused each overrun |

## Outputs

| Artifact | Location | Format |
| --- | --- | --- |
| Past work | `<history folder>/<run>.past` | `.past` |
| Summary | `icm/stages/07-learn/output/<run>/summary.md` | Variances, lessons, open reasons |
