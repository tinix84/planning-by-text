# Example plans

Every company, person and project here is invented. Use the plans to learn the language, to try the report, and to check that an assistant reads a plan correctly.

| Plan | Situation | What the tool should tell you |
| --- | --- | --- |
| `matrix-rd` | Nine people share three hardware projects. | Three people are overbooked, and one of them is booked during leave. Seven project and role pairs lack hours; Heron's mechanical work lacks the most. |
| `office-move` | Three people move an office on a fixed date. | Nothing: every month balances, and extra bookings cover the two moving days. |
| `mid-project` | A software project read on 15 June 2027. | One late task has no working days left, development and testing lack hours, and one reviewer lacks the required security level. |
| `broken` | A plan full of plausible mistakes. | Ten errors, including a mistyped project, an impossible date and a dependency cycle. |
| `changes` | A website relaunch where requests, roles and dates moved. | A half-confirmed request counts twice, a second role covers the icon set, a budget is exceeded, and a slipped predecessor leaves the launch without dates. |

Three examples start before the plan, from a brief: `coffee` (a kiosk), `house` (a family house) and `board` (a small electronic board that needs CE marking). Each has a `.sim` file for `pbt simulate`. `board` also has a `.trace` file, which leads from each rule to its requirement, design step and test. [The recorded rounds](../docs/runs/planning-rounds.md) improve all three, one change at a time.

```sh
node src/cli.ts simulate examples/house/house.sim
node src/cli.ts trace  examples/board/board.trace
node src/cli.ts lint   examples/matrix-rd
node src/cli.ts report examples/matrix-rd -o plan.html
node src/cli.ts lint   examples/mid-project --as-of 2027-06-15
node src/cli.ts level  examples/matrix-rd --as-of 2027-01-01
node src/cli.ts match  examples/mid-project --task PORTAL.review
```

`test/examples.test.ts` fixes the expected findings, so a change in the calculations shows up there.
