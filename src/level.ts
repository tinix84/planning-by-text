// Leveling (ADR 0017): places remaining work inside the available slack and suggests lines. It never edits files.
//
// Tasks are placed one by one, by priority, then by the longest chain of work that follows. Each task keeps its
// dates if booked and free hours cover it month by month. Otherwise it gets the smallest change of dates that fits
// before the next task starts. A suggestion therefore never pushes another task.
import { capacityAt, creditedRoles, EPS, resolveRef, roleShares, type Model, type Node, type Person, type SourceFile } from "./compile.ts";
import { matchProfile } from "./competencies.ts";
import { fmt, isDateLike, isWorkday, monthEnd, monthKey, monthLabel, workdaysInMonth } from "./dates.ts";
import { tokenize, type Loc } from "./parse.ts";

export type Move = {
  path: string; at: Loc; from: { s: number; e: number }; to: { s: number; e: number };
  before: string; after: string;     // the declaring line, with only its dates changed
  gaps: string[];                    // next tasks whose waiting time gets shorter
};
export type NewBooking = { person: string; path: string; pct: number; s: number; e: number; task: string; role: string; line: string };
export type Unfit = { path: string; role: string; hours: number; s: number; e: number; limit: number };
export type Leveling = {
  moves: Move[]; bookings: NewBooking[]; unfit: Unfit[];
  skipped: { path: string; reason: string }[];
  overbooked: { person: string; months: string[] }[]; // these bookings stay above capacity until someone lowers them
};

type Task = {
  n: Node; prio: number; hours: number; needs: [string, number][]; fixed: boolean;
  s: number; e: number;              // the planned window, from the as-of date on
  limit: number;                     // the last day before the next task, or before the parent ends
  chain: number; days: number;       // fewest working days for the longest chain from here, and for this task
  next: Task[]; followed: boolean;   // work that waits for this task
};
/** Booked time of one person for one path and role, as a fraction of full time per day. */
type Source = { person: Person; path: string; role: string; left: Map<number, number> };
type Slice = { person: Person; path: string; role: string; pct: number; days: number[] };
/** Who can work on one role of a task: existing bookings first, then people with free hours. */
type Supply = { role: string; hours: number; booked: Source[]; helpers: { person: Person; path: Map<number, string | undefined> }[]; most: number };
type Placement = { slices: Slice[]; missing: Map<string, number>; undo: () => void };

const STEP = 0.05; // suggested bookings are multiples of 5%
const UNRANKED = 10; // after !1 to !9

const workdays = (s: number, e: number): number[] => {
  const out: number[] = [];
  for (let day = s; day <= e; day++) if (isWorkday(day)) out.push(day);
  return out;
};
const byMonth = (days: number[]): Map<number, number[]> => {
  const out = new Map<number, number[]>();
  for (const day of days) { const k = monthKey(day); if (!out.has(k)) out.set(k, []); out.get(k)!.push(day); }
  return out;
};
const above = (path: string): string[] => {
  const out: string[] = [];
  while (path.includes(".")) out.push(path = path.slice(0, path.lastIndexOf(".")));
  return out;
};

