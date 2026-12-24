// Hour-level check: can one qualified person and the equipment be there together? Pure.
// The plan works in days and percentages; a .slots file adds clock times for the few events that need them.
import { readTexts } from "./brief.ts";
import { fmt, parsePoint } from "./dates.ts";
import { tokenize, type Diag } from "./parse.ts";

type Span = { day: number; from: number; to: number };
type Booked = Span & { what: string; status: "requested" | "confirmed"; need?: string };
type Resource = { id: string; title: string; roles: string[]; hours: Span[]; partial: Set<number>; booked: Booked[] };
type Need = Span & { id: string; title: string; role?: string; things: string[] };
export type Slots = { resources: Map<string, Resource>; needs: Need[]; diagnostics: Diag[] };
export type Fit = { id: string; state: "free" | "conflict" | "unknown" | "requested" | "confirmed"; detail: string };
export type NeedCheck = { need: Need; fits: Fit[]; verdict: "available" | "conflict" | "unknown"; alternatives: string[] };

const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const span = (s: { from: number; to: number }) => `${clock(s.from)}-${clock(s.to)}`;
function parseSpan(date: string | undefined, times: string | undefined): Span {
  const m = times?.match(/^(\d\d):(\d\d)-(\d\d):(\d\d)$/);
  if (!date || !/^\d{4}-\d\d-\d\d$/.test(date) || !m) throw new Error("needs a date and times such as 2027-08-31 09:00-11:00");
  const [h1, m1, h2, m2] = m.slice(1).map(Number), from = h1 * 60 + m1, to = h2 * 60 + m2;
  if (m1 > 59 || m2 > 59 || to > 1440 || from >= to) throw new Error(`impossible times: ${times}`);
  return { day: parsePoint(date)[0], from, to };
}

export function parseSlots(text: string, file = "slots"): Slots {
  const out: Slots = { resources: new Map(), needs: [], diagnostics: [] };
  text.split(/\r?\n/).forEach((raw, i) => {
    const toks = tokenize(raw);
    if (!toks.length) return;
    const at = { file, line: i + 1 };
    try {
      const { title, words } = readTexts(toks);
      const [head, id, ...rest] = words;
      const tag = (k: string) => { const i = rest.findIndex((w) => w.startsWith(`${k}:`)); return i < 0 ? undefined : rest.splice(i, 1)[0].slice(k.length + 1); };
      if (!["person", "resource", "hours", "booked", "need"].includes(head) || !id) throw new Error("start with person, resource, hours, booked or need, then a name");
      if (head === "person" || head === "resource") {
        if (head === "person" !== id.startsWith("@")) throw new Error("people start with @, equipment does not");
        if (out.resources.has(id)) throw new Error(`${id} is declared twice`);
        const roles = tag("role")?.split(",") ?? [];
        if (rest.length) throw new Error(`unexpected: ${rest.join(" ")}`);
        out.resources.set(id, { id, title: title || id, roles, hours: [], partial: new Set(), booked: [] });
        return;
      }
      if (head === "need") {
        if (out.needs.some((n) => n.id === id)) throw new Error(`need ${id} is declared twice`);
        const role = tag("role"), [date, times, ...things] = rest;
        if (role?.includes(",")) throw new Error("a need takes one role; write one need per person");
        for (const t of things) if (!out.resources.has(t)) throw new Error(`unknown resource ${t} (declare it above)`);
        if (!role && !things.length) throw new Error("need asks for a role:, equipment or both");
        out.needs.push({ id, title: title || id, role, things, ...parseSpan(date, times) });
        return;
      }
      const r = out.resources.get(id);
      if (!r) throw new Error(`unknown resource ${id} (declare it above)`);
      const status = tag("status"), need = tag("for"), [date, times, ...extra] = rest;
      if (extra.length) throw new Error(`unexpected: ${extra.join(" ")}`);
      if (head === "hours") {
        if (/^\d{4}-\d\d$/.test(date ?? "") && /^\d+(\.\d+)?%$/.test(times ?? "")) r.partial.add(Math.floor(parsePoint(date)[0])); // monthly share: no clock times
        else r.hours.push(parseSpan(date, times));
      } else {
        if (status !== "requested" && status !== "confirmed") throw new Error("booked needs status:requested or status:confirmed");
        r.booked.push({ ...parseSpan(date, times), what: title || need || "other work", status, need });
      }
    } catch (e) { out.diagnostics.push({ level: "error", code: "E001", msg: `${(e as Error).message}  ⟶  ${raw.trim()}`, loc: at }); }
  });
  for (const r of out.resources.values()) for (const b of r.booked) if (b.need && !out.needs.some((n) => n.id === b.need))
    out.diagnostics.push({ level: "error", code: "E003", msg: `${r.id} is booked for unknown need ${b.need}` });
  return out;
}

function fit(r: Resource, n: Need, at: Span): Fit {
  const open = r.hours.filter((h) => h.day === at.day);
  if (!open.length) {
    const month = parsePoint(fmt(at.day).slice(0, 7))[0];
    return { id: r.id, state: "unknown", detail: r.partial.has(month) ? `only a monthly share is known; confirm the hours on ${fmt(at.day)}` : `no calendar for ${fmt(at.day)}; confirm the hours` };
  }
  if (!open.some((h) => h.from <= at.from && at.to <= h.to)) return { id: r.id, state: "conflict", detail: `there only ${open.map(span).join(", ")}` };
  const clash = r.booked.filter((b) => b.need !== n.id && b.day === at.day && b.from < at.to && at.from < b.to);
  if (clash.length) return { id: r.id, state: "conflict", detail: clash.map((b) => `${span(b)} ${b.what} (${b.status})`).join("; ") };
  const mine = r.booked.filter((b) => b.need === n.id && b.day === at.day && b.from <= at.from && at.to <= b.to);
  if (mine.some((b) => b.status === "confirmed")) return { id: r.id, state: "confirmed", detail: "booked and confirmed" };
  if (mine.length) return { id: r.id, state: "requested", detail: "requested; the line manager has not confirmed" };
  return { id: r.id, state: "free", detail: "not booked for this yet" };
}

const works = (f: Fit) => f.state !== "conflict" && f.state !== "unknown";

export function checkSlots(s: Slots): NeedCheck[] {
  return s.needs.map((need) => {
    const people = need.role ? [...s.resources.values()].filter((r) => r.id.startsWith("@") && r.roles.includes(need.role!)) : [];
    const things = need.things.map((t) => s.resources.get(t)!);
    const judge = (at: Span) => {
      const crew = people.map((p) => fit(p, need, at)), kit = things.map((t) => fit(t, need, at));
      const crewOk = !need.role || crew.some(works), all = [...crew, ...kit];
      const blocked = kit.some((f) => f.state === "conflict") || (!!need.role && crew.every((f) => f.state === "conflict"));
      return { all, verdict: crewOk && kit.every(works) ? "available" as const : blocked ? "conflict" as const : "unknown" as const };
    };
    const { all, verdict } = judge(need);
    if (need.role && !people.length) all.unshift({ id: `role:${need.role}`, state: "conflict", detail: "nobody listed has this role" });
    const alternatives: string[] = [];
    if (verdict === "conflict") for (let from = 0, length = need.to - need.from; from + length <= 1440; from += 15) {
      const at = { day: need.day, from, to: from + length };
      if (from === need.from || judge(at).verdict !== "available") continue;
      alternatives.push(span(at));
      from += length - 15; // list separate slots, not every quarter-hour shift
    }
    return { need, fits: all, verdict, alternatives };
  });
}
