// From a selected option to a draft plan, and the review that ties a plan back to its brief. Pure.
import { compareBrief, backward, show, type Brief, type Condition, type Step } from "./brief.ts";
import { compile, type SourceFile } from "./compile.ts";
import { fmt, isDateLike } from "./dates.ts";
import { parseFile, tokenize, type Diag, type Stmt } from "./parse.ts";
import type { History } from "./history.ts";
import { scheduleBackward, scheduleForward } from "./schedule.ts";

const target = (brief: Brief, c: Condition): string => c.by !== undefined ? `by ${fmt(c.by)}`
  : c.check ? `${c.check.measure} ${c.check.op} ${c.check.target === undefined ? "?" : show(c.check.target, brief.measures.get(c.check.measure)!.unit)}` : "not measured";

/**
 * Plan files for one option. `source` is the text of the brief, whose step lines are carried over. With a `start` day, tasks
 * get the dates they should happen on and `start_by:` with the latest start; without one, they get the latest dates.
 */
export function draftPlan(brief: Brief, source: string, optionId: string, start?: number): SourceFile[] {
  const judged = compareBrief(brief).judged.find((j) => j.option.id === optionId);
  if (!judged) throw new Error(`unknown option ${optionId}`);
  if (judged.verdict === "infeasible")
    throw new Error(`${optionId} is infeasible: ${judged.checks.filter((c) => c.status === "failed").map((c) => `${c.condition.title}: ${c.detail}`).join("; ")}. Change the brief first if the planner accepts that.`);
  const { option } = judged, root = brief.id;
  if (!option.steps.length) throw new Error(`${optionId} has no steps to plan`);
  const moved = (path: string) => root + path.slice(optionId.length);
  const byPath = new Map(option.steps.map((s) => [s.path, s]));
  const deadlines = [...brief.conditions.values()].flatMap((c) => c.by ?? []);
  const deadline = deadlines.length ? Math.min(...deadlines) : undefined;
  const slots = deadline === undefined ? undefined : scheduleBackward(option.steps, deadline);
  const planned = start === undefined ? undefined : scheduleForward(option.steps, start);
  // The plan's after: starts on a later day, so a same-day predecessor is replaced by what it needs itself.
  const dayBefore = (s: Step): string[] => [...new Set(s.needs.flatMap((n) => byPath.get(n)!.sameDay ? dayBefore(byPath.get(n)!) : [n]))];

  const note = (s: string) => `# ${s}`;
  const open: string[] = judged.checks.filter((c) => c.status === "missing").map((c) => `${c.condition.title}: ${c.detail}`);
  if (deadline === undefined) open.push("No opening or delivery date is agreed, so the tasks have no dates.");
  for (const f of brief.facts.values()) if (f.value === undefined) open.push(`Still unknown: ${f.title}`);
  for (const q of brief.questions) open.push(q.text);
  const late = planned && slots ? option.steps.filter((s) => planned.get(s.path)!.s > slots.get(s.path)!.s) : [];
  if (late.length) open.push(`Starting on ${fmt(start!)} misses the final date, even at the estimates. Too late: ${late.map((s) => `"${s.title}"`).join(", ")}.`);
  const waits = option.steps.filter((s) => s.lead === "?");
  for (const s of waits) open.push(`Lead time after "${s.title}" is unknown.${slots ? ` ${fmt(slots.get(s.path)!.e)} is the latest finish with no waiting at all; each working day of lead time moves it one working day earlier.` : ""}`);
  for (const s of option.steps) if (s.effort === undefined) open.push(`Effort of "${s.title}" is not estimated.`);

  const roles: string[] = [], tasks: string[] = [];
  for (const raw of source.split(/\r?\n/)) {
    const toks = tokenize(raw);
    if (toks[0] === "role" || toks[0] === "calendar") roles.push(toks.join(" "));
    if (!toks[0]?.startsWith(`+${optionId}.`)) continue;
    const path = toks[0].slice(1), step = byPath.get(path);
    const kept = toks.slice(1).filter((t) => !/^(after|lead|same_day):/.test(t));
    if (!step) { tasks.push([`+${moved(path)}`, ...kept].join(" ")); continue; } // a group: its links are on the steps below
    const slot = (planned ?? slots)?.get(path), latest = planned && slots?.get(path);
    const dates = !slot || kept.some(isDateLike) ? [] : [slot.open ? `..${fmt(slot.e)}` : slot.s === slot.e ? fmt(slot.s) : `${fmt(slot.s)}..${fmt(slot.e)}`];
    const needs = dayBefore(step), first = step.needs.filter((n) => byPath.get(n)!.sameDay);
    tasks.push([`+${moved(path)}`, ...kept, ...dates, ...(latest ? [`start_by:${fmt(latest.s)}`] : []),
      ...(needs.length ? [`after:${needs.map(moved).join(",")}`] : []),
      ...(first.length ? [`first:${first.map(moved).join(",")}`] : []), `from:${path}`].join(" "));
  }
  const header = [
    note(`Draft from brief ${brief.id}, option ${optionId} (${option.title}). Efforts are requirements; nobody is booked.`),
    note(`Outcome: ${brief.outcome}`),
    ...(planned ? [note(`Dates assume a start on ${fmt(start!)} and the estimates. start_by: is the latest start that can still meet the final date, with no margin left.`)]
      : slots ? [note("Dates are the latest that can still meet the final date, with no margin left. Start earlier.")] : []),
    note("Mandatory conditions:"),
    ...[...brief.conditions.values()].map((c) => note(`  ${c.id}: ${c.title} (${target(brief, c)})`)),
    note("Figures for this option:"),
    ...[...option.figures].filter(([, f]) => f.value !== undefined).map(([m, f]) =>
      note(`  ${brief.measures.get(m)!.title}: ${show(f.value!, brief.measures.get(m)!.unit)}, ${f.basis === "assumed" ? "assumed" : "source"}: ${f.note}`)),
    ...(open.length ? [note("Open:"), ...open.map((o) => note(`  ${o}`))] : []),
  ];
  return [
    { path: "registry.pbt", text: [...roles, `project +${root} "${brief.title}" option:${optionId}`, ""].join("\n") },
    { path: `projects/${root}.pbt`, text: [...header, "", ...tasks, ""].join("\n") },
  ];
}

