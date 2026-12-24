// Draws the spread of time, hours and money. The report and the interactive page share it.
import type { Forecast, Three } from "./forecast.ts";

export type Drawn = { forecast: Forecast; days: string[]; deadline: string; unit: string };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const W = 380, H = 250, LEFT = 46, RIGHT = 10, TOP = 14, BOTTOM = 26;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const day = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
const whole = (x: number) => Math.round(x).toLocaleString("en-US");
const brief = (x: number) => Math.abs(x) >= 10000 ? `${Math.round(x / 1000)}k` : Math.abs(x) >= 1000 ? `${Math.round(x / 100) / 10}k` : whole(x);
const pct = (x: number) => `${Math.round(x * 100)}%`;

export const forecastStyle = `.fc{--mark:light-dark(#0d7680,#2a98a3);--goal:light-dark(#990f3d,#ff8fb0);display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:24px;margin:16px 0}
.fc figure{margin:0}.fc figcaption{font-weight:600;line-height:1.3}.fc svg{display:block;width:100%;height:auto;overflow:visible}.fc text{font-size:12px;fill:currentColor}.fc .tick{fill:var(--muted)}.fc .grid{stroke:var(--line)}
.fc .band{fill:var(--mark);opacity:.22}.fc .mid{fill:none;stroke:var(--mark);stroke-width:2;stroke-linejoin:round}.fc .dot{fill:var(--mark)}.fc .out{fill:none;stroke:var(--muted)}.fc .whisker{stroke:currentColor;stroke-width:1.5}.fc .goal{stroke:var(--goal);stroke-width:2;stroke-dasharray:5 4}
.fc .hit{fill:transparent}.fc .hit:hover{fill:currentColor;fill-opacity:.07}.fc output{display:block;min-height:3em;font-size:14px;line-height:1.5;color:var(--muted)}
`;

type Scale = { x: (v: number) => number; y: (v: number) => number };
function frame(title: string, note: string, x: { from: number; to: number; ticks: { at: number; text: string }[] }, y: { from?: number; to: number; text: (v: number) => string }, draw: (s: Scale) => string): string {
  const low = y.from ?? 0, span = Math.max(1e-9, y.to - low), raw = span / 4, power = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((f) => f * power).find((s) => s >= raw * 0.999)!;
  const s: Scale = { x: (v) => LEFT + (v - x.from) / Math.max(1, x.to - x.from) * (W - LEFT - RIGHT), y: (v) => H - BOTTOM - (v - low) / span * (H - TOP - BOTTOM) };
  let lines = "";
  for (let v = Math.ceil(low / step) * step; v <= y.to + step * 1e-6; v += step) lines += `<line class="grid" x1="${LEFT}" x2="${W - RIGHT}" y1="${s.y(v).toFixed(1)}" y2="${s.y(v).toFixed(1)}"/><text class="tick" x="${LEFT - 6}" y="${(s.y(v) + 4).toFixed(1)}" text-anchor="end">${esc(y.text(v))}</text>`;
  let last = -Infinity;
  for (const t of x.ticks) { const at = s.x(t.at); if (at - last < 34 || at > W - RIGHT - 8) continue; last = at; lines += `<text class="tick" x="${at.toFixed(1)}" y="${H - 8}">${esc(t.text)}</text>`; }
  return `<figure><figcaption>${esc(title)}</figcaption><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${title}. ${note}`)}">${lines}${draw(s)}</svg><output data-note="${esc(note)}">${esc(note)}</output></figure>`;
}

