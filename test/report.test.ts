import { test } from "node:test";
import assert from "node:assert/strict";
import { compile } from "../src/compile.ts";
import { dayNum } from "../src/dates.ts";
import { periodText, renderReport } from "../src/report.ts";

const report = (files: Record<string, string>, opts = {}) => {
  const { model, diagnostics } = compile(Object.entries(files).map(([path, text]) => ({ path, text })));
  return { model, diagnostics, html: renderReport(model, diagnostics, opts) };
};
const rows = (html: string) => [...html.matchAll(/<tr class="d\d" data-key="([^"]*)"[^]*?<\/tr>/g)].map((m) => ({ key: m[1], html: m[0] }));
const row = (html: string, key: string) => rows(html).find((r) => r.key === key)?.html ?? "";
const hoursIn = (r: string, month: string) => Number(r.match(new RegExp(`data-month="${month}" data-hours="([^"]+)"`))?.[1]);

const shared = {
  "registry.pbt": `calendar CH 8h/d 160h/m
role HW "Hardware"
role SW "Software"
person @alice "Alice <Example>" role:HW loc:CH
person @bob "Bob Example" role:HW loc:CH
person @idle "Idle Example" role:HW loc:CH
project +ALPHA "Alpha charger" 2024-01..2024-02
project +ALPHABET 2024-01..2024-02
project +EMPTY 2024-01
+ALPHA.section "Design section"
+ALPHA.section.task "Build & review" ~40h ?HW 2024-01
+ALPHA.other "Another task" ~30h ?SW 2024-01
+ALPHA.unknown "Estimate needed" ?HW
+ALPHA.zero "Zero estimate" ~0h ?HW`,
  "teams/plan.pbt": "@alice +ALPHA 100%\n@alice +ALPHA.section 50% 2024-01\n@alice +ALPHABET 50% 2024-02\n@bob +ALPHA.other 20%",
  "projects/plan.pbt": "@alice +ALPHA.section.task 25% 2024-01",
};

test("the title states overbookings and missing hours", () => {
  const { html } = report(shared);
  assert.match(html, /<h1>1 person is overbooked, and 30 h of work have no matching booking\.<\/h1>/);
  assert.match(html, /data-goto="people" data-target="person:alice"><b>Alice &lt;Example&gt;<\/b><span>Up to 150% of capacity in Feb 2024/);
  assert.match(html, /data-goto="projects" data-target="project:ALPHA\/role:SW"><b>Software, Alpha charger<\/b><span>30 h in Jan 2024/);
});

test("the title distinguishes a balanced plan, an empty plan and a plan with errors", () => {
  assert.match(report({ "teams/a.pbt": "person @a\nproject +P 2024-01\n@a +P 50%" }).html, /<h1>Nobody is overbooked/);
  assert.match(report({ "a.pbt": "person @a" }).html, /<h1>This plan has no bookings/);
  const broken = report({ "a.pbt": "person @a\nproject +P 2024-13" }).html;
  assert.match(broken, /Fix the 1 error first/);
  assert.match(broken, /a\.pbt, line 2/);
});

test("every finding points at an existing row, and every child row at an existing parent", () => {
  const { html } = report(shared);
  const keys = new Set(rows(html).map((r) => r.key));
  assert.equal(keys.size, rows(html).length);
  for (const [, target] of html.matchAll(/data-target="([^"]*)"/g)) assert.ok(keys.has(target), target);
  for (const [, parent] of html.matchAll(/data-parent="([^"]*)"/g)) assert.ok(keys.has(parent), parent);
});

test("only top rows are visible at first; rows with children have a toggle", () => {
  const { html } = report(shared);
  for (const r of rows(html)) {
    assert.equal(/ hidden(?: |>)/.test(r.html.split(">")[0] + ">"), /data-parent=/.test(r.html), r.key);
    assert.equal(/class="toggle" aria-expanded="false"/.test(r.html), html.includes(`data-parent="${r.key}"`), r.key);
  }
});

test("load is a percentage of capacity, with full status detail in the tooltip", () => {
  const alice = row(report(shared).html, "person:alice");
  assert.match(alice, /class="n load asked"[^>]*>100%<\/td>/);
  assert.match(alice, /class="n over"[^>]*>150%<\/td>/);
  assert.match(alice, /120 h confirmed · 40 h requested · 0 h unspecified/);
});

test("bookings without capacity read as away", () => {
  const { html } = report({ "teams/a.pbt": "person @a cap:0%\nproject +P 2024-01\n@a +P 50%" });
  assert.match(row(html, "person:a"), /class="n away"[^>]*>away<\/td>/);
  assert.match(html, /Booked while away in Jan 2024/);
});

test("project and task hours under a person reconcile without counting pins twice", () => {
  const { model, html } = report(shared);
  const task = (path: string) => row(html, `person:alice/ALPHA/${path}`);
  assert.equal(hoursIn(task("ALPHA"), "2024-01"), 80);
  assert.equal(hoursIn(task("ALPHA.section"), "2024-01"), 40);
  assert.equal(hoursIn(task("ALPHA.section.task"), "2024-01"), 40);
  assert.equal(hoursIn(row(html, "person:alice/ALPHA"), "2024-01"), 160);
  assert.match(task("ALPHA"), /Not assigned to a task/);
  assert.match(task("ALPHA.section"), /Rest of this section/);
  assert.match(task("ALPHA.section.task"), /Build &amp; review/);
  assert.match(task("ALPHA.section.task"), /25% · Jan 2024 · 40 h · requested/);
  assert.equal(rows(html).filter((r) => r.key.startsWith("person:alice/ALPHA/")).length, 3);
  for (const month of model.months) {
    const label = month === model.months[0] ? "2024-01" : "2024-02";
    const total = hoursIn(row(html, "person:alice/ALPHA"), label) + hoursIn(row(html, "person:alice/ALPHABET"), label);
    assert.equal(total, model.load.get("alice")!.get(month)!.hours);
  }
});

