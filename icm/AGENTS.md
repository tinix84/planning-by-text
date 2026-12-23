# Planning workspace

This folder runs one planning job from the first description to the lessons learned.
It follows the Interpretable Context Methodology (ICM, https://arxiv.org/abs/2603.16021): each numbered folder is a stage, and its files say what to load and what to write.

## Folder map

- `CONTEXT.md`: which stage handles which request
- `_config/planner.md`: settings that stay the same for every run
- `stages/0N-name/CONTEXT.md`: the contract of one stage (inputs, process, outputs)
- `stages/0N-name/output/<run>/`: what the stage wrote for one run

## Rules

- Read `CONTEXT.md`, then only the contract of the stage you are in and the inputs it lists.
- `<run>` is a short lowercase name with hyphens, such as `coffee-kiosk`. Use the same name in every stage.
- Paths in the contracts start at the repository root. Run the commands from there.
- A stage reads the previous stage's output and writes only to its own `output/`. Stage 07 also writes to the history folder.
- The planner may edit any output. Read it again from disk before the next stage.
- When an earlier output changes, rerun the later stages that depend on it.
- Stop at every checkpoint until the planner decides.
- Everything under `output/` is git-ignored because it can hold real planning data. Never force-add it.
- The rules of the method live in `docs/agents/planning-assistant.md`. The contracts point to its sections and do not repeat them.
- When the `pbt_` MCP tools are connected and serve this repository, use them instead of the commands. In stage 06 a proposal then replaces the `proposed-<change>/` copy. Still write the comparison page with the command.
