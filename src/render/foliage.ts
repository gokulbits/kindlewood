// Trees from above, grown leaf by leaf into a height map (see relief.ts).
import { rnd } from "./paint";
import { Relief, fbm, noise, rgb } from "./relief";
import type { Rgb } from "./relief";
import { growLow } from "./undergrowth";

/** Trees are grown on this many units square; the crown reaches about 88 from the middle. */
export const TREE_SIZE = 200;

export const CONIFERS = new Set(["pine", "frostpine", "fir"]);

/** Game colours are bright so skills tell apart; real leaves are duller and yellower. */
export function leafy(color: string): Rgb {
  const [r, g, b] = rgb(color);
  const l = r * 0.3 + g * 0.59 + b * 0.11;
  const green = g > r && g > b;
  const keep = green ? 0.62 : 0.6;
  const mix = (v: number) => l + (v - l) * keep;
  // pale crowns would burn out in full sun
  const dim = Math.min(1, 0.5 / Math.max(0.1, l));
  return green ? [mix(r) * 0.94 * dim, mix(g) * 0.88 * dim, mix(b) * 0.74 * dim] : [mix(r) * 0.62 * dim, mix(g) * 0.6 * dim, mix(b) * 0.55 * dim];
}

export function growTree(id: string, color: string, seed: number, res: number): Relief {
  const t = new Relief(TREE_SIZE * res, TREE_SIZE * res, res);
  if (growLow(t, id, seed)) return t;
  if (CONIFERS.has(id)) conifer(t, leafy(color), seed, id === "frostpine");
  else broadleaf(t, leafy(color), seed, id);
  return t;
}

function broadleaf(t: Relief, [cr, cg, cb]: Rgb, seed: number, id: string): void {
  const r = rnd(seed * 97 + 13);
  const c = TREE_SIZE / 2;
  const R = 86;
  // boughs: big lumps of leaf at different heights, with real gaps between them
  const boughs: [number, number, number, number][] = [[c, c, R * 0.42, 34]];
  const ring = (n: number, far: number, size: number, z: number) => {
    const ph = r() * 6.28;
    for (let i = 0; i < n; i++) {
      const a = ph + (i / n) * 6.283 + (r() - 0.5) * 0.45;
      const d = R * (far + (r() - 0.5) * 0.1);
      boughs.push([c + Math.cos(a) * d, c + Math.sin(a) * d, R * (size + (r() - 0.5) * 0.09), z + (r() - 0.5) * 9]);
    }
  };
  ring(6, 0.38, 0.29, 26);
  ring(11, 0.7, 0.24, 9);
  const dark: Rgb = [cr * 0.2, cg * 0.24, cb * 0.2];
  // what shows down between the leaves: shade, and a few limbs
  for (const [x, y, rad, z] of boughs)
    t.ball(x, y, rad * 0.86, rad * 0.86, rad * 0.62, z * 0.7, (_u, _v, _h, o) => {
      o.r = dark[0];
      o.g = dark[1];
      o.b = dark[2];
      o.bump = o.gloss = 0;
    });
  const total = boughs.reduce((a, b) => a + b[2] * b[2], 0);
  for (const [bx, by, rad, z0] of boughs) {
    const n = Math.round((8200 * rad * rad) / total);
    const hue = (r() - 0.5) * 0.12;
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283;
      // spread over the dome, thinning out raggedly past its edge
      const q = Math.sqrt(r()) * (r() < 0.12 ? 1.1 : 1);
      const lump = 0.84 + noise(bx + Math.cos(a) * 2.2 + 9, by + Math.sin(a) * 2.2) * 0.32;
      const d = q * rad * lump;
      const x = bx + Math.cos(a) * d;
      const y = by + Math.sin(a) * d;
      const up = Math.sqrt(Math.max(0, 1 - Math.min(1, q) ** 2));
      const z = z0 + up * rad * 0.8 + (r() - 0.5) * 4 - (q > 1 ? 4 : 0);
      // leaves hang out and down from the bough, each at its own angle
      const steep = Math.min(0.9, q * 0.62);
      const tx = -Math.cos(a) * steep + (r() - 0.5) * 0.7;
      const ty = -Math.sin(a) * steep + (r() - 0.5) * 0.7;
      const patch = fbm(x * 0.045 + seed * 7, y * 0.045);
      let m = 0.76 + r() * 0.34 + (patch - 0.5) * 0.4 + up * 0.12;
      let lr = cr * (1 + hue + (patch - 0.5) * 0.35);
      const lg = cg;
      let lb = cb * (1 - hue);
      // the odd leaf has turned
      if (r() < (id === "maple" ? 0.22 : 0.035)) {
        lr = Math.min(1, lr * 1.35 + 0.08);
        lb *= 0.6;
        m *= 1.08;
      }
      t.leaf(x, y, z, 2.5 + r() * 1.7, 1.25 + r() * 0.75, a + (r() - 0.5) * 2, tx, ty, lr * m, lg * m, lb * m);
    }
  }
}

