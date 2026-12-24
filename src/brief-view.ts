// One list of blocks, written as Markdown for the terminal (and the assistant) or as a self-contained page.
import { backward, show, STAFF_HOURS, type Comparison, type Judged } from "./brief.ts";
import { fmt } from "./dates.ts";
import type { Diag } from "./parse.ts";

export type Block =
  | { kind: "h"; level: 1 | 2 | 3; text: string }
  | { kind: "p"; text: string; strong?: boolean }
  | { kind: "ul" | "ol"; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][] };

export function comparisonBlocks(c: Comparison, diags: Diag[]): Block[] {
  const { brief, judged, decision } = c;
  const out: Block[] = [];
  const h = (level: 1 | 2 | 3, text: string) => out.push({ kind: "h", level, text });
  const p = (text: string, strong = false) => out.push({ kind: "p", text, strong });
  const list = (title: string, items: string[], kind: "ul" | "ol" = "ul") => { if (items.length) { h(3, title); out.push({ kind, items }); } };
  const label = (id: string) => `${brief.options.get(id)!.title} (${id})`;
  const from = (s?: string) => s ? ` [${s}]` : "";

  h(1, brief.title);
  p(`Outcome: ${brief.outcome}`);
  if (c.scenario.length) p(`What-if only, the brief is unchanged: ${c.scenario.join("; ")}.`, true);
  if (judged.length) {
    p(decision.kind === "none" ? decision.reason
      : `${decision.kind === "recommend" ? "Recommended" : "Shortlist"}: ${decision.options.map(label).join(", ")}. ${decision.reason}`, true);
    if (c.whatIf.length) out.push({ kind: "ul", items: c.whatIf });
  }
  if (c.questions.length) { h(2, "Questions for you"); out.push({ kind: "ol", items: c.questions }); }

  if (judged.length) {
    h(2, "Comparison");
    const cell = (j: Judged, id: string) => {
      const a = j.amounts.get(id)!;
      return a.value === undefined ? "missing" : show(a.value, brief.measures.get(id)!.unit) + (a.assumed.length ? " (assumed)" : "");
    };
    out.push({
      kind: "table", head: ["", ...judged.map((j) => j.option.title)],
      rows: [["Verdict", ...judged.map((j) => j.verdict)],
        ...[...brief.measures.values()].map((m) => [m.title + (m.formula ? ` = ${m.formula.text}` : ""), ...judged.map((j) => cell(j, m.id))])],
    });
    if (c.breakEven.length) out.push({ kind: "ul", items: c.breakEven });
  }

  h(2, "What the brief says");
  list("Mandatory", [...brief.conditions.values()].map((x) => x.title + (x.check
    ? `: ${x.check.measure} ${x.check.op} ${x.check.target === undefined ? "?" : show(x.check.target, brief.measures.get(x.check.measure)!.unit)}` : x.by !== undefined ? `: by ${fmt(x.by)}` : "") + from(x.source)));
  list("Preferences", [...brief.preferences.values()].map((x) => `${x.title}: ${x.want === "min" ? "lowest" : "highest"} ${x.measure}${x.rank < 10 ? `, priority ${x.rank}` : ""}`));
  for (const [kind, title] of [["forecast", "Forecasts"], ["assume", "Assumptions for the comparison"]] as const)
    list(title, [...brief.givens.values()].filter((g) => g.kind === kind).map((g) => `${g.title}: ${g.id} = ${show(g.value, "")}${from(g.source)}`));

  list("Site facts", [...brief.facts.values()].map((f) => `${f.title}: ${f.id} = ${f.value ?? "unknown"}${from(f.source)}`));

  for (const j of judged) {
    h(2, `${j.option.title} (${j.option.id}): ${j.verdict}`);
    list("Mandatory conditions", j.checks.map((k) => `${{ met: "Met", failed: "Not met", missing: "Missing evidence", unchecked: "Not compared" }[k.status]}: ${k.condition.title}. ${k.detail[0].toUpperCase()}${k.detail.slice(1)}.`));
    list("Working backward from the outcome", backward(j.option).map((n) => {
      const facts = [n.roles.map((r) => r.role).join(" + ") || "no role", n.effort === undefined ? "effort not estimated" : show(n.effort, "h")];
      return `${n.title} (${facts.join(", ")})${n.needs.length ? `, needs ${n.needs.map((a) => a.slice(j.option.id.length + 1)).join(", ")}` : ""}`;
    }), "ol");
    list("Where the figures come from", [...brief.measures.values()].filter((m) => !m.formula && m.id !== STAFF_HOURS).map((m) => {
      const f = j.option.figures.get(m.id);
      return `${m.title}: ${f?.value === undefined ? `missing${f?.note ? `. ${f.note}` : ""}` : `${show(f.value, m.unit)}, ${f.basis === "assumed" ? "assumed" : "source"}: ${f.note}`}`;
    }));
  }
  if (diags.length) {
    h(2, "Problems in the brief file");
    out.push({ kind: "ul", items: diags.map((d) => `${d.code} ${d.level}${d.loc ? `, line ${d.loc.line}` : ""}: ${d.msg}`) });
  }
  return out;
}

