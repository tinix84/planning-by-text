// Browser side of the interactive page. It holds the text of the two files; every figure comes from simulate().
import { drawNetwork } from "./brief-view.ts";
import { drawForecast, watchForecast } from "./forecast-view.ts";
import type { Three } from "./forecast.ts";
import { dayNum, fmt, isWorkday, ymd } from "./dates.ts";
import type { PertStep } from "./pert.ts";
import { parseSim, simulate, type Effect, type Simulation } from "./simulate.ts";
import { addBefore, addBuy, changedLines, editStep, setMoney, toggleLever, type Texts } from "./work-edit.ts";

const $ = (id: string) => document.getElementById(id)!;
const given = JSON.parse($("data").textContent!) as Texts & { briefFile: string; simFile: string };
const original: Texts = { brief: given.brief, sim: given.sim };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const nice = (day: number) => { const [y, m, d] = ymd(day); return `${d} ${MONTHS[m - 1]} ${y}`; };
const short = (iso: string) => { const [, m, d] = iso.split("-").map(Number); return `${d} ${MONTHS[m - 1]}`; };
const days = (x: number) => `${Math.round(x)} day${Math.round(x) === 1 ? "" : "s"}`;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

let texts: Texts = original, past: Texts[] = [], result: Simulation, first: Simulation | undefined;
let view = "rocks", selected: string | undefined, walking = false;
let store: { save: (texts: Texts) => Promise<unknown> } | undefined;

function compute(next: Texts): Simulation {
  const { sim, diagnostics } = parseSim(next.sim, given.simFile);
  const errors = diagnostics.filter((d) => d.level === "error");
  if (errors.length) throw new Error(errors.map((d) => d.msg).join("\n"));
  const r = simulate(next.brief, sim, [], { search: false });
  if (!r.result) throw new Error(r.diagnostics.map((d) => d.msg).join("\n"));
  return r.result;
}
function fail(e: unknown): void { $("error").textContent = `Not changed. ${(e as Error).message}`; $("error").hidden = false; }
function apply(make: () => Texts, remember = true): void {
  try {
    const next = make(), r = compute(next);
    if (remember) past.push(texts);
    texts = next; result = r; $("error").hidden = true;
    if (selected && !r.pert.steps.some((s) => s.step.path === selected)) selected = undefined;
    draw();
    if (remember) void store?.save(texts).catch(() => { $("saved").textContent = "Could not be saved. Copy your changes before you close the page."; });
  } catch (e) { fail(e); }
}

/** The biggest rocks: the fewest steps that hold 80% of the time on the chains that decide the date. */
type Rock = { path: string; title: string; size: number; big: boolean };
function rocks(): Rock[] {
  const all = result.drivers.map((d) => ({ path: d.step.path, title: d.step.title, size: d.share * (d.work + d.wait), big: false }));
  const total = all.reduce((s, r) => s + r.size, 0);
  let sum = 0;
  for (const r of all) { r.big = sum < 0.8 * total; sum += r.size; }
  return all;
}
const workday = (day: number): number => { // position of a date on the scale, in working days from the start
  let n = 0;
  for (let d = result.sim.start; d < day; d++) if (isWorkday(d)) n++;
  return n;
};

