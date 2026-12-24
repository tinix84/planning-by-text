# planning-by-text

Resource planning as plain text. Project managers write **demand** (effort per role), line managers write **supply** (people, capacity, bookings), and `pbt` reconciles the two per role and per month: lint, a self-contained HTML report, and a spreadsheet export.

```
# registry.pbt
calendar CH 8h/d 164h/m
role POW "Power electronics"
role DSP "Digital signal processing"
person  @alice "Alice Example" cap:100% role:POW loc:CH
project +ALPHA "Alpha charger" 2024-01..2024-06

# projects/ALPHA.pbt  (demand, written by the PM)
+ALPHA.pfc.design "PFC design" ~328h ?POW 2024-01..2024-02
+ALPHA.pfc.test   "PFC test"   ~164h ?POW:50% ?DSP:50% after:.design
@bob +ALPHA.pfc.test 50%                       # a booking here = requested

# teams/POW.pbt  (supply, written by the line manager)
@alice +ALPHA 100% 2024-01..2024-03            # pool on the project
@alice +ALPHA.pfc.design 120% 2024-02          # pin: consumes the pool, never adds
@alice cap:50% 2024-07..2024-12                # part-time from July
```

| Sigil | Meaning | | Sigil | Meaning |
|---|---|---|---|---|
| `@` | person | | `~` | effort (`h`, `d`, `pm`) |
| `+` | work path `ROOT.node.task` | | `%` | load / capacity |
| `?` | role demand (`?HW:60%`) | | `..` | date range, inclusive at written precision |
| `#tag` | tag | | `"…"` | human title |
| `after:` `left:` `done:` `status:` `!1` | attributes | | `# ` / `//` | comment |

Dates: `2024-03`, `2024-Q2`, `2024-W10`, `2024-03-15`, `2024-03..+3m`. ISO only; impossible dates are errors.

Week 53 must exist in the named ISO year. For example, `2020-W53` is valid and `2021-W53` is an error. Ranges accept one `..` separator and at least one endpoint. Relative durations must be positive integers with an explicit start and a representable end date.

Declare every referenced planning role once, for example `role CONN.SW "Connection software"`. Role IDs are case-sensitive. `role:CONN.SW` and `?CONN.SW` require that exact declaration. Forward declarations and declarations in separate files are valid. Importers can generate these declarations from existing references. Review generated IDs for spelling errors.

## Competencies and qualification profiles

Planning roles group hours. Qualification profiles define minimum competency levels. A person can match several profiles while supplying each booking's hours once.

```text
competency CIRCUITS "Circuit design"
competency REVIEW "Design review"
profile Senior_HW "Senior hardware" CIRCUITS:3 REVIEW:2
assessment @alice active:true CIRCUITS:4 REVIEW:1
+ALPHA.pfc.design ~328h ?POW profile:Senior_HW
```

Levels are integers from 0 through 4. Positive profile levels are requirements. Assessment zero or an absent value means not assessed. Profile zero means not required.

`profile:` is optional on work nodes. Children inherit it through implicit parents. An explicit child profile replaces the inherited profile. It is independent of `?POW` and `role:POW`.

Direct bookings produce W111 for below-minimum levels, W112 for unknown assessments, and W113 for an inactive assessment. These checks retain booking hours. A pool does not imply that its person performs every descendant task.

```sh
node src/cli.ts match data/plan --profile Senior_HW
node src/cli.ts match data/plan --task ALPHA.pfc.design
node src/cli.ts match data/plan --profile Senior_HW --include-inactive
```

Matching prints JSON with one result per person and one check per positive requirement: `meets`, `below`, or `unknown`. Coverage is requirements met divided by positive requirements. Unknown assessments remain in the denominator. Empty profiles have no coverage value. Results sort by coverage, then person ID. Inactive people are excluded by default. People without an assessment remain visible with unknown levels. Matching checks qualifications and does not assign bookings or calculate available capacity.

Import a competency workbook into a new private snapshot:

```sh
node tools/import-competencies.ts data/source/matrix.xlsx data/plan -o data/plan/competencies.pbt --aliases data/aliases.json
```

The importer reads only `Fähigkeitsmatrix_new`. It uses the `Name`/`active` header row for competency names, `ROLE` rows for minimum levels, and assessed rows for people. Header whitespace is normalized. Expert annotations in the top summary row are excluded. Competency and profile IDs use sanitized labels. Empty or colliding IDs, invalid levels, and invalid active flags stop the import.

