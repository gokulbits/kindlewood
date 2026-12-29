// The lie of the land: where feet have worn the ground, which way the trails run, and where the
// forest still stands. Everything here is worked out from what's built, so a locked station's
// spot is just more forest, and the camp grows by clearing it.
import { rnd } from "./paint";
import { noise } from "./relief";

export type Spot = [number, number];

/** Feet, carts and work wear the ground bare round a station. All sizes in world units. */
interface Patch {
  x: number;
  y: number;
  rx: number;
  ry: number;
  /** 1 is swept bare in the middle; under half only flattens the grass */
  worn: number;
}

export interface Site {
  id: string;
  x: number;
  y: number;
  patches: Patch[];
  /** how far the forest has been cut back round it */
  cut: [number, number];
}

export interface Trail {
  /** walked once any of these is open; "a+b" needs both */
  for: string[];
  pts: Spot[];
  /** half as wide as it is bare */
  w: number;
  worn: number;
}

export const HUB = { x: 600, y: 440 };

const patch = (x: number, y: number, rx: number, ry: number, worn = 1): Patch => ({ x, y, rx, ry, worn });

/** Where the Lookout Post's feet stand, off the training yard's corner. */
export const LOOKOUT = { x: 405, y: 112 };

/** What each station wears away, measured from its middle. */
const SITES: Site[] = [
  { id: "forestry", x: 300, y: 260, cut: [156, 146], patches: [patch(0, 4, 122, 112), patch(112, 62, 58, 40), patch(-70, 86, 60, 36, 0.8)] },
  { id: "mining", x: 300, y: 640, cut: [178, 142], patches: [patch(0, 2, 118, 96), patch(-116, -4, 46, 66), patch(84, 62, 52, 38, 0.85)] },
  { id: "fishing", x: 600, y: 860, cut: [196, 158], patches: [patch(0, 0, 160, 118, 0.9), patch(-20, -120, 46, 34), patch(112, -104, 62, 34, 0.9)] },
  { id: "farming", x: -30, y: 520, cut: [216, 172], patches: [patch(0, 0, 164, 118), patch(168, -10, 48, 60, 0.9), patch(-60, 124, 90, 26, 0.75)] },
  { id: "herbalism", x: 0, y: 40, cut: [182, 144], patches: [patch(6, 2, 92, 62, 0.62), patch(74, -48, 52, 30, 0.85)] },
  { id: "joinery", x: 900, y: 260, cut: [186, 130], patches: [patch(0, 0, 124, 72), patch(-122, -6, 46, 58), patch(122, 4, 48, 42)] },
  { id: "smithing", x: 900, y: 640, cut: [182, 136], patches: [patch(-14, 4, 126, 82), patch(74, -20, 58, 52), patch(-60, 52, 60, 30, 0.9)] },
  { id: "cooking", x: 1200, y: 450, cut: [176, 132], patches: [patch(-28, 2, 84, 72), patch(54, 2, 62, 64), patch(-96, 14, 40, 34, 0.8)] },
  { id: "brewing", x: 1200, y: 40, cut: [180, 136], patches: [patch(0, 0, 92, 82), patch(-84, 36, 42, 34), patch(78, -24, 46, 58, 0.9)] },
  { id: "combat", x: 600, y: -20, cut: [172, 168], patches: [patch(0, 0, 142, 136)] },
  { id: "lookout", ...LOOKOUT, cut: [58, 44], patches: [patch(2, 3, 34, 17, 0.8)] },
  { id: "work:lighthouse", x: 870, y: 950, cut: [112, 120], patches: [patch(0, 6, 66, 34, 0.85)] },
  { id: "work:greenhouse", x: 30, y: 900, cut: [142, 100], patches: [patch(0, 30, 112, 48, 0.8)] },
  { id: "work:watchtower", x: 880, y: -110, cut: [108, 118], patches: [patch(0, 6, 62, 34, 0.85)] },
  { id: "work:hall", x: 1170, y: 880, cut: [160, 118], patches: [patch(0, 44, 122, 46, 0.9)] },
];

/** The fire's own ground, always there. */
const HEARTH_GROUND = [patch(HUB.x, HUB.y, 92, 76), patch(HUB.x + 6, HUB.y - 34, 70, 48, 0.75), patch(HUB.x - 70, HUB.y + 40, 62, 36, 0.7)];