export function drawForecast({ forecast: f, days, deadline, unit }: Drawn): string {
  const money = (v: number) => `${unit ? `${unit} ` : ""}${whole(v)}`, at = (d: number) => days[Math.min(days.length - 1, Math.max(0, d))];
  const months = (from: number, to: number) => {
    const out: { at: number; text: string }[] = [];
    for (let d = from; d <= to; d++) if (d === from || at(d).slice(0, 7) !== at(d - 1).slice(0, 7)) out.push({ at: d, text: MONTHS[+at(d).slice(5, 7) - 1] });
    // A first month that has only a few days left would push the next label away.
    return out.length > 1 && out[1].at - out[0].at < (to - from) / 10 ? out.slice(1) : out.length > 1 ? out : [from, Math.round((from + to) / 2)].map((d) => ({ at: d, text: day(at(d)).slice(0, -5) }));
  };
  const hit = (x: number, width: number, text: string) => `<rect class="hit" x="${x.toFixed(1)}" y="${TOP}" width="${Math.max(1, width).toFixed(1)}" height="${H - TOP - BOTTOM}" data-tip="${esc(text)}"/>`;
  const three = (v: Three, show: (v: number) => string) => `P10 ${show(v[0])}, P50 ${show(v[1])}, P90 ${show(v[2])}`;
  const due = days.findLastIndex((d) => d <= deadline), first = f.finish[0].day, end = f.finish.at(-1)!.day;
  const from = Math.max(0, Math.min(first, due) - 2), to = Math.max(end, due) + 2;
  const upright = (s: Scale) => `<line class="goal" x1="${s.x(due)}" x2="${s.x(due)}" y1="${TOP}" y2="${H - BOTTOM}"/>`;
  const charts: string[] = [];

  charts.push(frame("Chance to be finished by a date", `Dashed: needed by ${day(deadline)}, reached in ${pct(f.onTime)} of the runs.`, { from, to, ticks: months(from, to) }, { to: 1, text: pct }, (s) => {
    let d = `M${s.x(from)} ${s.y(0)}`;
    for (const p of f.finish) d += `H${s.x(p.day).toFixed(1)}V${s.y(p.share).toFixed(1)}`;
    const marks = ([0.1, 0.5, 0.9] as const).map((share, i) => {
      const x = s.x(f.end[i]), gap = s.x(due) - x, left = x > W - 130 || gap > 0 && gap < 80 && x > LEFT + 75; // clear of the edge and of the needed date
      return `<circle class="dot" cx="${x.toFixed(1)}" cy="${s.y(share)}" r="4.5"/><text x="${(x + (left ? -9 : 9)).toFixed(1)}" y="${s.y(share) + (left ? -6 : 14)}"${left ? ' text-anchor="end"' : ""}>P${share * 100} ${day(at(f.end[i])).slice(0, -5)}</text>`;
    }).join("");
    let k = 0, hits = "";
    for (let x = from; x <= to; x++) { while (k < f.finish.length && f.finish[k].day <= x) k++; hits += hit(s.x(x - 0.5), s.x(1) - s.x(0), `${day(at(x))}: finished in ${pct(k ? f.finish[k - 1].share : 0)} of the runs`); }
    return `${upright(s)}<path class="mid" d="${d}H${s.x(to)}"/>${marks}${hits}`;
  }));

  const total = (title: string, key: "hours" | "money", show: (v: number) => string, start: number, line?: number) => {
    const last = f.weeks.at(-1)!.day, zero: Three = [start, start, start], points = [{ day: 0, v: zero }, ...f.weeks.map((w) => ({ day: w.day, v: w[key] }))];
    const note = `Total at the end: ${three(f[key], show)}.${line === undefined ? "" : ` Dashed: ${show(line)} available.`}`;
    charts.push(frame(title, note, { from: 0, to: last, ticks: months(0, last) }, { from: Math.min(0, start), to: Math.max(f[key][2], line ?? 0, 1) * 1.05, text: brief }, (s) => {
      const path = (i: number, list = points) => list.map((p) => `${s.x(p.day).toFixed(1)} ${s.y(p.v[i]).toFixed(1)}`).join("L");
      const available = line === undefined ? "" : `<line class="goal" x1="${LEFT}" x2="${W - RIGHT}" y1="${s.y(line)}" y2="${s.y(line)}"/>`;
      return `<path class="band" d="M${path(0)}L${path(2, [...points].reverse())}Z"/><path class="mid" d="M${path(1)}"/>${available}`
        + f.weeks.map((w) => hit(s.x(Math.max(0, w.day - 4.5)), s.x(5) - s.x(0), `Up to ${day(at(w.day))}: ${three(w[key], show)}`)).join("");
    }));
  };
  total("Hours worked so far", "hours", (v) => `${whole(v)} h`, 0);
  if (f.priced) {
    total("Money spent so far", "money", money, 0, f.funds);
    const n = f.months.length;
    charts.push(frame("Money spent per month", "Bar: P50. Line: P10 to P90. The P90 values of the months do not add up to the P90 of the total.",
      { from: 0, to: n, ticks: f.months.map((m, i) => ({ at: i + 0.15, text: MONTHS[+m.label.slice(5) - 1] })) }, { from: Math.min(0, ...f.months.map((m) => m.money[0])), to: Math.max(1, ...f.months.map((m) => m.money[2])) * 1.05, text: brief },
      (s) => f.months.map((m, i) => {
        const x = s.x(i + 0.15), w = s.x(0.7) - s.x(0), mid = x + w / 2, y = Math.min(s.y(m.money[1]), s.y(0));
        return `<rect class="dot" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.abs(s.y(0) - s.y(m.money[1])).toFixed(1)}" rx="2"/><line class="whisker" x1="${mid}" x2="${mid}" y1="${s.y(m.money[0])}" y2="${s.y(m.money[2])}"/>${hit(s.x(i), s.x(1) - s.x(0), `${MONTHS[+m.label.slice(5) - 1]} ${m.label.slice(0, 4)}: ${three(m.money, money)}`)}`;
      }).join("")));
    const goal = f.funds ?? f.fundsNeeded, values = [...f.dots.map((d) => d.money), goal], low = Math.min(...values), high = Math.max(...values), room = (high - low) * 0.05 || 1;
    charts.push(frame("Date and money together", f.both === undefined ? `Each dot is one run. No limit is stated, so the line is at ${money(goal)}, which is enough in the agreed share of runs.` : `Each dot is one run. ${pct(f.both)} of all runs meet both ${day(deadline)} and ${money(goal)}: the filled dots.`,
      { from, to, ticks: months(from, to) }, { from: low - room, to: high + room, text: brief }, (s) => `${f.dots.map((d) => `<circle class="${d.day <= due && d.money <= goal ? "dot" : "out"}" cx="${s.x(d.day).toFixed(1)}" cy="${s.y(d.money).toFixed(1)}" r="2.5" data-tip="${esc(`One run: ${day(at(d.day))}, ${money(d.money)}`)}"/>`).join("")}${upright(s)}<line class="goal" x1="${LEFT}" x2="${W - RIGHT}" y1="${s.y(goal)}" y2="${s.y(goal)}"/>`));
  }
  const cells = (v: Three) => v.map((x) => `<td>${whole(x)}</td>`).join("");
  return `<div class="fc">${charts.join("\n")}</div>
<details><summary>The curves as a table</summary><div class="scroll"><table><thead><tr><th>Up to</th><th>Hours P10</th><th>P50</th><th>P90</th>${f.priced ? "<th>Money P10</th><th>P50</th><th>P90</th>" : ""}</tr></thead><tbody>${f.weeks.map((w) => `<tr><th>${at(w.day)}</th>${cells(w.hours)}${f.priced ? cells(w.money) : ""}</tr>`).join("")}</tbody></table></div></details>`;
}

/** Shows the figures under the pointer below each chart. It stands alone, because the report carries it as text. */
export function watchForecast(): void {
  document.addEventListener("pointerover", (e) => {
    const target = e.target as Element, tip = target.closest?.("[data-tip]"), figure = target.closest?.(".fc figure");
    document.querySelectorAll<HTMLElement>(".fc output").forEach((o) => { o.textContent = tip && figure?.contains(o) ? tip.getAttribute("data-tip") : o.dataset.note!; });
  });
}
