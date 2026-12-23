// Planning assistant commands: compare | draft | review | diff | estimate | history | slots | replay | pilot
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { compareBrief, parseBrief, type Brief } from "./brief.ts";
import { comparisonBlocks, toHtml, toMarkdown } from "./brief-view.ts";
import { judgePilot, readPilot, replay } from "./benchmark.ts";
import { compile, type SourceFile } from "./compile.ts";
import { fmt } from "./dates.ts";
import { diffPlans } from "./diff.ts";
import { draftPlan, reviewPlan } from "./draft.ts";
import { estimateBrief, kickoffEvidence, mergeEntries, parseHistory, positive, readCsv, readEntries, variances, writeEntries, type History } from "./history.ts";
import type { Diag } from "./parse.ts";
import { checkSlots, parseSlots } from "./slots.ts";

export const ASSISTANT_USAGE = `planning assistant:
  pbt compare  <file.brief> [--set name=number ...] [-o a.html]   compare the options in a brief
  pbt estimate <file.brief> [--history dir]                       ground route efforts in past work
  pbt draft    <file.brief> --option ID -o dir                    write a draft plan for one option
  pbt review   <dir> --brief file.brief [--history dir]           trace tasks and mandatory conditions
  pbt diff     <dir> <proposed-dir> [--accept]                    show, or accept, a proposed revision
  pbt slots    <file.slots>                                       hour-level check of people and equipment
  pbt history  <dir> [--import timesheet.csv]                     planned against actual hours, with lessons
  pbt replay   <history-dir> [--case TASK | --estimates file.csv] estimate benchmark
  pbt pilot    <runs.csv>                                         working-time benchmark`;

type Args = { pos: string[]; opt: Map<string, string[]> };
class UsageError extends Error {}

function parseArgs(argv: string[], positions: number, options: Record<string, "value" | "flag">): Args {
  const pos: string[] = [], opt = new Map<string, string[]>();
  for (let i = 0; i < argv.length; i++) {
    const kind = Object.hasOwn(options, argv[i]) ? options[argv[i]] : undefined;
    if (!kind) { if (argv[i].startsWith("-")) throw new UsageError(`unknown option ${argv[i]}`); pos.push(argv[i]); continue; }
    const value = kind === "flag" ? "" : argv[i + 1];
    if (value === undefined) throw new UsageError(`${argv[i]} needs a value`);
    opt.set(argv[i], [...(opt.get(argv[i]) ?? []), value]);
    if (kind === "value") i++;
  }
  if (pos.length !== positions) throw new UsageError(`expected ${positions} path${positions > 1 ? "s" : ""}, got ${pos.length}`);
  return { pos, opt };
}

class Faults extends Error { diags: Diag[]; constructor(diags: Diag[]) { super("errors"); this.diags = diags; } }
const line = (d: Diag) => `${d.loc ? `${d.loc.file}:${d.loc.line}` : "-"}  ${d.code} ${d.level.padEnd(7)} ${d.msg}`;
const check = (diags: Diag[]) => { if (diags.some((d) => d.level === "error")) throw new Faults(diags); };
const list = (title: string, items: string[]) => { if (items.length) console.log(`${title}\n${items.map((i) => `  - ${i}`).join("\n")}\n`); };
const hours = (x?: number) => x === undefined ? "-" : `${Math.round(x * 100) / 100} h`;

function readBrief(file: string): { brief: Brief; text: string; diagnostics: Diag[] } {
  const text = readFileSync(file, "utf8"), { brief, diagnostics } = parseBrief(text, file);
  check(diagnostics);
  return { brief, text, diagnostics };
}

function readHistory(dir: string): History {
  const names = readdirSync(dir).filter((f) => f.endsWith(".past")).sort();
  const store = join(dir, "actuals.csv");
  const h = parseHistory(names.map((f) => ({ path: join(dir, f), text: readFileSync(join(dir, f), "utf8") })), existsSync(store) ? readEntries(readFileSync(store, "utf8"), store) : []);
  check(h.diagnostics);
  return h;
}

type Command = (argv: string[], readPlan: (dir: string) => SourceFile[]) => number;

