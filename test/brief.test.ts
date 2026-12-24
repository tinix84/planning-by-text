import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backward, compareBrief, parseBrief, parseFormula } from "../src/brief.ts";
import { comparisonBlocks, toHtml, toMarkdown } from "../src/brief-view.ts";

const HEAD = `brief KIOSK "Kiosk"
outcome "One operator serves the morning rush"
role OPS
`;
const parse = (body: string) => parseBrief(HEAD + body, "k.brief");
const codes = (body: string) => parse(body).diagnostics.map((d) => `${d.code}@${d.loc?.line}`);
function compare(body: string, set?: Record<string, number>) {
  const { brief, diagnostics } = parse(body);
  assert.deepEqual(diagnostics.filter((d) => d.level === "error"), []);
  return compareBrief(brief, set);
}
const verdicts = (c: ReturnType<typeof compare>) => Object.fromEntries(c.judged.map((j) => [j.option.id, j.verdict]));

// Two setups that both meet the service target (issue #16, R3).
const COSTS = `measure price unit:CHF
measure cup unit:CHF
measure total "Total cost" unit:CHF = price + cup * cups_day * days
forecast cups_day 80
assume days 100
option CAPSULE
value CAPSULE price 300 source "quote"
value CAPSULE cup 0.50 source "quote"
option BEANS
value BEANS price 1500 source "quote"
value BEANS cup 0.20 source "quote"
`;
// Three setups against a cap and a service target (R12).
const BLOCKED = `measure price unit:CHF
measure cups unit:cups
must cap price <= 1000 "Cap"
must rush cups >= 20 "Rush"
option A
value A price 900 source "quote"
value A cups 16 source "trial"
option B
value B price 1200 source "quote"
value B cups 22 source "trial"
`;

test("R1: an open target becomes a question and leaves every option unproven", () => {
  const body = BLOCKED.replace("cups >= 20", "cups >= ?");
  const c = compare(body);
  assert.match(c.questions[0], /target for "Rush"/);
  assert.equal(verdicts(c).A, "missing evidence");
  assert.equal(verdicts(compare(body, { rush: 16 })).A, "feasible");
});

test("R1: a brief without options lists its questions; an outcome naming an option is flagged", () => {
  const c = compare(`question peak "How many cups at the busiest time?"\n`);
  assert.deepEqual(c.questions, ["How many cups at the busiest time?"]);
  assert.equal(c.decision.kind, "none");
  const { diagnostics } = parseBrief(`brief K\noutcome "Buy a capsule machine"\noption C "Capsule machine"\n+C.a ~1h`);
  assert.ok(diagnostics.some((d) => d.code === "W201"));
});

test("R2: routes trace backward, and links to a group cover its steps", () => {
  const { brief, diagnostics } = parse(`option A
+A.open "Open" ~0h ?OPS after:.ready
+A.ready.grind "Grind" ~1h ?OPS after:.stock
+A.ready.stock "Stock" ~2h ?OPS
`);
  assert.deepEqual(diagnostics, []);
  const a = brief.options.get("A")!;
  assert.deepEqual(backward(a).map((s) => s.path), ["A.open", "A.ready.grind", "A.ready.stock"]);
  assert.equal(compareBrief(brief).judged[0].amounts.get("staff_h")!.value, 3);
});

test("R2: an unestimated step leaves staff time missing, not zero", () => {
  const c = compare(`option A\n+A.open ~1h ?OPS after:.buy\n+A.buy ?OPS\n`);
  assert.deepEqual(c.judged[0].amounts.get("staff_h"), { missing: ["effort of +A.buy"], assumed: [] });
});

test("R2: routes that differ only in name are flagged", () => {
  const route = (id: string) => `option ${id}\n+${id}.open "${id} open" ~1h ?OPS after:.buy\n+${id}.buy ~1h ?OPS\n`;
  assert.deepEqual(codes(route("A") + route("B")), ["W202@7"]);
  assert.deepEqual(codes(route("A") + route("B") + "+B.grind ~1h ?OPS after:.buy\n+B.end ~0h ?OPS after:.open,.grind\n"), []);
});

test("R2: raising the target fails a setup measured below it", () => {
  const body = BLOCKED.replace("B cups 22", "B cups 24").replace("<= 1000", "<= 2000");
  assert.equal(verdicts(compare(body)).B, "feasible");
  const c = compare(body, { rush: 30 });
  assert.equal(verdicts(c).B, "infeasible");
  assert.equal(c.judged[1].checks[1].gap, 6);
  assert.deepEqual(c.scenario, ["rush is 30 (the brief says 20)"]);
});

test("R3: a hard cap excludes an option; a preference does not", () => {
  const cap = compare(COSTS + `must cap price <= 1000 "Cap"\n`);
  assert.deepEqual(verdicts(cap), { CAPSULE: "feasible", BEANS: "infeasible" });
  const prefer = compare(COSTS + "prefer upfront min price\n");
  assert.deepEqual(verdicts(prefer), { CAPSULE: "feasible", BEANS: "feasible" });
  assert.deepEqual(prefer.decision.options, ["CAPSULE"]);
});

