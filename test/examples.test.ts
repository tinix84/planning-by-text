import { test } from "node:test";
import assert from "node:assert/strict";
import { readPlan } from "../src/cli.ts";
import { compile } from "../src/compile.ts";
import { dayNum } from "../src/dates.ts";

const findings = (name: string, asOf: number) => {
  const { model, diagnostics } = compile(readPlan(`examples/${name}`), { asOf });
  const codes: Record<string, number> = {};
  for (const d of diagnostics) if (d.level !== "info") codes[d.code] = (codes[d.code] ?? 0) + 1;
  return { model, diagnostics, codes };
};

test("matrix-rd shows overbooked people and role shortfalls without errors", () => {
  const { codes, diagnostics } = findings("matrix-rd", dayNum(2027, 1, 1));
  assert.deepEqual(codes, { W101: 3, W102: 1, W104: 7 });
  const people = diagnostics.filter((d) => d.code === "W101").map((d) => d.msg.split(" ")[0]).sort();
  assert.deepEqual(people, ["@ben", "@chloe", "@goran"]);
});

test("office-move balances", () => {
  assert.deepEqual(findings("office-move", dayNum(2027, 1, 1)).codes, {});
});

test("mid-project separates late work, missing hours and a missing skill", () => {
  const { model, codes } = findings("mid-project", dayNum(2027, 6, 15));
  assert.deepEqual(codes, { W104: 1, W110: 1, W111: 1 });
  assert.equal(model.nodes.get("PORTAL.orders")!.remaining, 180);
});

test("broken reports every planted mistake", () => {
  assert.deepEqual(findings("broken", dayNum(2027, 1, 1)).codes,
    { E001: 2, E002: 1, E003: 2, E004: 1, E005: 1, E006: 1, E007: 1, E008: 1, W104: 1, W106: 2 });
});

test("changes keeps a half-confirmed request, a second role, a budget and a slip visible", () => {
  const { model, diagnostics, codes } = findings("changes", dayNum(2027, 1, 1));
  assert.deepEqual(codes, { W101: 1, W104: 1, W106: 1, W109: 1 });
  assert.equal(diagnostics.filter((d) => d.code === "I202").length, 1);
  assert.equal(model.bookings.filter((b) => b.person === "uma").length, 2);
  assert.equal(model.nodes.get("RELAUNCH.launch")!.emptyWindow, true);
});
