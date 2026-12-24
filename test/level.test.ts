import { test } from "node:test";
import assert from "node:assert/strict";
import { readPlan } from "../src/cli.ts";
import { compile, type SourceFile } from "../src/compile.ts";
import { dayNum, fmt } from "../src/dates.ts";
import { level, levelText, type Leveling } from "../src/level.ts";

const registry = `role HW
role TEST
calendar C 8h/d 160h/m
person @ann role:HW loc:C
project +P 2027-01..2027-06 loc:C`;
const run = (text: string, asOf = dayNum(2027, 1, 1)) => {
  const files: SourceFile[] = [{ path: "registry.pbt", text: registry }, { path: "plan.pbt", text }];
  const { model, diagnostics } = compile(files, { asOf });
  assert.deepEqual(diagnostics.filter((d) => d.level === "error"), []);
  return { files, result: level(files, model, asOf) };
};
const span = (w: { s: number; e: number }) => `${fmt(w.s)}..${fmt(w.e)}`;
/** Paste every suggestion into the plan. */
const accept = (files: SourceFile[], r: Leveling): SourceFile[] => [
  ...files.map((f) => {
    const text = f.text.split("\n");
    for (const m of r.moves) if (m.at.file === f.path) text[m.at.line - 1] = m.after;
    return { ...f, text: text.join("\n") };
  }),
  { path: "suggested.pbt", text: r.bookings.map((b) => b.line).join("\n") },
];

test("a task that fits its bookings gets no suggestion", () => {
  const { result } = run("+P.a ~80h ?HW 2027-01\n@ann +P.a 50% 2027-01");
  assert.deepEqual([result.moves, result.bookings, result.unfit], [[], [], []]);
  assert.match(levelText(result), /All placed work fits/);
});

test("missing hours are requested from a free person before any date changes", () => {
  const { result } = run("+P.a ~80h ?HW 2027-01");
  assert.deepEqual(result.moves, []);
  assert.deepEqual(result.bookings.map((b) => b.line), ["@ann +P.a 50% 2027-01-01..2027-01-29 status:requested  # for +P.a ?HW"]);
});

test("extra hours go onto a person's pool, because a pin would only consume it", () => {
  const { result } = run("+P.a ~80h ?HW 2027-01\n@ann +P 30% 2027-01");
  assert.deepEqual(result.bookings.map((b) => [b.path, b.pct]), [["P", 20]]);
});

test("the task with the higher priority keeps its dates and the other one moves", () => {
  const plan = (a: string, b: string) => run(`+P.a ~160h ?HW 2027-01 ${a}\n+P.b ~160h ?HW 2027-01 ${b}`).result;
  assert.deepEqual(plan("!2", "!1").moves.map((m) => m.path), ["P.a"]);
  assert.deepEqual(plan("!1", "!2").moves.map((m) => m.path), ["P.b"]);
  assert.deepEqual(plan("", "!5").moves.map((m) => m.path), ["P.a"]);
});

test("equal priorities favour the task with more work behind it", () => {
  const { result } = run("+P.a ~160h ?HW 2027-01\n+P.b ~160h ?HW 2027-01\n+P.c ~160h ?HW after:.b 2027-04");
  assert.deepEqual(result.moves.map((m) => m.path), ["P.a"]);
});

test("a move stops before the next task and names the time it uses", () => {
  const text = "+P.busy ~160h ?HW 2027-01 !1\n+P.a ~80h ?HW 2027-01\n+P.b ~10h ?HW after:.a 2027-03";
  const { result } = run(text);
  assert.equal(result.moves.length, 1);
  assert.ok(result.moves[0].to.e < dayNum(2027, 3, 1));
  assert.deepEqual(result.moves[0].gaps, ["P.b"]);
  const blocked = run(text.replace("2027-03", "2027-02")).result;
  assert.deepEqual(blocked.moves, []);
  assert.deepEqual(blocked.unfit.map((u) => [u.path, Math.round(u.hours)]), [["P.a", 80]]);
});

test("work never moves past the end of its project", () => {
  const { result } = run("+P.a ~160h ?HW 2027-06 !1\n+P.b ~160h ?HW 2027-06");
  assert.deepEqual(result.moves, []);
  assert.deepEqual(result.unfit.map((u) => [u.path, span(u)]), [["P.b", "2027-06-01..2027-06-30"]]);
});

