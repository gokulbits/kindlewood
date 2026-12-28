// The ways round camp, for anyone who goes where they like: the open trails joined up into one
// web, with a ring round the campfire and short cuts round whatever stands at the end of a trail.
import { HUB, TRAILS, walk } from "./layout";
import type { Spot } from "./layout";
import type { Pt } from "./body";

/** How close anyone walks to the flames. */
const RING = 56;
const STEP = 14;

/** Trails that carry on past a station, and the way round it from the last one. */
const ROUND: { to: string[]; pts: Spot[] }[] = [
  { to: ["herbalism"], pts: [[384, 312], [388, 372], [300, 382], [214, 352], [186, 282], [200, 226], [222, 214]] },
  { to: ["brewing"], pts: [[800, 296], [788, 236], [832, 188], [900, 184], [968, 226]] },
  { to: ["work:watchtower"], pts: [[600, 96], [668, 118], [728, 60], [752, -10], [772, -72]] },
  { to: ["work:hall"], pts: [[832, 596], [800, 650], [812, 706], [880, 726], [964, 700]] },
  { to: ["work:lighthouse"], pts: [[592, 704], [668, 738], [748, 776], [772, 830], [786, 880]] },
  { to: ["work:greenhouse"], pts: [[120, 514], [146, 580], [120, 636], [40, 660], [-10, 640]] },
];

interface Web {
  at: Pt[];
  next: number[][];
}

const gap = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

function weave(open: Set<string>): Web {
  const at: Pt[] = [];
  const next: number[][] = [];
  const put = (x: number, y: number) => {
    at.push({ x, y });
    next.push([]);
    return at.length - 1;
  };
  const tie = (a: number, b: number) => {
    next[a].push(b);
    next[b].push(a);
  };
  const ring = Array.from({ length: 24 }, (_, i) => put(HUB.x + Math.cos((i / 24) * Math.PI * 2) * RING, HUB.y + Math.sin((i / 24) * Math.PI * 2) * RING));
  ring.forEach((n, i) => tie(n, ring[(i + 1) % ring.length]));
  const lines = [
    // trodden grass is the porters' own; one of them carries a log across it
    ...TRAILS.filter((t) => t.worn > 0.5 && t.for.some((f) => open.has(f))).map((t) => t.pts),
    ...ROUND.filter((r) => r.to.some((f) => open.has(f))).map((r) => r.pts),
  ];
  for (const pts of lines) {
    let last = -1;
    for (const [x, y] of walk(pts, STEP)) {
      if (Math.hypot(x - HUB.x, y - HUB.y) < RING) continue;
      // where two trails share ground they share the web, too
      let here = at.findIndex((p) => Math.hypot(p.x - x, p.y - y) < STEP * 0.75);
      if (here < 0) here = put(x, y);
      if (last >= 0 && here !== last) tie(here, last);
      else if (last < 0) {
        const near = nearest(at, { x, y }, here);
        if (near >= 0 && gap(at[near], at[here]) < 40) tie(here, near);
      }
      last = here;
    }
  }
  return { at, next };
}

function nearest(at: Pt[], p: Pt, not = -1): number {
  let best = -1;
  let d = Infinity;
  at.forEach((q, i) => {
    const e = gap(p, q);
    if (i !== not && e < d) [best, d] = [i, e];
  });
  return best;
}

/** Whether a straight line between two places keeps clear of the fire. */
function clear(a: Pt, b: Pt): boolean {
  const l = gap(a, b) || 1;
  const k = Math.max(0, Math.min(1, ((HUB.x - a.x) * (b.x - a.x) + (HUB.y - a.y) * (b.y - a.y)) / (l * l)));
  return Math.hypot(a.x + (b.x - a.x) * k - HUB.x, a.y + (b.y - a.y) * k - HUB.y) > RING - 16;
}

let web: { key: string; web: Web } | null = null;

/** The way from one place to another, keeping to the trails. */
export function wayTo(open: Set<string>, from: Pt, to: Pt): Pt[] {
  const near = (p: Pt) => Math.hypot(p.x - HUB.x, p.y - HUB.y) < 150;
  if (clear(from, to) && (gap(from, to) < 70 || (near(from) && near(to)))) return [to];
  const key = [...open].sort().join();
  if (web?.key !== key) web = { key, web: weave(open) };
  const { at, next } = web.web;
  const start = nearest(at, from);
  const end = nearest(at, to);
  const far = at.map(() => Infinity);
  const back = at.map(() => -1);
  const left = new Set([start]);
  far[start] = 0;
  while (left.size) {
    let n = -1;
    for (const i of left) if (n < 0 || far[i] < far[n]) n = i;
    if (n === end) break;
    left.delete(n);
    for (const m of next[n]) {
      const d = far[n] + gap(at[n], at[m]);
      if (d < far[m]) {
        far[m] = d;
        back[m] = n;
        left.add(m);
      }
    }
  }
  const out: Pt[] = [];
  for (let n = end; n >= 0; n = back[n]) out.unshift(at[n]);
  // no way through: make for it over the grass
  if (far[end] === Infinity) return [to];
  return [...out, to];
}