export function level(files: SourceFile[], model: Model, asOf: number): Leveling {
  const result: Leveling = { moves: [], bookings: [], unfit: [], skipped: [], overbooked: [] };
  const people = [...model.persons.values()].sort((a, b) => a.id.localeCompare(b.id));
  const lengths = new Map<number, number>();
  const hoursPerDay = (p: Person, k: number) => {
    if (!lengths.has(k)) lengths.set(k, workdaysInMonth(k));
    return ((p.loc ? model.calendars.get(p.loc)?.hpm : undefined) ?? 164) / lengths.get(k)!;
  };

  const tasks = collectTasks();
  const last = Math.max(asOf, ...[...tasks.values()].map((t) => t.limit));

  // What each person can give per day: `capacity` limits all work, `free` is not booked yet.
  const capacity = new Map<string, Map<number, number>>(), free = new Map<string, Map<number, number>>();
  const sources: Source[] = [];
  for (const p of people) readBookings(p);

  [...tasks.values()].sort((a, b) => a.prio - b.prio || b.chain - a.chain || a.e - b.e || a.n.path.localeCompare(b.n.path)).forEach(place);

  for (const p of people) {
    const months = [...model.load.get(p.id)!].filter(([k, c]) => monthEnd(k) >= asOf && c.hours > c.capHours + EPS).map(([k]) => monthLabel(k));
    if (months.length) result.overbooked.push({ person: p.id, months });
  }
  return result;

  function collectTasks(): Map<string, Task> {
    const out = new Map<string, Task>();
    const skip = (n: Node, reason: string) => result.skipped.push({ path: n.path, reason });
    for (const n of model.nodes.values()) {
      if (n.effort === undefined || n.remaining <= 0 || n.children.some((c) => model.nodes.get(c)!.total > 0)) continue;
      if (!n.window) { skip(n, n.emptyWindow ? "it has no possible dates" : "it has no dates"); continue; }
      if (!n.roles.length) { skip(n, "it names no role"); continue; }
      const progress = n.left !== undefined || n.done !== undefined, started = n.window.s < asOf;
      if (!progress && n.window.e < asOf) { skip(n, "its dates have passed and no progress is stated"); continue; }
      // Without stated progress, assume that the days before the as-of date went as planned.
      const all = workdays(n.window.s, n.window.e).length;
      const hours = progress || !started ? n.remaining : n.remaining * workdays(asOf, n.window.e).length / (all || 1);
      const fixed = (started && !progress) || model.bookings.some((b) => b.path === n.path && !b.ownDates);
      const prio = [n.path, ...above(n.path)].map((path) => model.nodes.get(path)!.prio).find((x) => x !== undefined) ?? UNRANKED;
      const needs = roleShares(n).filter(([, share]) => share > 0).map(([role, share]): [string, number] => [role, hours * share]);
      const days = Math.max(1, ...needs.map(([role, h]) => {
        const perDay = people.filter((p) => p.roles.includes(role)).reduce((sum, p) => sum + p.cap * hoursPerDay(p, monthKey(Math.max(n.window!.s, asOf))), 0);
        return perDay > 0 ? Math.ceil(h / perDay - 1e-9) : 1;
      }));
      out.set(n.path, { n, prio, hours, needs, fixed, s: Math.max(n.window.s, asOf), e: n.window.e, limit: 0, chain: 0, days, next: [], followed: false });
    }
    const nextStart = new Map<Task, number>();
    for (const n of model.nodes.values()) for (const ref of n.after) {
      const before = out.get(resolveRef(n.path, ref));
      if (!before || !n.window) continue;
      before.followed = true;
      nextStart.set(before, Math.min(nextStart.get(before) ?? Infinity, n.window.s));
      for (const t of out.values()) if (t.n === n || t.n.path.startsWith(n.path + ".")) before.next.push(t);
    }
    const done = new Set<Task>();
    const backward = (t: Task) => {
      if (done.has(t)) return;
      done.add(t);
      t.next.forEach(backward);
      const parentEnd = t.n.parent ? model.nodes.get(t.n.parent)!.window?.e : undefined;
      t.limit = t.fixed ? t.e : Math.max(t.e, Math.min(parentEnd ?? t.e, (nextStart.get(t) ?? Infinity) - 1));
      t.chain = t.days + Math.max(0, ...t.next.map((q) => q.chain));
      t.prio = Math.min(t.prio, ...t.next.map((q) => q.prio)); // urgent work also makes the work before it urgent
    };
    out.forEach(backward);
    return out;
  }

  function readBookings(p: Person): void {
    const cap = new Map<number, number>(), open = new Map<number, number>();
    capacity.set(p.id, cap); free.set(p.id, open);
    const own = model.bookings.filter((b) => b.person === p.id && b.e >= asOf), paths = [...new Set(own.map((b) => b.path))];
    const found = new Map<string, Map<number, number>>(paths.map((path) => [path, new Map()]));
    for (const day of workdays(asOf, last)) {
      const booked = new Map<string, number>();
      for (const b of own) if (b.s <= day && day <= b.e) booked.set(b.path, (booked.get(b.path) ?? 0) + b.pct);
      // Pins come out of the nearest booked pool, as in the load calculation.
      const inner = new Map<string, number>();
      let total = 0;
      for (const path of [...booked.keys()].sort((a, b) => b.split(".").length - a.split(".").length)) {
        const pct = booked.get(path)!, pinned = inner.get(path) ?? 0;
        found.get(path)!.set(day, Math.max(0, pct - pinned));
        const pool = above(path).find((q) => booked.has(q));
        if (pool) inner.set(pool, (inner.get(pool) ?? 0) + Math.max(pct, pinned));
        else total += Math.max(pct, pinned);
      }
      const c = capacityAt(p, day);
      cap.set(day, c); open.set(day, Math.max(0, c - total));
    }
    for (const [path, days] of found) for (const [role, share] of creditedRoles(p, model.nodes.get(path)!))
      sources.push({ person: p, path, role, left: new Map([...days].map(([day, x]) => [day, x * share])) });
  }

  /** Where extra hours for a task go: onto the person's pool if there is one, because a pin would only consume it. */
  function bookingPath(p: Person, n: Node, role: string, k: number): string | undefined {
    if (n.profile && model.profiles.has(n.profile)) {
      const match = matchProfile(model, p.id, n.profile);
      if (!match.active || match.checks.some((c) => c.status === "below")) return undefined;
    }
    const pools = above(n.path).filter((path) => model.bookings.some((b) => b.person === p.id && b.path === path && (b.hours.get(k) ?? 0) > 0));
    if (pools.length > 1) return undefined;
    if (pools.length === 1) return p.roles[0] === role ? pools[0] : undefined;
    const credited = creditedRoles(p, n);
    return credited.length === 1 && credited[0][0] === role ? n.path : undefined;
  }

  function suppliesFor(t: Task): Supply[] {
    const scope = [t.n.path, ...above(t.n.path)], days = workdays(t.s, t.limit), months = [...byMonth(days).keys()];
    return t.needs.map(([role, hours]) => {
      const booked = sources.filter((x) => x.role === role && scope.includes(x.path)).sort((a, b) => b.path.length - a.path.length);
      const total = (p: Person, m: Map<number, number>) => days.reduce((sum, day) => sum + (m.get(day) ?? 0) * hoursPerDay(p, monthKey(day)), 0);
      const helpers = people.filter((p) => p.roles.includes(role))
        .map((person) => ({ person, spare: total(person, free.get(person.id)!), path: new Map(months.map((k) => [k, bookingPath(person, t.n, role, k)])) }))
        .sort((a, b) => b.spare - a.spare || a.person.id.localeCompare(b.person.id));
      const most = booked.reduce((sum, x) => sum + total(x.person, x.left), 0) + helpers.reduce((sum, x) => sum + x.spare, 0);
      return { role, hours, booked, helpers, most };
    });
  }

  /** Spread a task evenly over [s, e] and take the hours from bookings first, then from free capacity. */
  function attempt(supplies: Supply[], s: number, e: number, stopWhenShort: boolean): Placement {
    const log: [Map<number, number>, number, number][] = [];
    const take = (m: Map<number, number>, day: number, x: number) => { const old = m.get(day) ?? 0; log.push([m, day, old]); m.set(day, Math.max(0, old - x)); };
    const placement: Placement = { slices: [], missing: new Map(), undo: () => { while (log.length) { const [m, day, old] = log.pop()!; m.set(day, old); } } };
    const days = workdays(s, e), months = byMonth(days);
    for (const { role, hours, booked, helpers } of supplies) {
      let missing = days.length ? 0 : hours;
      for (const [k, slots] of months) {
        let need = hours * slots.length / days.length;
        for (const x of booked) {
          const cap = capacity.get(x.person.id)!, f = hoursPerDay(x.person, k);
          const most = slots.map((day) => Math.min(x.left.get(day) ?? 0, cap.get(day)!)), sum = most.reduce((a, b) => a + b, 0) * f;
          if (sum <= 0 || need <= 0) continue;
          const part = Math.min(1, need / sum);
          slots.forEach((day, i) => { if (most[i] > 0) { take(x.left, day, most[i] * part); take(cap, day, most[i] * part); } });
          need -= sum * part;
        }
        for (const { person: p, path: paths } of helpers) {
          if (need <= EPS) break;
          const path = paths.get(k);
          if (!path) continue;
          const open = free.get(p.id)!, perPct = hoursPerDay(p, k) * slots.length;
          const spare = Math.floor(Math.min(...slots.map((day) => open.get(day)!)) / STEP + 1e-9);
          const steps = Math.min(spare, Math.ceil(need / perPct / STEP - 1e-9));
          if (steps <= 0) continue;
          for (const day of slots) { take(open, day, steps * STEP); take(capacity.get(p.id)!, day, steps * STEP); }
          placement.slices.push({ person: p, path, role, pct: steps * 5, days: slots });
          need -= steps * STEP * perPct;
        }
        if (need > EPS) missing += need;
        if (missing && stopWhenShort) { placement.missing.set(role, missing); return placement; }
      }
      if (missing) placement.missing.set(role, missing);
    }
    return placement;
  }

  /** Windows inside the slack, the smallest change first. Starts move to a Monday; ends to a Friday or a month's end. */
  function windows(t: Task): { s: number; e: number }[] {
    const s = t.s, starts = [s], ends: number[] = [];
    for (let day = s + 1; day <= t.limit; day++) if (new Date(day * 86_400_000).getUTCDay() === 1) starts.push(day);
    for (let day = s; day <= t.limit; day++) {
      // An earlier end would also pull later tasks forward, so only a task without followers may end earlier.
      if (day < t.e && t.followed) continue;
      if (day === t.e || day === t.limit || day === monthEnd(monthKey(day)) || new Date(day * 86_400_000).getUTCDay() === 5) ends.push(day);
    }
    const change = (w: { s: number; e: number }) => w.s - s + Math.abs(w.e - t.e);
    return starts.flatMap((a) => ends.filter((b) => workdays(a, b).length).map((b) => ({ s: a, e: b })))
      .sort((a, b) => change(a) - change(b) || a.e - b.e || a.s - b.s);
  }

  function place(t: Task): void {
    const s = t.s, planned = { s, e: t.e }, supplies = suppliesFor(t);
    let chosen = planned, placement = attempt(supplies, s, t.e, false);
    if (placement.missing.size && !t.fixed) {
      placement.undo();
      const possible = supplies.every((x) => x.most >= x.hours - EPS * byMonth(workdays(s, t.limit)).size);
      const found = possible && windows(t).find((w) => { const p = attempt(supplies, w.s, w.e, true); if (!p.missing.size) return placement = p; p.undo(); });
      if (found) chosen = found;
      else {
        // Nothing fits: keep the dates, unless no working day is left in them.
        if (!workdays(s, t.e).length) chosen = { s, e: t.limit };
        placement = attempt(supplies, chosen.s, chosen.e, false);
      }
    }
    for (const [role, hours] of placement.missing) result.unfit.push({ path: t.n.path, role, hours, ...chosen, limit: t.limit });
    if (chosen.s !== planned.s || chosen.e !== planned.e) result.moves.push(move(t, chosen));
    result.bookings.push(...lines(t.n.path, placement.slices));
  }

  function move(t: Task, chosen: { s: number; e: number }): Move {
    const at = t.n.decl!, from = t.n.window!;
    const to = { s: chosen.s === t.s ? from.s : chosen.s, e: chosen.e };
    const before = files.find((f) => f.path === at.file)!.text.split(/\r?\n/)[at.line - 1];
    const gaps = to.e > from.e ? t.next.map((q) => q.n.path) : [];
    return { path: t.n.path, at, from, to, before, after: withDates(before, `${fmt(to.s)}..${fmt(to.e)}`), gaps };
  }
}

