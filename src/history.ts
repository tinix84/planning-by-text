// Past work: what was planned, what it took, and what was learned. Pure.
// Records are .past text files. Actual hours come from imported CSV and are never typed in (ADR 0006).
import { readTexts, type Brief } from "./brief.ts";
import { fmt, parsePoint } from "./dates.ts";
import { parseEffort, PATH, tokenize, type Diag, type Loc } from "./parse.ts";

export type Entry = { entry: string; task: string; date: string; hours: number; person?: string };
export type Job = { path: string; title: string; kind?: string; planned?: number; started?: number; finished?: number; facts: Record<string, string>; at: Loc };
export type Lesson = { task: string; hours: number; when?: { fact: string; value: string }; text: string; source: string; at: Loc };
export type Result = { task: string; name: string; value: number; day: number; source: string; at: Loc };
export type History = { jobs: Map<string, Job>; lessons: Lesson[]; results: Result[]; actuals: Map<string, number>; diagnostics: Diag[] };

const COLUMNS = "entry,task,date,hours";
export const PERSON_COLUMNS = `${COLUMNS},person`;
export const SHEET = "sheet:"; // starts the entry IDs made for a spreadsheet, which has none of its own

/** Plain comma-separated rows with a fixed header; no quoting, so a stray comma is an error instead of a shifted column. */
export function readCsv(text: string, header: string, file: string): string[][] {
  const [head, ...rows] = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (head?.replace(/\s/g, "") !== header) throw new Error(`${file} needs the header ${header}`);
  return rows.map((row, i) => {
    const cells = row.split(",").map((c) => c.trim());
    if (cells.length !== header.split(",").length || cells.some((c) => !c)) throw new Error(`${file}, row ${i + 2}: expected ${header}`);
    return cells;
  });
}

export function positive(text: string, what: string): number {
  if (!/^\d+(\.\d+)?$/.test(text) || !Number.isFinite(+text)) throw new Error(`${what} is not a number of zero or more: ${text}`);
  return +text;
}

export function readEntries(text: string, file: string): Entry[] {
  const named = /^\uFEFF?[^\r\n]*,\s*person\s*(\r?\n|$)/.test(text);
  return readCsv(text, named ? PERSON_COLUMNS : COLUMNS, file).map(([entry, task, date, hours, person]) => {
    if (!PATH.test(task)) throw new Error(`${file}: bad task path ${task}`);
    if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw new Error(`${file}: bad date ${date}`);
    parsePoint(date);
    return { entry, task, date, hours: positive(hours, `${file}: hours of ${entry}`), ...(person && person !== "-" ? { person } : {}) };
  });
}

/**
 * The entry id makes a repeated import harmless. The system of record wins when an entry was corrected there.
 * Spreadsheet rows have no id, so between a person's first and last date in the sheet, the sheet replaces their earlier rows.
 */
export function mergeEntries(stored: Entry[], incoming: Entry[]): { entries: Entry[]; added: number; corrected: string[]; repeated: number; removed: number } {
  const all = new Map(stored.map((e) => [e.entry, e])), corrected: string[] = [], fresh = new Set<string>();
  let added = 0, repeated = 0;
  for (const e of incoming) {
    if (fresh.has(e.entry)) throw new Error(`entry ${e.entry} appears twice in the import`);
    fresh.add(e.entry);
    const old = all.get(e.entry);
    if (!old) added++;
    else if (old.task === e.task && old.date === e.date && old.hours === e.hours && (!e.person || old.person === e.person)) repeated++;
    else corrected.push(e.entry);
    all.set(e.entry, e.person ? e : { ...e, ...(old?.person ? { person: old.person } : {}) });
  }
  const spans = new Map<string, [string, string]>();
  for (const e of incoming) if (e.entry.startsWith(SHEET) && e.person) {
    const [from, to] = spans.get(e.person) ?? [e.date, e.date];
    spans.set(e.person, [e.date < from ? e.date : from, e.date > to ? e.date : to]);
  }
  let removed = 0;
  for (const e of stored) {
    const span = e.person && e.entry.startsWith(SHEET) ? spans.get(e.person) : undefined;
    if (span && !fresh.has(e.entry) && span[0] <= e.date && e.date <= span[1]) { all.delete(e.entry); removed++; }
  }
  return { entries: [...all.values()].sort((a, b) => a.date.localeCompare(b.date) || a.entry.localeCompare(b.entry)), added, corrected, repeated, removed };
}
export function writeEntries(entries: Entry[]): string {
  const named = entries.some((e) => e.person);
  return [named ? PERSON_COLUMNS : COLUMNS, ...entries.map((e) => [e.entry, e.task, e.date, e.hours, ...(named ? [e.person ?? "-"] : [])].join(","))].join("\n") + "\n";
}

