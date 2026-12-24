import { after, test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { Workspace } from "../src/workspace.ts";

function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), "pbt-mcp-"));
  cpSync("examples/coffee", join(dir, "coffee"), { recursive: true });
  cpSync("examples/board", join(dir, "board"), { recursive: true });
  cpSync("test/fixtures/basic", join(dir, "basic"), { recursive: true }); // has lint errors of its own
  return dir;
}
const idOf = (text: string) => text.match(/p-[0-9a-f]{8}/)![0];

const dir = folder();
const client = new Client({ name: "test", version: "1.0.0" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: ["src/cli.ts", "mcp", dir], stderr: "ignore" }));
after(() => client.close());
async function call(name: string, args: Record<string, unknown> = {}, fails = false): Promise<string> {
  const r = await client.callTool({ name, arguments: args });
  const text = (r.content as { text: string }[]).map((c) => c.text).join("\n");
  assert.equal(!!r.isError, fails, `${name}: ${text}`);
  return text;
}

test("only accept, discard and import are marked destructive; reads are marked read-only", async () => {
  const { tools } = await client.listTools();
  assert.equal(tools.length, 20);
  assert.deepEqual(tools.filter((t) => t.annotations?.destructiveHint).map((t) => t.name).sort(), ["pbt_accept", "pbt_discard", "pbt_import_hours"]);
  assert.ok(tools.every((t) => t.description && t.annotations));
  for (const topic of ["language", "checks", "brief", "assistant"]) assert.ok((await call("pbt_guide", { topic })).length > 500, topic);
  assert.match(await call("pbt_guide", { topic: "checks" }), /W101/);
});