function drawTime(list: Rock[]): string {
  const { steps, links } = result.pert, all = view === "all", first = all ? 300 : 460, wide = 170, axis = 62;
  const end = Math.max(...steps.map((s) => s.finish + 1)), deadline = workday(result.deadline + 1), promise = workday(result.now.promise + 1);
  const top = Math.max(end, deadline, promise) + 3, scale = Math.min(40, Math.max(all ? 14 : 7, Math.floor(700 / top))), y = (day: number) => Math.round((top - day) * scale);
  const rank = new Map(list.map((r, i) => [r.path, i + 1])), big = new Set(list.filter((r) => r.big).map((r) => r.path));
  const goal = steps.findIndex((s) => s.finish + 1 === end && !links.some((l) => steps[l.from] === s));
  // The tower: the chain that decides the finish, followed from the goal back to the first action.
  const tower = new Set<number>();
  for (let i: number | undefined = goal < 0 ? undefined : goal; i !== undefined && !tower.has(i); i = links.find((l) => l.to === i && l.critical)?.from) tower.add(i);
  const near = new Set(links.flatMap((l) => steps[l.from].step.path === selected || steps[l.to].step.path === selected ? [steps[l.from].step.path, steps[l.to].step.path] : []));
  const lanes: number[] = []; // for each lane beside the tower: the first day that is still free
  let html = "";
  const block = (s: PertStep, x: number, width: number, side: boolean) => {
    const days = s.finish + 1 - s.start + s.wait, height = days * scale, path = s.step.path, waits = s.wait * scale > 18;
    const label = height >= 12 ? `<span${waits ? ` style="top:3px"` : ""}>${big.has(path) ? `<b>${rank.get(path)}</b>` : ""}${esc(s.step.title)}</span>` : "";
    html += `<button class="block${big.has(path) ? " big" : ""}${side ? " side" : ""}${waits ? " waits" : ""}${height < 22 ? " tiny" : ""}${path === selected ? " sel" : near.has(path) ? " near" : ""}" data-path="${esc(path)}" title="${esc(`${s.step.title}: ${s.finish + 1 - s.start} days of work${s.wait ? `, ${s.wait} days of waiting` : ""}`)}" aria-label="${esc(s.step.title)}" style="left:${x}px;width:${width}px;top:${y(s.finish + 1 + s.wait)}px;height:${height}px"><i style="height:${s.wait * scale}px"></i>${label}</button>`;
  };
  for (const i of tower) block(steps[i], axis, first, false);
  if (all) steps.map((s, i) => ({ s, i })).filter(({ i }) => !tower.has(i)).sort((a, b) => a.s.start - b.s.start).forEach(({ s }) => {
    const until = s.finish + 1 + s.wait;
    let lane = lanes.findIndex((free) => free <= s.start);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = until + s.slack;
    const x = axis + first + 12 + lane * (wide + 8);
    if (s.slack) html += `<div class="slip" style="left:${x + 12}px;top:${y(until + s.slack)}px;height:${s.slack * scale}px"></div>`;
    block(s, x, wide, true);
  });
  const width = axis + first + 12 + lanes.length * (wide + 8);
  let axisHtml = "", month = -1;
  if (promise > end) html += `<div class="reserve" style="left:${axis}px;width:${first}px;top:${y(promise)}px;height:${(promise - end) * scale}px"><span>${days(promise - end)} of reserve for surprises. At the estimates alone, this ends ${short(result.dates[end - 1])}.</span></div>`;
  for (let d = result.sim.start, n = 0; n < top; d++) if (isWorkday(d)) {
    const [yy, m] = ymd(d);
    if (m !== month) { axisHtml += `<div class="axis" style="top:${y(n)}px">${[deadline, promise].some((day) => y(n) - y(day) > -18 && y(n) - y(day) < 18) ? "" : MONTHS[m - 1]}${m === 1 || month < 0 ? ` ${yy}` : ""}</div>`; month = m; }
    n++;
  }
  const late = promise > deadline, apart = Math.abs(promise - deadline) * scale;
  const mark = (day: number, text: string, cls: string) => `<div class="mark ${cls}" style="top:${y(day)}px"><span>${text}</span></div>`;
  axisHtml += mark(deadline, `Goal: needed by ${nice(result.deadline)}`, late && apart < 40 ? "under" : "") + mark(promise, `Can promise ${nice(result.now.promise)}`, late ? "late" : apart < 40 ? "under" : "");
  return `<div class="time${selected ? " walk" : ""}" style="width:${width}px;max-width:${all ? "none" : "100%"};min-width:${all ? 0 : 300}px;height:${y(0) + 20}px">${axisHtml}${html}</div>`;
}