export function parseHistory(files: { path: string; text: string }[], entries: Entry[] = []): History {
  const h: History = { jobs: new Map(), lessons: [], results: [], actuals: new Map(), diagnostics: [] };
  const error = (code: string, msg: string, loc: Loc) => h.diagnostics.push({ level: "error", code, msg, loc });
  for (const f of files) f.text.split(/\r?\n/).forEach((raw, i) => {
    const at = { file: f.path, line: i + 1 }, toks = tokenize(raw);
    if (!toks.length) return;
    try {
      const [head, task, ...rest] = toks;
      if (!["job", "lesson", "result"].includes(head)) throw new Error("cannot tell what this line is (start with job, lesson or result)");
      if (!task || !PATH.test(task)) throw new Error(`${head} needs a task path such as KIOSK.setup`);
      const { title, source, assumed, words } = readTexts(rest);
      if (assumed) throw new Error("past work needs a source, not an assumption");
      if (head === "job") {
        if (h.jobs.has(task)) { error("E005", `job ${task} already recorded on line ${h.jobs.get(task)!.at.line} of ${h.jobs.get(task)!.at.file}`, at); return; }
        const job: Job = { path: task, title: title || task, facts: {}, at };
        for (const w of words) {
          const m = w.match(/^([A-Za-z_]\w*):(\S+)$/);
          if (!m) throw new Error(`unexpected: ${w}`);
          if (m[1] === "kind") job.kind = m[2];
          else if (m[1] === "planned") job.planned = parseEffort(m[2]);
          else if (m[1] === "started") job.started = parsePoint(m[2])[0];
          else if (m[1] === "finished") job.finished = parsePoint(m[2])[1];
          else job.facts[m[1]] = m[2];
        }
        h.jobs.set(task, job);
        return;
      }
      if (!source) throw new Error(`${head} needs source "..."`);
      if (head === "lesson") {
        const [hours, when, ...extra] = words;
        const m = when?.match(/^([A-Za-z_]\w*):(\S+)$/);
        if (!hours || extra.length || (when && !m) || !title) throw new Error('lesson needs: lesson <task> <hours>h [fact:value] "what happened" source "..."');
        h.lessons.push({ task, hours: parseEffort(hours), when: m ? { fact: m[1], value: m[2] } : undefined, text: title, source, at });
      } else {
        const [name, value, date, ...extra] = words;
        if (!name || !value || !date || extra.length) throw new Error('result needs: result <task> <measure or condition> <number or yes/no> <date> source "..."');
        h.results.push({ task, name, value: value === "yes" ? 1 : value === "no" ? 0 : positive(value, name), day: parsePoint(date)[1], source, at });
      }
    } catch (e) { error("E001", `${(e as Error).message}  ⟶  ${raw.trim()}`, at); }
  });
  for (const l of h.lessons) if (!h.jobs.has(l.task)) error("E003", `lesson on unknown job ${l.task}`, l.at);
  for (const e of entries) h.actuals.set(e.task, (h.actuals.get(e.task) ?? 0) + e.hours);
  for (const task of h.actuals.keys()) if (!h.jobs.has(task))
    h.diagnostics.push({ level: "warning", code: "W205", msg: `imported hours on ${task}, which has no job record` });
  return h;
}

export type Variance = { job: Job; actual?: number; overrun?: number; lessons: Lesson[]; unexplained?: number };
export function variances(h: History): Variance[] {
  return [...h.jobs.values()].map((job) => {
    const actual = h.actuals.get(job.path), lessons = h.lessons.filter((l) => l.task === job.path);
    const overrun = actual === undefined || job.planned === undefined ? undefined : actual - job.planned;
    return { job, actual, overrun, lessons, unexplained: overrun === undefined ? undefined : overrun - lessons.reduce((s, l) => s + l.hours, 0) };
  });
}

export const median = (xs: number[]): number | undefined => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export type Estimate = { low: number; high: number; unknown: string[]; trace: string[]; jobs: string[] };
const h1 = (x: number) => `${Math.round(x * 100) / 100} h`;

