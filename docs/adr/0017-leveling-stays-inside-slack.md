# Leveling stays inside available slack

Date: 2026-12-23.

By default, `pbt level` does not move a project's end date. It suggests shifts inside the available slack and lists the work that does not fit. This is resource smoothing; [resource leveling](https://www.apm.org.uk/resources/find-a-resource/difference-between-resource-smoothing-and-resource-levelling/) in the strict sense may extend the project.

Tasks are placed in order of priority, then by the most critical path, as [TaskJuggler](https://taskjuggler.org/manual/TaskJuggler_Internals.html) does. The result is a heuristic and may not be the best possible plan. As in ADR 0005, the command only suggests lines.

A task moves only until its next task starts, so no suggestion pushes another task and each one can be judged alone. A first version also pushed later tasks. In the three-project example, one small shortage then moved a whole chain and squeezed the final test into two weeks. The price is that some work is reported as not fitting although a longer chain of moves could solve it.

The tool cannot tell slack from a waiting time such as a delivery, so it names every gap that a move uses. `!1` is the highest priority, and work without a mark comes last. Work before an urgent task is as urgent as that task.
