// Compare a plan with a proposed revision: what changes, why, and what it breaks. Pure.
import { compile, resolveRef, type SourceFile } from "./compile.ts";
import { fmt } from "./dates.ts";
import { parseFile, tokenize, type Diag } from "./parse.ts";

type Line = { key: string; text: string; source?: string; path?: string; at: string };
export type Change = { kind: "changed" | "added" | "removed"; key: string; from?: string; to?: string; source?: string };
export type PlanDiff = { changes: Change[]; unchanged: number; broken: Diag[]; fixed: Diag[]; downstream: { path: string; state: string }[]; errors: boolean }; // errors: the revision adds one; faults that were already there do not block it

function lines(files: SourceFile[]): Map<string, Line> {
  const out = new Map<string, Line>();
  for (const f of files) f.text.split(/\r?\n/).forEach((raw, i) => {
    const toks = tokenize(raw);
    if (!toks.length) return;
    // A line that states a fact once is known by its subject; bookings and capacity changes by their whole text.
    const single = !toks[0].startsWith("@");
    const text = toks.join(" ");
    let key = single ? (toks[0].startsWith("+") ? toks[0] : toks.slice(0, 2).join(" ")) : `${f.path.split("/")[0]}: ${text}`;
    while (out.has(key)) key += " (again)";
    out.set(key, { key, text, path: toks[0].startsWith("+") ? toks[0].slice(1) : undefined, source: raw.match(/(?:#|\/\/)\s*source:\s*(\S.*)$/i)?.[1].trim(), at: `${f.path}:${i + 1}` });
  });
  return out;
}

export function diffPlans(before: SourceFile[], after: SourceFile[]): PlanDiff {
  const a = lines(before), b = lines(after), changes: Change[] = [], touched = new Set<string>();
  let unchanged = 0;
  for (const [key, l] of a) {
    const n = b.get(key);
    if (n?.text === l.text) { unchanged++; continue; }
    if (l.path) touched.add(l.path);
    changes.push(n ? { kind: "changed", key, from: l.text, to: n.text, source: n.source } : { kind: "removed", key, from: l.text });
  }
  for (const [key, n] of b) if (!a.has(key)) { changes.push({ kind: "added", key, to: n.text, source: n.source }); if (n.path) touched.add(n.path); }

  const old = compile(before), now = compile(after);
  const same = (x: Diag) => (y: Diag) => x.code === y.code && x.msg === y.msg;
  const relevant = (d: Diag) => d.level !== "info";
  const broken = now.diagnostics.filter((d) => relevant(d) && !old.diagnostics.some(same(d)));
  const fixed = old.diagnostics.filter((d) => relevant(d) && !now.diagnostics.some(same(d)));

  // Follow after: and same-day first: links forward from every changed task.
  const next = new Map<string, string[]>();
  for (const f of after) for (const s of parseFile(f.text, f.path, [])) {
    if (s.kind !== "task") continue;
    for (const ref of [...s.attrs.after, ...(s.attrs.other.first?.split(",") ?? [])]) {
      const target = resolveRef(s.path, ref);
      next.set(target, [...(next.get(target) ?? []), s.path]);
    }
  }
  const queue = [...touched], reached = new Set(touched);
  for (const p of queue) for (const f of next.get(p) ?? []) if (!reached.has(f)) { reached.add(f); queue.push(f); }
  const downstream = queue.filter((p) => now.model.nodes.has(p)).map((path) => {
    const n = now.model.nodes.get(path)!;
    return { path, state: n.emptyWindow ? "blocked: no dates left between its predecessors and its own limit" : n.window ? `${fmt(n.window.s)}..${fmt(n.window.e)}` : "no complete dates" };
  });
  return { changes, unchanged, broken, fixed, downstream, errors: broken.some((d) => d.level === "error") };
}
