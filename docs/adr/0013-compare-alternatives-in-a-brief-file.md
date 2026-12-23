# Compare alternatives in a brief file, outside the plan

Date: 2026-12-23.

A brief and its options live in a separate `.brief` text file. Options are proposals, and most are rejected. Lines in a `.pbt` file count as demand, so rejected routes would inflate the plan. The plan reader ignores `.brief` files. This keeps ADR 0001: the brief is text in git, and the comparison is a derived view.

Route steps use the plan's own task lines. The selected route can then move into a plan without translation.

The tool makes no model calls. An assistant such as Claude Code or Codex interprets the brief and writes the file, following `docs/agents/brief-to-alternatives.md`. `pbt compare` calculates totals, verdicts and break-even points. Generated prose can state a wrong total or verdict with confidence, while this check is repeatable and testable. We rejected an API integration in the tool for now: it would add a key, a cost and a network dependency to a tool that needs none.

Every figure needs a source or a stated assumption. An assumed figure does not prove or disprove a mandatory condition, so the verdict stays "missing evidence". Otherwise a guess could make an option look feasible. Assumed figures may still rank options that already qualify, and the result says so.

Preferences with the same rank that favor different options produce a shortlist and a question. The tool does not weight them, because weights would hide a choice that belongs to the planner.