// Trails share a trunk out of the fire and fork where people would. They were never surveyed.
export const TRAILS: Trail[] = [
  { for: ["forestry", "herbalism"], w: 13, worn: 1, pts: [[600, 440], [546, 402], [490, 376], [432, 352], [384, 312], [340, 288]] },
  { for: ["herbalism"], w: 9, worn: 0.9, pts: [[222, 214], [178, 168], [150, 116], [98, 82], [44, 58]] },
  { for: ["mining", "farming"], w: 13, worn: 1, pts: [[600, 440], [566, 492], [512, 528], [452, 542]] },
  { for: ["mining"], w: 11, worn: 1, pts: [[452, 542], [416, 566], [388, 598], [350, 622]] },
  { for: ["farming"], w: 10, worn: 0.95, pts: [[452, 542], [386, 528], [318, 498], [248, 490], [186, 510], [120, 514]] },
  { for: ["joinery", "brewing"], w: 12, worn: 1, pts: [[600, 440], [660, 410], [706, 366], [752, 334], [800, 296], [842, 276]] },
  { for: ["brewing"], w: 9, worn: 0.9, pts: [[968, 226], [1024, 190], [1052, 138], [1104, 98], [1160, 62]] },
  { for: ["smithing", "cooking"], w: 13, worn: 1, pts: [[600, 440], [656, 470], [704, 516], [768, 540]] },
  { for: ["smithing"], w: 11, worn: 1, pts: [[768, 540], [806, 562], [832, 596], [864, 622]] },
  { for: ["cooking"], w: 10, worn: 0.95, pts: [[768, 540], [842, 530], [920, 498], [1004, 494], [1074, 470], [1150, 456]] },
  { for: ["combat"], w: 11, worn: 0.95, pts: [[600, 440], [618, 374], [606, 304], [584, 236], [590, 168], [600, 96]] },
  { for: ["fishing"], w: 11, worn: 0.95, pts: [[600, 440], [586, 506], [600, 574], [614, 640], [592, 704], [582, 760]] },
  { for: ["work:lighthouse"], w: 8, worn: 0.75, pts: [[742, 846], [786, 880], [812, 930], [862, 962]] },
  { for: ["work:greenhouse"], w: 8, worn: 0.75, pts: [[-10, 640], [14, 706], [-4, 780], [26, 850], [30, 924]] },
  { for: ["work:watchtower"], w: 8, worn: 0.75, pts: [[724, -40], [772, -72], [820, -70], [874, -98]] },
  { for: ["work:hall"], w: 8, worn: 0.75, pts: [[964, 700], [1012, 764], [1070, 800], [1110, 868], [1164, 920]] },
  // where the porters cut across, the grass is only trodden down
  { for: ["forestry+joinery"], w: 8, worn: 0.42, pts: [[400, 270], [470, 306], [560, 290], [640, 262], [720, 268], [806, 278]] },
  { for: ["mining+smithing"], w: 8, worn: 0.42, pts: [[404, 636], [490, 600], [580, 622], [680, 596], [790, 634]] },
  { for: ["fishing+combat"], w: 8, worn: 0.42, pts: [[664, 742], [716, 660], [708, 560], [744, 470], [738, 380], [768, 290], [720, 200], [672, 124]] },
];

/** Things that need a bit of sky over them whatever's built: x, y, radius. */
const KEEP: [number, number, number][] = [
  [HUB.x, HUB.y, 176],
  [668, 312, 70],
  [495, 475, 52],
  [522, 586, 58],
];

/** Labels hang under each station; no crown should sit behind one. */
const LABELS: Record<string, [number, number]> = { forestry: [120, 60], mining: [98, 60], fishing: [130, 66], farming: [135, 62], herbalism: [122, 60], joinery: [90, 56], smithing: [90, 40], cooking: [102, 46], brewing: [108, 46], combat: [150, 66] };

/** The sites open now, with the pairs a shared trail waits for. */
export function openings(skills: string[], works: string[]): Set<string> {
  const out = new Set([...skills, ...works.map((w) => `work:${w}`)]);
  for (const t of TRAILS) for (const f of t.for) if (f.includes("+") && f.split("+").every((id) => out.has(id))) out.add(f);
  return out;
}

