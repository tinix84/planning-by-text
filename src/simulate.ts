// Simulate one route many times, and rank the changes that would bring its date forward. Pure: no file system, no clock.
//
// A .sim file names a brief, an option and a start day, and states what is uncertain and what could be changed.
// Every run draws the uncertain figures and schedules the steps forward. All variants see the same draws, so a
// difference between two variants comes from the change and not from luck.
import { parseBrief, readTexts, type Brief, type Step } from "./brief.ts";
import type { Block } from "./brief-view.ts";
import { workingDays } from "./draft.ts";
import { fmt, isWorkday, parsePoint } from "./dates.ts";
import { PATH, tokenize, type Diag, type Loc } from "./parse.ts";

export type Spread = { path: string; low: number; high: number; title: string; at: Loc };
export type Risk = { id: string; path: string; chance: number; days: number; title: string; at: Loc };
type Changes = { steps: Map<string, string>; spreads: Map<string, Spread>; risks: Map<string, Risk> };
export type Lever = Changes & { id: string; title: string; cost: number; basis: string; at: Loc };
export type Sim = Changes & {
  brief: string; option: string; start: number; confidence: number; budget?: number; unit: string;
  levers: Map<string, Lever>; taken: Map<string, string>; // lever -> who decided it
};
export type Outcome = { finish: number; promise: number; chance: number }; // the days at the estimates and at the agreed confidence
export type Effect = { lever: Lever; outcome: Outcome; days: number; chance: number; affordable: boolean; clash?: string };
export type Uncertainty = { title: string; good: number; bad: number; swing: number };
export type Driver = { step: Step; share: number; work: number; wait: number };
export type Round = { lever: Lever; outcome: Outcome; spent: number };
export type Simulation = {
  sim: Sim; brief: Brief; deadline: number; taken: Lever[]; spent: number; start: Outcome; now: Outcome;
  drivers: Driver[]; uncertainties: Uncertainty[]; effects: Effect[]; rounds: Round[];
  best?: { levers: Lever[]; outcome: Outcome; spent: number; tried: number };
};

const RUNS = 2000;
const MOST_LEVERS = 10; // all combinations of more levers would take too long to try
const HEADS = ["simulate", "budget", "spread", "risk", "lever", "take"];
const changes = (): Changes => ({ steps: new Map(), spreads: new Map(), risks: new Map() });

