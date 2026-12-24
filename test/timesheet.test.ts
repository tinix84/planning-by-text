import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { mergeEntries, readEntries, writeEntries } from "../src/history.ts";
import { sheetToCsv } from "../src/timesheet.ts";

const HEAD = ["Date", "Person", "Work item", "Hours"];
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
async function entries(rows: unknown[][]) {
  const book = new ExcelJS.Workbook(), sheet = book.addWorksheet("Hours");
  rows.forEach((r) => sheet.addRow(r));
  return readEntries(await sheetToCsv(new Uint8Array(await book.xlsx.writeBuffer()), "hours.xlsx"), "hours.xlsx");
}
const brief = (list: { person?: string; task: string; date: string; hours: number }[]) => list.map((e) => `${e.date} ${e.person} ${e.task} ${e.hours}`);

test("a simple sheet is read whatever the column order, date style or extra columns", async () => {
  const rows = await entries([
    ["hours", "Note", "PERSON", "Task", "Date"],
    [4, "any, text", "@tom", "+A.setup", day("2027-03-01")],
    ["1,5", "", "tom", "A.setup", "02.03.2027"],
    [],
    [{ formula: "1+1", result: 2 }, "", "Ann Example", "A.setup", "2027-03-02"],
  ]);
  assert.deepEqual(brief(rows), ["2027-03-01 tom A.setup 4", "2027-03-02 tom A.setup 1.5", "2027-03-02 Ann Example A.setup 2"]);
});

test("rows for the same person, day and work item add up", async () => {
  assert.deepEqual(brief(await entries([HEAD, ["2027-03-01", "tom", "A", 1.1], ["2027-03-01", "tom", "A", 2.2]])), ["2027-03-01 tom A 3.3"]);
});

test("a wrong row stops the import and is named", async () => {
  await assert.rejects(entries([HEAD, ["2027-03-01", "tom", "A", 1], ["2027-02-30", "tom", "A", 1], ["2027-03-01", "", "A", 1], ["2027-03-01", "tom", "Set up", 1], ["2027-03-01", "tom", "A", "lots"]]),
    (e: Error) => /row 3: /.test(e.message) && /row 4: the person is missing/.test(e.message) && /row 5: "Set up"/.test(e.message) && /row 6: the hours/.test(e.message) && !/row 2/.test(e.message));
  await assert.rejects(entries([["Date", "Person", "Hours"]]), /no column work item/);
  await assert.rejects(entries([HEAD]), /has no hours/);
  await assert.rejects(sheetToCsv(new TextEncoder().encode("Date,Person"), "x.xlsx"), /not a readable/);
});

test("importing the sheet again changes nothing, and corrected, moved or deleted rows do not stay behind", async () => {
  const first = await entries([HEAD, ["2027-03-01", "tom", "A", 1], ["2027-03-02", "tom", "A", 2], ["2027-03-03", "tom", "A", 3], ["2027-03-02", "ann", "A", 5]]);
  const once = mergeEntries([], first), stored = readEntries(writeEntries(once.entries), "actuals.csv");
  assert.deepEqual(stored, once.entries);
  const twice = mergeEntries(stored, first);
  assert.deepEqual([twice.added, twice.repeated, twice.corrected.length, twice.removed], [0, 4, 0, 0]);
  const changed = mergeEntries(stored, await entries([HEAD, ["2027-03-01", "tom", "A", 1.5], ["2027-03-02", "tom", "B", 2], ["2027-03-03", "tom", "A", 3]]));
  assert.deepEqual([changed.added, changed.corrected.length, changed.removed], [1, 1, 1]);
  assert.deepEqual(brief(changed.entries).sort(), ["2027-03-01 tom A 1.5", "2027-03-02 ann A 5", "2027-03-02 tom B 2", "2027-03-03 tom A 3"]);
});

test("a later sheet keeps earlier days and rows that came from a CSV", async () => {
  const csv = readEntries("entry,task,date,hours\n7,A,2027-03-05,8\n", "t");
  const march = mergeEntries(csv, await entries([HEAD, ["2027-03-01", "tom", "A", 1]])).entries;
  const april = mergeEntries(march, await entries([HEAD, ["2027-04-01", "tom", "A", 2], ["2027-04-02", "tom", "A", 2]]));
  assert.equal(april.removed, 0);
  assert.equal(april.entries.reduce((sum, e) => sum + e.hours, 0), 13);
});

test("the example sheet gives the same history as the example CSV", () => {
  const dir = mkdtempSync(join(tmpdir(), "pbt-hours-"));
  copyFileSync("examples/coffee/history/first-kiosk.past", join(dir, "first-kiosk.past"));
  const run = (...args: string[]) => spawnSync(process.execPath, ["src/cli.ts", "history", dir, ...args], { encoding: "utf8" });
  const r = run("--import", "examples/coffee/imports/hours.xlsx");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /2 entries added[\s\S]*4 h planned, 6 h actual, 2 h over/);
  assert.match(readFileSync(join(dir, "actuals.csv"), "utf8"), /^entry,task,date,hours,person\n.*,tom\n/);
  assert.match(run("--import", "examples/coffee/imports/hours.xlsx").stdout, /0 entries added, 2 already imported/);
  const missing = run("--import", "nothing.xlsx");
  assert.equal(missing.status, 2);
  assert.doesNotMatch(missing.stderr, /at .*\.ts/);
});
