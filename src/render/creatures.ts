// What the arena's creatures are made of. Each is sculpted in parts (body, head, tail, legs, wings)
// facing +x, so the puppets in puppet.ts can bend, step and strike instead of sliding a picture
// about. Parts come out mirrored, facing the fighter, so the sun still falls from the top left.
import type { EnemyLook } from "./beasts";
import { rnd, shade } from "./paint";
import type { Rng } from "./paint";
import type { Sculpt } from "./props";
import { clamp, cloth, fbm, honed, metal, noise, plain, rgb, stone } from "./relief";
import type { Relief, Rgb, Skin } from "./relief";

/** Atlas pixels per unit for creature parts. */
export const PART_RES = 4;

export interface Part {
  /** drawn as `enemy_<name>.<id>` */
  id: string;
  w: number;
  h: number;
  /** the joint it hangs from, in units */
  ax: number;
  ay: number;
  sculpt: Sculpt;
  /** turned right round in use, so lit from overhead and left unmirrored */
  turns?: boolean;
}

// ---------- materials ----------

/** Animal colours: a little duller than the game's, and never so pale they burn out in the sun. */
function hide(c: string, dim = 0.76, keep = 0.82): Rgb {
  const [r, g, b] = rgb(c);
  const l = r * 0.3 + g * 0.59 + b * 0.11;
  const k = Math.min(1, dim / Math.max(0.1, l));
  const m = (v: number) => (l + (v - l) * keep) * k;
  return [m(r), m(g), m(b)];
}

export const mixed = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const times = (a: Rgb, k: number): Rgb => [a[0] * k, a[1] * k, a[2] * k];

export const flat = ([r, g, b]: Rgb, gloss = 0, rough = 0.2): Skin => (u, v, _h, o) => {
  const t = 1 + (fbm(u * 0.6, v * 0.6) - 0.5) * rough * 2;
  o.r = r * t;
  o.g = g * t;
  o.b = b * t;
  o.bump = 0;
  o.gloss = gloss;
};

/** Gives off its own light, so shade and dusk don't dull it. */
const lit = (color: string, k = 1.5): Skin => {
  const [r, g, b] = rgb(color);
  return (_u, _v, _h, o) => {
    o.r = r * k;
    o.g = g * k;
    o.b = b * k;
    o.bump = 0;
    o.gloss = 0;
  };
};

const BONE = plain("#a89c80", 0.3, 0.25);
const CLAW = plain("#2c2622", 0.6);

/** Overlapping scales in rows, each its own shade, with a darker saddle down the spine. */
function scales(color: Rgb, saddle: Rgb, size = 1.5): Skin {
  return (u, v, h, o) => {
    // the nearest scale in a staggered lattice, each domed and lapping the one behind it
    let d = 9;
    let own = 0;
    const row = Math.round(u / size);
    for (let i = row - 1; i <= row + 1; i++) {
      const off = i & 1 ? 0.5 : 0;
      const col = Math.round(v / size - off);
      const e = Math.hypot((u / size - i) * 0.85 - 0.12, v / size - off - col);
      if (e < d) {
        d = e;
        own = noise(i * 7.3 + 3, col * 5.1 + 9);
      }
    }
    const back = clamp((h - 6) * 0.22, 0, 0.75) * (0.6 + own * 0.5);
    const t = (0.72 + own * 0.42) * (1.12 - d * d * 1.5);
    o.r = (color[0] + (saddle[0] - color[0]) * back) * t;
    o.g = (color[1] + (saddle[1] - color[1]) * back) * t;
    o.b = (color[2] + (saddle[2] - color[2]) * back) * t;
    o.bump = 0.3 - d * d * 1.2;
    o.gloss = 0.3;
  };
}

/** Horny plate, mottled and shiny. */
function chitin(color: Rgb, seed: number): Skin {
  return (u, v, _h, o) => {
    const blot = fbm(u * 0.22 + seed, v * 0.22 + 3);
    const pit = noise(u * 1.9 + seed, v * 1.9);
    const t = 0.58 + blot * 0.75 + (pit - 0.5) * 0.18;
    o.r = color[0] * t;
    o.g = color[1] * t;
    o.b = color[2] * (t + (blot - 0.5) * 0.15);
    o.bump = (blot - 0.5) * 0.7 + (pit - 0.5) * 0.25;
    o.gloss = 0.75;
  };
}

/** Rotting or wrinkled skin. */
function wrinkled(color: Rgb, seed: number): Skin {
  return (u, v, _h, o) => {
    const blot = fbm(u * 0.17 + seed, v * 0.17);
    const fold = Math.abs(noise(u * 0.4 + seed, v * 0.75 + 7) - 0.5) * 2;
    const t = 0.55 + blot * 0.6 + fold * 0.24;
    o.r = color[0] * t * (1 + (blot - 0.5) * 0.2);
    o.g = color[1] * t;
    o.b = color[2] * t;
    o.bump = fold * 0.7 + (blot - 0.5) * 1.2;
    o.gloss = 0.14;
  };
}

// ---------- shapes ----------

/** x, half its width there, how tall it stands there */
export type Ring = [number, number, number];

const smooth = (k: number) => k * k * (3 - 2 * k);

/** The half width and height of a run of rings at x. */
export function girth(rings: Ring[], x: number): [number, number] {
  let i = 1;
  while (i < rings.length - 1 && x > rings[i][0]) i++;
  const [x0, w0, h0] = rings[i - 1];
  const [x1, w1, h1] = rings[i];
  const k = smooth(clamp((x - x0) / (x1 - x0), 0, 1));
  return [w0 + (w1 - w0) * k, h0 + (h1 - h0) * k];
}

/** A long rounded form lying along x: bodies, necks, muzzles, tails. */
export function tube(t: Relief, cy: number, rings: Ring[], skin: Skin, z0 = 0): void {
  const a = rings[0][0];
  const b = rings[rings.length - 1][0];
  const wide = Math.max(...rings.map((r) => r[1]));
  t.add((a + b) / 2, cy, (b - a) / 2, wide, 0, (u, v) => {
    const [w, h] = girth(rings, u + (a + b) / 2);
    const d = v / w;
    return Math.abs(d) > 1 ? NaN : z0 + Math.sqrt(1 - d * d) * h;
  }, skin);
}

/** Bent rods end to end, thinning toward the tip: horns, antlers, thorns, fingers. */
function horn(t: Relief, pts: [number, number, number][], r0: number, r1: number, skin: Skin): void {
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0, z0] = pts[i - 1];
    const [x1, y1, z1] = pts[i];
    const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.7));
    for (let k = 0; k <= steps; k++) {
      const f = k / steps;
      const r = r0 + (r1 - r0) * ((i - 1 + f) / (pts.length - 1));
      t.ball(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, r, r, r * 1.2, z0 + (z1 - z0) * f, skin);
    }
  }
}

/** Hair laid over what's built so far, hair by hair, lying back along the body. */
export function coat(t: Relief, r: Rng, n: number, box: [number, number, number, number], o: { len: number; wid?: number; cy: number; flare?: number; tint: (x: number, y: number) => Rgb; lift?: number; /** which way it lies, when that isn't straight back */ lie?: (x: number, y: number) => number }): void {
  const [x0, y0, x1, y1] = box;
  const { len, wid = 0.27, cy, flare = 0.1, tint, lift = 0.35, lie } = o;
  // hairs grow from the body, not from each other
  const under = t.cast();
  for (let i = 0; i < n; i++) {
    const x = x0 + r() * (x1 - x0);
    const y = y0 + r() * (y1 - y0);
    const z = under(x, y);
    if (z < 0.6) continue;
    // lie along the slope of the body, not flat across it
    const e = 0.7;
    const l = under(x - e, y) || z;
    const rr = under(x + e, y) || z;
    const u = under(x, y - e) || z;
    const d = under(x, y + e) || z;
    const tx = clamp((rr - l) / (2 * e), -1.1, 1.1);
    const ty = clamp((d - u) / (2 * e), -1.1, 1.1);
    const [cr, cg, cb] = tint(x, y);
    // tufts share a shade, single hairs vary a little
    const m = 0.74 + noise(x * 0.5 + 20, y * 0.9) * 0.4 + (r() - 0.5) * 0.2;
    t.leaf(x, y, z + lift * (0.5 + r() * 0.5), len * (0.7 + r() * 0.6), wid, (lie ? lie(x, y) : Math.PI - (y - cy) * flare) + (r() - 0.5) * 0.35, tx, ty, cr * m, cg * m, cb * m);
  }
}

