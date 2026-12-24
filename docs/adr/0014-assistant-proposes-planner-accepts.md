# The assistant proposes; the planner accepts

Date: 2026-12-23.

A draft is written to a new folder and a revision is an edited copy of the plan. Neither changes an existing plan until the planner accepts it. This extends ADR 0005, where the tool only suggests lines. We rejected edits in place with undo, because an unnoticed edit would look like an agreed fact.

`pbt draft` sets dates backward from the brief's final date, in whole working days. With `--start`, tasks get the dates from that day forward, one step at a time per role, and `start_by:` keeps the latest start. Latest dates alone hid the margin: in the house example, starting on them cut the chance to be on time from 85% to 1% (added 2026-12-24). The draft ignores who is available, so it is a proposal for review and not leveling. An unknown lead time gives only a latest date, because a guessed order date would look safe. A step on the same day as its follower is linked with `first:`, since `after:` starts on a later day.

Draft tasks carry `from:` (the route step) and `checks:` (the mandatory conditions they test). The review compares these with the brief. It trusts `checks:` and cannot read whether a title really includes the condition.

Past work stays outside the plan in `.past` files, and actual hours enter only by CSV import (ADR 0006). A lesson tied to a site fact is removed from the comparable job and added back when the new site has the same fact. An unknown fact gives a range. The CSV columns are a neutral format. The system of record is still an open question (#26).

Clock times live in a separate `.slots` file for the few events that need them. The plan keeps days and percentages. Adding hours to every booking would make all plans longer for a rare case. A need asks for one role, which leaves open whether one person can supply several roles (#27).
