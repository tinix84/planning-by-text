# Work on a route in the browser

Date: 2026-12-24.

The planner could not see in the reports that a plan starts from the goal, or which steps are big. `pbt simulate --work` therefore writes a page where the goal is on top, time runs down to the first action, and each block is as tall as the days it takes. The few steps that hold 80% of the time are numbered. A classic PERT network is a second view, because it shows the links and the slack but not the size of a step.

The page runs the same modules as the command line, with the types stripped by Node. A second calculation in the browser would sooner or later give other dates. The page skips the search over all combinations, which takes most of the time, so a change is calculated in about 0.2 seconds.

The page edits the text of the brief and the `.sim` file and nothing else. As in ADR 0016, every change is a what-if: the page lists the changed lines, and the plan changes only when they are taken over. On claude.ai the page also keeps its state, so that an assistant can read what the planner tried.

A step that the planner adds takes over what the next step waited for. This is the careful choice, because it never makes the plan look faster than it is.

Slack is measured at the estimates, and each team does one step at a time (ADR 0020). It is not a safety margin: the simulation can still make another chain decide the date.
