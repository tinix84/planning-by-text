// Planning assistant commands: compare | simulate | trace | draft | review | diff | estimate | history | slots | replay | pilot
// Commands reach files and output only through Io, so the MCP server can run them inside its workspace.
import { compareBrief, parseBrief, type Brief } from "./brief.ts";
import { comparisonBlocks, toHtml, toMarkdown } from "./brief-view.ts";
import { judgePilot, readPilot, replay } from "./benchmark.ts";
import { compile, type SourceFile } from "./compile.ts";
import { fmt, parsePoint } from "./dates.ts";
import { diffPlans, type PlanDiff } from "./diff.ts";
import { draftPlan, reviewPlan } from "./draft.ts";
import { estimateBrief, kickoffEvidence, mergeEntries, parseHistory, positive, readCsv, readEntries, variances, writeEntries, type History } from "./history.ts";
import type { Diag } from "./parse.ts";
import { applySteps, parseSim, simulate, simulationBlocks } from "./simulate.ts";
import { checkSlots, parseSlots } from "./slots.ts";
import { workPage } from "./work.ts";
import { checkTrace, parseTrace, traceBlocks } from "./trace.ts";

export const ASSISTANT_USAGE = `planning assistant:
  pbt compare  <file.brief> [--set name=number ...] [-o a.html]   compare the options in a brief
  pbt estimate <file.brief> [--history dir]                       ground route efforts in past work
  pbt simulate <file.sim> [--take ID ...] [-o s.html] [--brief new.brief] [--work w.html]  chance to be on time, and what helps most
  pbt trace    <file.trace> [--brief other.brief] [-o t.html]     V-model: need, requirement, design step, test; exit 1 on gaps
  pbt draft    <file.brief> --option ID -o dir [--start YYYY-MM-DD]  write a draft plan; with a start day, show when to start each step
  pbt review   <dir> --brief file.brief [--history dir]           trace tasks and mandatory conditions
  pbt diff     <dir> <proposed-dir> [--accept]                    show, or accept, a proposed revision
  pbt slots    <file.slots>                                       hour-level check of people and equipment
  pbt history  <dir> [--import hours.xlsx|timesheet.csv]          planned against actual hours, with lessons
  pbt replay   <history-dir> [--case TASK | --estimates file.csv] estimate benchmark
  pbt pilot    <runs.csv>                                         working-time benchmark
  pbt mcp      <folder>                                           serve the folder to an AI assistant over MCP (stdio)`;

export type Io = {
  read(path: string): string; exists(path: string): boolean; list(dir: string): string[]; write(path: string, text: string): void;
  readPlan(dir: string): SourceFile[]; print(text: string): void; warn(text: string): void;
};
const join = (...parts: string[]): string => parts.join("/").replace(/\/{2,}/g, "/");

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
const list = (io: Io, title: string, items: string[]) => { if (items.length) io.print(`${title}\n${items.map((i) => `  - ${i}`).join("\n")}\n`); };
const hours = (x?: number) => x === undefined ? "-" : `${Math.round(x * 100) / 100} h`;

function readBrief(io: Io, file: string): { brief: Brief; text: string; diagnostics: Diag[] } {
  const text = io.read(file), { brief, diagnostics } = parseBrief(text, file);
  check(diagnostics);
  return { brief, text, diagnostics };
}

function readHistory(io: Io, dir: string): History {
  const names = io.list(dir).filter((f) => f.endsWith(".past")).sort();
  const store = join(dir, "actuals.csv");
  const h = parseHistory(names.map((f) => ({ path: join(dir, f), text: io.read(join(dir, f)) })), io.exists(store) ? readEntries(io.read(store), store) : []);
  check(h.diagnostics);
  return h;
}