/** Leaves and stems of whatever has taken root on it. */
function mossy(t: Relief, r: Rng, n: number, box: [number, number, number, number], color: string): void {
  const [cr, cg, cb] = times(hide(color, 0.42), 0.72);
  for (let i = 0; i < n; i++) {
    const x = box[0] + r() * (box[2] - box[0]);
    const y = box[1] + r() * (box[3] - box[1]);
    const z = t.at(x, y);
    if (z < 1 || noise(x * 0.28 + 40, y * 0.28 + 9) < 0.5) continue;
    const m = 0.5 + r() * 0.75;
    t.leaf(x, y, z + 0.3 + r() * 0.5, 0.7 + r() * 0.5, 0.45, r() * 6.3, 0, 0, cr * m, cg * m, cb * m);
  }
}

/** Briar canes grown through the back, thorns standing off them. */
function briars(t: Relief, r: Rng, x0: number, x1: number, cy: number, half: number, color: string): void {
  const cane = flat(mixed(hide(color, 0.3), [0.25, 0.17, 0.1], 0.45), 0.1);
  const [lr, lg, lb] = times(hide(color, 0.4), 0.72);
  for (let c = 0; c < 5; c++) {
    let x = x0 + r() * (x1 - x0) * 0.4;
    let y = cy + (r() - 0.5) * half;
    let a = (r() - 0.5) * 1.2;
    for (let i = 0; i < 16 && x < x1; i++) {
      const nx = x + Math.cos(a) * 1.5;
      const ny = y + Math.sin(a) * 1.5;
      const z = t.at(nx, ny);
      if (z < 2) break;
      t.ball(nx, ny, 0.95, 0.5, 0.9, z + 0.1, cane, a);
      t.ball((x + nx) / 2, (y + ny) / 2, 0.95, 0.5, 0.9, z + 0.1, cane, a);
      if (i % 2) {
        const b = a + (r() < 0.5 ? 1.2 : -1.2);
        t.leaf(nx + Math.cos(b) * 1.1, ny + Math.sin(b) * 1.1, z + 1.1, 0.95, 0.34, b, 0, 0, 0.46, 0.4, 0.28);
      }
      if (r() < 0.45) {
        const m = 0.7 + r() * 0.5;
        t.leaf(nx + (r() - 0.5) * 2, ny + (r() - 0.5) * 2, z + 1, 1.4, 0.75, r() * 6.3, 0, 0, lr * m, lg * m, lb * m);
      }
      x = nx;
      y = ny;
      a += (r() - 0.5) * 0.9 - (y - cy) * 0.06;
    }
  }
}

export function eye(t: Relief, x: number, y: number, z: number, r: number, magic?: string): void {
  if (magic) {
    t.ball(x, y, r * 1.5, r * 1.25, 1, z, flat(times(rgb(magic), 0.55)));
    t.ball(x, y, r, r * 0.8, 1, z + 0.5, lit(magic));
  } else t.ball(x, y, r, r * 0.85, 1.1, z, plain("#120c08", 1));
}

/** A cupped ear from its root, pointing along `a`. */
export function ear(t: Relief, x: number, y: number, len: number, wid: number, a: number, z: number, skin: Skin, inner: Skin): void {
  const shape = (l: number, w: number, dip: number) => (u: number, v: number) => {
    const k = (u / l + 1) / 2;
    const hw = w * Math.sqrt(Math.max(0, 1 - k)) * Math.min(1, 0.6 + k * 1.6);
    return hw <= 0 || Math.abs(v) > hw ? NaN : z + 1.5 - k * 1.4 - dip * (1 - (v / hw) ** 2);
  };
  const c = Math.cos(a);
  const s = Math.sin(a);
  t.add(x + (c * len) / 2, y + (s * len) / 2, len / 2, wid, a, shape(len / 2, wid, 0.5), skin);
  t.add(x + c * len * 0.46, y + s * len * 0.46, len * 0.34, wid * 0.55, a, (u, v) => shape(len * 0.34, wid * 0.55, 0.6)(u, v) + 0.5, inner);
}

// ---------- beasts on four legs ----------

export type Kin = "wolf" | "boar" | "hare" | "rat" | "lynx" | "bear" | "stag" | "bull";

export function kinOf(L: EnemyLook): Kin {
  const f = L.features;
  if (f.includes("tusks")) return "boar";
  if (f.includes("longEars")) return "hare";
  if (f.includes("antlers")) return "stag";
  if (f.includes("tuftEars")) return "lynx";
  if (f.includes("horns")) return "bull";
  if (f.includes("roundEars")) return L.size < 0.75 ? "rat" : "bear";
  return "wolf";
}

/** Half the body's length and width, and how heavy its legs are: the puppet hangs parts by these. */
export interface Build {
  L: number;
  W: number;
  leg: number;
  hoof?: boolean;
}

export const BUILDS: Record<Kin, Build> = {
  wolf: { L: 18, W: 6.4, leg: 1 },
  boar: { L: 17.5, W: 8.6, leg: 0.9, hoof: true },
  hare: { L: 13.5, W: 7, leg: 1.05 },
  rat: { L: 15, W: 6.2, leg: 0.75 },
  lynx: { L: 16, W: 6.6, leg: 1.2 },
  bear: { L: 18.5, W: 10.4, leg: 1.55 },
  stag: { L: 18.5, W: 6.6, leg: 0.85, hoof: true },
  bull: { L: 18, W: 8.8, leg: 1.1, hoof: true },
};

/** Room left round each part for the shade it throws on what's under it. */
const PAD = 5;

/** What it's coloured like at a point on its body, with its markings. */
function pelt(L: EnemyLook, B: Build, cx: number, cy: number): (x: number, y: number) => Rgb {
  const base = hide(L.color);
  const accent = hide(L.accent, 0.4);
  const f = new Set(L.features);
  const bare: Rgb = mixed(base, [0.44, 0.36, 0.28], 0.25);
  return (x, y) => {
    const v = Math.abs(y - cy) / B.W;
    const u = (x - cx) / B.L;
    // dark along the spine, paler low on the flanks
    let c = mixed(times(base, 0.66), mixed(base, bare, 0.5), clamp(v * 1.5, 0, 1));
    c = times(c, 1 + (noise(x * 0.16 + 3, y * 0.16) - 0.5) * 0.4);
    if (f.has("stripes") && Math.sin(u * 15 + Math.sin(v * 4) * 1.1) > 0.35 && v > 0.12) c = mixed(c, accent, 0.8);
    if (f.has("spots") && !f.has("antlers") && noise(x * 0.62 + 11, y * 0.62 + 4) > 0.68) c = mixed(c, accent, 0.75);
    if (f.has("bristles")) c = mixed(c, accent, clamp(0.75 - v * 1.6, 0, 1));
    return c;
  };
}