test("R3: lowest total cost changes at 50 days, or 4,000 cups", () => {
  const body = COSTS + "prefer cheap min total\n";
  assert.deepEqual(compare(body, { days: 30 }).decision.options, ["CAPSULE"]);
  assert.deepEqual(compare(body, { days: 100 }).decision.options, ["BEANS"]);
  assert.equal(compare(body, { days: 50 }).decision.kind, "shortlist");
  assert.ok(compare(body).breakEven.some((b) => /days = 50 \(CHF 2,300\)\. Below that CAPSULE is lower; above it BEANS/.test(b)));
});

test("R3: competing priorities keep both options and ask; a rank settles it", () => {
  const both = compare(COSTS + `prefer upfront min price "Low upfront"\nprefer cheap min total "Low total"\n`);
  assert.equal(both.decision.kind, "shortlist");
  assert.deepEqual(both.decision.options, ["CAPSULE", "BEANS"]);
  assert.deepEqual(both.questions, ['Which matters more: "Low upfront" or "Low total"?']);
  const ranked = compare(COSTS + "prefer upfront min price !2\nprefer cheap min total !1\n");
  assert.deepEqual(ranked.decision.options, ["BEANS"]);
});

test("R12: each blocker is measured, and a revised cap stays a scenario", () => {
  const c = compare(BLOCKED);
  assert.equal(c.decision.kind, "none");
  assert.deepEqual(c.judged.map((j) => j.checks.find((k) => k.status === "failed")!.gap), [4, 200]);
  assert.equal(c.whatIf.length, 2);
  assert.equal(verdicts(compare(BLOCKED, { cap: 1199 })).B, "infeasible");
  assert.equal(verdicts(compare(BLOCKED, { cap: 1200 })).B, "feasible");
});

test("R12: unknown throughput needs evidence; an assumption is not evidence", () => {
  const option = (cups: string) => BLOCKED + `option C\nvalue C price 950 source "quote"\nvalue C cups ${cups}\n`;
  assert.equal(verdicts(compare(option("?"))).C, "missing evidence");
  assert.equal(verdicts(compare(option(`25 assumed "similar machine"`))).C, "missing evidence");
  const c = compare(option(`20 source "trial"`));
  assert.equal(verdicts(c).C, "feasible");
  assert.deepEqual(c.decision.options, ["C"]);
});

test("a condition without a measure stays visible as not compared", () => {
  const c = compare(COSTS + `must permit "Food permit granted"\n`);
  assert.equal(c.judged[0].checks[0].status, "unchecked");
  assert.match(toMarkdown(comparisonBlocks(c, [])), /Not compared: Food permit granted/);
});

test("faults are reported on their own line", () => {
  assert.deepEqual(codes("measure price\noption A\nvalue A price 5\n"), ["E001@6"]); // no source
  assert.deepEqual(codes("must m price <= 5 \"x\"\n"), ["E003@4"]);
  assert.deepEqual(codes("measure a = b\nmeasure b = a\n"), ["E007@5"]);
  assert.deepEqual(codes("option A\n+A.x ?NOPE\n"), ["E003@5"]);
  assert.deepEqual(codes("option A\n+A.x ?OPS after:.y,.typo\n+A.y ?OPS\n"), ["E006@5"]);
  assert.ok(codes("option A\n+A.x ?OPS after:.y\n+A.y ?OPS after:.x\n").some((c) => c.startsWith("E007")));
  assert.deepEqual(codes("@alice +A 50%\n"), ["E001@4"]);
  assert.deepEqual(codes("option A\n+A.x ?OPS\n+Z.x ?OPS\n").length, 1);
  assert.deepEqual(codes("measure p\nmeasure p\n"), ["E001@5"]);
});

test("formulas follow arithmetic precedence and reject anything else", () => {
  const f = (s: string) => parseFormula(s).run((n) => ({ a: 2, b: 3 })[n]!);
  assert.equal(f("a + b * 4 - 6 / (b - 1)"), 11);
  assert.equal(f("-a*b"), -6);
  for (const bad of ["a +", "(a", "a b", "a ** b", "process.exit()"]) assert.throws(() => parseFormula(bad), bad);
});

test("CLI: compares the example, writes an escaped page, and exits 1 on errors", () => {
  const run = (...args: string[]) => spawnSync(process.execPath, ["src/cli.ts", "compare", ...args], { encoding: "utf8" });
  const example = "examples/coffee/kiosk.brief", dir = mkdtempSync(join(tmpdir(), "brief-"));
  const plain = run(example);
  assert.equal(plain.status, 0, plain.stderr);
  assert.match(plain.stdout, /\| Verdict \| infeasible \| infeasible \| missing evidence \|/);
  assert.doesNotMatch(plain.stdout, /Problems in the brief/);
  assert.match(run(example, "--set", "cap=1200").stdout, /Recommended: Bean-to-cup machine/);
  assert.equal(run(example, "--set", "nope=1").status, 2);
  assert.equal(run(example, "--days").status, 2);
  assert.equal(run(example, "-o", join(dir, "a.html")).status, 0);
  assert.match(readFileSync(join(dir, "a.html"), "utf8"), /<td class="gap">missing evidence<\/td>/);
  writeFileSync(join(dir, "bad.brief"), "nonsense\n");
  assert.equal(run(join(dir, "bad.brief")).status, 1);
  const { brief } = parseBrief(`brief K "<script>x</script>"\noutcome "o"`);
  assert.doesNotMatch(toHtml(comparisonBlocks(compareBrief(brief), []), brief.title), /<script>/);
});
