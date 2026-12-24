// The network (PERT) view of a route: dates, slack and critical path at the estimates, and a top-down layout. Pure.
import type { Step } from "./brief.ts";
import { schedule, type Network, type Work } from "./schedule.ts";

export type PertStep = {
  step: Step; start: number; finish: number; latest: number; slack: number; wait: number; // working days from the start; finish is the last day of work
  best: number; likely: number; worst: number; expected: number; // work and waiting time together
  share: number; // of the simulated runs in which this step decides the date
};
export type Link = { from: number; to: number; critical: boolean; team: boolean }; // team: same team, not a need
export type Pert = { steps: PertStep[]; links: Link[] };

/** Slack is measured against the finish at the estimates, and respects that each team does one step at a time. */
export function pert(net: Network, work: Work[], ranges: { best: number; worst: number }[], shares: Map<string, number>): Pert {
  const run = schedule(net, work), n = net.steps.length, all = [...Array(n).keys()];
  const followers = all.map((i) => all.filter((j) => net.needs[j].includes(i)));
  // A same-day step happens on the day of the step that needs it.
  const from = (i: number): number => net.steps[i].sameDay && followers[i].length ? Math.min(...followers[i].map(from)) : run.from[i];
  const starts = all.map(from), rank = new Map(net.order.map((i, k) => [i, k]));
  const latest: number[] = [];
  const sorted = [...all].sort((a, b) => run.from[a] - run.from[b] || rank.get(a)! - rank.get(b)!);
  const mates = (i: number) => work[i].days ? all.filter((j) => j !== i && work[j].days > 0 && run.from[j] >= run.from[i] + work[i].days && net.roles[j].some((r) => net.roles[i].includes(r))) : [];
  for (const i of sorted.reverse())
    latest[i] = Math.min(run.end, ...followers[i].map((j) => latest[j] - work[i].wait), ...mates(i).map((j) => latest[j])) - work[i].days;
  const steps = all.map((i): PertStep => {
    const likely = work[i].days + work[i].wait, { best, worst } = ranges[i];
    return {
      step: net.steps[i], start: starts[i], finish: starts[i] + Math.max(1, work[i].days) - 1, latest: latest[i], slack: latest[i] - starts[i], wait: work[i].wait,
      best, likely, worst, expected: (best + 4 * likely + worst) / 6, share: shares.get(net.steps[i].path) ?? 0,
    };
  });
  const critical = (i: number, j: number, gap: number) => steps[i].slack === 0 && steps[j].slack === 0 && starts[i] + work[i].days + gap === starts[j];
  const links: Link[] = all.flatMap((j) => net.needs[j].map((i) => ({ from: i, to: j, critical: critical(i, j, work[i].wait), team: false })));
  for (const i of all) for (const j of mates(i)) if (critical(i, j, 0) && !net.needs[j].includes(i)) links.push({ from: i, to: j, critical: true, team: true });
  return { steps, links };
}

export const BOX = { width: 196, height: 92 };
const GAP = 16, LANE = 14, ROW = BOX.height + 52;
export type Layout = { width: number; height: number; boxes: { x: number; y: number }[]; paths: { link: Link; d: string }[] };