function beastBody(L: EnemyLook, K: Kin, seed: number): Part {
  const B = BUILDS[K];
  const w = B.L * 2 + PAD * 2 + 4;
  const h = B.W * 2 + PAD * 2;
  const cx = w / 2;
  const cy = h / 2;
  return {
    id: "body", w, h, ax: cx, ay: cy,
    sculpt: (t) => {
      const r = rnd(seed * 71 + 3);
      const f = new Set(L.features);
      const W = B.W;
      const at = (u: number) => cx + u * B.L;
      // the heavy ones carry it all in the shoulders, the runners are pinched at the waist
      const bulky = K === "bear" || K === "boar" || K === "bull";
      const heavyBack = K === "hare" ? 1.08 : bulky ? 0.76 : 0.92;
      const waist = K === "wolf" || K === "stag" || K === "lynx" ? 0.64 : bulky ? 0.82 : 0.86;
      const front = K === "hare" ? 0.76 : bulky ? 1.1 : 1;
      const rings: Ring[] = [
        [at(-1.06), W * 0.16, 3],
        [at(-0.94), W * 0.5, 6],
        [at(-0.6), W * heavyBack, 9.6],
        [at(-0.12), W * waist, 8.8],
        [at(0.28), W * (waist + front) * 0.5, 9.8],
        [at(0.58), W * front, 10.8],
        [at(0.86), W * front * 0.62, 9.2],
        [at(1.08), W * 0.36, 6.6],
      ];
      const tint = pelt(L, B, cx, cy);
      const under = flat(times(hide(L.color), 0.42));
      tube(t, cy, rings, under);
      // haunches and shoulder blades stand up under the coat
      for (const s of [-1, 1]) {
        t.ball(at(-0.6), cy + s * W * 0.5, B.L * 0.27, W * 0.46, 5.6, 5, under);
        t.ball(at(0.56), cy + s * W * 0.46 * front, B.L * 0.2, W * 0.42, 5.8, 5.6, under, -s * 0.25);
      }
      const shaggy = K === "bear" || K === "boar" || f.has("shell");
      coat(t, r, Math.round(B.L * B.W * 46), [0, 0, w, h], { len: shaggy ? 1.8 : 1.3, cy, tint, flare: 0.55 / W, lift: shaggy ? 0.6 : 0.35 });
      if (f.has("bristles")) {
        // a stiff crest down the back
        const [ar, ag, ab] = hide(L.accent, 0.2);
        for (let i = 0; i < 260; i++) {
          const x = at(-0.75 + r() * 1.7);
          const y = cy + (r() - 0.5) * 3.4;
          const m = 0.55 + r() * 1.1;
          t.leaf(x, y, t.at(x, y) + 0.8 + r(), 2.5, 0.34, Math.PI + (r() - 0.5) * 0.8, 0.25, 0, ar * m, ag * m, ab * m);
        }
      }
      if (f.has("ribs")) {
        // the hide has gone from its sides and the bone shows
        for (const s of [-1, 1])
          for (let i = 0; i < 5; i++) {
            const x = at(-0.2 + i * 0.13);
            horn(t, [[x, cy + s * W * 0.3, t.at(x, cy + s * W * 0.3) + 0.1], [x - 0.8, cy + s * W * 0.6, t.at(x - 0.8, cy + s * W * 0.6) + 0.1], [x - 0.4, cy + s * W * 0.8, t.at(x, cy + s * W * 0.78) * 0.85]], 0.62, 0.4, BONE);
          }
        for (let i = 0; i < 9; i++) t.ball(at(-0.55 + i * 0.13), cy, 0.85, 0.7, 1, t.at(at(-0.55 + i * 0.13), cy), BONE);
      }
      if (f.has("shell")) {
        // boulders of old growth on its back
        const plate = stone(L.accent, seed, 0.9);
        for (const [u, v, rad] of [[-0.05, 0, 0.62], [-0.5, -0.42, 0.42], [-0.5, 0.42, 0.42], [0.36, -0.42, 0.38], [0.36, 0.42, 0.38], [-0.78, 0, 0.36]] as const)
          t.boulder(at(u), cy + v * W, rad * W * 1.05, 7, r, plate, 7.6 - Math.abs(v) * 4, 9);
      }
      if (f.has("spines")) {
        const cane = flat(mixed(hide(L.accent, 0.36), [0.5, 0.42, 0.3], 0.5), 0.2);
        for (let i = 0; i < 46; i++) {
          const x = at(-0.82 + r() * 1.35);
          const y = cy + (r() - 0.5) * W * 1.35;
          const z = t.at(x, y);
          if (z < 3) continue;
          const out = (y - cy) * 0.28;
          horn(t, [[x, y, z - 0.3], [x - 2.6 - r() * 1.6, y + out, z + 2]], 0.46, 0.14, cane);
        }
      }
      if (f.has("thorns")) briars(t, r, at(-0.8), at(0.7), cy, W * 1.1, L.accent);
      if (f.has("moss")) mossy(t, r, 900, [at(-0.9), cy - W, at(0.75), cy + W], "#6a8a3c");
      if (f.has("antlers") && L.magic) {
        // stars caught in its coat
        for (let i = 0; i < 26; i++) {
          const x = at(-0.85 + r() * 1.6);
          const y = cy + (r() - 0.5) * W * 1.6;
          const z = t.at(x, y);
          if (z > 2) t.ball(x, y, 0.25 + r() * 0.35, 0.25 + r() * 0.3, 0.4, z + 0.4, lit(L.magic, 1.2 + r() * 0.5));
        }
      }
    },
  };
}

const SKULLS: Record<Kin, Ring[]> = {
  wolf: [[-7, 4, 5.5], [-2, 5.4, 8.6], [2.4, 5.3, 9.2], [6.2, 3.3, 7.4], [11.2, 2.2, 5.6], [13.6, 1.8, 4.8], [14.6, 0.7, 3.4]],
  boar: [[-7, 5.4, 7], [-1, 6.6, 9.8], [5, 5, 9], [11, 3.3, 7], [14.6, 2.7, 6.2], [15.6, 2.3, 5]],
  hare: [[-5, 2.8, 4.8], [-1, 4.4, 7.8], [3, 4.2, 8], [6.4, 2.7, 6.2], [8.4, 1.2, 4.4]],
  rat: [[-5.6, 3.4, 5], [-0.6, 4.4, 7.2], [4.4, 3.2, 6], [9.4, 1.5, 4], [11.4, 0.6, 3]],
  lynx: [[-6, 4.4, 6], [-1, 6, 9], [3, 5.4, 9], [6.4, 3, 7], [8.8, 2.3, 5.8], [9.8, 1.1, 4.4]],
  bear: [[-8, 6.2, 8], [-1.6, 7.8, 11], [3.6, 6.8, 10.6], [7, 4, 8.4], [11.6, 3.2, 7], [13.4, 2.2, 5.4]],
  stag: [[-7, 3.4, 6], [-1.6, 4, 8.4], [4, 3.5, 8], [10.6, 2.2, 6], [13.8, 1.9, 5.2], [15, 0.9, 4]],
  bull: [[-7, 5, 7], [-1, 6, 9.6], [4.6, 4.8, 9], [10.6, 3.2, 7], [14, 2.9, 6.2], [15.4, 1.8, 5]],
};

