// The V-model check: every need leads to requirements, and every requirement to the steps that design it and test it. Pure.
//
// A .trace file names a brief and an option. The steps come from that route, so the order of design, test and release is
// checked against the real links and not against a second list.
import type { Brief, Step } from "./brief.ts";
import type { Block } from "./brief-view.ts";
import { readTexts } from "./brief.ts";
import { fmt, parsePoint } from "./dates.ts";
import { tokenize, type Diag, type Loc } from "./parse.ts";

export type Need = { id: string; title: string; source: string; at: Loc };
export type Req = { id: string; title: string; from: string[]; design: string[]; verify: string[]; at: Loc };
export type Proof = { req: string; pass: boolean; day: number; source: string; at: Loc };
export type Trace = {
  brief: string; option: string; release: string; hold: string[]; needs: Map<string, Need>; excluded: Map<string, Need>; reqs: Map<string, Req>; results: Proof[];
};
export type Traced = {
  trace: Trace; brief: Brief; gaps: string[]; steps: Map<string, Step>;
  proven: Map<string, Proof>; // the latest result of each requirement
  loose: Step[]; // steps that no requirement names
  unordered: Step[]; // steps with no order against the release, which the trace does not hold
  follows: (later: string, earlier: string) => boolean;
};

const ID = /^[A-Za-z_][A-Za-z0-9_]*$/;
const HEADS = ["trace", "need", "exclude", "req", "result"];

export function parseTrace(text: string, file = "trace"): { trace: Trace; diagnostics: Diag[] } {
  const diagnostics: Diag[] = [];
  const trace: Trace = { brief: "", option: "", release: "", hold: [], needs: new Map(), excluded: new Map(), reqs: new Map(), results: [] };
  const names = new Set<string>();
  text.split(/\r?\n/).forEach((raw, i) => {
    const at = { file, line: i + 1 }, toks = tokenize(raw);
    if (!toks.length) return;
    try {
      const [head, ...rest] = toks;
      if (!HEADS.includes(head)) throw new Error(`cannot tell what this line is (start with ${HEADS.join("/")})`);
      const { title, source, assumed, words } = readTexts(rest);
      if (assumed) throw new Error("a trace needs sources, not assumptions");
      if (source && (head === "trace" || head === "req")) throw new Error("source belongs on need, exclude and result lines");
      const attrs = new Map<string, string>(), plain: string[] = [];
      for (const w of words) {
        const m = w.match(/^([a-z]+):(.*)$/);
        if (!m) plain.push(w);
        else if (attrs.has(m[1])) throw new Error(`${m[1]}: is stated twice`);
        else attrs.set(m[1], m[2]);
      }
      const only = (count: number, ...allowed: string[]) => {
        if (plain.length !== count) throw new Error(`${head} takes ${count} plain value${count === 1 ? "" : "s"}, got ${plain.length}`);
        for (const a of attrs.keys()) if (!allowed.includes(a)) throw new Error(`unknown ${a}:`);
      };
      const items = (name: string) => attrs.get(name)?.split(",").filter(Boolean) ?? [];
      const claim = () => {
        if (!ID.test(plain[0])) throw new Error(`needs a name made of letters, digits and _: ${plain[0]}`);
        if (names.has(plain[0])) throw new Error(`${plain[0]} is already used`);
        names.add(plain[0]);
        return plain[0];
      };
      if (head === "trace") {
        only(1, "option", "release", "hold");
        if (trace.brief) throw new Error("a file holds one trace");
        const option = attrs.get("option"), release = attrs.get("release");
        if (!option || !release) throw new Error("trace needs: trace <file.brief> option:<ID> release:<.step>");
        Object.assign(trace, { brief: plain[0], option, release, hold: items("hold") });
      } else if (head === "need" || head === "exclude") {
        only(1);
        if (!title || !source) throw new Error(`${head} needs a "text" and source "..."`);
        const id = claim();
        (head === "need" ? trace.needs : trace.excluded).set(id, { id, title, source, at });
      } else if (head === "req") {
        only(1, "from", "design", "verify");
        if (!title) throw new Error('req needs a "text" that a test can pass or fail');
        const id = claim();
        trace.reqs.set(id, { id, title, from: items("from"), design: items("design"), verify: items("verify"), at });
      } else {
        only(3);
        const [req, verdict, date] = plain;
        if (verdict !== "pass" && verdict !== "fail") throw new Error(`result is pass or fail, got ${verdict}`);
        if (!source) throw new Error('result needs source "..." with the report that shows it');
        const [first, last] = parsePoint(date);
        if (first !== last) throw new Error(`result needs a full date, got ${date}`);
        trace.results.push({ req, pass: verdict === "pass", day: first, source, at });
      }
    } catch (e) { diagnostics.push({ level: "error", code: "E001", msg: `${(e as Error).message}  ⟶  ${raw.trim()}`, loc: at }); }
  });
  if (!trace.brief) diagnostics.push({ level: "error", code: "E001", msg: "the file needs a line such as: trace board.brief option:USB release:.declare", loc: { file, line: 1 } });
  const error = (code: string, msg: string, loc: Loc) => diagnostics.push({ level: "error", code, msg, loc });
  for (const r of trace.reqs.values()) {
    for (const f of r.from) {
      if (trace.excluded.has(f)) error("E003", `${r.id} comes from ${f}, which is excluded`, r.at);
      else if (!trace.needs.has(f) && !trace.reqs.has(f)) error("E003", `${r.id} comes from unknown ${f}`, r.at);
    }
    const seen = new Set<string>(), queue = [...r.from];
    for (let f = queue.pop(); f; f = queue.pop()) if (!seen.has(f)) { seen.add(f); queue.push(...trace.reqs.get(f)?.from ?? []); }
    if (seen.has(r.id)) error("E007", `${r.id} comes from itself`, r.at);
  }
  for (const p of trace.results) if (!trace.reqs.has(p.req)) error("E003", `result names unknown requirement ${p.req}`, p.at);
  return { trace, diagnostics };
}

