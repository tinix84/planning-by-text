// From a brief to compared alternatives. Pure: no file system, no clock, no model calls.
// An assistant (or a person) writes the .brief file; this module checks it and does the arithmetic.
// Route steps are ordinary plan lines, so compile() validates them and a chosen route can move into a plan.
import { compile, resolveRef, type Model, type Node } from "./compile.ts";
import { fmt, parsePoint } from "./dates.ts";
import { parseFile, tokenize, type Diag, type Loc } from "./parse.ts";

export type Formula = { text: string; names: string[]; run: (get: (name: string) => number) => number };
export type Measure = { id: string; title: string; unit: string; formula?: Formula; at: Loc };
export type Condition = {
  id: string; title: string; source?: string; at: Loc;
  check?: { measure: string; op: ">=" | "<=" | "="; target?: number }; // no target = still open
  by?: number; // latest day; the draft plan is scheduled backward from it
};
export type Preference = { id: string; title: string; measure: string; want: "min" | "max"; rank: number; at: Loc };
export type Given = { id: string; kind: "forecast" | "assume"; title: string; value: number; source?: string; at: Loc };
export type Figure = { value?: number; basis?: "source" | "assumed"; note?: string; at: Loc };
export type Step = { path: string; title: string; roles: Node["roles"]; effort?: number; needs: string[]; // needs: full paths
  checks: string[]; like?: string; lead?: number | "?"; sameDay: boolean; crew: number };
export type Fact = { id: string; title: string; value?: string; source?: string; at: Loc }; // no value = still unknown
export type Option = { id: string; title: string; figures: Map<string, Figure>; steps: Step[]; at: Loc };
export type Brief = {
  id: string; title: string; outcome: string;
  measures: Map<string, Measure>; conditions: Map<string, Condition>; preferences: Map<string, Preference>;
  givens: Map<string, Given>; options: Map<string, Option>; questions: { id: string; text: string }[];
  facts: Map<string, Fact>;
};

export const STAFF_HOURS = "staff_h"; // built-in measure: total effort of a route's steps

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const HEADS = ["brief", "outcome", "measure", "must", "prefer", "forecast", "assume", "fact", "question", "option", "value"];

function num(s: string | undefined): number {
  if (s === "yes") return 1;
  if (s === "no") return 0;
  if (!s || !/^-?\d+(\.\d+)?$/.test(s) || !Number.isFinite(+s)) throw new Error(`not a number: ${s ?? "(nothing)"}`);
  return +s;
}

