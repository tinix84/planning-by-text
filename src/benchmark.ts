// The two milestone benchmarks: estimates against history (R9) and working time (R7). Pure.
import { estimateFrom, median, positive, readCsv, type History } from "./history.ts";

export type ReplayCase = { job: string; actual: number; assistant?: number; benchmark?: number };
export type Replay = {
  cases: ReplayCase[]; common: number; assistantError?: number; benchmarkError?: number;
  assistantCoverage: number; benchmarkCoverage: number; pass: boolean; reason: string;
};

/** Without `estimates`, the assistant side is pbt's own lesson-adjusted estimate (midpoint when a fact is unknown). */
export function replay(h: History, estimates?: Map<string, number>): Replay {
  const jobs = [...h.jobs.values()].filter((j) => j.kind && j.started !== undefined && h.actuals.has(j.path))
    .sort((a, b) => a.started! - b.started! || a.path.localeCompare(b.path));
  for (const id of estimates?.keys() ?? []) if (!jobs.some((j) => j.path === id)) throw new Error(`no replay case ${id}`);
  const cases = jobs.map((j): ReplayCase => {
    const past = [...h.jobs.values()].filter((p) => p.kind === j.kind && p.finished !== undefined && p.finished < j.started! && h.actuals.has(p.path));
    const own = estimates ? undefined : estimateFrom(h, j.kind!, j.facts, j.started);
    return { job: j.path, actual: h.actuals.get(j.path)!, benchmark: median(past.map((p) => h.actuals.get(p.path)!)),
      assistant: estimates ? estimates.get(j.path) : own && (own.low + own.high) / 2 };
  });
  return score(cases);
}

export function score(cases: ReplayCase[]): Replay {
  const both = cases.filter((c) => c.assistant !== undefined && c.benchmark !== undefined);
  const mean = (f: (c: ReplayCase) => number) => both.length ? both.reduce((s, c) => s + Math.abs(f(c) - c.actual), 0) / both.length : undefined;
  const assistantError = mean((c) => c.assistant!), benchmarkError = mean((c) => c.benchmark!);
  const assistantCoverage = cases.filter((c) => c.assistant !== undefined).length, benchmarkCoverage = cases.filter((c) => c.benchmark !== undefined).length;
  const lower = both.length > 0 && assistantError! < benchmarkError! - 1e-9, covers = assistantCoverage >= benchmarkCoverage;
  const reason = !both.length ? "No case has both estimates, so the error cannot be compared."
    : !lower ? "The assistant's mean error is not lower." : !covers ? "The assistant estimates fewer cases than the benchmark." : "Lower mean error and at least equal coverage.";
  return { cases, common: both.length, assistantError, benchmarkError, assistantCoverage, benchmarkCoverage, pass: lower && covers, reason };
}

export type PilotRun = { planner: string; brief: string; method: "current" | "assisted"; minutes: number; corrections: number; passed: boolean; conflict: boolean };
export const PILOT_COLUMNS = "planner,brief,method,minutes,corrections,checklist_passed,conflict_found";

export function readPilot(text: string, file: string): PilotRun[] {
  const yes = (s: string) => { if (s !== "yes" && s !== "no") throw new Error(`${file}: expected yes or no, got ${s}`); return s === "yes"; };
  return readCsv(text, PILOT_COLUMNS, file).map(([planner, brief, method, minutes, corrections, passed, conflict]) => {
    if (method !== "current" && method !== "assisted") throw new Error(`${file}: method is current or assisted, got ${method}`);
    return { planner, brief, method, minutes: positive(minutes, "minutes"), corrections: positive(corrections, "corrections"), passed: yes(passed), conflict: yes(conflict) };
  });
}

export function judgePilot(runs: PilotRun[]): { valid: boolean; pass: boolean; current: number; assisted: number; limit: number; reasons: string[] } {
  const reasons: string[] = [];
  const planners = [...new Set(runs.map((r) => r.planner))], briefs = [...new Set(runs.map((r) => r.brief))];
  const crossed = runs.length === 4 && planners.length === 2 && briefs.length === 2
    && planners.every((p) => new Set(runs.filter((r) => r.planner === p).map((r) => r.method)).size === 2 && new Set(runs.filter((r) => r.planner === p).map((r) => r.brief)).size === 2)
    && briefs.every((b) => new Set(runs.filter((r) => r.brief === b).map((r) => r.method)).size === 2);
  if (!crossed) reasons.push("The design needs two planners and two briefs, each planner using each method once, with the assignment reversed for the second planner.");
  const total = (m: PilotRun["method"]) => runs.filter((r) => r.method === m).reduce((s, r) => s + r.minutes, 0);
  const current = total("current"), assisted = total("assisted"), limit = current * 0.75;
  for (const r of runs) {
    if (!r.passed) reasons.push(`${r.planner} on ${r.brief} (${r.method}): the plan did not pass the checklist.`);
    if (!r.conflict) reasons.push(`${r.planner} on ${r.brief} (${r.method}): the known scheduling conflict was not found.`);
  }
  if (assisted > limit + 1e-9) reasons.push(`Assisted time is ${assisted} min, above the limit of ${limit} min.`);
  if (current <= 0) reasons.push("No current-workflow time is recorded.");
  return { valid: crossed, pass: !reasons.length, current, assisted, limit, reasons };
}
