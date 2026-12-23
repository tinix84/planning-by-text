// Self-contained HTML report: conclusions first, then three views (people, projects, schedule) built from one tree-table.
import type { Diag } from "./parse.ts";
import { compactMonths, type Booking, type Model } from "./compile.ts";
import { dayNum, fmt, monthEnd, monthKey, monthLabel, monthStart } from "./dates.ts";
import { loadPct, loadRows, roleRows, treeRows } from "./views.ts";
import { reportScript, reportStyle } from "./report-assets.ts";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const hours = (x: number) => Math.round(x).toLocaleString("en-US");
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const GAP = 0.5; // hours; the same tolerance as the linter
const NO_ROLE = "(no role)";

/** 2027-01-01..2027-03-31 → "Jan–Mar 2027"; partial months keep their exact days. */
export function periodText(s: number, e: number): string {
  const a = monthKey(s), b = monthKey(e);
  if (s !== monthStart(a) || e !== monthEnd(b)) return s === e ? fmt(s) : `${fmt(s)} to ${fmt(e)}`;
  const [ya, ma] = monthLabel(a).split("-"), [yb, mb] = monthLabel(b).split("-");
  if (a === b) return `${MON[+ma - 1]} ${ya}`;
  return ya === yb ? `${MON[+ma - 1]}–${MON[+mb - 1]} ${ya}` : `${MON[+ma - 1]} ${ya}–${MON[+mb - 1]} ${yb}`;
}
const monthsText = (keys: number[]): string => compactMonths(keys.map(monthLabel)).split(", ").map((part) => {
  const [a, b = a] = part.split("..");
  const key = (l: string) => keys.find((k) => monthLabel(k) === l)!;
  return periodText(monthStart(key(a)), monthEnd(key(b)));
}).join(", ");

type Row = { key: string; parent?: string; label: string; sub?: string; cells: string; branch: boolean; depth: number; flag?: boolean; attrs?: string; search: string };

/** One row of any view. Rows form a tree through data-key and data-parent. */
function treeRow(r: Row): string {
  const name = r.branch
    ? `<button type="button" class="toggle" aria-expanded="false"><i aria-hidden="true"></i><span>${r.label}</span></button>`
    : `<span class="leaf">${r.label}</span>`;
  return `<tr class="d${Math.min(r.depth, 5)}" data-key="${esc(r.key)}"${r.parent ? ` data-parent="${esc(r.parent)}" hidden` : ""}${r.flag ? " data-flag" : ""} data-search="${esc(r.search.toLowerCase())}"${r.attrs ? " " + r.attrs : ""}><th scope="row">${name}${r.sub ? `<small>${r.sub}</small>` : ""}</th>${r.cells}</tr>`;
}

/** Year row above month row. `lead` holds the header cells left of the months. */
function monthHead(months: number[], lead: string[]): string {
  const years: [string, number][] = [];
  for (const m of months) {
    const y = monthLabel(m).slice(0, 4), last = years[years.length - 1];
    if (last?.[0] === y) last[1]++; else years.push([y, 1]);
  }
  return `<thead><tr>${lead.map((l) => `<th rowspan="2" scope="col"${/ h$/.test(l) ? " class=num" : ""}>${l}</th>`).join("")}${years.map(([y, n]) => `<th class="year" colspan="${n}">${y}</th>`).join("")}</tr>` +
    `<tr>${months.map((m) => `<th class="m" scope="col">${MON[+monthLabel(m).slice(5) - 1]}</th>`).join("")}</tr></thead>`;
}

const tools = (view: string, note: string) =>
  `<div class="tools"><button type="button" data-expand="${view}">Expand all</button><button type="button" data-collapse="${view}">Collapse all</button><p>${note}</p></div>`;