test("only the dates of a line change", () => {
  const { result } = run('+P.busy ~160h ?HW 2027-01 !1\n+P.a "Fix 2027-01 defects" ~80h ?HW 2027-01 left:80h # agreed 2027-01');
  assert.equal(result.moves[0].after.replace(/2027-\d\d-\d\d\.\.2027-\d\d-\d\d/, "2027-01"), result.moves[0].before);
  assert.match(result.moves[0].after, /"Fix 2027-01 defects"/);
});

test("late work gets dates from the as-of date on", () => {
  const { result } = run("+P.a ~80h left:40h ?HW 2027-01", dayNum(2027, 2, 15));
  assert.equal(span(result.moves[0].to), "2027-01-01..2027-02-19");
  assert.equal(result.bookings[0].s, dayNum(2027, 2, 15));
  assert.deepEqual(result.unfit, []);
});

test("work without stated progress is not moved once it has started", () => {
  const { result } = run("+P.a ~320h ?HW 2027-01..2027-02\n+P.b ~320h ?HW 2027-01..2027-02\n+P.c ~10h ?HW 2027-01", dayNum(2027, 2, 1));
  assert.deepEqual(result.moves, []);
  assert.deepEqual(result.unfit.map((u) => u.path), ["P.b"]);
  assert.deepEqual(result.skipped.map((x) => x.path), ["P.c"]);
});

test("hours booked above capacity are used only once", () => {
  const { result } = run("+P.a ~160h ?HW 2027-06 !1\n+P.b ~160h ?HW 2027-06\n@ann +P.a 100% 2027-06\n@ann +P.b 100% 2027-06");
  assert.deepEqual(result.unfit.map((u) => u.path), ["P.b"]);
  assert.deepEqual(result.overbooked, [{ person: "ann", months: ["2027-06"] }]);
});

test("people below a required competency level are not suggested", () => {
  const text = "competency SAFE\nprofile Safe SAFE:3\nassessment @ann active:true SAFE:1\n+P.a ~80h ?HW profile:Safe 2027-06";
  assert.deepEqual(run(text).result.bookings, []);
  assert.equal(run(text.replace("SAFE:1", "SAFE:3")).result.bookings.length, 1);
});

for (const [name, asOf] of [["matrix-rd", dayNum(2027, 1, 1)], ["matrix-rd", dayNum(2027, 5, 12)], ["office-move", dayNum(2027, 1, 1)],
  ["mid-project", dayNum(2027, 6, 15)], ["changes", dayNum(2027, 1, 1)]] as const)
  test(`accepting every suggestion for ${name} as of ${fmt(asOf)} leaves only the reported hours missing`, () => {
    const files = readPlan(`examples/${name}`), before = compile(files, { asOf });
    const r = level(files, before.model, asOf), after = compile(accept(files, r), { asOf });
    const missing = (m: typeof before) => [...m.model.gap.values()].flatMap((x) => [...x.values()]).flatMap((x) => [...x]).reduce((sum, [, h]) => sum + h, 0);
    const unfit = r.unfit.reduce((sum, u) => sum + u.hours, 0);
    // As of May, months that have passed still lack hours, and leveling cannot change those.
    if (asOf !== dayNum(2027, 5, 12)) assert.ok(missing(after) <= unfit + 1, `${missing(after)} h missing, ${unfit} h reported`);
    assert.ok(missing(after) <= missing(before) + 1e-6);
    const count = (c: typeof before, code: string) => c.diagnostics.filter((d) => d.code === code).length;
    assert.equal(count(after, "E005") + count(after, "W105"), count(before, "E005") + count(before, "W105"));
    for (const code of ["W101", "W102", "W106", "W110", "W111"]) assert.ok(count(after, code) <= count(before, code), code);
    for (const root of before.model.roots) assert.deepEqual(after.model.nodes.get(root)!.window, before.model.nodes.get(root)!.window);
    if (!r.moves.length && !r.bookings.length) return;
    const again = level(accept(files, r), after.model, asOf);
    assert.deepEqual(again.moves, [], "a second run has nothing left to move");
  });
