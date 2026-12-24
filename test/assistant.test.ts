import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseBrief } from "../src/brief.ts";
import { judgePilot, readPilot, replay, score, PILOT_COLUMNS } from "../src/benchmark.ts";
import { compile } from "../src/compile.ts";
import { fmt } from "../src/dates.ts";
import { diffPlans } from "../src/diff.ts";
import { draftPlan, reviewPlan } from "../src/draft.ts";
import { scheduleBackward } from "../src/schedule.ts";
import { estimateBrief, estimateFrom, kickoffEvidence, mergeEntries, parseHistory, readEntries, variances } from "../src/history.ts";
import { checkSlots, parseSlots } from "../src/slots.ts";

const BRIEF = `brief KIOSK "Kiosk"
outcome "One operator serves the rush"
measure price unit:CHF
measure cups unit:cups
measure decaf unit:cups
must opening by 2027-09-01 "Open"
must cap price <= 1000 "Cap"
must rush cups >= 20 "Rush"
must decaf_ok decaf >= 4 "Decaf"
fact outlet yes "Outlet"
role OPS
role BUY
option CAPSULE "Capsule machine"
value CAPSULE price 900 source "quote"
value CAPSULE cups 20 source "trial"
value CAPSULE decaf 4 source "trial"
+CAPSULE.open ~0h ?OPS checks:opening after:.trial
+CAPSULE.trial "Trial" ~0.25h ?OPS checks:rush,decaf_ok after:.warm
+CAPSULE.warm ~0.1h ?OPS same_day:yes after:.setup,.stock
+CAPSULE.setup ~4h ?OPS like:install after:.order
+CAPSULE.stock ~1h ?BUY
+CAPSULE.order "Order" ~1h ?BUY checks:cap lead:?
option BEANS "Bean machine"
value BEANS price 1200 source "quote"
+BEANS.grinder "Buy grinder" ~1h ?BUY
`;
const brief = (text = BRIEF) => { const r = parseBrief(text); assert.deepEqual(r.diagnostics.filter((d) => d.level === "error"), []); return r.brief; };
const draft = (text = BRIEF) => draftPlan(brief(text), text, "CAPSULE");
const patch = (files: ReturnType<typeof draft>, from: string | RegExp, to: string) => files.map((f) => ({ ...f, text: f.text.replace(from, to) }));

test("R4: the draft lints, books nobody, keeps targets in its notes and flags the unknown lead time", () => {
  const files = draft(), { model, diagnostics } = compile(files);
  assert.deepEqual(diagnostics.filter((d) => d.level === "error" || d.code === "W106"), []);
  assert.equal(model.bookings.length, 0);
  const plan = files[1].text;
  assert.match(plan, /cap: Cap \(price <= CHF 1,000\)/);
  assert.match(plan, /rush: Rush \(cups >= 20 cups\)/);
  assert.match(plan, /Lead time after "Order" is unknown\. 2027-08-27 is the latest finish/);
  assert.match(plan, /\+KIOSK\.order .*\.\.2027-08-27/);
  assert.match(plan, /\+KIOSK\.trial .*2027-08-31 after:KIOSK\.setup,KIOSK\.stock first:KIOSK\.warm/); // trial after machine and stock
  assert.throws(() => draftPlan(brief(), BRIEF, "BEANS"), /infeasible.*CHF 200 above/);
});

test("R4: a known lead time moves the order by working days, across weekends", () => {
  const files = draft(BRIEF.replace("lead:?", "lead:5d"));
  assert.match(files[1].text, /\+KIOSK\.order .* 2027-08-20 /);
  const steps = brief(BRIEF.replace("~4h ?OPS like", "~20h ?OPS like")).options.get("CAPSULE")!.steps;
  const setup = scheduleBackward(steps, 21427).get("CAPSULE.setup")!; // 20 h is three working days
  assert.deepEqual([setup.s, setup.e].map(fmt), ["2028-08-25", "2028-08-29"]);
});

test("R4: a brief without a date gives an undated draft that says so", () => {
  const text = BRIEF.replace(/must opening.*\n/, "").replace("checks:opening ", "");
  const files = draft(text);
  assert.match(files[1].text, /No opening or delivery date is agreed/);
  assert.doesNotMatch(files[1].text, /^\+.*2027/m);
});

test("R4: a task from another route fails the trace, and so does a dropped step", () => {
  const files = draft();
  assert.equal(reviewPlan(files, brief()).ok, true);
  const extra = patch(files, "\n+KIOSK.open", '\n+KIOSK.grinder "Buy grinder" ~1h ?BUY from:BEANS.grinder\n+KIOSK.open');
  assert.deepEqual(reviewPlan(extra, brief()).untraced, ["KIOSK.grinder"]);
  assert.deepEqual(reviewPlan(patch(files, /\+KIOSK\.stock.*\n/, ""), brief()).missing, ["CAPSULE.stock"]);
});