test("a project booking without tasks has no toggle, and an unbooked person says so", () => {
  const { html } = report(shared);
  assert.doesNotMatch(row(html, "person:alice/ALPHABET"), /class="toggle"/);
  assert.match(row(html, "person:alice/ALPHABET"), /50% · Feb 2024 · 80 h · confirmed/);
  assert.match(row(html, "person:idle"), /no bookings/);
});

test("an exact confirmation replaces its request in the person's rows", () => {
  const { html } = report({
    "registry.pbt": "person @alice\nproject +ALPHA 2024-01\n+ALPHA.task",
    "projects/plan.pbt": "@alice +ALPHA.task 50%", "teams/plan.pbt": "@alice +ALPHA.task 50%",
  });
  assert.equal(rows(html).filter((r) => r.key.startsWith("person:alice/ALPHA/")).length, 1);
  assert.match(row(html, "person:alice/ALPHA/ALPHA.task"), /82 h confirmed · 0 h requested/);
});

test("a project keeps a role gap even when its total booked hours cover the need", () => {
  const { html } = report(shared);
  const total = row(html, "project:ALPHA"), software = row(html, "project:ALPHA/role:SW");
  assert.match(total, /data-need="70" data-booked="192"/);
  assert.match(total, /class="n gap"[^>]*>−30<\/td>/);
  assert.match(software, /data-need="30" data-booked="0"/);
  assert.match(software, /30 h missing/);
  assert.match(row(html, "project:ALPHA/role:HW"), />✓<\/td>/);
});

test("a gap below a tenth of the need is marked as small", () => {
  const { html } = report({ "teams/a.pbt": "calendar C 8h/d 100h/m\nrole HW\nperson @a role:HW loc:C\nproject +P 2024-01\n+P.t ~100h ?HW\n@a +P 95%" });
  assert.match(row(html, "project:P/role:HW"), /class="n gap small"[^>]*>−5<\/td>/);
});

test("a project lists only its own people", () => {
  const { html } = report(shared);
  const people = rows(html).filter((r) => r.key.startsWith("project:ALPHA/person:")).map((r) => r.key.split(":").pop());
  assert.deepEqual(people, ["alice", "bob"]);
  assert.match(row(html, "project:EMPTY"), /Nobody is booked/);
});

test("the schedule shows titles, dates, effort and a bar, and separates zero from missing estimates", () => {
  const { html } = report(shared);
  const task = row(html, "work:ALPHA.section.task");
  assert.match(task, /Build &amp; review <code>\+ALPHA\.section\.task<\/code>/);
  assert.match(task, /<td class="when">Jan 2024<\/td><td class="n total">40<\/td><td class="n total">40<\/td>/);
  assert.match(task, /class="bar" style="left:0%;width:51\.67%"/);
  assert.match(row(html, "work:ALPHA.unknown"), /Not estimated/);
  assert.match(row(html, "work:ALPHA.zero"), /<td class="n total">0<\/td>/);
});

test("work lists earlier tasks first and names what a task waits for", () => {
  const { html } = report({ "a.pbt": "project +P 2024\n+P.a 2024-05 after:.b\n+P.b 2024-01" });
  assert.deepEqual(rows(html).map((r) => r.key).filter((k) => k.startsWith("work:")), ["work:P", "work:P.b", "work:P.a"]);
  assert.match(row(html, "work:P.a"), /after \.b/);
});

test("periods read as months, and partial months keep their days", () => {
  assert.equal(periodText(dayNum(2024, 1, 1), dayNum(2024, 1, 31)), "Jan 2024");
  assert.equal(periodText(dayNum(2024, 1, 1), dayNum(2024, 3, 31)), "Jan–Mar 2024");
  assert.equal(periodText(dayNum(2024, 12, 1), dayNum(2025, 1, 31)), "Dec 2024–Jan 2025");
  assert.equal(periodText(dayNum(2024, 1, 8), dayNum(2024, 1, 31)), "2024-01-08 to 2024-01-31");
  assert.equal(periodText(dayNum(2024, 1, 8), dayNum(2024, 1, 8)), "2024-01-08");
});

test("scenario assumptions stay visibly unverified and escaped", () => {
  const { html } = report(shared, { assumptions: ["A01: historical capacity <unverified>"] });
  assert.match(html, /Scenario assumptions — unverified \(1\)/);
  assert.match(html, /historical capacity &lt;unverified&gt;/);
  assert.doesNotMatch(report(shared).html, /Scenario assumptions/);
});

test("late work without dates reaches the title, the schedule and the problem filter", () => {
  const { model, diagnostics } = compile([{ path: "a.pbt", text: "project +P 2024-01..2024-03\n+P.old \"Old work\" ~50h left:40h 2024-01" }], { asOf: dayNum(2024, 2, 15) });
  const html = renderReport(model, diagnostics, { generated: "2024-02-15" });
  assert.match(html, /<h1>40 h of late work have no dates left\.<\/h1>/);
  assert.match(html, /data-goto="schedule" data-target="work:P\.old"><b>Old work<\/b><span>40 h left after it was due to end in Jan 2024/);
  const task = row(html, "work:P.old");
  assert.match(task, /data-flag/);
  assert.match(task, /class="bar late"/);
  assert.match(html, /class="dated" style="--now:/);
});