const effectOf = (id: string): Effect | undefined => result.effects.find((e) => e.lever.id === id);
function leverButton(id: string): string {
  const lever = result.sim.levers.get(id)!, taken = result.sim.taken.has(id), e = effectOf(id);
  const cost = lever.cost ? `${result.sim.unit} ${lever.cost.toLocaleString("en-US")}` : "no extra cost";
  const blocked = !taken && (e?.clash || e?.affordable === false);
  const gain = taken ? "Taken" : e?.clash ? "" : e!.days > 0 ? `${days(e!.days)} earlier` : e!.days < 0 ? `${days(-e!.days)} later` : "no gain now";
  const note = e?.clash ? `, cannot be combined with ${e.clash}` : e?.affordable === false ? ", over the budget" : taken ? "" : `, ${pct(e!.outcome.chance)} on time`;
  return `<button class="lever" data-lever="${esc(id)}" aria-pressed="${taken}"${blocked ? " disabled" : ""}>${esc(lever.title)}<strong>${gain}</strong><small>${esc(cost + note)}</small></button>`;
}
/** The spread as figures and curves. Every number comes from the same simulated runs. */
function drawSpread(): string {
  const f = result.forecast, unit = result.sim.unit, deadline = fmt(result.deadline);
  const row = (name: string, v: Three, show: (x: number) => string) => `<tr><th>${name}</th>${v.map((x) => `<td>${esc(show(x))}</td>`).join("")}</tr>`;
  const money = (x: number) => `${unit} ${Math.round(x).toLocaleString("en-US")}`.trim();
  const joint = !f.priced ? "Enter hourly rates or purchases below to see the money too."
    : f.funds === undefined ? `${money(f.fundsNeeded)} is enough in ${pct(result.sim.confidence)} of the runs. Enter the money available below to see the chance to meet the date and the money together.`
    : `The date holds in ${pct(f.onTime)} of the runs and ${money(f.funds)} is enough in ${pct(f.withinFunds!)}. Both together hold in <strong>${pct(f.both!)}</strong>.`;
  return `<div class="scroll"><table class="pvalues"><thead><tr><th></th><th>P10</th><th>P50</th><th>P90</th></tr></thead><tbody>${row("Finish", f.end, (x) => nice(dayNum(...result.days[x].split("-").map(Number) as [number, number, number])))}${row("Hours of work", f.hours, (x) => Math.round(x).toLocaleString("en-US"))}${f.priced ? row("Total cost", f.money, money) : ""}</tbody></table></div>
<p>${joint}${f.unpriced.length ? ` Hours of ${esc(f.unpriced.join(", "))} have no rate and count as free.` : ""}</p>
${drawForecast({ forecast: f, days: result.days, deadline, unit })}`;
}
/** The fields stay in place while their figures do not change, so the keyboard keeps its position. */
function drawPrices(): void {
  $("prices").hidden = view !== "money";
  const { sim, pert, taken } = result, roles = [...new Set(pert.steps.flatMap((s) => s.step.roles.map((r) => r.role)))];
  const buys = new Map([sim, ...taken].flatMap((c) => [...c.buys]));
  const fields = [{ id: "funds", title: `Money available${sim.unit ? `, ${sim.unit}` : ""}`, value: sim.funds },
    ...roles.map((r) => ({ id: `rate ${r}`, title: `${r}, per hour`, value: sim.rates.get(r) })), ...[...buys.values()].map((b) => ({ id: `buy ${b.id}`, title: b.title, value: b.price as number | undefined }))];
  const key = JSON.stringify(fields.map((f) => [f.id, f.title]));
  if ($("figures").dataset.key !== key) {
    $("figures").dataset.key = key;
    $("figures").innerHTML = fields.map((f) => `<label>${esc(f.title)}<input type="number" min="0" step="any" data-money="${esc(f.id)}"></label>`).join("");
  }
  document.querySelectorAll<HTMLInputElement>("[data-money]").forEach((x, i) => { x.value = fields[i].value === undefined ? "" : String(fields[i].value); });
  const step = $("buy-step") as HTMLSelectElement, chosen = step.value;
  step.innerHTML = pert.steps.map((s) => `<option value="${esc(s.step.path)}">${esc(s.step.title)}</option>`).join("");
  if (pert.steps.some((s) => s.step.path === chosen)) step.value = chosen;
}