test("R11: every condition needs a check; success needs a recorded result", () => {
  const files = draft(), status = (r: ReturnType<typeof reviewPlan>) => Object.fromEntries(r.coverage.map((c) => [c.condition.id, c.status]));
  assert.deepEqual(status(reviewPlan(files, brief())), { opening: "covered", cap: "covered", rush: "covered", decaf_ok: "covered" });
  const without = reviewPlan(patch(files, "checks:rush,decaf_ok", "checks:rush"), brief());
  assert.equal(status(without).decaf_ok, "gap");
  assert.equal(without.ok, false);
  const result = (line: string) => status(reviewPlan(files, brief(), parseHistory([{ path: "r.past", text: line }])));
  assert.equal(result('result KIOSK.trial cups 20 2027-08-31 source "sheet"').rush, "demonstrated");
  assert.equal(result('result KIOSK.trial cups 19 2027-08-31 source "sheet"').rush, "failed");
  assert.equal(result('result KIOSK.stock cups 20 2027-08-31 source "sheet"').rush, "covered"); // not the task that checks it
});

const PAST = `job OLD.setup kind:install planned:4h started:2027-01-04 finished:2027-01-05 "Old site"
lesson OLD.setup 2h outlet:no "Fit an outlet" source "technician"
`;
const history = (text = PAST, csv = "entry,task,date,hours\n1,OLD.setup,2027-01-04,6\n") => parseHistory([{ path: "h.past", text }], readEntries(csv, "a.csv"));

test("R5: past work is adjusted for the site, and an unknown fact gives a range", () => {
  const h = history(), setup = (text: string, past?: typeof h) => estimateBrief(brief(text), past).find((e) => e.step === "CAPSULE.setup")!;
  const known = setup(BRIEF, h);
  assert.deepEqual([known.estimate!.low, known.estimate!.high], [4, 4]);
  assert.match(known.estimate!.trace[0], /^OLD\.setup: 4 h planned, 6 h actual - 2 h .*technician.* = 4 h$/);
  const unknown = setup(BRIEF.replace("outlet yes", "outlet ?"), h);
  assert.deepEqual([unknown.estimate!.low, unknown.estimate!.high], [4, 6]);
  assert.match(unknown.advice, /inspection that settles "Outlet"/);
  assert.equal(estimateFrom(h, "install", { outlet: "no" })!.low, 6);
  assert.match(setup(BRIEF).advice, /^Provisional\. No finished install job/);
});

test("R10: repeated imports keep the total, and an overrun stays open until someone explains it", () => {
  const rows = readEntries("entry,task,date,hours\n1,OLD.setup,2027-01-04,4\n2,OLD.setup,2027-01-05,2\n", "t");
  const once = mergeEntries([], rows), twice = mergeEntries(once.entries, rows);
  assert.deepEqual([once.added, twice.added, twice.repeated], [2, 0, 2]);
  assert.equal(twice.entries.reduce((s, e) => s + e.hours, 0), 6);
  assert.deepEqual(mergeEntries(once.entries, [{ ...rows[1], hours: 3 }]).corrected, ["2"]);
  assert.throws(() => mergeEntries([], [rows[0], rows[0]]), /twice/);
  const open = variances(history(PAST.split("\n")[0]))[0], explained = variances(history())[0];
  assert.deepEqual([open.job.planned, open.actual, open.overrun, open.unexplained], [4, 6, 2, 2]);
  assert.equal(explained.unexplained, 0);
  assert.throws(() => readEntries("entry,task,date,hours\n1,A,2027-02-30,2\n", "t"));
  assert.throws(() => readEntries("task,hours\nA,2\n", "t"), /header/);
});

test("R6: a late delivery is traced to the opening; nothing unrelated changes", () => {
  const before = draft(), after = patch(before, /(\+KIOSK\.setup.*)2027-08-30(.*)/, "$12027-09-02$2 # source: supplier call");
  const d = diffPlans(before, after);
  assert.deepEqual(d.changes.map((c) => [c.kind, c.key, c.source]), [["changed", "+KIOSK.setup", "supplier call"]]);
  assert.equal(d.unchanged, 8);
  assert.deepEqual(d.downstream.map((t) => t.path), ["KIOSK.setup", "KIOSK.trial", "KIOSK.warm", "KIOSK.open"]);
  assert.equal(d.downstream[0].state, "2027-09-02..2027-09-02");
  assert.ok(d.downstream.slice(1).every((t) => t.state.startsWith("blocked")));
  assert.equal(d.errors, false);
  assert.equal(reviewPlan(after, brief()).coverage[0].status, "gap");
  assert.equal(diffPlans(before, patch(before, "~4h", "~5h")).changes[0].source, undefined);
});

const SLOTS = `person @op role:OPS
resource BREWER
hours @op 2027-08-31 09:00-12:00
hours BREWER 2027-08-31 08:00-18:00
booked @op 2027-08-31 10:00-11:00 status:confirmed "Stock count"
need trial 2027-08-31 09:00-11:00 role:OPS BREWER
`;
const slot = (text: string) => { const s = parseSlots(text); assert.deepEqual(s.diagnostics, []); return checkSlots(s)[0]; };

