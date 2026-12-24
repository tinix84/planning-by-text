import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseBrief } from "../src/brief.ts";
import { toMarkdown } from "../src/brief-view.ts";
import { applySteps, parseSim, simulate } from "../src/simulate.ts";
import { checkTrace, parseTrace, traceBlocks } from "../src/trace.ts";

const BRIEF = `brief JOB "Job"
outcome "Someone is better off"
role A
option X "Way"
+X.sell ~8h ?A after:.sign
+X.sign ~8h ?A after:.test,.inspect
+X.test ~8h ?A after:.draw,.code
+X.inspect ~8h ?A after:.draw
+X.code ~8h ?A
+X.draw ~8h ?A
`;
const HEAD = 'trace job.brief option:X release:.sign\nneed N "Nobody is hurt" source "Law"\n';
const parse = (text: string) => parseTrace(HEAD + text);
function check(text: string, brief = BRIEF) {
  const { trace, diagnostics } = parse(text);
  assert.deepEqual(diagnostics, []);
  const { result, diagnostics: faults } = checkTrace(parseBrief(brief).brief, trace);
  assert.deepEqual(faults, []);
  return result!;
}
const faults = (text: string) => {
  const { trace, diagnostics } = parse(text);
  return [...diagnostics, ...(diagnostics.length ? [] : checkTrace(parseBrief(BRIEF).brief, trace).diagnostics)].map((d) => d.msg).join("\n");
};
const GOOD = 'req R "It holds 10 kg" from:N design:.draw verify:.test\n';

test("a complete trace has no gaps", () => {
  const t = check(GOOD);
  assert.deepEqual(t.gaps, []);
  assert.deepEqual(t.loose.map((s) => s.path), ["X.sell", "X.inspect", "X.code"]);
});

test("every kind of gap is named", () => {
  assert.match(check("").gaps.join(), /N "Nobody is hurt" has no requirement/);
  assert.match(check(GOOD + 'req Q "Extra" design:.draw verify:.test\n').gaps.join(), /Q "Extra" serves no need/);
  assert.match(check('req R "Holds" from:N verify:.test\n').gaps.join(), /R "Holds" has no design step/);
  assert.match(check('req R "Holds" from:N design:.draw\n').gaps.join(), /R "Holds" has no test/);
  assert.match(check('req R "Holds" from:N design:.code verify:.inspect\n').gaps.join(), /"X.inspect" does not wait for "X.code"/);
  assert.match(check('req R "Holds" from:N design:.draw verify:.sell\n').gaps.join(), /"X.sign" does not wait for "X.sell"/);
  const early = BRIEF.replace("+X.sell ~8h ?A after:.sign", "+X.sell ~8h ?A after:.test\n+X.end ~8h ?A after:.sell,.sign");
  assert.deepEqual(check(GOOD, early).gaps, []);
  assert.match(check(GOOD, BRIEF.replace("?A after:.sign", "?A after:.test")).gaps.join(), /"X.sell" does not wait for "X.sign"/);
});

test("a test of the whole waits for the design of its parts, and a change repeats it", () => {
  const parts = 'req PART "Part holds" from:R design:.code verify:.test\n';
  assert.match(check(`req R "Whole holds" from:N verify:.inspect\n${parts}`).gaps.join(), /^R: "X.inspect" does not wait for "X.code"/);
  const t = check(`req R "Whole holds" from:N design:.draw verify:.inspect,.test\n${parts}`.replace(".inspect,", ""));
  assert.deepEqual(t.gaps, []);
  assert.match(toMarkdown(traceBlocks(check(`req R "Whole holds" from:N verify:.test\nreq DRAWN "Drawn" from:R design:.draw verify:.inspect\n`))), /\| X\.draw \| X\.test; X\.inspect \|/);
});

