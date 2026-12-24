// Edits to the text of a brief and its .sim file, one line at a time. Pure, so the page and the tests share it.
import { tokenize } from "./parse.ts";

export type Texts = { brief: string; sim: string };
export type Change = { effort?: number; crew?: number; lead?: number; after?: string[] };
type Place = { file: keyof Texts; line: number; lever?: string };

const lines = (text: string) => text.split(/\r?\n/);
const isStep = (raw: string, path: string) => tokenize(raw)[0] === `+${path}`;

export function takenIn(sim: string): string[] {
  return lines(sim).flatMap((raw) => { const t = tokenize(raw); return t[0] === "take" ? [t[1]] : []; });
}

/** Every line that states this step. The one that counts comes last. */
export function places(texts: Texts, path: string): Place[] {
  const out: Place[] = lines(texts.brief).flatMap((raw, line) => isStep(raw, path) ? [{ file: "brief" as const, line }] : []);
  let lever: string | undefined;
  const taken = takenIn(texts.sim), late: Place[] = [], idle: Place[] = [];
  lines(texts.sim).forEach((raw, line) => {
    const t = tokenize(raw);
    if (t[0] === "lever") lever = t[1];
    else if (isStep(raw, path)) (lever === undefined ? out : taken.includes(lever) ? late : idle).push({ file: "sim", line, lever });
  });
  return [...idle, ...out, ...late];
}