const touches = (id: string): string[] => { const l = result.sim.levers.get(id)!; return [...l.steps.keys(), ...[...l.spreads.values(), ...l.risks.values(), ...l.buys.values()].map((x) => x.path)]; };

function drawPanel(): void {
  const panel = $("panel"), i = result.pert.steps.findIndex((s) => s.step.path === selected);
  panel.hidden = i < 0;
  if (i < 0) { panel.innerHTML = ""; return; }
  const { steps, links } = result.pert, s = steps[i], real = links.filter((l) => !l.team);
  const go = (list: number[], none: string) => list.length ? list.map((k) => `<button data-path="${esc(steps[k].step.path)}">${esc(steps[k].step.title)}</button>`).join("") : `<p>${none}</p>`;
  const roles = [...new Set(steps.flatMap((x) => x.step.roles.map((r) => r.role)))];
  const levers = [...result.sim.levers.keys()].filter((id) => touches(id).includes(s.step.path));
  panel.innerHTML = `<h2><button id="close">Close</button>${esc(s.step.title)}</h2>
<p>${short(result.dates[s.start])} to ${short(result.dates[s.finish])}${s.wait ? `, then ${days(s.wait)} of waiting` : ""}. ${s.slack ? `It can slip ${days(s.slack)} before the goal moves.` : "Any delay here moves the goal."}</p>
<p>Work done by: ${result.forecast.steps.get(s.step.path)!.map((d, k) => `P${[10, 50, 90][k]} ${short(result.days[d])}`).join(", ")}.</p>
<div class="links"><h3>What must be true just before this?</h3>${go(real.filter((l) => l.to === i).map((l) => l.from), "Nothing. This can start on the first day.")}</div>
${levers.length ? `<h3>Ways to change it</h3>${levers.map(leverButton).join("")}` : ""}
<form id="edit"><h3>Is it really this big?</h3><div class="fields">
<label for="effort">Work, hours<input id="effort" type="number" min="0.25" step="any" required value="${s.step.effort}"></label>
<label for="crew">People together<input id="crew" type="number" min="1" max="99" required value="${s.step.crew}"></label>
<label for="lead">Waiting days after<input id="lead" type="number" min="0" max="9999" required value="${s.step.lead ?? 0}"></label></div><button class="go">Recalculate</button></form>
<details><summary>Something is missing before this step</summary><form id="add"><label for="new-title">What must be done<input id="new-title" required maxlength="120"></label><div class="fields">
<label for="new-effort">Work, hours<input id="new-effort" type="number" min="0.25" step="any" required value="8"></label>
<label for="new-lead">Waiting days after<input id="new-lead" type="number" min="0" max="9999" required value="0"></label>
<label for="new-role">Who<select id="new-role">${roles.map((r) => `<option>${esc(r)}</option>`).join("")}</select></label></div><button class="go">Add the step</button></form></details>`;
  $("close").onclick = () => { selected = undefined; draw(); };
  const number = (id: string) => +($(id) as HTMLInputElement).value, path = s.step.path;
  $("edit").onsubmit = (e) => { e.preventDefault(); const change = { effort: number("effort"), crew: number("crew"), lead: number("lead") }; apply(() => editStep(texts, path, change)); };
  $("add").onsubmit = (e) => {
    e.preventDefault();
    const step = { title: ($("new-title") as HTMLInputElement).value, effort: number("new-effort"), lead: number("new-lead"), role: ($("new-role") as HTMLSelectElement).value };
    apply(() => { const added = addBefore(texts, path, step); return added.texts; });
  };
}