test("a step that must wait for the release is a gap, and a step without an order is named", () => {
  const early = BRIEF.replace("+X.sell ~8h ?A after:.sign", "+X.sell ~8h ?A after:.test\n+X.end ~8h ?A after:.sell,.sign");
  const held = (text: string, brief: string) => checkTrace(parseBrief(brief).brief, parseTrace(HEAD.replace("release:.sign", "release:.sign hold:.sell") + text).trace);
  assert.match(toMarkdown(traceBlocks(check(GOOD, early))), /can happen before or after "X\.sign": X\.sell\./);
  assert.deepEqual(held(GOOD, early).result!.gaps, ['"X.sell" does not wait for "X.sign".']);
  assert.deepEqual(held(GOOD, BRIEF).result!.gaps, []);
  assert.doesNotMatch(toMarkdown(traceBlocks(check(GOOD))), /before or after/);
  assert.match(checkTrace(parseBrief(BRIEF).brief, parseTrace(HEAD.replace("release:.sign", "release:.sign hold:.gone")).trace).diagnostics[0].msg, /hold: names \.gone/);
});

test("a change repeats the tests of the design steps that follow it", () => {
  const chain = BRIEF.replace("+X.code ~8h ?A", "+X.code ~8h ?A after:.arch\n+X.arch ~8h ?A");
  const page = toMarkdown(traceBlocks(check(`${GOOD}req C "Code holds" from:N design:.code verify:.test\nreq D "Drawing holds" from:N design:.draw verify:.inspect\n`, chain)));
  assert.match(page, /\| X\.arch \| X\.test \|/);
  assert.match(page, /\| X\.code \| X\.test \|/);
});

test("only the latest result counts", () => {
  const fail = 'result R fail 2027-05-01 source "Report 1"\n', pass = 'result R pass 2027-06-01 source "Report 2"\n';
  assert.match(toMarkdown(traceBlocks(check(GOOD + pass + fail))), /1 of 1 requirements are shown by a result\./);
  assert.match(toMarkdown(traceBlocks(check(GOOD + fail))), /0 of 1 requirements are shown by a result, 1 failed \(R\)/);
});

test("mistakes are named", () => {
  assert.match(faults('need M "No source"\n'), /needs a "text" and source/);
  assert.match(faults('req R "x" from:NOPE design:.draw verify:.test\n'), /unknown NOPE/);
  assert.match(faults('exclude E "Not us" source "Law"\nreq R "x" from:E design:.draw verify:.test\n'), /E, which is excluded/);
  assert.match(faults('req R "x" from:N design:.nowhere verify:.test\n'), /\.nowhere, which is not a step of option X/);
  assert.match(faults('req R "x" from:Q\nreq Q "y" from:R\n'), /comes from itself/);
  assert.match(faults('need N "Again" source "Law"\n'), /already used/);
  assert.match(faults('req R "x" from:N design:.draw verify:.test source "EN 1"\n'), /source belongs on need, exclude and result lines/);
  assert.match(parseTrace('trace job.brief option:X release:.sign source "Law"\n').diagnostics[0].msg, /source belongs on/);
  assert.match(faults(GOOD + 'result R pass 2027-06 source "r"\n'), /full date/);
  assert.match(faults(GOOD + 'result Z pass 2027-06-01 source "r"\n'), /unknown requirement Z/);
});

test("the board example is traced, before and after its best changes", () => {
  const file = (ext: string) => readFileSync(`examples/board/board.${ext}`, "utf8");
  const { trace, diagnostics } = parseTrace(file("trace")), { sim } = parseSim(file("sim")), text = file("brief");
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(checkTrace(parseBrief(text).brief, trace).result!.gaps, []);
  const { result: r } = simulate(text, sim);
  assert.ok(r!.now.promise > r!.deadline);
  assert.deepEqual(r!.best!.levers.map((l) => l.id), ["PRESCAN", "ESDGUN", "SLOT", "PARTS"]);
  assert.ok(r!.best!.outcome.promise <= r!.deadline);
  assert.deepEqual(checkTrace(parseBrief(applySteps(text, sim, r!.best!.levers)).brief, trace).result!.gaps, []);
});
