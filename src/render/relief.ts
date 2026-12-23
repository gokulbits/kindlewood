// Sculpted sprites. A prop is built from solid shapes into a height map seen from above, each
// shape with a material, and then lit once: slopes facing the sun are bright, gaps are dark, tall
// parts shade low ones. That's what makes the art look solid rather than drawn.

import { scratch } from "./bake";

export type Rgb = [number, number, number];

/** What a material says about one point: colour (0..1), a small bump, and how shiny it is. */
export interface Dab {
  r: number;
  g: number;
  b: number;
  bump: number;
  gloss: number;
}

export type Skin = (u: number, v: number, h: number, out: Dab) => void;

/** Toward the sun: the top left, a little above halfway up. Matches the rest of the camp's art. */
const SUN: Rgb = [-0.46, -0.56, 0.69];

const HIGH: Rgb = [-0.2, -0.24, 0.95];

const N = 256;
const grid = (() => {
  const out = new Float32Array(N * N);
  let s = 987654321;
  for (let i = 0; i < out.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out[i] = s / 4294967296;
  }
  return out;
})();

/** Smooth noise, 0 to 1. */
export function noise(x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  let fx = x - x0;
  let fy = y - y0;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = (y0 & 255) * N;
  const b = ((y0 + 1) & 255) * N;
  const i = x0 & 255;
  const j = (x0 + 1) & 255;
  const top = grid[a + i] + (grid[a + j] - grid[a + i]) * fx;
  const low = grid[b + i] + (grid[b + j] - grid[b + i]) * fx;
  return top + (low - top) * fy;
}

export function fbm(x: number, y: number): number {
  return noise(x, y) * 0.54 + noise(x * 2.13 + 31, y * 2.13 + 7) * 0.29 + noise(x * 4.41 + 11, y * 4.41 + 53) * 0.17;
}

