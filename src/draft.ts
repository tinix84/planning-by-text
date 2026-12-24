// From a selected option to a draft plan, and the review that ties a plan back to its brief. Pure.
import { compareBrief, backward, show, type Brief, type Condition, type Step } from "./brief.ts";
import { compile, type SourceFile } from "./compile.ts";
import { fmt, isDateLike, isWorkday } from "./dates.ts";
import { parseFile, tokenize, type Diag, type Stmt } from "./parse.ts";
import type { History } from "./history.ts";

const HOURS_PER_DAY = 8;
type Slot = { s: number; e: number; open: boolean }; // open: an unknown lead time makes the dates a latest limit only

const back = (day: number, workdays: number): number => {
  while (workdays > 0) if (isWorkday(--day)) workdays--;
  return day;
};

/** Whole working days of a step when its crew works together. `factor` stretches the effort in a simulation. */
export const workingDays = (step: Step, factor = 1): number =>
  Math.max(1, Math.ceil((step.effort ?? 0) * factor / (HOURS_PER_DAY * step.crew) - 1e-9));

/** Latest dates that still meet the deadline. Steps last whole working days. */
export function scheduleBackward(steps: Step[], deadline: number): Map<string, Slot> {
  const followers = new Map<string, Step[]>(steps.map((s) => [s.path, []]));
  for (const s of steps) for (const n of s.needs) followers.get(n)!.push(s);
  const out = new Map<string, Slot>();
  const place = (step: Step): Slot => {
    const known = out.get(step.path);
    if (known) return known;
    const next = followers.get(step.path)!.map(place);
    const wait = typeof step.lead === "number" ? step.lead : 0;
    const e = !next.length ? deadline : step.sameDay ? Math.min(...next.map((n) => n.s)) : back(Math.min(...next.map((n) => n.s)), 1 + wait);
    const days = workingDays(step);
    const slot = { s: back(e, days - 1), e, open: step.lead === "?" || next.some((n) => n.open) };
    out.set(step.path, slot);
    return slot;
  };
  steps.forEach(place);
  return out;
}

const target = (brief: Brief, c: Condition): string => c.by !== undefined ? `by ${fmt(c.by)}`
  : c.check ? `${c.check.measure} ${c.check.op} ${c.check.target === undefined ? "?" : show(c.check.target, brief.measures.get(c.check.measure)!.unit)}` : "not measured";

/** Plan files for one option. `source` is the text of the brief, whose step lines are carried over. */
export function draftPlan(brief: Brief, source: string, optionId: string): SourceFile[] {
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
  // The plan's after: starts on a later day, so a same-day predecessor is replaced by what it needs itself.
  const dayBefore = (s: Step): string[] => [...new Set(s.needs.flatMap((n) => byPath.get(n)!.sameDay ? dayBefore(byPath.get(n)!) : [n]))];

  const note = (s: string) => `# ${s}`;
  const open: string[] = judged.checks.filter((c) => c.status === "missing").map((c) => `${c.condition.title}: ${c.detail}`);
  if (deadline === undefined) open.push("No opening or delivery date is agreed, so the tasks have no dates.");
  for (const f of brief.facts.values()) if (f.value === undefined) open.push(`Still unknown: ${f.title}`);
  for (const q of brief.questions) open.push(q.text);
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
    const slot = slots?.get(path);
    const dates = !slot || kept.some(isDateLike) ? [] : [slot.open ? `..${fmt(slot.e)}` : slot.s === slot.e ? fmt(slot.s) : `${fmt(slot.s)}..${fmt(slot.e)}`];
    const needs = dayBefore(step), first = step.needs.filter((n) => byPath.get(n)!.sameDay);
    tasks.push([`+${moved(path)}`, ...kept, ...dates,
      ...(needs.length ? [`after:${needs.map(moved).join(",")}`] : []),
      ...(first.length ? [`first:${first.map(moved).join(",")}`] : []), `from:${path}`].join(" "));
  }
  const header = [
    note(`Draft from brief ${brief.id}, option ${optionId} (${option.title}). Efforts are requirements; nobody is booked.`),
    note(`Outcome: ${brief.outcome}`),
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