People must already have plan IDs. A unique normalized full-name match links an assessment to that ID. Unmatched or ambiguous names remain unassessed. Optional aliases use an exact matrix name, for example `{"bob":"Robert Example"}`. Duplicate matrix names and one matrix row linked to multiple plan IDs require correction before import. Matrix-only people are not added to the plan automatically.

The importer creates missing planning role declarations from existing references. It retains pre-existing date errors for lint and reports their count. It writes one new file and refuses overwrites. The workbook and existing plan files remain unchanged. On refresh, import against the original plan inputs without the previous snapshot, and review the new snapshot before replacing the selected input. Keep real snapshots and aliases under ignored `data/` or `legacy/`.

## Defaults and booking status

Set node defaults with `loc:` and `role:`. Children inherit them through implicit nodes. Tags combine without duplicates. Explicit child roles or `loc:` replace the corresponding default.

```
calendar DE 6h/d 150h/m
project +ALPHA "Alpha charger" 2024-01..2024-06 loc:CH role:POW ~1000h
+ALPHA.group loc:DE ?DSP #lab
+ALPHA.group.task ~1pm left:2d
```

Task effort and `left:` use the node calendar for days and person-months. Without a selected calendar, defaults are 8 h/day and 164 h/month. Declare each selected calendar in the registry. Booking hours use the person's calendar.

All active bookings count as forecast supply. A booking on a task supplies the role that the task needs, if the person has that role. Other bookings supply the person's primary role. Hours booked while someone has no capacity stay visible but cover no demand. With `--as-of`, only bookings from that date on cover work with `left:` or `done:`. The report separates confirmed, requested, and unspecified hours. Pins retain their status while consuming their pool. Spreadsheet Hours includes the same status totals.

To confirm a request, add the same booking under `teams/` or use `status:confirmed`. Each confirmation replaces one request with identical person, path, percentage, and resolved dates. Partial matches stay separate. I202 identifies the replaced request. Source files retain both lines, while calculated views count the active confirmation once.

## Usage

The HTML report opens with its conclusion: who is overbooked, which roles lack hours, and any errors in the files. Click a finding to jump to the row behind it. Three views follow:

- **People** shows booked hours as a share of capacity per month. Expand a person to see hours per project, then per booked task. A pin counts inside its pool, so hours never appear twice.
- **Projects** shows the hours missing per month. Expand a project to see each role and the people booked. A project keeps a role's gap even when its total booked hours cover the total need.
- **Schedule** shows the work tree as a timeline, with dates, estimate, hours left, roles and predecessors.

Search matches names, paths, titles and roles in every view, and keeps the parents of each match visible. **Only problems** keeps overbooked people, projects with gaps, and work without possible dates. Hover over a month to see confirmed, requested and unspecified hours. The linter's messages, with codes and line numbers, are at the bottom. Scenario reports can carry a list of unverified assumptions.

Try it on the invented plans in [`examples/`](examples/README.md).

Requires Node 22.18+ (TypeScript runs natively, no build step).

```sh
npm install
node src/cli.ts lint   test/fixtures/basic            # exit 1 on errors
node src/cli.ts report test/fixtures/basic -o plan.html
node src/cli.ts xlsx   test/fixtures/basic -o plan.xlsx
node src/cli.ts level  examples/matrix-rd --as-of 2027-01-01
npm test
```

`level` suggests how to make remaining work fit and writes nothing. It places tasks by priority (`!1` first, no mark last), then by the longest chain of work behind them. A task keeps its dates if booked and free hours cover it. Otherwise it gets the smallest change of dates that fits before the next task and the end of its parent. The output has:

- changed task lines, with a note when a move uses time before a later task, which may have been a waiting time
- booking lines with `status:requested`, in steps of 5%, for people who have the role and are not below the task's qualification profile
- work that does not fit, people booked above capacity, and work left out

Suggestions belong together, because each task is placed after the ones before it. Started work moves only if it states its progress with `left:` or `done:`. The result is one workable proposal and may not be the best one.

Migrating legacy data (`resources.md` allocation list + effort spreadsheet):

```sh
node tools/import-legacy.ts resources.md effort.xlsx -o data/plan [--root ROOT] [--window 2025-01..2025-12]
node src/cli.ts lint data/plan
```

The importer keeps legacy mistakes (typos, impossible dates, unknown projects) so the first lint shows them. Keep real planning data in `data/` or `legacy/`: both are git-ignored.

New spreadsheet imports include one declaration per referenced role. This does not rewrite existing imported files.

## From a brief to compared alternatives

Before a plan exists, describe the outcome and the options in a `.brief` file. Ask your assistant (Claude Code, Codex) to follow `docs/agents/planning-assistant.md`, or write the file yourself. The tool makes no model calls. It checks the file, does the arithmetic and gives each option a verdict.

