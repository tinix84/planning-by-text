# Agent guide

Planning by Text: a plain-text language and TypeScript tool for resource planning (demand per role vs supply per person). Read `CONTEXT.md` for vocabulary and `docs/adr/` before changing behaviour.

## Commands

- `node src/cli.ts lint <dir>`: parse and lint a plan folder
- `node src/cli.ts report <dir> -o plan.html`: self-contained HTML report
- `node src/cli.ts xlsx <dir> -o plan.xlsx`: spreadsheet export
- `node src/cli.ts level <dir>`: suggest dates and bookings that fit; writes nothing
- `node src/cli.ts compare <file.brief>`: compare the options in a brief
- `node src/cli.ts simulate <file.sim>`: chance to meet the date, and which change helps most; `--work page.html` writes the interactive page
- `node src/cli.ts trace <file.trace>`: V-model check from each need to its requirement, design step and test
- `node src/cli.ts -h`: all commands, including `estimate`, `draft`, `review`, `diff`, `slots`, `history`, `replay`, `pilot`
- `node src/cli.ts mcp <folder>`: serve the folder to an AI assistant over MCP (stdio)
- `node tools/coffee-walkthrough.ts -o docs/runs/coffee-walkthrough.md`: rerun and record the assistant walkthrough
- `node tools/planning-rounds.ts -o docs/runs/planning-rounds.md`: rerun and record the house, coffee and board rounds
- `node --test`: run tests (Node 22.18+, no build step: only erasable TypeScript syntax, imports end in `.ts`)

## Rules

- Never commit real planning data (names, allocations). `legacy/` and `data/` are git-ignored; tests use synthetic fixtures.

## Agent skills

- Planning assistant (brief, options, draft, revision, lessons): follow `docs/agents/planning-assistant.md`
- To plan from the WHY backward and improve the plan in rounds: follow `.claude/skills/plan-backward/SKILL.md`
- To run a planning job stage by stage with saved outputs, start at `icm/AGENTS.md`
- Issue tracker: GitHub Issues in `tinix84/planning-by-text`, see `docs/agents/issue-tracker.md`
- Triage labels: `docs/agents/triage-labels.md`
- Domain docs: `docs/agents/domain.md`
- Plan: design map [issue 14](https://github.com/tinix84/planning-by-text/issues/14), v1 spec [issue 15](https://github.com/tinix84/planning-by-text/issues/15), planning assistant [issue 16](https://github.com/tinix84/planning-by-text/issues/16). `.scratch/` holds historical records only