function beastHead(L: EnemyLook, K: Kin, seed: number): Part {
  const antlers = K === "stag";
  const ax = K === "hare" ? 24 : antlers ? 20 : 14;
  const w = ax + 16 + PAD;
  const h = antlers ? 58 : K === "bull" ? 40 : K === "hare" ? 26 : 30;
  const cy = h / 2;
  return {
    id: "head", w, h, ax, ay: cy,
    sculpt: (t) => {
      const r = rnd(seed * 37 + 11);
      const base = hide(L.color);
      const rings = SKULLS[K].map(([x, a, b]): Ring => [x + ax, a, b]);
      const under = flat(times(base, 0.42));
      const x = (v: number) => ax + v;
      tube(t, cy, rings, under, 1);
      if (K === "lynx" || K === "wolf") for (const s of [-1, 1]) t.ball(x(-1.4), cy + s * 4.4, 3.4, 2.6, 4, 3.4, under, s * 0.5);
      const cheek = mixed(base, [0.6, 0.55, 0.47], 0.35);
      const tint = (px: number, py: number): Rgb => {
        const v = Math.abs(py - cy) / 6;
        const u = px - ax;
        // a dark bridge down the nose, paler cheeks
        const c = mixed(times(base, u > 5 ? 0.6 : 0.8), cheek, clamp(v * 1.3 - 0.1, 0, 0.85));
        return L.features.includes("stripes") && Math.sin(u * 1.5) > 0.4 && v > 0.2 ? times(c, 0.5) : c;
      };
      coat(t, r, 4200, [x(-8), cy - 9, x(K === "boar" || K === "bull" ? 12 : 13), cy + 9], { len: 0.95, wid: 0.23, cy, flare: 0.13, tint, lift: 0.3 });
      const inner = flat(mixed([0.5, 0.32, 0.27], base, 0.35));
      const outer = flat(times(base, 0.72));
      for (const s of [-1, 1]) {
        if (K === "hare") ear(t, x(-2.4), cy + s * 2.3, 17, 2.5, Math.PI - s * 0.16, 8, outer, inner);
        else if (K === "rat") t.ball(x(-2), cy + s * 4.8, 3, 3.1, 2, 6, inner);
        else if (K === "bear") {
          t.ball(x(-3), cy + s * 6.6, 2.5, 2.6, 3, 7.4, outer);
          t.ball(x(-2.4), cy + s * 6.5, 1.4, 1.5, 1.2, 9.6, inner);
        } else if (K === "stag" || K === "bull") ear(t, x(-2.4), cy + s * 3.6, 7, 2, Math.PI / 2 * s + s * 0.35, 6.6, outer, inner);
        else if (K === "boar") ear(t, x(-1.6), cy + s * 5, 6, 2.5, s * 2.1, 8, outer, inner);
        else ear(t, x(-1.8), cy + s * 3.4, K === "lynx" ? 6.4 : 7.2, 2.7, s * 2.35, 8, outer, inner);
      }
      if (K === "lynx" || K === "wolf")
        // ruff
        for (let i = 0; i < 120; i++) {
          const s = r() < 0.5 ? -1 : 1;
          const c = times(cheek, 0.7 + r() * 0.5);
          t.leaf(x(-3.4 + r() * 3), cy + s * (4.4 + r() * 2.6), 5.6 + r() * 1.6, 2.2, 0.4, Math.PI - s * (0.9 + r() * 0.4), 0, 0, ...c);
        }
      if (K === "lynx") for (const s of [-1, 1]) for (let i = 0; i < 8; i++) t.leaf(x(-6.6) + r(), cy + s * (8.2 + r()), 8.4, 1.8, 0.24, s * 2.3 + (r() - 0.5) * 0.4, 0, 0, 0.07, 0.06, 0.05);
      const tip = rings[rings.length - 1][0];
      if (K === "boar") {
        t.ball(tip - 0.3, cy, 1.5, 3, 5.4, 1.4, flat([0.36, 0.22, 0.18], 0.35));
        for (const s of [-1, 1]) {
          t.ball(tip + 0.4, cy + s * 1.1, 0.5, 0.6, 0.8, 5.4, plain("#140c0a"));
          horn(t, [[x(10), cy + s * 3, 4.6], [x(13), cy + s * 5.4, 6], [x(15.4), cy + s * 5.9, 8]], 0.85, 0.3, BONE);
        }
      } else t.ball(tip - 0.9, cy, 1.05, K === "bear" || K === "bull" ? 1.8 : 1.15, 1.8, rings[rings.length - 2][2] - 0.6, flat(K === "rat" ? [0.5, 0.3, 0.28] : [0.06, 0.045, 0.04], 0.9));
      if (K === "rat" || K === "lynx" || K === "hare")
        for (const s of [-1, 1]) for (let i = 0; i < 4; i++) t.leaf(tip - 2.4, cy + s * 3, 6, 3.2, 0.09, s * (1.2 + i * 0.22), 0, 0, 0.62, 0.58, 0.52);
      const ex = K === "stag" || K === "bull" ? 3 : K === "boar" ? 5 : K === "bear" ? 5.6 : 4.2;
      const [ew] = girth(rings, x(ex));
      for (const s of [-1, 1]) eye(t, x(ex), cy + s * ew * 0.72, t.at(x(ex), cy + s * ew * 0.72) + 0.2, K === "hare" || K === "rat" ? 1.05 : 0.85, antlers ? undefined : L.magic);
      if (antlers)
        for (const s of [-1, 1]) {
          const y = (v: number) => cy + s * v;
          const bone = plain("#94866a", 0.2, 0.35);
          horn(t, [[x(0), y(2.4), 9], [x(-4.4), y(8), 13], [x(-7), y(15.4), 16], [x(-3.4), y(22.4), 18], [x(1.4), y(24.6), 18]], 1.15, 0.36, bone);
          horn(t, [[x(-2.6), y(6), 12], [x(3.4), y(8.6), 14], [x(6.4), y(8.2), 15]], 0.8, 0.26, bone);
          horn(t, [[x(-6.2), y(12.8), 15], [x(-0.4), y(15.2), 17], [x(2.6), y(14.6), 17]], 0.75, 0.24, bone);
          horn(t, [[x(-6), y(17.4), 16], [x(-11), y(21.4), 17]], 0.7, 0.24, bone);
          if (L.magic) for (const [a, b] of [[1.4, 24.6], [6.4, 8.2], [2.6, 14.6], [-11, 21.4]]) t.ball(x(a), y(b), 0.7, 0.7, 1, 19, lit(L.magic, 1.6));
        }
      if (K === "bull")
        for (const s of [-1, 1]) horn(t, [[x(-1), cy + s * 4.4, 9], [x(-3), cy + s * 9.6, 11], [x(1), cy + s * 13.6, 12.4], [x(7), cy + s * 13, 13]], 1.75, 0.3, plain("#5c5548", 0.5, 0.4));
      if (L.features.includes("moss")) mossy(t, r, 160, [x(-6), cy - 6, x(3), cy + 6], "#6a8a3c");
      if (L.features.includes("thorns")) briars(t, r, x(-6), x(2), cy, 5, L.accent);
    },
  };
}

function beastTail(L: EnemyLook, K: Kin, seed: number): Part {
  const f = new Set(L.features);
  const kind = f.has("bushyTail") ? "bushy" : f.has("thinTail") ? "thin" : f.has("puffTail") ? "puff" : "short";
  const len = { bushy: 23, thin: K === "rat" ? 32 : 26, puff: 6, short: 8 }[kind];
  const fat = { bushy: 3.6, thin: K === "rat" ? 1.05 : 1.7, puff: 3.8, short: 2.6 }[kind];
  const w = len + PAD * 2;
  const h = fat * 2 + PAD * 2;
  return {
    id: "tail", w, h, ax: w - PAD, ay: h / 2,
    sculpt: (t) => {
      const r = rnd(seed * 17 + 7);
      const cy = h / 2;
      const base = kind === "puff" ? ([0.52, 0.49, 0.44] as Rgb) : hide(L.color);
      const x = (k: number) => PAD + k * len;
      const bald = K === "rat";
      const skin = bald ? wrinkled(hide(L.accent, 0.4), 3) : flat(times(base, 0.45));
      const rings: Ring[] =
        kind === "bushy" ? [[x(0), 0.4, 2], [x(0.16), fat * 0.6, 4], [x(0.48), fat, 6], [x(0.8), fat * 0.66, 5.4], [x(1), fat * 0.5, 5]]
        : kind === "thin" ? [[x(0), 0.35, 1.4], [x(0.4), fat * 0.72, 2.6], [x(1), fat, 4.6]]
        : [[x(0), fat * 0.3, 2.4], [x(0.4), fat, 6], [x(1), fat * 0.6, 5.4]];
      tube(t, cy, rings, skin);
      if (bald) return;
      const dark = times(base, 0.55);
      coat(t, r, Math.round(len * fat * 60), [0, 0, w, h], {
        len: kind === "bushy" ? 2 : 1.3, cy, flare: kind === "bushy" ? 0.16 : 0.1, lift: 0.5,
        tint: (px, py) => mixed(base, dark, clamp(kind === "bushy" ? 0.8 - ((px - PAD) / len) * 1.6 : 0.6 - Math.abs(py - cy) * 0.3, 0, 1)),
      });
    },
  };
}

const LEG_LEN = 11;
function beastLeg(L: EnemyLook, B: Build, seed: number): Part {
  const w = LEG_LEN + 6;
  const h = 12;
  return {
    id: "leg", w, h, ax: 3, ay: h / 2,
    sculpt: (t) => {
      const base = times(hide(L.color), 0.8);
      const k = B.leg;
      tube(t, h / 2, [[1.4, 1.8 * k, 4.4], [4, 2.7 * k, 5.6], [9, 1.9 * k, 4], [w - 1.4, 1.5 * k, 3]], flat(times(base, 0.5)));
      coat(t, rnd(seed + 5), 1100, [0, 0, w, h], { len: 1, wid: 0.24, cy: h / 2, tint: () => base, lift: 0.3 });
    },
    turns: true,
  };
}

function beastPaw(L: EnemyLook, B: Build, seed: number): Part {
  const w = 14;
  const h = 11;
  return {
    id: "paw", w, h, ax: 5.4, ay: h / 2,
    sculpt: (t) => {
      const cy = h / 2;
      const base = times(hide(L.color), 0.74);
      const k = Math.min(1.35, B.leg);
      const skin = flat(times(base, 0.55));
      if (B.hoof) {
        for (const s of [-1, 1]) t.ball(8, cy + s * 0.95 * k, 2.5, 1.05 * k, 2.4, 0.3, CLAW, s * 0.08);
        t.ball(5.4, cy, 2.3 * k, 1.7 * k, 3.4, 0.4, skin);
      } else {
        t.ball(5.8, cy, 2.9 * k, 2.3 * k, 3.2, 0.2, skin);
        for (const s of [-1.6, -0.55, 0.55, 1.6]) {
          const y = cy + s * 1.05 * k;
          const x = 8.4 - Math.abs(s) * 0.6;
          t.ball(x, y, 1.5, 0.85 * k, 2.4, 0.3, skin);
          t.leaf(x + 1.9, y, 1.6, 1.1, 0.32, s * 0.1, 0, 0, 0.16, 0.13, 0.11);
        }
      }
      coat(t, rnd(seed + 9), 600, [0, 0, 8.4, h], { len: 0.8, wid: 0.23, cy, tint: () => base, lift: 0.25 });
    },
    turns: true,
  };
}