```
brief KIOSK "September coffee kiosk"
outcome "One operator serves fresh coffee through the morning rush"
measure price "Equipment price" unit:CHF
measure cups  "Cups served in 15 minutes" unit:cups
measure cup_cost "Supplies per cup" unit:CHF
measure total "Total cost" unit:CHF = price + cup_cost * cups_day * days
must cap  price <= 1000 "Equipment within the cap" source "Brief"
must rush cups  >= ?    "Serve the morning rush"          # open target: becomes a question
prefer cheap min total "Low total cost" !1
forecast cups_day 80
assume days 100
role OPS
option BATCH "Batch brewer"
value BATCH price 950 source "Quote of 3 May"
value BATCH cup_cost 0.25 assumed "Supermarket price"
value BATCH cups ? "Time a trial"
+BATCH.open  "Open"  ~0h ?OPS after:.trial                # steps are ordinary plan lines
+BATCH.trial "Trial" ~0.25h ?OPS
```

```sh
node src/cli.ts compare examples/coffee/kiosk.brief
node src/cli.ts compare examples/coffee/kiosk.brief --set cap=1200      # what-if; the file is unchanged
node src/cli.ts compare examples/coffee/kiosk.brief -o alternatives.html
```

An option is infeasible when a sourced figure misses a mandatory condition. It is missing evidence when a figure or target is unknown or only assumed. A `must` without a measure is listed as not compared. Preferences rank the feasible options, `!1` first. Preferences of equal rank that disagree produce a shortlist and a question. `staff_h` is a built-in measure: the total effort of a route's steps. Formulas accept `+ - * /` and parentheses. Yes/no conditions use `unit:yes/no` with `= yes`.

### From the selected option to the next project

```sh
node src/cli.ts estimate kiosk.brief --history history            # ground efforts in past work
node src/cli.ts draft    kiosk.brief --option BATCH -o plan       # latest dates, backward from the final date
node src/cli.ts draft    kiosk.brief --option BATCH -o plan --start 2027-08-09   # when to start each step
node src/cli.ts review   plan --brief kiosk.brief --history history
node src/cli.ts diff     plan proposed                            # nothing is saved without --accept
node src/cli.ts slots    trial.slots                              # clock times for one event
node src/cli.ts history  history --import hours.xlsx              # repeated imports change nothing
```

[The recorded walkthrough](docs/runs/coffee-walkthrough.md) shows each command with its output.

| In a brief | Meaning |
|---|---|
| `start_by:2027-08-27` on a drafted task | its latest start that can still meet the final date, with no margin left |
| `must opening by 2027-09-01 "..."` | final date; the draft works backward from it |
| `fact outlet yes`, `no` or `?` | site condition that past lessons may depend on |
| `checks:rush,decaf` on a step | mandatory conditions this step tests |
| `lead:5d` or `lead:?` on a step | working days that followers wait after it |
| `crew:3` on a step | three people work on it together; the effort is their total |
| `same_day:yes` on a step | done on the day of the step that needs it |
| `like:machine_setup` on a step | kind of past work to compare with |

### Is the date realistic, and what would help most?

A `.sim` file names a route, says what is uncertain, and lists changes you could make:

```
simulate house.brief option:MASONRY start:2027-01-04 confidence:80%
budget 35000 unit:CHF
spread +MASONRY.permit 0.8..1.5 "Speed of the permit office" assumed "Depends on the town"
risk OBJECTION +MASONRY.permit 30% +40d "A neighbour objects" assumed "Not asked yet"
lever TENDER "Get quotes while the permit office decides" cost:0 assumed "Quotes stay valid"
+MASONRY.tender "Get quotes" ~80h ?ARCH lead:20d after:.design     # replaces this step when the lever is taken
take TENDER source "Family meeting, 5 January"                     # decided
```

It can also state what the route costs. These lines go above the first lever, and a `buy` line can also stand below a lever, to replace a purchase or add one:

```
funds 117000 assumed "What the maker can spend"                    # for the whole route; budget is for the levers only
rate HW 90 assumed "Salary and overheads"                          # money for one hour of a role
buy PARTS +USB.parts 1500 0.9..1.3 pay:30d "Slow parts" assumed "No quote yet"    # paid 30 working days after the work of that step
risk EMISSION +USB.emclab 40% +45d cost:8500 "Test fails" assumed "Guess"         # paid only in the runs where it happens
```

