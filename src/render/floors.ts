// The ground of each fighting ring, sculpted (see relief.ts). Runs on a background thread, so
// nothing here may touch the page. Positions are from the ring's centre.
import { rnd } from "./paint";
import { Relief, bark, clamp, cloth, endgrain, fbm, metal, noise, plain, rgb, stone, wood } from "./relief";
import type { Rgb, Skin } from "./relief";

export type ArenaTheme = "briar" | "barrows" | "cinder" | "frost" | "starfall" | "spire" | "deepwild" | "yard";
/** In zone order; the last is the camp's own ring, when nobody's out fighting. */
export const THEMES: ArenaTheme[] = ["briar", "barrows", "cinder", "frost", "starfall", "spire", "deepwild", "yard"];

export const FLOOR_RES = 2;
/** How far past the ring the floor fades out. */
export const FLOOR_PAD = 34;

type Rng = () => number;
type Line = [number, number][];

/** Where the glowing parts are, worked out apart from the picture so the page can light them live. */
export interface FloorPlan {
  lines: Line[];
  points: [number, number, number][];
}

const seedOf = (theme: ArenaTheme) => 7919 * (THEMES.indexOf(theme) + 2);

export function planFloor(theme: ArenaTheme, R: number): FloorPlan {
  const r = rnd(seedOf(theme) + 1);
  const plan: FloorPlan = { lines: [], points: [] };
  if (theme === "cinder")
    for (let i = 0; i < 15; i++) {
      let [x, y] = inDisc(r, R * 0.95);
      let a = r() * 6.283;
      const line: Line = [[x, y]];
      plan.lines.push(line);
      for (let k = 0; k < 5 + r() * 6; k++) {
        a += (r() - 0.5) * 1.3;
        const l = 4 + r() * 7;
        // rock breaks in jags, not in straight runs
        for (const q of [0.35, 0.7]) {
          const off = (r() - 0.5) * l * 0.5;
          line.push([x + Math.cos(a) * l * q - Math.sin(a) * off, y + Math.sin(a) * l * q + Math.cos(a) * off]);
        }
        x += Math.cos(a) * l;
        y += Math.sin(a) * l;
        line.push([x, y]);
        if (r() < 0.3) plan.lines.push([[x, y], [x + Math.cos(a + 1.2) * 4, y + Math.sin(a + 1.2) * 4], [x + Math.cos(a + 0.9) * 8, y + Math.sin(a + 0.9) * 8]]);
      }
    }
  if (theme === "starfall")
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283 + r() * 0.6;
      const d = R * (0.6 + r() * 0.32);
      plan.points.push([Math.cos(a) * d, Math.sin(a) * d, r()]);
    }
  if (theme === "spire") {
    for (const d of [52, 58]) plan.lines.push(Array.from({ length: 73 }, (_, i) => [Math.cos((i / 72) * 6.283) * d, Math.sin((i / 72) * 6.283) * d]));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283;
      const at = (u: number, v: number): [number, number] => [Math.cos(a) * (55 + u) - Math.sin(a) * v, Math.sin(a) * (55 + u) + Math.cos(a) * v];
      plan.lines.push([at(-2, -3), at(2, 0), at(-2, 3)], [at(2, -2), at(-1, i % 2 ? 1 : -1)]);
    }
  }
  return plan;
}

/** A random point in the disc. */
function inDisc(r: Rng, R: number, from = 0): [number, number] {
  const a = r() * Math.PI * 2;
  const d = Math.sqrt(from * from + (1 - from * from) * r()) * R;
  return [Math.cos(a) * d, Math.sin(a) * d];
}