/** Comparable work, minus what was specific to those sites, plus what the new site's facts call for. */
export function estimateFrom(h: History, kind: string, facts: Record<string, string | undefined>, before = Infinity): Estimate | undefined {
  const past = [...h.jobs.values()].filter((j) => j.kind === kind && j.finished !== undefined && j.finished < before && h.actuals.has(j.path));
  if (!past.length) return undefined;
  const trace: string[] = [], extras = new Map<string, Map<string, number[]>>();
  const bases = past.map((j) => {
    const actual = h.actuals.get(j.path)!;
    const special = h.lessons.filter((l) => l.task === j.path && l.when);
    for (const l of special) {
      const values = extras.get(l.when!.fact) ?? new Map<string, number[]>();
      extras.set(l.when!.fact, values.set(l.when!.value, [...(values.get(l.when!.value) ?? []), l.hours]));
    }
    const base = actual - special.reduce((s, l) => s + l.hours, 0);
    trace.push(`${j.path}: ${j.planned === undefined ? "no baseline" : `${h1(j.planned)} planned`}, ${h1(actual)} actual${special.map((l) => ` - ${h1(l.hours)} (${l.text}, when ${l.when!.fact} is ${l.when!.value}; ${l.source})`).join("")}${special.length ? ` = ${h1(base)}` : ""}`);
    return base;
  });
  let low = median(bases)!, high = low;
  if (past.length > 1) trace.push(`Median of ${past.length} jobs: ${h1(low)}`);
  const unknown: string[] = [];
  for (const [fact, values] of extras) {
    const cost = (v: string) => median(values.get(v)!)!;
    const now = facts[fact];
    if (now === undefined) {
      unknown.push(fact);
      const most = Math.max(...[...values.keys()].map(cost));
      high += most;
      trace.push(`${fact} is unknown here: up to ${h1(most)} more`);
    } else if (values.has(now)) {
      low += cost(now); high += cost(now);
      trace.push(`${fact} is ${now} here: + ${h1(cost(now))}`);
    } else trace.push(`${fact} is ${now} here: nothing to add`);
  }
  return { low, high, unknown, trace, jobs: past.map((j) => j.path) };
}

/** Evidence for each route step that names comparable work with like:. */
export function estimateBrief(brief: Brief, h?: History): { step: string; title: string; stated?: number; like?: string; estimate?: Estimate; advice: string }[] {
  const facts = Object.fromEntries([...brief.facts.values()].map((f) => [f.id, f.value]));
  return [...brief.options.values()].flatMap((o) => o.steps.map((s) => {
    const estimate = s.like && h ? estimateFrom(h, s.like, facts) : undefined;
    const base = { step: s.path, title: s.title, stated: s.effort, like: s.like, estimate };
    if (!estimate) return { ...base, advice: `${s.effort === undefined ? "No estimate." : "Provisional."} ${s.like ? `No finished ${s.like} job with actual hours is on record; one such record, or a timed trial, would settle it.` : "Name comparable work with like:<kind>, or time a trial."}` };
    if (estimate.unknown.length) return { ...base, advice: `Between ${h1(estimate.low)} and ${h1(estimate.high)}. An inspection that settles "${estimate.unknown.map((f) => brief.facts.get(f)?.title ?? f).join('", "')}" narrows it.${s.effort === undefined ? "" : ` The brief says ${h1(s.effort)}.`}` };
    return { ...base, advice: `${h1(estimate.low)} from past work${s.effort !== undefined && Math.abs(s.effort - estimate.low) > 0.005 ? `; the brief says ${h1(s.effort)}` : ""}.` };
  }));
}

/** What an estimator may see at kickoff: earlier finished work only, and nothing about how this job went. */
export function kickoffEvidence(h: History, path: string): string[] {
  const job = h.jobs.get(path);
  if (!job?.kind || job.started === undefined) throw new Error(`${path} needs a job line with kind: and started:`);
  const facts = Object.entries(job.facts).map(([k, v]) => `${k} is ${v}`).join(", ");
  const est = estimateFrom(h, job.kind, job.facts, job.started);
  return [`${job.title} (${job.path}), kind ${job.kind}, started ${fmt(job.started)}${facts ? `, ${facts}` : ""}`,
    ...(est ? est.trace.filter((t) => est.jobs.some((j) => t.startsWith(`${j}:`))) : ["No comparable work had finished by then."])];
}
