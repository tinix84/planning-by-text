import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseBrief } from "../src/brief.ts";
import { fmt, parsePoint } from "../src/dates.ts";
import { draftPlan } from "../src/draft.ts";
import { compile } from "../src/compile.ts";
import { scheduleBackward } from "../src/schedule.ts";
import { applySteps, factor, parseSim, simulate } from "../src/simulate.ts";

const BRIEF = `brief JOB "Job"
outcome "Someone is better off"
must ready by 2027-03-12 "Ready"
role A
role B
option X "Way"
+X.end ~8h ?A checks:ready after:.left,.right
+X.left ~16h ?A after:.first
+X.right ~8h ?B lead:3d after:.first
+X.first ~24h ?B crew:3
`;
const HEAD = "simulate job.brief option:X start:2027-03-01\n"; // a Monday
const run = (sim: string, brief = BRIEF, take: string[] = []) => {
  const parsed = parseSim(HEAD + sim);
  assert.deepEqual(parsed.diagnostics, []);
  const { result, diagnostics } = simulate(brief, parsed.sim, take);
  assert.deepEqual(diagnostics, []);
  return result!;
};
const faults = (sim: string, brief = BRIEF) => {
  const parsed = parseSim(HEAD + sim);
  return [...parsed.diagnostics, ...simulate(brief, parsed.sim).diagnostics].map((d) => d.msg).join("\n");
};

test("without uncertainty the finish is the longest chain in working days", () => {
  // first Mon 1, right Tue 2 and three days of waiting, end Mon 8 March
  const r = run("");
  assert.equal(fmt(r.now.finish), "2027-03-08");
  assert.equal(r.now.promise, r.now.finish);
  assert.equal(r.now.chance, 1);
  assert.deepEqual(r.drivers.map((d) => [d.step.path, d.share, d.wait]), [["X.right", 1, 3], ["X.end", 1, 0], ["X.first", 1, 0]]);
});

test("one role does one step at a time, and waiting time leaves it free", () => {
  const both = BRIEF.replace("~8h ?B lead:3d", "~8h ?A lead:3d");
  assert.equal(fmt(run("", both).now.finish), "2027-03-08"); // right goes first, left fits into its waiting time
  assert.equal(fmt(run("", both.replace(" lead:3d", "")).now.finish), "2027-03-05");
});

test("a team does not start a long step just before a more important one is ready", () => {
  const text = `brief J "J"
outcome "o"
must ready by 2027-03-31 "Ready"
role A
role B
option X "Way"
+X.end ~8h ?B checks:ready after:.key,.side
+X.key ~8h ?A lead:12d after:.talk
+X.talk ~8h ?B
+X.side ~64h ?A
`;
  // talk day 1, key day 2, twelve days of waiting, end day 15. Side fits into the waiting time.
  assert.equal(fmt(run("", text).now.finish), "2027-03-19");
});

test("crew: shortens a step in the simulation and in the draft", () => {
  const { brief, diagnostics } = parseBrief(BRIEF);
  assert.deepEqual(diagnostics, []);
  const slot = scheduleBackward(brief.options.get("X")!.steps, brief.conditions.get("ready")!.by!).get("X.first")!;
  assert.equal(slot.s, slot.e);
  assert.match(parseBrief(BRIEF.replace("crew:3", "crew:0")).diagnostics[0].msg, /crew:/);
});

test("draws follow the stated range and peak at the estimate", () => {
  assert.equal(factor(0, 0.5, 2), 0.5);
  assert.equal(factor(1, 0.5, 2), 2);
  const n = 10_000, mean = Array.from({ length: n }, (_, i) => factor((i + 0.5) / n, 0.5, 2)).reduce((a, b) => a + b) / n;
  assert.ok(Math.abs(mean - (0.5 + 1 + 2) / 3) < 1e-3);
  assert.equal(factor(0.3, 1, 1), 1);
});

test("a risk happens about as often as stated, and the promise covers it when needed", () => {
  const r = run('risk SLIP +X.right 30% +10d "Slip" assumed "guess"\n');
  assert.ok(Math.abs(r.now.chance - 0.7) < 0.04);
  assert.equal(fmt(r.now.finish), "2027-03-08");
  assert.equal(fmt(r.now.promise), "2027-03-22");
  assert.deepEqual(r.uncertainties.map((u) => [u.title, u.swing]), [["Slip", 10]]);
});

test("a risk on the last step delays the outcome", () => {
  assert.equal(fmt(run('risk SLIP +X.end 100% +2d "Slip" assumed "guess"\n').now.promise), "2027-03-10");
});

const LEVERS = `budget 10
lever BIG "Big" cost:9 assumed "guess"
+X.right ~8h ?B lead:1d after:.first
lever SMALL "Small" cost:1 assumed "guess"
+X.end ~8h ?A checks:ready after:.left
lever LEFT "Left" cost:0 assumed "guess"
+X.left ~8h ?A after:.first
lever TWIN "Twin" cost:0 assumed "guess"
+X.right ~8h ?B lead:2d after:.first
`;