const step = (a: number, b: number, v: number) => {
  const k = clamp((v - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};

/** How close each spot is to any of these lines, up to `reach`, looked up on a grid. */
function near(lines: Line[], span: number, reach: number): (x: number, y: number) => number {
  const K = 2;
  const n = Math.ceil(span * 2 * K);
  const grid = new Float32Array(n * n).fill(reach);
  const e = Math.ceil(reach * K);
  for (const l of lines)
    for (let i = 1; i < l.length; i++) {
      const [ax, ay] = l[i - 1];
      const dx = l[i][0] - ax;
      const dy = l[i][1] - ay;
      const len = Math.hypot(dx, dy);
      for (let s = 0; s <= len; s += 0.5) {
        const px = (ax + (dx * s) / len + span) * K;
        const py = (ay + (dy * s) / len + span) * K;
        for (let gy = Math.max(0, Math.floor(py) - e); gy <= Math.min(n - 1, py + e); gy++)
          for (let gx = Math.max(0, Math.floor(px) - e); gx <= Math.min(n - 1, px + e); gx++) {
            const d = Math.hypot(gx + 0.5 - px, gy + 0.5 - py) / K;
            if (d < grid[gy * n + gx]) grid[gy * n + gx] = d;
          }
      }
    }
  return (x, y) => {
    const gx = Math.floor((x + span) * K);
    const gy = Math.floor((y + span) * K);
    return gx < 0 || gy < 0 || gx >= n || gy >= n ? reach : grid[gy * n + gx];
  };
}

/** Bare earth, a mix of two colours, with grit in it. */
const earth = (a: string, b: string, seed: number): Skin => {
  const p = rgb(a);
  const q = rgb(b);
  return (u, v, _h, o) => {
    const n = fbm(u * 0.045 + seed, v * 0.045);
    const m = step(0.35, 0.65, n);
    const grit = noise(u * 1.4, v * 1.4 + seed);
    const speck = noise(u * 2.7 + seed, v * 2.7);
    const k = 0.78 + n * 0.25 + (grit - 0.5) * 0.3 + (speck > 0.84 ? 0.14 : speck < 0.14 ? -0.15 : 0);
    o.r = (p[0] + (q[0] - p[0]) * m) * k;
    o.g = (p[1] + (q[1] - p[1]) * m) * k;
    o.b = (p[2] + (q[2] - p[2]) * m) * k;
    o.bump = (grit - 0.5) * 0.55 + (n - 0.5) * 1.2;
    o.gloss = 0;
  };
};

/** Work on a floor with the origin in the middle. */
class Ground {
  constructor(
    readonly t: Relief,
    readonly c: number,
    readonly R: number,
    readonly r: Rng,
  ) {
    this.dent = new Float32Array(t.w * t.h);
    this.tone = new Float32Array(t.w * t.h);
  }

  /** what years of fights have done to the ground: how deep it's cut, and how much darker it is */
  private dent: Float32Array;
  private tone: Float32Array;

  sheet(height: (x: number, y: number) => number, skin: Skin): void {
    const { dent, tone, c, t } = this;
    const at = (x: number, y: number) => clamp(Math.floor((y + c) * t.k), 0, t.h - 1) * t.w + clamp(Math.floor((x + c) * t.k), 0, t.w - 1);
    t.add(c, c, c, c, 0, (x, y) => Math.max(0.5, height(x, y) - dent[at(x, y)]), (x, y, h, o) => {
      skin(x, y, h, o);
      const k = 1 - tone[at(x, y)];
      o.r *= k;
      o.g *= k;
      o.b *= k;
    });
  }

  /** Press a shape into the ground before it's laid: `deep(u, v)` is how far down, under 0 for a lip. */
  press(x: number, y: number, hw: number, hh: number, rot: number, dark: number, deep: (u: number, v: number) => number): void {
    const { k, w, h } = this.t;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const e = Math.hypot(hw, hh);
    for (let py = Math.max(0, Math.floor((y + this.c - e) * k)); py <= Math.min(h - 1, (y + this.c + e) * k); py++)
      for (let px = Math.max(0, Math.floor((x + this.c - e) * k)); px <= Math.min(w - 1, (x + this.c + e) * k); px++) {
        const dx = (px + 0.5) / k - this.c - x;
        const dy = (py + 0.5) / k - this.c - y;
        const u = dx * cos + dy * sin;
        const v = dy * cos - dx * sin;
        if (Math.abs(u) > hw || Math.abs(v) > hh) continue;
        const d = deep(u, v);
        if (!d) continue;
        const i = py * w + px;
        this.dent[i] = d > 0 ? Math.max(this.dent[i], d) : this.dent[i] + d * 0.6;
        this.tone[i] = clamp(this.tone[i] + d * dark, -0.35, 0.5);
      }
  }

  /**
   * Signs of the fights before this one, laid before the ground is. `give` is how soft it is: snow
   * and earth take prints, while rock only gets scratched.
   */
  fought(give: number, dark: number): void {
    const { r, R } = this;
    const hard = give < 0.4;
    const inside = (from = 0) => {
      const [x, y] = inDisc(r, R * 0.82, from);
      return [x, y * 0.9] as const;
    };
    // boots and paws, in trails that circle and close in
    if (!hard)
      for (let i = 0; i < 26; i++) {
        let [x, y]: readonly [number, number] = inside();
        let a = Math.atan2(y, x) + (r() < 0.5 ? 1.57 : -1.57) + (r() - 0.5) * 1.6;
        const paw = i % 3 === 0;
        const n = 4 + Math.floor(r() * 7);
        const deep = give * (0.6 + r() * 0.7);
        for (let s = 0; s < n; s++) {
          const side = s % 2 ? 1 : -1;
          this.print(x - Math.sin(a) * side * 2.6, y + Math.cos(a) * side * 2.6, a + side * 0.12, deep, dark, paw);
          a += (r() - 0.5) * 0.55;
          x += Math.cos(a) * 7.5;
          y += Math.sin(a) * 7.5;
          if (Math.hypot(x, y / 0.9) > R * 0.86) break;
        }
      }
    // heels dragged through the dirt
    for (let i = 0; i < (hard ? 5 : 11); i++) {
      const [x, y] = inside();
      const a = (r() - 0.5) * 1.3;
      const len = 7 + r() * 11;
      for (const side of [-1, 1]) this.groove(x - Math.sin(a) * side * 2.7, y + Math.cos(a) * side * 2.7, a + side * 0.04, len * (0.8 + r() * 0.3), 1.5, give * 1.1, dark);
    }
    // blades and claws that missed
    for (let i = 0; i < (hard ? 34 : 17); i++) {
      const [x, y] = inside();
      const a = r() * 3.14;
      if (i % 3) this.groove(x, y, a, 5 + r() * 9, 0.75, 0.9 + give * 1.3, hard ? -0.16 : dark * 1.2);
      else for (let k = -1; k <= 1; k++) this.groove(x - Math.sin(a) * k * 2.6, y + Math.cos(a) * k * 2.6, a + k * 0.07, 5.5 + r() * 3, 0.65, 0.7 + give * 1.2, hard ? -0.16 : dark * 1.2);
    }
    // where something heavy came down
    for (let i = 0; i < 6; i++) {
      const [x, y] = inside(0.15);
      const s = 5 + r() * 6;
      const seed = i * 9;
      this.press(x, y, s * 1.6, s * 1.6, 0, dark * 0.5, (u, v) => {
        const d = Math.hypot(u, v) / s + (noise(u * 0.35 + seed, v * 0.35) - 0.5) * 0.5;
        return d < 1 ? (1 - d * d) * (1.2 + give * 1.8) : d < 1.5 ? -(1.5 - d) * 1.6 * (0.3 + give) : 0;
      });
    }
  }

  private print(x: number, y: number, a: number, deep: number, dark: number, paw: boolean): void {
    this.press(x, y, 4.6, 3, a, dark, (u, v) => {
      const lump = (cu: number, cv: number, ru: number, rv: number) => ((u - cu) / ru) ** 2 + ((v - cv) / rv) ** 2;
      let d = paw ? lump(-1, 0, 1.5, 1.7) : Math.min(lump(1, 0, 2.2, 1.45), lump(-2.6, 0, 1.15, 1.15));
      if (paw) for (const t of [-1.5, -0.5, 0.5, 1.5]) d = Math.min(d, lump(1.9 - Math.abs(t) * 0.55, t * 1.05, 0.75, 0.55));
      // a tread across the boot's sole
      const tread = !paw && Math.sin(u * 4.4) > 0.3 ? 0.72 : 1;
      return d < 1 ? Math.sqrt(1 - d) * deep * 1.7 * tread : d < 1.7 ? -(1.7 - d) * deep * 0.35 : 0;
    });
  }

  private groove(x: number, y: number, a: number, len: number, wide: number, deep: number, dark: number): void {
    const bend = (this.r() - 0.5) * 0.05;
    this.press(x, y, len, wide * 2 + Math.abs(bend) * len * len, a, dark, (u, v) => {
      const along = 1 - (u / len) ** 2;
      const w = wide * Math.sqrt(along) * (0.75 + noise(u * 0.8 + x, y) * 0.5);
      const d = Math.abs(v - bend * u * u) / w;
      return d < 1 ? (1 - d) * deep * along : d < 1.8 ? -(1.8 - d) * deep * 0.28 : 0;
    });
  }

  /** What got broken here and never picked up, kept out of the fighters' lane. */
  wreckage(ash = false): void {
    const { t, c, r, R } = this;
    const steel = metal(ash ? "#5f5a56" : "#8d9094", 0.25, 3);
    const timber = wood(ash ? "#3b322c" : "#77583a", 4, 0.8);
    const spots = Array.from({ length: 11 }, (_, i) => {
      const a = (i / 11) * 6.283 + 0.3 + (r() - 0.5) * 0.35;
      const d = R * (0.46 + r() * 0.2);
      return [Math.cos(a) * d, Math.sin(a) * d * 0.95 + Math.sign(Math.sin(a)) * 12] as const;
    });
    spots.forEach(([x, y], i) => {
      const a = r() * 6.283;
      const z = this.z(x, y);
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const at = (u: number, v: number): [number, number] => [c + x + u * cos - v * sin, c + y + u * sin + v * cos];
      const kind = i % 6;
      if (kind === 0 || kind === 3) {
        // an arrow, still standing or snapped short
        const len = kind ? 8 : 12;
        t.rod(...at(0, 0), ...at(len, 0), 0.45, z + 0.4, timber);
        for (const s of [-1, 1]) t.leaf(...at(len - 1.5, s * 0.8), z + 2, 2, 0.8, a + s * 0.25, 0, s * 0.3, 0.55, 0.5, 0.42);
        if (!kind) t.leaf(...at(-1, 0), z + 1.2, 1.5, 0.9, a, 0, 0, 0.45, 0.46, 0.48);
      } else if (kind === 1) {
        // a blade snapped off at a slant
        t.add(...at(4, 0), 8, 1.5, a, (u, v) => (Math.abs(v) > 1.4 || u > 7 - v * 1.4 ? NaN : z + 1.6 - Math.abs(v) * 0.45), steel);
        t.slab(...at(-4, 0), 0.8, 3.4, z + 2.3, metal("#7a6238", 0.3, 1), { rot: a, bevel: 0.6, corner: 0.6 });
        t.rod(...at(-8.5, 0), ...at(-4.6, 0), 0.8, z + 0.4, cloth("#4a3020", 1, 2));
      } else if (kind === 2) {
        // a round shield with a piece hacked out of it
        const bite = r() * 6.28;
        const boards = Array.from({ length: 6 }, (_, k) => wood(ash ? "#40352e" : k % 2 ? "#6b3a30" : "#77463a", k * 3, 0.9));
        t.add(...at(0, 0), 8.5, 8.5, a, (u, v) => {
          const d = Math.hypot(u, v);
          const gone = Math.cos(Math.atan2(v, u) - bite) > 0.72 - noise(u * 0.9, v * 0.9) * 0.18 && d > 3.4 + noise(u, v) * 2;
          const gap = Math.abs(((v + 9) % 3) - 1.5) > 1.35 ? 0.7 : 0;
          return d > 8.3 || gone ? NaN : z + 2.6 + u * 0.09 - gap;
        }, (u, v, h, o) => (Math.hypot(u, v) > 7.4 ? steel : boards[clamp(Math.floor((v + 9) / 3), 0, 5)])(u, v, h, o));
        t.ball(...at(0, 0), 2.4, 2.4, 1.7, z + 2.4, steel);
      } else if (kind === 4) {
        // a spear in two pieces
        t.rod(...at(-11, 0), ...at(-1, 0.6), 0.65, z + 0.3, timber);
        t.rod(...at(1, 2.4), ...at(9, 4.6), 0.65, z + 0.3, timber);
        t.leaf(...at(11, 5.1), z + 1.4, 2.8, 1.15, a + 0.27, 0, 0, 0.47, 0.48, 0.5);
      } else {
        // a dented helm on its side
        t.ball(...at(0, 0), 4.6, 3.9, 5, z - 0.4, (u, v, h, o) => {
          steel(u, v, h, o);
          o.bump -= Math.max(0, 1 - Math.hypot(u - 1, v - 1) / 1.8) * 1.6;
          if (u > 2.9) o.r = o.g = o.b = 0.05;
        }, a);
      }
    });
  }

  z(x: number, y: number): number {
    return this.t.at(this.c + x, this.c + y);
  }

  leaf(x: number, y: number, up: number, len: number, wid: number, a: number, col: Rgb, m = 1, tx = 0, ty = 0): void {
    this.t.leaf(this.c + x, this.c + y, this.z(x, y) + up, len, wid, a, tx, ty, col[0] * m, col[1] * m, col[2] * m);
  }

  /** Blades of grass leaning about, thicker where `where` is high (0 to 1). */
  grass(n: number, colors: string[], len: number, where: (x: number, y: number) => number): void {
    const { r } = this;
    const cols = colors.map(rgb);
    for (let i = 0; i < n; i++) {
      const [x, y] = inDisc(r, this.R + FLOOR_PAD);
      if (r() > where(x, y)) continue;
      const col = cols[Math.floor(r() * cols.length)];
      const lean = noise(x * 0.03 + 5, y * 0.03) * 5 - 4;
      for (let b = 0; b < 3; b++) {
        const a = lean + (r() - 0.5) * 1.7;
        const l = len * (0.5 + r() * 0.7);
        this.leaf(x + Math.cos(a) * l * 0.7, y + Math.sin(a) * l * 0.7, 0.5 + r() * 1.6, l, 0.42 + r() * 0.25, a, col, 0.65 + r() * 0.55, Math.cos(a) * 0.25, Math.sin(a) * 0.25);
      }
    }
  }

  litter(n: number, colors: string[], len = 2.3): void {
    const cols = colors.map(rgb);
    for (let i = 0; i < n; i++) {
      const [x, y] = inDisc(this.r, this.R * 1.1);
      this.leaf(x, y, 0.5, len * (0.7 + this.r() * 0.5), len * 0.45, this.r() * 6.3, cols[i % cols.length], 0.7 + this.r() * 0.4, (this.r() - 0.5) * 0.7, (this.r() - 0.5) * 0.7);
    }
  }

  rock(x: number, y: number, rad: number, tall: number, skin: Skin): void {
    this.t.boulder(this.c + x, this.c + y, rad, tall, this.r, skin, Math.max(0, this.z(x, y) - 1.5));
  }

  pebbles(n: number, tones: string[], size: number): void {
    for (let i = 0; i < n; i++) {
      const [x, y] = inDisc(this.r, this.R * 1.05);
      const s = size * (0.35 + this.r() ** 2);
      this.rock(x, y, s, s * 1.1, stone(tones[i % tones.length], i));
    }
  }

  /** Somewhere round the edge, out of the fighters' way. */
  rim(i: number, n: number, near = 0.78, far = 0.96): [number, number, number] {
    const a = (i / n) * 6.283 + (this.r() - 0.5) * (4 / n);
    const d = this.R * (near + this.r() * (far - near));
    return [Math.cos(a) * d, Math.sin(a) * d, a];
  }
}

const roll = (x: number, y: number, seed: number) => (fbm(x * 0.03 + seed, y * 0.03 + 7) - 0.5) * 7;

function briar(f: Ground): void {
  const { t, c, R, r } = f;
  const worn = (x: number, y: number) => step(0.35, 0.85, Math.hypot(x, y - 6) / R + (fbm(x * 0.04, y * 0.04 + 3) - 0.5) * 0.7);
  f.sheet((x, y) => 8 + roll(x, y, 3) + worn(x, y) * 1.5, earth("#7b6243", "#8d7350", 3));
  f.grass(4600, ["#4a5f2c", "#5f7437", "#7c8347", "#8f8550"], 4.6, worn);
  f.litter(110, ["#8a5a28", "#6f4820", "#a07434", "#5c4426"]);
  f.pebbles(26, ["#7d776d", "#6d675f"], 2.6);
  // brambles: arching canes tangled over each other, leaves in threes, and berries
  const greens = ["#33491f", "#415a28", "#2a3d1b", "#516531"].map(rgb);
  for (let i = 0; i < 9; i++) {
    const [x, y] = f.rim(i, 9);
    const size = 13 + r() * 6;
    const at = f.z(x, y);
    for (let k = 0; k < 13; k++) {
      let a = r() * 6.283;
      let px = x + (r() - 0.5) * 6;
      let py = y + (r() - 0.5) * 6;
      const bend = (r() - 0.5) * 0.7;
      const cane = bark(r() < 0.5 ? "#5b3427" : "#6a4a30", k);
      for (let s = 0; s < 6; s++) {
        const l = size * 0.26;
        const nx = px + Math.cos(a) * l;
        const ny = py + Math.sin(a) * l;
        const up = at + Math.sin(((s + 0.5) / 6) * 3.1) * 8;
        t.rod(c + px, c + py, c + nx, c + ny, 0.62 - s * 0.06, up, cane);
        t.leaf(c + nx, c + ny, up + 1.6, 1.5, 0.35, a + 1.3, 0, 0, 0.42, 0.3, 0.2);
        for (let q = 0; q < 3; q++) {
          const la = a + (q - 1) * 1.1 + (r() - 0.5) * 0.5;
          const m = 0.7 + r() * 0.6;
          const [cr, cg, cb] = greens[Math.floor(r() * 4)];
          t.leaf(c + nx + Math.cos(la) * 2.4, c + ny + Math.sin(la) * 2.4, up + 1 + r() * 3, 2.7, 1.35, la, (r() - 0.5) * 0.9, (r() - 0.5) * 0.9, cr * m, cg * m, cb * m);
        }
        a += bend + (r() - 0.5) * 0.5;
        px = nx;
        py = ny;
      }
    }
    for (let k = 0; k < 9; k++) {
      const bx = x + (r() - 0.5) * size * 1.5;
      const by = y + (r() - 0.5) * size * 1.5;
      t.ball(c + bx, c + by, 1.15, 1.15, 1.5, f.z(bx, by), plain(r() < 0.6 ? "#7a1c26" : "#2a1a2a", 0.8));
    }
  }
}

function yard(f: Ground): void {
  f.sheet((x, y) => 8 + roll(x, y, 63), earth("#7d6445", "#8b7252", 31));
  f.grass(900, ["#5f7437", "#7c8347", "#8f8550"], 3.6, (x, y) => step(0.72, 1.05, Math.hypot(x, y) / f.R + (fbm(x * 0.05, y * 0.05 + 3) - 0.5) * 0.5));
  f.litter(26, ["#8a5a28", "#6f4820", "#a07434"]);
  f.pebbles(34, ["#7d776d", "#6d675f"], 2.4);
}

function barrows(f: Ground): void {
  const { t, c, R, r } = f;
  const mounds = Array.from({ length: 5 }, (_, i) => f.rim(i, 5, 0.72, 0.84));
  const bare = (x: number, y: number) => step(0.4, 0.95, Math.hypot(x, y - 6) / R + (fbm(x * 0.05 + 9, y * 0.05) - 0.5) * 0.8);
  const hump = (x: number, y: number) => {
    let h = 0;
    for (const [mx, my, a] of mounds) {
      // long barrows, lying round the ring
      const u = -(x - mx) * Math.sin(a) + (y - my) * Math.cos(a);
      const v = (x - mx) * Math.cos(a) + (y - my) * Math.sin(a);
      const d = (u / 25) ** 2 + (v / 12) ** 2;
      if (d < 1) h = Math.max(h, (1 - d) ** 0.8 * 11);
    }
    return h;
  };
  f.sheet((x, y) => 7 + roll(x, y, 11) + hump(x, y), earth("#4b4735", "#5a523c", 8));
  f.grass(4800, ["#3b4c28", "#4c5d31", "#5d6a3c", "#6c6c48"], 3.8, (x, y) => Math.max(bare(x, y), hump(x, y) ? 0.95 : 0));
  // moss, in cushions
  for (let i = 0; i < 24; i++) {
    const [x, y] = inDisc(r, R * 0.95, 0.4);
    const s = 1.6 + r() * 3;
    t.ball(c + x, c + y, s, s * 0.8, 1.6, f.z(x, y) - 0.3, (u, v, _h, o) => {
      const k = 0.65 + noise(u * 2.6 + i, v * 2.6) * 0.6;
      o.r = 0.3 * k;
      o.g = 0.39 * k;
      o.b = 0.13 * k;
      o.bump = k * 0.6;
      o.gloss = 0;
    });
  }
  for (const [mx, my, a] of mounds) {
    const x = mx - Math.sin(a) * 29;
    const y = my + Math.cos(a) * 29;
    t.slab(c + x, c + y, 5.6, 2, f.z(x, y) + 9, stone("#7d7e78", Math.round(mx), 0.5), { rot: a + 0.2, bevel: 1.4, corner: 1.8 });
  }
  for (let i = 0; i < 8; i++) {
    const [x, y] = f.rim(i + 0.5, 8, 0.96, 1);
    f.rock(x, y, 6 + r() * 3, 13 + r() * 6, stone(i % 2 ? "#74766f" : "#86867d", i * 3, 0.55));
  }
  // old bones, half sunk
  const bone = plain("#b0a78c", 0.15);
  for (let i = 0; i < 6; i++) {
    const [x, y] = inDisc(r, R * 0.75, 0.3);
    const a = r() * 3.14;
    const dx = Math.cos(a) * 4;
    const dy = Math.sin(a) * 4;
    const z = f.z(x, y) - 0.7;
    t.rod(c + x - dx, c + y - dy, c + x + dx, c + y + dy, 0.7, z, bone);
    for (const e of [-1, 1]) for (const s of [-1, 1]) t.ball(c + x + dx * e - Math.sin(a) * s * 0.7, c + y + dy * e + Math.cos(a) * s * 0.7, 0.95, 0.95, 1.3, z + 0.6, bone);
  }
  f.pebbles(26, ["#6a6a63", "#7c7a70"], 2.6);
}

function cinder(f: Ground, plan: FloorPlan): void {
  const { t, c, r } = f;
  const d = near(plan.lines, c, 9);
  const crust = stone("#4a4543", 5);
  f.sheet((x, y) => {
    const e = d(x, y);
    // plates lift a little at the crack, then drop into it
    return 9 + roll(x, y, 21) + (e < 1.7 ? -5 * (1 - e / 1.7) : 1.1 * step(9, 2, e));
  }, (u, v, h, o) => {
    crust(u, v, h, o);
    const ash = step(0.52, 0.72, fbm(u * 0.035 + 40, v * 0.035)) * 0.65;
    const g = 0.4 + noise(u * 1.1, v * 1.1) * 0.12;
    o.r += (g - o.r) * ash;
    o.g += (g * 0.96 - o.g) * ash;
    o.b += (g * 0.91 - o.b) * ash;
    const e = d(u, v);
    // the rock beside a crack is baked red, and its floor is dull embers; the glow is drawn live
    const hot = step(6, 1.5, e) * 0.5;
    o.r += (0.32 - o.r) * hot;
    o.g += (0.13 - o.g) * hot;
    o.b += (0.08 - o.b) * hot;
    if (e < 1.1) {
      const k = 1 - e / 1.1;
      o.r = 0.35 + k * 0.6;
      o.g = 0.07 + k * 0.28;
      o.b = 0.03;
      o.bump = 0;
    }
  });
  for (let i = 0; i < 5; i++) {
    const [x, y] = f.rim(i, 5, 0.8, 0.94);
    const s = 5.5 + r() * 2.5;
    const z = f.z(x, y);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * 6.28 + r();
      t.rod(c + x, c + y, c + x + Math.cos(a) * s * 2, c + y + Math.sin(a) * s * 2, 1.7, z - 2, bark("#2a2421", k), 0.3);
    }
    t.drum(c + x, c + y, s, z + 7, bark("#262120", i), { bevel: 1 });
    t.drum(c + x, c + y, s * 0.82, z + 7.6, endgrain("#3d322b", s * 0.82, i), { bevel: 1.2 });
  }
  for (let i = 0; i < 9; i++) {
    const [x, y] = f.rim(i, 9, 0.7, 1);
    f.rock(x, y, 3 + r() * 5, 4 + r() * 5, stone("#3b3634", i));
  }
  f.pebbles(80, ["#33302e", "#4c4643", "#5e5751"], 3);
}

function frost(f: Ground): void {
  const { R, r } = f;
  const pools = Array.from({ length: 5 }, () => [...inDisc(r, R * 0.75, 0.25), 11 + r() * 12] as [number, number, number]);
  const pool = (x: number, y: number) => {
    let k = 0;
    for (const [px, py, s] of pools) k = Math.max(k, 1 - Math.hypot(x - px, (y - py) * 1.35) / s + (noise(x * 0.12, y * 0.12) - 0.5) * 0.5);
    return k;
  };
  f.sheet((x, y) => {
    const drift = fbm(x * 0.018 + y * 0.012 + 4, y * 0.04 + 2);
    const trodden = 1 - step(0.2, 0.7, Math.hypot(x, y - 6) / R);
    const p = pool(x, y);
    // prints and scuffs where the fighting is
    const scuff = trodden * (noise(x * 0.16 + 3, y * 0.16) > 0.58 ? 1.3 : 0);
    return p > 0.12 ? 5.5 : 10 + drift * 9 - trodden * 2 - scuff - step(-0.12, 0.12, p) * 3;
  }, (u, v, _h, o) => {
    const p = pool(u, v);
    const n = noise(u * 1.5, v * 1.5);
    if (p > 0.12) {
      // ice: dark water under it, pale cracks through it, dusted with snow
      const line = Math.abs(noise(u * 0.13 + 50, v * 0.13) - 0.5);
      const crack = Math.max(0, 1 - line / 0.02) * 0.3;
      const dust = step(0.55, 0.75, fbm(u * 0.08, v * 0.08 + 60)) * 0.4;
      const k = 0.16 * step(0.5, 0.1, p) + crack + dust;
      o.r = 0.2 + k;
      o.g = 0.32 + k;
      o.b = 0.4 + k;
      o.bump = 0;
      o.gloss = 0.9;
      return;
    }
    const slush = (1 - step(0.15, 0.6, Math.hypot(u, v - 6) / R)) * step(0.4, 0.65, fbm(u * 0.06 + 9, v * 0.06)) * 0.45;
    const k = 0.7 + (n - 0.5) * 0.07;
    o.r = (k - 0.02) * (1 - slush) + 0.36 * slush;
    o.g = (k + 0.01) * (1 - slush) + 0.33 * slush;
    o.b = (k + 0.05) * (1 - slush) + 0.3 * slush;
    o.bump = (n - 0.5) * 0.3;
    o.gloss = 0.08;
  });
  for (let i = 0; i < 9; i++) {
    const [x, y] = f.rim(i, 9, 0.74, 1);
    const s = 5 + r() * 6;
    const rock = stone("#6d7379", i * 5);
    f.rock(x, y, s, s * 1.4, (u, v, h, o) => {
      rock(u, v, h, o);
      // snow lies on the shoulder away from the wind
      if ((-u - v) / s + (noise(u * 0.5 + i, v * 0.5) - 0.5) * 1.3 < 0.15) return;
      o.r = 0.7;
      o.g = 0.73;
      o.b = 0.77;
      o.bump = 0.8;
    });
  }
  f.grass(170, ["#7d6d4d", "#8f7f5c", "#665a42"], 4.4, (x, y) => (pool(x, y) > 0 ? 0 : step(0.3, 0.7, Math.hypot(x, y) / R)));
}

function starfall(f: Ground, plan: FloorPlan): void {
  const { t, c, R, r } = f;
  const pits = Array.from({ length: 13 }, () => [...inDisc(r, R * 0.95, 0.2), 3 + r() ** 2 * 10] as [number, number, number]);
  const pit = (x: number, y: number) => {
    let h = 0;
    for (const [px, py, s] of pits) {
      const d = Math.hypot(x - px, y - py) / s;
      if (d < 1.7) h += d < 1 ? (d * d - 0.75) * s * 0.42 : (1 - (d - 1) / 0.7) ** 2 * s * 0.105;
    }
    return h;
  };
  const dust = earth("#5b5561", "#6d6570", 14);
  f.sheet((x, y) => {
    const a = Math.atan2(y, x);
    const d = Math.hypot(x, y) / R + (noise(Math.cos(a) * 4 + 9, Math.sin(a) * 4) - 0.5) * 0.08;
    // the bowl: a long slope, a sharp lip, then the ground outside falling away
    const bowl = d < 0.97 ? 6 + (d / 0.97) ** 3.2 * 15 : 21 - Math.min(1, (d - 0.97) / 0.3) * 9;
    // streaks thrown out by the blast
    const ray = (noise(Math.cos(a) * 11, Math.sin(a) * 11 + 5) - 0.5) * 3 * step(0.35, 0.9, d);
    return bowl + ray + roll(x, y, 31) * 0.45 + pit(x, y);
  }, dust);
  f.pebbles(95, ["#4c4653", "#6b6471", "#3d3844"], 3.4);
  const rock = stone("#34303a", 4);
  f.rock(R * 0.45, -R * 0.55, 13, 15, (u, v, h, o) => {
    // the meteor: melted black skin with bright iron showing
    rock(u, v, h, o);
    const iron = step(0.6, 0.68, fbm(u * 0.16 + 3, v * 0.16));
    o.r += (0.5 - o.r) * iron;
    o.g += (0.47 - o.g) * iron;
    o.b += (0.46 - o.b) * iron;
    o.bump -= Math.max(0, noise(u * 0.4, v * 0.4) - 0.6) * 5;
    o.gloss = 0.25 + iron * 0.6;
  });
  for (const [x, y, seed] of plan.points) {
    const z = f.z(x, y);
    const n = 6 + Math.floor(seed * 4);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + r();
      const len = 4 + r() * 5.5;
      const wid = 1.2 + r() * 1.1;
      const tone = 0.75 + r() * 0.4;
      t.add(c + x + Math.cos(a) * len * 0.8, c + y + Math.sin(a) * len * 0.8, len, wid, a, (u, v) => {
        const half = wid * Math.min(1, (len - u) / (wid * 1.7));
        return Math.abs(v) > half ? NaN : z + 1.5 + Math.min(0.55, (half - Math.abs(v)) / wid) * wid * 2 + ((u + len) / len) * 2.2;
      }, (u, v, _h, o) => {
        const k = tone * (0.72 + noise(u * 0.7 + i, v * 0.7) * 0.4 + ((u + len) / len) * 0.12);
        o.r = 0.46 * k;
        o.g = 0.38 * k;
        o.b = 0.68 * k;
        o.bump = 0;
        o.gloss = 1;
      });
    }
  }
}