export function rgb(c: string): Rgb {
  if (c.startsWith("#")) {
    const n = parseInt(c.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  const m = c.match(/[\d.]+/g) ?? ["128", "128", "128"];
  return [Number(m[0]) / 255, Number(m[1]) / 255, Number(m[2]) / 255];
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

// ---------- materials ----------

/** Timber with its grain running along u. */
export function wood(color: string, seed = 0, worn = 0.5): Skin {
  const [r, g, b] = rgb(color);
  return (u, v, _h, o) => {
    const wob = noise(u * 0.05 + seed, v * 0.12 + seed) * 5;
    const line = noise(u * 0.045 + seed * 3, (v + wob) * 1.15 + seed);
    const fine = noise(u * 0.22 + seed, v * 3.4 + seed * 5);
    const blot = noise(u * 0.06 + seed * 7, v * 0.1 + 40);
    // dark cracks along the grain
    const crack = line < 0.2 ? (0.2 - line) * 3.4 : 0;
    const t = 0.72 + line * 0.3 + (fine - 0.5) * 0.24 + (blot - 0.5) * 0.3 - crack;
    // sun-bleached where it's worn
    const grey = clamp((blot - 0.45) * 2 * worn, 0, 0.45);
    const l = (r + g + b) / 3 + 0.05;
    o.r = (r + (l - r) * grey) * t;
    o.g = (g + (l - g) * grey) * t;
    o.b = (b + (l * 0.96 - b) * grey) * t;
    o.bump = (line - 0.5) * 0.35 + (fine - 0.5) * 0.18 - crack * 0.6;
    o.gloss = 0.05;
  };
}

/** Rough bark: deep furrows along u. */
export function bark(color: string, seed = 0): Skin {
  const [r, g, b] = rgb(color);
  return (u, v, _h, o) => {
    const ridge = Math.abs(noise(u * 0.13 + seed, v * 0.85 + noise(u * 0.3, v * 0.3 + seed) * 1.6) - 0.5) * 2;
    const t = 0.5 + ridge * 0.6 + (noise(u * 1.3, v * 1.3 + seed) - 0.5) * 0.3;
    const moss = clamp((noise(u * 0.09 + seed * 2, v * 0.16) - 0.66) * 3, 0, 0.45);
    o.r = (r + (0.3 - r) * moss) * t;
    o.g = (g + (0.38 - g) * moss) * t;
    o.b = (b + (0.16 - b) * moss) * t;
    o.bump = ridge * 0.9;
    o.gloss = 0;
  };
}

/** Sawn end of a log: rings, and a few cracks running out from the middle. */
export function endgrain(color: string, r0: number, seed = 0): Skin {
  const [r, g, b] = rgb(color);
  return (u, v, _h, o) => {
    const d = Math.hypot(u, v) + noise(u * 0.4 + seed, v * 0.4) * 0.9;
    const ring = 0.5 + 0.5 * Math.sin(d * 4.2);
    const a = Math.atan2(v, u);
    const crack = noise(a * 3 + seed + 9, 3) > 0.78 && d > r0 * 0.15 ? 0.35 : 0;
    const t = 0.8 + ring * 0.2 - (d / r0) ** 4 * 0.35 - crack + (noise(u * 2, v * 2) - 0.5) * 0.12;
    o.r = r * t;
    o.g = g * t;
    o.b = b * t;
    o.bump = -crack;
    o.gloss = 0;
  };
}

/** Weathered stone, with lichen where `moss` is above 0. */
export function stone(color: string, seed = 0, moss = 0): Skin {
  const [r, g, b] = rgb(color);
  return (u, v, _h, o) => {
    const big = fbm(u * 0.09 + seed, v * 0.09 + seed * 2);
    const grit = noise(u * 1.5 + seed, v * 1.5);
    const speck = noise(u * 3.1, v * 3.1 + seed);
    // thin cracks where the noise crosses its middle
    const c = Math.abs(noise(u * 0.11 + seed * 5, v * 0.11 + 70) - 0.5);
    const crack = c < 0.016 ? (0.016 - c) * 30 : 0;
    const t = 0.66 + big * 0.55 + (grit - 0.5) * 0.24 + (speck > 0.82 ? 0.16 : speck < 0.13 ? -0.18 : 0) - crack;
    const warm = (big - 0.5) * 0.1;
    o.r = (r + warm) * t;
    o.g = g * t;
    o.b = (b - warm) * t;
    if (moss > 0) {
      const m = clamp((fbm(u * 0.13 + seed * 9, v * 0.13 + 13) - (0.72 - moss * 0.22)) * 9, 0, 0.9);
      const f = 0.7 + grit * 0.6;
      o.r += (0.3 * f - o.r) * m;
      o.g += (0.37 * f - o.g) * m;
      o.b += (0.13 * f - o.b) * m;
    }
    o.bump = (big - 0.5) * 2.2 + (grit - 0.5) * 0.7 - crack * 1.6;
    o.gloss = 0.05;
  };
}

/** Worked metal: brushed, scuffed, and shiny in proportion to `polish`. */
export function metal(color: string, polish = 0.6, seed = 0): Skin {
  const [r, g, b] = rgb(color);
  return (u, v, _h, o) => {
    const brush = noise(u * 0.25 + seed, v * 3.2);
    const blot = fbm(u * 0.16 + seed, v * 0.16 + 5);
    const t = 0.62 + brush * 0.16 + blot * 0.3;
    const rust = clamp((blot - 0.62) * 4, 0, 0.5) * (1 - polish);
    o.r = r * t + (0.36 - r * t) * rust;
    o.g = g * t + (0.2 - g * t) * rust;
    o.b = b * t + (0.11 - b * t) * rust;
    o.bump = (blot - 0.5) * 0.5 + (brush - 0.5) * 0.1;
    o.gloss = 0.25 + polish * 0.75;
  };
}

/** Woven cloth or leather with soft folds; `folds` is how deep they run. */
export function cloth(color: string, folds = 1, seed = 0): Skin {
  const [r, g, b] = rgb(color);
  return (u, v, _h, o) => {
    const f = noise(u * 0.32 + seed, v * 0.2 + seed * 3);
    const weave = 0.5 + 0.25 * (Math.sin(u * 7) + Math.sin(v * 7));
    const t = 0.78 + f * 0.24 + weave * 0.06 + (noise(u * 0.09 + seed, v * 0.09) - 0.5) * 0.2;
    o.r = r * t;
    o.g = g * t;
    o.b = b * t;
    o.bump = f * 1.5 * folds;
    o.gloss = 0;
  };
}

/** One plain colour with a little unevenness. */
export function plain(color: string, gloss = 0, rough = 0.12): Skin {
  const [r, g, b] = rgb(color);
  return (u, v, _h, o) => {
    const t = 1 + (fbm(u * 0.5, v * 0.5) - 0.5) * rough * 2;
    o.r = r * t;
    o.g = g * t;
    o.b = b * t;
    o.bump = 0;
    o.gloss = gloss;
  };
}

// ---------- the sculptor ----------

export interface Finish {
  /** how dark parts shaded by taller ones get, 0 to 1 */
  shadow?: number;
  /** how dark gaps and the ground right beside it get */
  gaps?: number;
  /** lit from almost straight above: for things that get turned, whose lit side would turn too */
  turns?: boolean;
  /** steeper or gentler slopes than built */
  slope?: number;
}

export class Relief {
  private z: Float32Array;
  private c: Float32Array;
  private gloss: Float32Array;
  private dab: Dab = { r: 0, g: 0, b: 0, bump: 0, gloss: 0 };

  /** `k`: pixels per unit. Shapes are placed in units, heights included. */
  constructor(
    readonly w: number,
    readonly h: number,
    readonly k: number,
  ) {
    this.z = new Float32Array(w * h);
    this.c = new Float32Array(w * h * 3);
    this.gloss = new Float32Array(w * h);
  }

  /**
   * One solid: `height(u, v)` in its own turned frame, NaN outside it. Where shapes overlap the
   * taller one shows.
   */
  add(x: number, y: number, hw: number, hh: number, rot: number, height: (u: number, v: number) => number, skin: Skin): void {
    const { w, h, k, z, c, gloss, dab } = this;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const ex = Math.abs(hw * cos) + Math.abs(hh * sin);
    const ey = Math.abs(hw * sin) + Math.abs(hh * cos);
    const x0 = Math.max(0, Math.floor((x - ex) * k));
    const x1 = Math.min(w - 1, Math.ceil((x + ex) * k));
    const y0 = Math.max(0, Math.floor((y - ey) * k));
    const y1 = Math.min(h - 1, Math.ceil((y + ey) * k));
    for (let py = y0; py <= y1; py++) {
      const dy = (py + 0.5) / k - y;
      for (let px = x0; px <= x1; px++) {
        const dx = (px + 0.5) / k - x;
        const u = dx * cos + dy * sin;
        const v = dy * cos - dx * sin;
        const t = height(u, v);
        const i = py * w + px;
        // a NaN fails this too
        if (!(t > z[i] - 1.5) || t <= 0) continue;
        skin(u, v, t, dab);
        const top = Math.max(0.02, t + dab.bump);
        if (top <= z[i]) continue;
        z[i] = top;
        c[i * 3] = dab.r;
        c[i * 3 + 1] = dab.g;
        c[i * 3 + 2] = dab.b;
        gloss[i] = dab.gloss;
      }
    }
  }

  /** An upright rounded lump: `r` across, `tall` high, standing at `z0`. */
  ball(x: number, y: number, rx: number, ry: number, tall: number, z0: number, skin: Skin, rot = 0): void {
    this.add(x, y, rx, ry, rot, (u, v) => {
      const d = (u * u) / (rx * rx) + (v * v) / (ry * ry);
      return d > 1 ? NaN : z0 + Math.sqrt(1 - d) * tall;
    }, skin);
  }

  /** A flat-topped slab with rounded-off edges. */
  slab(x: number, y: number, hw: number, hh: number, top: number, skin: Skin, o: { rot?: number; bevel?: number; corner?: number; sag?: number } = {}): void {
    const { rot = 0, bevel = 1, corner = 1, sag = 0 } = o;
    this.add(x, y, hw, hh, rot, (u, v) => {
      const qx = Math.abs(u) - hw + corner;
      const qy = Math.abs(v) - hh + corner;
      const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - corner;
      if (out > 0) return NaN;
      const e = Math.min(1, -out / bevel);
      return top - bevel * (1 - Math.sqrt(1 - (1 - e) * (1 - e))) - sag * (1 - (u / hw) * (u / hw));
    }, skin);
  }

  /** A pole or log lying down. */
  rod(x0: number, y0: number, x1: number, y1: number, r: number, z0: number, skin: Skin, taper = 1): void {
    const len = Math.hypot(x1 - x0, y1 - y0);
    this.add((x0 + x1) / 2, (y0 + y1) / 2, len / 2, r, Math.atan2(y1 - y0, x1 - x0), (u, v) => {
      const rr = r * (1 + (taper - 1) * (u / len + 0.5));
      const d = v / rr;
      return Math.abs(u) > len / 2 || d * d > 1 ? NaN : z0 + r + Math.sqrt(1 - d * d) * rr;
    }, skin);
  }

  /** A post or barrel standing up: a flat top with a rounded rim, hollow if `hole` is set. */
  drum(x: number, y: number, r: number, top: number, skin: Skin, o: { bevel?: number; hole?: number; floor?: number } = {}): void {
    const { bevel = 0.8, hole = 0, floor = 0 } = o;
    this.add(x, y, r, r, 0, (u, v) => {
      const d = Math.hypot(u, v);
      if (d > r || d < hole) return d < hole && floor > 0 ? floor : NaN;
      const e = Math.min(1, (r - d) / bevel, hole ? (d - hole) / bevel : 1);
      return top - bevel * (1 - Math.sqrt(1 - (1 - e) * (1 - e)));
    }, skin);
  }

  /** A boulder: a lump cut by a handful of flat faces, then worn by its material. */
  boulder(x: number, y: number, r: number, tall: number, rand: () => number, skin: Skin, z0 = 0, cuts = 11): void {
    const planes: [number, number, number, number][] = [[(rand() - 0.5) * 0.3, (rand() - 0.5) * 0.3, 1, 0.8 + rand() * 0.12]];
    const ph = rand() * 6.28;
    for (let i = 0; i < cuts; i++) {
      const a = ph + (i / cuts) * Math.PI * 2 * 2 + rand() * 0.5;
      const up = i % 2 ? 0.55 + rand() * 0.55 : 0.05 + rand() * 0.25;
      const m = Math.hypot(1, up);
      planes.push([Math.cos(a) / m, Math.sin(a) / m, up / m, 0.74 + rand() * 0.16]);
    }
    this.add(x, y, r, r, 0, (u, v) => {
      const p = u / r;
      const q = v / r;
      if (p * p + q * q > 1) return NaN;
      let t = 9;
      for (const [a, b, c, d] of planes) {
        const e = (d - a * p - b * q) / c;
        if (e < t) t = e;
      }
      // a little rounding where the faces meet
      const dome = Math.sqrt(1 - p * p - q * q);
      return t <= 0 ? NaN : z0 + Math.min(t, dome * 0.75 + t * 0.25) * tall;
    }, skin);
  }

  /** One leaf or needle: a pointed sliver tipped over by (tx, ty), from its middle. */
  leaf(x: number, y: number, z: number, len: number, wid: number, a: number, tx: number, ty: number, r: number, g: number, b: number): void {
    const { w, h, k } = this;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const e = Math.max(len, wid);
    const x0 = Math.max(0, Math.floor((x - e) * k));
    const x1 = Math.min(w - 1, Math.ceil((x + e) * k));
    const y0 = Math.max(0, Math.floor((y - e) * k));
    const y1 = Math.min(h - 1, Math.ceil((y + e) * k));
    for (let py = y0; py <= y1; py++) {
      const dy = (py + 0.5) / k - y;
      for (let px = x0; px <= x1; px++) {
        const dx = (px + 0.5) / k - x;
        const u = (dx * cos + dy * sin) / len;
        const v = (dy * cos - dx * sin) / wid;
        const edge = 1 - u * u;
        if (edge <= 0 || Math.abs(v) > edge) continue;
        // folded along its middle vein
        const t = z + dx * tx + dy * ty - Math.abs(v) * wid * 0.35;
        const i = py * w + px;
        if (t <= this.z[i]) continue;
        const m = Math.abs(v) < 0.16 ? 1.12 : 1;
        this.z[i] = t;
        this.c[i * 3] = r * m;
        this.c[i * 3 + 1] = g * m;
        this.c[i * 3 + 2] = b * m;
        this.gloss[i] = 0;
      }
    }
  }

  /** How high it stands at a point. */
  at(x: number, y: number): number {
    const px = Math.floor(x * this.k);
    const py = Math.floor(y * this.k);
    return px < 0 || py < 0 || px >= this.w || py >= this.h ? 0 : this.z[py * this.w + px];
  }

  get peak(): number {
    let m = 0;
    for (const v of this.z) if (v > m) m = v;
    return m;
  }

  /** The heights, blurred over `r` units: a point well under its surroundings is in a gap. */
  private around(r: number): Float32Array {
    const { w, h } = this;
    const n = Math.max(1, Math.round(r * this.k));
    let src = this.z;
    let out = new Float32Array(w * h);
    for (let pass = 0; pass < 2; pass++) {
      const mid = new Float32Array(w * h);
      const d = 1 / (n * 2 + 1);
      for (let y = 0; y < h; y++) {
        let sum = 0;
        const row = y * w;
        for (let x = 0; x < Math.min(n, w); x++) sum += src[row + x];
        for (let x = 0; x < w; x++) {
          if (x + n < w) sum += src[row + x + n];
          if (x - n - 1 >= 0) sum -= src[row + x - n - 1];
          mid[row + x] = sum * d;
        }
      }
      out = new Float32Array(w * h);
      const sums = new Float32Array(w);
      for (let y = 0; y < Math.min(n, h); y++) for (let x = 0; x < w; x++) sums[x] += mid[y * w + x];
      for (let y = 0; y < h; y++) {
        const add = (y + n) * w;
        const cut = (y - n - 1) * w;
        for (let x = 0; x < w; x++) {
          if (y + n < h) sums[x] += mid[add + x];
          if (cut >= 0) sums[x] -= mid[cut + x];
          out[y * w + x] = sums[x] * d;
        }
      }
      src = out;
    }
    return out;
  }

  /** 1 in the open, down toward 0 deep in a gap. */
  private openness(gaps: number): Float32Array {
    const near = this.around(1.6);
    const far = this.around(6);
    const out = new Float32Array(this.z.length);
    for (let i = 0; i < out.length; i++) {
      const z = this.z[i];
      out[i] = 1 / (1 + (Math.max(0, near[i] - z) * 0.55 + Math.max(0, far[i] - z) * 0.16) * gaps);
    }
    return out;
  }

  /** Light it and lay it down on `g`. */
  paint(g: CanvasRenderingContext2D, o: Finish = {}): void {
    const { w, h, k, z, c } = this;
    const { shadow = 0.75, gaps = 1, slope = 1, turns = false } = o;
    const open = this.openness(gaps);
    const peak = this.peak;
    const img = g.createImageData(w, h);
    const d = img.data;
    const [lx, ly, lz] = turns ? HIGH : SUN;
    const flat = Math.hypot(lx, ly);
    const sx = lx / flat;
    const sy = ly / flat;
    const rise = lz / flat;
    // halfway between the sun and straight up, for shine
    const hl = Math.hypot(lx, ly, lz + 1);
    const hx = lx / hl;
    const hy = ly / hl;
    const hz = (lz + 1) / hl;
    const s2 = (k * slope) / 2;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const o4 = i * 4;
        const z0 = z[i];
        if (z0 <= 0) {
          // the ground beside it, darker close up
          // fading out before the picture ends, or the shade would stop in a straight line
          d[o4 + 3] = Math.min(150, (1 - open[i]) * 230) * Math.min(1, Math.min(x, y, w - 1 - x, h - 1 - y) / (k * 3.5));
          d[o4] = 14;
          d[o4 + 1] = 10;
          d[o4 + 2] = 5;
          continue;
        }
        // the rim doesn't count as a cliff, or every edge would be black or white
        const l = x > 0 && z[i - 1] > 0 ? z[i - 1] : z0;
        const r = x < w - 1 && z[i + 1] > 0 ? z[i + 1] : z0;
        const u = y > 0 && z[i - w] > 0 ? z[i - w] : z0;
        const b = y < h - 1 && z[i + w] > 0 ? z[i + w] : z0;
        let nx = clamp((l - r) * s2, -2.4, 2.4);
        let ny = clamp((u - b) * s2, -2.4, 2.4);
        const m = 1 / Math.sqrt(nx * nx + ny * ny + 1);
        nx *= m;
        ny *= m;
        // look toward the sun for anything tall enough to be in the way
        let lit = 1;
        if (shadow > 0) {
          for (let t = 1.5; t < 40; t *= 1.42) {
            const need = z0 + (t / k) * rise;
            if (need > peak) break;
            const px = (x + sx * t + 0.5) | 0;
            const py = (y + sy * t + 0.5) | 0;
            if (px < 0 || py < 0 || px >= w || py >= h) break;
            const over = z[py * w + px] - need;
            if (over > 0) lit = Math.min(lit, 1 - Math.min(1, (over * k) / (t * 0.35 + 0.8)));
          }
          lit = 1 - (1 - lit) * shadow;
        }
        const face = Math.max(0, nx * lx + ny * ly + m * lz) * lit;
        const ao = open[i];
        // sky light is cool and comes from above, sunlight is warm; mixed in linear light
        const sky = (0.34 + 0.2 * m) * ao;
        const sun = face * 1.28 * (0.55 + 0.45 * ao);
        const lr = sky * 0.92 + sun * 1.06;
        const lg = sky + sun;
        const lb = sky * 1.14 + sun * 0.84;
        const gl = this.gloss[i];
        const spec = gl > 0 ? Math.pow(Math.max(0, nx * hx + ny * hy + m * hz), 8 + gl * 46) * gl * 0.75 * lit : 0;
        const cr = c[i * 3];
        const cg = c[i * 3 + 1];
        const cb = c[i * 3 + 2];
        d[o4] = 255 * Math.sqrt(Math.max(0, cr * cr * lr + spec));
        d[o4 + 1] = 255 * Math.sqrt(Math.max(0, cg * cg * lg + spec));
        d[o4 + 2] = 255 * Math.sqrt(Math.max(0, cb * cb * lb + spec * 0.92));
        // smooth the outline: a pixel with bare ground beside it is only partly covered
        const holes = (x > 0 && z[i - 1] <= 0 ? 1 : 0) + (x < w - 1 && z[i + 1] <= 0 ? 1 : 0) + (y > 0 && z[i - w] <= 0 ? 1 : 0) + (y < h - 1 && z[i + w] <= 0 ? 1 : 0);
        d[o4 + 3] = holes ? 255 - holes * 48 : 255;
      }
    }
    const own = scratch(w, h);
    own.putImageData(img, 0, 0);
    g.drawImage(own.canvas, 0, 0);
  }

  /**
   * The same sculpture unlit, for a shader to light: its colour (gaps already dark), and its form
   * with the slope in red and green and the height in blue.
   */
  maps(gaps = 1): { color: ImageData; form: ImageData } {
    const { w, h, k, z, c } = this;
    const open = this.openness(gaps);
    const peak = this.peak || 1;
    const color = new ImageData(w, h);
    const form = new ImageData(w, h);
    const a = color.data;
    const f = form.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const j = i * 4;
        f[j] = f[j + 1] = 128;
        f[j + 3] = 255;
        if (z[i] <= 0) continue;
        const l = x > 0 && z[i - 1] > 0 ? z[i - 1] : z[i];
        const r = x < w - 1 && z[i + 1] > 0 ? z[i + 1] : z[i];
        const u = y > 0 && z[i - w] > 0 ? z[i - w] : z[i];
        const b = y < h - 1 && z[i + w] > 0 ? z[i + w] : z[i];
        const nx = clamp(((l - r) * k) / 2, -2.4, 2.4);
        const ny = clamp(((u - b) * k) / 2, -2.4, 2.4);
        const m = 1 / Math.sqrt(nx * nx + ny * ny + 1);
        const t = 0.35 + 0.65 * open[i];
        a[j] = 255 * c[i * 3] * t;
        a[j + 1] = 255 * c[i * 3 + 1] * t;
        a[j + 2] = 255 * c[i * 3 + 2] * t;
        const bare = (x > 0 && z[i - 1] <= 0 ? 1 : 0) + (x < w - 1 && z[i + 1] <= 0 ? 1 : 0) + (y > 0 && z[i - w] <= 0 ? 1 : 0) + (y < h - 1 && z[i + w] <= 0 ? 1 : 0);
        a[j + 3] = 255 - bare * 48;
        f[j] = 128 + nx * m * 127;
        f[j + 1] = 128 + ny * m * 127;
        f[j + 2] = (255 * z[i]) / peak;
      }
    }
    return { color, form };
  }
}