function draw(): void {
  const { now, sim, deadline } = result, list = rocks(), big = list.filter((r) => r.big), late = now.promise > deadline;
  $("goal").textContent = result.brief.outcome;
  $("promise").textContent = nice(now.promise); $("promise").className = late ? "late" : "";
  $("promise-was").textContent = first && first.now.promise !== now.promise ? `was ${nice(first.now.promise)}` : `with ${pct(sim.confidence)} confidence`;
  $("needed").textContent = nice(deadline);
  const gap = Math.abs(workday(now.promise) - workday(deadline));
  $("margin").textContent = late ? `missed by ${days(gap)}` : gap ? `${days(gap)} to spare` : "just in time";
  $("chance").textContent = pct(now.chance);
  $("chance-was").textContent = first && pct(first.now.chance) !== pct(now.chance) ? `was ${pct(first.now.chance)}` : "";
  $("cost").textContent = `${sim.unit} ${result.spent.toLocaleString("en-US")}`;
  $("budget").textContent = sim.budget === undefined ? "" : `of ${sim.budget.toLocaleString("en-US")}`;
  document.querySelectorAll<HTMLElement>("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
  $("about").textContent = view === "money" ? "P10 is reached in 10% of the simulated runs, P50 in half and P90 in 90%. Point at a curve, or tap it, to read its figures." : view === "pert" ? "" : `The goal is on top and time runs down to the first action. A block is as tall as the days it takes; the light part is waiting. ${view === "all" ? "On the left is the chain that decides the finish. The other steps stand beside it, and a dotted line shows how far each can slip." : "Only the chain that decides the finish is shown."}`;
  const at = $("canvas").scrollLeft;
  $("canvas").innerHTML = view === "pert" ? drawNetwork({ kind: "network", pert: result.pert, dates: result.dates }) : view === "money" ? drawSpread() : drawTime(list);
  $("canvas").scrollLeft = at;
  if (view === "pert" && selected) document.querySelector(`#canvas [data-step="${result.pert.steps.findIndex((s) => s.step.path === selected)}"]`)?.classList.add("sel");
  $("back").textContent = walking ? "One step further back" : "Walk back from the goal";
  $("rocks-title").textContent = `${big.length} big rocks: ${pct(big.reduce((s, r) => s + r.size, 0) / list.reduce((s, r) => s + r.size, 0))} of the time`;
  const shown = new Set<string>();
  $("rocks").innerHTML = big.map((r, i) => {
    const own = [...sim.levers.keys()].filter((id) => !shown.has(id) && touches(id).includes(r.path));
    own.forEach((id) => shown.add(id));
    return `<li><button class="name" data-path="${esc(r.path)}"><b>${i + 1}</b><span>${esc(r.title)}</span><span>${days(r.size)}</span></button><i class="size" style="width:calc((100% - 36px)*${r.size / big[0].size})"></i>${own.map(leverButton).join("")}</li>`;
  }).join("");
  const rest = [...sim.levers.keys()].filter((id) => !shown.has(id));
  $("other-title").hidden = !rest.length;
  $("other").innerHTML = rest.map(leverButton).join("");
  drawPanel(); drawPrices();
  const name = (f: string) => f.split(/[\\/]/).at(-1), parts = (["brief", "sim"] as const).flatMap((k) => { const l = changedLines(original[k], texts[k]); return l.length ? [`${name(given[`${k}File`])}\n${l.join("\n")}`] : []; });
  $("lines").textContent = parts.join("\n\n"); $("lines").hidden = !parts.length;
  $("saved").textContent = !parts.length ? "Nothing changed yet. Take a change, or select a block to correct it." : store ? "Kept on this page. The plan itself changes only when you ask Claude to take these over." : "These are what-ifs. Copy them to take them over into the plan.";
  ($("copy") as HTMLButtonElement).disabled = ($("reset") as HTMLButtonElement).disabled = !parts.length;
  ($("undo") as HTMLButtonElement).disabled = !past.length;
}

function select(path: string | undefined, scroll = true): void {
  if (path && view === "rocks" && result.pert.steps.find((s) => s.step.path === path)?.slack) view = "all"; // it is not on the chain shown
  selected = path; draw();
  if (!scroll || !path) return;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.querySelector(`#canvas [data-path="${CSS.escape(path)}"], #canvas .step.sel`)?.scrollIntoView({ block: "center", inline: "nearest", behavior: calm ? "auto" : "smooth" });
}
document.addEventListener("click", (e) => {
  const at = (sel: string) => (e.target as HTMLElement).closest<HTMLElement>(sel);
  const lever = at("[data-lever]")?.dataset.lever, path = at("[data-path]")?.dataset.path, box = at("[data-step]")?.dataset.step, next = at("[data-view]")?.dataset.view;
  if (lever) { const id = lever; apply(() => ({ ...texts, sim: toggleLever(texts.sim, id, "Chosen on the interactive page") })); }
  else if (next) { view = next; draw(); }
  else if (box) { walking = false; select(result.pert.steps[+box].step.path, false); }
  else if (path) { walking = false; select(path, !at("#canvas")); }
});
document.addEventListener("change", (e) => {
  const field = e.target as HTMLInputElement, [head, id] = field.dataset.money?.split(" ") ?? [];
  if (!head) return;
  if (field.value === "" || !field.checkValidity()) return drawPrices(); // back to the figure that counts
  const value = field.valueAsNumber;
  apply(() => ({ ...texts, sim: setMoney(texts.sim, head === "funds" ? { head } : { head: head as "rate" | "buy", id }, value) }));
});
$("buy").onsubmit = (e) => {
  e.preventDefault();
  const value = (id: string) => ($(id) as HTMLInputElement).value, buy = { title: value("buy-title"), path: value("buy-step"), price: +value("buy-price"), pay: +value("buy-pay") };
  apply(() => ({ ...texts, sim: addBuy(texts.sim, buy) }));
  ($("buy-title") as HTMLInputElement).value = ($("buy-price") as HTMLInputElement).value = "";
};
watchForecast();
$("back").onclick = () => {
  const { steps, links } = result.pert, i = walking ? steps.findIndex((s) => s.step.path === selected) : -1;
  // Back along the chain that decides the finish; from a step beside it, to whatever it waited for last.
  const before = links.filter((l) => l.to === i).sort((a, b) => +b.critical - +a.critical || steps[b.from].finish + steps[b.from].wait - steps[a.from].finish - steps[a.from].wait)[0];
  const goal = steps.findIndex((_, k) => !links.some((l) => l.from === k));
  if (walking && !before) { walking = false; return select(undefined); }
  walking = true;
  if (view === "money") view = "all";
  select(steps[before ? before.from : goal].step.path);
};
$("undo").onclick = () => { const last = past.pop(); if (last) { apply(() => last, false); void store?.save(texts); } };
$("reset").onclick = () => { walking = false; selected = undefined; apply(() => original); };
$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText(`Please take over these changes:\n\n${$("lines").textContent}`); $("saved").textContent = "Copied. Paste it to Claude."; }
  catch { getSelection()?.selectAllChildren($("lines")); $("saved").textContent = "Select the lines below and copy them."; }
};