function spire(f: Ground, plan: FloorPlan): void {
  const { t, c, r } = f;
  const rings = [0, 22, 46, 72, 98, 126, 160, 999];
  const d = near(plan.lines, c, 4);
  // which flagstone a spot is on, and how far in from its edge
  const slab = (x: number, y: number): [number, number] => {
    const dist = Math.hypot(x, y);
    let i = 0;
    while (dist >= rings[i + 1]) i++;
    const mid = (rings[i] + Math.min(rings[i + 1], 190)) / 2;
    const n = i ? Math.round((6.283 * mid) / 24) : 1;
    const at = ((Math.atan2(y, x) / 6.2832 + 1 + i * 0.137) % 1) * n;
    const k = Math.floor(at);
    const side = i ? Math.min(at - k, 1 - (at - k)) * ((6.283 * dist) / n) : 99;
    return [i * 97 + k * 13, Math.min(side, i ? dist - rings[i] : 99, rings[i + 1] - dist)];
  };
  const tones = ["#6a6570", "#5f5b66", "#757078", "#66616a"].map((s, i) => stone(s, i * 9, 0.12));
  f.sheet((x, y) => {
    const [id, e] = slab(x, y);
    const own = noise(id * 0.77, 3.3);
    const lift = 9 + own * 1.8 + ((x * (noise(id, 1) - 0.5) + y * (noise(id, 7) - 0.5)) * 0.02);
    const joint = e + (noise(x * 0.35, y * 0.35) - 0.5) * 0.9;
    const worn = joint < 0.7 ? -3.4 : joint < 2 ? -(1 - (joint - 0.7) / 1.3) * 0.9 : 0;
    const rune = d(x, y);
    return lift + worn - (rune < 1.1 ? 1.7 * (1 - rune / 1.1) : 0);
  }, (u, v, h, o) => {
    const [id, e] = slab(u, v);
    tones[id % 4](u + id * 3, v, h, o);
    if (e + (noise(u * 0.35, v * 0.35) - 0.5) * 0.9 < 0.7) {
      const k = 0.13 + noise(u * 1.6, v * 1.6) * 0.09;
      o.r = k * 1.05;
      o.g = k;
      o.b = k * 0.95;
    }
    // the cut lines hold a faint stain of whatever lights them
    if (d(u, v) < 0.9) {
      o.r = 0.2;
      o.g = 0.13;
      o.b = 0.28;
    }
  });
  for (let i = 0; i < 6; i++) {
    const [x, y] = f.rim(i, 6, 0.88, 0.95);
    const z = f.z(x, y);
    const top = 9 + r() * 11;
    const col = stone("#7d7882", i * 3, 0.2);
    t.slab(c + x, c + y, 11, 11, z + 3, stone("#6a6570", i), { rot: r(), bevel: 1, corner: 1 });
    // fluted, and snapped off at a slant
    const lean = r() * 6.28;
    t.add(c + x, c + y, 8.6, 8.6, 0, (u, v) => {
      const q = Math.hypot(u, v);
      const flute = 8.2 - Math.abs(Math.sin(Math.atan2(v, u) * 7)) * 0.7;
      return q > flute ? NaN : z + top + (u * Math.cos(lean) + v * Math.sin(lean)) * 0.5 + (fbm(u * 0.3 + i, v * 0.3) - 0.5) * 6 - Math.max(0, q - flute + 1) * 2;
    }, col);
    for (let k = 0; k < 7; k++) {
      const a = lean + Math.PI + (r() - 0.5) * 1.8;
      const q = 12 + r() * 11;
      const s = 1 + r() * 2.6;
      f.rock(x + Math.cos(a) * q, y + Math.sin(a) * q, s, s * 1.3, stone("#77727c", k + i));
    }
  }
  f.pebbles(55, ["#5b5661", "#716c76"], 2);
}

