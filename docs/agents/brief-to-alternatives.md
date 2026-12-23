# From a brief to compared alternatives

Follow this when the planner describes a desired outcome and wants options, before any plan exists.
You interpret the brief and propose routes. `pbt compare` checks the file and does the arithmetic and the verdicts. Never compute or state a verdict yourself.

Work in one `.brief` file. `examples/coffee/kiosk.brief` shows every kind of line. Real briefs belong in the git-ignored `data/` folder.

## 1. Agree on success

1. Write `brief` and `outcome`. The outcome says what is true afterwards. It names no product or solution.
2. Sort every statement in the brief into one kind of line:
   - `must`: failing it rules an option out. Compare it with a measure when it can be measured.
   - `prefer`: decides between options that pass. Add `!1`, `!2` only when the planner stated an order.
   - `forecast`: an expectation, such as sales. It is not a target.
   - `assume`: something you fixed so that options are comparable, such as the number of days.
3. "I would rather", "ideally" and "low" are preferences. When you cannot tell a preference from a limit, ask.
4. Look for a missing fact that could rule options out, such as peak demand. Write the target as `?` and run `pbt compare`. Ask the planner that one question before proposing options. When they answer, replace `?` and record the answer after `source`.

## 2. Propose routes

1. Propose three options unless the planner asks for another number. Each must differ in work, dependencies or resources.
2. For each, start at the outcome and ask "what must be true just before this?" until you reach something that can start today. Write one `+OPTION.step` per answer and link it with `after:`. Exactly one step has nothing after it: the outcome.
3. Give each step a role (`?ROLE`) and an effort (`~2h`). Leave the effort out when you have no basis for it.
4. Give every option a `value` line for every measure:
   - `source "..."` for a figure from the planner, a quote, a record or a trial. Name it so that it can be found.
   - `assumed "..."` for your own estimate, with the reasoning. An assumed figure never proves a mandatory condition.
   - `?` with a text saying how to find out, when there is no basis.
5. Never invent a source.

## 3. Compare and decide

1. Run `node src/cli.ts compare <file>`. Fix every error and explain or fix every warning.
2. Tell the planner the result first, then the blockers, the missing evidence and the open questions.
3. When the preferences disagree, ask which matters more. Do not choose for them.
4. For "what if" questions use `--set name=number`. Change the target in the file only after the planner accepts it.
5. For a page to review, add `-o out/<name>.html`.

Stop when the planner selects an option. Do not write bookings: people are committed by their line manager (ADR 0007).