export type Coverage = { condition: Condition; status: "demonstrated" | "failed" | "covered" | "gap"; tasks: string[]; detail: string };
export type PlanReview = { option: string; diagnostics: Diag[]; coverage: Coverage[]; untraced: string[]; missing: string[]; ok: boolean };

/** Does the plan still deliver the brief? Trace every task to the route and every mandatory condition to a check. */
export function reviewPlan(files: SourceFile[], brief: Brief, history?: History): PlanReview {
  const { model, diagnostics } = compile(files);
  const stmts = files.flatMap((f): Stmt[] => parseFile(f.text, f.path, []));
  const project = stmts.find((s) => s.kind === "project" && s.path === brief.id);
  const optionId = project?.kind === "project" ? project.attrs.other.option : undefined;
  const option = optionId ? brief.options.get(optionId) : undefined;
  if (!option) throw new Error(`the plan needs a line: project +${brief.id} ... option:<name of an option in the brief>`);
  const tasks = stmts.flatMap((s) => s.kind === "task" && s.path.startsWith(`${brief.id}.`) && !model.nodes.get(s.path)?.children.length ? [s] : []);
  const route = new Set(option.steps.map((s) => s.path));
  const used = new Set(tasks.map((t) => t.attrs.other.from));
  const untraced = tasks.filter((t) => !route.has(t.attrs.other.from)).map((t) => t.path);
  const missing = backward(option).filter((s) => !used.has(s.path)).map((s) => s.path);

  const coverage = [...brief.conditions.values()].map((condition): Coverage => {
    const { id, by, check } = condition;
    const checking = tasks.filter((t) => t.attrs.other.checks?.split(",").includes(id)).map((t) => t.path);
    if (by !== undefined) {
      const late = tasks.filter((t) => { const n = model.nodes.get(t.path)!; return n.emptyWindow || (n.window?.e ?? n.own.end ?? -Infinity) > by; }).map((t) => t.path);
      if (late.length) return { condition, status: "gap", tasks: late, detail: `cannot be met as planned: ${late.map((p) => `+${p}`).join(", ")} blocked or later than ${fmt(by)}` };
    }
    if (!checking.length) return { condition, status: "gap", tasks: [], detail: `no task checks it (add checks:${id} to the task that does)` };
    const results = (history?.results ?? []).filter((r) => checking.includes(r.task) && (r.name === id || r.name === check?.measure)).sort((a, b) => a.day - b.day);
    const last = results.at(-1);
    if (!last) return { condition, status: "covered", tasks: checking, detail: "planned, not demonstrated yet" };
    const eps = 1e-9;
    const pass = last.name === id ? last.value === 1 : check?.target !== undefined
      && (check.op === "<=" || last.value >= check.target - eps) && (check.op === ">=" || last.value <= check.target + eps);
    const unit = last.name === id ? "yes/no" : brief.measures.get(check!.measure)!.unit;
    return { condition, status: pass ? "demonstrated" : "failed", tasks: checking, detail: `${show(last.value, unit)} on ${fmt(last.day)}, source: ${last.source}` };
  });
  const errors = diagnostics.some((d) => d.level === "error");
  return { option: option.id, diagnostics, coverage, untraced, missing, ok: !errors && !untraced.length && !missing.length && coverage.every((c) => c.status === "covered" || c.status === "demonstrated") };
}
