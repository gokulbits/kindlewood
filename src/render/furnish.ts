// Where the clutter goes (clutter.ts has what it looks like): each station's tools, stores and
// leavings, somewhere to sit by the fire, and the rocks and dead wood out among the trees.
import * as C from "./clutter";
import { HUB, inTheWay } from "./layout";
import type { Stood } from "./layout";
import { rnd } from "./paint";
import { prop } from "./props";
import type { Sculpt } from "./props";
import type { Area } from "./gpu/ground";

interface Thing {
  key: string;
  w: number;
  h: number;
  sculpt: Sculpt;
}

interface Placed {
  what: Thing;
  x: number;
  y: number;
  rot: number;
}

const thing = (key: string, w: number, h: number, sculpt: Sculpt): Thing => ({ key: `clutter|${key}`, w, h, sculpt });
const stump = (r: number, seed: number, old = 0.1) => thing(`stump${r}|${seed}`, 44, 44, C.stump(r, seed, old));
const barrel = (seed: number, fill?: "water" | "ale") => thing(`barrel${seed}${fill ?? ""}`, 26, 26, C.barrel(seed, fill));
const seat = (len: number, seed: number) => thing(`seat${len}|${seed}`, len + 12, 22, C.seat(len, seed));
const crate = (seed: number) => thing(`crate${seed}`, 32, 28, C.crate(seed));
const box = (name: string, colors: string[], size: number, shape: "round" | "fish" | "leaf" = "round") => thing(`box|${name}`, 32, 28, C.crate(name.length, { colors, size, shape }));
const barrow = (load: "ore" | "earth" | "wood", tint: string) => thing(`barrow|${load}`, 60, 32, C.barrow(load, tint, 4));
const tool = (kind: "spade" | "rake" | "fork") => thing(`tool|${kind}`, 46, 14, C.tool(kind, 3));
const rope = thing("rope", 22, 22, C.rope(2));
const hay = (seed: number) => thing(`hay${seed}`, 40, 26, C.hay(seed));
const blocks = (seed: number) => thing(`blocks${seed}`, 54, 36, C.blocks(seed));

const roots = box("roots", ["#c8762e", "#8a5a34", "#6f8a3c"], 2.7);
const apples = box("fruits", ["#a8382a", "#b8862e", "#7d8c34"], 2.5);
const catch_ = box("a catch", ["#8d9aa0", "#a08a4a", "#6f7f86"], 6.4, "fish");
const flasks = box("some flasks", ["#4d8a6a", "#7a5a8e", "#a57a34"], 2.3);
const herbs = box("herb", ["#4f7a3a", "#6c8a4a", "#7d6a9a"], 5, "leaf");

type Row = [what: Thing, x: number, y: number, rot?: number];