export function checkTrace(brief: Brief, trace: Trace): { result?: Traced; diagnostics: Diag[] } {
  const diagnostics: Diag[] = [], gaps: string[] = [];
  const option = brief.options.get(trace.option);
  if (!option) return { diagnostics: [{ level: "error", code: "E003", msg: `the brief has no option ${trace.option}` }] };
  const steps = new Map(option.steps.map((s) => [s.path.slice(trace.option.length), s])); // keyed as written: .layout
  const known = (names: string[], who: string, loc?: Loc) => {
    for (const n of names) if (!steps.has(n)) diagnostics.push({ level: "error", code: "E003", msg: `${who} names ${n}, which is not a step of option ${trace.option}`, loc });
  };
  known([trace.release], "release:");
  known(trace.hold, "hold:");
  for (const r of trace.reqs.values()) { known(r.design, `design: of ${r.id}`, r.at); known(r.verify, `verify: of ${r.id}`, r.at); }
  if (diagnostics.length) return { diagnostics };

  const before = new Map<string, Set<string>>(); // every step that must be finished before this one
  const upstream = (path: string): Set<string> => {
    const have = before.get(path);
    if (have) return have;
    const all = new Set<string>();
    for (const n of steps.get(path.slice(trace.option.length))!.needs) { all.add(n); for (const x of upstream(n)) all.add(x); }
    before.set(path, all);
    return all;
  };
  const full = (name: string) => trace.option + name;
  const follows = (later: string, earlier: string) => upstream(full(later)).has(full(earlier));
  const title = (name: string) => `"${steps.get(name)!.title}"`;

  const all = [...trace.reqs.values()], children = (id: string) => all.filter((r) => r.from.includes(id));
  if (!trace.needs.size) gaps.push("No need is stated.");
  for (const n of trace.needs.values()) if (!children(n.id).length) gaps.push(`${n.id} "${n.title}" has no requirement.`);
  for (const r of all) {
    const parts = children(r.id);
    if (!r.from.length) gaps.push(`${r.id} "${r.title}" serves no need.`);
    if (!r.design.length && !parts.length) gaps.push(`${r.id} "${r.title}" has no design step.`);
    if (!r.verify.length) gaps.push(`${r.id} "${r.title}" has no test.`);
    // A test of a whole must also wait for the design of its parts.
    const design = new Set(r.design), queue = [...parts], seen = new Set<string>();
    for (let p = queue.pop(); p; p = queue.pop()) if (!seen.has(p.id)) { seen.add(p.id); p.design.forEach((d) => design.add(d)); queue.push(...children(p.id)); }
    for (const v of r.verify) {
      for (const d of design) if (!follows(v, d)) gaps.push(`${r.id}: ${title(v)} does not wait for ${title(d)}, so it could test an unfinished design.`);
      if (v !== trace.release && !follows(trace.release, v)) gaps.push(`${r.id}: ${title(trace.release)} does not wait for ${title(v)}, so it could happen without the evidence.`);
    }
  }
  const needed = new Set(option.steps.flatMap((s) => s.needs));
  const unordered: Step[] = [];
  for (const [name, s] of steps) {
    if (name === trace.release || follows(name, trace.release)) continue;
    if (trace.hold.includes(name) || !needed.has(s.path)) gaps.push(`${title(name)} does not wait for ${title(trace.release)}.`);
    else if (!follows(trace.release, name)) unordered.push(s);
  }

  const proven = new Map<string, Proof>();
  for (const p of trace.results) if ((proven.get(p.req)?.day ?? -Infinity) <= p.day) proven.set(p.req, p);
  const named = new Set([trace.release, ...all.flatMap((r) => [...r.design, ...r.verify])]);
  const loose = [...steps].filter(([name]) => !named.has(name)).map(([, s]) => s);
  return { diagnostics, result: { trace, brief, gaps, steps, proven, loose, unordered, follows } };
}

