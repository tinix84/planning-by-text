// P10, P50 and P90 for the finish, the hours and the money, all from the same simulated runs. Pure.
import { roleShares } from "./compile.ts";
import { fmt } from "./dates.ts";
import type { Network, Work } from "./schedule.ts";

export type Three = [number, number, number]; // P10, P50, P90
export type Purchase = { i: number; price: number; pay: number }; // paid `pay` working days after the work of step i
export type RunLog = { end: number; from: number[]; days: number[]; effort: number[]; paid: { day: number; amount: number }[] };
export type Forecast = {
  runs: number; end: Three; hours: Three; steps: Map<string, Three>; // last working day, as days from the start
  finish: { day: number; share: number }[]; // share of the runs that are done by that day
  weeks: { day: number; hours: Three; money: Three }[]; // cumulative, at the end of each week
  priced: boolean; money: Three; months: { label: string; money: Three }[]; dots: { day: number; money: number }[];
  funds?: number; onTime: number; withinFunds?: number; both?: number; fundsNeeded: number; // money that is enough in the agreed share of runs
  unpriced: string[]; // roles of the route without a rate
};

/** Hours fall evenly on the working days of a step. */
export function logRun(net: Network, work: Work[], from: number[], end: number, factors: number[], purchases: Purchase[], extras: { i: number; amount: number }[]): RunLog {
  const done = (i: number) => from[i] + work[i].days;
  return {
    end, from, days: work.map((w) => w.days), effort: net.steps.map((s, i) => (s.effort ?? 0) * factors[i]),
    paid: [...purchases.map((p) => ({ day: done(p.i) + p.pay, amount: p.price })), ...extras.map((x) => ({ day: done(x.i), amount: x.amount }))],
  };
}

const at = (sorted: ArrayLike<number>, share: number) => sorted[Math.max(0, Math.ceil(share * sorted.length - 1e-9) - 1)];
const three = (values: Float64Array): Three => { const s = values.slice().sort(); return [at(s, 0.1), at(s, 0.5), at(s, 0.9)]; };

export function forecast(net: Network, logs: RunLog[], o: { rates: Map<string, number>; priced: boolean; upfront: number; funds?: number; limit: number; confidence: number; date: (day: number) => number }): Forecast {
  const n = logs.length, rate = net.steps.map((s) => roleShares(s).reduce((sum, [role, share]) => sum + share * (o.rates.get(role) ?? 0), 0));
  const last = Math.max(...logs.map((l) => Math.max(l.end, ...l.paid.map((p) => p.day + 1)))), weekCount = Math.ceil(last / 5);
  const months: string[] = [], monthOf: number[] = [];
  for (let d = 0; d < weekCount * 5; d++) { const m = fmt(o.date(d)).slice(0, 7); if (months.at(-1) !== m) months.push(m); monthOf.push(months.length - 1); }
  const grid = (rows: number) => Array.from({ length: rows }, () => new Float64Array(n));
  const hourGrid = grid(weekCount), moneyGrid = grid(weekCount), monthGrid = grid(months.length), total = new Float64Array(n), hours = new Float64Array(n);
  const dayHours = new Float64Array(weekCount * 5), dayMoney = new Float64Array(weekCount * 5);
  logs.forEach((l, k) => {
    dayHours.fill(0); dayMoney.fill(0);
    dayMoney[0] = o.upfront;
    l.effort.forEach((effort, i) => {
      const days = Math.max(1, l.days[i]); // a same-day step takes no day of its own, but its hours count
      for (let d = 0; d < days; d++) { const x = Math.min(l.from[i] + d, dayHours.length - 1); dayHours[x] += effort / days; dayMoney[x] += effort / days * rate[i]; }
    });
    for (const p of l.paid) dayMoney[p.day] += p.amount;
    let h = 0, m = 0;
    for (let d = 0; d < dayHours.length; d++) {
      h += dayHours[d]; m += dayMoney[d]; monthGrid[monthOf[d]][k] += dayMoney[d];
      if (d % 5 === 4) { hourGrid[(d - 4) / 5][k] = h; moneyGrid[(d - 4) / 5][k] = m; }
    }
    hours[k] = h; total[k] = m;
  });
  const ends = Float64Array.from(logs, (l) => l.end - 1), sorted = ends.slice().sort(), finish: Forecast["finish"] = [];
  sorted.forEach((day, i) => { if (day !== sorted[i + 1]) finish.push({ day, share: (i + 1) / n }); });
  const share = (test: (k: number) => boolean) => logs.filter((_, k) => test(k)).length / n;
  const inTime = (k: number) => logs[k].end <= o.limit, paid = (k: number) => total[k] <= o.funds! + 1e-6;
  const roles = [...new Set(net.steps.flatMap((s) => s.roles.map((r) => r.role)))];
  return {
    runs: n, end: three(ends), hours: three(hours), steps: new Map(net.steps.map((s, i) => [s.path, three(Float64Array.from(logs, (l) => l.from[i] + Math.max(1, l.days[i]) - 1))])), finish,
    weeks: hourGrid.map((h, w) => ({ day: w * 5 + 4, hours: three(h), money: three(moneyGrid[w]) })),
    priced: o.priced, money: three(total), months: months.map((label, m) => ({ label, money: three(monthGrid[m]) })),
    dots: logs.slice(0, 500).map((l, k) => ({ day: l.end - 1, money: total[k] })),
    funds: o.funds, onTime: share(inTime), withinFunds: o.funds === undefined ? undefined : share(paid), both: o.funds === undefined ? undefined : share((k) => inTime(k) && paid(k)),
    fundsNeeded: at(total.slice().sort(), o.confidence), unpriced: o.priced ? roles.filter((r) => !o.rates.has(r)) : [],
  };
}