test("levers are ranked by effect, and a clash, an empty effect and the budget are visible", () => {
  const r = run(LEVERS);
  assert.deepEqual(r.effects.map((e) => [e.lever.id, e.days]), [["SMALL", 2], ["BIG", 2], ["TWIN", 1], ["LEFT", 0]]);
  const after = run(LEVERS + 'take BIG source "planner"\n');
  assert.equal(after.effects.find((e) => e.lever.id === "TWIN")!.clash, "BIG");
  assert.equal(after.spent, 9);
  assert.equal(run(LEVERS.replace("budget 10", "budget 5")).effects.find((e) => e.lever.id === "BIG")!.affordable, false);
});

test("the rounds take the largest effect first and the check finds the cheapest combination", () => {
  const r = run(LEVERS.replace("cost:1", "cost:12").replace("budget 10", "budget 30"), BRIEF.replace("2027-03-12", "2027-03-05"));
  assert.deepEqual(r.rounds.map((x) => x.lever.id), ["BIG"]);
  assert.deepEqual(r.best!.levers.map((l) => l.id), ["TWIN"]);
  assert.equal(r.best!.tried, 12); // 16 subsets, 4 of them with BIG and TWIN together
});

test("the same file gives the same answer", () => {
  const sim = 'spread +X.right 0.5..3 "Range" assumed "guess"\n';
  assert.deepEqual(run(sim).now, run(sim).now);
});

test("mistakes are named", () => {
  assert.match(faults('spread +X.right 1.2..3 "Range" assumed "guess"\n'), /factors around the estimate/);
  assert.match(faults('risk R +X.right 30% +10d "Slip"\n'), /needs a "text" and source/);
  assert.match(faults('risk R +X.nowhere 30% +10d "Slip" assumed "guess"\n'), /not a step of option X/);
  assert.match(faults('take NONE source "planner"\n'), /unknown lever NONE/);
  assert.match(faults(LEVERS + 'take BIG source "p"\ntake TWIN source "p"\n'), /change the same thing/);
  assert.match(faults("", BRIEF.replace("lead:3d", "lead:?")), /X\.right needs a lead time/);
  assert.match(faults("", BRIEF.replace("~16h", "")), /X\.left needs an effort/);
  assert.match(faults("", BRIEF.replace(/must.*\n/, "").replace("checks:ready ", "")), /needs a final date/);
  assert.match(faults('lever BAD "Bad" cost:0 assumed "guess"\n+X.left ~8h ?A after:.nowhere\n'), /with BAD/);
});

test("the examples show a promise later than the sum of estimates, and combinations that hold the date", () => {
  for (const [name, best] of [["house/house", ["WINDOWS", "TENDER", "NEIGHBOUR", "TRUSSES"]], ["coffee/kiosk", ["BORROW", "OUTLET"]]] as const) {
    const { sim } = parseSim(readFileSync(`examples/${name}.sim`, "utf8")), { result: r } = simulate(readFileSync(`examples/${name}.brief`, "utf8"), sim);
    assert.ok(r!.now.promise > r!.now.finish && r!.now.promise > r!.deadline, name);
    assert.deepEqual(r!.best!.levers.map((l) => l.id), best);
    assert.ok(r!.best!.outcome.promise <= r!.deadline, name);
  }
});

test("the improved brief replaces and adds steps and keeps the rest", () => {
  const text = readFileSync("examples/coffee/kiosk.brief", "utf8"), { sim } = parseSim(readFileSync("examples/coffee/kiosk.sim", "utf8"));
  const out = applySteps(text, sim, [sim.levers.get("BORROW")!]), { brief, diagnostics } = parseBrief(out);
  assert.deepEqual(diagnostics.filter((d) => d.level === "error"), []);
  assert.deepEqual(brief.options.get("BATCH")!.steps.find((s) => s.path === "BATCH.order")!.needs, ["BATCH.test"]);
  assert.equal(brief.options.get("BEANS")!.steps.length, 6);
});

const MONDAY = parsePoint("2027-03-01")[0];
const drafted = (text: string, start = MONDAY) => draftPlan(parseBrief(text).brief, text, "X", start);
const task = (files: { text: string }[], id: string) => files[1].text.split("\n").find((l) => l.startsWith(`+JOB.${id} `))!;

test("a draft with a start day shows when to start each step and the latest start", () => {
  const files = drafted(BRIEF);
  assert.match(task(files, "first"), / 2027-03-01 start_by:2027-03-05 /);
  assert.match(task(files, "left"), / 2027-03-02..2027-03-03 start_by:2027-03-10 /);
  assert.match(task(files, "end"), / 2027-03-08 start_by:2027-03-12 /); // three days of waiting after right
  const { diagnostics } = compile(files);
  assert.deepEqual(diagnostics.filter((d) => d.level === "error" || d.code === "W106"), []);
  assert.doesNotMatch(files[1].text, /misses the final date/);
});

test("a draft that starts too late says so, and an unknown lead time stops it", () => {
  assert.match(drafted(BRIEF, parsePoint("2027-03-10")[0])[1].text, /Starting on 2027-03-10 misses the final date, .*"X.first"/);
  assert.throws(() => drafted(BRIEF.replace("lead:3d", "lead:?")), /every lead time.*X\.right/);
});

test("a same-day step gets the date of the step that needs it", () => {
  const files = drafted(BRIEF.replace("after:.left,.right", "after:.left,.right,.warm") + "+X.warm ~1h ?B same_day:yes\n");
  assert.match(task(files, "warm"), / 2027-03-08 /);
});
