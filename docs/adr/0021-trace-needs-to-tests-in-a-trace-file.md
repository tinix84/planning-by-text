# Trace needs to tests in a trace file

Date: 2026-12-24.

`pbt trace` checks a V-model: each need leads to requirements, and each requirement to the route steps that design it and test it. The first use is a board that needs CE marking, where the maker must be able to show conformity.

The trace is a separate `.trace` file that points at the steps of a brief. A brief has a few mandatory conditions that choose between options. A product has many requirements that do not, and they would hide that choice. The steps are not repeated, so the order comes from the real `after:` links. The tool can therefore find a test that may run before its design is finished, and a release that does not wait for a test. A traceability table kept by hand cannot find either.

A need must state its source. A rule that was checked and does not apply is written as `exclude`, with its reason, so that a missing rule never looks like a forgotten one. In the board example this matters: the Low Voltage Directive starts at 75 V DC, so it does not apply to a 24 V board, while safety still does.

Some steps must not happen before the release, such as the first sale. Others can, such as an early order of parts. The route does not show the difference, so the trace names the first kind in `hold:`. The answer lists every other step that has no order against the release.

A planned test proves nothing. Only a `result` line shows a requirement, and the latest one counts, as with trial results in ADR 0014.

The tool checks links, not law. It cannot tell whether a rule is missing or a requirement is strict enough.