// ---------- lizards and wyrms ----------

export const LIZARD: Build = { L: 14.5, W: 7, leg: 1 };
export const WYRM: Build = { L: 16.5, W: 7.8, leg: 1.2 };

function reptile(L: EnemyLook, seed: number): Part[] {
  const wyrm = L.plan === "wyrm";
  const B = wyrm ? WYRM : LIZARD;
  const base = hide(L.color, 0.42, 0.62);
  const saddle = hide(L.accent, 0.34, 0.7);
  const skin = scales(base, wyrm ? times(saddle, 0.8) : mixed(times(base, 0.55), saddle, 0.35), wyrm ? 1.7 : 1.3);
  const horny = plain(shade(L.accent, wyrm ? 0.12 : -0.2), 0.45, 0.4);
  const w = B.L * 2 + PAD * 2 + 4;
  const h = B.W * 2 + PAD * 2;
  const spine = (t: Relief, x0: number, x1: number, cy: number, step: number, size: number) => {
    for (let x = x0; x < x1; x += step) {
      const z = t.at(x, cy);
      if (z < 1) continue;
      const k = size * (0.75 + 0.5 * Math.sin(((x - x0) / (x1 - x0)) * Math.PI));
      t.add(x, cy, 1.5 * k, 0.8 * k, 0, (u, v) => {
        const d = Math.abs(u) / (1.5 * k) + Math.abs(v) / (0.8 * k);
        return d > 1 ? NaN : z + (1 - d) * 3.2 * k;
      }, horny);
    }
  };
  const spots = (t: Relief, r: Rng, box: [number, number, number, number], n: number) => {
    if (!L.features.includes("spots") || !L.magic) return;
    for (let i = 0; i < n; i++) {
      const x = box[0] + r() * (box[2] - box[0]);
      const y = box[1] + r() * (box[3] - box[1]);
      const z = t.at(x, y);
      if (z < 2.4) continue;
      const s = 0.5 + r() * 0.75;
      t.ball(x, y, s * 1.5, s * 1.3, 0.3, z, flat(times(rgb(L.magic), 0.45)));
      t.ball(x, y, s, s * 0.85, 0.5, z + 0.2, lit(L.magic, 1.1));
    }
  };
  const parts: Part[] = [
    {
      id: "body", w, h, ax: w / 2, ay: h / 2,
      sculpt: (t) => {
        const r = rnd(seed * 3 + 1);
        const cy = h / 2;
        const at = (u: number) => w / 2 + u * B.L;
        tube(t, cy, [[at(-1.08), B.W * 0.4, 5.4], [at(-0.62), B.W * 0.72, 7.4], [at(0), B.W, 9], [at(0.5), B.W * 0.86, 9.4], [at(0.82), B.W * 0.52, 8], [at(1.1), B.W * 0.44, 7]], skin);
        for (const s of [-1, 1]) {
          t.ball(at(0.52), cy + s * B.W * 0.62, 4, 2.8, 4.4, 4.4, skin);
          t.ball(at(-0.6), cy + s * B.W * 0.5, 4.2, 2.8, 4, 3.8, skin);
        }
        spots(t, r, [at(-0.9), cy - B.W, at(0.8), cy + B.W], 26);
        spine(t, at(-1), at(1.05), cy, 2.5, wyrm ? 1.25 : 0.95);
      },
    },
    {
      id: "tail", w: 42, h: 20, ax: 42 - PAD, ay: 10,
      sculpt: (t) => {
        tube(t, 10, [[4, 0.4, 1.4], [14, 1.5, 3], [28, 2.9, 4.8], [38, B.W * 0.42, 5.4]], skin);
        spots(t, rnd(seed + 8), [6, 5, 36, 15], 10);
        spine(t, 9, 37, 10, 2.5, wyrm ? 1 : 0.75);
        if (wyrm) t.add(6, 10, 4.6, 3.6, 0, (u, v) => { const d = Math.abs(u) / 4.6 + Math.abs(v) / 3.6; return d > 1 ? NaN : 1.4 + (1 - d) * 2.2; }, horny);
      },
    },
    {
      id: "head", w: 40, h: 28, ax: 12, ay: 14,
      sculpt: (t) => {
        const x = (v: number) => 12 + v;
        const cy = 14;
        const long = wyrm ? 1.12 : 1;
        tube(t, cy, [[x(-6), 3.4, 6], [x(-1), 5, 8.4], [x(4), 5.4, 8.8], [x(9 * long), 3.8, 7], [x(15 * long), 2.7, 5.6], [x(17.4 * long), 1.2, 4]], skin, 0.6);
        // brow ridges, and a seam where the jaw meets
        for (const s of [-1, 1]) {
          t.ball(x(3), cy + s * 3.5, 3.4, 1.3, 2.4, 7.2, skin, s * 0.25);
          eye(t, x(4.6), cy + s * 4.1, 7.4, 0.95, L.magic ?? "#e0b040");
          t.ball(x(14.6 * long), cy + s * 1.2, 0.6, 0.42, 0.5, 5.6, plain("#0c0808"));
          if (wyrm || L.features.includes("horns")) {
            horn(t, [[x(-1), cy + s * 3.4, 8.6], [x(-6), cy + s * 7, 11], [x(-10.4), cy + s * 7.6, 12.6]], 1.35, 0.25, plain("#8d8168", 0.4, 0.4));
            horn(t, [[x(1), cy + s * 5, 6], [x(-2.4), cy + s * 8.6, 7]], 0.85, 0.2, plain("#8d8168", 0.4, 0.4));
          }
        }
        spine(t, x(-4), x(6), cy, 2.4, 0.8);
      },
    },
    {
      id: "leg", w: 17, h: 11, ax: 3, ay: 5.5, turns: true,
      sculpt: (t) => tube(t, 5.5, [[1.2, 2, 4], [4, 2.6 * B.leg, 5], [9, 1.7 * B.leg, 3.8], [15.6, 1.4 * B.leg, 3]], skin),
    },
    {
      id: "paw", w: 14, h: 13, ax: 4, ay: 6.5, turns: true,
      sculpt: (t) => {
        t.ball(4.6, 6.5, 2.5, 2.2, 3, 0, skin);
        for (const a of [-0.75, -0.25, 0.25, 0.75]) {
          const c = Math.cos(a);
          const s = Math.sin(a);
          t.rod(4.6, 6.5, 4.6 + c * 4.6, 6.5 + s * 4.6, 0.75, 0.4, skin, 0.7);
          t.leaf(4.6 + c * 5.6, 6.5 + s * 5.6, 1.5, 1.3, 0.36, a, 0, 0, 0.14, 0.11, 0.1);
        }
      },
    },
  ];
  if (L.features.includes("wings")) parts.push(...wings(L, 1));
  return parts;
}