/** Replace the date range of a task line, or add one after the path. Titles and comments stay as they are. */
function withDates(line: string, range: string): string {
  let pos = 0;
  for (const token of tokenize(line)) {
    const i = line.indexOf(token, pos);
    if (!token.startsWith('"') && isDateLike(token)) return line.slice(0, i) + range + line.slice(i + token.length);
    pos = i + token.length;
  }
  const end = line.indexOf(tokenize(line)[0]) + tokenize(line)[0].length;
  return `${line.slice(0, end)} ${range}${line.slice(end)}`;
}

/** Join months with the same share into one booking line. */
function lines(task: string, slices: Slice[]): NewBooking[] {
  const out: NewBooking[] = [];
  for (const x of [...slices].sort((a, b) => a.person.id.localeCompare(b.person.id) || a.role.localeCompare(b.role) || a.path.localeCompare(b.path) || a.days[0] - b.days[0])) {
    const s = x.days[0], e = x.days[x.days.length - 1], prev = out[out.length - 1];
    if (prev && prev.person === x.person.id && prev.path === x.path && prev.role === x.role && prev.pct === x.pct && !workdays(prev.e + 1, s - 1).length) prev.e = e;
    else out.push({ person: x.person.id, path: x.path, pct: x.pct, s, e, task, role: x.role, line: "" });
  }
  for (const b of out) b.line = `@${b.person} +${b.path} ${b.pct}% ${fmt(b.s)}..${fmt(b.e)} status:requested  # for +${task} ?${b.role}`;
  return out;
}