function conifer(t: Relief, [cr, cg, cb]: Rgb, seed: number, snow: boolean): void {
  const r = rnd(seed * 97 + 13);
  const c = TREE_SIZE / 2;
  const R = 90;
  t.ball(c, c, R * 0.44, R * 0.44, 24, 0, (_u, _v, _h, o) => {
    o.r = cr * 0.16;
    o.g = cg * 0.18;
    o.b = cb * 0.18;
    o.bump = o.gloss = 0;
  });
  // Whorls of boughs up the trunk, each higher and shorter. A bough is a flat spray: side shoots
  // coming off it at a slant, longest near the trunk, every one bristling with needles.
  const whorls = 9;
  const wood: Rgb = [0.17, 0.115, 0.075];
  for (let w = 0; w < whorls; w++) {
    const f = w / (whorls - 1);
    const reach = R * (1 - f * 0.88);
    const base = 8 + f * 78;
    const n = Math.round(11 - f * 5);
    const ph = r() * 6.28;
    for (let i = 0; i < n; i++) {
      const a = ph + (i / n) * 6.283 + (r() - 0.5) * 0.42;
      const len = reach * (0.7 + r() * 0.32);
      const curve = (r() - 0.5) * 0.3;
      const tint = 0.74 + r() * 0.34;
      const lift = (r() - 0.5) * 5;
      const spine = (u: number): [number, number, number] => {
        const dir = a + curve * u;
        // boughs rise a little, then bow down under their own weight
        return [c + Math.cos(dir) * len * u, c + Math.sin(dir) * len * u, base + lift + 8 * Math.sin(u * 2.4) - u * u * 15];
      };
      const shoot = (x: number, y: number, z: number, dir: number, long: number, fall: number, u: number) => {
        const steps = Math.max(2, Math.ceil(long / 1.5));
        const bend = (r() - 0.5) * 0.5;
        for (let s = 0; s <= steps; s++) {
          const v = s / steps;
          const d = dir + bend * v;
          const px = x + Math.cos(d) * long * v;
          const py = y + Math.sin(d) * long * v;
          const pz = z - fall * v * v;
          if (s % 2 === 0) t.leaf(px, py, pz - 0.7, 1.5, 0.4, d, 0, 0, wood[0], wood[1], wood[2]);
          const size = 2.7 * (1 - v * 0.35);
          for (let q = 0; q < 3; q++) {
            // needles stand off the shoot all round, so from above some point up at us
            const na = d + (q - 1) * (0.75 + r() * 0.5) + (r() - 0.5) * 0.5;
            const up = r() * 1.5;
            // new growth at the tips is paler, old needles further in are dull
            const m = tint * (0.58 + r() * 0.42 + v * 0.22 + u * 0.16);
            let col: Rgb = [cr * m * (0.8 + v * 0.14), cg * m * 0.8, cb * m * 0.74];
            const nx = px + Math.cos(na) * size * 0.55;
            const ny = py + Math.sin(na) * size * 0.55;
            if (snow && noise(nx * 0.09, ny * 0.09 + seed) + (r() - 0.5) * 0.3 > 0.52) {
              const k = 0.8 + r() * 0.12;
              col = [k * 0.94, k * 0.97, k];
            }
            t.leaf(nx, ny, pz + up, size * (0.7 + r() * 0.4), 0.32 + r() * 0.14, na, -Math.cos(na) * 0.3 + (r() - 0.5) * 0.6, -Math.sin(na) * 0.3 + (r() - 0.5) * 0.6, col[0], col[1], col[2]);
          }
        }
      };
      const pairs = Math.max(4, Math.round(len / 4.6));
      for (let s = 0; s <= pairs; s++) {
        const u = 0.12 + (s / pairs) * 0.86;
        const [x, y, z] = spine(u);
        const long = Math.max(4, len * 0.3 * (1 - u) + 3) * (0.75 + r() * 0.4);
        for (const side of [-1, 1]) shoot(x, y, z, a + curve * u + side * (0.72 + r() * 0.3), long, long * 0.62, u);
      }
      const [x, y, z] = spine(0.1);
      shoot(x, y, z + 1, a + curve * 0.5, len * 0.95, 8, 0.4);
    }
  }
  // the leader, straight up at us
  for (let i = 0; i < 26; i++) {
    const a = r() * 6.283;
    t.leaf(c + Math.cos(a) * 2.4, c + Math.sin(a) * 2.4, 84 + r() * 2, 3, 0.7, a, -Math.cos(a) * 0.8, -Math.sin(a) * 0.8, cr * 1.15, cg * 1.12, cb * 1.02);
  }
}