/** What a creature's covered in: `bump` is its raised pattern, about -0.5 to 0.5, across a sprite. */
export interface Hide {
  bump: (x: number, y: number) => number;
  gloss?: number;
}

export const HIDES: Record<"scales" | "rock" | "shell" | "cloth", Hide> = {
  scales: {
    bump: (x, y) => {
      // overlapping rows, each scale rounded at the back
      const row = Math.floor(x / 1.7);
      const u = x / 1.7 - row;
      const v = y / 1.7 + (row % 2) * 0.5;
      const d = Math.hypot(u, (v - Math.floor(v) - 0.5) * 1.1);
      return d < 0.72 ? 0.25 - d * 0.35 : -0.3;
    },
    gloss: 0.35,
  },
  rock: {
    bump: (x, y) => {
      const c = Math.abs(noise(x * 0.16 + 5, y * 0.16) - 0.5);
      return (fbm(x * 0.22, y * 0.22) - 0.5) * 1.3 + (noise(x * 1.5, y * 1.5) - 0.5) * 0.4 - (c < 0.02 ? 0.45 : 0);
    },
  },
  shell: { bump: (x, y) => (noise(x * 0.6, y * 0.6) - 0.5) * 0.3 + (noise(x * 2.2, y * 2.2) - 0.5) * 0.22, gloss: 0.7 },
  cloth: { bump: (x, y) => (noise(x * 0.28, y * 0.16) - 0.5) * 0.7 + (Math.sin(x * 5) + Math.sin(y * 5)) * 0.05 },
};