export function printDiff(io: Io, d: PlanDiff): void {
  list(io, "Changes:", d.changes.map((c) => `${c.kind} ${c.key}\n      ${[c.from && `from ${c.from}`, c.to && `to   ${c.to}`, c.kind === "removed" ? undefined : `source: ${c.source ?? "NOT STATED (end the line with # source: ...)"}`].filter(Boolean).join("\n      ")}`));
  io.print(`${d.unchanged} other lines are unchanged.\n`);
  list(io, "Affected tasks, in order:", d.downstream.map((t) => `+${t.path}: ${t.state}`));
  list(io, "New problems:", d.broken.map(line));
  list(io, d.downstream.some((t) => t.state.startsWith("blocked")) ? "No longer reported (blocked tasks can hide problems):" : "Problems solved:", d.fixed.map(line));
}

type Command = (argv: string[], io: Io) => number;

const COMMANDS: Record<string, Command> = {
  compare(argv, io) {
    const { pos: [file], opt } = parseArgs(argv, 1, { "--set": "value", "-o": "value" });
    const set: Record<string, number> = {};
    for (const s of opt.get("--set") ?? []) {
      const m = s.match(/^(\w+)=(-?\d+(?:\.\d+)?)$/);
      if (!m) throw new UsageError(`--set needs name=number, got ${s}`);
      set[m[1]] = +m[2];
    }
    const { brief, diagnostics } = readBrief(io, file), blocks = comparisonBlocks(compareBrief(brief, set), diagnostics), out = opt.get("-o")?.[0];
    if (out) { io.write(out, toHtml(blocks, brief.title)); io.print(`wrote ${out}`); } else io.print(toMarkdown(blocks));
    return 0;
  },

  estimate(argv, io) {
    const { pos: [file], opt } = parseArgs(argv, 1, { "--history": "value" });
    const { brief } = readBrief(io, file), dir = opt.get("--history")?.[0];
    for (const e of estimateBrief(brief, dir ? readHistory(io, dir) : undefined)) {
      io.print(`+${e.step} "${e.title}"\n  ${e.advice}`);
      for (const t of e.estimate?.trace ?? []) io.print(`    ${t}`);
    }
    return 0;
  },

  simulate(argv, io) {
    const { pos: [file], opt } = parseArgs(argv, 1, { "--take": "value", "-o": "value", "--brief": "value", "--work": "value" });
    const { sim, diagnostics } = parseSim(io.read(file), file);
    check(diagnostics);
    const source = join(...file.split(/[\\/]/).slice(0, -1), sim.brief), text = io.read(source);
    const { result, diagnostics: faults } = simulate(text, sim, (opt.get("--take") ?? []).flatMap((s) => s.split(",")));
    check(faults);
    const work = opt.get("--work")?.[0];
    if (work) {
      if (opt.has("--take")) throw new UsageError("--work opens the file as it is; choose the changes on the page");
      io.write(work, workPage(result!.brief.title, text, io.read(file), source, file));
      io.print(`wrote ${work}. Changes on that page are what-ifs; copy them back to keep them.`);
      return 0;
    }
    const blocks = simulationBlocks(result!), out = opt.get("-o")?.[0], brief = opt.get("--brief")?.[0];
    if (brief) {
      if (io.exists(brief)) throw new Error(`${brief} exists; choose a new file so that no brief is overwritten`);
      io.write(brief, applySteps(text, sim, result!.taken));
      io.print(`wrote ${brief} with ${result!.taken.map((l) => l.id).join(", ") || "no lever"}. Draft it with: pbt draft ${brief} --option ${sim.option} --start ${fmt(sim.start)} -o <folder>`);
    }
    if (out) { io.write(out, toHtml(blocks, result!.brief.title)); io.print(`wrote ${out}`); } else io.print(toMarkdown(blocks));
    return 0;
  },

  trace(argv, io) {
    const { pos: [file], opt } = parseArgs(argv, 1, { "--brief": "value", "-o": "value" });
    const { trace, diagnostics } = parseTrace(io.read(file), file);
    check(diagnostics);
    const { brief } = readBrief(io, opt.get("--brief")?.[0] ?? join(...file.split(/[\\/]/).slice(0, -1), trace.brief));
    const { result, diagnostics: faults } = checkTrace(brief, trace);
    check(faults);
    const blocks = traceBlocks(result!), out = opt.get("-o")?.[0];
    if (out) { io.write(out, toHtml(blocks, brief.title)); io.print(`wrote ${out}`); } else io.print(toMarkdown(blocks));
    return result!.gaps.length ? 1 : 0;
  },

  draft(argv, io) {
    const { pos: [file], opt } = parseArgs(argv, 1, { "--option": "value", "-o": "value", "--start": "value" });
    const option = opt.get("--option")?.[0], out = opt.get("-o")?.[0], start = opt.get("--start")?.[0];
    if (!option || !out) throw new UsageError("draft needs --option ID and -o folder");
    const { brief, text } = readBrief(io, file), files = draftPlan(brief, text, option, start === undefined ? undefined : parsePoint(start)[0]);
    if (io.exists(out) && io.list(out).length) throw new Error(`${out} is not empty; choose a new folder so that no plan is overwritten`);
    for (const f of files) { const p = join(out, f.path); io.write(p, f.text); }
    const { diagnostics } = compile(io.readPlan(out));
    io.print(`wrote ${files.map((f) => join(out, f.path)).join(", ")}\n`);
    list(io, "Still open:", files[1].text.split("# Open:\n")[1]?.split("\n\n")[0].split("\n").map((l) => l.replace(/^#\s*/, "")) ?? []);
    list(io, "Lint:", diagnostics.filter((d) => d.level !== "info").map(line));
    return diagnostics.some((d) => d.level === "error") ? 1 : 0;
  },

  review(argv, io) {
    const { pos: [dir], opt } = parseArgs(argv, 1, { "--brief": "value", "--history": "value" });
    const file = opt.get("--brief")?.[0], past = opt.get("--history")?.[0];
    if (!file) throw new UsageError("review needs --brief file.brief");
    const { brief } = readBrief(io, file), r = reviewPlan(io.readPlan(dir), brief, past ? readHistory(io, past) : undefined);
    io.print(`Plan for option ${r.option}: ${r.ok ? "every task and mandatory condition is traced" : "needs attention"}\n`);
    list(io, "Mandatory conditions:", r.coverage.map((c) => `${c.status.toUpperCase()}: ${c.condition.title}. ${c.detail}${c.tasks.length && c.status !== "gap" ? ` (${c.tasks.map((t) => `+${t}`).join(", ")})` : ""}`));
    list(io, "Tasks that do not come from the selected route:", r.untraced.map((t) => `+${t}`));
    list(io, "Route steps missing from the plan:", r.missing.map((t) => `+${t}`));
    list(io, "Lint:", r.diagnostics.filter((d) => d.level !== "info").map(line));
    return r.ok ? 0 : 1;
  },

  diff(argv, io) {
    const { pos: [dir, proposed], opt } = parseArgs(argv, 2, { "--accept": "flag" });
    const before = io.readPlan(dir), after = io.readPlan(proposed), d = diffPlans(before, after);
    printDiff(io, d);
    if (!opt.has("--accept")) { io.print(`Nothing was saved. Accept with: pbt diff ${dir} ${proposed} --accept`); return 0; }
    if (d.errors) { io.warn("Not accepted: the proposal adds lint errors."); return 1; }
    const kept = new Set(after.map((f) => f.path)), gone = before.filter((f) => !kept.has(f.path));
    if (gone.length) { io.warn(`Not accepted: the proposal lacks ${gone.map((f) => f.path).join(", ")}. Copy the whole plan before editing.`); return 1; }
    for (const f of after) { const p = join(dir, f.path); io.write(p, f.text); }
    io.print(`Accepted into ${dir}.${d.broken.length ? " The new problems above are now recorded in the plan and still open." : ""}`);
    return 0;
  },

  slots(argv, io) {
    const { pos: [file] } = parseArgs(argv, 1, {});
    const s = parseSlots(io.read(file), file);
    check(s.diagnostics);
    const checks = checkSlots(s), time = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    for (const c of checks) {
      io.print(`${c.need.title}, ${fmt(c.need.day)} ${time(c.need.from)}-${time(c.need.to)}: ${c.verdict}`);
      for (const f of c.fits) io.print(`  - ${f.id}: ${f.state}, ${f.detail}`);
      if (c.verdict === "conflict") io.print(c.alternatives.length ? `  Free that day: ${c.alternatives.join(", ")}` : "  No slot of this length is free that day.");
    }
    return checks.every((c) => c.verdict === "available") ? 0 : 1;
  },

  history(argv, io) {
    const { pos: [dir], opt } = parseArgs(argv, 1, { "--import": "value" });
    const file = opt.get("--import")?.[0], store = join(dir, "actuals.csv");
    if (file) {
      const m = mergeEntries(io.exists(store) ? readEntries(io.read(store), store) : [], readEntries(io.read(file), file));
      io.write(store, writeEntries(m.entries));
      io.print(`${m.added} entries added, ${m.repeated} already imported, ${m.corrected.length} corrected${m.corrected.length ? ` (${m.corrected.join(", ")})` : ""}${m.removed ? `, ${m.removed} removed because the sheet no longer has them` : ""}\n`);
    }
    const h = readHistory(io, dir);
    for (const v of variances(h)) {
      io.print(`${v.job.path} "${v.job.title}": ${hours(v.job.planned)} planned, ${hours(v.actual)} actual${v.overrun ? `, ${hours(Math.abs(v.overrun))} ${v.overrun > 0 ? "over" : "under"}` : ""}`);
      for (const l of v.lessons) io.print(`  - ${hours(l.hours)}: ${l.text} (${l.source})`);
      if (v.unexplained && Math.abs(v.unexplained) > 0.005) io.print(`  - ${hours(v.unexplained)}: reason open`);
    }
    list(io, "\nWarnings:", h.diagnostics.map(line));
    return 0;
  },

  replay(argv, io) {
    const { pos: [dir], opt } = parseArgs(argv, 1, { "--case": "value", "--estimates": "value" });
    const h = readHistory(io, dir), one = opt.get("--case")?.[0], file = opt.get("--estimates")?.[0];
    if (one) { io.print(kickoffEvidence(h, one).join("\n")); return 0; }
    const given = file ? new Map(readCsv(io.read(file), "task,hours", file).map(([t, x]) => [t, positive(x, t)] as const)) : undefined;
    const r = replay(h, given);
    io.print(`| Case | Actual | ${given ? "Assistant" : "Lesson-adjusted"} | Median benchmark |\n| --- | --- | --- | --- |`);
    for (const c of r.cases) io.print(`| ${c.job} | ${hours(c.actual)} | ${hours(c.assistant)} | ${hours(c.benchmark)} |`);
    io.print(`\nMean absolute error on ${r.common} common cases: ${hours(r.assistantError)} against ${hours(r.benchmarkError)}\nCoverage: ${r.assistantCoverage} against ${r.benchmarkCoverage} of ${r.cases.length}\n${r.pass ? "PASS" : "NOT PASSED"}: ${r.reason}`);
    return r.pass ? 0 : 1;
  },

  pilot(argv, io) {
    const { pos: [file] } = parseArgs(argv, 1, {});
    const runs = readPilot(io.read(file), file), p = judgePilot(runs);
    for (const r of runs) io.print(`${r.planner}, ${r.brief}, ${r.method}: ${r.minutes} min, ${r.corrections} corrections`);
    io.print(`\nCurrent ${p.current} min, assisted ${p.assisted} min, limit ${p.limit} min\n${p.pass ? "PASS" : "NOT PASSED"}`);
    list(io, "", p.reasons);
    return p.pass ? 0 : 1;
  },
};

export const isAssistantCommand = (cmd: string): boolean => Object.hasOwn(COMMANDS, cmd);

export function runAssistant(cmd: string, argv: string[], io: Io): number {
  const checked: Io = { ...io, readPlan: (dir) => { const files = io.readPlan(dir); if (!files.length) throw new Error(`no .pbt files under ${dir}`); return files; } };
  try { return COMMANDS[cmd](argv, checked); } catch (e) {
    if (e instanceof Faults) { for (const d of e.diags) io.warn(line(d)); return 1; }
    io.warn((e as Error).message);
    if (e instanceof UsageError) io.warn(ASSISTANT_USAGE);
    return 2;
  }
}
