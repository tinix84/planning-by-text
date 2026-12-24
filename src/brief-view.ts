// One list of blocks, written as Markdown for the terminal (and the assistant) or as a self-contained page.
import { backward, show, STAFF_HOURS, type Comparison, type Judged } from "./brief.ts";
import { fmt } from "./dates.ts";
import { drawForecast, forecastStyle, watchForecast, type Drawn as DrawnForecast } from "./forecast-view.ts";
import type { Diag } from "./parse.ts";
import { BOX, layout, type Pert } from "./pert.ts";

export type Block =
  | { kind: "h"; level: 1 | 2 | 3; text: string }
  | { kind: "p"; text: string; strong?: boolean }
  | { kind: "ul" | "ol"; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "network"; pert: Pert; dates: string[] } // the drawings: only the page shows them
  | { kind: "forecast" } & DrawnForecast;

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

export const networkStyle = `.net{position:relative;margin:8px auto}.net svg{position:absolute;inset:0}.net path[data-from]{fill:none;stroke:var(--muted);stroke-width:1.5}.net path[data-from].crit{stroke:var(--bad);stroke-width:2.5}.net path.team{stroke-dasharray:6 4}#tip path{fill:var(--muted)}#tip-crit path{fill:var(--bad)}
.step{position:absolute;box-sizing:border-box;width:${BOX.width}px;height:${BOX.height}px;padding:7px 10px;display:flex;flex-direction:column;background:var(--bg);border:1px solid var(--muted);border-radius:6px;font-size:12px;line-height:1.35;overflow-wrap:break-word}.step.crit{border:2px solid var(--bad);padding:6px 9px}
.step b{font-size:13px;line-height:1.25;font-weight:600;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin-bottom:auto}.step.crit .slack{color:var(--bad);font-weight:600}
.legend{display:flex;flex-wrap:wrap;gap:4px 20px}.legend i{display:inline-block;width:26px;border-top:2px solid var(--muted);vertical-align:middle;margin-right:7px}.legend i.crit{border-top:3px solid var(--bad)}.legend i.team{border-top-style:dashed}
.step.sel{outline:3px solid currentColor;outline-offset:3px}
.focus .step:not(.on){opacity:.35}.focus path[data-from]:not(.on){opacity:.12}
`;

type Drawn = Extract<Block, { kind: "network" }>;
const workdays = (x: number) => `${Math.round(x * 10) / 10} day${x === 1 ? "" : "s"}`;

/** The outcome is on top, so that the drawing reads backward from the end. */
export function drawNetwork({ pert, dates }: Drawn): string {
  const { width, height, boxes, paths } = layout(pert);
  const day = (i: number) => dates[i].slice(5), span = (a: number, b: number) => a === b ? day(a) : `${day(a)} to ${day(b)}`;
  const cards = pert.steps.map((s, i) => `<div class="step${s.slack ? "" : " crit"}" tabindex="0" data-step="${i}" style="left:${boxes[i].x}px;top:${height - boxes[i].y - BOX.height}px">
<b title="${esc(s.step.title)}">${esc(s.step.title)}</b><span>${span(s.start, s.finish)}${s.wait ? `, +${s.wait} d wait` : ""}</span><span class="slack">${s.slack ? `${workdays(s.slack)} slack` : "Critical, no slack"}</span></div>`).join("\n");
  const line = ({ link, d }: (typeof paths)[number]) => `<path d="${d}" class="${[link.critical && "crit", link.team && "team"].filter(Boolean).join(" ")}" data-from="${link.from}" data-to="${link.to}" marker-end="url(#${link.critical ? "tip-crit" : "tip"})"/>`;
  const tip = (id: string) => `<marker id="${id}" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z"/></marker>`;
  const rows = pert.steps.map((s, i) => ({ s, i })).sort((a, b) => a.s.start - b.s.start || a.s.finish - b.s.finish).map(({ s }) =>
    [s.step.title, dates[s.start], dates[s.finish], dates[s.latest], s.slack ? workdays(s.slack) : "none", `${s.best} / ${s.likely} / ${s.worst}`, `${Math.round(s.expected * 10) / 10}`, `${Math.round(s.share * 100)}%`]);
  return `<p class="legend"><span><i class="crit"></i>Critical path</span><span><i></i>Must be finished first</span>${pert.links.some((l) => l.team) ? '<span><i class="crit team"></i>Same team, one after the other</span>' : ""}</p>
<p>The outcome is on top. Read down to see what must be done before it. Dates are month-day, and "+5 d wait" is waiting time after the work. Slack is how many working days a step can slip before the finish moves. Point at a step, or select it, to see what it waits for and what waits for it.</p>
<div class="scroll"><div class="net" style="width:${width}px;height:${height}px"><svg width="${width}" height="${height}" aria-hidden="true"><defs>${tip("tip")}${tip("tip-crit")}</defs><g transform="translate(0 ${height}) scale(1 -1)">${[...paths].sort((a, b) => +a.link.critical - +b.link.critical).map(line).join("")}</g></svg>
${cards}</div></div>
<details><summary>All steps as a table, with best, likely and worst durations</summary>
${table(["Step", "Start", "Finish", "Latest start", "Slack", "Best / likely / worst days", "Expected days", "Decides the date in"], rows)}
<p>Days are working days, with the waiting time included. Expected days = (best + 4 × likely + worst) / 6, the PERT formula. The drawing uses the likely days. Risks are left out here and are part of the simulation below.</p></details>
<script>(()=>{const net=document.querySelector(".net");const show=(e)=>{const c=e.target.closest?.(".step");net.classList.toggle("focus",!!c);const near=new Set(c?[c.dataset.step]:[]);net.querySelectorAll("path[data-from]").forEach((p)=>{const on=!!c&&(p.dataset.from===c.dataset.step||p.dataset.to===c.dataset.step);p.classList.toggle("on",on);if(on){near.add(p.dataset.from);near.add(p.dataset.to)}});net.querySelectorAll(".step").forEach((s)=>s.classList.toggle("on",near.has(s.dataset.step)))};net.addEventListener("mouseover",show);net.addEventListener("focusin",show);net.addEventListener("mouseleave",()=>show({target:document}))})()</script>`;
}