test("R8: conflicts, free slots, booking status and unknown calendars are told apart", () => {
  const clash = slot(SLOTS);
  assert.equal(clash.verdict, "conflict");
  assert.match(clash.fits[0].detail, /10:00-11:00 Stock count \(confirmed\)/);
  assert.deepEqual(clash.alternatives, []);
  const moved = SLOTS.replace("10:00-11:00", "11:00-12:00");
  assert.equal(slot(moved).verdict, "available");
  assert.equal(slot(moved).fits[0].state, "free");
  assert.deepEqual(slot(moved.replace("need trial 2027-08-31 09:00-11:00", "need trial 2027-08-31 10:00-12:00")).alternatives, ["09:00-11:00"]);
  const mine = (status: string) => slot(`${moved}booked @op 2027-08-31 09:00-11:00 status:${status} for:trial\n`).fits[0].state;
  assert.deepEqual([mine("requested"), mine("confirmed")], ["requested", "confirmed"]);
  const monthly = slot(moved.replace("hours @op 2027-08-31 09:00-12:00", "hours @op 2027-08 60%"));
  assert.equal(monthly.verdict, "unknown");
  assert.match(monthly.fits[0].detail, /only a monthly share/);
  assert.match(slot(moved.replace(/hours BREWER.*\n/, "")).fits[1].detail, /no calendar/);
  assert.equal(slot(`${SLOTS.replace("need", "person @two role:OPS\nneed")}hours @two 2027-08-31 08:00-12:00\n`).verdict, "available");
});

test("R9: errors use common cases, coverage uses all, and later work is never evidence", () => {
  const r = score([{ job: "a", actual: 6, assistant: 5, benchmark: 8 }, { job: "b", actual: 3, benchmark: 3 }]);
  assert.deepEqual([r.common, r.assistantError, r.benchmarkError, r.pass], [1, 1, 2, false]); // lower error, less coverage
  assert.equal(score([{ job: "a", actual: 6, assistant: 5, benchmark: 8 }]).pass, true);
  assert.equal(score([{ job: "a", actual: 6, assistant: 5 }]).pass, false);
  const text = PAST + "job MID.setup kind:install started:2027-02-01 finished:2027-02-02 outlet:yes\njob NEW.setup kind:install started:2027-02-02 finished:2027-02-03 outlet:yes\n";
  const h = history(text, "entry,task,date,hours\n1,OLD.setup,2027-01-04,6\n2,MID.setup,2027-02-01,50\n3,NEW.setup,2027-02-02,4\n");
  const last = replay(h).cases.at(-1)!;
  assert.deepEqual([last.assistant, last.benchmark], [4, 6]); // MID finished on the day NEW started, so it is not evidence yet
  assert.doesNotMatch(kickoffEvidence(h, "MID.setup").join("\n"), /50|NEW/);
  assert.throws(() => replay(h, new Map([["NOPE", 1]])), /no replay case/);
});

test("R7: the pilot needs a crossed design, passing plans and 25% less time", () => {
  const runs = (assisted: number, passed = "yes") => readPilot(`${PILOT_COLUMNS}\nP1,A,current,60,2,yes,yes\nP1,B,assisted,${assisted},1,${passed},yes\nP2,B,current,60,3,yes,yes\nP2,A,assisted,45,1,yes,yes\n`, "p");
  assert.deepEqual([judgePilot(runs(45)).pass, judgePilot(runs(45)).limit], [true, 90]);
  assert.equal(judgePilot(runs(46)).pass, false);
  assert.equal(judgePilot(runs(45, "no")).pass, false);
  assert.equal(judgePilot(runs(45).slice(0, 3)).valid, false);
});

test("brief faults in the new attributes are reported", () => {
  const codes = (from: string, to: string) => parseBrief(BRIEF.replace(from, to)).diagnostics.filter((d) => d.level === "error").map((d) => d.code);
  assert.deepEqual(codes("checks:cap", "checks:nope"), ["E003"]);
  assert.deepEqual(codes("lead:?", "lead:soon"), ["E001"]);
  assert.deepEqual(codes("by 2027-09-01", "by 2027-09-31"), ["E001"]);
});

test("the recorded walkthrough still runs and matches", () => {
  const out = join(mkdtempSync(join(tmpdir(), "walk-")), "run.md");
  const r = spawnSync(process.execPath, ["tools/coffee-walkthrough.ts", "-o", out], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readFileSync(out, "utf8"), readFileSync("docs/runs/coffee-walkthrough.md", "utf8").replace(/\r\n/g, "\n"));
});

test("CLI: a draft never overwrites a plan, and usage faults exit 2", () => {
  const run = (...args: string[]) => spawnSync(process.execPath, ["src/cli.ts", ...args], { encoding: "utf8" });
  assert.equal(run("draft", "examples/coffee/kiosk.brief", "--option", "BATCH", "-o", "examples").status, 2);
  assert.equal(run("review", "examples").status, 2);
  assert.equal(run("replay", "examples/replay").status, 0);
});
