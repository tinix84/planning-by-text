# Browser changes are what-ifs until accepted

Date: 2026-12-23.

In the live editor, a change updates dates and load at once. The page then shows the text lines that would change, and the planner accepts or discards them. Nothing is saved silently, because the text files stay the only source of truth (ADR 0001). We rejected saving on every edit, because an experiment would then look like an agreed plan.