export function toMarkdown(blocks: Block[]): string {
  const bar = (s: string) => s.replaceAll("|", "\\|");
  return blocks.map((b) => {
    if (b.kind === "h") return `${"#".repeat(b.level)} ${b.text}`;
    if (b.kind === "p") return b.strong ? `**${b.text}**` : b.text;
    if (b.kind === "table") return [b.head, b.head.map(() => "---"), ...b.rows].map((r) => `| ${r.map(bar).join(" | ")} |`).join("\n");
    return b.items.map((x, i) => `${b.kind === "ol" ? `${i + 1}.` : "-"} ${x}`).join("\n");
  }).join("\n\n") + "\n";
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
const TONE: Record<string, string> = { feasible: "ok", infeasible: "bad", "missing evidence": "gap", missing: "gap" };

export function toHtml(blocks: Block[], title: string): string {
  const td = (s: string) => `<td${TONE[s] ? ` class="${TONE[s]}"` : ""}>${esc(s)}</td>`;
  const body = blocks.map((b) => {
    if (b.kind === "h") return `<h${b.level}>${esc(b.text)}</h${b.level}>`;
    if (b.kind === "p") return `<p${b.strong ? ' class="key"' : ""}>${esc(b.text)}</p>`;
    if (b.kind === "table") return `<div class="scroll"><table><thead><tr>${b.head.map((x) => `<th>${esc(x)}</th>`).join("")}</tr></thead><tbody>${b.rows.map(([first, ...r]) => `<tr><th>${esc(first)}</th>${r.map(td).join("")}</tr>`).join("")}</tbody></table></div>`;
    return `<${b.kind}>${b.items.map((x) => `<li>${esc(x)}</li>`).join("")}</${b.kind}>`;
  }).join("\n");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>
:root{color-scheme:light dark;--bg:#fff;--fg:#1c2430;--line:#d5dbe3;--soft:#f3f6f9;--ok:#17693a;--bad:#a92318;--gap:#855300}
@media(prefers-color-scheme:dark){:root{--bg:#14181d;--fg:#e3e8ee;--line:#353e49;--soft:#1d232a;--ok:#6fd096;--bad:#ff9a8d;--gap:#f0bd62}}
body{margin:auto;max-width:960px;padding:24px 16px 64px;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
h1{font-size:26px;margin:0 0 8px}h2{font-size:19px;margin:32px 0 8px;padding-top:12px;border-top:1px solid var(--line)}h3{font-size:15px;margin:16px 0 4px}
ul,ol{margin:4px 0 12px;padding-left:24px}.key{background:var(--soft);border:1px solid var(--line);border-radius:6px;padding:10px 14px;font-weight:600}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;overflow-wrap:normal}th,td{border-bottom:1px solid var(--line);padding:7px 10px;text-align:left;vertical-align:top}thead th{background:var(--soft)}tbody th{font-weight:500}
.ok{color:var(--ok);font-weight:600}.bad{color:var(--bad);font-weight:600}.gap{color:var(--gap);font-weight:600}
</style></head><body><main>
${body}
</main></body></html>
`;
}