apply(() => original, false);
first = { ...result };
{
  const { sim } = parseSim(original.sim); // compare with the plan before any change was taken
  try { first = compute({ ...original, sim: [...sim.taken.keys()].reduce((text, id) => toggleLever(text, id, ""), original.sim) }); } catch { /* keep the plan as it was opened */ }
}
draw();

// On claude.ai the page keeps its state, so that Claude can read it. A saved copy of the file works without this.
type Doc = { get(): Promise<{ exists: boolean; data(): unknown }>; set(value: unknown): Promise<unknown> };
const claude = (globalThis as { claude?: { use(name: string): Promise<{ doc(path: string): Doc } | null> } }).claude;
void (async () => {
  const db = await claude?.use("db");
  if (!db) return;
  const doc = db.doc("work/state"), base = `${original.brief}\n${original.sim}`, found = await doc.get();
  const saved = found.exists ? found.data() as Texts & { base: string } : undefined;
  let queue: Promise<unknown> = Promise.resolve();
  store = { save: (t) => queue = queue.catch(() => {}).then(() => doc.set({ base, brief: t.brief, sim: t.sim, saved: fmt(dayNum(new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate())) })) };
  if (past.length) void store.save(texts);
  else if (saved?.base === base && (saved.brief !== texts.brief || saved.sim !== texts.sim)) { apply(() => ({ brief: saved.brief, sim: saved.sim }), false); past.push(original); }
  draw();
})().catch(() => {});
