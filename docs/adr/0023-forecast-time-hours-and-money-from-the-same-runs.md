# Forecast time, hours and money from the same runs

Date: 2026-12-24.

The planner asked for P10, P50 and P90 for time, resources and money, as totals and over time. Every simulated run now also adds up its hours and its money, and the results are read from the same 2,000 runs. Separate simulations could not say how often the date and the money are met together. NASA calls this the [joint confidence level](https://www.nasa.gov/pdf/394931main_JCL_FAQ_10_12_09.pdf).

Money has four sources: hours times the rate of the role, purchases tied to a step, the cost of a risk in the runs where it happens, and the levers that are taken. `funds` is the limit for all of it. `budget` keeps its meaning: it limits the levers only.

Choices that keep the model small:

- The hours of a step fall evenly on its working days. A spread on a step changes its hours and its waiting time by the same factor. A risk adds waiting time and its own cost, and no hours.
- A purchase is paid a stated number of working days after the work of its step. Taken levers are paid on the first day.
- A role without a rate counts as free, and the answer says so. An external party that is paid by invoice gets `rate X 0` and a purchase.
- Percentiles are taken for each week, each month and the total separately. They do not add up, so the page never sums them.

The ranges are probably too narrow, because risks and spreads are drawn independently (ADR 0020). One late supplier who delays several orders is not modelled. Materials with quantities and stock, and the peak load per role, are not part of this decision.