export function parseSim(text: string, file = "sim"): { sim: Sim; diagnostics: Diag[] } {
  const diagnostics: Diag[] = [];
  const sim: Sim = { ...changes(), brief: "", option: "", start: 0, confidence: 0.8, unit: "", levers: new Map(), taken: new Map() };
  const takes: { id: string; at: Loc }[] = [];
  let scope: Changes = sim; // step, spread and risk lines after a lever line belong to that lever
  text.split(/\r?\n/).forEach((raw, i) => {
    const at = { file, line: i + 1 }, toks = tokenize(raw);
    if (!toks.length) return;
    const error = (code: string, msg: string) => diagnostics.push({ level: "error", code, msg: `${msg}  ⟶  ${raw.trim()}`, loc: at });
    const once = <T>(m: Map<string, T>, key: string, value: T) => { if (m.has(key)) error("E005", `${key} is already stated here`); else m.set(key, value); };
    try {
      const [head, ...rest] = toks;
      if (head.startsWith("+")) {
        if (!PATH.test(head.slice(1))) throw new Error(`bad path ${head}`);
        once(scope.steps, head.slice(1), raw);
        return;
      }
      if (!HEADS.includes(head)) throw new Error(`cannot tell what this line is (start with ${HEADS.join("/")} or +ROUTE.step)`);
      const { title, source, assumed, words } = readTexts(rest), basis = source ?? assumed;
      const attrs = new Map(words.filter((w) => /^[a-z]+:/.test(w)).map((w) => [w.slice(0, w.indexOf(":")), w.slice(w.indexOf(":") + 1)]));
      const plain = words.filter((w) => !/^[a-z]+:/.test(w));
      const only = (count: number, ...names: string[]) => {
        if (plain.length !== count) throw new Error(`${head} takes ${count} plain value${count === 1 ? "" : "s"}, got ${plain.length}`);
        for (const name of attrs.keys()) if (!names.includes(name)) throw new Error(`unknown ${name}:`);
      };
      const step = (word: string) => { if (!word.startsWith("+") || !PATH.test(word.slice(1))) throw new Error(`needs a +ROUTE.step, got ${word}`); return word.slice(1); };
      const number = (s: string | undefined, pattern: RegExp, what: string) => { const m = s?.match(pattern); if (!m) throw new Error(`${what}, got ${s ?? "nothing"}`); return +m[1]; };
      const grounded = () => { if (!title || !basis) throw new Error(`${head} needs a "text" and source "..." or assumed "..."`); };
      if (head === "simulate") {
        only(1, "option", "start", "confidence");
        if (sim.brief) throw new Error("a file holds one simulation");
        const option = attrs.get("option"), start = attrs.get("start");
        if (!option || !start) throw new Error("simulate needs: simulate <file.brief> option:<ID> start:<YYYY-MM-DD>");
        Object.assign(sim, { brief: plain[0], option, start: parsePoint(start)[0] });
        if (attrs.has("confidence")) sim.confidence = number(attrs.get("confidence"), /^([1-9]\d?)%$/, "confidence needs 1% to 99%") / 100;
      } else if (head === "budget") {
        only(1, "unit");
        if (sim.budget !== undefined) throw new Error("a file holds one budget");
        sim.budget = number(plain[0], /^(\d+(?:\.\d+)?)$/, "budget needs a number");
        sim.unit = attrs.get("unit") ?? "";
      } else if (head === "spread") {
        only(2); grounded();
        const m = plain[1].match(/^(\d+(?:\.\d+)?)\.\.(\d+(?:\.\d+)?)$/), low = m ? +m[1] : NaN, high = m ? +m[2] : NaN;
        if (!(low <= 1 && high >= 1)) throw new Error("spread needs factors around the estimate, such as 0.8..1.5");
        const path = step(plain[0]);
        once(scope.spreads, path, { path, low, high, title, at });
      } else if (head === "risk") {
        only(4); grounded();
        const [id, path, chance, days] = plain;
        const p = number(chance, /^(\d+(?:\.\d+)?)%$/, "risk needs a chance such as 30%") / 100;
        if (p > 1) throw new Error("a chance is at most 100%");
        once(scope.risks, id, { id, path: step(path), chance: p, days: number(days, /^\+(\d{1,4})d$/, "risk needs working days such as +10d"), title, at });
      } else if (head === "lever") {
        only(1, "cost"); grounded();
        const cost = attrs.has("cost") ? number(attrs.get("cost"), /^(-?\d+(?:\.\d+)?)$/, "cost needs a number") : 0;
        const lever: Lever = { ...changes(), id: plain[0], title, cost, basis: `${source ? "source" : "assumed"}: ${basis}`, at };
        once(sim.levers, lever.id, lever);
        scope = lever;
      } else {
        only(1);
        if (!source) throw new Error('take needs source "..." with who decided it');
        takes.push({ id: plain[0], at });
        once(sim.taken, plain[0], source);
      }
    } catch (e) { error("E001", (e as Error).message); }
  });
  if (!sim.brief) diagnostics.push({ level: "error", code: "E001", msg: "the file needs a line such as: simulate house.brief option:TIMBER start:2027-03-01", loc: { file, line: 1 } });
  for (const { id, at } of takes) if (!sim.levers.has(id)) diagnostics.push({ level: "error", code: "E003", msg: `take names unknown lever ${id}`, loc: at });
  return { sim, diagnostics };
}

/** The brief with the step lines of the simulation and of the taken levers in place of its own. */
export function applySteps(briefText: string, sim: Sim, levers: Lever[]): string {
  const lines = new Map([sim, ...levers].flatMap((c) => [...c.steps]));
  const kept = briefText.replace(/\s+$/, "").split(/\r?\n/).map((raw) => {
    const path = tokenize(raw)[0]?.slice(1), line = raw.startsWith("+") && path ? lines.get(path) : undefined;
    if (line === undefined) return raw;
    lines.delete(path!);
    return line;
  });
  return [...kept, ...lines.values(), ""].join("\n");
}