/** Rows by the longest chain from the start, few crossings, and room for links that pass a row. */
export function layout({ steps, links }: Pert): Layout {
  type Cell = { row: number; box?: number; size: number; up: Cell[]; down: Cell[]; x: number };
  const depth: number[] = [];
  const row = (i: number): number => depth[i] ??= Math.max(-1, ...links.filter((l) => l.to === i).map((l) => row(l.from))) + 1;
  const cells = steps.map((_, i): Cell => ({ row: row(i), box: i, size: BOX.width, up: [], down: [], x: 0 }));
  const rows: Cell[][] = Array.from({ length: Math.max(...depth) + 1 }, () => []);
  for (const c of cells) rows[c.row].push(c);
  const join = (a: Cell, b: Cell) => { a.down.push(b); b.up.push(a); };
  const chains = links.map((link) => {
    const chain = [cells[link.from]];
    for (let r = depth[link.from] + 1; r < depth[link.to]; r++) {
      const lane: Cell = { row: r, size: LANE, up: [], down: [], x: 0 };
      rows[r].push(lane); join(chain.at(-1)!, lane); chain.push(lane);
    }
    join(chain.at(-1)!, cells[link.to]); chain.push(cells[link.to]);
    return { link, chain };
  });

  const mean = (cs: Cell[], value: (c: Cell) => number, none: number) => cs.length ? cs.reduce((s, c) => s + value(c), 0) / cs.length : none;
  const place = () => rows.map((r) => new Map(r.map((c, i) => [c, i])));
  const crossings = () => {
    const at = place();
    return rows.slice(1).reduce((sum, r, k) => {
      const ends = r.flatMap((c) => c.up.map((u) => [at[k].get(u)!, at[k + 1].get(c)!]));
      return sum + ends.reduce((s, [a, b], i) => s + ends.slice(i + 1).filter(([c, d]) => (a - c) * (b - d) < 0).length, 0);
    }, 0);
  };
  let best = rows.map((r) => [...r]), fewest = crossings();
  for (let sweep = 0; sweep < 24 && fewest; sweep++) {
    const down = sweep % 2 === 0;
    for (const r of down ? rows : [...rows].reverse()) {
      const at = place(), own = new Map(r.map((c, i) => [c, i]));
      const key = new Map(r.map((c) => [c, mean(down ? c.up : c.down, (o) => at[o.row].get(o)! / Math.max(1, rows[o.row].length - 1), own.get(c)! / Math.max(1, r.length - 1))]));
      r.sort((a, b) => key.get(a)! - key.get(b)! || own.get(a)! - own.get(b)!);
    }
    const count = crossings();
    if (count < fewest) { fewest = count; best = rows.map((r) => [...r]); }
  }

  const apart = (a: Cell, b: Cell) => (a.size + b.size) / 2 + GAP;
  const settle = (r: Cell[], want: number[]) => {
    const left = [...want], right = [...want];
    for (let i = 1; i < r.length; i++) left[i] = Math.max(left[i], left[i - 1] + apart(r[i - 1], r[i]));
    for (let i = r.length - 2; i >= 0; i--) right[i] = Math.min(right[i], right[i + 1] - apart(r[i], r[i + 1]));
    r.forEach((c, i) => { c.x = (left[i] + right[i]) / 2; });
  };
  for (const r of best) settle(r, r.map(() => 0));
  for (let k = 0; k < 30; k++) for (const r of k % 2 ? [...best].reverse() : best) settle(r, r.map((c) => mean(k % 2 ? c.down : c.up, (o) => o.x, c.x)));

  const min = Math.min(...best.flat().map((c) => c.x - c.size / 2)), max = Math.max(...best.flat().map((c) => c.x + c.size / 2));
  const x = (c: Cell) => Math.round(c.x - min) + 2, y = (c: Cell) => c.row * ROW + 2;
  const paths = chains.map(({ link, chain }) => {
    let d = `M${x(chain[0])} ${y(chain[0]) + BOX.height}`;
    for (let i = 1; i < chain.length; i++) {
      const a = chain[i - 1], b = chain[i], from = y(a) + BOX.height, to = y(b) - (b.box === undefined ? 0 : 5), mid = (from + to) / 2;
      d += `C${x(a)} ${mid} ${x(b)} ${mid} ${x(b)} ${to}`;
      if (b.box === undefined) d += `V${y(b) + BOX.height}`;
    }
    return { link, d };
  });
  return { width: Math.ceil(max - min) + 4, height: rows.length * ROW - 48, boxes: cells.map((c) => ({ x: x(c) - BOX.width / 2, y: y(c) })), paths };
}