test("one planning iteration: compare, draft, propose, refine, accept", async () => {
  assert.match(await call("pbt_list"), /coffee\/kiosk\.brief/);
  assert.match(await call("pbt_compare", { brief: "coffee/kiosk.brief" }), /missing evidence/);
  assert.match(await call("pbt_compare", { brief: "coffee/kiosk.brief", set: { cap: 1200 } }), /Recommended: Bean-to-cup/);
  await call("pbt_draft", { brief: "coffee/kiosk.brief", option: "BATCH", folder: "coffee/plan" });
  await call("pbt_draft", { brief: "coffee/kiosk.brief", option: "BATCH", folder: "coffee/plan" }, true); // never overwrites
  const plan = "coffee/plan", file = `${plan}/projects/KIOSK.pbt`, before = readFileSync(join(dir, file), "utf8");
  const row = before.split("\n").find((l) => l.startsWith("+KIOSK.setup"))!;

  const late = row.replace("2027-08-30", "2027-09-02") + " # source: supplier call";
  const shown = await call("pbt_propose", { title: "Delivery slips", plan, edits: [{ file, old_text: row, new_text: late }] });
  assert.match(shown, /\+KIOSK\.open: blocked/);
  assert.doesNotMatch(shown, /NOT STATED/);
  assert.equal(readFileSync(join(dir, file), "utf8"), before);
  const proposal = idOf(shown);
  assert.match(await call("pbt_check", { plan, proposal, contains: "W106" }), /KIOSK\.trial has no dates/);
  assert.doesNotMatch(await call("pbt_check", { plan }), /W106/);
  assert.match(await call("pbt_review", { plan, brief: "coffee/kiosk.brief", proposal }), /GAP: Open the kiosk/);

  // Refine the same proposal: delivery stays on Monday, only the effort changes.
  assert.doesNotMatch(await call("pbt_propose", { proposal, edits: [{ file, old_text: late, new_text: row.replace("~0.75h", "~1h") + " # source: technician" }] }), /blocked/);
  assert.match(await call("pbt_accept", { proposal, approval: "yes, save it" }), /Saved coffee\/plan/);
  assert.match(readFileSync(join(dir, file), "utf8"), /\+KIOSK\.setup .*~1h.*# source: technician/);
  assert.equal(readFileSync(join(dir, ".pbt/proposals", proposal, "before", file), "utf8"), before);
  await call("pbt_accept", { proposal, approval: "again" }, true);
  assert.match(await call("pbt_list"), /Open proposals: none/);
});

test("faults that were already in the plan do not block a proposal; new ones do", async () => {
  const file = "basic/teams/POW.pbt", propose = (new_text: string) => call("pbt_propose", { title: "t", plan: "basic", edits: [{ file, old_text: "@alice +GAMA 10% 2024-01", new_text }] });
  assert.match(await call("pbt_check", { plan: "basic" }), /[1-9]\d* errors/);
  const bad = await propose("@nobody +ALPHA 10% 2024-01");
  assert.match(bad, /Not ready/);
  await call("pbt_accept", { proposal: idOf(bad), approval: "ok" }, true);
  await call("pbt_discard", { proposal: idOf(bad) });
  const good = await propose("@alice +ALPHA 10% 2024-01");
  assert.match(good, /Problems solved:[\s\S]*GAMA/);
  assert.match(await call("pbt_load", { plan: "basic", by: "people", contains: "@alice", proposal: idOf(good) }), /@alice \| POW \| \d+%/);
  await call("pbt_accept", { proposal: idOf(good), approval: "ok" });
});

test("a brief and past work can be edited and used inside a proposal", async () => {
  const brief = "coffee/kiosk.brief", id = idOf(await call("pbt_propose", { title: "Trial passed", edits: [
    { file: brief, old_text: 'value BATCH cups_15   ?    "Time a trial of 20 cups after brewing two batches"', new_text: 'value BATCH cups_15 20 source "trial"' },
    { file: brief, old_text: 'value BATCH decaf_15  ?    "Count the decaf orders in the same trial"', new_text: 'value BATCH decaf_15 4 source "trial"' }] }));
  assert.match(await call("pbt_compare", { brief, proposal: id }), /Recommended: Batch brewer/);
  assert.doesNotMatch(await call("pbt_compare", { brief }), /Recommended/);
  assert.match(await call("pbt_import_hours", { folder: "coffee/history", file: "coffee/imports/site-a.csv" }), /2 entries added/);
  assert.match(await call("pbt_estimate", { brief, history: "coffee/history" }), /Between 4 h and 6 h/);
  assert.match(await call("pbt_list", {}), /Spreadsheets, for pbt_import_hours: coffee\/imports\/hours\.xlsx/);
  assert.match(await call("pbt_import_hours", { folder: "from-excel", file: "coffee/imports/hours.xlsx" }), /2 entries added/);
  await call("pbt_import_hours", { folder: "from-excel", file: "../hours.xlsx" }, true);
  assert.match(await call("pbt_slots", { file: "coffee/trial.slots" }), /conflict/);
  await call("pbt_propose", { proposal: id, edits: [{ file: brief, old_text: '"Order the batch brewer" ~0.5h ?BUY lead:?', new_text: '"Order the batch brewer" ~0.5h ?BUY lead:8d' }] });
  await call("pbt_accept", { proposal: id, approval: "ok" });
  await call("pbt_draft", { brief, option: "BATCH", folder: "coffee/dated", start: "2027-08-09" });
  assert.match(await call("pbt_read", { file: "coffee/dated/projects/KIOSK.pbt" }), /KIOSK\.order .* 2027-08-09 start_by:2027-08-/);
  assert.match(await call("pbt_simulate", { sim: "coffee/kiosk.sim" }), /The date does not hold/);
  assert.match(await call("pbt_simulate", { sim: "coffee/kiosk.sim", take: ["BORROW", "OUTLET"] }), /The date holds/);
  assert.match(await call("pbt_trace", { trace: "board/board.trace" }), /Every need is traced/);
  const page = (await call("pbt_report", { plan: "basic" })).replace("Wrote ", "");
  assert.match(readFileSync(page, "utf8"), /<!doctype html>/i);
});

test("calls stay inside the workspace and answers stay short", async () => {
  for (const file of ["../secret.pbt", "/etc/passwd", "..\\x.pbt", ".pbt/proposals/x.md", "C:/x.pbt"]) await call("pbt_read", { file }, true);
  await call("pbt_read", { file: "coffee" }, true);
  await call("pbt_propose", { title: "t", edits: [{ file: "notes.md", old_text: "", new_text: "x" }] }, true);
  await call("pbt_propose", { title: "t", edits: [{ file: "new/a.pbt", old_text: "", new_text: "x" }] }, true); // no plan given
  await call("pbt_propose", { title: "t", plan: "coffee", edits: [{ file: "basic/registry.pbt", old_text: "role POW", new_text: "x" }] }, true);
  await call("pbt_show_proposal", { proposal: "../../etc" }, true);
  await call("pbt_compare", { brief: "-o" }, true);
  writeFileSync(join(dir, "big.md"), `${"x".repeat(99)}\n`.repeat(1000));
  assert.match(await call("pbt_read", { file: "big.md", limit: 2 }), /2 of 1001 shown\. Continue with offset=2/);
  assert.match(await call("pbt_read", { file: "big.md", limit: 1000 }), /\[Cut: \d+ more characters/);
});

test("workspace: links, stale files, exact quotes and Windows line ends", () => {
  const root = folder(), outside = mkdtempSync(join(tmpdir(), "out-")), ws = new Workspace(root);
  writeFileSync(join(outside, "a.pbt"), "role X\n");
  symlinkSync(outside, join(root, "link"), "junction");
  assert.throws(() => ws.read("link/a.pbt"), /outside/);
  assert.throws(() => ws.write("link/new/b.pbt", "x"), /outside/);
  assert.equal(existsSync(join(outside, "new")), false);

  mkdirSync(join(root, "win"));
  const file = join(root, "win/registry.pbt");
  writeFileSync(file, "role A\r\nrole B\r\nproject +P\r\n");
  const edit = (old_text: string, new_text: string) => ({ file: "win\\registry.pbt", old_text, new_text });
  assert.throws(() => ws.propose({ title: "t", plan: "win", edits: [edit("role", "x")] }), /occurs 2 times/);
  const p = ws.propose({ title: "t", plan: "win", edits: [edit("role A\nrole B", "role A\nrole $& C")] });
  assert.equal(p.planDiff!.errors, true); // $& is kept literally
  ws.propose({ proposal: p.id, edits: [edit("role $& C", "role B\nrole C")] });
  writeFileSync(file, "role A\r\nrole B\r\nproject +P\r\n# planner's own note\r\n");
  assert.throws(() => ws.accept(p.id, "ok"), /changed since/);
  writeFileSync(file, "role A\r\nrole B\r\nproject +P\r\n");
  ws.accept(p.id, "ok");
  assert.equal(readFileSync(file, "utf8"), "role A\r\nrole B\r\nrole C\r\nproject +P\r\n");

  assert.throws(() => ws.propose({ title: "t", plan: "win", edits: [edit("role A", "role Z"), edit("nope", "x")] }), /occurs 0 times/);
  assert.deepEqual(ws.proposals(), []); // a failed call leaves nothing behind
  ws.accept(ws.propose({ title: "new plan", plan: "fresh", edits: [{ file: "fresh/registry.pbt", old_text: "", new_text: "role A\n" }] }).id, "ok");
  assert.equal(readFileSync(join(root, "fresh/registry.pbt"), "utf8"), "role A\n");
});