/** A trail's middle line, smoothed through its points, about every `step` units. */
export function walk(pts: Spot[], step = 8): Spot[] {
  const out: Spot[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b, c, d] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]];
    const n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const at = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      out.push([at(0), at(1)]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

const LINES = TRAILS.map((t) => ({ ...t, line: walk(t.pts, 12) }));

/** Where path lanterns stand: partway along each station's way home, a step off the right-hand side. */
export function lanternSpots(open: Set<string>): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (const t of LINES) {
    if (t.worn < 0.8 || !t.for.some((f) => open.has(f))) continue;
    for (const k of t.line.length > 26 ? [0.38, 0.8] : [0.6]) {
      const i = Math.min(t.line.length - 2, Math.floor(t.line.length * k));
      const [x, y] = t.line[i];
      const [nx, ny] = t.line[i + 1];
      const len = Math.hypot(nx - x, ny - y) || 1;
      out.push({ x: x - ((ny - y) / len) * (t.w + 15), y: y + ((nx - x) / len) * (t.w + 15) });
    }
  }
  return out;
}

// ---------- the forest ----------

export interface Plant {
  x: number;
  y: number;
  frame: string;
  sc: number;
  rot: number;
  /** comes down once any of these is open */
  site?: string[];
  /** colour it leans to, and how much light reaches it */
  tone: [number, number, number];
  /** how tall it stands, for light and shade */
  tall: number;
}

export const TREE_R = 86;

/** Something set down at a site that nothing should grow over. */
export interface Stood {
  x: number;
  y: number;
  r: number;
  site: string;
}

/** How far up the map a site's building reaches, for the ones that hide what's behind them. */
const tall = (id: string) => (id.startsWith("work:") ? 130 : id === "lookout" ? 104 : -Infinity);

/** The sites that would need a spot cleared, with `room` units round it; null if nothing may stand there at all. */
export function inTheWay(x: number, y: number, room: number, stood: Stood[]): string[] | null {
  for (const [kx, ky, r] of KEEP) if (Math.hypot(x - kx, y - ky) < r + room * 0.7) return null;
  const out: string[] = [];
  for (const o of stood)
    if (Math.hypot(x - o.x, y - o.y) < o.r + room) {
      if (o.site === "hub") return null;
      if (!out.includes(o.site)) out.push(o.site);
    }
  for (const s of SITES) {
    const [rx, ry] = s.cut;
    const e = Math.hypot((x - s.x) / rx, (y - s.y) / ry);
    const label = LABELS[s.id];
    if (out.includes(s.id)) continue;
    if ((e - 1) * Math.min(rx, ry) < room || (label && Math.abs(x - s.x) < label[1] + room && Math.abs(y - s.y - label[0]) < 16 + room)) out.push(s.id);
    // the works and the lookout stand tall, so they hide what's behind them
    else if (Math.abs(x - s.x) < rx * 0.6 + room && y < s.y && y > s.y - tall(s.id) - room) out.push(s.id);
  }
  for (const t of LINES) {
    const reach = t.w + 9 + room;
    for (const [px, py] of t.line)
      if (Math.abs(px - x) < reach && Math.hypot(px - x, py - y) < reach) {
        out.push(...t.for.filter((f) => !out.includes(f)));
        break;
      }
  }
  return out;
}

/** Which tree stands here: stands of one kind, not a mixed bag. */
function treeAt(x: number, y: number, q: number): string {
  const stand = noise(x * 0.0052 + 40, y * 0.0052 + 11);
  if (q < 0.018) return "canopy_maple";
  if (stand < 0.42) return q < 0.72 ? "canopy_wild_fir" : q < 0.88 ? "canopy_pine" : "canopy_birch";
  if (stand < 0.58) return q < 0.36 ? "canopy_wild_oak" : q < 0.6 ? "canopy_birch" : q < 0.82 ? "canopy_wild_fir" : "canopy_oak";
  return q < 0.66 ? "canopy_wild_oak" : q < 0.86 ? "canopy_oak" : "canopy_birch";
}

/**
 * Deep wood from just inside `inner`'s edge out to `outer`: big crowns only, one to a square of a
 * loose grid, which is enough where nothing is ever cleared.
 */
