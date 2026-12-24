import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { toHtml } from "../src/brief-view.ts";
import { BOX, layout } from "../src/pert.ts";
import { parseSim, simulate, simulationBlocks } from "../src/simulate.ts";
import { addBefore, changedLines, editLine, editStep, takenIn, toggleLever, type Texts } from "../src/work-edit.ts";
import { bundle, workPage } from "../src/work.ts";

const texts: Texts = {
  brief: `brief JOB "Job"
outcome "Someone is better off"
must ready by 2027-03-31 "Ready"
role A
role B
option X "Way"
+X.end ~8h ?A checks:ready after:.long,.short
+X.long "Long" ~16h ?A lead:5d after:.first   # wait ~3h "here"
+X.short ~8h ?B after:.first
+X.first ~8h ?B
`,
  sim: `simulate job.brief option:X start:2027-03-01
lever FAST "Faster" cost:1 assumed "guess"
+X.long "Long" ~8h ?A lead:1d after:.first
`,
};
const run = (t: Texts) => {
  const { sim, diagnostics } = parseSim(t.sim), r = simulate(t.brief, sim, [], { search: false });
  assert.deepEqual([...diagnostics, ...r.diagnostics], []);
  return r.result!;
};
const step = (t: Texts, name: string) => run(t).pert.steps.find((s) => s.step.path === `X.${name}`)!;

test("the network shows dates, slack and the critical path", () => {
  const { pert, dates } = run(texts), at = (n: string) => pert.steps.find((s) => s.step.path === `X.${n}`)!;
  assert.deepEqual(["first", "long", "short", "end"].map((n) => at(n).slack), [0, 0, 6, 0]);
  assert.deepEqual([at("long").start, at("long").finish, at("long").wait, at("end").start], [1, 2, 5, 8]);
  assert.equal(dates[at("end").start], "2027-03-11");
  assert.equal(pert.links.filter((l) => l.critical).length, 2);
});

test("two steps of one team share the slack, and the wait for the team is drawn", () => {
  const { pert } = run({ ...texts, brief: texts.brief.replace("?B after:.first", "?A after:.first").replace(" lead:5d", "") });
  assert.ok(pert.steps.every((s) => s.slack === 0));
  assert.equal(pert.links.filter((l) => l.team).length, 1);
});

test("PERT durations come from the spread", () => {
  const sim = texts.sim.replace("lever", 'spread +X.long 0.5..2 "Range" assumed "guess"\nlever'), s = step({ ...texts, sim }, "long");
  assert.deepEqual([s.best, s.likely, s.worst], [4, 7, 14]);
  assert.equal(s.expected, (4 + 28 + 14) / 6);
});

test("the drawing keeps boxes apart, and every need stands below what needs it", () => {
  for (const name of ["house/house", "coffee/kiosk", "board/board"]) {
    const r = simulate(readFileSync(`examples/${name}.brief`, "utf8"), parseSim(readFileSync(`examples/${name}.sim`, "utf8")).sim, [], { search: false }).result!;
    const { boxes, width, height } = layout(r.pert);
    boxes.forEach((a, i) => {
      assert.ok(a.x >= 0 && a.x + BOX.width <= width && a.y + BOX.height <= height);
      boxes.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.x - b.x) >= BOX.width || Math.abs(a.y - b.y) >= BOX.height, name));
    });
    for (const l of r.pert.links) assert.ok(boxes[l.from].y < boxes[l.to].y); // the page turns the drawing over
    assert.match(toHtml(simulationBlocks(r), "t"), /class="step crit"/);
  }
});

test("an edit changes the figures of one line and leaves texts and comments alone", () => {
  assert.equal(editLine('+X.a "~3h crew:2" ~16h ?A lead:5d after:.b   # wait ~3h "here"', { effort: 4, crew: 3, lead: 0 }), '+X.a "~3h crew:2" ~4h ?A after:.b crew:3   # wait ~3h "here"');
  assert.equal(editLine('+X.a "It\'s #1" ~8h', { lead: 2 }), '+X.a "It\'s #1" ~8h lead:2d');
  assert.equal(step(editStep(texts, "X.long", { lead: 9 }), "long").wait, 9);
});

test("an edit goes to the line that counts, also inside a taken lever", () => {
  const taken = { ...texts, sim: toggleLever(texts.sim, "FAST", "test") };
  assert.deepEqual(takenIn(taken.sim), ["FAST"]);
  const edited = editStep(taken, "X.long", { lead: 3 });
  assert.equal(edited.brief, texts.brief);
  assert.equal(step(edited, "long").wait, 3);
  assert.equal(toggleLever(taken.sim, "FAST", "").trim(), texts.sim.trim());
});

test("a missing step goes before a step, with and without the lever that changes it", () => {
  const added = addBefore(texts, "X.long", { title: 'Buy "it"', effort: 8, role: "B", lead: 2 }), taken = { ...added.texts, sim: toggleLever(added.texts.sim, "FAST", "test") };
  assert.equal(added.path, "X.added1");
  for (const t of [added.texts, taken]) assert.deepEqual(step(t, "long").step.needs.sort(), ["X.added1", "X.first"]);
  assert.deepEqual(step(added.texts, "added1").step.needs, ["X.first"]);
  assert.equal(addBefore(added.texts, "X.long", { title: "Next", effort: 1, role: "A", lead: 0 }).path, "X.added2");
  assert.deepEqual(changedLines(texts.brief, added.texts.brief).map((l) => l[0]), ["-", "+", "+"]);
  assert.deepEqual(changedLines(texts.brief, texts.brief), []);
});

test("the page carries the same calculation as the command line", () => {
  const code = bundle().split('modules["work-page"]')[0];
  const out = runInNewContext(`const modules = {};\n${code}\nJSON.stringify(modules["simulate"].simulate(brief, modules["simulate"].parseSim(sim).sim).result.now)`, texts);
  assert.equal(out, JSON.stringify(run(texts).now));
  assert.match(workPage("<b>", '</script><i>"', texts.sim, "a.brief", "a.sim"), /<title>&lt;b&gt;.*\n[^]*\\u003c\/script>/);
});