export function toMarkdown(all: Block[]): string {
  const blocks = all.filter((b) => b.kind !== "network" && b.kind !== "forecast");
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

const td = (s: string) => `<td${TONE[s] ? ` class="${TONE[s]}"` : ""}>${esc(s)}</td>`;
const table = (head: string[], rows: string[][]) => `<div class="scroll"><table><thead><tr>${head.map((x) => `<th>${esc(x)}</th>`).join("")}</tr></thead><tbody>${rows.map(([first, ...r]) => `<tr><th>${esc(first)}</th>${r.map(td).join("")}</tr>`).join("")}</tbody></table></div>`;

export function toHtml(blocks: Block[], title: string): string {
  const body = blocks.map((b) => {
    if (b.kind === "h") return `<h${b.level}>${esc(b.text)}</h${b.level}>`;
    if (b.kind === "p") return `<p${b.strong ? ' class="key"' : ""}>${esc(b.text)}</p>`;
    if (b.kind === "table") return table(b.head, b.rows);
    if (b.kind === "network") return drawNetwork(b);
    if (b.kind === "forecast") return `${drawForecast(b)}\n<script>(${watchForecast})()</script>`;
    return `<${b.kind}>${b.items.map((x) => `<li>${esc(x)}</li>`).join("")}</${b.kind}>`;
  }).join("\n");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>
:root{color-scheme:light dark;--bg:#fff;--fg:#1c2430;--line:#d5dbe3;--soft:#f3f6f9;--muted:#76808c;--ok:#17693a;--bad:#a92318;--gap:#855300}
@media(prefers-color-scheme:dark){:root{--bg:#14181d;--fg:#e3e8ee;--line:#353e49;--soft:#1d232a;--muted:#8d97a3;--ok:#6fd096;--bad:#ff9a8d;--gap:#f0bd62}}
body{margin:auto;max-width:960px;padding:24px 16px 64px;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
h1{font-size:26px;margin:0 0 8px}h2{font-size:19px;margin:32px 0 8px;padding-top:12px;border-top:1px solid var(--line)}h3{font-size:15px;margin:16px 0 4px}
ul,ol{margin:4px 0 12px;padding-left:24px}.key{background:var(--soft);border:1px solid var(--line);border-radius:6px;padding:10px 14px;font-weight:600}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;overflow-wrap:normal}th,td{border-bottom:1px solid var(--line);padding:7px 10px;text-align:left;vertical-align:top}thead th{background:var(--soft)}tbody th{font-weight:500}
.ok{color:var(--ok);font-weight:600}.bad{color:var(--bad);font-weight:600}.gap{color:var(--gap);font-weight:600}
${networkStyle}${forecastStyle}summary{cursor:pointer;margin:10px 0}
@media print{.net{break-inside:auto}.step{break-inside:avoid}}
</style></head><body><main>
${body}
</main></body></html>
`;
}