function deepwild(f: Ground): void {
  const { t, c, R, r } = f;
  f.sheet((x, y) => 7 + roll(x, y, 51), earth("#3a3022", "#463a28", 23));
  f.litter(520, ["#4f3c22", "#5f4a2a", "#3f3220", "#6b5630", "#46502a"], 2.6);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.283 + r() * 0.5;
    let x = Math.cos(a) * (R + 30);
    let y = Math.sin(a) * (R + 30);
    let dir = a + Math.PI + (r() - 0.5) * 0.7;
    let wide = 4 + r() * 2.4;
    const skin = bark("#5a4530", i);
    const crawl = (len: number) => {
      for (let k = 0; k < len; k++) {
        dir += (r() - 0.5) * 0.55;
        const nx = x + Math.cos(dir) * 8;
        const ny = y + Math.sin(dir) * 8;
        t.rod(c + x, c + y, c + nx + Math.cos(dir) * 1.2, c + ny + Math.sin(dir) * 1.2, wide, Math.max(1, f.z(nx, ny) - wide * 1.2), skin, 0.9);
        x = nx;
        y = ny;
        wide *= 0.88;
      }
    };
    crawl(6);
    const fork: [number, number, number, number] = [x, y, dir, wide];
    dir += 0.5;
    crawl(4);
    [x, y, dir, wide] = fork;
    dir -= 0.5;
    crawl(4);
  }
  for (let i = 0; i < 26; i++) {
    const [x, y] = inDisc(r, R * 1.05, 0.5);
    const s = 2.5 + r() * 5;
    t.ball(c + x, c + y, s, s * 0.75, 2, f.z(x, y) - 0.9, (u, v, _h, o) => {
      const k = 0.6 + noise(u * 2.4 + i, v * 2.4) * 0.6;
      o.r = 0.25 * k;
      o.g = 0.35 * k;
      o.b = 0.12 * k;
      o.bump = k * 0.7;
      o.gloss = 0;
    });
  }
  // ferns: fronds arching out of a heart, each a row of leaflets
  const ferns = ["#3a5524", "#4a6a2c", "#5b7634"].map(rgb);
  for (let i = 0; i < 12; i++) {
    const [x, y] = f.rim(i, 12, 0.76, 1);
    const z = f.z(x, y);
    const col = ferns[i % 3];
    const n = 8 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 6.283 + r() * 0.4;
      const len = 11 + r() * 7;
      const curl = (r() - 0.5) * 0.5;
      const m = 0.75 + r() * 0.45;
      for (let s = 1; s < len; s += 1.05) {
        const u = s / len;
        const dir = a + curl * u;
        const px = x + Math.cos(dir) * s;
        const py = y + Math.sin(dir) * s;
        const up = z + 2 + Math.sin(u * 2.7) * 7;
        const leaf = 0.8 + 3.2 * Math.sin(Math.min(1, u * 1.25 + 0.12) * 3.14) ** 0.7 * (1 - u * 0.4);
        for (const side of [-1, 1]) {
          const la = dir + side * 1.15;
          t.leaf(c + px + Math.cos(la) * leaf * 0.8, c + py + Math.sin(la) * leaf * 0.8, up, leaf, 0.6, la, -Math.sin(dir) * side * -0.25, Math.cos(dir) * side * -0.25, col[0] * m, col[1] * m, col[2] * m);
        }
        t.leaf(c + px, c + py, up + 0.5, 1, 0.25, dir, 0, 0, 0.3, 0.27, 0.13);
      }
    }
  }
  for (let i = 0; i < 9; i++) {
    const [x, y] = inDisc(r, R * 0.95, 0.45);
    for (let k = 0; k < 3; k++) {
      const px = x + (r() - 0.5) * 9;
      const py = y + (r() - 0.5) * 9;
      const s = 1.3 + r() * 1.7;
      const red = i % 3 === 0;
      t.ball(c + px, c + py, s, s, s * 0.8, f.z(px, py) + 2.4, (u, v, _h, o) => {
        const spot = red && noise(u * 1.7 + k, v * 1.7 + i) > 0.66;
        const d = 0.8 + noise(u * 2 + i, v * 2) * 0.25 - (Math.hypot(u, v) / s) * 0.12;
        const [cr, cg, cb] = spot ? [0.72, 0.68, 0.58] : red ? [0.5, 0.14, 0.09] : [0.52, 0.42, 0.29];
        o.r = cr * d;
        o.g = cg * d;
        o.b = cb * d;
        o.bump = spot ? 0.2 : 0;
        o.gloss = 0.3;
      });
    }
  }
}