/** Skin stretched over long fingers, one sprite a side. Their joints are at the shoulder. */
function wings(L: EnemyLook, size: number): Part[] {
  const skin = hide(L.accent, 0.3, 0.6);
  const edge = mixed(skin, hide(L.color, 0.42, 0.6), 0.6);
  const bone = flat(times(hide(L.color, 0.34, 0.6), 0.8), 0.2);
  const w = 46 * size;
  const h = 46 * size;
  return [-1, 1].map((s): Part => {
    const y = (v: number) => (s > 0 ? PAD + v * size : h - PAD - v * size);
    const x = (v: number) => (33 + v) * size;
    const root: [number, number] = [x(0), y(0)];
    const elbow: [number, number] = [x(-5), y(11)];
    const wrist: [number, number] = [x(6), y(20)];
    const tips: [number, number][] = [[x(2), y(37)], [x(-12), y(33)], [x(-22), y(23)], [x(-24), y(10)]];
    // the outline, its trailing edge scalloped between the fingers
    const rim: [number, number][] = [root, elbow, wrist, tips[0]];
    const hub: [number, number] = [x(-3), y(10)];
    const ends = [...tips, [x(-11), y(0)] as [number, number]];
    for (let i = 1; i < ends.length; i++)
      for (let k = 1; k <= 6; k++) {
        const f = k / 6;
        const px = ends[i - 1][0] + (ends[i][0] - ends[i - 1][0]) * f;
        const py = ends[i - 1][1] + (ends[i][1] - ends[i - 1][1]) * f;
        const pull = Math.sin(f * Math.PI) * 0.17;
        rim.push([px + (hub[0] - px) * pull, py + (hub[1] - py) * pull]);
      }
    const inside = (px: number, py: number) => {
      let on = false;
      for (let i = 0, j = rim.length - 1; i < rim.length; j = i++) {
        const [ax, ay] = rim[i];
        const [bx, by] = rim[j];
        if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) on = !on;
      }
      return on;
    };
    return {
      id: s < 0 ? "wingl" : "wingr", w, h, ax: root[0], ay: root[1],
      sculpt: (t) => {
        t.add(w / 2, h / 2, w / 2, h / 2, 0, (u, v) => {
          const px = u + w / 2;
          const py = v + h / 2;
          if (!inside(px, py)) return NaN;
          // billows between the fingers
          const a = Math.atan2(py - wrist[1], px - wrist[0]);
          return 2.4 + Math.sin(a * 9) * 0.55 + fbm(px * 0.12, py * 0.12) * 1.6;
        }, (u, v, _h, o) => {
          const far = clamp(Math.hypot(u + w / 2 - root[0], v + h / 2 - root[1]) / (36 * size), 0, 1);
          // veins run out from the wrist
          const a = Math.atan2(v + h / 2 - wrist[1], u + w / 2 - wrist[0]);
          const vein = noise(a * 14 + 60, far * 5) > 0.7 ? 0.82 : 1;
          const m = (0.62 + fbm(u * 0.2, v * 0.2) * 0.75) * vein;
          const c = mixed(skin, edge, far);
          o.r = c[0] * m;
          o.g = c[1] * m;
          o.b = c[2] * m;
          o.bump = vein < 1 ? 0.12 : 0;
          o.gloss = 0.12;
        });
        const line = (pts: [number, number][], r0: number, r1: number) => horn(t, pts.map(([a, b]) => [a, b, 3.4]), r0 * size, r1 * size, bone);
        line([root, elbow, wrist], 1.9, 1.35);
        for (const p of tips) line([wrist, [(wrist[0] + p[0]) / 2 + 0.6, (wrist[1] + p[1]) / 2], p], 0.95, 0.3);
        t.leaf(wrist[0] + 1.6, wrist[1], 5.4, 2.2, 0.6, -0.5 * s, 0, 0, 0.5, 0.45, 0.36);
      },
    };
  });
}

// ---------- those that walk upright ----------

/** Made to the same measure as the camp's people, so the same body moves them. */
function upright(L: EnemyLook, seed: number): Part[] {
  const f = new Set(L.features);
  const base = times(hide(L.color, 0.42, 0.68), 0.86);
  const mail = f.has("armor");
  const flesh = wrinkled(base, seed);
  const steel = metal("#70737c", 0.45, seed);
  const dark = metal("#4c4e58", 0.3, seed + 4);
  const skin = mail ? steel : flesh;
  const parts: Part[] = [
    {
      id: "chest", w: 34, h: 38, ax: 17, ay: 19, turns: true,
      sculpt: (t) => {
        const r = rnd(seed * 5 + 1);
        const cx = 15.4;
        const cy = 19;
        t.ball(cx - 0.8, cy, 5.8, 9.8, 9, 0, skin);
        if (mail) {
          for (const s of [-1, 1]) {
            // three lames over each shoulder
            for (const [d, rx, ry, z] of [[0, 4.2, 3.4, 7], [2, 4.4, 3.2, 5.6], [3.8, 4, 2.8, 4]]) t.ball(cx + 0.2, cy + s * (7 + d), rx, ry, 4.4, z - 1.5, s * d > 0 && d === 2 ? dark : steel);
            t.ball(cx + 0.4, cy + s * 7.2, 1, 1, 1.4, 9.8, plain("#8a6a34", 0.7));
          }
          t.slab(cx - 1, cy, 1.1, 6, 10, dark, { bevel: 0.8 });
          // what's left of a cloak
          t.add(cx - 6, cy, 4.6, 10, 0, (u, v) => {
            const cut = -3.8 + noise(v * 0.5 + 4, 2) * 3.4;
            return u < cut || Math.abs(v) > 9 + u * 0.3 ? NaN : 4 + u * 0.75 + Math.sin(v * 1.1) * 0.7;
          }, cloth("#4c2230", 1.2, 4));
          return;
        }
        for (const s of [-1, 1]) t.ball(cx, cy + s * 7, 4.4, 4.2, 8, 0.8, skin);
        // the spine stands out of a bent back
        for (let i = 0; i < 6; i++) t.ball(cx - 5.4 + i * 1.7, cy + Math.sin(i) * 0.3, 0.9, 1.1, 1.3, t.at(cx - 5.4 + i * 1.7, cy) - 0.3, f.has("ribs") ? BONE : skin);
        if (f.has("ribs"))
          for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
            const x = cx - 4 + i * 2.1;
            horn(t, [[x, cy + s * 1.6, t.at(x, cy + s * 1.6)], [x - 0.8, cy + s * 4, t.at(x - 0.8, cy + s * 4)], [x, cy + s * 6, t.at(x, cy + s * 6) - 0.4]], 0.5, 0.32, BONE);
          }
        if (f.has("moss")) mossy(t, r, 620, [cx - 7, cy - 11, cx + 5, cy + 11], "#6a8a3c");
        if (f.has("thorns")) {
          briars(t, r, cx - 6, cx + 5, cy, 14, L.accent);
          for (let i = 0; i < 14; i++) {
            const a = (i / 14) * 6.283;
            horn(t, [[cx + Math.cos(a) * 4.8, cy + Math.sin(a) * 9.4, 5], [cx + Math.cos(a) * 7.8, cy + Math.sin(a) * 13.4, 6.4]], 0.85, 0.15, flat(times(hide(L.accent, 0.3), 1.1), 0.2));
          }
          mossy(t, r, 500, [cx - 7, cy - 11, cx + 5, cy + 11], "#5a8038");
        }
      },
    },
    {
      id: "head", w: 28, h: 30, ax: 14, ay: 15, turns: true,
      sculpt: (t) => {
        const cx = 14;
        const cy = 15;
        if (mail) {
          t.ball(cx, cy, 5, 4.5, 7, 7, steel);
          t.ball(cx + 3, cy, 2.8, 3.8, 5, 6.4, dark);
          t.slab(cx + 4.1, cy, 0.7, 3.2, 11.6, plain("#08080a"), { bevel: 0.2, corner: 0.4 });
          for (const s of [-1, 1]) t.ball(cx + 4.3, cy + s * 1.5, 0.55, 0.7, 0.6, 11.4, lit(L.magic ?? "#fff"));
          t.slab(cx - 0.6, cy, 4.4, 0.55, 14.6, dark, { bevel: 0.5 });
          const r = rnd(7);
          for (let i = 0; i < 110; i++) t.leaf(cx - 2 - r() * 6.5, cy + (r() - 0.5) * 2.4, 13.5 - r() * 2, 2.6, 0.4, Math.PI + (r() - 0.5) * 0.5, 0.3, 0, 0.36 * (0.5 + r() * 0.8), 0.08, 0.13);
          return;
        }
        t.ball(cx + 0.2, cy, 4.9, 4.5, 6.6, 6.6, skin);
        t.ball(cx + 3.6, cy, 2.3, 2.8, 3.8, 6.8, skin);
        for (const s of [-1, 1]) {
          t.ball(cx + 2.4, cy + s * 2, 1.9, 1.1, 1.4, 11.2, skin, s * 0.4);
          eye(t, cx + 4, cy + s * 2, 9.7, 0.75, L.magic);
          if (!f.has("horns")) ear(t, cx - 0.6, cy + s * 4, 4.6, 1.4, s * 1.95, 7.4, skin, flat([0.2, 0.12, 0.1]));
          if (f.has("horns")) horn(t, [[cx + 0.6, cy + s * 3, 11.6], [cx - 1, cy + s * 6.6, 13.4], [cx - 5.6, cy + s * 8.4, 15]], 1.25, 0.24, plain(f.has("thorns") ? "#5c4c30" : "#7c7058", 0.3, 0.4));
        }
        if (f.has("moss") || f.has("thorns")) mossy(t, rnd(seed), 200, [cx - 5, cy - 4, cx + 2, cy + 4], "#6a8a3c");
      },
    },
    {
      id: "arm", w: 14, h: 9, ax: 7, ay: 4.5, turns: true,
      sculpt: (t) => {
        t.rod(3, 4.5, 10.6, 4.5, mail ? 2.4 : 2.1, 0, skin, 0.86);
        t.ball(3, 4.5, 2.6, 2.8, 5.2, 0, skin);
        if (mail) t.ball(10.6, 4.5, 2, 2.6, 5.4, 0.4, dark);
      },
    },
    {
      id: "hand", w: 16, h: 11, ax: 6.6, ay: 5.5, turns: true,
      sculpt: (t) => {
        t.rod(2.4, 5.5, 9.4, 5.5, mail ? 2.2 : 1.7, 0, skin, 0.84);
        t.ball(10, 5.5, 2, 2.2, 3.8, 0, mail ? dark : skin);
        if (mail) for (let i = -1; i <= 1; i++) t.ball(11.2, 5.5 + i * 1.3, 1.1, 0.7, 1.8, 2.2, steel);
        else for (let i = -1; i <= 1; i++) {
          t.rod(10.4, 5.5 + i * 1.2, 12.4, 5.5 + i * 1.8, 0.62, 0.7, skin, 0.8);
          t.leaf(13.4, 5.5 + i * 2, 2, 1.5, 0.36, i * 0.18, 0, 0, 0.5, 0.45, 0.35);
        }
      },
    },
    {
      id: "boot", w: 14, h: 9, ax: 6, ay: 4.5, turns: true,
      sculpt: (t) => {
        t.ball(7.4, 4.5, 4.6, 2.2, 3.2, 0.3, mail ? dark : skin);
        t.ball(3.8, 4.5, 2.8, 2.6, 5, 0.8, skin);
        if (!mail) for (let i = -1; i <= 1; i++) t.leaf(12, 4.5 + i * 1.3, 1.6, 1.2, 0.35, 0, 0, 0, 0.5, 0.45, 0.35);
      },
    },
  ];
  if (mail)
    parts.push({
      id: "blade", w: 48, h: 14, ax: 6, ay: 7, turns: true,
      sculpt: (t) => blade(t, 7, 6, 44, 1.75, "#7c828c", L.magic),
    });
  if (f.has("wings")) parts.push(...wings(L, 0.62));
  return parts;
}

