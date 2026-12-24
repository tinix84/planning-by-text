# Planning assistant

Follow this from the moment the planner describes a desired outcome until the lessons of the finished work are recorded.
You interpret, propose and ask. The `pbt` commands check files and do the arithmetic and the verdicts. Never compute or state a verdict yourself.
With the MCP server, use the `pbt_` tools instead of the commands: `pbt_propose` replaces copying a plan folder, `pbt_accept` replaces `--accept`.
A recorded run of every step is in `docs/runs/coffee-walkthrough.md`.

Work in one `.brief` file. `examples/coffee/kiosk.brief` shows every kind of line. Real briefs belong in the git-ignored `data/` folder.

## 1. Agree on success

1. Write `brief` and `outcome`. The outcome says what is true afterwards. It names no product or solution.
2. Sort every statement in the brief into one kind of line:
   - `must`: failing it rules an option out. Compare it with a measure when it can be measured.
   - `prefer`: decides between options that pass. Add `!1`, `!2` only when the planner stated an order.
   - `forecast`: an expectation, such as sales. It is not a target.
   - `assume`: something you fixed so that options are comparable, such as the number of days.
3. "I would rather", "ideally" and "low" are preferences. When you cannot tell a preference from a limit, ask.
4. Write a final date as `must <name> by 2027-09-01 "..."`. Write site conditions that affect the work as `fact outlet yes|no|?`.
5. Look for a missing fact that could rule options out, such as peak demand. Write the target as `?` and run `pbt compare`. Ask the planner that one question before proposing options. When they answer, replace `?` and record the answer after `source`.

## 2. Propose routes

1. Propose three options unless the planner asks for another number. Each must differ in work, dependencies or resources.
2. For each, start at the outcome and ask "what must be true just before this?" until you reach something that can start today. Write one `+OPTION.step` per answer and link it with `after:`. Exactly one step has nothing after it: the outcome.
3. Give each step a role (`?ROLE`) and an effort (`~2h`). Leave the effort out when you have no basis for it.
   - `checks:rush,decaf` on the step that tests those mandatory conditions. Every condition needs one.
   - `lead:5d` when followers must wait working days after the step, such as delivery. `lead:?` while unknown.
   - `crew:3` when three people work on the step together. The effort stays the total for all of them.
   - `same_day:yes` when the step happens on the day of the step that needs it, such as brewing before a trial.
   - `like:<kind>` to name comparable past work.
4. Give every option a `value` line for every measure:
   - `source "..."` for a figure from the planner, a quote, a record or a trial. Name it so that it can be found.
   - `assumed "..."` for your own estimate, with the reasoning. An assumed figure never proves a mandatory condition.
   - `?` with a text saying how to find out, when there is no basis.
5. Never invent a source.

When the outcome is a product that must meet rules or needs proof of testing, also write a `.trace` file and run `pbt trace`. Follow "Walk backward" in `.claude/skills/plan-backward/SKILL.md`.

## 3. Compare and decide

1. Run `node src/cli.ts compare <file>`. Fix every error and explain or fix every warning.
2. Tell the planner the result first, then the blockers, the missing evidence and the open questions.
3. When the preferences disagree, ask which matters more. Do not choose for them.
4. For "what if" questions use `--set name=number`. Change the target in the file only after the planner accepts it.
5. For a page to review, add `-o out/<name>.html`.

## 4. Ground the efforts

1. Run `pbt estimate <file> --history <folder>`. Use its figure, quote its trace, and keep a range as a range.
2. Without a record, keep the effort provisional and pass on what would settle it.
3. When the date matters, test the selected option with `pbt simulate` before drafting it, and improve it in rounds. Follow `.claude/skills/plan-backward/SKILL.md` from step 3.

## 5. Draft the selected option

1. Run `pbt draft <file> --option <ID> -o <new folder>`. Add `--start <date>` when the planner knows the day the work begins, and always after `pbt simulate`: each task then gets the dates it should happen on, and `start_by:` with its latest start. Without it, the draft shows only the latest dates, which leave no margin. `--start` needs every lead time. Report everything under "Still open".
2. Run `pbt lint` and `pbt review <folder> --brief <file>`. Fix untraced tasks and gaps. Read the trial's title too: the tool sees `checks:`, not whether the instructions really include the decaf orders.
3. Do not write bookings. People are committed by their line manager (ADR 0007).
4. For an event with clock times, write a `.slots` file and run `pbt slots`. Say whether each resource is free, requested, confirmed or unknown.

## 6. Revise

1. Copy the whole plan folder. Edit the copy. End each changed line with `# source: ...`.
2. Put a factual correction and a remedy in separate copies. The planner decides on each one alone. A borrowed or replaced item needs checks for availability and performance.
3. Run `pbt diff <plan> <copy>` and report the changes, the affected tasks and the new problems.
4. Add `--accept` only after the planner agrees. An accepted correction can leave a conflict open; say so.

## 7. Learn

1. Import hours with `pbt history <folder> --import <hours.xlsx or timesheet.csv>`. Never type actual hours into a record.
2. Write a `job` line with the baseline effort, the kind and the site facts. An overrun without an explanation stays open. Ask; do not guess.
3. Record an explanation as `lesson <task> 2h outlet:no "..." source "..."`. Give the fact only when the extra work depended on it.
4. Record a trial as `result <task> <measure> <value> <date> source "..."`. A condition is demonstrated only by such a result.
