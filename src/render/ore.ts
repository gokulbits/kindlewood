// Ore in the ground, sculpted (see relief.ts).
import { noise, rgb, stone } from "./relief";
import type { Relief, Skin } from "./relief";
import { rnd, shade } from "./paint";

export const STONES = ["#85807a", "#77736d", "#8e8880", "#6c6963"];

/** How an ore looks in the ground: fresh metal, and the stain it leaves on the stone round it. */
export function oreLook(color: string): { fresh: string; stain: string; shine: number } {
  const [r, g, b] = rgb(color);
  const spread = Math.max(r, g, b) - Math.min(r, g, b);
  // copper: bright pinkish metal, and green where the weather has got at it
  if (r > g && g > b && spread > 0.35 && r < 0.9) return { fresh: "#dc8455", stain: "#47907f", shine: 1 };
  // coal: black glass
  if (r + g + b < 0.9) return { fresh: "#2b2b31", stain: "#242428", shine: 1 };
  // iron: grey metal in rust-stained stone
  if (spread < 0.1 && r < 0.7) return { fresh: "#aab2bb", stain: "#96604a", shine: 0.9 };
  return { fresh: color, stain: shade(color, -0.35), shine: 1 };
}

/** Clean faces of metal or crystal. */
const facet = (color: string, shine: number, seed: number): Skin => {
  const [r, g, b] = rgb(color);
  return (u, v, _h, o) => {
    const t = 0.8 + noise(u * 0.5 + seed, v * 0.5) * 0.2 + (noise(u * 2.3, v * 2.3 + seed) - 0.5) * 0.08;
    o.r = r * t;
    o.g = g * t;
    o.b = b * t;
    o.bump = 0;
    o.gloss = shine;
  };
};

/** A crack through rock: jagged, widest in the middle, pinching out at both ends. */
export interface Lode {
  pts: [number, number][];
  wide: number;
}

export function lode(x: number, y: number, a: number, len: number, wide: number, seed: number): Lode {
  const r = rnd(seed * 41 + 3);
  const n = 7;
  const pts: [number, number][] = [];
  let off = 0;
  for (let i = 0; i <= n; i++) {
    const u = (i / n - 0.5) * len;
    // rock breaks in straight runs with sudden steps, never in curves
    off += (r() - 0.5) * len * 0.11;
    pts.push([x + Math.cos(a) * u - Math.sin(a) * off, y + Math.sin(a) * u + Math.cos(a) * off]);
  }
  return { pts, wide };
}

/** How far a spot is from a crack, and how wide the crack is there. */
function toLode(l: Lode, x: number, y: number): [number, number] {
  let best = 1e9;
  let at = 0;
  for (let i = 1; i < l.pts.length; i++) {
    const [ax, ay] = l.pts[i - 1];
    const dx = l.pts[i][0] - ax;
    const dy = l.pts[i][1] - ay;
    const k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    const d = Math.hypot(x - ax - dx * k, y - ay - dy * k);
    if (d < best) {
      best = d;
      at = (i - 1 + k) / (l.pts.length - 1);
    }
  }
  return [best, l.wide * Math.sin(Math.PI * at) ** 0.6];
}

/** Stone at x,y split by these cracks: stained either side, and dark where it opens. */
export function veined(base: Skin, color: string, x: number, y: number, lodes: Lode[], seed: number): Skin {
  const s = rgb(oreLook(color).stain);
  return (u, v, h, o) => {
    base(u, v, h, o);
    const X = u + x;
    const Y = v + y;
    for (const l of lodes) {
      const [d, w] = toLode(l, X, Y);
      if (d > w * 3 + 3) continue;
      const rough = noise(X * 0.45 + seed, Y * 0.45);
      const soak = Math.max(0, 1 - d / (w * 3 + 2)) * Math.max(0, Math.min(1, (rough - 0.3) * 3)) * 0.8;
      const tone = 0.6 + rough * 0.5;
      o.r += (s[0] * tone - o.r) * soak;
      o.g += (s[1] * tone - o.g) * soak;
      o.b += (s[2] * tone - o.b) * soak;
      if (d < w * 0.9) {
        o.r *= 0.42;
        o.g *= 0.42;
        o.b *= 0.42;
        o.bump -= 1.2;
      }
    }
  };
}

/** Pack a crack with broken ore: sharp little blocks, wedged in at every angle and barely proud of the stone. */
export function packLode(t: Relief, l: Lode, color: string, seed: number): void {
  const { fresh, stain, shine } = oreLook(color);
  const r = rnd(seed * 53 + 9);
  const pale = shade(fresh, 0.35);
  const deep = shade(fresh, -0.3);
  for (let i = 1; i < l.pts.length; i++) {
    const [ax, ay] = l.pts[i - 1];
    const [bx, by] = l.pts[i];
    const len = Math.hypot(bx - ax, by - ay);
    const a = Math.atan2(by - ay, bx - ax);
    for (let d = 0; d < len; d += 0.75) {
      const at = (i - 1 + d / len) / (l.pts.length - 1);
      const w = l.wide * Math.sin(Math.PI * at) ** 0.6;
      const q = r();
      const off = (r() - 0.5) * 2 * w;
      const x = ax + Math.cos(a) * d - Math.sin(a) * off;
      const y = ay + Math.sin(a) * d + Math.cos(a) * off;
      const base = t.at(x, y);
      if (base < 4 || r() < 0.12) continue;
      const s = 0.55 + r() * r() * w * 0.55;
      const skin = facet(q < 0.16 ? stain : q < 0.3 ? deep : q < 0.46 ? pale : fresh, q < 0.16 ? 0.2 : shine, seed + i);
      t.slab(x, y, s * (1 + r() * 0.7), s, base + s * (0.25 + r() * 0.5), skin, { rot: a + (r() - 0.5) * 2.2, bevel: s * 0.6, corner: 0.2 });
    }
  }
}

/** A lump of ore as it's carried off, on 7 x 7. */
export const oreChip = (color: string, seed: number) => (t: Relief): void => {
  const r = rnd(seed + 3);
  t.boulder(3.5, 3.6, 2.9, 2.6, r, stone(STONES[seed % 4], seed), 0, 7);
  const { fresh, shine } = oreLook(color);
  for (let i = 0; i < 4; i++) t.boulder(2.5 + r() * 2, 2.5 + r() * 2, 1.1 + r() * 0.5, 1.4, r, facet(fresh, shine, i), 1.5, 5);
};