/** How soft each floor is, and how much darker the marks in it are than the rest. */
const GIVE: Record<ArenaTheme, [number, number]> = {
  briar: [1, 0.13],
  barrows: [1.1, 0.13],
  cinder: [0.5, 0.12],
  frost: [1.8, 0.05],
  starfall: [0.9, 0.09],
  spire: [0.15, 0.1],
  deepwild: [1, 0.14],
  yard: [1, 0.13],
};

/** The finished floor, `2 * (R + FLOOR_PAD)` units square, fading out at the edge. */
export function sculptFloor(g: CanvasRenderingContext2D, px: number, theme: ArenaTheme, R: number): void {
  const t = new Relief(px, px, FLOOR_RES);
  const span = R + FLOOR_PAD;
  const f = new Ground(t, span, R, rnd(seedOf(theme)));
  const plan = planFloor(theme, R);
  f.fought(...GIVE[theme]);
  if (theme === "briar") briar(f);
  else if (theme === "barrows") barrows(f);
  else if (theme === "cinder") cinder(f, plan);
  else if (theme === "frost") frost(f);
  else if (theme === "starfall") starfall(f, plan);
  else if (theme === "spire") spire(f, plan);
  else if (theme === "yard") yard(f);
  else deepwild(f);
  f.wreckage(theme === "cinder");
  t.paint(g);
  // a ragged, soft edge, so it sits in the camp's ground instead of reading as a disc
  const img = g.getImageData(0, 0, px, px);
  for (let y = 0; y < px; y++)
    for (let x = 0; x < px; x++) {
      const u = x / FLOOR_RES - span;
      const v = y / FLOOR_RES - span;
      const d = Math.hypot(u, v) + (fbm(u * 0.07 + 80, v * 0.07) - 0.5) * 22 + (noise(u * 0.5, v * 0.5) - 0.5) * 5;
      img.data[(y * px + x) * 4 + 3] *= 1 - step(R * 0.92, span - 8, d);
    }
  g.putImageData(img, 0, 0);
}