export function traceBlocks(t: Traced): Block[] {
  const { trace, steps, gaps, proven } = t, out: Block[] = [], reqs = [...trace.reqs.values()];
  const h = (text: string) => out.push({ kind: "h", level: 2, text });
  const p = (text: string, strong = false) => out.push({ kind: "p", text, strong });
  const titles = (names: string[]) => names.map((n) => steps.get(n)!.title).join("; ") || "-";
  const passed = reqs.filter((r) => proven.get(r.id)?.pass), failed = reqs.filter((r) => proven.get(r.id)?.pass === false);

  out.push({ kind: "h", level: 1, text: `${t.brief.title}: from each need to its test` });
  p(`Why: ${t.brief.outcome}`);
  p(`${gaps.length ? `${gaps.length} gap${gaps.length === 1 ? "" : "s"} in the trace` : "Every need is traced to a design step and a test"}. ${passed.length} of ${reqs.length} requirements are shown by a result${failed.length ? `, ${failed.length} failed (${failed.map((r) => r.id).join(", ")})` : ""}.`, true);
  if (gaps.length) { h("Gaps"); out.push({ kind: "ul", items: gaps }); }
  if (t.unordered.length) p(`Steps that can happen before or after "${steps.get(trace.release)!.title}": ${t.unordered.map((s) => s.title).join("; ")}. Name each one that must wait for it in hold:.`);

  h("Trace");
  const rows: string[][] = [];
  const add = (r: Req, top: string, depth: number) => {
    const x = proven.get(r.id);
    rows.push([top, `${"› ".repeat(depth)}${r.id}: ${r.title}`, titles(r.design), titles(r.verify), x ? `${x.pass ? "passed" : "failed"} ${fmt(x.day)}: ${x.source}` : "open"]);
    for (const c of reqs) if (c.from.includes(r.id)) add(c, "", depth + 1);
  };
  for (const n of trace.needs.values()) {
    const own = reqs.filter((r) => r.from.includes(n.id));
    own.forEach((r, i) => add(r, i ? "" : `${n.id}: ${n.title}`, 0));
    if (!own.length) rows.push([`${n.id}: ${n.title}`, "no requirement", "-", "-", "open"]);
  }
  out.push({ kind: "table", head: ["Need", "Requirement", "Designed in", "Tested in", "Result"], rows });

  h("Where the needs come from");
  out.push({ kind: "ul", items: [...trace.needs.values()].map((n) => `${n.id}: ${n.source}`) });
  if (trace.excluded.size) { h("Checked and not applicable"); out.push({ kind: "ul", items: [...trace.excluded.values()].map((n) => `${n.id}: ${n.title} Source: ${n.source}`) }); }

  h("If this step changes, repeat these tests");
  // A later design step builds on the changed one, so its tests must be repeated too.
  const rerun = (name: string): string[] => {
    const hit = new Set(reqs.filter((r) => r.design.some((d) => d === name || t.follows(d, name))).map((r) => r.id)), queue = [...hit];
    for (let id = queue.pop(); id; id = queue.pop()) for (const f of trace.reqs.get(id)!.from) if (trace.reqs.has(f) && !hit.has(f)) { hit.add(f); queue.push(f); }
    return [...new Set(reqs.filter((r) => hit.has(r.id)).flatMap((r) => r.verify))];
  };
  out.push({ kind: "table", head: ["Changed step", "Tests to repeat"], rows: [...steps.keys()].filter((n) => rerun(n).length).map((n) => [steps.get(n)!.title, titles(rerun(n))]) });
  if (t.loose.length) p(`Steps that no requirement names: ${t.loose.map((s) => s.title).join("; ")}. Each one should still have a reason.`);
  return out;
}