/** A sword along +x: pommel, wrapped grip, cross and a fullered blade. Its grip starts at `x0`. */
export function blade(t: Relief, cy: number, x0: number, x1: number, half: number, color: string, runes?: string): void {
  const hilt = x0 + half * 3.6;
  t.ball(x0 - half * 1.1, cy, half * 0.85, half * 0.85, 1.9, 0.6, metal("#8a6a34", 0.7));
  t.rod(x0 - half * 0.5, cy, hilt, cy, half * 0.52, 0.5, (u, v, _h, o) => {
    const wrap = Math.sin(u * 5 + v * 1.4);
    const k = 0.75 + wrap * 0.25;
    o.r = 0.27 * k;
    o.g = 0.17 * k;
    o.b = 0.1 * k;
    o.bump = wrap * 0.22;
    o.gloss = 0.1;
  });
  const steel = honed(color, 0.9, 3, 0.72);
  t.add((hilt + x1) / 2, cy, (x1 - hilt) / 2, half, 0, (u, v) => {
    const k = (u / ((x1 - hilt) / 2) + 1) / 2;
    // straight, then drawn in to a point
    const hw = half * (1 - k * 0.22) * Math.min(1, (1 - k) * 6);
    const d = Math.abs(v) / hw;
    if (hw <= 0 || d > 1) return NaN;
    return 1.2 + (d > 0.28 ? (1 - d) * 1.15 : 0.5) * Math.min(1, hw);
  }, steel);
  if (runes) for (let i = 0; i < 5; i++) t.ball(hilt + 5 + i * 3.4, cy, 0.9, 0.35, 0.4, 2, lit(runes, 1.2));
  t.slab(hilt, cy, half * 0.42, half * 2.3, 3.2, metal("#8a6a34", 0.7, 5), { bevel: 0.6, corner: half * 0.4 });
}

// ---------- spirits ----------

function spirit(L: EnemyLook, seed: number): Part[] {
  const base = hide(L.color, 0.74, 0.7);
  const deep = hide(L.accent, 0.22, 0.66);
  const w = 52;
  const h = 40;
  const cy = h / 2;
  const shroud: Skin = (u, v, _h, o) => {
    // folds running back from the shoulders, thinning to threads
    const back = clamp((u + 20) / 40, 0, 1);
    const f = noise(u * 0.07 + seed, v * 0.5 + seed);
    const fine = noise(u * 0.13, v * 1.5 + seed);
    const m = 0.46 + f * 0.85 + (fine - 0.5) * 0.5;
    const c = mixed(deep, base, 0.25 + back * 0.75);
    o.r = c[0] * m;
    o.g = c[1] * m;
    o.b = c[2] * m;
    o.bump = f * 2.4 + fine * 0.9;
    o.gloss = 0.05;
  };
  return [
    {
      id: "body", w, h, ax: w - 14, ay: cy,
      sculpt: (t) =>
        t.add(w / 2, cy, w / 2 - 3, h / 2 - 3, 0, (u, v) => {
          const x = u + w / 2;
          const k = clamp((x - 4) / (w - 9), 0, 1);
          // torn into strips toward the back
          const strip = noise(v * 0.42 + seed * 3, 5) * 0.62 + noise(v * 1.3 + seed, 8) * 0.16;
          if (k < strip - 0.12) return NaN;
          const half = 15.5 * Math.sin(Math.min(1, (1 - k) * 3.2 + 0.05) * (Math.PI / 2)) * (0.8 + k * 0.2);
          const d = v / half;
          return Math.abs(d) > 1 ? NaN : 0.8 + Math.sqrt(1 - d * d) * (3 + k * 6);
        }, shroud),
    },
    {
      id: "head", w: 26, h: 24, ax: 11, ay: 12,
      sculpt: (t) => {
        // a hood drawn to a point behind, open in front on nothing much
        tube(t, 12, [[2, 0.8, 5], [6, 3.4, 8], [11, 6, 11], [15, 6.2, 10.4], [18.4, 4.6, 7], [19.4, 3, 4]], shroud, 1);
        t.ball(17.4, 12, 3.2, 4.3, 1.2, 9.4, flat(times(deep, 0.14)));
        for (const s of [-1, 1]) eye(t, 18, 12 + s * 1.9, 10.4, 0.8, L.magic ?? "#fff");
      },
    },
    {
      id: "arm", w: 24, h: 12, ax: 4, ay: 6,
      sculpt: (t) => {
        tube(t, 6, [[2, 2.6, 4], [8, 3, 4.4], [13, 2.2, 3.4]], shroud);
        const bone = flat(mixed([0.5, 0.48, 0.44], base, 0.35), 0.25);
        t.rod(12, 6, 16, 6, 0.95, 0.8, bone, 0.9);
        for (const a of [-0.55, -0.18, 0.18, 0.55]) horn(t, [[16, 6, 1.4], [18.6, 6 + a * 3.4, 2], [21, 6 + a * 3, 1.2]], 0.62, 0.2, bone);
      },
    },
  ];
}

// ---------- golems ----------

