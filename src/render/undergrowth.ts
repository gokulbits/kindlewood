// What grows under and between the trees: ferns, bracken, hazel and bramble, leaf by leaf like
// the trees in foliage.ts and on the same 200-unit square, though they stand far smaller.
import { rnd } from "./paint";
import { fbm, noise } from "./relief";
import type { Relief, Rgb } from "./relief";

const C = 100;

/** A shuttlecock of fronds, each a stem with leaflets down both sides, arching up and over. */
function fern(t: Relief, seed: number, green: Rgb, dry: number): void {
  const r = rnd(seed * 61 + 5);
  for (let ring = 0; ring < 2; ring++) {
    const n = ring ? 9 : 14;
    const ph = r() * 6.28;
    for (let i = 0; i < n; i++) {
      const a = ph + (i / n) * 6.283 + (r() - 0.5) * 0.3;
      const len = (ring ? 54 : 86) * (0.74 + r() * 0.3);
      const curl = (r() - 0.5) * 0.7;
      const tone = 0.78 + r() * 0.34;
      const old = r() < dry ? 1 : 0;
      const steps = 34;
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const d = a + curl * u * u;
        const x = C + Math.cos(d) * len * u;
        const y = C + Math.sin(d) * len * u;
        const z = 8 + ring * 16 + Math.sin(u * 2.5) * 24;
        t.leaf(x, y, z + 1, 3.4, 0.8, d, 0, 0, 0.24, 0.22, 0.1);
        const w = 17 * Math.sin(Math.min(1, u * 1.5 + 0.12) * 1.7) * (1 - u * 0.72) * (ring ? 0.8 : 1);
        if (s < 2) continue;
        const m = tone * (0.72 + u * 0.4 + (r() - 0.5) * 0.14);
        const [cr, cg, cb]: Rgb = old ? [0.36, 0.235, 0.11] : green;
        for (const side of [-1, 1]) {
          const la = d + side * (1.25 - u * 0.45);
          t.leaf(x + Math.cos(la) * w * 0.55, y + Math.sin(la) * w * 0.55, z - 1 - side * 0.6, w * 0.6, 1.45 - u * 0.5, la, -Math.cos(la) * 0.34, -Math.sin(la) * 0.34, cr * m, cg * m, cb * m);
        }
      }
    }
  }
}

/** A low bush of broad leaves on several stems. */
function shrub(t: Relief, seed: number, green: Rgb, berry?: Rgb): void {
  const r = rnd(seed * 83 + 9);
  const lumps: [number, number, number, number][] = [[C, C, 44, 26]];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * 6.283 + r() * 0.7;
    const d = 38 + r() * 20;
    lumps.push([C + Math.cos(a) * d, C + Math.sin(a) * d, 25 + r() * 13, 6 + r() * 12]);
  }
  for (const [x, y, rad, z] of lumps)
    t.ball(x, y, rad * 0.8, rad * 0.8, rad * 0.5, z * 0.6, (_u, _v, _h, o) => {
      o.r = green[0] * 0.24;
      o.g = green[1] * 0.26;
      o.b = green[2] * 0.24;
      o.bump = o.gloss = 0;
    });
  for (const [bx, by, rad, z0] of lumps) {
    const n = Math.round(rad * rad * 0.24);
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283;
      const q = Math.sqrt(r()) * (r() < 0.16 ? 1.18 : 1);
      const x = bx + Math.cos(a) * q * rad;
      const y = by + Math.sin(a) * q * rad;
      const up = Math.sqrt(Math.max(0, 1 - Math.min(1, q) ** 2));
      const m = 0.66 + r() * 0.46 + up * 0.16 + (fbm(x * 0.04 + seed, y * 0.04) - 0.5) * 0.5;
      const warm = 1 + (r() - 0.5) * 0.24;
      t.leaf(x, y, z0 + up * rad * 0.62 + r() * 5, 6.2 + r() * 4.2, 3 + r() * 1.8, a + (r() - 0.5) * 2.2, -Math.cos(a) * 0.4 + (r() - 0.5) * 0.7, -Math.sin(a) * 0.4 + (r() - 0.5) * 0.7, green[0] * m * warm, green[1] * m, green[2] * m);
    }
    if (!berry) continue;
    for (let i = 0; i < 7; i++) {
      const a = r() * 6.283;
      const d = Math.sqrt(r()) * rad * 0.85;
      const x = bx + Math.cos(a) * d;
      const y = by + Math.sin(a) * d;
      const m = 0.7 + r() * 0.5;
      t.ball(x, y, 2.8, 2.8, 4, Math.max(4, t.at(x, y)), (u, v, _h, o) => {
        const k = m * (0.8 + noise(u, v) * 0.4);
        o.r = berry[0] * k;
        o.g = berry[1] * k;
        o.b = berry[2] * k;
        o.bump = 0;
        o.gloss = 0.5;
      });
    }
  }
}

/** Grows one of them if `id` is a low plant. */
export function growLow(t: Relief, id: string, seed: number): boolean {
  if (id === "fern") fern(t, seed, [0.235, 0.31, 0.13], 0.06);
  else if (id === "bracken") fern(t, seed, [0.33, 0.285, 0.13], 0.4);
  else if (id === "shrub") shrub(t, seed, [0.26, 0.33, 0.145]);
  else if (id === "bramble") shrub(t, seed, [0.2, 0.27, 0.135], [0.42, 0.08, 0.08]);
  else return false;
  return true;
}
