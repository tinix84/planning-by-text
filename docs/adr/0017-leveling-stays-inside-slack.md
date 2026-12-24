# Leveling stays inside available slack

Date: 2026-12-23.

By default, `pbt level` does not move a project's end date. It suggests shifts inside the available slack and lists the work that does not fit. This is resource smoothing; [resource leveling](https://www.apm.org.uk/resources/find-a-resource/difference-between-resource-smoothing-and-resource-levelling/) in the strict sense may extend the project.

Tasks are placed in order of priority, then by the most critical path, as [TaskJuggler](https://taskjuggler.org/manual/TaskJuggler_Internals.html) does. The result is a heuristic and may not be the best possible plan. As in ADR 0005, the command only suggests lines.