export function plantSurround(inner: { x0: number; y0: number; x1: number; y1: number }, outer: { x0: number; y0: number; x1: number; y1: number }): Plant[] {
  const r = rnd(19);
  const out: Plant[] = [];
  const cell = 72;
  const lap = 50;
  for (let gy = outer.y0; gy < outer.y1; gy += cell)
    for (let gx = outer.x0; gx < outer.x1; gx += cell) {
      const x = gx + r() * cell;
      const y = gy + r() * cell;
      const sc = 0.54 + r() * 0.3;
      const rot = r() * 6.283;
      const q = r();
      const m = 0.84 + r() * 0.22;
      if (x > inner.x0 + lap && x < inner.x1 - lap && y > inner.y0 + lap && y < inner.y1 - lap) continue;
      const frame = treeAt(x, y, q);
      const warm = (noise(x * 0.011 + 9, y * 0.011) - 0.5) * (frame.endsWith("fir") || frame.endsWith("pine") ? 0.2 : 0.4);
      out.push({ x, y, frame, sc, rot, tall: 1, tone: [m * (1.02 + warm), m * 0.97, m * (1 - warm * 0.5)] });
    }
  return out;
}

/**
 * Every plant in the wood, tallest last. Big old crowns go in first, smaller trees fit round them,
 * and shrubs and ferns fill in along the edges, the way a real wood closes up.
 */
export function plantForest(area: { x0: number; y0: number; x1: number; y1: number }, stood: Stood[]): Plant[] {
  const r = rnd(7);
  const out: Plant[] = [];
  const cell = 80;
  const grid = new Map<number, Plant[]>();
  const key = (x: number, y: number) => Math.floor(x / cell) * 4096 + Math.floor(y / cell);
  const w = area.x1 - area.x0;
  const h = area.y1 - area.y0;
  const crowded = (x: number, y: number, rad: number, gap: number) => {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const o of grid.get(key(x + i * cell, y + j * cell)) ?? []) if (Math.hypot(o.x - x, o.y - y) < (rad + o.sc * TREE_R) * gap) return true;
    return false;
  };
  const put = (n: number, size: () => number, gap: number, overhang: number, kind: (x: number, y: number) => string | null, tall: number) => {
    const low = tall < 0.5;
    for (let i = 0; i < n; i++) {
      const x = area.x0 + r() * w;
      const y = area.y0 + r() * h;
      const sc = size();
      const rot = r() * 6.283;
      const luck = r();
      const rad = sc * TREE_R;
      const frame = kind(x, y);
      if (!frame || crowded(x, y, rad, gap)) continue;
      // low plants keep to the forest's skirts
      if (low && luck > 0.1 && !crowded(x, y, rad + 26, 1)) continue;
      const site = inTheWay(x, y, rad * overhang, stood);
      if (!site) continue;
      // the middle of the camp has been thinned for firewood
      const near = Math.hypot(x - HUB.x, (y - HUB.y) * 1.2);
      if (near < 330 && luck > 0.3 + near / 700 && tall > 0.6) continue;
      const warm = (noise(x * 0.011 + 9, y * 0.011) - 0.5) * (frame.endsWith("fir") || frame.endsWith("pine") ? 0.2 : 0.4);
      const m = 0.84 + r() * 0.22;
      const p: Plant = { x, y, frame, sc, rot, tall, tone: [m * (1.02 + warm + (r() - 0.5) * 0.08), m * 0.97, m * (1 - warm * 0.5)] };
      if (site.length) p.site = site;
      out.push(p);
      const k = key(x, y);
      const list = grid.get(k);
      if (list) list.push(p);
      else grid.set(k, [p]);
    }
  };
  const tree = (x: number, y: number) => treeAt(x, y, r());
  const under = (x: number, y: number): string | null => {
    const q = r();
    const patchy = noise(x * 0.02 + 5, y * 0.02 + 70);
    if (patchy < 0.36) return null;
    return q < 0.4 ? "under_fern" : q < 0.72 ? "under_shrub" : q < 0.92 ? "under_bramble" : "under_bracken";
  };
  put(2600, () => 0.54 + r() * 0.24, 0.7, 0.6, tree, 1);
  put(4200, () => 0.3 + r() * 0.18, 0.66, 0.66, tree, 0.75);
  put(9000, () => 0.13 + r() * 0.12, 0.72, 0.4, under, 0.18);
  return out.sort((a, b) => a.tall - b.tall || a.y - b.y);
}

// ---------- wear ----------

/** Maps of the ground, a few units to a pixel: the shader works out the fine edges itself. */
export interface Wear {
  /** red: worn bare. green: shaded by the forest, 1 where two crowns overlap. blue: long meadow grass */
  a: Uint8Array;
  /** red: damp. green: soot and ash */
  b: Uint8Array;
  w: number;
  h: number;
}

