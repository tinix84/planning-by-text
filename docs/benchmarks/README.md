# Milestone benchmarks

| Benchmark | Status on 2026-12-23 |
|---|---|
| Estimate error (R9) | Scoring works and ran on synthetic data. **Not demonstrated**: it needs finished projects with real actual hours. |
| Working time (R7) | Kit and scoring are ready. **Not run**: it needs two people. |

## Estimate error

`node src/cli.ts replay <history folder>` replays jobs in start order. Only jobs finished before a case started count as evidence. The benchmark is the median actual effort of those jobs.

By default the other side is the tool's own lesson-adjusted estimate. To test an assistant instead:

1. For each case run `replay <folder> --case <task>` and give the assistant only that output. It hides the case's actual hours and lessons.
2. Write its answers to a CSV with the columns `task,hours`, and commit the file before anyone looks at the actual hours.
3. Score with `replay <folder> --estimates <file.csv>`.

Recorded synthetic run, `examples/replay`:

| Case | Actual | Lesson-adjusted | Median benchmark |
| --- | --- | --- | --- |
| J1.setup | 4.5 h | - | - |
| J2.setup | 6 h | 4.5 h | 4.5 h |
| J3.setup | 3.5 h | 4.25 h | 5.25 h |
| J4.setup | 7 h | 6 h | 4.5 h |
| J5.setup | 4 h | 4.25 h | 5.25 h |
| J6.setup | 8 h | 4 h | 4.5 h |
| J7.setup | 4 h | 5.38 h | 5.25 h |
| J8.setup | 6 h | 6.25 h | 4.5 h |

Mean absolute error on 7 common cases: 1.3 h against 1.89 h
Coverage: 7 against 7 of 8
PASS: Lower mean error and at least equal coverage.

The data was written by hand with documented lessons in it, so the lower error is expected by construction. It shows that the scoring works. It is no evidence about real projects.

## Working time

Follow [the pilot kit](time-pilot/README.md), then run `node src/cli.ts pilot <runs.csv>`.
