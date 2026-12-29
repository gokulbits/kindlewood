// Where the dog goes on the map: every spot can be reached, and the way never crosses a station.
import { describe, expect, it } from "vitest";
import { skills } from "../src/engine/content";
import { WORKS } from "../src/engine/works";
import { newGame } from "../src/engine/state";
import { REGULARS } from "../src/engine/regulars";
import { HUB, LOOKOUT, openings } from "../src/render/layout";
import { STRAY, haunt } from "../src/render/haunts";
import { wayTo } from "../src/render/paths";
import { unshelved } from "../src/render/shelf";
import { LOOKS } from "../src/render/body";
import type { Place } from "../src/render/companion";

/** The part of each station nobody could walk through, half its width and height. */
const SOLID: Record<string, [number, number]> = { tree: [84, 84], rock: [74, 62], pond: [134, 94], bench: [76, 36], forge: [72, 46], arena: [114, 114], field: [116, 82], meadow: [84, 54], hearth: [60, 44], cauldron: [56, 50] };
const WORK_SOLID: Record<string, [number, number]> = { lighthouse: [46, 34], greenhouse: [88, 50], watchtower: [40, 34], hall: [100, 52] };
const visitor = (i: number) => ({ x: HUB.x + Math.cos(-2.5 + i * 0.5) * 72, y: HUB.y + Math.sin(-2.5 + i * 0.5) * 52 });

function camp() {
  const s = newGame(1);
  for (const k of skills) if (k.requires) s.buildings[k.requires.building] = 1;
  for (const w of WORKS) s.works[w.id] = { stage: 3, given: {} };
  return s;
}

/** The first thing a walk goes through, if any. */
function blocked(from: { x: number; y: number }, way: { x: number; y: number }[]): string | null {
  let a = from;
  for (const b of way) {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4) || 1;
    for (let i = 0; i <= n; i++) {
      const x = a.x + ((b.x - a.x) * i) / n;
      const y = a.y + ((b.y - a.y) * i) / n;
      if (Math.hypot(x - HUB.x, y - HUB.y) < 40) return `fire at ${x | 0},${y | 0}`;
      if (Math.hypot((x - LOOKOUT.x) / 24, (y - LOOKOUT.y) / 12) < 1) return `lookout at ${x | 0},${y | 0}`;
      for (const w of WORKS) if (Math.hypot((x - w.x) / WORK_SOLID[w.id][0], (y - w.y) / WORK_SOLID[w.id][1]) < 1) return `${w.id} at ${x | 0},${y | 0}`;
      for (const { id, station: t } of skills) {
        const [w, h] = SOLID[t.kind] ?? [60, 50];
        if (Math.hypot((x - t.x) / w, (y - t.y) / h) < 1) return `${id} at ${x | 0},${y | 0}`;
      }
    }
    a = b;
  }
  return null;
}

describe("the dog's way about", () => {
  const s = camp();
  const open = openings(skills.map((k) => k.id), WORKS.map((w) => w.id));
  const spots: Place[] = [
    STRAY,
    haunt(s, null, true, 0, visitor),
    haunt(s, { why: "crew" }, false, 0, visitor),
    haunt(s, { why: "tasks" }, false, 0, visitor),
    haunt(s, { why: "elite" }, false, 0, visitor),
    haunt(s, { why: "crops" }, false, 0, visitor),
    ...[0, 1, 2, 3].map((slot) => haunt(s, { why: "order", slot }, false, 0, visitor)),
    ...WORKS.map((w) => haunt(s, { why: "pin", kind: "work", id: w.id }, false, 0, visitor)),
    ...skills.filter((k) => k.requires).map((k) => haunt(s, { why: "pin", kind: "building", id: k.requires!.building }, false, 0, visitor)),
    ...Array.from({ length: 40 }, (_, i) => haunt(s, null, false, i * 34, visitor)),
  ].filter((p, i, all) => all.findIndex((q) => q.x === p.x && q.y === p.y) === i);

  it("goes from anywhere to anywhere without walking through anything", () => {
    const bad: string[] = [];
    for (const a of spots)
      for (const b of spots) {
        if (a === b) continue;
        const hit = blocked(a, wayTo(open, a, b));
        if (hit) bad.push(`${a.key} to ${b.key}: ${hit}`);
      }
    expect(bad).toEqual([]);
  });

  it("keeps to the trails on a long walk", () => {
    const [from, to] = [haunt(s, { why: "crops" }, false, 0, visitor), haunt(s, { why: "pin", kind: "work", id: "hall" }, false, 0, visitor)];
    expect(wayTo(open, from, to).length).toBeGreaterThan(40);
  });

  it("sits by the fire's side of a station that isn't built yet", () => {
    const p = haunt(newGame(1), { why: "pin", kind: "building", id: "quarry" }, false, 0, visitor);
    expect(Math.hypot(p.x - HUB.x, p.y - HUB.y)).toBeCloseTo(150);
  });
});

describe("the regulars on the map", () => {
  it("all have a face of their own and something on the shelf", () => {
    expect(REGULARS.filter((r) => !LOOKS[`visitor_${r.id}`])).toEqual([]);
    expect(unshelved()).toEqual([]);
  });
});