/** Evenly distributed numbers that depend only on the name, so every variant meets the same luck. */
function luck(name: string): Float64Array {
  let seed = 2166136261;
  for (const ch of name) seed = Math.imul(seed ^ ch.codePointAt(0)!, 16777619);
  return Float64Array.from({ length: RUNS }, () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
}

/** Triangular distribution with its peak at the estimate. */
export function factor(u: number, low: number, high: number): number {
  if (high === low) return 1;
  const peak = (1 - low) / (high - low);
  return u < peak ? low + Math.sqrt(u * (high - low) * (1 - low)) : high - Math.sqrt((1 - u) * (high - low) * (high - 1));
}

/** A step on the day of the step that needs it takes no day of its own. */
const stepDays = (step: Step, factor = 1): number => step.sameDay ? 0 : workingDays(step, factor);

type Work = { days: number; wait: number };
type Network = { steps: Step[]; needs: number[][]; roles: string[][]; order: number[] };

function network(steps: Step[]): Network {
  const index = new Map(steps.map((s, i) => [s.path, i])), needs = steps.map((s) => s.needs.map((n) => index.get(n)!));
  // Days and number of steps from here to the outcome. The longest chain goes first, and a step always goes after its needs.
  const chain: { days: number; steps: number }[] = [];
  const longest = (i: number): { days: number; steps: number } => {
    if (chain[i]) return chain[i];
    const next = needs.flatMap((n, j) => n.includes(i) ? [longest(j)] : []);
    return chain[i] = {
      days: stepDays(steps[i]) + (steps[i].lead as number ?? 0) + Math.max(0, ...next.map((x) => x.days)),
      steps: 1 + Math.max(0, ...next.map((x) => x.steps)),
    };
  };
  steps.forEach((_, i) => longest(i));
  const order = steps.map((_, i) => i).sort((i, j) => chain[j].days - chain[i].days || chain[j].steps - chain[i].steps);
  return { steps, needs, roles: steps.map((s) => [...new Set(s.roles.map((r) => r.role))]), order };
}

/**
 * Forward schedule in working days from the start. Each role is one team, so two of its steps never overlap. Waiting
 * time does not keep the team busy. The step with the longest chain behind it is placed first; the others use the gaps,
 * so that a team never starts a long unimportant step just before an important one is ready. `cause` is the step that a
 * step had to wait for.
 */
export function schedule(net: Network, work: Work[]): { end: number; last: number; cause: number[] } {
  const ready: number[] = [], cause: number[] = [], busy = new Map<string, { from: number; to: number; by: number }[]>();
  let end = 0, last = -1;
  for (const i of net.order) {
    let from = 0, why = -1;
    for (const p of net.needs[i]) if (why < 0 || ready[p] > from) { from = ready[p]; why = p; }
    const { days, wait } = work[i];
    for (let moved = days > 0; moved;) {
      moved = false;
      for (const r of net.roles[i]) for (const b of busy.get(r) ?? [])
        if (from < b.to && b.from < from + days) { from = b.to; why = b.by; moved = true; }
    }
    const done = from + days;
    ready[i] = done + wait;
    cause[i] = why;
    if (days > 0) for (const r of net.roles[i]) { const list = busy.get(r); if (list) list.push({ from, to: done, by: i }); else busy.set(r, [{ from, to: done, by: i }]); }
    if (done > end || last < 0) { end = done; last = i; }
  }
  return { end, last, cause };
}

type Forced = { spread?: string; risk?: string; bad: boolean };

export function simulate(briefText: string, sim: Sim, extra: string[] = []): { result?: Simulation; diagnostics: Diag[] } {
  const diagnostics: Diag[] = [];
  const fail = (msg: string, loc?: Loc) => { if (!diagnostics.some((d) => d.msg === msg)) diagnostics.push({ level: "error", code: "E001", msg, loc }); };
  const draws = new Map<string, Float64Array>();
  const draw = (name: string) => { if (!draws.has(name)) draws.set(name, luck(name)); return draws.get(name)!; };

  const read = (levers: Lever[]) => {
    const { brief, diagnostics: found } = parseBrief(applySteps(briefText, sim, levers), sim.brief);
    const where = levers.length ? ` (with ${levers.map((l) => l.id).join(", ")})` : "", loc = levers.at(-1)?.at;
    const errors = found.filter((d) => d.level === "error");
    for (const d of errors) fail(`${d.msg}${where}`, loc ?? d.loc);
    const option = brief.options.get(sim.option);
    if (!option && !errors.length) fail(`the brief has no option ${sim.option}`);
    for (const s of option?.steps ?? []) {
      if (s.effort === undefined) fail(`+${s.path} needs an effort. State your assumption as a step line in the .sim file${where}`, loc);
      if (s.lead === "?") fail(`+${s.path} needs a lead time. State your assumption as a step line in the .sim file${where}`, loc);
    }
    const spreads = new Map([sim, ...levers].flatMap((c) => [...c.spreads])), risks = new Map([sim, ...levers].flatMap((c) => [...c.risks]));
    const paths = new Set(option?.steps.map((s) => s.path));
    if (option) for (const u of [...spreads.values(), ...risks.values()]) if (!paths.has(u.path)) fail(`+${u.path} is not a step of option ${sim.option}${where}`, u.at);
    return { brief, steps: option?.steps ?? [], spreads, risks };
  };

  const base = read([]);
  for (const lever of sim.levers.values()) read([lever]);
  const taken: Lever[] = [];
  const clash = (lever: Lever, others: Lever[]) => others.find((o) => o !== lever && (["steps", "spreads", "risks"] as const).some((k) => [...lever[k].keys()].some((x) => o[k].has(x))));
  for (const id of new Set([...sim.taken.keys(), ...extra])) {
    const lever = sim.levers.get(id);
    if (!lever) { fail(`unknown lever ${id}`); continue; }
    const other = clash(lever, taken);
    if (other) fail(`${id} and ${other.id} change the same thing; take one of them`, lever.at);
    taken.push(lever);
  }
  const deadlines = [...base.brief.conditions.values()].flatMap((c) => c.by ?? []);
  if (!deadlines.length) fail('the brief needs a final date, such as: must ready by 2027-09-01 "..."');
  if (diagnostics.length) return { diagnostics };
  if (taken.length > 1) read(taken);

  // Working days are counted from the start day; day 0 is the first one.
  const calendar: number[] = [];
  for (let day = sim.start; calendar.length < 1; day++) if (isWorkday(day)) calendar.push(day);
  const date = (i: number) => { for (let day = calendar.at(-1)! + 1; calendar.length <= i; day++) if (isWorkday(day)) calendar.push(day); return calendar[Math.max(0, i)]; };
  const deadline = Math.min(...deadlines);
  let limit = 0; // working days that fit before the deadline ends
  while (date(limit) <= deadline) limit++;

  const evaluate = (levers: Lever[], forced?: Forced, trace?: (net: Network, work: Work[], run: ReturnType<typeof schedule>) => void) => {
    const { steps, spreads, risks } = read(levers), net = network(steps), at = new Map(steps.map((s, i) => [s.path, i]));
    const range = [...spreads.values()].map((s) => ({ i: at.get(s.path)!, s, u: draw(`spread ${s.path}`) }));
    const events = [...risks.values()].map((r) => ({ i: at.get(r.path)!, r, u: draw(`risk ${r.id}`) }));
    const plain = steps.map((s): Work => ({ days: stepDays(s), wait: s.lead as number ?? 0 }));
    const ends = new Int32Array(RUNS);
    for (let k = 0; k < RUNS; k++) {
      const work = plain.map((w) => ({ ...w }));
      for (const { i, s, u } of range) {
        const f = forced?.spread === s.path ? (forced.bad ? s.high : s.low) : factor(u[k], s.low, s.high);
        work[i] = { days: stepDays(steps[i], f), wait: Math.round(plain[i].wait * f) };
      }
      for (const { i, r, u } of events) if (forced?.risk === r.id ? forced.bad : u[k] < r.chance) work[i].wait += r.days;
      // A last step has no followers to delay, so its extra days count as work.
      for (const { i } of events) if (!net.needs.some((x) => x.includes(i))) { work[i].days += work[i].wait; work[i].wait = 0; }
      const run = schedule(net, work);
      ends[k] = run.end;
      trace?.(net, work, run);
    }
    ends.sort();
    const outcome: Outcome = {
      finish: date(schedule(net, plain).end - 1), promise: date(ends[Math.ceil(sim.confidence * RUNS) - 1] - 1),
      chance: ends.filter((e) => e <= limit).length / RUNS,
    };
    return { outcome, promised: ends[Math.ceil(sim.confidence * RUNS) - 1] };
  };

  const seen = new Map<string, { share: number; work: number; wait: number; step: Step }>();
  const now = evaluate(taken, undefined, (net, work, run) => {
    for (let i = run.last; i >= 0; i = run.cause[i]) {
      const d = seen.get(net.steps[i].path) ?? { share: 0, work: 0, wait: 0, step: net.steps[i] };
      d.share++; d.work += work[i].days; d.wait += i === run.last ? 0 : work[i].wait;
      seen.set(net.steps[i].path, d);
    }
  });
  if (diagnostics.length) return { diagnostics };
  const drivers = [...seen.values()].map((d): Driver => ({ step: d.step, share: d.share / RUNS, work: d.work / d.share, wait: d.wait / d.share }))
    .sort((a, b) => b.share * (b.work + b.wait) - a.share * (a.work + a.wait));

  const { spreads, risks } = read(taken);
  const swing = (title: string, key: Omit<Forced, "bad">): Uncertainty => {
    const good = evaluate(taken, { ...key, bad: false }), bad = evaluate(taken, { ...key, bad: true });
    return { title, good: good.outcome.promise, bad: bad.outcome.promise, swing: bad.promised - good.promised };
  };
  const uncertainties = [
    ...[...spreads.values()].filter((s) => s.high > s.low).map((s) => swing(s.title, { spread: s.path })),
    ...[...risks.values()].filter((r) => r.chance > 0 && r.chance < 1).map((r) => swing(r.title, { risk: r.id })),
  ].sort((a, b) => b.swing - a.swing);

  const cost = (levers: Lever[]) => levers.reduce((sum, l) => sum + l.cost, 0);
  const affordable = (levers: Lever[]) => sim.budget === undefined || cost(levers) <= sim.budget + 1e-9;
  const open = [...sim.levers.values()].filter((l) => !taken.includes(l));
  const effect = (lever: Lever, from: Lever[], before: ReturnType<typeof evaluate>): Effect => {
    const other = clash(lever, from);
    if (other) return { lever, outcome: before.outcome, days: 0, chance: 0, affordable: true, clash: other.id };
    const after = evaluate([...from, lever]);
    return { lever, outcome: after.outcome, days: before.promised - after.promised, chance: after.outcome.chance - before.outcome.chance, affordable: affordable([...from, lever]) };
  };
  const order = (a: Effect, b: Effect) => b.days - a.days || a.lever.cost - b.lever.cost || b.chance - a.chance || a.lever.id.localeCompare(b.lever.id);
  const effects = open.map((l) => effect(l, taken, now)).sort(order);

  // One big stone at a time: take the largest effect that the budget allows, then measure everything again.
  const rounds: Round[] = [];
  let set = taken, state = now;
  while (state.promised > limit) {
    const next = open.filter((l) => !set.includes(l)).map((l) => effect(l, set, state)).filter((e) => !e.clash && e.affordable && e.days > 0).sort(order)[0];
    if (!next) break;
    set = [...set, next.lever];
    state = evaluate(set);
    rounds.push({ lever: next.lever, outcome: state.outcome, spent: cost(set) });
  }

  // Few enough levers to try every combination, so the rounds can be compared with the true best.
  let best: (NonNullable<Simulation["best"]> & { promised: number }) | undefined;
  if (now.promised > limit && open.length <= MOST_LEVERS) {
    let tried = 0;
    for (let mask = 0; mask < 1 << open.length; mask++) {
      const added = open.filter((_, i) => mask >> i & 1), levers = [...taken, ...added];
      if (!affordable(levers) || added.some((l) => clash(l, levers))) continue;
      const { outcome, promised } = evaluate(levers), spent = cost(levers);
      tried++;
      const meets = promised <= limit, bestMeets = best !== undefined && best.promised <= limit;
      const better = !best || (meets !== bestMeets ? meets : meets
        ? spent - best.spent || levers.length - best.levers.length || promised - best.promised
        : promised - best.promised || spent - best.spent || levers.length - best.levers.length);
      if (better === true || (typeof better === "number" && better < 0)) best = { levers, outcome, spent, tried, promised };
    }
    if (best) best.tried = tried;
  }
  if (diagnostics.length) return { diagnostics };
  return { diagnostics, result: { sim, brief: base.brief, deadline, taken, spent: cost(taken), start: taken.length ? evaluate([]).outcome : now.outcome, now: now.outcome, drivers, uncertainties, effects, rounds, best } };
}

export function simulationBlocks(r: Simulation): Block[] {
  const { sim, brief, now } = r, out: Block[] = [];
  const h = (text: string) => out.push({ kind: "h", level: 2, text });
  const p = (text: string, strong = false) => out.push({ kind: "p", text, strong });
  const pct = (x: number) => `${Math.round(x * 100)}%`, sure = pct(sim.confidence);
  const money = (x: number) => x === 0 ? "nothing extra" : `${sim.unit ? `${sim.unit} ` : ""}${x.toLocaleString("en-US")}`;
  const days = (x: number) => `${Math.round(x)} day${Math.round(x) === 1 ? "" : "s"}`;
  
  out.push({ kind: "h", level: 1, text: `${brief.title}: will it be ready in time?` });
  p(`Why: ${brief.outcome}`);
  const met = now.promise <= r.deadline;
  p(`${met ? "The date holds" : "The date does not hold"}. Needed by ${fmt(r.deadline)}. The date you can promise with ${sure} confidence is ${fmt(now.promise)}. The chance to make the needed date is ${pct(now.chance)}.`, true);
  p(`Adding up the estimates alone gives ${fmt(now.finish)}. The start is ${fmt(sim.start)}.`);
  if (r.taken.length) p(`Taken so far: ${r.taken.map((l) => `${l.title} (${l.id})`).join("; ")}. Cost: ${money(r.spent)}. Before these changes the promise was ${fmt(r.start.promise)}.`);

  h("What decides the date");
  out.push({ kind: "table", head: ["Step", "Decides the date in", "Work", "Waiting after it"], rows: r.drivers.slice(0, 6).map((d) => [d.step.title, `${pct(d.share)} of runs`, days(d.work), days(d.wait)]) });

  const ask = r.uncertainties.filter((u) => u.swing > 0);
  if (ask.length) {
    h("What to ask first");
    p("The uncertain facts that move the promised date most. An answer to the first one is worth more than any other.");
    out.push({ kind: "ol", items: ask.slice(0, 3).map((u) => `${u.title}: ${fmt(u.good)} if it goes well, ${fmt(u.bad)} if it goes badly.`) });
  }
  if (r.effects.length) {
    h("Possible changes, biggest effect first");
    out.push({ kind: "table", head: ["Change", "Brings the date forward by", "Chance to be on time", "Cost", "Note"], rows: r.effects.map((e) => [
      `${e.lever.title} (${e.lever.id})`, days(e.days), pct(e.outcome.chance), money(e.lever.cost),
      e.clash ? `cannot be combined with ${e.clash}` : !e.affordable ? "over the budget" : e.days > 0 ? "" : "no effect on its own"]) });
  }
  const names = (levers: Lever[]) => levers.length ? levers.map((l) => l.id).join(", ") : "no change";
  if (r.rounds.length) {
    h("One change per round");
    out.push({ kind: "table", head: ["Round", "Take", "Promise", "Chance to be on time", "Total cost"], rows: r.rounds.map((x, i) => [`${i + 1}`, `${x.lever.title} (${x.lever.id})`, fmt(x.outcome.promise), pct(x.outcome.chance), money(x.spent)]) });
  }
  if (r.best) {
    const b = r.best, holds = b.outcome.promise <= r.deadline;
    p(`Check: all ${b.tried} combinations within the budget were tried. ${holds ? "The cheapest one that holds the date" : "None holds the date. The earliest one"} is ${names(b.levers)}: ${fmt(b.outcome.promise)}, ${pct(b.outcome.chance)}, ${money(b.spent)}.`);
  }
  p(`${RUNS.toLocaleString("en-US")} simulated runs. Each role is one team that does one step at a time. The result is as good as the estimates, ranges and chances in the .sim file.`);
  return out;
}
