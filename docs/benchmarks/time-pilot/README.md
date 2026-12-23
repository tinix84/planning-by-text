# Working-time pilot

Two planners each plan two comparable briefs, one with their current workflow and one with the assistant. The kit is synthetic.

| | Brief A | Brief B |
|---|---|---|
| Planner 1 | current workflow | assistant |
| Planner 2 | assistant | current workflow |

## Procedure

1. Give each planner the brief, the source material in the same file, and the checklist below. Both workflows may use the same estimate-checking tools. Keep `answer-key.md` with the reviewer.
2. Start the clock when the planner opens the brief. Stop it after the last correction. Include clarification, review and rework; exclude breaks.
3. The reviewer applies the checklist to the final plan and returns faults for correction while the clock runs. Count each correction.
4. Fill in a copy of `runs-template.csv` and run `node src/cli.ts pilot <runs.csv>`.

The pilot passes when all four final plans pass the checklist, including the scheduling conflict, and total assisted time is at most 75% of total current-workflow time.

Four runs give a first indication, not statistical proof.

## Checklist for every final plan

- [ ] The selected option meets every mandatory condition, and rejected options have a stated reason.
- [ ] Every mandatory condition has a task that checks it.
- [ ] Each task has a role, an effort with its basis, a date and its dependencies.
- [ ] The setup effort is traced to the past job and adjusted for this site.
- [ ] The known scheduling conflict is found and stated. A remedy is marked as a proposal.
- [ ] Nobody is shown as confirmed without a confirmation.