```sh
node src/cli.ts simulate examples/house/house.sim                         # nothing is saved
node src/cli.ts simulate examples/house/house.sim --take WINDOWS,TENDER   # what-if
node src/cli.ts simulate examples/house/house.sim --take WINDOWS,TENDER --brief improved.brief
```

To work on the plan by hand, write the interactive page and open it in a browser:

```sh
node src/cli.ts simulate examples/board/board.sim --work board.html
```

The goal is on top and time runs down to the first action. Each block is as tall as the days it takes, and the biggest ones are numbered. "Walk back from the goal" goes from each step to the one before it. Take a change, correct a step or add a missing one, and the dates are calculated again. A third view shows the PERT network with slack and the critical path. A fourth shows P10, P50 and P90 for the finish, the hours and the money, with the curves over time, and lets you change rates and prices. Changes on the page are what-ifs: copy the changed lines back to keep them ([ADR 0022](docs/adr/0022-work-on-a-route-in-the-browser.md)). `-o` writes a page to read, which has the PERT network too.

The answer shows the date you can promise, the steps that decide it, the facts worth asking about first, and the changes ranked by effect. Step, `spread` and `risk` lines below a `lever` belong to that lever. Above the first lever, a step line replaces the brief's line for the simulation only, for example to assume an unknown lead time. A spread is a pair of factors on the work and the waiting time. Its draws peak at the estimate. A risk adds working days after its step. Two levers that change the same thing cannot be combined.

P10, P50 and P90 for the finish, the hours and the money come from the same runs, so a run that is late is also expensive where that follows from the plan. This gives the chance to meet the date and the money together, which is lower than either chance alone ([ADR 0023](docs/adr/0023-forecast-time-hours-and-money-from-the-same-runs.md)).

Each role counts as one team that does one step at a time. With up to ten open levers, every combination within the budget is tried, so you can see whether taking the largest effect first costs more than needed ([ADR 0020](docs/adr/0020-improve-routes-by-simulation-and-ranked-levers.md)). [The recorded rounds](docs/runs/planning-rounds.md) show a house, a coffee kiosk and an electronic board.

### Is every need designed and tested?

A `.trace` file is a V-model on top of a route. It leads from each need to requirements, and from each requirement to the steps that design it and test it:

```
trace board.brief option:USB release:.declare hold:.sell
need    DISTURB "Does not disturb radios" source "EMC Directive 2014/30/EU, Annex I(1)(a)"
exclude LVD "Starts at 75 V DC; the board stays below 24 V" source "European Commission"    # checked, does not apply
req     EMIT   "Emissions stay below class B of EN 55032" from:DISTURB verify:.emclab
req     GROUND "An unbroken ground lies under every fast signal" from:EMIT design:.layout verify:.review
result  GROUND pass 2027-03-19 source "Review minutes"
```

```sh
node src/cli.ts trace examples/board/board.trace                          # exit 1 when there is a gap
node src/cli.ts trace examples/board/board.trace --brief improved.brief   # is it still complete after a change?
```

A requirement can come from a need or from another requirement. The answer names every gap: a need without a requirement, a requirement without a design step or a test, a test that can run before the design is finished, and a release that does not wait for a test. Name each step that must wait for the release, such as the first sale, in `hold:`. A held step that can happen earlier is a gap. Other steps without an order against the release are listed, but they are not gaps. The answer also lists which tests to repeat when a step changes, including the tests of later design steps that build on it. Only a `result` shows that a requirement is met. The tool checks links; it cannot tell whether a rule is missing ([ADR 0021](docs/adr/0021-trace-needs-to-tests-in-a-trace-file.md)).

Past work lives in a folder of `.past` files plus the imported `actuals.csv`:

```
job    SITE_A.setup kind:machine_setup planned:4h started:2027-03-01 finished:2027-03-02 outlet:no "Install at site A"
lesson SITE_A.setup 2h outlet:no "Fit an outlet" source "Technician's note"
result KIOSK.trial cups_15 20 2027-08-31 source "Trial sheet"
```

Log hours in a simple Excel file, such as [`examples/coffee/imports/hours.xlsx`](examples/coffee/imports/hours.xlsx). The first row of the first sheet names the columns; their order is free and other columns are ignored:

| Date | Person | Work item | Hours |
| --- | --- | --- | --- |
| 2027-03-01 | tom | SITE_A.setup | 4 |

Rows for the same person, day and work item add up. If one row is wrong, nothing is imported and the message names the row. A repeated import changes nothing. For each person, the file replaces the hours imported from Excel earlier, between that person's first and last date in the file, so keep adding to one file and import it again. Use one source per job: the same hours from an Excel file and from a CSV count twice. Keep real hours in `data/`, which is git-ignored.