export function wearMaps(area: { x0: number; y0: number; x1: number; y1: number }, k: number, open: Set<string>, forest: Plant[]): Wear {
  const w = Math.ceil((area.x1 - area.x0) * k);
  const h = Math.ceil((area.y1 - area.y0) * k);
  const bare = new Float32Array(w * h);
  const shade = new Float32Array(w * h);
  const lush = new Float32Array(w * h);
  const damp = new Float32Array(w * h);
  const soot = new Float32Array(w * h);
  /** Run over the pixels within rx, ry of a spot, giving each its distance as a share of them. */
  const over = (x: number, y: number, rx: number, ry: number, f: (i: number, e: number) => void) => {
    const x0 = Math.max(0, Math.floor((x - rx - area.x0) * k));
    const x1 = Math.min(w - 1, Math.ceil((x + rx - area.x0) * k));
    const y0 = Math.max(0, Math.floor((y - ry - area.y0) * k));
    const y1 = Math.min(h - 1, Math.ceil((y + ry - area.y0) * k));
    for (let py = y0; py <= y1; py++) {
      const v = ((py + 0.5) / k + area.y0 - y) / ry;
      for (let px = x0; px <= x1; px++) {
        const u = ((px + 0.5) / k + area.x0 - x) / rx;
        const e = u * u + v * v;
        if (e < 1) f(py * w + px, Math.sqrt(e));
      }
    }
  };
  // half worn at the patch's own edge, gone half as far out again
  const wear = (p: Patch, ox = 0, oy = 0) => over(p.x + ox, p.y + oy, p.rx * 1.5, p.ry * 1.5, (i, e) => (bare[i] = Math.max(bare[i], p.worn * Math.min(1, 1.5 - e * 1.5))));
  const spot = (map: Float32Array, x: number, y: number, rx: number, ry: number, a: number) => over(x, y, rx, ry, (i, e) => (map[i] = Math.max(map[i], a * (1 - e * e))));
  for (const p of HEARTH_GROUND) wear(p);
  for (const s of SITES) if (open.has(s.id)) for (const p of s.patches) wear(p, s.x, s.y);
  for (const t of LINES) {
    if (!t.for.some((f) => open.has(f))) continue;
    t.line.forEach(([x, y], i) => {
      // broader where people pass each other, and worn thin in places
      const n = noise(i * 0.31 + t.w * 3, t.pts[0][0] * 0.01 + 4);
      const reach = t.w * (1.5 + n * 0.9);
      // a path that's only trodden down fades into the grass and gives out here and there
      if (t.worn < 0.5) {
        over(x, y, reach * 2.4, reach * 2.4, (j, e) => (bare[j] = Math.max(bare[j], t.worn * (0.35 + n * 0.9) * (1 - e * e) ** 2)));
        return;
      }
      over(x, y, reach * 1.4, reach * 1.4, (j, e) => (bare[j] = Math.max(bare[j], t.worn * Math.min(1, (1 - e) * 1.75))));
    });
  }
  for (const p of forest) {
    const rad = p.sc * TREE_R;
    if (p.tall < 0.5) over(p.x, p.y, rad * 1.15, rad * 1.15, (i, e) => (shade[i] += (1 - e) * 0.4));
    else over(p.x, p.y, rad * 1.75, rad * 1.75, (i, e) => (shade[i] += (1 - e * e) * 0.5));
  }
  // damp round the pond, soot round the fires
  spot(soot, HUB.x, HUB.y, 62, 56, 1);
  if (open.has("fishing")) spot(damp, 600, 860, 230, 184, 1);
  if (open.has("smithing")) {
    spot(soot, 862, 640, 112, 88, 0.95);
    spot(soot, 826, 690, 70, 46, 0.7);
  }
  if (open.has("cooking")) spot(soot, 1170, 450, 70, 62, 0.8);
  if (open.has("brewing")) spot(soot, 1200, 40, 80, 72, 0.7);
  if (open.has("mining")) spot(damp, 300, 700, 90, 40, 0.4);
  if (open.has("herbalism")) spot(lush, 0, 40, 210, 172, 1.2);
  const pack = (...maps: Float32Array[]) => {
    const d = new Uint8Array(w * h * 4);
    maps.forEach((m, c) => {
      for (let i = 0; i < m.length; i++) d[i * 4 + c] = Math.min(1, m[i]) * 255;
    });
    return d;
  };
  return { a: pack(bare, shade.map((v) => v * 0.5), lush), b: pack(damp, soot), w, h };
}
