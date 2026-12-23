# Edit plans over MCP, through proposals

Date: 2026-12-23.

`pbt mcp <folder>` serves one folder of planning text to an AI assistant over the Model Context Protocol. The planner and the assistant iterate on the text itself. This keeps ADR 0001: files stay the single source of truth, and the server stores no plan of its own.

The assistant edits by quoting text and replacing it. We rejected tools such as "move task" or "add booking". Each would repeat a part of the language, and the language would then have two grammars to maintain.

Every edit goes into a proposal, which extends ADR 0014. A proposal is an overlay in the private folder `.pbt/`, so the plan can be checked as it would become. Accepting writes it to the real files. The server refuses when the proposal adds errors or when a file changed in the meantime. Errors that were already in the plan do not block it. The previous contents are kept, because real plans often live outside git.

The server cannot prove that the planner approved. It marks accepting as destructive, so that the client can ask, and it records the approval that the assistant quotes. Do not set `pbt_accept` to always allow.

The server uses stdio and runs on the planner's computer. It opens no port and makes no network calls. The assistant that uses it does send what it reads to its model provider. Paths outside the folder are refused, including through links.

The commands of the CLI and the server share one implementation. Benchmarks stay in the CLI, because they are not part of an iteration.