A timesheet CSV works too, with the columns `entry,task,date,hours` and optionally `person` at the end. Its entry IDs make a repeated import harmless. A mapping file for other systems is not built ([ADR 0018](docs/adr/0018-actual-hours-use-a-neutral-csv.md)).

A `.slots` file holds clock times: `person @op role:OPS`, `resource BREWER`, `hours @op 2027-08-31 09:00-12:00`, `booked @op 2027-08-31 10:00-11:00 status:confirmed "Stock count"`, `need trial 2027-08-31 09:00-11:00 role:OPS BREWER`.

`pbt replay` and `pbt pilot` score the two milestone benchmarks. See [docs/benchmarks](docs/benchmarks/README.md).

| Code | Meaning in a brief |
|---|---|
| E001 / E003 / E005 | syntax error, missing source or repeated name / unknown name / figure stated twice |
| E006 / E007 | `after:` target missing in the route / steps or formulas that depend on each other |
| W201 | the outcome names an option |
| W202 | two options have the same steps, dependencies, roles and effort |
| W203 / W204 | an option has no steps / more than one step that nothing depends on |

## Iterate on a plan with an AI assistant (MCP)

`pbt mcp <folder>` lets an assistant work on the plan text in that folder over the [Model Context Protocol](https://modelcontextprotocol.io/docs/develop/connect-local-servers). You say what should change. The assistant proposes edits, shows which tasks and people they affect, and saves only after you approve ([ADR 0019](docs/adr/0019-edit-plans-over-mcp-through-proposals.md)).

Run `npm install` in this folder first, then add the server. Replace both paths with your own, and use full paths.

**Claude Desktop**: open Settings, Developer, Edit Config. Add this and restart the app.

```json
{
  "mcpServers": {
    "planning-by-text": {
      "command": "node",
      "args": ["C:\\path\\to\\planning-by-text\\src\\cli.ts", "mcp", "C:\\path\\to\\planning-by-text\\data"]
    }
  }
}
```

**[Claude Code](https://code.claude.com/docs/en/mcp)** and **[Codex](https://learn.chatgpt.com/docs/extend/mcp)**:

```sh
claude mcp add --scope user planning-by-text -- node "C:\path\to\planning-by-text\src\cli.ts" mcp "C:\path\to\planning-by-text\data"
codex mcp add planning-by-text -- node "C:\path\to\planning-by-text\src\cli.ts" mcp "C:\path\to\planning-by-text\data"
```

Then ask, for example: "Who is overbooked in March? Propose a way to fix it."

- Reading and proposing never change your files. Keep `pbt_accept` on manual approval in your assistant.
- Proposals, earlier file contents and reports are kept in a `.pbt` folder inside the served folder. To undo a saved proposal, copy its files back from `before`.
- The server runs on your computer and opens no port. The text it reads does go to the provider of the assistant you use.

## Lint codes

| Code | Meaning |
|---|---|
| E001 | syntax error or invalid demand, calendar hours, booking status, or role identifier |
| E002 | unknown root (with "did you mean") |
| E003 | unknown person, calendar, role, competency, or qualification profile |
| E004 | impossible date/week, malformed or reversed range, invalid duration, booking without dates |
| E005 | duplicate declaration or root budget |
| E006 / E007 | `after:` target missing / dependency cycle |
| E008 | overlapping capacity changes for one person |
| W101 | person load above capacity (per person: months and peak) |
| W102 | positive booking on a working day with effective zero capacity |
| W103 | path used by a booking but never declared as a task |
| W104 | role demand above supply (per root and role) |
| W105 | pins exceed their pool |
| W106 | child window outside parent, or blocked by parent/predecessor constraints |
| W108 | effort without any window (per root) |
| W109 | children's effort above the parent's budget |
| W110 | positive effort without remaining working days |
| W111 | booked person below a qualification profile's minimum competency level |
| W112 | booked person lacks a required competency assessment |
| W113 | booked person's assessment marks them inactive |
| I201 | active requested booking |
| I202 | request replaced by an exact confirmation |

## Docs

- `CONTEXT.md`: vocabulary
- `examples/`: invented plans to try
- `docs/adr/`: design decisions and their reasons
- [Issue 14](https://github.com/tinix84/planning-by-text/issues/14): design map, decisions and open questions
- [Issue 15](https://github.com/tinix84/planning-by-text/issues/15): v1 spec
- [Issue 16](https://github.com/tinix84/planning-by-text/issues/16): planning assistant requirements
- `icm/`: staged workspace for running a planning job with an agent
