# Improve a route by simulation and ranked levers

Date: 2026-12-24.

`pbt simulate` runs one route of a brief 2,000 times with uncertain durations and events. It reports the date that holds with the agreed confidence, the steps that decide it, and the effect of each possible change. The planner takes one change per round, and everything is measured again.

We use simulation with a simple search and not reinforcement learning. Reinforcement learning learns a policy from many repeated problems; one [scheduling study](https://arxiv.org/html/2505.03323v2) trained each model on 3,000 to 5,000 generated instances. A planner has one plan and about ten possible changes. That is at most 1,024 combinations, so the tool tries them all and finds the best one within the model. A learned policy could at best match that, and could not explain itself.

The rounds still take the largest effect first, because the planner has to judge each change and knows things the file does not. Largest first can cost more than needed: in the house example it holds the date for CHF 12,000, and the full search finds CHF 3,000. The report therefore shows both.

The promised date comes from simulation because adding up estimates is too optimistic where parallel paths meet ([merge bias](https://gaoinnovations.gov/schedule-guide/merge-bias-and-schedule-underestimation.html)). All variants use the same random draws, so a difference comes from the change and not from luck.

Uncertainty and levers live in a separate `.sim` file. The brief and the plan stay free of guesses, as in ADR 0013. Each role counts as one team that does one step at a time; `crew:` on a step says how many people work together. The model treats uncertainties as independent, which can make the range too narrow when one cause delays many steps. The tool makes no model calls, and nothing changes the brief until the planner writes a new one (ADR 0014).
