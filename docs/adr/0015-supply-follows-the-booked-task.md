# Supply follows the booked task

Date: 2026-12-23.

A booking on a leaf task supplies the roles that the task needs and the person has. If the person has several of them, the task's shares divide the hours. If the person has none, or the booking is on a project or group, the hours supply the person's primary role. We rejected fixed splits such as `role:POW:70%,SYS:30%`, because they go out of date whenever the work changes.

Hours on days when a person has zero capacity cover no demand. They still count in the person's load, and W101 and W102 still report them.

Work with `left:` or `done:` starts at the as-of date, so only booked days from that date on can cover it. A month's shortfall is the larger of two figures: all demand minus all supply, and remaining work minus the supply still to come. Tasks without stated progress keep the monthly comparison, because splitting them at the as-of date would report gaps that depend only on the day the report is run.

This refines the supply rule in ADR 0010.