const COMMANDS: Record<string, Command> = {
  compare(argv) {
    const { pos: [file], opt } = parseArgs(argv, 1, { "--set": "value", "-o": "value" });
    const set: Record<string, number> = {};
    for (const s of opt.get("--set") ?? []) {
      const m = s.match(/^(\w+)=(-?\d+(?:\.\d+)?)$/);
      if (!m) throw new UsageError(`--set needs name=number, got ${s}`);
      set[m[1]] = +m[2];
    }
    const { brief, diagnostics } = readBrief(file), blocks = comparisonBlocks(compareBrief(brief, set), diagnostics), out = opt.get("-o")?.[0];
    if (out) { writeFileSync(out, toHtml(blocks, brief.title)); console.log(`wrote ${out}`); } else console.log(toMarkdown(blocks));
    return 0;
  },

  estimate(argv) {
    const { pos: [file], opt } = parseArgs(argv, 1, { "--history": "value" });
    const { brief } = readBrief(file), dir = opt.get("--history")?.[0];
    for (const e of estimateBrief(brief, dir ? readHistory(dir) : undefined)) {
      console.log(`+${e.step} "${e.title}"\n  ${e.advice}`);
      for (const t of e.estimate?.trace ?? []) console.log(`    ${t}`);
    }
    return 0;
  },

  draft(argv, readPlan) {
    const { pos: [file], opt } = parseArgs(argv, 1, { "--option": "value", "-o": "value" });
    const option = opt.get("--option")?.[0], out = opt.get("-o")?.[0];
    if (!option || !out) throw new UsageError("draft needs --option ID and -o folder");
    const { brief, text } = readBrief(file), files = draftPlan(brief, text, option);
    if (existsSync(out) && readdirSync(out).length) throw new Error(`${out} is not empty; choose a new folder so that no plan is overwritten`);
    for (const f of files) { const p = join(out, f.path); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, f.text); }
    const { diagnostics } = compile(readPlan(out));
    console.log(`wrote ${files.map((f) => join(out, f.path)).join(", ")}\n`);
    list("Still open:", files[1].text.split("# Open:\n")[1]?.split("\n\n")[0].split("\n").map((l) => l.replace(/^#\s*/, "")) ?? []);
    list("Lint:", diagnostics.filter((d) => d.level !== "info").map(line));
    return diagnostics.some((d) => d.level === "error") ? 1 : 0;
  },

  review(argv, readPlan) {
    const { pos: [dir], opt } = parseArgs(argv, 1, { "--brief": "value", "--history": "value" });
    const file = opt.get("--brief")?.[0], past = opt.get("--history")?.[0];
    if (!file) throw new UsageError("review needs --brief file.brief");
    const { brief } = readBrief(file), r = reviewPlan(readPlan(dir), brief, past ? readHistory(past) : undefined);
    console.log(`Plan for option ${r.option}: ${r.ok ? "every task and mandatory condition is traced" : "needs attention"}\n`);
    list("Mandatory conditions:", r.coverage.map((c) => `${c.status.toUpperCase()}: ${c.condition.title}. ${c.detail}${c.tasks.length && c.status !== "gap" ? ` (${c.tasks.map((t) => `+${t}`).join(", ")})` : ""}`));
    list("Tasks that do not come from the selected route:", r.untraced.map((t) => `+${t}`));
    list("Route steps missing from the plan:", r.missing.map((t) => `+${t}`));
    list("Lint:", r.diagnostics.filter((d) => d.level !== "info").map(line));
    return r.ok ? 0 : 1;
  },

  diff(argv, readPlan) {
    const { pos: [dir, proposed], opt } = parseArgs(argv, 2, { "--accept": "flag" });
    const before = readPlan(dir), after = readPlan(proposed), d = diffPlans(before, after);
    list("Changes:", d.changes.map((c) => `${c.kind} ${c.key}\n      ${[c.from && `from ${c.from}`, c.to && `to   ${c.to}`, c.kind === "removed" ? undefined : `source: ${c.source ?? "NOT STATED (end the line with # source: ...)"}`].filter(Boolean).join("\n      ")}`));
    console.log(`${d.unchanged} other lines are unchanged.\n`);
    list("Affected tasks, in order:", d.downstream.map((t) => `+${t.path}: ${t.state}`));
    list("New problems:", d.broken.map(line));
    list(d.downstream.some((t) => t.state.startsWith("blocked")) ? "No longer reported (blocked tasks can hide problems):" : "Problems solved:", d.fixed.map(line));
    if (!opt.has("--accept")) { console.log(`Nothing was saved. Accept with: pbt diff ${dir} ${proposed} --accept`); return 0; }
    if (d.errors) { console.error("Not accepted: the proposal has lint errors."); return 1; }
    const kept = new Set(after.map((f) => f.path)), gone = before.filter((f) => !kept.has(f.path));
    if (gone.length) { console.error(`Not accepted: the proposal lacks ${gone.map((f) => f.path).join(", ")}. Copy the whole plan before editing.`); return 1; }
    for (const f of after) { const p = join(dir, f.path); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, f.text); }
    console.log(`Accepted into ${dir}.${d.broken.length ? " The new problems above are now recorded in the plan and still open." : ""}`);
    return 0;
  },

  slots(argv) {
    const { pos: [file] } = parseArgs(argv, 1, {});
    const s = parseSlots(readFileSync(file, "utf8"), file);
    check(s.diagnostics);
    const checks = checkSlots(s), time = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    for (const c of checks) {
      console.log(`${c.need.title}, ${fmt(c.need.day)} ${time(c.need.from)}-${time(c.need.to)}: ${c.verdict}`);
      for (const f of c.fits) console.log(`  - ${f.id}: ${f.state}, ${f.detail}`);
      if (c.verdict === "conflict") console.log(c.alternatives.length ? `  Free that day: ${c.alternatives.join(", ")}` : "  No slot of this length is free that day.");
    }
    return checks.every((c) => c.verdict === "available") ? 0 : 1;
  },

  history(argv) {
    const { pos: [dir], opt } = parseArgs(argv, 1, { "--import": "value" });
    const file = opt.get("--import")?.[0], store = join(dir, "actuals.csv");
    if (file) {
      const m = mergeEntries(existsSync(store) ? readEntries(readFileSync(store, "utf8"), store) : [], readEntries(readFileSync(file, "utf8"), file));
      writeFileSync(store, writeEntries(m.entries));
      console.log(`${m.added} entries added, ${m.repeated} already imported, ${m.corrected.length} corrected${m.corrected.length ? ` (${m.corrected.join(", ")})` : ""}\n`);
    }
    const h = readHistory(dir);
    for (const v of variances(h)) {
      console.log(`${v.job.path} "${v.job.title}": ${hours(v.job.planned)} planned, ${hours(v.actual)} actual${v.overrun ? `, ${hours(Math.abs(v.overrun))} ${v.overrun > 0 ? "over" : "under"}` : ""}`);
      for (const l of v.lessons) console.log(`  - ${hours(l.hours)}: ${l.text} (${l.source})`);
      if (v.unexplained && Math.abs(v.unexplained) > 0.005) console.log(`  - ${hours(v.unexplained)}: reason open`);
    }
    list("\nWarnings:", h.diagnostics.map(line));
    return 0;
  },

  replay(argv) {
    const { pos: [dir], opt } = parseArgs(argv, 1, { "--case": "value", "--estimates": "value" });
    const h = readHistory(dir), one = opt.get("--case")?.[0], file = opt.get("--estimates")?.[0];
    if (one) { console.log(kickoffEvidence(h, one).join("\n")); return 0; }
    const given = file ? new Map(readCsv(readFileSync(file, "utf8"), "task,hours", file).map(([t, x]) => [t, positive(x, t)] as const)) : undefined;
    const r = replay(h, given);
    console.log(`| Case | Actual | ${given ? "Assistant" : "Lesson-adjusted"} | Median benchmark |\n| --- | --- | --- | --- |`);
    for (const c of r.cases) console.log(`| ${c.job} | ${hours(c.actual)} | ${hours(c.assistant)} | ${hours(c.benchmark)} |`);
    console.log(`\nMean absolute error on ${r.common} common cases: ${hours(r.assistantError)} against ${hours(r.benchmarkError)}\nCoverage: ${r.assistantCoverage} against ${r.benchmarkCoverage} of ${r.cases.length}\n${r.pass ? "PASS" : "NOT PASSED"}: ${r.reason}`);
    return r.pass ? 0 : 1;
  },

  pilot(argv) {
    const { pos: [file] } = parseArgs(argv, 1, {});
    const runs = readPilot(readFileSync(file, "utf8"), file), p = judgePilot(runs);
    for (const r of runs) console.log(`${r.planner}, ${r.brief}, ${r.method}: ${r.minutes} min, ${r.corrections} corrections`);
    console.log(`\nCurrent ${p.current} min, assisted ${p.assisted} min, limit ${p.limit} min\n${p.pass ? "PASS" : "NOT PASSED"}`);
    list("", p.reasons);
    return p.pass ? 0 : 1;
  },
};

export const isAssistantCommand = (cmd: string): boolean => Object.hasOwn(COMMANDS, cmd);

export function runAssistant(cmd: string, argv: string[], readPlan: (dir: string) => SourceFile[]): number {
  const plan = (dir: string) => { const files = readPlan(dir); if (!files.length) throw new Error(`no .pbt files under ${dir}`); return files; };
  try { return COMMANDS[cmd](argv, plan); } catch (e) {
    if (e instanceof Faults) { for (const d of e.diags) console.error(line(d)); return 1; }
    console.error((e as Error).message);
    if (e instanceof UsageError) console.error(ASSISTANT_USAGE);
    return 2;
  }
}