const CAMP: Record<string, Row[]> = {
  hub: [
    [seat(44, 3), HUB.x + 32, HUB.y + 72, -0.12],
    [seat(38, 8), HUB.x + 82, HUB.y - 2, 1.45],
    [stump(8, 21), HUB.x - 78, HUB.y - 14],
    [thing("bedroll", 48, 24, C.bedroll("#7a3f34")), HUB.x + 62, HUB.y - 86, 0.14],
    [crate(2), HUB.x + 118, HUB.y - 118, 0.1],
    [barrel(5), HUB.x + 116, HUB.y - 144],
    [tool("spade"), HUB.x - 122, HUB.y + 72, 0.5],
  ],
  forestry: [
    [thing("trunks", 130, 48, C.trunks(4)), 452, 192, 0.06],
    [stump(9, 4), 172, 284],
    [stump(11, 7), 238, 372],
    [stump(8, 9, 0.5), 268, 126],
    [stump(10, 13), 186, 214],
    [stump(7, 15, 0.6), 452, 236],
    [rope, 446, 300],
  ],
  joinery: [
    [thing("grindstone", 36, 30, C.grindstone), 1014, 322],
    [barrow("wood", "#8a6440"), 852, 172, 0.12],
    [barrel(9, "water"), 926, 176],
    [crate(6), 1052, 296, -0.14],
    [stump(9, 31), 786, 352],
  ],
  mining: [
    [barrow("ore", "#b9744a"), 414, 690, -0.35],
    [crate(4), 214, 722, 0.18],
    [barrel(3), 236, 552],
    [tool("spade"), 372, 738, -0.2],
    [thing("outcrop3", 72, 60, C.outcrop(3)), 178, 546],
  ],
  fishing: [
    [thing("net", 70, 46, C.net), 458, 762, -0.2],
    [catch_, 776, 772, 0.12],
    [barrel(7), 806, 790],
    [rope, 522, 742],
  ],
  farming: [
    [hay(3), 172, 438, 0.08],
    [hay(5), 208, 456, -0.2],
    [barrow("earth", "#4a3422"), 176, 566, 0.3],
    [thing("scarecrow", 54, 34, C.scarecrow), 62, 384, 0.08],
    [roots, 160, 412, -0.1],
    [tool("rake"), 118, 652, 0.16],
  ],
  herbalism: [
    [thing("skep2", 30, 30, C.skep(2)), -138, 6],
    [thing("skep3", 30, 30, C.skep(3)), -130, 42],
    [herbs, 128, -22, 0.12],
  ],
  smithing: [
    [thing("coal", 52, 42, C.coalHeap(3)), 782, 690],
    [thing("bars", 26, 24, C.bars("#8b8f94")), 1008, 676],
    [thing("bars2", 26, 24, C.bars("#a56d48")), 1034, 662, 0.3],
    [barrel(11, "water"), 1022, 604],
    [crate(8), 1034, 628, 0.06],
  ],
  cooking: [
    [barrel(13, "water"), 1212, 372],
    [roots, 1304, 424, 0.1],
    [apples, 1300, 458, -0.08],
    [barrel(15), 1300, 392],
    [seat(40, 12), 1140, 380, 0.1],
    [stump(9, 41), 1096, 516],
  ],
  brewing: [
    [barrel(17), 1290, 72],
    [barrel(18), 1266, 90],
    [barrel(19, "ale"), 1296, 100],
    [flasks, 1112, -10, -0.12],
    [barrel(20), 1140, -30],
  ],
  combat: [
    [seat(48, 17), 446, 34, 1.3],
    [seat(48, 18), 762, 40, -1.35],
    [barrel(23, "water"), 768, -84],
    [crate(12), 446, -80, 0.2],
  ],
  "work:hall": [[blocks(2), 1056, 962, 0.1], [barrel(25), 1290, 952], [crate(14), 1300, 924, 0.2]],
  "work:lighthouse": [[crate(16), 938, 974, 0.1], [rope, 912, 992], [blocks(5), 796, 984, -0.1]],
  "work:greenhouse": [[barrow("earth", "#4a3422"), 146, 944, 0.2], [herbs, -84, 956, 0.1], [tool("rake"), 96, 968]],
  "work:watchtower": [[blocks(4), 812, -92, 0.1], [barrel(27), 944, -88]],
};

/** Where all that is, so trees and boulders keep off it. */
export const STOOD: Stood[] = Object.entries(CAMP).flatMap(([site, rows]) => rows.map(([{ w, h }, x, y]) => ({ x, y, r: (w + h) * 0.24, site })));

/** Rocks and dead wood, which go when the ground they're on is cleared. */
function wilds(area: Area): (Placed & { site: string[] })[] {
  const r = rnd(2063);
  const out: (Placed & { site: string[] })[] = [];
  const put = (n: number, room: number, apart: number, make: (i: number) => Thing, turn: number) => {
    for (let i = 0; i < n; i++) {
      const x = area.x0 + r() * (area.x1 - area.x0);
      const y = area.y0 + r() * (area.y1 - area.y0);
      const rot = (r() - 0.5) * turn;
      const site = inTheWay(x, y, room, STOOD);
      if (!site || out.some((o) => Math.hypot(o.x - x, o.y - y) < apart)) continue;
      out.push({ what: make(i), x, y, rot, site });
    }
  };
  put(150, 22, 110, (i) => thing(`outcrop${i % 5}`, 72, 60, C.outcrop(i % 5)), 0.5);
  put(46, 34, 130, (i) => thing(`deadfall${i % 3}`, 130, 44, C.deadfall(i % 3)), 1.1);
  put(60, 14, 60, (i) => stump(8 + (i % 4), 50 + (i % 4), 0.8), 0.6);
  return out;
}

let wild: ReturnType<typeof wilds> | null = null;

/** Everything standing about that nobody's using just now. */
export function drawClutter(ctx: CanvasRenderingContext2D, area: Area, open: Set<string>): void {
  wild ??= wilds(area);
  const put = ({ key, w, h, sculpt }: Thing, x: number, y: number, rot: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    prop(ctx, key, w, h, 0, 0, sculpt);
    ctx.restore();
  };
  for (const o of wild) if (!o.site.some((id) => open.has(id))) put(o.what, o.x, o.y, o.rot);
  for (const [site, rows] of Object.entries(CAMP)) if (site === "hub" || open.has(site)) for (const [what, x, y, rot = 0] of rows) put(what, x, y, rot);
}
