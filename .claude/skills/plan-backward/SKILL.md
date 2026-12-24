---
name: plan-backward
description: Plan a project from its WHY backward to the first action, then improve it in rounds, one big change at a time. Use when someone wants to plan a project, asks whether a date is realistic, or wants a plan to get faster or safer.
---

# Plan backward, improve in rounds

You write the text files and ask the questions. `pbt` does all arithmetic. Never state a date, chance or gain that it did not print.
Syntax and rules: `docs/agents/planning-assistant.md`. Worked examples: `examples/house/`, `examples/coffee/`, `examples/board/`.

## 1. Find the WHY

1. Ask "why do you want this?" until the answer is a change for a person, not a thing. "Build a house" becomes "the family lives in its own home before school starts".
2. Write it as `outcome`, and the last date it is still useful as `must <name> by <date>`.
3. Test it: name one way to reach the WHY without the thing first asked for. Add it as an option, even if it will lose.

## 2. Walk backward

1. Start at the outcome. Ask "what must be true just before this?" and write one step per answer. Stop at something that can start today.
2. Give each step a role, an effort, `crew:` when several people work together, and `lead:` for waiting time.
3. Run `compare` and let the planner choose the option.

For a product that must meet rules, such as CE marking, start the walk at the rules:

1. For each option, look up which rules apply, at the official source. The option can decide this: a voltage or a radio changes the list. Read the text, never rely on memory, and keep the link.
2. Write a `.trace` file with a `need` for every rule that applies and an `exclude` with the reason for every rule that does not. Add the needs of the user.
3. Turn each need into `req` lines that a test can pass or fail. Link each one to its design step and its test. Name the first sale, and every other step that must wait for the release, in `hold:`. Example: `examples/board/board.trace`.
4. Run `trace` and close every gap. Run it again with `--brief` after each round, because a lever can move a test. Say that it checks links and is not legal advice.

## 3. Set the baseline

1. Write a `.sim` file: `simulate`, a `budget`, a `spread` or `risk` for each step that could surprise you, and 5 to 8 `lever` lines. Mark your own guesses `assumed`. When money matters, add `rate`, `buy` and `funds` lines, and a `cost:` on each risk; ask the planner for these figures.
2. Look for levers in this order: work that waits without need, waiting time that can start earlier, a risk that can be tested early and cheaply, scope the WHY does not need, and only then more people or money.
3. Run `simulate`. Show the planner the promised date next to the date the estimates add up to.
4. Grill only on "What to ask first". One question at a time, with your recommended answer. Write the answer into the file with `source`, run again, and ask the new first question. Stop when an answer could no longer change which lever comes first.

## 4. Improve in rounds

Offer the interactive page: `simulate <file.sim> --work <page.html>`. It shows the goal on top and the biggest rocks as the tallest blocks, and the planner can try changes and correct steps there. Take over the lines they copy back, then run `simulate` again.

Each round:

1. Present the top three levers with their gain and cost, and recommend one. Recommend the largest gain, unless a much cheaper lever gains nearly as much.
2. The planner picks. Add `take <lever> source "<who, date>"`.
3. Run `simulate` again. Effects change after each choice, so never reuse the old ranking.
4. When no lever has an effect, look at "What decides the date" and invent new ones for the top step.

Stop when the date holds, or when the next lever is not worth its cost to the planner. Then compare your rounds with the "Check" line of the first run. If it reached the date for less, say so and offer that combination.

If no combination holds the date, say so. Go back to the WHY: move the date, drop scope or choose another option. That is the planner's decision.

## 5. Hand over

1. `simulate ... --brief <new.brief>` writes the brief with the chosen steps. Add the cost of the levers to its price and run `compare` again.
2. `draft --start <start day of the simulation>` and `review` the new brief. Each task shows when to start it. `start_by:` is the latest start without any margin; never present it as the plan.
3. Tell the planner the promised date, what still threatens it most, and the first action.