/**
 * Give a flat painting some body: it swells up from its outline, bright paint stands a little
 * proud, and it's lit like everything else. For creatures and gear that are still painted.
 */
export function inflate(g: CanvasRenderingContext2D, w: number, h: number, k: number, fat = 5, hide?: Hide): void {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  const far = 1e6;
  const dist = new Float32Array(w * h);
  for (let i = 0; i < dist.length; i++) dist[i] = d[i * 4 + 3] > 140 ? far : 0;
  // two sweeps give each pixel its distance from the outline
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!dist[i]) continue;
      dist[i] = Math.min(dist[i], x ? dist[i - 1] + 1 : 1, y ? dist[i - w] + 1 : 1, x && y ? dist[i - w - 1] + 1.41 : 1, x < w - 1 && y ? dist[i - w + 1] + 1.41 : 1);
    }
  const z = new Float32Array(w * h);
  const tone = hide ? new Float32Array(w * h) : null;
  const max = fat * k;
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (!dist[i]) continue;
      dist[i] = Math.min(dist[i], x < w - 1 ? dist[i + 1] + 1 : 1, y < h - 1 ? dist[i + w] + 1 : 1, x < w - 1 && y < h - 1 ? dist[i + w + 1] + 1.41 : 1, x && y < h - 1 ? dist[i + w - 1] + 1.41 : 1);
      const t = Math.min(1, dist[i] / max);
      const lum = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.6 + d[i * 4 + 2] * 0.1) / 255;
      z[i] = Math.sqrt(1 - (1 - t) * (1 - t)) * max * 0.8 + lum * 0.7 * k + (noise(x / k * 1.4, y / k * 1.4) - 0.5) * 0.35 * k;
      if (hide && tone) {
        const b = hide.bump(x / k, y / k);
        z[i] += b * k;
        tone[i] = b;
      }
    }
  const [lx, ly, lz] = SUN;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!z[i]) continue;
      const l = x && z[i - 1] ? z[i - 1] : z[i];
      const r = x < w - 1 && z[i + 1] ? z[i + 1] : z[i];
      const u = y && z[i - w] ? z[i - w] : z[i];
      const b = y < h - 1 && z[i + w] ? z[i + w] : z[i];
      const nx = clamp((l - r) / 2, -1.6, 1.6);
      const ny = clamp((u - b) / 2, -1.6, 1.6);
      const m = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const t = 0.52 + Math.max(0, nx * m * lx + ny * m * ly + m * lz) * 0.72 + (noise(x / k * 2.1 + 9, y / k * 2.1) - 0.5) * 0.12 + (tone ? tone[i] * 0.45 : 0);
      // wet or horny hides catch the sun
      const shine = hide?.gloss ? Math.max(0, nx * m * lx + ny * m * ly + m * lz) ** 14 * hide.gloss * 150 : 0;
      d[i * 4] = d[i * 4] * t + shine;
      d[i * 4 + 1] = d[i * 4 + 1] * t + shine;
      d[i * 4 + 2] = d[i * 4 + 2] * t + shine * 0.94;
    }
  g.putImageData(img, 0, 0);
}
