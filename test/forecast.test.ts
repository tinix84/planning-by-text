import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSim, simulate, simulationBlocks } from "../src/simulate.ts";
import { toHtml, toMarkdown } from "../src/brief-view.ts";
import { addBuy, changedLines, setMoney, toggleLever } from "../src/work-edit.ts";

const BRIEF = `brief JOB "Job"
outcome "Someone is better off"
must ready by 2027-03-31 "Ready"
role A
role B
option X "Way"
+X.end ~8h ?A checks:ready after:.first
+X.first ~40h ?A:25% ?B lead:5d
`;
const HEAD = "simulate job.brief option:X start:2027-03-01\n"; // a Monday
const run = (sim: string) => {
  const parsed = parseSim(HEAD + sim), r = simulate(BRIEF, parsed.sim, [], { search: false });
  assert.deepEqual([...parsed.diagnostics, ...r.diagnostics], []);
  return r.result!;
};
const faults = (sim: string) => { const p = parseSim(HEAD + sim); return [...p.diagnostics, ...simulate(BRIEF, p.sim).diagnostics].map((d) => d.msg).join("\n"); };
const RATES = 'rate A 100 assumed "x"\nrate B 60 assumed "x"\n';
const same = (x: number) => [x, x, x];

test("without uncertainty the money is hours by rate plus purchases, and P10, P50 and P90 agree", () => {
  const f = run(`${RATES}buy BOX +X.first 500 pay:3d "Box" assumed "x"\n`).forecast;
  assert.deepEqual(f.hours, same(48));
  assert.deepEqual(f.money, same(40 * 0.25 * 100 + 40 * 0.75 * 60 + 8 * 100 + 500));
  assert.deepEqual(f.unpriced, []);
  assert.equal(f.both, undefined);
});

test("work is paid as it is done, and a purchase some days after its step", () => {
  const r = run(`${RATES}buy BOX +X.first 500 pay:3d "Box" assumed "x"\n`), days = r.pert.steps.find((s) => s.step.path === "X.first")!.finish + 1;
  const week = Math.floor((days + 3) / 5), before = r.forecast.weeks[week - 1].money[1], after = r.forecast.weeks[week].money[1];
  assert.ok(after - before >= 500);
  assert.deepEqual(r.forecast.weeks.at(-1)!.money, r.forecast.money);
  assert.deepEqual(r.forecast.weeks.at(-1)!.hours, r.forecast.hours);
});

test("a payment after the finish still counts and does not move the finish", () => {
  const plain = run(RATES), late = run(`${RATES}buy BOX +X.end 500 pay:60d "Box" assumed "x"\n`);
  assert.deepEqual(late.forecast.end, plain.forecast.end);
  assert.equal(late.forecast.money[1], plain.forecast.money[1] + 500);
});

test("the date, the work and the money of a run share the same luck", () => {
  const f = run(`${RATES}funds 4000 assumed "x"\nspread +X.first 0.5..3 "Pace" assumed "x"\nrisk BAD +X.first 30% +20d cost:900 "Bad" assumed "x"\n`).forecast;
  assert.ok(f.end[0] < f.end[2] && f.hours[0] < f.hours[2] && f.money[0] < f.money[2]);
  assert.ok(f.both! <= Math.min(f.onTime, f.withinFunds!));
  assert.ok(f.both! > f.onTime * f.withinFunds!); // a slow run is late and expensive at once
  assert.equal(f.finish.at(-1)!.share, 1);
});

test("the date agrees with the promise, and the chance with the one stated above it", () => {
  const r = run('spread +X.first 0.5..3 "Pace" assumed "x"\nrisk BAD +X.first 30% +20d "Bad" assumed "x"\n'), f = r.forecast;
  assert.equal(f.onTime, r.now.chance);
  assert.equal(f.finish.find((p) => p.share >= 0.8)!.day, r.days.indexOf(new Date((r.now.promise) * 864e5).toISOString().slice(0, 10)));
  assert.equal(f.priced, false);
});

test("taken changes are paid on the first day, and can replace a purchase", () => {
  const sim = `${RATES}buy BOX +X.first 500 "Box" assumed "x"\nlever CHEAP "Cheaper box" cost:50 assumed "x"\nbuy BOX +X.first 200 "Box" assumed "x"\n`;
  assert.equal(run(sim).forecast.money[1] - run(toggleLever(sim, "CHEAP", "me")).forecast.money[1], 250);
});

test("bad money lines are refused", () => {
  assert.match(faults('rate Z 10 assumed "x"\n'), /unknown role Z/);
  assert.match(faults("rate A 10\n"), /needs source/);
  assert.match(faults('buy BOX +X.none 5 "Box" assumed "x"\n'), /not a step/);
  assert.match(faults('buy BOX +X.end 5 2..3 "Box" assumed "x"\n'), /factors around the price/);
  assert.match(faults('funds 5 assumed "x"\nfunds 6 assumed "x"\n'), /one funds line/);
  assert.match(faults('lever L "L" assumed "x"\nrate A 10 assumed "x"\n'), /above the first lever/);
});

test("the report states the joint chance and draws the curves", () => {
  const blocks = simulationBlocks(run(`rate A 100 assumed "x"\nfunds 4000 assumed "x"\n`));
  assert.match(toMarkdown(blocks), /both together hold in 100%[^]*No rate is stated for B, so its hours count as free/);
  assert.equal(toHtml(blocks, "t").match(/<figure>/g)!.length, 5);
  assert.equal(toHtml(simulationBlocks(run("")), "t").match(/<figure>/g)!.length, 2);
});

test("rates, prices and purchases are edited as text lines", () => {
  const sim = `${HEAD}rate A 100 assumed "rate A 100"\nbuy BOX +X.first 500 0.9..1.2 "Box" assumed "x"\nlever L "L" assumed "x"\nbuy BOX +X.first 200 "Box" assumed "x"\n`;
  assert.match(setMoney(sim, { head: "rate", id: "A" }, 120), /^rate A 120 assumed "rate A 100"$/m);
  assert.match(setMoney(sim, { head: "buy", id: "BOX" }, 450), /first 450 0\.9[^]*first 200/);
  assert.match(setMoney(toggleLever(sim, "L", "me"), { head: "buy", id: "BOX" }, 150), /first 500[^]*first 150/);
  const next = addBuy(setMoney(setMoney(sim, { head: "rate", id: "B" }, 60), { head: "funds" }, 9000), { title: 'A "fine" lamp', path: "X.end", price: 20, pay: 5 });
  assert.deepEqual(changedLines(sim, next).map((l) => l.split(" ").slice(0, 3).join(" ")), ["+ rate B", "+ funds 9000", "+ buy ADDED1"]);
  assert.equal(run(next.slice(HEAD.length)).forecast.funds, 9000);
});
