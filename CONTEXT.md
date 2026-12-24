# Planning by Text

Plain-text resource planning for a matrix organisation: project managers write the **demand** for work, line managers write the **supply** of people, and the tool reconciles the two per role and per month.

## Language

### Structure

**Plan**:
The set of all plan files under one root folder, merged into a single model. Line order carries no meaning. File placement supplies the default booking status.
_Avoid_: project file, schedule

**Root**:
A top-level node of the work tree (a customer project, a technology programme, an internal activity), declared once in the registry.
_Avoid_: project (when the tree level matters), program

**Node**:
Any element of the work tree, addressed by a dotted **path** such as `ALPHA.filter.test`; a root is a node with no parent.
_Avoid_: item, element, WBS entry

**Task**:
A leaf node that carries demand.
_Avoid_: ticket, issue, activity

**Registry**:
The declarations of roots, people, roles and calendars that every other line refers to.
_Avoid_: master data, config

**Window**:
The date interval in which a node's work may happen; inherited from the parent unless narrowed.
_Avoid_: duration, timeframe

### Before the plan

**Brief**:
A desired outcome with its mandatory conditions, preferences, forecasts and options, kept in its own file outside the plan.
_Avoid_: spec, request

**Mandatory condition**:
A limit or target that rules an option out when it is not met.
_Avoid_: requirement, preference

**Preference**:
What decides between options that meet every mandatory condition.
_Avoid_: goal, soft constraint

**Forecast**:
An expected quantity, such as daily sales. It is not a target.
_Avoid_: target, assumption

**Option**:
One way to reach the outcome, with its figures and its route.
_Avoid_: scenario (that is a what-if on the brief), solution

**Route**:
The steps of an option, linked backward from the outcome to the first action.
_Avoid_: plan (nothing is planned until an option is selected)

**Verdict**:
Whether an option is feasible, infeasible, or missing evidence against the mandatory conditions.
_Avoid_: score, rating

**Lead time**:
Working days that must pass after a step before the next one can start, such as delivery.
_Avoid_: duration (that is the step itself)

**Spread**:
How far a step's work and waiting time may fall below or rise above the estimate, as factors.
_Avoid_: tolerance, buffer

**Risk**:
An event that may or may not happen and then adds waiting time after a step.
_Avoid_: spread (that always applies)

**Lever**:
One possible change to a route, with its cost, that could bring the outcome forward or make it safer.
_Avoid_: option (that is a whole route), suggestion

**Critical path**:
The chain of steps that decides the finish at the estimates. A delay in any of them moves the finish.
_Avoid_: longest path

**Big rock**:
One of the few steps that together hold 80% of the time on the chains that decide the date.
_Avoid_: milestone, bottleneck

**Promised date**:
The date by which the outcome is reached in an agreed share of simulated runs, normally 80%.
_Avoid_: estimate, deadline

**P10, P50, P90**:
The values that 10%, 50% and 90% of the simulated runs stay at or below, for the finish, the hours or the money.
_Avoid_: best, likely and worst (those are the inputs)

**Joint chance**:
The share of runs that meet the date and the money available, both at once.
_Avoid_: confidence (that is the share the planner asks for)

**Funds**:
The money available for the whole route: hours, purchases, risks and levers.
_Avoid_: budget (that is for the levers only)

**Need**:
Something a law or a user demands of the product, with its source. It is the start of a trace.
_Avoid_: mandatory condition (that chooses between options)

**Requirement**:
A statement about the product that a test can pass or fail. It comes from a need or from another requirement.
_Avoid_: need, demand (that is hours of work)

**Trace**:
The links from each need to its requirements, and from each requirement to the steps that design it and test it.
_Avoid_: matrix

**Release step**:
The step that may only happen when every test in the trace is done, such as signing a declaration.
_Avoid_: outcome

**Proposal**:
An edited copy of a plan that changes nothing until the planner accepts it.
_Avoid_: draft (that is a new plan from a brief)

### Demand

**Demand**:
Hours of work a task needs from a role, spread over the task's window.
_Avoid_: requirement, need, request

**Effort**:
The total hours a task needs, as estimated up front.
_Avoid_: work, cost, estimate (alone)

**Remaining effort**:
The hours a task still needs from now on, as judged by the people doing it; replaces effort in the computation once set.
_Avoid_: ETC, to-go, backlog

**Role**:
A kind of skill that supplies or demands hours (POW, DSP, CONN.SW); people have a primary role and optional secondary roles. A booking on a task supplies a role that the task needs and the person has; any other booking supplies the primary role.
_Avoid_: function, discipline, competence

**Competency**:
A specific area of knowledge or ability that a person can demonstrate at an assessed level.
_Avoid_: role, capacity

**Qualification profile**:
A set of minimum competency levels needed for particular work. A profile does not supply hours.
_Avoid_: planning role, job title

**Assessment**:
A person's recorded competency levels and active state. An absent assessment means that the person's level is unknown.
_Avoid_: capacity, qualification profile

**Coverage**:
The share of a profile's positive competency requirements that a person's assessment meets.
_Avoid_: weighted score, availability

### Supply

**Person**:
An individual whose time can be booked; identified by an id, not by name.
_Avoid_: resource, FTE, employee

**Capacity**:
The share of full time a person is available for planned work, possibly varying over time.
_Avoid_: availability, utilisation

**Calendar**:
The conversion from percentages to hours for a location (hours per day, hours per month).
_Avoid_: shift, working-time model

**Booking**:
A statement that a person spends a share of their time on a node within a window.
_Avoid_: allocation, assignment, reservation

**Pool**:
A booking on a non-leaf node: hours that any task beneath it may draw on.
_Avoid_: budget (that is effort on a parent)

**Pin**:
A booking beneath a pool of the same person; it consumes the pool's hours and never adds to them.
_Avoid_: sub-allocation, override

**Requested booking**:
A booking written by the demand side, not yet agreed by the person's line manager.
_Avoid_: tentative, soft booking

**Confirmed booking**:
A booking written by the supply side.
_Avoid_: hard booking, committed

**Unspecified booking**:
A booking without a stated request or confirmation state.

**Forecast supply**:
Hours represented by confirmed, requested, and unspecified bookings after exact confirmations replace matching requests.

**Load**:
A person's booked hours in a month divided by their capacity hours in that month.
_Avoid_: utilisation, occupation

### Reality

**Baseline**:
A frozen version of the plan used as the reference for variance.
_Avoid_: snapshot, version

**Actuals**:
Hours really spent, imported from the system of record; never typed into the plan.
_Avoid_: bookings (those are planned), timesheet

**Lesson**:
A documented reason why a finished job took extra hours, with its source and the site fact it depended on.
_Avoid_: comment, guess

**Result**:
A recorded outcome of a trial. Only a result demonstrates a mandatory condition.
_Avoid_: check (that is planned), evidence

**Variance**:
Actuals plus remaining effort, minus baseline effort.
_Avoid_: deviation, overrun

**Slack**:
Working time between the end of a task's window and the start of the next task, or the end of its parent. A waiting time, such as a delivery, looks the same.
_Avoid_: buffer, float

**Suggestion**:
A line the tool proposes (a booking or a changed window) that only enters the plan when a person pastes it.
_Avoid_: auto-schedule, leveling result