export function levelText(r: Leveling): string {
  const out: string[] = [];
  const section = (title: string, rows: string[]) => { if (rows.length) out.push(title, ...rows, ""); };
  section("Change these dates:", r.moves.flatMap((m) => [
    `${m.at.file}:${m.at.line}`, `- ${m.before.trim()}`, `+ ${m.after.trim()}`,
    ...m.gaps.map((path) => `  This uses time before +${path}. Check that it was not a waiting time, such as a delivery.`),
  ]));
  section("Request these bookings:", r.bookings.map((b) => b.line));
  section("Does not fit:", r.unfit.map((u) => `+${u.path} ?${u.role}: nobody is free for ${Math.max(1, Math.round(u.hours))} h in ${fmt(u.s)}..${fmt(u.e)}.${u.limit > u.e ? ` No other dates until ${fmt(u.limit)} fit all of its work.` : ""}`));
  section("Booked above capacity (lower or move a booking; hours above capacity were not used):", r.overbooked.map((o) => `@${o.person} in ${o.months.join(", ")}`));
  section("Left out:", r.skipped.map((x) => `+${x.path}: ${x.reason}`));
  if (!r.moves.length && !r.bookings.length && !r.unfit.length) out.push("All placed work fits its dates and bookings.", "");
  out.push("These are suggestions. No file was changed. No project end date and no other task moves.");
  return out.join("\n");
}