/** Arithmetic over names and numbers: + - * / and parentheses. */
export function parseFormula(text: string): Formula {
  const toks = text.match(/[A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?|[-+*/()]|\S/g) ?? [];
  const names = new Set<string>();
  type Fn = Formula["run"];
  let i = 0;
  const atom = (): Fn => {
    const t = toks[i++];
    if (t === "(") {
      const inner = sum();
      if (toks[i++] !== ")") throw new Error(`formula needs a closing parenthesis: ${text}`);
      return inner;
    }
    if (t === "-") { const f = atom(); return (g) => -f(g); }
    if (t && NAME.test(t)) { names.add(t); return (g) => g(t); }
    if (t && /^\d/.test(t)) return () => +t;
    throw new Error(`bad formula near "${t ?? "the end"}": ${text}`);
  };
  const chain = (next: () => Fn, ops: Record<string, (a: number, b: number) => number>) => (): Fn => {
    let left = next();
    while (i < toks.length && Object.hasOwn(ops, toks[i])) {
      const op = ops[toks[i++]], a = left, b = next();
      left = (g) => op(a(g), b(g));
    }
    return left;
  };
  const product = chain(atom, { "*": (a, b) => a * b, "/": (a, b) => a / b });
  const sum = chain(product, { "+": (a, b) => a + b, "-": (a, b) => a - b });
  const run = sum();
  if (i < toks.length) throw new Error(`bad formula near "${toks[i]}": ${text}`);
  return { text, names: [...names], run };
}

export function parseBrief(text: string, file = "brief"): { brief: Brief; diagnostics: Diag[] } {
  const diagnostics: Diag[] = [];
  const brief: Brief = {
    id: "", title: "", outcome: "", measures: new Map(), conditions: new Map(), preferences: new Map(),
    givens: new Map(), options: new Map(), questions: [], facts: new Map(),
  };
  const error = (code: string, msg: string, loc?: Loc) => diagnostics.push({ level: "error", code, msg, loc });
  const warn = (code: string, msg: string, loc?: Loc) => diagnostics.push({ level: "warning", code, msg, loc });
  const names = new Map<string, Loc>([[STAFF_HOURS, { file, line: 0 }]]);
  const claim = (id: string | undefined, at: Loc): string => {
    if (!id || !NAME.test(id)) throw new Error(`needs a name made of letters, digits and _: ${id ?? "(nothing)"}`);
    const prev = names.get(id);
    if (prev) throw new Error(prev.line ? `${id} already used on line ${prev.line}` : `${id} is built in`);
    names.set(id, at);
    return id;
  };
  brief.measures.set(STAFF_HOURS, { id: STAFF_HOURS, title: "Staff time for the route", unit: "h", at: { file, line: 0 } });
  const values: { option: string; measure: string; figure: Figure }[] = [];

  // Every line this function understands is blanked; the rest goes to the plan compiler with line numbers intact.
  const planText = text.split(/\r?\n/).map((raw, idx) => {
    const at = { file, line: idx + 1 };
    const toks = tokenize(raw);
    if (!toks.length) return "";
    if (!HEADS.includes(toks[0])) {
      if (/^(\+|role$|calendar$)/.test(toks[0])) return raw;
      error("E001", `cannot tell what this line is (start with ${HEADS.join("/")}, role, calendar or +ROUTE.step)  ⟶  ${raw.trim()}`, at);
      return "";
    }
    try {
      const [head, ...rest] = toks;
      const { title, source, assumed, words } = readTexts(rest);
      if (assumed && head !== "value") throw new Error("assumed belongs on value lines");
      const none = (from: number) => { if (words.length > from) throw new Error(`unexpected: ${words.slice(from).join(" ")}`); };

      if (head === "brief") {
        if (brief.id) throw new Error("a file holds one brief");
        none(1);
        brief.id = claim(words[0], at);
        brief.title = title || brief.id;
      } else if (head === "outcome") {
        if (brief.outcome) throw new Error("a brief has one outcome");
        none(0);
        if (!title) throw new Error("outcome needs a quoted text");
        brief.outcome = title;
      } else if (head === "question") {
        none(1);
        if (!title) throw new Error("question needs a quoted text");
        brief.questions.push({ id: claim(words[0], at), text: title });
      } else if (head === "option") {
        none(1);
        const id = claim(words[0], at);
        brief.options.set(id, { id, title: title || id, figures: new Map(), steps: [], at });
        return `project +${id}`;
      } else if (head === "measure") {
        const eq = words.indexOf("=");
        const formula = eq >= 0 ? parseFormula(words.splice(eq).slice(1).join(" ")) : undefined;
        const unit = words[1]?.match(/^unit:(\S+)$/)?.[1];
        none(unit ? 2 : 1);
        const id = claim(words[0], at);
        brief.measures.set(id, { id, title: title || id, unit: unit ?? "", formula, at });
      } else if (head === "must") {
        const [id, measure, op, target] = words;
        if (!title) throw new Error("must needs a quoted text");
        if (measure === "by") {
          none(3);
          brief.conditions.set(claim(id, at), { id, title, source, by: parsePoint(op ?? "")[1], at });
          return "";
        }
        none(measure ? 4 : 1);
        if (measure && op !== ">=" && op !== "<=" && op !== "=") throw new Error("must compares with >=, <= or =");
        const check = measure ? { measure, op: op as ">=", target: target === "?" ? undefined : num(target) } : undefined;
        brief.conditions.set(claim(id, at), { id, title, source, check, at });
      } else if (head === "prefer") {
        const rank = words.find((w) => /^![1-9]$/.test(w));
        const [id, want, measure, ...extra] = words.filter((w) => w !== rank);
        if ((want !== "min" && want !== "max") || !measure || extra.length) throw new Error("prefer needs: prefer <name> min|max <measure> [!rank]");
        brief.preferences.set(claim(id, at), { id, title: title || id, measure, want, rank: rank ? +rank[1] : 10, at });
      } else if (head === "fact") {
        none(2);
        const [id, value] = words;
        if (!value || !/^(\?|[A-Za-z0-9_-]+)$/.test(value)) throw new Error("fact needs: fact <name> <value or ?>");
        brief.facts.set(claim(id, at), { id, title: title || id, value: value === "?" ? undefined : value, source, at });
      } else if (head === "forecast" || head === "assume") {
        none(2);
        const value = num(words[1]);
        const id = claim(words[0], at);
        brief.givens.set(id, { id, kind: head, title: title || id, value, source, at });
      } else {
        const [option, measure, amount] = words;
        none(3);
        const value = amount === "?" ? undefined : num(amount);
        if (value !== undefined && !source && !assumed) throw new Error('a figure needs source "..." or assumed "..."');
        if (value === undefined && (source || assumed)) throw new Error("an unknown figure cannot have a source");
        values.push({ option, measure, figure: { value, basis: source ? "source" : assumed ? "assumed" : undefined, note: source ?? assumed ?? (title || undefined), at } });
      }
    } catch (e) {
      error("E001", `${(e as Error).message}  ⟶  ${raw.trim()}`, at);
    }
    return "";
  }).join("\n");

  if (!brief.id) error("E001", 'the file needs a line such as: brief KIOSK "September kiosk"');
  if (!brief.outcome) error("E001", 'the file needs a line such as: outcome "What success looks like"');
  if (diagnostics.some((d) => d.code === "E001")) return { brief, diagnostics }; // references would only repeat the same faults

  const known = (id: string, at: Loc) => { if (!brief.measures.has(id)) error("E003", `unknown measure ${id}`, at); };
  for (const c of brief.conditions.values()) if (c.check) known(c.check.measure, c.at);
  for (const p of brief.preferences.values()) known(p.measure, p.at);
  for (const { option, measure, figure } of values) {
    const o = brief.options.get(option), m = brief.measures.get(measure);
    if (!o) error("E003", `unknown option ${option}`, figure.at);
    if (!m) error("E003", `unknown measure ${measure}`, figure.at);
    if (!o || !m) continue;
    if (m.formula || measure === STAFF_HOURS) error("E001", `${measure} is calculated; it cannot be typed in`, figure.at);
    else if (o.figures.has(measure)) error("E005", `${option} ${measure} already stated on line ${o.figures.get(measure)!.at.line}`, figure.at);
    else o.figures.set(measure, figure);
  }
  const done = new Set<string>();
  const visit = (id: string, trail: string[], at: Loc) => {
    const m = brief.measures.get(id);
    if (trail.includes(id)) { error("E007", `formula refers to itself: ${[...trail, id].join(" -> ")}`, at); done.add(id); return; }
    if (!m?.formula || done.has(id)) return;
    for (const n of m.formula.names) {
      if (brief.measures.has(n)) visit(n, [...trail, id], m.at);
      else if (!brief.givens.has(n)) error("E003", `formula uses unknown name ${n}`, m.at);
    }
    done.add(id);
  };
  for (const m of brief.measures.values()) visit(m.id, [], m.at);

  const plan = compile([{ path: file, text: planText }]);
  const lines = new Map(parseFile(planText, file, []).flatMap((x) => x.kind === "task" ? [[x.path, x] as const] : []));
  // The compiler stops at the first undated predecessor, and route steps usually have no dates, so links are checked here.
  diagnostics.push(...plan.diagnostics.filter((d) => d.level === "error" && d.code !== "E006" && d.code !== "E007"));
  for (const o of brief.options.values()) {
    if (o.title !== o.id && brief.outcome.toLowerCase().includes(o.title.toLowerCase()))
      warn("W201", `the outcome already names option ${o.id}; describe the result, not a solution`, o.at);
    o.steps = routeSteps(plan.model, o.id, error);
    for (const step of o.steps) {
      const line = lines.get(step.path);
      if (!line) continue;
      const { checks, like, lead, same_day, crew } = line.attrs.other;
      step.checks = checks?.split(",").filter(Boolean) ?? [];
      for (const c of step.checks) if (!brief.conditions.has(c)) error("E003", `checks: names unknown condition ${c}`, line.at);
      step.like = like;
      if (lead !== undefined && !/^(\?|\d{1,4}d)$/.test(lead)) error("E001", `lead: needs working days such as lead:5d, or lead:? while unknown`, line.at);
      else if (lead !== undefined) step.lead = lead === "?" ? "?" : parseInt(lead, 10);
      if (same_day !== undefined && same_day !== "yes") error("E001", "same_day: accepts only yes", line.at);
      step.sameDay = same_day === "yes";
      if (crew !== undefined && !/^[1-9]\d?$/.test(crew)) error("E001", "crew: needs the number of people who work on the step together, such as crew:3", line.at);
      else if (crew !== undefined) step.crew = +crew;
    }
    if (!o.steps.length) { warn("W203", `option ${o.id} has no steps, so its prerequisites cannot be traced`, o.at); continue; }
    const needed = new Set(o.steps.flatMap((n) => n.needs));
    const ends = o.steps.filter((n) => !needed.has(n.path));
    if (ends.length > 1)
      warn("W204", `option ${o.id} has ${ends.length} steps that nothing depends on (${ends.map((n) => n.path).join(", ")}); link each one to the outcome with after:`, o.at);
  }
  // Same work, dependencies, roles and effort under another name is not a different route.
  const seen = new Map<string, string>();
  for (const o of brief.options.values()) {
    if (!o.steps.length) continue;
    const local = (p: string) => p.slice(o.id.length + 1);
    const shape = JSON.stringify(o.steps.map((n) => [local(n.path), n.needs.map(local).sort(), n.roles, n.effort]).sort());
    const twin = seen.get(shape);
    if (twin) warn("W202", `options ${twin} and ${o.id} have the same steps, dependencies, roles and effort`, o.at);
    else seen.set(shape, o.id);
  }
  return { brief, diagnostics };
}

/** Split quoted text from words: the first is the title; one after `source` or `assumed` states where a figure comes from. */
export function readTexts(toks: string[]): { title: string; source?: string; assumed?: string; words: string[] } {
  let title = "", source: string | undefined, assumed: string | undefined;
  const words: string[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if ((t === "source" || t === "assumed") && toks[i + 1]?.startsWith('"')) {
      const quoted = unquote(toks[++i]);
      if (!quoted) throw new Error(`${t} needs a text`);
      if (source ?? assumed) throw new Error("state one source or one assumption");
      if (t === "source") source = quoted; else assumed = quoted;
    } else if (t.startsWith('"')) {
      if (title) throw new Error("two titles on one line");
      title = unquote(t);
    } else words.push(t);
  }
  return { title, source, assumed, words };
}

/** Leaf steps with resolved links. A link to or from a group covers every leaf below it. */
function routeSteps(model: Model, option: string, error: (code: string, msg: string, loc?: Loc) => void): Step[] {
  const leaves = (n: Node): Node[] => n.children.length ? n.children.flatMap((c) => leaves(model.nodes.get(c)!)) : [n];
  const steps = new Map<string, Step>();
  const all = [...model.nodes.values()].filter((n) => n.root === option && n.path !== option);
  for (const n of all) if (!n.children.length) steps.set(n.path, { path: n.path, title: n.title ?? n.path, roles: n.roles, effort: n.effort, needs: [], checks: [], sameDay: false, crew: 1 });
  for (const n of all) for (const ref of n.after) {
    const path = resolveRef(n.path, ref), target = model.nodes.get(path);
    if (!target || target.root !== option || path === option) { error("E006", `after:${ref} -> +${path} is not a step of option ${option}`, n.decl); continue; }
    for (const leaf of leaves(n)) {
      const step = steps.get(leaf.path)!;
      step.needs = [...new Set([...step.needs, ...leaves(target).map((t) => t.path)])];
    }
  }
  const state = new Map<string, "busy" | "done">();
  const visit = (path: string): boolean => {
    if (state.has(path)) return state.get(path) === "done";
    state.set(path, "busy");
    const step = steps.get(path)!;
    step.needs = step.needs.filter((p) => {
      const ok = visit(p);
      if (!ok) error("E007", `+${path} and +${p} wait for each other`, model.nodes.get(path)!.decl);
      return ok;
    });
    state.set(path, "done");
    return true;
  };
  for (const path of steps.keys()) visit(path);
  return [...steps.values()];
}

function unquote(t: string): string {
  if (t.length < 2 || !t.endsWith('"')) throw new Error("text needs closing quotes");
  return t.slice(1, -1).trim();
}

export type Amount = { value?: number; missing: string[]; assumed: string[] };
export type Check = { condition: Condition; status: "met" | "failed" | "missing" | "unchecked"; amount?: Amount; gap?: number; detail: string };
export type Judged = { option: Option; amounts: Map<string, Amount>; checks: Check[]; verdict: "feasible" | "infeasible" | "missing evidence" };
export type Decision = { kind: "recommend" | "shortlist" | "none"; options: string[]; reason: string; question?: string };
export type Comparison = {
  brief: Brief; judged: Judged[]; decision: Decision; questions: string[];
  breakEven: string[]; whatIf: string[]; scenario: string[];
};

/** Try other targets, forecasts or assumptions without editing the brief. */
export function applyScenario(brief: Brief, set: Record<string, number>): { brief: Brief; notes: string[] } {
  const conditions = new Map(brief.conditions), givens = new Map(brief.givens), notes: string[] = [];
  for (const [id, value] of Object.entries(set)) {
    const c = conditions.get(id), g = givens.get(id);
    if (c?.check) {
      notes.push(`${id} is ${value} (the brief says ${c.check.target ?? "?"})`);
      conditions.set(id, { ...c, check: { ...c.check, target: value } });
    } else if (g) {
      notes.push(`${id} is ${value} (the brief says ${g.value})`);
      givens.set(id, { ...g, value });
    } else throw new Error(`--set needs a measured must, a forecast or an assume name: ${id}`);
  }
  return { brief: { ...brief, conditions, givens }, notes };
}

export function show(value: number, unit: string): string {
  if (unit === "yes/no" && (value === 0 || value === 1)) return value ? "yes" : "no";
  const text = value.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (/^[A-Z]{3}$/.test(unit) && !Number.isInteger(value)) return `${unit} ${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return /^[A-Z]{3}$/.test(unit) ? `${unit} ${text}` : unit ? `${text} ${unit}` : text;
}

function amount(brief: Brief, option: Option, id: string, given?: Record<string, number>): Amount {
  if (id === STAFF_HOURS) {
    const open = option.steps.filter((n) => n.effort === undefined).map((n) => `effort of +${n.path}`);
    if (!option.steps.length || open.length) return { missing: open.length ? open : ["route steps"], assumed: [] };
    return { value: option.steps.reduce((sum, n) => sum + n.effort!, 0), missing: [], assumed: [] };
  }
  const m = brief.measures.get(id)!;
  if (!m.formula) {
    const f = option.figures.get(id);
    return f?.value === undefined ? { missing: [id], assumed: [] } : { value: f.value, missing: [], assumed: f.basis === "assumed" ? [id] : [] };
  }
  const parts = new Map(m.formula.names.map((n): [string, Amount] =>
    [n, brief.givens.has(n) ? { value: given?.[n] ?? brief.givens.get(n)!.value, missing: [], assumed: [] } : amount(brief, option, n, given)]));
  const unique = (key: "missing" | "assumed") => [...new Set([...parts.values()].flatMap((p) => p[key]))];
  const missing = unique("missing");
  const value = missing.length ? undefined : m.formula.run((n) => parts.get(n)!.value!);
  if (value !== undefined && !Number.isFinite(value)) return { missing: [`${id} (division by zero)`], assumed: [] };
  return { value, missing, assumed: unique("assumed") };
}

const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

function check(brief: Brief, option: Option, c: Condition, amounts: Map<string, Amount>): Check {
  if (c.by !== undefined) return { condition: c, status: "unchecked", detail: `the draft plan works backward from ${fmt(c.by)}` };
  if (!c.check) return { condition: c, status: "unchecked", detail: "not measured here; the plan must cover it" };
  const { measure, op, target } = c.check, unit = brief.measures.get(measure)!.unit;
  const a = amounts.get(measure)!, note = option.figures.get(measure)?.note;
  if (target === undefined) return { condition: c, status: "missing", amount: a, detail: "the target is not agreed yet" };
  if (a.value === undefined) return { condition: c, status: "missing", amount: a, detail: `no figure for ${a.missing.join(", ")}${note ? `. To settle it: ${note}` : ""}` };
  const short = op !== "<=" && a.value < target && !near(a.value, target);
  const over = op !== ">=" && a.value > target && !near(a.value, target);
  const gap = Math.abs(a.value - target);
  const result = short || over ? `${show(gap, unit)} ${short ? "below" : "above"} the target of ${show(target, unit)}` : `meets the target of ${show(target, unit)}`;
  const detail = unit === "yes/no" ? `${show(a.value, unit)}, needs ${show(target, unit)}` : `${show(a.value, unit)}, ${result}`;
  // An assumption proves nothing either way.
  if (a.assumed.length) return { condition: c, status: "missing", amount: a, gap, detail: `${detail}, but ${a.assumed.join(", ")} is only assumed` };
  return { condition: c, status: short || over ? "failed" : "met", amount: a, gap, detail };
}

function decide(brief: Brief, judged: Judged[]): Decision {
  const feasible = judged.filter((j) => j.verdict === "feasible");
  const pending = judged.filter((j) => j.verdict === "missing evidence").length;
  const note = pending ? ` ${pending} option${pending > 1 ? "s" : ""} with missing evidence could still change this.` : "";
  const ids = (js: Judged[]) => js.map((j) => j.option.id);
  if (!judged.length) return { kind: "none", options: [], reason: "No options are described yet." };
  if (!feasible.length) return { kind: "none", options: [], reason: `No option is shown to meet every mandatory condition.${note}` };
  if (feasible.length === 1) return { kind: "recommend", options: ids(feasible), reason: `It is the only option shown to meet every mandatory condition.${note}` };
  let left = feasible;
  const used: string[] = [];
  const ranks = [...new Set([...brief.preferences.values()].map((p) => p.rank))].sort((a, b) => a - b);
  for (const rank of ranks) {
    const prefs = [...brief.preferences.values()].filter((p) => p.rank === rank);
    const winners: Judged[][] = [];
    for (const p of prefs) {
      const gaps = left.filter((j) => j.amounts.get(p.measure)!.value === undefined);
      if (gaps.length) return { kind: "shortlist", options: ids(left), reason: `"${p.title}" cannot rank them: ${ids(gaps).join(", ")} has no figure for ${p.measure}.${note}` };
      const scores = left.map((j) => j.amounts.get(p.measure)!.value!);
      const best = p.want === "min" ? Math.min(...scores) : Math.max(...scores);
      winners.push(left.filter((_, i) => near(scores[i], best)));
    }
    const shared = left.filter((j) => winners.every((w) => w.includes(j)));
    if (!shared.length) {
      const list = left.filter((j) => winners.some((w) => w.includes(j)));
      return {
        kind: "shortlist", options: ids(list),
        reason: `The preferences disagree: ${prefs.map((p, i) => `"${p.title}" favors ${ids(winners[i]).join(" and ")}`).join("; ")}.${note}`,
        question: `Which matters more: ${prefs.map((p) => `"${p.title}"`).join(" or ")}?`,
      };
    }
    if (shared.length < left.length) used.push(...prefs.map((p) => `"${p.title}"`));
    left = shared;
    if (left.length === 1) {
      const guessed = prefs.flatMap((p) => feasible.flatMap((j) => j.amounts.get(p.measure)!.assumed.map((a) => `${j.option.id} ${a}`)));
      const caution = guessed.length ? ` The ranking uses assumed figures: ${[...new Set(guessed)].join(", ")}.` : "";
      return { kind: "recommend", options: ids(left), reason: `It meets every mandatory condition and is best on ${used.join(", then ")}.${caution}${note}` };
    }
  }
  return {
    kind: "shortlist", options: ids(left), reason: `The stated preferences do not separate them.${note}`,
    question: `What should decide between ${ids(left).join(" and ")}?`,
  };
}

/** Where two feasible options swap places on a preferred, calculated measure as one forecast or assumption changes. */
function breakEvens(brief: Brief, judged: Judged[]): string[] {
  const out: string[] = [];
  const feasible = judged.filter((j) => j.verdict === "feasible");
  for (const id of new Set([...brief.preferences.values()].map((p) => p.measure))) {
    const m = brief.measures.get(id)!;
    if (!m.formula) continue;
    feasible.forEach((a, i) => feasible.slice(i + 1).forEach((b) => {
      for (const g of brief.givens.values()) {
        const diff = (x: number) => (amount(brief, a.option, id, { [g.id]: x }).value ?? NaN) - (amount(brief, b.option, id, { [g.id]: x }).value ?? NaN);
        const d1 = diff(1), slope = diff(2) - d1, x = 1 - d1 / slope;
        if (!Number.isFinite(x) || x <= 0 || Math.abs(slope) < 1e-12 || Math.abs(diff(x)) > 1e-6) continue; // no crossing, or not linear
        const low = diff(x / 2) < 0 ? a : b, high = low === a ? b : a;
        if (m.unit === "yes/no") continue;
        const cheaper = (j: Judged) => `${j.option.id} is lower`;
        out.push(`${m.title}: ${a.option.id} and ${b.option.id} are equal at ${g.id} = ${show(x, "")} (${show(amount(brief, a.option, id, { [g.id]: x }).value!, m.unit)}). Below that ${cheaper(low)}; above it ${cheaper(high)}.`);
      }
    }));
  }
  return out;
}

export function compareBrief(source: Brief, set: Record<string, number> = {}): Comparison {
  const { brief, notes } = applyScenario(source, set);
  const judged = [...brief.options.values()].map((option): Judged => {
    const amounts = new Map([...brief.measures.keys()].map((id): [string, Amount] => [id, amount(brief, option, id)]));
    const checks = [...brief.conditions.values()].map((c) => check(brief, option, c, amounts));
    const verdict = checks.some((c) => c.status === "failed") ? "infeasible" : checks.some((c) => c.status === "missing") ? "missing evidence" : "feasible";
    return { option, amounts, checks, verdict };
  });
  const decision = decide(brief, judged);
  const open = [...brief.conditions.values()].filter((c) => c.check && c.check.target === undefined)
    .map((c) => `What is the target for "${c.title}"? (${brief.measures.get(c.check!.measure)!.title})`);
  const whatIf = decision.kind !== "none" ? [] : judged.flatMap((j) => {
    const failed = j.checks.filter((c) => c.status === "failed");
    if (failed.length !== 1 || j.checks.some((c) => c.status === "missing")) return [];
    const { condition, amount: a } = failed[0], unit = brief.measures.get(condition.check!.measure)!.unit;
    if (unit === "yes/no") return [];
    return [`${j.option.title} would qualify if "${condition.title}" moved from ${show(condition.check!.target!, unit)} to ${show(a!.value!, unit)}. This changes the brief, so it needs your decision.`];
  });
  return {
    brief, judged, decision, whatIf, scenario: notes, breakEven: breakEvens(brief, judged),
    questions: [...open, ...[...brief.facts.values()].filter((f) => f.value === undefined).map((f) => `Still unknown: ${f.title}`), ...brief.questions.map((q) => q.text), ...(decision.question ? [decision.question] : [])],
  };
}

/** Steps from the outcome back to the first action. */
export function backward(option: Option): Step[] {
  const byPath = new Map(option.steps.map((n) => [n.path, n]));
  const depth = new Map<string, number>();
  const walk = (n: Step, d: number) => {
    if ((depth.get(n.path) ?? -1) >= d) return;
    depth.set(n.path, d);
    for (const p of n.needs) walk(byPath.get(p)!, d + 1);
  };
  const needed = new Set(option.steps.flatMap((n) => n.needs));
  for (const n of option.steps) if (!needed.has(n.path)) walk(n, 0);
  return option.steps.filter((n) => depth.has(n.path)).sort((a, b) => depth.get(a.path)! - depth.get(b.path)! || a.path.localeCompare(b.path));
}