export function renderReport(model: Model, diags: Diag[], opts: { title?: string; generated?: string; assumptions?: string[] } = {}): string {
  const months = model.months;
  const nodeOf = (path: string) => model.nodes.get(path)!;
  const named = (path: string) => { const t = model.nodes.get(path)?.title; return t ? `${esc(t)} <code>+${esc(path)}</code>` : `<code>+${esc(path)}</code>`; };
  const roleName = (id: string) => id === NO_ROLE ? "No role stated" : model.roleTitles.has(id) ? `${esc(model.roleTitles.get(id)!)} <code>${esc(id)}</code>` : `<code>${esc(id)}</code>`;
  const roleText = (id: string) => id === NO_ROLE ? "no stated role" : model.roleTitles.get(id) ?? id;
  const personName = (id: string) => model.persons.get(id)?.name ?? id;
  const bookingsOf = new Map<string, Booking[]>();
  for (const b of model.bookings) bookingsOf.set(b.person, [...(bookingsOf.get(b.person) ?? []), b]);
  const bookingText = (b: Booking) => `${Math.round(b.pct * 1000) / 10}% · ${periodText(b.s, b.e)} · ${hours([...b.hours.values()].reduce((a, h) => a + h, 0))} h · ${b.status}`;

  type Part = { hours: number; status: Booking["status"] };
  const hourCells = (label: string, partsAt: (month: number) => Part[]) => months.map((k) => {
    const parts = partsAt(k).filter((p) => p.hours > 0);
    const by = (s?: Booking["status"]) => parts.reduce((sum, p) => sum + (!s || p.status === s ? p.hours : 0), 0);
    const total = by();
    const tip = `${label}, ${monthsText([k])}: ${hours(total)} h\n${hours(by("confirmed"))} h confirmed · ${hours(by("requested"))} h requested · ${hours(by("unspecified"))} h unspecified`;
    return `<td class="n${by("requested") ? " asked" : ""}" data-month="${monthLabel(k)}" data-hours="${total}"${total ? ` data-tip="${esc(tip)}"` : ""}>${total ? hours(total) : ""}</td>`;
  }).join("");

  // People: load per month, then projects, then booked paths.
  const people = loadRows(model);
  const over = people.map((r) => {
    const late = months.filter((_, i) => { const c = r.cells[i]; return !!c && c.hours > c.capHours + GAP; });
    const away = months.filter((_, i) => { const c = r.cells[i]; return !!c && c.hours > GAP && c.capHours === 0; });
    const peak = Math.max(0, ...r.cells.map((c) => c && c.capHours > 0 ? c.hours / c.capHours : 0));
    return { r, late, away, peak };
  }).filter((x) => x.late.length).sort((a, b) => b.away.length - a.away.length || b.peak - a.peak);
  const isOver = new Set(over.map((x) => x.r.person));
  const peopleRows = people.map((r) => {
    const cells = r.cells.map((c, i) => {
      const p = loadPct(c);
      if (p === undefined) return `<td class="n"></td>`;
      const tip = `${r.name}, ${monthsText([months[i]])}: ${hours(c!.hours)} h booked, ${hours(c!.capHours)} h available\n` +
        `${hours(c!.confirmed)} h confirmed · ${hours(c!.requested)} h requested · ${hours(c!.unspecified)} h unspecified\n` +
        c!.parts.filter((x) => x.hours > 0).map((x) => `+${x.path}: ${hours(x.hours)} h (${x.status})`).join("\n");
      const state = !isFinite(p) ? "away" : c!.hours > c!.capHours + GAP ? "over" : "load";
      return `<td class="n ${state}${c!.requested ? " asked" : ""}"${state === "load" ? ` style="--p:${Math.min(100, Math.round(p * 100))}%"` : ""} data-tip="${esc(tip)}">${isFinite(p) ? Math.round(p * 100) + "%" : "away"}</td>`;
    }).join("");
    const own = bookingsOf.get(r.person) ?? [];
    const roots = [...new Set(own.map((b) => nodeOf(b.path).root))].sort();
    const key = `person:${r.person}`;
    const rows = [treeRow({
      key, label: esc(r.name), branch: roots.length > 0, depth: 0, flag: isOver.has(r.person), cells,
      sub: `${r.role ? esc(roleText(r.role)) : "No role"} · ${Math.round(r.cap * 100)}% capacity${own.length ? "" : " · no bookings"}`,
      attrs: `data-load-person="${esc(r.person)}"`, search: `${r.name} @${r.person} ${r.role} ${roleText(r.role)}`,
    })];
    for (const root of roots) {
      const inRoot = own.filter((b) => nodeOf(b.path).root === root);
      const paths = [...new Set(inRoot.map((b) => b.path))].sort();
      const branch = paths.some((p) => p !== root), projectKey = `${key}/${root}`;
      rows.push(treeRow({
        key: projectKey, parent: key, label: named(root), branch, depth: 1,
        sub: branch ? undefined : inRoot.map(bookingText).map(esc).join("<br>"),
        cells: hourCells(`${r.name} on +${root}`, (k) => model.load.get(r.person)?.get(k)?.parts.filter((p) => nodeOf(p.path).root === root) ?? []),
        attrs: `data-person-project="${esc(root)}" data-owner="${esc(r.person)}"`, search: `+${root} ${nodeOf(root).title ?? ""}`,
      }));
      if (branch) for (const path of paths) {
        const kind = path === root ? "Not assigned to a task" : nodeOf(path).children.length ? "Rest of this section" : "";
        rows.push(treeRow({
          key: `${projectKey}/${path}`, parent: projectKey, branch: false, depth: 2,
          label: path === root ? "Rest of the project booking" : named(path),
          sub: [kind, ...inRoot.filter((b) => b.path === path).map((b) => esc(bookingText(b)))].filter(Boolean).join("<br>"),
          cells: hourCells(`${r.name} on +${path}`, (k) => model.load.get(r.person)?.get(k)?.parts.filter((p) => p.path === path) ?? []),
          attrs: `data-person-task="${esc(path)}" data-task-project="${esc(root)}" data-owner="${esc(r.person)}"`, search: `+${path} ${nodeOf(path).title ?? ""}`,
        }));
      }
    }
    return rows.join("");
  }).join("");

  // Projects: missing hours per role, then the people booked.
  const balance = roleRows(model);
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const missing = balance.map((r) => ({ ...r, total: sum(r.gap) })).filter((r) => r.total > 0).sort((a, b) => b.total - a.total);
  const missingHours = sum(missing.map((r) => r.total));
  const balanceCells = (name: string, demand: number[], supply: number[], gap: number[], oneRole = false) => {
    const need = sum(demand), booked = sum(supply), short = sum(gap);
    return `<td class="n total">${need ? hours(need) : ""}</td><td class="n total">${booked ? hours(booked) : ""}</td><td class="n total${short ? " short" : ""}">${short ? hours(short) : ""}</td>` +
      demand.map((d, i) => {
        if (d < GAP && supply[i] < GAP) return `<td class="n"></td>`;
        const tip = `${name}, ${monthsText([months[i]])}: ${hours(d)} h needed, ${hours(supply[i])} h booked` + (gap[i] ? `\n${hours(gap[i])} h missing${oneRole && gap[i] > d - supply[i] + GAP ? "; hours booked before the report date do not cover remaining work" : ""}` : "");
        const weight = gap[i] ? (gap[i] >= d * 0.1 ? "gap" : "gap small") : "fine";
        return `<td class="n ${weight}" data-need="${Math.round(d)}" data-booked="${Math.round(supply[i])}" data-tip="${esc(tip)}">${gap[i] ? "−" + hours(gap[i]) : "✓"}</td>`;
      }).join("");
  };
  const projectRows = [...model.roots].sort().map((root) => {
    const rows = balance.filter((r) => r.root === root);
    const add = (pick: (r: (typeof rows)[number]) => number[]) => months.map((_, i) => sum(rows.map((r) => pick(r)[i])));
    const gaps = add((r) => r.gap), key = `project:${root}`;
    const booked = [...bookingsOf].filter(([, bs]) => bs.some((b) => nodeOf(b.path).root === root)).map(([id]) => id).sort((a, b) => personName(a).localeCompare(personName(b)));
    const out = [treeRow({
      key, label: named(root), branch: rows.length + booked.length > 0, depth: 0, flag: sum(gaps) > 0,
      sub: booked.length ? `${plural(booked.length, "person", "people")} booked` : "Nobody is booked",
      cells: balanceCells(`+${root}`, add((r) => r.demand), add((r) => r.supply), gaps),
      attrs: `data-balance-project="${esc(root)}"`, search: `+${root} ${nodeOf(root).title ?? ""}`,
    })];
    for (const r of rows) out.push(treeRow({
      key: `${key}/role:${r.role}`, parent: key, label: roleName(r.role), branch: false, depth: 1, flag: sum(r.gap) > 0,
      cells: balanceCells(`${roleText(r.role)} on +${root}`, r.demand, r.supply, r.gap, true),
      attrs: `data-balance-role="${esc(r.role)}"`, search: `?${r.role} ${roleText(r.role)}`,
    }));
    for (const id of booked) {
      const parts = (k: number) => model.load.get(id)?.get(k)?.parts.filter((p) => nodeOf(p.path).root === root) ?? [];
      const total = sum(months.flatMap((k) => parts(k).map((p) => p.hours)));
      const bookings = bookingsOf.get(id)!.filter((b) => nodeOf(b.path).root === root);
      out.push(treeRow({
        key: `${key}/person:${id}`, parent: key, label: esc(personName(id)), branch: false, depth: 1,
        sub: bookings.map((b) => `${b.path === root ? "Whole project" : named(b.path)} · ${esc(bookingText(b))}`).join("<br>"),
        cells: `<td class="n total"></td><td class="n total">${hours(total)}</td><td class="n total"></td>` + hourCells(`${personName(id)} on +${root}`, parts),
        attrs: `data-project-person="${esc(id)}"`, search: `${personName(id)} @${id}`,
      }));
    }
    return out.join("");
  }).join("");

  // Work whose window has passed while hours remain (W110).
  const stranded = diags.filter((d) => d.code === "W110").flatMap((d) =>
    [...model.nodes.values()].filter((n) => n.decl && n.decl.file === d.loc?.file && n.decl.line === d.loc?.line));
  const late = new Set(stranded.map((n) => n.path));

  // Schedule: the work tree with a bar per time window.
  const rowOf = new Map(treeRows(model).map((t) => [t.path, t]));
  const begins = (path: string) => nodeOf(path).window?.s ?? Infinity;
  const inOrder = (paths: Iterable<string>): string[] => [...paths]
    .sort((a, b) => begins(a) - begins(b) || a.localeCompare(b)).flatMap((p) => [p, ...inOrder(nodeOf(p).children)]);
  const work = inOrder(model.roots).map((p) => rowOf.get(p)!);
  const windows = [...model.nodes.values()].flatMap((n) => n.window ? [n.window] : []);
  const from = Math.min(...windows.map((w) => w.s)), to = Math.max(...windows.map((w) => w.e));
  const span: number[] = [];
  if (windows.length) for (let day = monthStart(monthKey(from)); day <= to; day = monthEnd(monthKey(day)) + 1) span.push(monthKey(day));
  const x0 = span.length ? monthStart(span[0]) : 0, width = span.length ? monthEnd(span[span.length - 1]) + 1 - x0 : 1;
  const pct = (d: number) => Math.round((d / width) * 1e4) / 100;
  const today = /^\d{4}-\d{2}-\d{2}$/.test(opts.generated ?? "") ? dayNum(+opts.generated!.slice(0, 4), +opts.generated!.slice(5, 7), +opts.generated!.slice(8)) - x0 : -1;
  const showsToday = span.length > 0 && today >= 0 && today < width;
  const hasEstimate = (path: string): boolean => nodeOf(path).effort !== undefined || nodeOf(path).children.some(hasEstimate);
  const scheduleRows = work.map((t) => {
    const n = nodeOf(t.path), estimated = hasEstimate(t.path), branch = n.children.length > 0;
    const when = n.window ? periodText(n.window.s, n.window.e) : n.emptyWindow ? "No possible dates" : "No dates";
    const roles = n.roles.map((r) => roleText(r.role) + (r.share !== undefined ? ` ${Math.round(r.share * 100)}%` : "")).join(", ");
    const tip = [`+${t.path}: ${when}`, estimated ? `${hours(t.effort)} h estimated, ${hours(t.remaining)} h left` : "Not estimated", roles, n.after.length ? `starts after ${n.after.join(", ")}` : ""].filter(Boolean).join("\n");
    const bar = n.window ? `<div class="bar${branch ? " group" : late.has(t.path) ? " late" : ""}" style="left:${pct(n.window.s - x0)}%;width:${pct(n.window.e + 1 - n.window.s)}%" data-tip="${esc(tip)}"></div>` : "";
    const extra = [late.has(t.path) ? `<b class="short">Late: ${hours(t.remaining)} h left after its end date</b>` : "", branch ? "" : esc(roles), t.declared ? "" : "not declared as a task", n.after.length ? `after ${esc(n.after.join(", "))}` : "", t.profile ? `needs ${esc(model.profiles.get(t.profile)?.title ?? t.profile)}` : "", esc(n.tags.filter((x) => !n.parent || !nodeOf(n.parent).tags.includes(x)).map((x) => "#" + x).join(" "))].filter(Boolean);
    return treeRow({
      key: `work:${t.path}`, parent: n.parent ? `work:${n.parent}` : undefined, depth: t.depth, branch,
      label: t.title ? `${esc(t.title)} <code>+${esc(t.path)}</code>` : `<code>+${esc(t.path)}</code>`, sub: extra.join(" · "), flag: late.has(t.path) || !!n.emptyWindow || !n.window && estimated,
      cells: `<td class="when">${esc(when)}</td><td class="n total">${estimated ? hours(t.effort) : `<span class="none">Not estimated</span>`}</td><td class="n total">${estimated ? hours(t.remaining) : ""}</td>` +
        (span.length ? `<td class="lane" colspan="${span.length}">${bar}</td>` : ""),
      attrs: `data-tree-path="${esc(t.path)}"`, search: `+${t.path} ${t.title} ${t.roles} ${roles} ${t.tags} ${t.profile} ${when}`,
    });
  }).join("");

  // Conclusions.
  const errors = diags.filter((d) => d.level === "error");
  const others = diags.filter((d) => d.level === "warning" && !["W101", "W102", "W104", "W110"].includes(d.code));
  const parts: string[] = [];
  if (over.length) parts.push(`${plural(over.length, "person is", "people are")} overbooked`);
  if (missing.length) parts.push(`${hours(missingHours)} h of work ${Math.round(missingHours) === 1 ? "has" : "have"} no matching booking`);
  const lateHours = sum(stranded.map((n) => n.remaining));
  if (stranded.length) parts.push(`${hours(lateHours)} h of late work ${Math.round(lateHours) === 1 ? "has" : "have"} no dates left`);
  const verdict = parts.length ? parts.join(", ").replace(/, (?!.*, )/, ", and ") + "." : model.bookings.length || work.some((t) => t.effort) ? "Nobody is overbooked, and every hour of dated work has a matching booking." : "This plan has no bookings and no estimated work yet.";
  const finding = (html: string, detail: string, view?: string, key?: string) => view
    ? `<li><button type="button" data-goto="${view}" data-target="${esc(key!)}"><b>${html}</b><span>${detail}</span></button></li>`
    : `<li><div><b>${html}</b><span>${detail}</span></div></li>`;
  const list = (title: string, items: string[], empty: string) => {
    const [first, rest] = [items.slice(0, 5), items.slice(5)];
    return `<section class="find"><h2>${title}</h2>${items.length ? `<ul>${first.join("")}</ul>${rest.length ? `<details><summary>${rest.length} more</summary><ul>${rest.join("")}</ul></details>` : ""}` : `<p>${empty}</p>`}</section>`;
  };
  const place = (d: Diag) => d.loc ? `${esc(d.loc.file)}, line ${d.loc.line}` : "";
  const findings = [
    errors.length ? list(`${plural(errors.length, "error")} in the plan files`, errors.map((d) => finding(esc(d.msg), place(d))), "") : "",
    list("Overbooked people", over.map(({ r, late, away, peak }) => finding(esc(r.name),
      [late.length > away.length ? `Up to ${Math.round(peak * 100)}% of capacity in ${monthsText(late.filter((k) => !away.includes(k)))}` : "", away.length ? `booked while away in ${monthsText(away)}` : ""].filter(Boolean).join("; ").replace(/^b/, "B"), "people", `person:${r.person}`)), "Nobody is booked above their capacity."),
    list("Missing hours", missing.map((r) => finding(`${esc(roleText(r.role))}, ${esc(nodeOf(r.root).title ?? r.root)}`,
      `${hours(r.total)} h in ${monthsText(months.filter((_, i) => r.gap[i] > 0))}`, "projects", `project:${r.root}/role:${r.role}`)), "Every role has enough booked hours."),
    stranded.length ? list("Late work", stranded.map((n) => finding(esc(n.title ?? n.path), `${hours(n.remaining)} h left after it was due to end in ${n.window ? monthsText([monthKey(n.window.e)]) : "the past"}`, "schedule", `work:${n.path}`)), "") : "",
    others.length ? list("Also check", others.map((d) => finding(esc(d.msg), place(d))), "") : "",
  ].join("");
  const messages = diags.map((d) => `<tr class="${d.level}"><td><code>${d.code}</code> ${d.level}</td><td>${esc(d.msg)}</td><td>${place(d)}</td></tr>`).join("");
  const assumptions = opts.assumptions?.length
    ? `<details class="assumptions"><summary>Scenario assumptions — unverified (${opts.assumptions.length})</summary><ul>${opts.assumptions.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></details>` : "";

  const title = opts.title ?? "Resource plan";
  const tab = (id: string, label: string, on = false) => `<button type="button" role="tab" id="tab-${id}" aria-controls="view-${id}" aria-selected="${on}">${label}</button>`;
  const table = (id: string, head: string, rows: string, empty: string) => `<div class="scroll"><table class="grid" id="${id}">${head}<tbody>${rows || `<tr><td>${empty}</td></tr>`}</tbody></table></div>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>${reportStyle}</style></head><body>
<header><p>${esc(title)}${months.length ? ` · ${periodText(monthStart(months[0]), monthEnd(months[months.length - 1]))}` : ""}${opts.generated ? ` · as of ${esc(opts.generated)}` : ""}</p>
<h1>${verdict}</h1>
${errors.length ? `<p class="alert">Fix the ${plural(errors.length, "error")} first. Until then, the figures below may be incomplete.</p>` : ""}
${assumptions}</header>
<div class="finds">${findings}</div>
<main>
<div class="controls"><div role="tablist" aria-label="Views">${tab("people", "People", true)}${tab("projects", "Projects")}${tab("schedule", "Schedule")}</div>
<input id="q" type="search" placeholder="Find a person, project, task or role" aria-label="Find a person, project, task or role">
<label><input type="checkbox" id="problems"> Only problems</label></div>
<section role="tabpanel" id="view-people" aria-labelledby="tab-people">
${tools("people", `Share of each person's capacity that is booked. <span class="key over">Red</span> is above capacity. <span class="key away">Away</span> means booked with no capacity. A <span class="key asked">dashed line</span> marks hours that are requested but not confirmed.`)}
${table("people", monthHead(months, ["Person"]), peopleRows, "No people are declared.")}</section>
<section role="tabpanel" id="view-projects" aria-labelledby="tab-projects" hidden>
${tools("projects", `Hours missing per month, by role. <span class="key gap">Red</span> means at least a tenth of the month's need is missing; <span class="key gap small">pale red</span> is less. ✓ means enough hours are booked. Spare hours in one role do not cover another. A booking on a task counts for the role that the task needs, if the person has it. Requests and hours above a person's capacity count as booked; hours booked while someone has no capacity do not.`)}
${table("projects", monthHead(months, ["Project", "Needed h", "Booked h", "Missing h"]), projectRows, "No projects are declared.")}</section>
<section role="tabpanel" id="view-schedule" aria-labelledby="tab-schedule" hidden${showsToday ? ` class="dated" style="--now:${pct(today)}%"` : ""}>
${tools("schedule", "When each piece of work may happen. Hours are the estimate and what is left of it." + (showsToday ? ` The vertical line marks ${esc(opts.generated!)}.` : ""))}
${table("schedule", monthHead(span, ["Work", "Dates", "Estimate h", "Left h"]), scheduleRows, "No work is declared.")}</section>
<p id="empty" hidden>Nothing matches. <button type="button" id="clear">Clear the search</button></p>
<details class="messages"><summary>All ${plural(diags.length, "message")} from the plan check</summary><div class="scroll"><table>${messages || "<tr><td>No messages.</td></tr>"}</table></div></details>
</main>
<div id="tip" role="tooltip" hidden></div>
<script>${reportScript}</script></body></html>`;
}