/** Change figures in one line and leave its texts and its comment alone. */
export function editLine(raw: string, change: Change): string {
  const parts = raw.match(/"[^"]*"?|[^"]+/g) ?? [], hash = parts.findIndex((p) => !p.startsWith('"') && /(^|\s)#(\s|$)/.test(p));
  let comment = "";
  if (hash >= 0) {
    const at = parts[hash].search(/(^|\s+)#(\s|$)/);
    comment = parts[hash].slice(at) + parts.slice(hash + 1).join("");
    parts.splice(hash, parts.length, parts[hash].slice(0, at));
  }
  const set = (pattern: RegExp, text: string) => {
    const i = parts.findIndex((p) => !p.startsWith('"') && pattern.test(p));
    if (i >= 0) parts[i] = parts[i].replace(pattern, (_, space: string) => text ? space + text : "");
    else if (text) parts.push(`${parts.at(-1)?.endsWith(" ") ? "" : " "}${text}`);
  };
  if (change.effort !== undefined) set(/(^|\s)~\S+/, `~${change.effort}h`);
  if (change.crew !== undefined) set(/(^|\s)crew:\S+/, change.crew > 1 ? `crew:${change.crew}` : "");
  if (change.lead !== undefined) set(/(^|\s)lead:\S+/, change.lead > 0 ? `lead:${change.lead}d` : "");
  if (change.after !== undefined) set(/(^|\s)after:\S+/, change.after.length ? `after:${change.after.join(",")}` : "");
  return parts.join("").trimEnd() + comment;
}

const replace = (texts: Texts, place: Place, make: (raw: string) => string[]): Texts => {
  const all = lines(texts[place.file]);
  all.splice(place.line, 1, ...make(all[place.line]));
  return { ...texts, [place.file]: all.join("\n") };
};

export function editStep(texts: Texts, path: string, change: Change): Texts {
  const place = places(texts, path).at(-1);
  if (!place) throw new Error(`no step +${path}`);
  return replace(texts, place, (raw) => [editLine(raw, change)]);
}

/** Put a new step directly before another one: it waits for what that step waited for. */
export function addBefore(texts: Texts, path: string, step: { title: string; effort: number; role: string; lead: number }): { texts: Texts; path: string } {
  const root = path.slice(0, path.lastIndexOf(".")), all = `${texts.brief}\n${texts.sim}`;
  let n = 1;
  while (lines(all).some((raw) => isStep(raw, `${root}.added${n}`))) n++;
  const name = `.added${n}`, title = step.title.replace(/["\r\n]/g, " ").trim();
  if (!title) throw new Error("the new step needs a name");
  const needs = (raw: string) => tokenize(raw).find((t) => t.startsWith("after:"))?.slice(6).split(",").filter(Boolean) ?? [];
  const spots = places(texts, path), counts = spots.at(-1);
  if (!counts) throw new Error(`no step +${path}`);
  // The brief always holds the new step, so it may only wait for steps that the brief has too. A lever can name others.
  const own = spots.find((p) => p.file === "brief") ?? counts;
  const known = new Set(lines(texts.brief).map((raw) => tokenize(raw)[0]));
  const before = needs(lines(texts[own.file])[own.line]).filter((n) => known.has(`+${n.startsWith(".") ? root : ""}${n}`));
  let next = texts;
  for (const spot of spots) next = replace(next, spot, (raw) => [editLine(raw, { after: [...needs(raw), name] })]); // same number of lines, so the places stay right
  const line = editLine(`+${root}${name} "${title}" ~${step.effort}h ?${step.role}`, { lead: step.lead, after: before });
  const home = places(next, path).find((p) => p.file === "brief");
  next = home ? replace(next, home, (raw) => [raw, line]) : { ...next, brief: `${next.brief.trimEnd()}\n${line}\n` };
  return { texts: next, path: root + name };
}

type Money = { head: "rate" | "buy"; id: string } | { head: "funds" };
const figureOf = (m: Money) => m.head === "funds" ? /^(\s*funds\s+)(\S+)/ : m.head === "rate" ? /^(\s*rate\s+\S+\s+)(\S+)/ : /^(\s*buy\s+\S+\s+\S+\s+)(\S+)/;

/** Lines above the first lever count for the whole route, so a new one goes there. */
function addLine(sim: string, line: string): string {
  const all = lines(sim.trimEnd()), first = all.findIndex((raw) => ["lever", "take"].includes(tokenize(raw)[0]));
  all.splice(first < 0 ? all.length : first, 0, line);
  return `${all.join("\n")}\n`;
}

/** Change an hourly rate, a price or the money available, in the line that counts. A missing rate or limit gets a line. */
export function setMoney(sim: string, what: Money, value: number): string {
  const all = lines(sim), taken = takenIn(sim);
  let lever: string | undefined, at = -1;
  all.forEach((raw, i) => {
    const t = tokenize(raw);
    if (t[0] === "lever") lever = t[1];
    else if (t[0] === what.head && (what.head === "funds" || t[1] === what.id) && (lever === undefined || taken.includes(lever))) at = i;
  });
  if (at < 0) {
    if (what.head === "buy") throw new Error(`no purchase ${what.id}`);
    return addLine(sim, `${what.head}${what.head === "rate" ? ` ${what.id}` : ""} ${value} assumed "Entered on the interactive page"`);
  }
  all[at] = all[at].replace(figureOf(what), (_, before: string) => before + value);
  return all.join("\n");
}

export function addBuy(sim: string, buy: { title: string; path: string; price: number; pay: number }): string {
  const title = buy.title.replace(/["\r\n]/g, " ").trim(), known = lines(sim).map((raw) => tokenize(raw));
  if (!title) throw new Error("the purchase needs a name");
  let n = 1;
  while (known.some((t) => t[0] === "buy" && t[1] === `ADDED${n}`)) n++;
  return addLine(sim, `buy ADDED${n} +${buy.path} ${buy.price}${buy.pay ? ` pay:${buy.pay}d` : ""} "${title}" assumed "Entered on the interactive page"`);
}

export function toggleLever(sim: string, id: string, source: string): string {
  if (!takenIn(sim).includes(id)) return `${sim.trimEnd()}\ntake ${id} source "${source}"\n`;
  return lines(sim).filter((raw) => { const t = tokenize(raw); return !(t[0] === "take" && t[1] === id); }).join("\n");
}

/** What differs, as lines to take over by hand or by an assistant. */
export function changedLines(before: string, after: string): string[] {
  const key = (raw: string) => tokenize(raw).slice(0, ["take", "rate", "buy"].includes(tokenize(raw)[0]) ? 2 : 1).join(" ");
  const old = lines(before), now = lines(after), left = new Map<string, number>(), right = new Map<string, number>();
  for (const l of old) left.set(l, (left.get(l) ?? 0) + 1);
  for (const l of now) right.set(l, (right.get(l) ?? 0) + 1);
  const gone = old.filter((l) => l.trim() && (right.get(l) ?? 0) < left.get(l)!), added = now.filter((l) => l.trim() && (left.get(l) ?? 0) < right.get(l)!);
  return [...added.flatMap((l) => { const i = gone.findIndex((g) => key(g) === key(l)); return [...(i >= 0 ? [`- ${gone.splice(i, 1)[0]}`] : []), `+ ${l}`]; }), ...gone.map((g) => `- ${g}`)];
}
