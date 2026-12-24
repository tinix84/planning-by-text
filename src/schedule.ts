// Dates for the steps of a route: backward from the deadline, or forward from the start. Pure.
import type { Step } from "./brief.ts";
import { isWorkday } from "./dates.ts";

const HOURS_PER_DAY = 8;

/** Whole working days of a step when its crew works together. `factor` stretches the effort in a simulation. */
export const workingDays = (step: Step, factor = 1): number =>
  Math.max(1, Math.ceil((step.effort ?? 0) * factor / (HOURS_PER_DAY * step.crew) - 1e-9));

export type Slot = { s: number; e: number; open: boolean }; // open: an unknown lead time makes the dates a latest limit only

const back = (day: number, workdays: number): number => {
  while (workdays > 0) if (isWorkday(--day)) workdays--;
  return day;
};

/** Latest dates that still meet the deadline. Steps last whole working days. */
export function scheduleBackward(steps: Step[], deadline: number): Map<string, Slot> {
  const followers = new Map<string, Step[]>(steps.map((s) => [s.path, []]));
  for (const s of steps) for (const n of s.needs) followers.get(n)!.push(s);
  const out = new Map<string, Slot>();
  const place = (step: Step): Slot => {
    const known = out.get(step.path);
    if (known) return known;
    const next = followers.get(step.path)!.map(place);
    const wait = typeof step.lead === "number" ? step.lead : 0;
    const e = !next.length ? deadline : step.sameDay ? Math.min(...next.map((n) => n.s)) : back(Math.min(...next.map((n) => n.s)), 1 + wait);
    const days = workingDays(step);
    const slot = { s: back(e, days - 1), e, open: step.lead === "?" || next.some((n) => n.open) };
    out.set(step.path, slot);
    return slot;
  };
  steps.forEach(place);
  return out;
}

/** A step on the day of the step that needs it takes no day of its own. */
export const stepDays = (step: Step, factor = 1): number => step.sameDay ? 0 : workingDays(step, factor);

export type Work = { days: number; wait: number };
export type Network = { steps: Step[]; needs: number[][]; roles: string[][]; order: number[] };

export function network(steps: Step[]): Network {
  const index = new Map(steps.map((s, i) => [s.path, i])), needs = steps.map((s) => s.needs.map((n) => index.get(n)!));
  // Days and number of steps from here to the outcome. The longest chain goes first, and a step always goes after its needs.
  const chain: { days: number; steps: number }[] = [];
  const longest = (i: number): { days: number; steps: number } => {
    if (chain[i]) return chain[i];
    const next = needs.flatMap((n, j) => n.includes(i) ? [longest(j)] : []);
    return chain[i] = {
      days: stepDays(steps[i]) + (steps[i].lead as number ?? 0) + Math.max(0, ...next.map((x) => x.days)),
      steps: 1 + Math.max(0, ...next.map((x) => x.steps)),
    };
  };
  steps.forEach((_, i) => longest(i));
  const order = steps.map((_, i) => i).sort((i, j) => chain[j].days - chain[i].days || chain[j].steps - chain[i].steps);
  return { steps, needs, roles: steps.map((s) => [...new Set(s.roles.map((r) => r.role))]), order };
}

/**
 * Forward schedule in working days from the start. Each role is one team, so two of its steps never overlap. Waiting
 * time does not keep the team busy. The step with the longest chain behind it is placed first; the others use the gaps,
 * so that a team never starts a long unimportant step just before an important one is ready. `cause` is the step that a
 * step had to wait for.
 */
export function schedule(net: Network, work: Work[]): { end: number; last: number; cause: number[]; from: number[] } {
  const ready: number[] = [], cause: number[] = [], starts: number[] = [], busy = new Map<string, { from: number; to: number; by: number }[]>();
  let end = 0, last = -1;
  for (const i of net.order) {
    let from = 0, why = -1;
    for (const p of net.needs[i]) if (why < 0 || ready[p] > from) { from = ready[p]; why = p; }
    const { days, wait } = work[i];
    for (let moved = days > 0; moved;) {
      moved = false;
      for (const r of net.roles[i]) for (const b of busy.get(r) ?? [])
        if (from < b.to && b.from < from + days) { from = b.to; why = b.by; moved = true; }
    }
    const done = from + days;
    ready[i] = done + wait;
    cause[i] = why;
    starts[i] = from;
    if (days > 0) for (const r of net.roles[i]) { const list = busy.get(r); if (list) list.push({ from, to: done, by: i }); else busy.set(r, [{ from, to: done, by: i }]); }
    if (done > end || last < 0) { end = done; last = i; }
  }
  return { end, last, cause, from: starts };
}

/** Dates at the estimates when work begins on `start` and every step is done as soon as its needs and its team allow. */
export function scheduleForward(steps: Step[], start: number): Map<string, Slot> {
  const unknown = steps.filter((s) => s.lead === "?");
  if (unknown.length) throw new Error(`Start dates need every lead time. Unknown after: ${unknown.map((s) => `+${s.path}`).join(", ")}`);
  const net = network(steps), work = steps.map((s): Work => ({ days: stepDays(s), wait: s.lead as number ?? 0 }));
  const { from } = schedule(net, work), calendar: number[] = [];
  const date = (i: number) => { for (let day = (calendar.at(-1) ?? start - 1) + 1; calendar.length <= i; day++) if (isWorkday(day)) calendar.push(day); return calendar[i]; };
  // A same-day step happens on the day of the step that needs it, which can be later than its own needs allow.
  const first = (i: number): number => {
    const next = steps[i].sameDay ? steps.flatMap((_, j) => net.needs[j].includes(i) ? [first(j)] : []) : [];
    return next.length ? Math.min(...next) : from[i];
  };
  return new Map(steps.map((s, i) => [s.path, { s: date(first(i)), e: date(first(i) + Math.max(1, work[i].days) - 1), open: false }]));
}