function golem(L: EnemyLook, seed: number): Part[] {
  const f = new Set(L.features);
  const roots = f.has("roots");
  const tone = (k: number, n: number) => stone(shade(L.color, k), seed + n, f.has("moss") ? 0.75 : 0);
  /** cracks with something hot behind them */
  const cracks = (t: Relief, r: Rng, cx: number, cy: number, R: number, n: number) => {
    if (!f.has("cracks") || !L.magic) return;
    const top = t.cast();
    const hot = lit(L.magic, 1.15);
    const warm = flat(times(rgb(L.magic), 0.38));
    for (let i = 0; i < n; i++) {
      let a = r() * 6.283;
      let x = cx + Math.cos(a) * R * r() * 0.8;
      let y = cy + Math.sin(a) * R * r() * 0.8;
      for (let k = 0; k < 18; k++) {
        const z = top(x, y);
        if (z < 2.4) break;
        t.ball(x, y, 0.7, 0.7, 0.12, z - 0.02, warm);
        t.ball(x, y, 0.3, 0.3, 0.2, z + 0.04, hot);
        a += (r() - 0.5) * 1.5;
        x += Math.cos(a) * 0.5;
        y += Math.sin(a) * 0.5;
      }
    }
  };
  const vines = (t: Relief, r: Rng, cx: number, cy: number, R: number, n: number) => {
    if (!roots) return;
    const top = t.cast();
    const rope = flat([0.25, 0.17, 0.1], 0.05, 0.5);
    for (let i = 0; i < n; i++) {
      let a = r() * 6.283;
      let x = cx - Math.cos(a) * R * 0.75;
      let y = cy - Math.sin(a) * R * 0.75;
      for (let k = 0; k < 34; k++) {
        const z = top(x, y);
        if (z < 0.5) break;
        t.ball(x, y, 0.9, 0.9, 1.1, z - 0.1, rope);
        a += (r() - 0.5) * 0.5;
        x += Math.cos(a) * 0.7;
        y += Math.sin(a) * 0.7;
      }
    }
  };
  const lump = (id: string, size: number, R: number, tall: number, k: number, n: number, extra?: (t: Relief, r: Rng, c: number) => void): Part => ({
    id, w: size, h: size, ax: size / 2, ay: size / 2, turns: true,
    sculpt: (t) => {
      const r = rnd(seed * 13 + n * 7);
      t.boulder(size / 2, size / 2, R, tall, r, tone(k, n), 0, 11);
      extra?.(t, r, size / 2);
    },
  });
  return [
    {
      id: "body", w: 40, h: 44, ax: 20, ay: 22, turns: true,
      sculpt: (t) => {
        const r = rnd(seed * 9 + 2);
        t.boulder(19, 22, 12.6, 11, r, tone(0, 1), 0);
        for (const [x, y, R, z, k] of [[17, 12.6, 8, 2.4, 0.06], [17, 31.4, 8, 2.4, -0.06], [10.6, 22, 7, 1.6, -0.1], [27, 17, 5.4, 3, 0.02], [27, 27, 5.4, 3, 0.08], [19, 21, 8, 6.4, 0.1]]) t.boulder(x, y, R, 8.4, r, tone(k, x + y), z, 9);
        cracks(t, r, 19, 22, 13, 11);
        vines(t, r, 19, 22, 14, 7);
        if (f.has("moss")) mossy(t, r, 900, [6, 6, 34, 38], "#6a8a3c");
      },
    },
    lump("head", 20, 6.6, 9, 0.12, 21, (t, r, c) => {
      for (const s of [-1, 1]) eye(t, c + 3.6, c + s * 2.2, t.at(c + 3.6, c + s * 2.2) + 0.1, 1, L.magic ?? "#ffd080");
      cracks(t, r, c, c, 5, 2);
      if (roots) mossy(t, r, 180, [3, 3, 17, 17], "#6a8a3c");
    }),
    lump("shoulder", 22, 7.4, 9.4, 0.04, 31, (t, r, c) => { cracks(t, r, c, c, 6, 2); vines(t, r, c, c, 7, 2); if (f.has("moss")) mossy(t, r, 220, [3, 3, 19, 19], "#6a8a3c"); }),
    lump("link", 15, 4.2, 5.6, -0.12, 41),
    lump("fist", 21, 6.8, 8.6, 0.05, 51, (t, r, c) => {
      for (const v of [-3.4, 0, 3.4]) t.boulder(c + 4.4, c + v, 2.9, 5, r, tone(0.1, 53 + v), 1.4, 7);
      cracks(t, r, c, c, 6, 3);
    }),
    lump("foot", 17, 5.2, 5, -0.15, 61),
  ];
}

// ---------- crawlers ----------

function crawler(L: EnemyLook, seed: number): Part[] {
  const base = hide(L.color, 0.34);
  const plate = chitin(base, seed);
  const dark = chitin(times(base, 0.62), seed + 3);
  const motes = (t: Relief, r: Rng, box: [number, number, number, number], n: number) => {
    if (!L.magic) return;
    for (let i = 0; i < n; i++) {
      const x = box[0] + r() * (box[2] - box[0]);
      const y = box[1] + r() * (box[3] - box[1]);
      const z = t.at(x, y);
      if (z < 3) continue;
      const s = 0.4 + r() * 0.6;
      t.ball(x, y, s * 1.6, s * 1.5, 0.3, z, flat(times(rgb(L.magic), 0.4)));
      t.ball(x, y, s, s, 0.6, z + 0.2, lit(L.magic, 1.2));
    }
  };
  return [
    {
      id: "tail", w: 30, h: 28, ax: 25, ay: 14,
      sculpt: (t) => {
        const r = rnd(seed + 2);
        // overlapping rings, the last the smallest
        for (let i = 0; i < 5; i++) t.ball(7 + i * 3.7, 14, 4.6, 4 + i * 1.35 - (i > 3 ? 1.4 : 0), 6 + i * 0.6, 0.4 + (4 - i) * 0.5, i % 2 ? plate : dark);
        motes(t, r, [5, 6, 24, 22], 18);
      },
    },
    {
      id: "body", w: 36, h: 32, ax: 16, ay: 16,
      sculpt: (t) => {
        const r = rnd(seed + 6);
        t.ball(15, 16, 9.6, 9, 10, 0, plate);
        // the shell's two halves, and the plate behind the head
        t.add(15, 16, 9.4, 0.5, 0, (u) => (Math.abs(u) > 9 ? NaN : Math.sqrt(Math.max(0, 1 - (u / 9.6) ** 2)) * 10 - 0.6), flat(times(base, 0.2)));
        t.ball(22.6, 16, 4.4, 7, 7, 1.6, dark);
        t.ball(27, 16, 4, 4.8, 6, 0.6, plate);
        for (const s of [-1, 1]) {
          eye(t, 28.8, 16 + s * 2.9, 5, 1, L.magic);
          eye(t, 30.2, 16 + s * 1.2, 4.4, 0.6, L.magic);
          horn(t, [[24, 16 + s * 6, 6], [21, 16 + s * 10, 7]], 0.9, 0.2, dark);
        }
        motes(t, r, [7, 8, 22, 24], 12);
      },
    },
    {
      id: "fang", w: 14, h: 10, ax: 2.4, ay: 4,
      sculpt: (t) => horn(t, [[2.4, 3.6, 2], [6.4, 6.2, 2.6], [10.6, 4.4, 1.6]], 1.25, 0.3, plain("#7c6a48", 0.7, 0.4)),
      turns: true,
    },
    { id: "thigh", w: 16, h: 8, ax: 2, ay: 4, turns: true, sculpt: (t) => tube(t, 4, [[1, 1, 3], [5, 1.8, 4.2], [11, 1.2, 3.4], [15, 1, 3]], plate) },
    { id: "shin", w: 18, h: 7, ax: 2, ay: 3.5, turns: true, sculpt: (t) => tube(t, 3.5, [[1, 1.2, 3.2], [5, 1.1, 2.8], [13, 0.6, 1.6], [17, 0.2, 0.8]], dark) },
  ];
}

// ---------- bits knocked off by a blow ----------

function bit(L: EnemyLook, seed: number): Part {
  const base = hide(L.color, 0.42);
  return {
    id: "bit", w: 8, h: 6, ax: 4, ay: 3, turns: true,
    sculpt: (t) => {
      const r = rnd(seed + 77);
      if (L.plan === "golem") t.boulder(4, 3, 2.3, 3, r, stone(L.color, seed), 0, 7);
      else if (L.plan === "beast") for (let i = 0; i < 9; i++) t.leaf(4 + (r() - 0.5) * 1.6, 3 + (r() - 0.5) * 1.6, 1 + r(), 2, 0.32, (r() - 0.5) * 1.4, 0, 0, ...times(base, 0.6 + r() * 0.6));
      else if (L.plan === "spirit") t.add(4, 3, 3, 1.8, 0, (u, v) => (Math.abs(v) > 1.6 - Math.abs(u) * 0.5 + noise(u, 3) * 0.5 ? NaN : 1.4 + noise(u, v) * 0.8), flat(base));
      else t.ball(4, 3, 2.2, 1.5, 1.6, 0, L.plan === "crawler" ? chitin(base, seed) : L.features.includes("armor") ? metal("#70737c", 0.7) : scales(base, base, 1.1));
    },
  };
}

/** Everything a creature is put together from. */
export function creatureParts(L: EnemyLook, seed: number): Part[] {
  // whole units, so every part is a whole number of pixels
  return partsOf(L, seed).map((p) => ({ ...p, w: Math.ceil(p.w), h: Math.ceil(p.h) }));
}

function partsOf(L: EnemyLook, seed: number): Part[] {
  const small = bit(L, seed);
  switch (L.plan) {
    case "beast": {
      const K = kinOf(L);
      const B = BUILDS[K];
      return [beastBody(L, K, seed), beastHead(L, K, seed), beastTail(L, K, seed), beastLeg(L, B, seed), beastPaw(L, B, seed), small];
    }
    case "lizard":
    case "wyrm":
      return [...reptile(L, seed), small];
    case "humanoid":
      return [...upright(L, seed), small];
    case "spirit":
      return [...spirit(L, seed), small];
    case "golem":
      return [...golem(L, seed), small];
    case "crawler":
      return [...crawler(L, seed), small];
  }
}
