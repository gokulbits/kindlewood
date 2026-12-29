// The camp's props, sculpted (see relief.ts). Sizes and positions are in world units. Colours are
// real materials, a bit darker than they look on screen because sunlight brightens them.
import { STONES, lode, packLode } from "./ore";
import { rnd, shade } from "./paint";
import { bakeCtx } from "./bake";
import { forget } from "./gpu/textures";
import { Relief, bark, clamp, cloth, endgrain, fbm, honed, metal, noise, plain, rgb, stone, wood } from "./relief";
import type { Finish, Skin } from "./relief";

type Ctx = CanvasRenderingContext2D;
export type Sculpt = (t: Relief) => void;

const PALE = "#a98154";
const DARK = "#553a22";
const IRON = "#4b4d52";
const STEEL = "#8f969e";
const SKIN = "#c08a66";

/** Pixels per unit for props sculpted on demand. */
const RES = 3;
const made = new Map<string, HTMLCanvasElement>();

/** Drop any picture the browser has wiped, so it's sculpted again when next drawn. */
export function mendProps(): void {
  for (const set of [made, puffs])
    for (const [key, c] of set) {
      if (bakeCtx(c).getImageData(0, 0, c.width, c.height).data.some((v) => v !== 0)) continue;
      forget(c);
      set.delete(key);
    }
}

/** A prop's picture, sculpted the first time it's asked for. */
export function propImage(key: string, w: number, h: number, sculpt: Sculpt, finish?: Finish, res = RES): HTMLCanvasElement {
  let c = made.get(key);
  if (!c) {
    c = document.createElement("canvas");
    c.width = Math.ceil(w * res);
    c.height = Math.ceil(h * res);
    const t = new Relief(c.width, c.height, res);
    sculpt(t);
    t.paint(bakeCtx(c), finish);
    made.set(key, c);
  }
  return c;
}

/** Draw a prop centred on x,y. */
export function prop(ctx: Ctx, key: string, w: number, h: number, x: number, y: number, sculpt: Sculpt, finish?: Finish, res = RES): void {
  ctx.drawImage(propImage(key, w, h, sculpt, finish, res), x - w / 2, y - h / 2, w, h);
}

const puffs = new Map<string, HTMLCanvasElement>();

/** A soft billow of smoke or steam, `color` as "r,g,b". */
export function vapour(ctx: Ctx, color: string, x: number, y: number, r: number, a: number, turn = 0): void {
  if (a <= 0.004) return;
  let c = puffs.get(color);
  if (!c) {
    c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = bakeCtx(c);
    const img = g.createImageData(64, 64);
    const [cr, cg, cb] = color.split(",").map(Number);
    for (let py = 0; py < 64; py++) for (let px = 0; px < 64; px++) {
      const u = (px - 31.5) / 32;
      const v = (py - 31.5) / 32;
      const wisp = fbm(px * 0.09 + 3, py * 0.09 + 8);
      const d = Math.hypot(u, v) + (wisp - 0.5) * 0.75;
      const k = Math.max(0, 1 - d) * Math.max(0, 1 - Math.hypot(u, v));
      const lit = 0.86 + (0.5 - (u + v) * 0.3) * 0.28;
      const i = (py * 64 + px) * 4;
      img.data[i] = cr * lit;
      img.data[i + 1] = cg * lit;
      img.data[i + 2] = cb * lit;
      img.data[i + 3] = Math.min(1, k * 1.9) * 255;
    }
    g.putImageData(img, 0, 0);
    puffs.set(color, c);
  }
  const was = ctx.globalAlpha;
  ctx.globalAlpha = was * a;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.drawImage(c, -r, -r, r * 2, r * 2);
  ctx.restore();
  ctx.globalAlpha = was;
}

/** A run of boards side by side along x, each its own tone, a little out of line. */
export function boards(t: Relief, x0: number, y0: number, x1: number, y1: number, n: number, z: number, color: string, seed: number, o: { along?: "x" | "y"; gap?: number; nails?: boolean; rough?: number } = {}): void {
  const { along = "x", gap = 0.35, nails = true, rough = 0.6 } = o;
  const r = rnd(seed * 71 + 3);
  const flat = along === "x";
  const span = (flat ? y1 - y0 : x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const mid = (flat ? y0 : x0) + (i + 0.5) * span;
    const off = (r() - 0.5) * rough;
    const cx = flat ? (x0 + x1) / 2 + off : mid;
    const cy = flat ? mid : (y0 + y1) / 2 + off;
    const half = (flat ? x1 - x0 : y1 - y0) / 2;
    const top = z + (r() - 0.5) * 0.5;
    t.slab(cx, cy, half, span / 2 - gap / 2, top, wood(shade(color, (r() - 0.55) * 0.3), seed + i * 13), { rot: flat ? 0 : Math.PI / 2, bevel: 0.7, corner: 0.6 });
    if (!nails) continue;
    for (const s of [-1, 1]) t.drum(flat ? cx + s * (half - 2) : cx, flat ? cy : cy + s * (half - 2), 0.5, top + 0.35, metal("#3b3632", 0.2), { bevel: 0.4 });
  }
}

/** Courses of shingles, top row last so each lies over the one below it. */
function shingles(t: Relief, x0: number, y0: number, x1: number, y1: number, rows: number, z: number, color: string, seed: number): void {
  const r = rnd(seed * 37 + 11);
  const rh = (y1 - y0) / rows;
  for (let j = rows - 1; j >= 0; j--) {
    let x = x0 - r() * 4;
    while (x < x1) {
      const w = 4.2 + r() * 3.4;
      const a = Math.max(x0, x);
      const b = Math.min(x1, x + w);
      x += w;
      if (b - a < 0.8) continue;
      const tone = shade(color, (r() - 0.6) * 0.42);
      const hang = r() * 1.1;
      const hh = (rh * 1.25 + hang) / 2;
      const cy = y0 + j * rh + hh;
      const skin = wood(tone, seed + j * 7 + x, 0.7);
      const base = z + (rows - j) * 0.12 + (r() - 0.5) * 0.3;
      // thick at the lower edge, so each course throws a line of shade on the next
      t.add((a + b) / 2, cy, (b - a) / 2 - 0.15, hh, 0, (u, v) => (Math.abs(u) > (b - a) / 2 - 0.15 || Math.abs(v) > hh ? NaN : base + (v / hh) * 0.9), (u, v, h, o) => skin(v, u, h, o));
    }
  }
}

/** Rough stone blocks filling a rectangle, in mortar. */
function masonry(t: Relief, x0: number, y0: number, x1: number, y1: number, rows: number, z: number, seed: number, tones = STONES): void {
  const r = rnd(seed * 19 + 7);
  t.slab((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, z - 1.1, stone("#5e5a54", seed), { bevel: 0.5 });
  const rh = (y1 - y0) / rows;
  for (let j = 0; j < rows; j++) {
    let x = x0;
    while (x < x1 - 0.5) {
      const w = Math.min(x1 - x, rh * (1.1 + r() * 1.1));
      t.slab(x + w / 2, y0 + (j + 0.5) * rh, w / 2 - 0.3, rh / 2 - 0.3, z + (r() - 0.5) * 0.7, stone(tones[Math.floor(r() * tones.length)], seed + j * 9 + x, 0.12), { bevel: 1, corner: 1.1 });
      x += w;
    }
  }
}

/** A log lying along x: bark, and a sawn face at the right end. */
export function log(t: Relief, x: number, y: number, len: number, r: number, z: number, color: string, seed: number): void {
  t.rod(x - len / 2, y, x + len / 2, y, r, z, bark(color, seed));
  t.ball(x - len / 2, y, r * 0.45, r * 0.95, r * 2, z, bark(color, seed + 1));
  const ex = x + len / 2;
  t.add(ex, y, r * 0.55, r, 0, (u, v) => ((u * u) / (r * r * 0.3) + (v * v) / (r * r) > 1 ? NaN : z + r * 1.95 - Math.max(0, u) * 1.2), (u, v, h, o) => endgrain("#b98f5e", r, seed)(u * 1.8, v, h, o));
}

/** A ring of fieldstones. */
function ring(t: Relief, x: number, y: number, r: number, squash: number, n: number, size: number, seed: number, soot = 0.55): void {
  const q = rnd(seed * 23 + 1);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (q() - 0.5) * 0.18;
    const d = r * (1 + (q() - 0.5) * 0.06);
    const px = x + Math.cos(a) * d;
    const py = y + Math.sin(a) * d * squash;
    const s = size * (0.86 + q() * 0.34);
    const skin = stone(STONES[Math.floor(q() * 4)], seed + i * 5, 0.15);
    const nx = Math.cos(a);
    const ny = Math.sin(a);
    // sooty on the side that faces the fire
    t.boulder(px, py, s, s * 0.95, q, (u, v, h, o) => {
      skin(u, v, h, o);
      const k = Math.min(1, Math.max(0, 0.3 - (u * nx + v * ny) / s)) * soot;
      o.r *= 1 - k;
      o.g *= 1 - k;
      o.b *= 1 - k;
    }, 0, 9);
  }
}

const char: Skin = (u, v, _h, o) => {
  // burnt wood cracks into little squares
  const c = Math.min(Math.abs(Math.sin(u * 1.5 + noise(u, v) * 2)), Math.abs(Math.sin(v * 2.1 + noise(v, u) * 2)));
  const g = 0.07 + noise(u * 0.7, v * 0.7) * 0.1;
  const ash = Math.max(0, fbm(u * 0.4, v * 0.4 + 9) - 0.55) * 1.6;
  o.r = g + ash;
  o.g = g + ash * 0.97;
  o.b = g + ash * 0.93;
  o.bump = c < 0.25 ? -0.5 : 0;
  o.gloss = 0.1;
};

const ash: Skin = (u, v, _h, o) => {
  const n = fbm(u * 0.35, v * 0.35);
  const g = 0.16 + n * 0.3 + (noise(u * 2.4, v * 2.4) - 0.5) * 0.16;
  o.r = g * 1.04;
  o.g = g;
  o.b = g * 0.95;
  o.bump = n * 1.4;
  o.gloss = 0;
};

const soil: Skin = (u, v, _h, o) => {
  const n = fbm(u * 0.4 + 3, v * 0.4);
  const c = noise(u * 1.7, v * 1.7);
  const t = 0.6 + n * 0.5 + (c - 0.5) * 0.4;
  o.r = 0.34 * t;
  o.g = 0.225 * t;
  o.b = 0.135 * t;
  o.bump = n * 1.6 + c * 1.1;
  o.gloss = 0;
};

// ---------- people ----------

export type Hat = "straw" | "scarf" | "toque" | "brim" | "kerchief" | "veil" | "cocked" | "goggles" | "hood" | "knit" | "feather" | "tall";
export type Hair = "bald" | "long" | "curls" | "bunches" | "bun";
export type Wear = "shawl" | "patches" | "collar";
export const TONES = { fair: "#d3a283", brown: "#8d5c3e", deep: "#634029" };
export type Tone = keyof typeof TONES;

const hairSkin = (color: string, x: number): Skin => {
  const [r, g, b] = rgb(color);
  return (u, v, _h, o) => {
    // strands sweep out from the crown
    const a = Math.atan2(v, u + x);
    const s = noise(a * 9 + 20, Math.hypot(u, v) * 0.5);
    const t = 0.62 + s * 0.75;
    o.r = r * t + 0.02;
    o.g = g * t + 0.015;
    o.b = b * t + 0.01;
    o.bump = s * 0.5;
    o.gloss = 0.28;
  };
};

/** Back, chest and shoulders from above, facing +x, on a 28-unit square. */
/** A shawl sewn out of everything she's ever mended. */
const patchwork: Skin = (u, v, _h, o) => {
  const [a, b] = [Math.floor(u / 2.3 + 20), Math.floor(v / 2.3 + 20)];
  const [r, g, bl] = rgb(["#a8432e", "#c9962f", "#4a7a72", "#d2c3a0", "#5a5f94", "#7f9446"][Math.floor(noise(a * 3.7, b * 5.3) * 23) % 6]);
  const seam = Math.min(Math.abs(((u / 2.3 + 20) % 1) - 0.5), Math.abs(((v / 2.3 + 20) % 1) - 0.5)) ;
  const k = 0.8 + noise(u * 2, v * 2) * 0.3;
  o.r = r * k;
  o.g = g * k;
  o.b = bl * k;
  o.bump = seam * 0.5;
  o.gloss = 0;
};

export const chestSculpt = (tunic: string, apron?: string, wear?: Wear, trim = "#8a6a3a"): Sculpt => (t) => {
  const cx = 12.6;
  const cy = 14;
  const shirt = cloth(shade(tunic, -0.16), 0.9, parseInt(tunic.slice(1, 3), 16));
  t.ball(cx - 0.6, cy, 5, 9.6, 8, 0, shirt);
  for (const s of [-1, 1]) t.ball(cx, cy + s * 7, 4.1, 3.7, 7, 1, shirt);
  // a strap across the back
  t.add(cx - 0.6, cy, 4.8, 9.4, 0, (u, v) => {
    const d = (u * u) / 25 + (v * v) / 92;
    return Math.abs(u * 0.86 + v * 0.42) > 0.75 || d > 0.96 ? NaN : Math.sqrt(1 - d) * 8 + 0.45;
  }, plain("#4a3220", 0.15));
  if (apron) {
    t.ball(cx + 2.4, cy, 2.8, 6, 7, 1, cloth(shade(apron, -0.12), 0.5, 5));
    for (const s of [-1, 1]) t.rod(cx - 4, cy + s * 2, cx + 3, cy + s * 4.6, 0.5, 7, cloth(shade(apron, -0.12), 0.2, 5));
  }
  if (wear === "shawl" || wear === "patches") {
    // round the shoulders, with the point down the back
    const skin = wear === "patches" ? patchwork : cloth(shade(trim, -0.14), 1.3, 11);
    t.add(cx - 1.6, cy, 7.4, 10.6, 0, (u, v) => {
      const back = -7.4 + (Math.abs(v) / 10.6) * 5;
      const d = ((u - 1) / 6.6) ** 2 + (v / 10.6) ** 2;
      return u < back || (u > 0 && d > 1) || Math.abs(v) > 10.2 ? NaN : 1.4 + Math.sqrt(Math.max(0, 1 - Math.min(1, d) * 0.92)) * 8.2;
    }, skin);
  } else if (wear === "collar") {
    t.add(cx + 0.6, cy, 4.8, 5.6, 0, (u, v) => {
      const d = Math.hypot(u / 4.8, v / 5.6);
      return d > 1 || (u > 2.4 && Math.abs(v) < 0.7) ? NaN : 8.7 + (1 - d) * 1.4;
    }, plain("#cfc9bc", 0.1));
    // brass buttons down the front edge
    for (const s of [-1, 1]) t.ball(cx + 4.4, cy + s * 6.2, 0.7, 0.7, 1, 5.6, plain("#b98d3a", 0.7));
  }
};

/** A sleeve from shoulder to elbow, along +x on 12 x 7. */
export const armSculpt = (tunic: string): Sculpt => (t) => {
  const shirt = cloth(shade(tunic, -0.16), 1.2, parseInt(tunic.slice(1, 3), 16) + 3);
  t.rod(2.4, 3.5, 9.4, 3.5, 2.5, 0, shirt, 0.84);
  t.ball(2.5, 3.5, 2.5, 2.7, 5, 0, shirt);
  // rolled at the elbow
  t.ball(9.2, 3.5, 1.7, 2.4, 5, 0, shirt);
};

/** Elbow to fist, along +x on 12 x 6. */
export const handSculpt = (tone = SKIN): Sculpt => (t) => {
  const skin = plain(tone, 0.12);
  t.rod(1.8, 3, 9, 3, 1.75, 0, skin, 0.76);
  t.ball(9.6, 3, 1.9, 1.85, 3.6, 0, skin);
  for (let i = -1; i <= 1; i++) t.ball(10.6, 3 + i * 1.05, 0.9, 0.55, 1.6, 2, skin);
};

/** A boot with the trouser leg above it, along +x on 12 x 6. Boots worn for the ground have studs or bindings. */
export const bootSculpt = (leather = "#4a3323", trim?: string): Sculpt => (t) => {
  t.slab(6.4, 3, 5, 2.1, 1, plain("#1c1511"), { bevel: 0.4, corner: 2 });
  t.ball(7, 3, 4.6, 1.9, 3.4, 0.4, cloth(leather, 0.5, 2));
  if (trim) for (const x of [6.4, 8.2, 10]) t.slab(x, 3, 0.45, 1.7, 3.8, plain(trim, 0.5), { bevel: 0.3 });
  t.ball(3.6, 3, 2.8, 2.5, 5, 1, cloth("#4c463c", 1, 3));
};

/** A hand in a thick mitten with a fur cuff, along +x on 12 x 6. */
export const gloveSculpt: Sculpt = (t) => {
  handSculpt()(t);
  t.ball(9.3, 3, 2.7, 2.2, 5, 0.8, cloth("#6a4a2e", 0.4, 3));
  t.ball(6.6, 3, 1.3, 2.5, 4.4, 0.4, cloth("#cfc2aa", 1.6, 5));
};

/** Head from above, facing +x, on a 20-unit square. */
export const headSculpt = (hair: string, hat?: Hat, o: { skin?: Tone; style?: Hair; trim?: string; beard?: boolean } = {}): Sculpt => (t) => {
    const cy = 10;
    const hx = 10;
    const skin = plain(o.skin ? TONES[o.skin] : SKIN, 0.12);
    const trim = o.trim ?? hair;
    const locks = hairSkin(hair, 0);
    if (o.style === "long") {
      t.ball(hx - 3.6, cy, 4.6, 4.9, 5, 5.4, hairSkin(hair, -5));
      for (const s of [-1, 1]) t.ball(hx - 0.8, cy + s * 3.7, 3.4, 1.7, 4, 5.6, locks, s * 0.2);
    }
    if (o.beard) {
      t.ball(hx + 3.9, cy, 2.4, 3.1, 3.4, 5.2, hairSkin(hair, 3));
      for (const s of [-1, 1]) t.ball(hx + 2.4, cy + s * 2.8, 2.2, 1.3, 3, 6, locks, s * 0.5);
    }
    // the face just shows in front of the hair
    t.ball(hx + 0.9, cy, 4, 3.7, 5.4, 7, skin);
    t.ball(hx + 4.6, cy, 0.9, 0.7, 1.2, 8.6, skin);
    for (const s of [-1, 1]) t.ball(hx + 0.4, cy + s * 4, 1, 0.7, 2, 8, skin);
    t.ball(hx - 0.5, cy, 4.35, 4.1, 6.6, 7, hairSkin(hair, 1.2));
    if (o.style === "bald") t.ball(hx + 0.5, cy, 3.7, 3.2, 7.1, 7, plain(o.skin ? TONES[o.skin] : SKIN, 0.32));
    else if (o.style === "bun") {
      t.ball(hx - 4.4, cy, 2.5, 2.5, 4.6, 7.6, locks);
      t.rod(hx - 5.2, cy - 3, hx - 3.8, cy + 3, 0.35, 11.6, wood("#6b4526", 3));
    } else if (o.style === "bunches")
      for (const s of [-1, 1]) {
        t.ball(hx - 2.4, cy + s * 4.6, 1.1, 1.1, 2.4, 9, cloth(shade(trim, -0.1), 0.2));
        t.ball(hx - 3.2, cy + s * 6.8, 1.9, 2.4, 3.6, 7, locks, s * 0.3);
      }
    else if (o.style === "curls") {
      const r = rnd(parseInt(hair.slice(1, 3), 16));
      for (let i = 0; i < 46; i++) {
        const a = 0.75 + (i / 46) * 4.8 + (r() - 0.5) * 0.3;
        const d = 1 + r() * 4.8;
        t.ball(hx - 0.6 + Math.cos(a) * d, cy + Math.sin(a) * d, 1.5, 1.4, 2.4, 11.6 - d * 0.75, locks);
      }
    }
    if (hat === "straw") {
      const straw: Skin = (u, v, _h, o) => {
        const a = Math.atan2(v, u);
        const d = Math.hypot(u, v);
        const w = 0.5 + 0.5 * Math.sin(a * 46 + Math.floor(d * 1.6) * 3.1);
        const k = 0.66 + w * 0.2 + noise(u * 1.8, v * 1.8) * 0.22;
        o.r = 0.64 * k;
        o.g = 0.52 * k;
        o.b = 0.31 * k;
        o.bump = w * 0.24 + Math.sin(d * 5) * 0.12;
        o.gloss = 0.06;
      };
      t.add(hx, cy, 8, 7.8, 0, (u, v) => {
        const d = Math.hypot(u / 8, v / 7.8);
        return d > 1 ? NaN : 11.4 + (1 - d) * 1.8 + noise(u * 0.4 + 7, v * 0.4) * 0.9;
      }, straw);
      t.drum(hx, cy, 4.35, 13.9, cloth("#8a3326", 0.2), { bevel: 0.5 });
      t.ball(hx, cy, 4, 3.8, 3.6, 13.2, straw);
    } else if (hat === "scarf") {
      const green = cloth("#3e7a47", 1.2, 4);
      t.ball(hx - 4.8, cy + 0.5, 1.8, 1.3, 3, 7, green);
      t.ball(hx - 0.3, cy, 4.7, 4.5, 7, 7.2, green);
    } else if (hat === "toque") {
      const white = cloth("#c9c4ba", 1.4, 8);
      t.drum(hx, cy, 4.7, 12.6, white, { bevel: 1.2 });
      for (const [dx, dy] of [[-1.9, -1.6], [1.6, -2], [-1.6, 2], [1.9, 1.7], [0, 0]]) t.ball(hx + dx, cy + dy, 3, 2.8, 4.4, 11.6, white);
    } else if (hat === "brim") {
      const felt = cloth("#473159", 0.8, 6);
      t.add(hx, cy, 8.2, 8, 0, (u, v) => {
        const d = Math.hypot(u / 8.2, v / 8);
        return d > 1 ? NaN : 11.2 + noise(u * 0.32, v * 0.32) * 1.8;
      }, felt);
      t.drum(hx, cy, 4.8, 13.7, plain("#a07c34", 0.4), { bevel: 0.5 });
      t.add(hx - 0.6, cy, 4.4, 4.4, 0, (u, v) => {
        const d = Math.hypot(u, v) / 4.4;
        return d > 1 ? NaN : 13.4 + (1 - d) * 7;
      }, felt);
    } else if (hat === "kerchief" || hat === "knit") {
      const wool = cloth(shade(trim, -0.1), hat === "knit" ? 0.5 : 1.3, 6);
      t.ball(hx - 0.6, cy, 4.9, 4.7, 7.2, 7.2, wool);
      if (hat === "kerchief") {
        // tied at the back, two ends loose
        t.ball(hx - 5.2, cy, 1.2, 1.2, 2.4, 9, wool);
        for (const s of [-1, 1]) t.ball(hx - 6.8, cy + s * 1.4, 1.8, 0.9, 1.6, 8, wool, s * -0.4);
      } else {
        t.add(hx - 0.4, cy, 5.2, 5, 0, (u, v) => {
          const d = Math.hypot(u / 5.2, v / 5);
          return d > 1 || d < 0.78 ? NaN : 11 + Math.sin(Math.atan2(v, u) * 30) * 0.25;
        }, wool);
        t.ball(hx - 0.8, cy, 1.5, 1.5, 2.4, 13.8, cloth("#c9c0ae", 1.4, 3));
      }
    } else if (hat === "veil") {
      const black = cloth(trim, 1.1, 9);
      const linen = cloth("#d3cdc0", 0.5, 4);
      t.ball(hx + 0.3, cy, 4.7, 4.6, 6.8, 7.2, linen);
      t.ball(hx + 3.4, cy, 1.9, 2.8, 4.6, 7.4, skin);
      t.ball(hx + 4.8, cy, 0.8, 0.65, 1.2, 9, skin);
      t.add(hx - 3, cy, 5.8, 6, 0, (u, v) => {
        const half = 5 + clamp(-u, 0, 6) * 0.16;
        return Math.abs(v) > half || u > 4.4 - Math.abs(v) * 0.16 ? NaN : 8 + Math.sqrt(1 - (v / half) ** 2) * 6.6 * Math.min(1, (u + 7.4) / 5);
      }, black);
    } else if (hat === "cocked") {
      const felt = cloth(shade("#22304c", 0.04), 0.5, 3);
      // three turned-up sides, edged in gold
      const side = (u: number, v: number) => 6.4 + Math.cos(Math.atan2(v, u) * 3) * 1.9;
      t.add(hx, cy, 8.6, 8.6, 0, (u, v) => {
        const d = Math.hypot(u, v) / side(u, v);
        return d > 1 ? NaN : 11 + d * d * 3;
      }, felt);
      t.add(hx, cy, 8.6, 8.6, 0, (u, v) => {
        const d = Math.hypot(u, v) / side(u, v);
        return d > 1 || d < 0.89 ? NaN : 14.2;
      }, plain(trim, 0.6));
      t.ball(hx - 0.2, cy, 4.2, 4, 4.4, 11.4, felt);
    } else if (hat === "goggles") {
      t.add(hx - 0.2, cy, 5.6, 5.6, 0, (u, v) => (Math.hypot(u, v) > 5.5 || Math.abs(u - 1.6) > 0.6 ? NaN : 13.6 - (v * v) / 9), plain("#4a2f1c", 0.2));
      for (const s of [-1, 1]) {
        t.drum(hx + 1.8, cy + s * 1.95, 1.8, 15.2, metal("#b5863a", 0.7), { bevel: 0.4 });
        t.ball(hx + 1.8, cy + s * 1.95, 1.2, 1.2, 0.8, 15.1, plain("#5f9aa0", 1));
      }
    } else if (hat === "hood") {
      const wool = cloth(shade(trim, -0.06), 1.2, 5);
      t.add(hx - 1.4, cy, 7, 5.6, 0, (u, v) => {
        // comes to a point behind
        const half = u > -1 ? 5.4 * Math.sqrt(Math.max(0, 1 - ((u + 1) / 6.6) ** 2)) : 5.4 * Math.max(0, 1 - ((-1 - u) / 6) ** 1.6);
        return Math.abs(v) > half || (u > 3.4 && Math.abs(v) < 3) ? NaN : 8 + Math.sqrt(1 - (v / half) ** 2) * 6.8;
      }, wool);
    } else if (hat === "feather") {
      const felt = cloth(shade(trim, -0.04), 0.5, 8);
      t.ball(hx - 0.6, cy, 4.6, 4.5, 6.2, 9, felt);
      t.drum(hx - 0.6, cy, 4.9, 11.4, felt, { bevel: 0.6 });
      t.ball(hx - 0.8, cy, 3.4, 3.3, 4.4, 11, felt);
      for (let i = 0; i < 60; i++) {
        const k = i / 60;
        t.leaf(hx + 1.4 - k * 8.6, cy + 3.6 + Math.sin(k * 2.6) * 1.8, 15 - k * 2, 1.7 * (1.1 - k * 0.6), 0.34, Math.PI + (i % 2 ? 0.7 : -0.7), 0, 0, 0.72 - k * 0.2, 0.3 - k * 0.12, 0.2);
      }
    } else if (hat === "tall") {
      const silk = plain(shade(trim, -0.35), 0.12, 0.2);
      t.drum(hx - 0.2, cy, 6.6, 11.6, silk, { bevel: 0.5 });
      t.drum(hx - 0.2, cy, 4.3, 13.2, plain("#6b2f2a", 0.3), { bevel: 0.2 });
      t.drum(hx - 0.2, cy, 4.1, 19, silk, { bevel: 0.8 });
    }
};

/** A few hand tools, along +x from the grip. */
export const hoe = (color: string): Sculpt => (t) => {
  // on 30 x 12
  t.rod(1, 6, 26, 6, 1, 1, wood("#8f673c", 4, 0.3));
  t.slab(26.4, 6, 1.7, 4.8, 5, honed(color, 0.55, 2), { bevel: 0.7 });
};
export const sickle = (color: string): Sculpt => (t) => {
  // on 20 x 14
  t.rod(1, 7, 8, 7, 1.2, 1, wood("#7d5631", 6, 0.1));
  t.add(13, 7, 7, 7, 0, (u, v) => {
    const d = Math.hypot(u, v);
    const a = Math.atan2(v, u);
    const wide = 1.3 * Math.min(1, (0.75 - a) * 1.4);
    return a > 0.75 || Math.abs(d - 5) > wide ? NaN : 3;
  }, honed(color));
};
export const knife = (color: string): Sculpt => (t) => {
  // on 18 x 6
  t.rod(1, 3, 7, 3, 1.2, 0, wood("#5a3b22", 2, 0));
  t.add(12, 3, 5.4, 1.8, 0, (u, v) => (v < -1.4 || v > 1.6 - Math.max(0, u - 2) * 0.7 ? NaN : 2 - (v + 1.4) * 0.35), honed(color));
};
export const paddle = (blade: number, color: string): Sculpt => (t) => {
  // on 50 x 14: a long pole with a flat end, or a ladle's bowl
  t.rod(1, 7, 44 - blade, 7, 1.3, 1, wood(color, 5, 0.4));
  t.slab(45 - blade, 7, blade, blade * 0.66, 4, wood(color, 6, 0.4), { bevel: 1, corner: blade * 0.5 });
};
export const basket = (herb: string): Sculpt => (t) => {
  // on 14 x 14
  const cane: Skin = (u, v, _h, o) => {
    const a = Math.atan2(v, u);
    const w = 0.5 + 0.5 * Math.sin(a * 22 + (Math.hypot(u, v) > 5 ? 3.1 : 0));
    const k = 0.55 + w * 0.4;
    o.r = 0.56 * k;
    o.g = 0.4 * k;
    o.b = 0.22 * k;
    o.bump = w * 0.6;
    o.gloss = 0;
  };
  t.drum(7, 7, 5.8, 7, cane, { bevel: 1, hole: 4 });
  t.ball(7, 7, 4.6, 4.6, 2, 3, plain("#2d3a1c"));
  const [r, g, b] = rgb(herb);
  const q = rnd(4);
  for (let i = 0; i < 26; i++) {
    const a = q() * 6.28;
    const d = Math.sqrt(q()) * 4;
    const m = 0.5 + q() * 0.4;
    t.leaf(7 + Math.cos(a) * d, 7 + Math.sin(a) * d, 5.4 + q() * 1.4, 1.7, 0.7, q() * 6.28, q() - 0.5, q() - 0.5, r * m, g * m, b * m);
  }
};
/** A lump of something carried or tossed, on 10 x 10. */
export const morsel = (color: string): Sculpt => (t) => t.ball(5, 5, 3.6, 3.3, 4.4, 0, plain(shade(color, -0.12), 0.5, 0.35));
/** A corked bottle lying in the arms, on 14 x 8. */
export const bottle = (brew: string): Sculpt => (t) => {
  t.ball(5.4, 4, 4.4, 3, 5, 0, plain(shade(brew, -0.1), 1, 0.3));
  t.rod(8.6, 4, 12, 4, 1.1, 1.4, plain(shade(brew, -0.35), 0.9));
  t.drum(12, 4, 1.3, 4.6, wood(PALE, 2));
};

// ---------- the forge, bench and camp ----------

/** On 176 x 96: the table in the middle, room round it for the vise and shavings. */
export const bench: Sculpt = (t) => {
  const r = rnd(7);
  const x0 = 13;
  const y0 = 14;
  const x1 = 163;
  const y1 = 82;
  const wide = x1 - x0;
  const tall = y1 - y0;
  // sawdust and curled shavings, thickest near the table
  for (let i = 0; i < 520; i++) {
    const side = r();
    const far = r() * r() * 12;
    const x = side < 0.5 ? x0 + r() * wide : side < 0.75 ? x0 - far : x1 + far;
    const y = side < 0.25 ? y0 - far : side < 0.5 ? y1 + far : y0 + r() * tall;
    const c = 0.55 + r() * 0.25;
    t.leaf(x, y, 0.5 + r(), 0.8 + r() * 1.7, 0.4 + r() * 0.5, r() * 6.28, r() - 0.5, r() - 0.5, c * 1.08, c * 0.86, c * 0.58);
  }
  // legs showing at the corners, then the top
  for (const x of [x0 + 5, x1 - 5]) for (const y of [y0 + 1, y1 - 1]) t.slab(x, y, 5, 4, 9, wood(DARK, x));
  // vise: two jaws, a screw and its handle
  t.slab(x0 - 3, 48, 3, 15, 13, wood("#7a5230", 2), { bevel: 1.2 });
  t.rod(x0 - 11, 48, x0 - 4, 48, 1.4, 8, metal(STEEL, 0.6));
  t.rod(x0 - 10.5, 41, x0 - 10.5, 55, 0.9, 9.5, metal(STEEL, 0.5));
  boards(t, x0, y0, x1, y1, 5, 16, "#8f6539", 4, { rough: 1.2 });
  // scars and stains where the work gets done
  for (let i = 0; i < 26; i++) {
    const x = x0 + 14 + r() * 90;
    const y = y0 + 6 + r() * (tall - 12);
    const a = r() * 3;
    t.leaf(x, y, 16.35, 2 + r() * 5, 0.25, a, 0, 0, 0.2, 0.13, 0.07);
  }
  // planed planks stacked at the right
  const pale = ["#b48d5c", "#a98253", "#bd9767", "#ae8757"];
  for (let i = 0; i < 4; i++) t.slab(x1 - 32 + (r() - 0.5) * 3, y0 + 11 + i * 15, 27, 6, 20 + (i % 2) * 2.4, wood(pale[i], 30 + i, 0.1), { rot: (r() - 0.5) * 0.09, bevel: 0.6 });
  t.slab(x1 - 34, y0 + 26, 25, 5.4, 24.4, wood("#c09a6a", 41, 0.1), { rot: 0.05, bevel: 0.6 });
  // handsaw
  const cos = Math.cos(0.12);
  const sin = Math.sin(0.12);
  const at = (u: number, v: number): [number, number] => [27 + u * cos - v * sin, 33 + u * sin + v * cos];
  const [sx, sy] = at(32, 0);
  t.add(sx, sy, 25, 5, 0.12, (u, v) => {
    const half = 2.3 + ((25 - u) / 50) * 2.2;
    const tooth = v > 0 ? Math.abs(((u * 1.1) % 2) - (u < 0 ? -1 : 1)) * 0.7 : 0;
    return v < -half || v > half - tooth ? NaN : 17.4;
  }, metal("#8d949b", 0.9, 3));
  const [gx, gy] = at(3, 0);
  t.slab(gx, gy, 5, 5.6, 19.2, wood("#6d4526", 9, 0), { rot: 0.12, bevel: 1.4, corner: 2.6 });
  t.add(gx, gy, 2, 3, 0.12, (u, v) => ((u * u) / 4 + (v * v) / 9 > 1 ? NaN : 19.3), plain("#2a1a10"));
  // mallet, square and chisels
  t.rod(58, 66, 82, 57, 1.1, 16.4, wood(PALE, 14));
  t.slab(56, 66.8, 4, 6, 24, wood("#7b5431", 15), { rot: -0.36, bevel: 1.3, corner: 1.4 });
  t.slab(26, 58, 1.2, 10, 17.8, metal(STEEL, 0.8), { bevel: 0.3 });
  t.slab(36, 67, 11, 1.2, 17.8, metal(STEEL, 0.8), { bevel: 0.3 });
  for (const [i, x] of [92, 97, 102].entries()) {
    t.rod(x, 60, x + 1, 68, 1.3, 16.4, wood("#8b5a32", 50 + i));
    t.rod(x - 1, 50, x, 60, 0.8, 16.6, metal(STEEL, 0.95));
  }
};

/** On 70 x 56: a canvas ridge tent, ridge along x, the way in at the left. */
export const tent: Sculpt = (t) => {
  const l = 8;
  const r = 62;
  const mid = 27;
  const rope = plain("#8d7a58");
  for (const [x0, y0, x1, y1] of [[l, 9, 1.5, 2], [r, 9, 68.5, 2], [l, 47, 1.5, 54], [r, 47, 68.5, 54]]) {
    t.rod(x0, y0, x1, y1, 0.35, 2, rope);
    t.drum(x1, y1, 1, 3, wood(DARK, x0));
  }
  const canvas = cloth("#a3957a", 1.6, 3);
  const sag = (u: number, v: number) => Math.sin((u / 27) * 1.57 + 1.57) * 2.4 * Math.sin(Math.min(1, Math.abs(v) / 19) * 3.1);
  t.add(35, mid, 27, 20, 0, (u, v) => {
    // sides pulled in between the pegs
    const hem = 19 - (1 - (u / 27) ** 2) * 2.4 - Math.abs(Math.sin(u * 0.35)) * 0.7;
    if (Math.abs(v) > hem) return NaN;
    return 2 + (1 - Math.abs(v) / hem) * 19 - sag(u, v);
  }, (u, v, h, o) => {
    canvas(u, v, h, o);
    // seams, and damp creeping up from the ground
    const seam = Math.abs(((u + 40) % 13.5) - 6.75) < 0.4 ? 0.8 : 1;
    const damp = 1 - Math.max(0, Math.abs(v) / 19 - 0.62) * 0.75;
    o.r *= seam * damp;
    o.g *= seam * damp;
    o.b *= seam * damp * 0.98;
  });
  t.rod(l - 2.5, mid, r + 2.5, mid, 1.1, 20, wood("#6b4e2e", 5));
  // the flap, tied open onto the dark inside
  t.add(l + 4, mid, 5, 8, 0, (u, v) => (Math.abs(v) > (5 - u) * 0.75 ? NaN : 21.2 - Math.abs(v) * 0.9), plain("#1d150e"));
  t.rod(l + 0.5, mid - 7.5, l + 8.5, mid - 1, 1, 16, canvas);
  t.rod(l + 0.5, mid + 7.5, l + 8.5, mid + 1, 1, 16, canvas);
};

export const logpile: Sculpt = (t) => {
  const r = rnd(77);
  for (let i = 0; i < 4; i++) log(t, 23 + (r() - 0.5) * 3, 7 + i * 8.2, 37 + r() * 3, 4.2, 0, ["#6b4a30", "#5f4029", "#745236", "#664730"][i], i * 3 + 1);
  for (let i = 0; i < 3; i++) log(t, 24 + (r() - 0.5) * 3, 11 + i * 8.2, 36 + r() * 3, 4, 6.4, ["#705036", "#62432c", "#6d4c32"][i], i * 5 + 20);
};

export const firepit: Sculpt = (t) => {
  const r = rnd(311);
  t.ball(36, 36, 25, 25, 2.4, 0, ash);
  for (let i = 0; i < 40; i++) {
    const a = r() * 6.28;
    const d = Math.sqrt(r()) * 20;
    t.boulder(36 + Math.cos(a) * d, 36 + Math.sin(a) * d, 1 + r() * 1.8, 1.6 + r(), r, char, 1.4, 6);
  }
  const oak = bark("#5d4129", 3);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.283 + 0.4 + (r() - 0.5) * 0.4;
    const far = 20 + r() * 3;
    const len = far - 2;
    // charred at the end that's in the fire
    t.add(36 + Math.cos(a) * (far / 2 + 1), 36 + Math.sin(a) * (far / 2 + 1), len / 2, 2.6, a, (u, v) => {
      const d = v / 2.6;
      return Math.abs(u) > len / 2 || d * d > 1 ? NaN : 5 - (u / len) * 5 + Math.sqrt(1 - d * d) * 2.6;
    }, (u, v, h, o) => (u < len * 0.12 + noise(v, i) * 3 ? char(u, v, h, o) : oak(u, v, h, o)));
  }
  ring(t, 36, 36, 27.5, 1, 13, 6.3, 5, 0.75);
};

export const anvil: Sculpt = (t) => {
  const cx = 30;
  const cy = 30;
  const r = rnd(41);
  t.drum(cx, cy, 23.5, 12, bark("#5a3e28", 2), { bevel: 2 });
  t.drum(cx, cy, 21, 13.4, endgrain("#93703f", 21, 4), { bevel: 0.6 });
  t.drum(cx, cy, 23.9, 9.5, metal("#4b4a4a", 0.35), { bevel: 0.6, hole: 22.6 });
  const black = metal("#53565c", 0.55, 2);
  const face = metal("#9aa0a7", 0.95, 5);
  t.slab(27, cy, 12, 14, 18, black, { bevel: 2.4, corner: 3 });
  t.slab(27, cy, 9.5, 8.5, 24, black, { bevel: 3, corner: 2 });
  // face and horn
  t.slab(25.5, cy, 17.5, 8.4, 30, face, { bevel: 1, corner: 1.2 });
  t.add(52, cy, 10.5, 8, 0, (u, v) => {
    const half = 7.4 * Math.sqrt(Math.max(0, (10.5 - u) / 21));
    return Math.abs(v) > half ? NaN : 22 + Math.sqrt(1 - (v / half) ** 2) * half * 0.95;
  }, black);
  t.slab(14, cy, 1.4, 1.4, 30.2, plain("#0f1012"), { bevel: 0.2 });
  t.drum(19, cy, 1, 30.2, plain("#0f1012"), { bevel: 0.2 });
  for (let i = 0; i < 40; i++) t.leaf(cx + (r() - 0.5) * 40, cy + (r() - 0.5) * 40, 13.7, 0.5 + r() * 0.5, 0.35, r() * 6, 0, 0, 0.14, 0.12, 0.11);
};

/** On 104 x 80: the hearth's middle is at 62.4,40, its bellows to the left. */
export const furnace: Sculpt = (t) => {
  const cx = 62.4;
  const cy = 40;
  const r = rnd(83);
  t.drum(cx, cy, 33, 10, stone("#5b554e", 3), { bevel: 4, hole: 17 });
  ring(t, cx, cy, 27.5, 1, 14, 8.6, 9, 0.8);
  ring(t, cx, cy, 21, 1, 11, 5.4, 12, 1);
  t.ball(cx, cy, 19, 19, 3, 0, ash);
  for (let i = 0; i < 110; i++) {
    const a = r() * 6.28;
    const d = Math.sqrt(r()) * 17;
    const hot = Math.max(0, 1 - d / 15 + (r() - 0.5) * 0.4);
    const skin: Skin = hot > 0.25 ? (u, v, _h, o) => {
      const k = hot * (0.6 + noise(u * 1.4 + i, v * 1.4) * 0.8);
      o.r = 0.35 + k * 1.3;
      o.g = 0.06 + k * 0.7;
      o.b = 0.02 + k * 0.16;
      o.bump = o.gloss = 0;
    } : char;
    t.boulder(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1.6 + r() * 1.8, 2.4, r, skin, 2.4, 6);
  }
  // bellows: a pleated leather bag between two boards, its nozzle in the hearth
  const leather = cloth("#5e3b24", 0.5, 7);
  t.add(18, 44.5, 14, 13, -0.12, (u, v) => {
    const half = 12.5 - ((u + 14) / 28) * 8.5;
    return Math.abs(v) > half ? NaN : 7 + Math.abs(Math.sin(u * 0.95)) * 3 * (1 - (v / half) ** 4);
  }, leather);
  t.add(18, 44.5, 13, 10, -0.12, (u, v) => {
    const half = 9.6 - ((u + 14) / 28) * 6.4;
    const out = half - Math.abs(v);
    return out < 0 ? NaN : 13 - Math.max(0, 1 - out) * 0.8;
  }, wood("#7d5733", 21));
  t.rod(1, 46.5, 6, 46, 1.4, 11, wood(PALE, 22));
  t.rod(30, 43, 44, 41.4, 2, 5, metal(IRON, 0.4));
};

export const bucket: Sculpt = (t) => {
  t.drum(13, 13, 11, 12, (u, v, h, o) => wood("#7a5533", Math.floor((Math.atan2(v, u) * 14) / 6.283) * 5)(h, Math.atan2(v, u) * 10, h, o), { bevel: 0.8, hole: 9, floor: 0 });
  t.drum(13, 13, 11.4, 9, metal(IRON, 0.4), { bevel: 0.4, hole: 10.9 });
  t.drum(13, 13, 9, 6, (u, v, _h, o) => {
    const w = noise(u * 0.5, v * 0.5);
    o.r = 0.1 + w * 0.06;
    o.g = 0.2 + w * 0.1;
    o.b = 0.25 + w * 0.12;
    o.bump = w * 0.6;
    o.gloss = 1;
  }, { bevel: 0.01 });
};

/** On 40 x 90: planks across, posts down the sides. */
export const jetty: Sculpt = (t) => {
  t.rod(6, 3, 6, 87, 1.8, 0, wood(DARK, 1));
  t.rod(34, 3, 34, 87, 1.8, 0, wood(DARK, 2));
  boards(t, 3, 2, 37, 88, 13, 6, "#80603f", 61, { rough: 2.2, gap: 0.8 });
  for (const x of [3, 37]) for (const y of [4, 45, 86]) {
    t.drum(x, y, 2.9, 13, endgrain("#7c5c3b", 2.9, x + y), { bevel: 0.8 });
    t.drum(x, y, 3.2, 9.6, plain("#8f7f5e"), { bevel: 0.7, hole: 2.6 });
  }
};

export const stake: Sculpt = (t) => {
  t.drum(8, 8, 3.7, 7, bark("#6b4d31", 2), { bevel: 0.8 });
  t.drum(8, 8, 3, 7.6, endgrain("#8a6b45", 3, 2), { bevel: 1 });
};

/** A hammer along +x from its grip, on 20 x 10. */
export const hammer = (color: string): Sculpt => (t) => {
  t.rod(0.4, 5, 16, 5, 1, 1, wood("#835a33", 3, 0.1));
  t.slab(16.8, 5, 2.4, 4.4, 5, honed(color), { bevel: 0.9, corner: 0.8 });
};

// ---------- farm, meadow, kitchen, brewery ----------

/** Timber-edged bed of dug earth, w x h with a 5-unit margin. */
export const bed = (w: number, h: number, seed: number): Sculpt => (t) => {
  const cx = w / 2 + 5;
  const cy = h / 2 + 5;
  t.add(cx, cy, w / 2 - 1, h / 2 - 1, 0, (u, v) => (Math.abs(u) > w / 2 - 1 || Math.abs(v) > h / 2 - 1 ? NaN : 3.2 + Math.cos((v / 10) * 6.283) * -1.5 + noise(u * 0.7 + seed, v * 0.7) * 0.9), soil);
  const edge = (x0: number, y0: number, x1: number, y1: number, i: number) => t.slab((x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0) / 2, 1.5, 6.4, wood(i % 2 ? "#7a5836" : "#86623d", seed * 5 + i), { rot: Math.atan2(y1 - y0, x1 - x0), bevel: 0.7 });
  edge(5, 6, w + 5, 6, 0);
  edge(5, h + 4, w + 5, h + 4, 1);
  edge(6, 5, 6, h + 5, 2);
  edge(w + 4, 5, w + 4, h + 5, 3);
  for (const x of [6.2, w + 3.8]) for (const y of [6.2, h + 3.8]) t.drum(x, y, 1.9, 8, endgrain("#8b6b45", 1.9, x), { bevel: 0.5 });
};

/** The whole field fence, w x h across with a 10-unit margin. */
export const fence = (w: number, h: number): Sculpt => (t) => {
  const x0 = 10;
  const y0 = 10;
  const x1 = w + 10;
  const y1 = h + 10;
  const r = rnd(w * 3 + h);
  const rail = (ax: number, ay: number, bx: number, by: number, i: number) => {
    const j = () => (r() - 0.5) * 0.9;
    t.rod(ax + j(), ay + j() - 1, bx + j(), by + j() - 1, 1.25, 7, wood("#83603c", i, 0.8));
    t.rod(ax + j(), ay + j() + 1.6, bx + j(), by + j() + 1.6, 1.15, 3, wood("#745333", i + 50, 0.8));
  };
  const posts: [number, number][] = [];
  const across = 8;
  const down = 5;
  for (let i = 0; i < across; i++) {
    const a = x0 + (w * i) / across;
    const b = x0 + (w * (i + 1)) / across;
    rail(a, y0, b, y0, i);
    rail(a, y1, b, y1, i + 20);
    posts.push([a, y0], [b, y1]);
  }
  for (let i = 0; i < down; i++) {
    const a = y0 + (h * i) / down;
    const b = y0 + (h * (i + 1)) / down;
    rail(x0, a, x0, b, i + 9);
    rail(x1, a, x1, b, i + 30);
    posts.push([x1, a], [x0, b]);
  }
  posts.forEach(([x, y], i) => {
    t.drum(x, y, 3.4, 12, bark("#6b4d31", i), { bevel: 0.8 });
    t.drum(x, y, 2.9, 12.4, endgrain("#9a7a52", 2.9, i), { bevel: 0.6 });
  });
};

const LEAF = "#5d8a3c";

/** A crop plant or herb: a rosette of real leaves, with fruit in the middle when `fruit` is set. */
export function rosette(o: { r: number; leaves: number; layers: number; color?: string; seed: number; fruit?: string; fruits?: number; size?: number; wide?: number }): Sculpt {
  const { r, leaves, layers, color = LEAF, seed, fruit, fruits = 1, size = 2, wide = 0.42 } = o;
  const [cr, cg, cb] = rgb(color);
  return (t) => {
    const c = t.w / t.k / 2;
    const q = rnd(seed * 131 + 17);
    for (let l = 0; l < layers; l++) {
      const k = 1 - l / (layers + 0.6);
      for (let i = 0; i < leaves; i++) {
        const a = (i / leaves) * 6.283 + l * 0.7 + seed + (q() - 0.5) * 0.35;
        const len = r * k * (0.84 + q() * 0.3);
        const m = 0.72 + l * 0.14 + q() * 0.18;
        const x = c + Math.cos(a) * len * 0.52;
        const y = c + Math.sin(a) * len * 0.52;
        // arching over: rises from the stem and droops at the tip
        t.leaf(x, y, 2.4 + l * 1.7, len * 0.54, Math.max(0.5, len * wide * 0.55), a, -Math.cos(a) * 0.3, -Math.sin(a) * 0.3, cr * m, cg * m, cb * m);
      }
    }
    if (!fruit) return;
    const skin = plain(shade(fruit, -0.14), 0.5, 0.2);
    for (let i = 0; i < fruits; i++) {
      const a = (i / fruits) * 6.283 + seed;
      const d = fruits > 1 ? size * 1.25 : 0;
      t.ball(c + Math.cos(a) * d, c + Math.sin(a) * d, size, size, size * 1.6, 3.4, skin);
    }
  };
}

/** Fire ring for a pot, r across the stones' middles, on a (2r+24) square. */
export const potRing = (r: number): Sculpt => (t) => {
  const c = r + 12;
  t.ball(c, c, r, r * 0.85, 1.6, 0, ash);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * 6.283 + 0.3;
    const oak = bark("#5d4129", i);
    t.rod(c + Math.cos(a) * r * 0.42, c + Math.sin(a) * r * 0.36, c + Math.cos(a) * r * 0.86, c + Math.sin(a) * r * 0.74, 2.3, 1.4, (u, v, h, o) => (u < noise(v, i) * 4 - 1 ? char(u, v, h, o) : oak(u, v, h, o)));
  }
  ring(t, c, c, r, 0.85, Math.round(r * 0.42), 7, r, 0.7);
};

/** Iron pot of radius r, empty: what's cooking is drawn in the hollow. On a (2r+16) square. */
export const pot = (r: number): Sculpt => (t) => {
  const c = r + 8;
  const iron = metal("#45444a", 0.5, r);
  t.drum(c, c, r, 20, iron, { bevel: 3.4, hole: r * 0.78 });
  t.drum(c, c, r * 0.97, 21.4, iron, { bevel: 0.9, hole: r * 0.84 });
  t.drum(c, c, r * 0.8, 12, plain("#1b1816"), { bevel: 0.01 });
  // ears for the hanger
  for (const s of [-1, 1]) t.drum(c + s * r, c, 3.4, 19, iron, { bevel: 1, hole: 1.6 });
};

/** Kitchen table with its chopping board, on 62 x 78. */
export const prepTable: Sculpt = (t) => {
  for (const x of [9, 53]) for (const y of [9, 69]) t.slab(x, y, 3, 3, 9, wood(DARK, x + y));
  boards(t, 6, 6, 56, 72, 5, 16, "#87613b", 12, { along: "y", rough: 1.2 });
  t.slab(31, 38, 14, 10, 18.6, wood("#b08a5a", 6, 0), { bevel: 1, corner: 3 });
  t.drum(43, 31, 1, 18.9, plain("#3a281a"), { bevel: 0.2 });
  // a clay jar, a loaf and a cloth
  t.ball(16, 16, 5.4, 5.4, 9, 13, plain("#8a5236", 0.35));
  t.drum(16, 16, 2.6, 23.5, plain("#5c3322", 0.2), { bevel: 0.8, hole: 1.5, floor: 15 });
  t.ball(30, 15, 6.4, 4, 5.4, 15, (u, v, _h, o) => {
    const n = fbm(u * 0.5, v * 0.5);
    const cut = Math.abs(Math.sin(u * 1.1 + 0.6)) < 0.16 ? 1.35 : 1;
    o.r = (0.5 + n * 0.22) * cut;
    o.g = (0.31 + n * 0.18) * cut;
    o.b = (0.15 + n * 0.1) * cut;
    o.bump = cut > 1 ? -0.7 : 0;
    o.gloss = 0;
  }, 0.2);
  t.add(47, 58, 7, 8, 0.3, (u, v) => (Math.abs(u) > 6.4 + noise(v * 0.4, 1) || Math.abs(v) > 7 + noise(u * 0.4, 2) ? NaN : 16.7), cloth("#9a8f7c", 1, 9));
};

/** Bottles on a rack, on 26 x 80. */
export const bottleRack = (n: number, brew: string): Sculpt => (t) => {
  t.slab(13, 40, 8, 35, 10, wood("#745232", 8), { bevel: 1 });
  for (const s of [-1, 1]) t.slab(13 + s * 7.4, 40, 1.1, 35.4, 14, wood("#86623d", 9 + s), { rot: 0, bevel: 0.5 });
  for (let i = 0; i < n; i++) {
    const y = 13 + i * 6.6 - 5;
    if (y > 75) break;
    t.ball(12.4, y + 2, 4.4, 2.7, 5, 10, plain(shade(brew, i % 2 ? 0 : -0.3), 1, 0.3));
    t.rod(16, y + 2, 19.4, y + 2, 1, 12, plain(shade(brew, -0.35), 0.9));
    t.drum(19.6, y + 2, 1.2, 15, wood(PALE, i));
  }
};

/** An open sack of herbs, on 34 x 30. */
export const sack = (herb: string): Sculpt => (t) => {
  t.ball(17, 15, 13, 11, 11, 0, cloth("#8d7450", 1.8, 5));
  t.drum(17, 15, 8, 12.6, cloth("#9a8059", 1.4, 6), { bevel: 1.4, hole: 5.6 });
  t.ball(17, 15, 6.6, 6, 3, 8, plain("#2d3d1e"));
  const [r, g, b] = rgb(herb);
  const q = rnd(6);
  for (let i = 0; i < 60; i++) {
    const a = q() * 6.28;
    const d = Math.sqrt(q()) * 6;
    const m = 0.5 + q() * 0.4;
    t.leaf(17 + Math.cos(a) * d, 15 + Math.sin(a) * d, 11.5 + q() * 1.6, 1.8, 0.8, q() * 6.28, q() - 0.5, q() - 0.5, r * m, g * m, b * m);
  }
};

/** A pole between two posts, `len` long, on (len+14) x 14. */
export const crossbar = (len: number): Sculpt => (t) => {
  t.rod(7, 7, len + 7, 7, 1.5, 10, wood("#7f5c38", len));
  for (const x of [7, len + 7]) {
    t.drum(x, 7, 3, 15, endgrain("#87653f", 3, x), { bevel: 0.8 });
    t.drum(x, 7, 3.2, 12, plain("#94835f"), { bevel: 0.5, hole: 2.4 });
  }
};

/** A bundle of drying herbs hanging from its tie, on 10 x 18, tie at the top. */
export const bundle = (color: string, seed: number): Sculpt => (t) => {
  const [r, g, b] = rgb(shade(color, -0.3));
  const q = rnd(seed * 7 + 2);
  for (let i = 0; i < 70; i++) {
    const u = q();
    const y = 3 + u * 11;
    const x = 5 + (q() - 0.5) * (1.6 + Math.sin(u * 2.6) * 6);
    const m = 0.6 + q() * 0.6;
    t.leaf(x, y, 2 + q() * 3 - Math.abs(x - 5), 2, 0.6, 1.57 + (x - 5) * 0.16 + (q() - 0.5) * 0.6, (5 - x) * 0.2, 0, r * m, g * m, b * m);
  }
  t.slab(5, 3, 1.8, 0.9, 6, plain("#a08a62"), { bevel: 0.4 });
};

/** A hanging fish, tail down, on 8 x 20. */
export const hungFish = (color: string): Sculpt => (t) => {
  t.ball(4, 8.5, 2.5, 6.4, 3.4, 0, (u, v, _h, o) => {
    const [r, g, b] = rgb(shade(color, -0.15));
    const s = 0.5 + 0.5 * Math.sin(v * 5 + Math.sin(u * 5) * 1.4);
    const k = 0.72 + s * 0.24 - (u + 2) * 0.07;
    o.r = r * k;
    o.g = g * k;
    o.b = b * k;
    o.bump = s * 0.2;
    o.gloss = 0.75;
  });
  t.add(4, 16.4, 2.8, 2.4, 0, (u, v) => (Math.abs(u) > 0.7 + (v + 2.4) * 0.45 ? NaN : 1.2), plain(shade(color, -0.35), 0.4));
  t.ball(3, 4.6, 0.5, 0.5, 0.6, 2.6, plain("#0c0c0c", 1));
};

/** A live fish from above, nose at the left, on 30 x 14. Mostly dark back, with the game colour on its sides. */
export const fishBody = (color: string): Sculpt => (t) => {
  const [r, g, b] = rgb(color);
  const l = r * 0.3 + g * 0.59 + b * 0.11;
  const half = (u: number) => 3.3 * Math.sin(Math.PI * Math.min(1, 0.1 + u * 0.86) ** 0.72) * (1 - u * 0.35) + 0.35;
  const web = (root: number): Skin => (u, v, _h, o) => {
    const ray = 0.75 + 0.25 * Math.sin((v / (u + root)) * 26);
    o.r = (l + (r - l) * 0.5) * 0.5 * ray;
    o.g = (l + (g - l) * 0.5) * 0.5 * ray;
    o.b = (l + (b - l) * 0.5) * 0.5 * ray;
    o.gloss = 0.3;
  };
  // tail, forked, then the side fins swept back
  t.add(25.6, 7, 3.4, 4.6, 0, (u, v) => {
    const a = Math.abs(v);
    const k = (u + 3.4) / 6.8;
    return a > 0.6 + k * 3.8 || u > 1 + a * 0.62 ? NaN : 0.9 - a * 0.1;
  }, web(5.5));
  for (const s of [-1, 1]) t.add(10.6, 7 + s * 3.5, 2.5, 1.7, s * 0.72, (u, v) => (Math.abs(v) > 1.5 * Math.sqrt(Math.max(0, 1 - (u / 2.5) ** 2)) ? NaN : 0.7), web(4));
  t.add(12.4, 7, 11.4, 3.7, 0, (u, v) => {
    const w = half((u + 11.4) / 22.8);
    return Math.abs(v) > w ? NaN : 1 + Math.sqrt(1 - (v / w) ** 2) * 3;
  }, (u, v, _h, o) => {
    const k = (u + 11.4) / 22.8;
    const side = Math.min(1, Math.abs(v) / half(k));
    const scale = 0.5 + 0.5 * Math.sin(u * 5.2 + Math.cos(v * 5.2) * 1.5);
    const blotch = fbm(u * 0.4 + 7, v * 0.5 + 3);
    // dark along the back so a heron can't see it, paler down the flanks
    const m = (0.3 + side * 0.55) * (0.72 + blotch * 0.5) * (k < 0.2 ? 0.9 : 0.86 + scale * 0.22);
    o.r = (l + (r - l) * 0.7) * m;
    o.g = (l + (g - l) * 0.7) * m;
    o.b = (l + (b - l) * 0.7) * m;
    o.bump = k < 0.2 ? 0 : scale * 0.12;
    o.gloss = 0.6;
  });
  // the fin along the back, and eyes
  t.rod(10.5, 7, 17, 7, 0.35, 4, plain(shade(color, -0.6)));
  for (const s of [-1, 1]) t.ball(3.4, 7 + s * 1.5, 0.45, 0.45, 0.7, 2.6, plain("#0b0b0b", 1));
};

// ---------- what upgrades add ----------

/** Up to nine logs on 78 x 52, plus a chopping block with an axe in it from `block`. */
export const woodpile = (n: number, color: string, block: boolean): Sculpt => (t) => {
  const rows = n >= 6 ? 3 : n >= 3 ? 2 : 1;
  let left = n;
  for (let r = 0; r < rows && left > 0; r++) {
    const per = Math.min(left, 4 - r);
    for (let i = 0; i < per; i++) log(t, 50 + r * 1.4, 26 + (i - (per - 1) / 2) * 9.6 - r * 1.2, 44, 4.7, r * 7.4, shade(color, -0.12 + ((i * 7 + r * 3) % 5) * 0.05), i * 3 + r * 11);
    left -= per;
  }
  if (!block) return;
  t.drum(12, 32, 9.5, 12, bark("#64472e", 4), { bevel: 1 });
  t.drum(12, 32, 8.3, 12.8, endgrain("#a9814f", 8.3, 5), { bevel: 0.5 });
  t.rod(12, 31, 0.8, 22, 1.1, 15, wood(PALE, 6));
  t.slab(12.6, 31.6, 1.4, 3.6, 18, metal(STEEL, 0.85), { rot: -0.75, bevel: 0.6 });
};

/** A mine cart's body with its ore, on 36 x 40. */
export const cart = (color: string, ore: string): Sculpt => (t) => {
  for (const x of [5.4, 30.6]) for (const y of [12, 28]) t.slab(x, y, 1.6, 4.4, 6, metal("#3a3a3c", 0.6), { bevel: 0.8, corner: 1 });
  const sheet = metal(shade(color, -0.25), 0.45, 4);
  t.slab(18, 20, 12, 14, 15, sheet, { bevel: 1.6, corner: 2.4 });
  t.slab(18, 20, 12.6, 1.2, 15.8, metal(IRON, 0.5), { bevel: 0.4 });
  t.add(18, 20, 9.6, 11.6, 0, (u, v) => (Math.abs(u) > 9.6 || Math.abs(v) > 11.6 ? NaN : 15.1), plain("#1a1614"));
  const q = rnd(14);
  for (const [x, y] of [[-10.6, 0], [10.6, 0], [0, -12.6], [0, 12.6]]) for (let k = -1; k <= 1; k++) t.drum(18 + x + (x ? 0 : k * 7), 20 + y + (y ? 0 : k * 8), 0.7, 15.6, metal("#8a8a8a", 0.6), { bevel: 0.5 });
  for (let i = 0; i < 24; i++) t.boulder(18 + (q() - 0.5) * 16, 20 + (q() - 0.5) * 20, 2.4 + q() * 1.8, 3.4, q, stone(STONES[i % 4], i), 14 + q() * 2, 7);
  for (let i = 0; i < 6; i++) packLode(t, lode(18, 12 + i * 3.4, q() * 3, 15, 1.7, i), ore, i);
};

/** Rails on sleepers, `len` long, on 28 x (len+12). */
export const rails = (len: number): Sculpt => (t) => {
  for (let y = 6; y <= len + 6; y += 9) t.slab(14, y, 11, 2.2, 2.6, wood("#6a4c30", y, 0.9), { bevel: 0.6 });
  for (const x of [8, 20]) t.slab(x, len / 2 + 6, 0.9, len / 2 + 2, 4.8, metal("#83807c", 0.6), { bevel: 0.4 });
};

/** Dock planks running down the page, on 48 x (len+6). */
export const dockEnd = (len: number): Sculpt => (t) => {
  boards(t, 4, 1, 44, len + 1, Math.round(len / 6.8), 6, "#80603f", len, { rough: 2, gap: 0.8 });
  for (const x of [4, 44]) t.drum(x, len - 1, 3.4, 13, endgrain("#7c5c3b", 3.4, x), { bevel: 0.8 });
};

/** The rowboat, bow up, on 34 x 66. */
export const boat: Sculpt = (t) => {
  const half = (v: number) => {
    const k = (v + 30) / 56;
    return k < 0 || k > 1 ? -1 : 12.6 * Math.sin(Math.min(1, k * 1.32) * 1.57) * (k > 0.86 ? 1 - (k - 0.86) * 1.6 : 1);
  };
  const plank = wood("#7c5736", 3, 0.7);
  t.add(17, 34, 13, 32, 0, (u, v) => {
    const w = half(v);
    const d = Math.abs(u) / w;
    if (w < 0 || d > 1) return NaN;
    // gunwale round the edge, ribbed planking curving down inside it
    return d > 0.86 ? 11 : 3.5 + d ** 3 * 6 + (Math.abs(((v + 60) % 8) - 4) < 0.7 ? 0.9 : 0);
  }, (u, v, h, o) => {
    plank(v, u, h, o);
    if (Math.abs(((Math.abs(u) + 0.4) % 3.4) - 1.7) < 0.18) {
      o.r *= 0.6;
      o.g *= 0.6;
      o.b *= 0.6;
    }
  });
  for (const y of [26, 43]) t.slab(17, y, 10.6, 2.2, 9.4, wood("#8b6641", y), { bevel: 0.6 });
  for (const s of [-1, 1]) {
    t.rod(17 + s * 5, 16, 17 + s * 5.6, 48, 0.8, 9.6, wood("#a88457", 4 + s));
    t.slab(17 + s * 5.8, 53, 1.8, 5, 11, wood("#a88457", 6 + s), { bevel: 0.6, corner: 1.4 });
  }
};

/** Tools on a post for each sawmill level, on 56 x (h+12); a saw horse is its own prop. */
export const toolRack = (n: number, color: string): Sculpt => (t) => {
  const h = 26 + n * 6;
  const c = 28;
  for (let i = 0; i < n; i++) {
    const y = 13 + i * 6;
    const s = i % 2 ? -1 : 1;
    t.rod(c, y, c + s * 13, y, 0.9, 9, wood("#8f6a42", i));
    const x = c + s * 14;
    if (i % 3 === 0) t.slab(x, y, 2.6, 3.4, 13.4, honed(color, 0.5, i), { bevel: 0.8 });
    else if (i % 3 === 1) t.rod(x - s * 2, y, x + s * 5, y, 0.9, 10, honed(color, 0.5, i));
    else t.add(x + s * 2, y, 7, 3.4, 0, (u, v) => (Math.abs(v) > 1.6 + (u * s + 7) * 0.12 ? NaN : 11.4), honed(color, 0.5, i));
  }
  t.slab(c, h / 2 + 6, 4.4, h / 2, 12, wood("#77542f", 2), { bevel: 1 });
};

export const sawhorse: Sculpt = (t) => {
  for (const x of [11, 39]) {
    t.rod(x - 5, 3, x + 5, 19, 1.5, 0, wood("#6d4e30", x));
    t.rod(x + 5, 3, x - 5, 19, 1.5, 1, wood("#6d4e30", x + 1));
  }
  t.slab(25, 11, 22, 3.9, 9, wood("#ab8455", 7, 0.1), { bevel: 0.7 });
  t.slab(24, 8, 19, 1, 9.6, wood("#b28c5c", 8, 0), { bevel: 0.3 });
};

/** A stack of planks on bearers, on 52 x 34. */
export const plankStack = (layers: number, color: string): Sculpt => (t) => {
  for (const x of [12, 40]) t.slab(x, 19, 2, 10, 2, wood(DARK, x));
  for (let i = 0; i < layers; i++) {
    for (let j = 0; j < 2; j++) t.slab(26 + ((i * 5 + j * 3) % 4) - 1.5, 22 - i * 1.7 + (j - 0.5) * 7.6, 20.5, 3.6, 4 + i * 2.6, wood(shade(color, -0.18 + ((i + j * 2) % 4) * 0.05), i * 4 + j, 0.1), { bevel: 0.5, rot: ((i * 7 + j) % 3 - 1) * 0.012 });
  }
};

/** A brick chimney looking down its throat, `size` square, on (size+8) square. */
export const chimney = (size: number): Sculpt => (t) => {
  const c = size / 2 + 4;
  const r = rnd(size);
  t.slab(c, c, size / 2, size / 2, 26, stone("#5b514a", 4), { bevel: 2 });
  const bricks = ["#7d5a4a", "#8a6654", "#6f5145", "#856050"];
  const n = 4;
  const w = size / n;
  for (let i = 0; i < n; i++)
    for (const [x, y, rot] of [[c - size / 2 + (i + 0.5) * w, c - size / 2 + 2, 0], [c - size / 2 + (i + 0.5) * w, c + size / 2 - 2, 0], [c - size / 2 + 2, c - size / 2 + (i + 0.5) * w, 1.571], [c + size / 2 - 2, c - size / 2 + (i + 0.5) * w, 1.571]])
      t.slab(x, y, w / 2 - 0.25, 1.9, 29 + r(), stone(bricks[Math.floor(r() * 4)], i * 9 + x), { rot, bevel: 0.6 });
  t.add(c, c, size / 2 - 4, size / 2 - 4, 0, (u, v) => (Math.max(Math.abs(u), Math.abs(v)) > size / 2 - 4 ? NaN : 27.2), plain("#0d0a09"));
};

export const crucible: Sculpt = (t) => {
  t.drum(11, 11, 8.4, 10, stone("#5a524c", 2), { bevel: 1.6, hole: 5.6 });
  t.drum(11, 11, 6, 6, plain("#2a1a12"), { bevel: 0.01 });
};

export const dummy: Sculpt = (t) => {
  t.rod(3, 15, 27, 15, 1.7, 8, wood("#7d5a36", 3));
  const q = rnd(8);
  for (const s of [-1, 1]) for (let i = 0; i < 50; i++) t.leaf(15 + s * (6 + q() * 6), 15 + (q() - 0.5) * 4, 11 + q() * 2, 2.4, 0.35, q() * 0.6 - 0.3, 0, 0, 0.62 * (0.6 + q() * 0.5), 0.5 * (0.6 + q() * 0.5), 0.27);
  t.ball(15, 15, 7.6, 7.6, 12, 2, plain("#8d7440"));
  for (let i = 0; i < 520; i++) {
    const a = q() * 6.28;
    const d = Math.sqrt(q()) * 8.2;
    const m = 0.6 + q() * 0.5;
    t.leaf(15 + Math.cos(a) * d, 15 + Math.sin(a) * d, 2.4 + Math.sqrt(Math.max(0, 1 - (d / 8.6) ** 2)) * 12, 2.2, 0.3, a + (q() - 0.5) * 1.2, -Math.cos(a) * 0.4, -Math.sin(a) * 0.4, 0.66 * m, 0.53 * m, 0.28 * m);
  }
  t.drum(15, 15, 4.2, 15.6, cloth("#8f3a2a", 0.3), { bevel: 0.4 });
  t.drum(15, 15, 2.6, 16, cloth("#b7ab8c", 0.3), { bevel: 0.3 });
  t.drum(15, 15, 1.2, 16.4, cloth("#8f3a2a", 0.3), { bevel: 0.3 });
};

// ---------- the great works ----------
// These are seen from above and in front, so walls face us: a tower is a cylinder lying in the
// picture, a wall is a slab. Each gives its own size and where its spot falls inside it.

export interface Work {
  w: number;
  h: number;
  /** where the work's x,y lands on the sculpture */
  x: number;
  y: number;
  sculpt: Sculpt;
}

const pole = (t: Relief, x0: number, y0: number, x1: number, y1: number, r: number, z: number, seed: number, color = "#7b5734") => t.rod(x0, y0, x1, y1, r, z, wood(color, seed, 0.7));

function scaffold(t: Relief, x: number, y: number, w: number, top: number): void {
  for (const s of [-1, 1]) pole(t, x + s * w, y, x + s * w, y - top, 1.7, 22, s + 3);
  for (let k = 1; k <= 3; k++) pole(t, x - w - 3, y - (top * k) / 3.4, x + w + 3, y - (top * k) / 3.4, 1.3, 24, k + 9);
  pole(t, x - w, y, x + w, y - top * 0.85, 1.2, 25, 15);
}

const DISC = (rx: number, ry: number, z: number, edge: number) => (u: number, v: number) => {
  const d = Math.hypot(u / rx, v / ry);
  return d > 1 ? NaN : z - Math.max(0, d - 1 + edge) * 12;
};

export function lighthouse(stage: number): Work {
  const ox = 66;
  const oy = 160;
  return {
    w: 132, h: 194, x: ox, y: oy,
    sculpt: (t) => {
      // footing: dressed stone laid in two rings
      t.add(ox, oy, 51, 23, 0, DISC(51, 23, 3, 0.06), stone("#66625c", 3, 0.3));
      const r = rnd(12);
      for (const [far, n, tall] of [[0.86, 22, 6], [0.62, 16, 7.4]]) for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283;
        t.slab(ox + Math.cos(a) * 49 * far, oy - 3 + Math.sin(a) * 21 * far, 5.6, 4, tall + r(), stone(STONES[Math.floor(r() * 4)], i * 3 + n, 0.25), { rot: a + 1.571, bevel: 1, corner: 1 });
      }
      if (stage < 2) {
        t.add(ox, oy - 6, 30, 12, 0, DISC(30, 12, 10, 0.1), stone("#7a756d", 6));
        scaffold(t, ox, oy - 4, 34, 60);
        return;
      }
      const H = 118;
      const base = oy - 6;
      // the tower: courses of painted stone, weather-stained, round enough to shade itself
      t.add(ox, base - H / 2, 28, H / 2 + 6, 0, (u, v) => {
        const k = (H / 2 - v) / H;
        const rr = 26 - 9 * k;
        const foot = v - H / 2 - Math.sqrt(Math.max(0, 1 - (u / rr) ** 2)) * 5;
        return Math.abs(u) > rr || foot > 0 || k > 1 ? NaN : 10 + Math.sqrt(1 - (u / rr) ** 2) * rr;
      }, (u, v, _h, o) => {
        const k = (H / 2 - v) / H;
        const rr = 26 - 9 * k;
        const around = Math.asin(Math.max(-1, Math.min(1, u / rr)));
        const row = Math.floor(k * 26);
        const join = Math.min(((k * 26) % 1) * 4.5, Math.abs((((around * 26) / 7 + row * 0.5) % 1 + 1) % 1) * 7);
        const red = Math.floor(k * 5) % 2 === 1;
        const wear = fbm(around * 9 + 3, k * 34);
        const streak = noise(around * 14, k * 3) * 0.22;
        const t0 = 0.68 + wear * 0.34 - streak + (noise(u * 2, v * 2) - 0.5) * 0.1;
        // paint flaking off to the stone
        const bare = wear > 0.68 ? 0.55 : 0;
        const c = red ? [0.6, 0.2, 0.155] : [0.8, 0.77, 0.7];
        o.r = (c[0] + (0.5 - c[0]) * bare) * t0;
        o.g = (c[1] + (0.48 - c[1]) * bare) * t0;
        o.b = (c[2] + (0.44 - c[2]) * bare) * t0;
        o.bump = (join < 0.5 ? -0.5 : 0) + wear * 0.5;
        o.gloss = 0.08;
      });
      const hole = (x: number, y: number, hw: number, hh: number) => {
        t.slab(x, y, hw + 1.4, hh + 1.4, 39, stone("#8d877d", x), { bevel: 0.6, corner: 1.6 });
        t.add(x, y, hw, hh, 0, (u, v) => (Math.abs(u) > hw || Math.abs(v) > hh ? NaN : 39.4), plain("#1f1b18"));
      };
      hole(ox - 0.5, oy - 54, 2.6, 3.6);
      hole(ox - 0.5, oy - 88, 2.2, 3.2);
      boards(t, ox - 5, oy - 22, ox + 5, oy - 4, 4, 39.5, "#5d3f26", 5, { along: "y", rough: 0.2, nails: false });
      const top = base - H;
      t.add(ox, top, 26, 6.5, 0, DISC(26, 6.5, 40, 0.1), metal("#47484c", 0.5));
      for (let i = 0; i < 9; i++) pole(t, ox - 24 + i * 6, top - 1, ox - 24 + i * 6, top - 9, 0.5, 42, i, "#55575c");
      pole(t, ox - 25, top - 9, ox + 25, top - 9, 0.7, 43, 4, "#55575c");
      if (stage < 3) scaffold(t, ox, top + 2, 16, 24);
    },
  };
}

/** The cap over the lamp room, on 40 x 24. */
export const lampCap: Sculpt = (t) => {
  t.add(20, 14, 16, 9, 0, (u, v) => {
    const half = ((v + 9) / 18) * 15.5;
    return Math.abs(u) > half ? NaN : 4 + Math.sqrt(Math.max(0, 1 - (u / half) ** 2)) * half * 0.8;
  }, metal("#8d3a2b", 0.4, 5));
  t.ball(20, 4, 2, 2, 4, 6, metal("#a9874a", 0.9));
};

export function greenhouse(stage: number): Work {
  const w = 82;
  const h = 46;
  const ox = 96;
  const oy = 72;
  return {
    w: 192, h: 146, x: ox, y: oy,
    sculpt: (t) => {
      const brick = ["#7a5042", "#87594a", "#6d483c", "#805547"];
      masonry(t, ox - w - 2, oy - h - 2, ox + w + 2, oy - h + 5, 2, 9, 1, brick);
      masonry(t, ox - w - 2, oy - h + 5, ox - w + 5, oy + h, 13, 9, 2, brick);
      masonry(t, ox + w - 5, oy - h + 5, ox + w + 2, oy + h, 13, 9, 3, brick);
      masonry(t, ox - w - 2, oy + h - 1, ox + w + 2, oy + h + 10, 3, 9, 4, brick);
      t.slab(ox, oy, w - 5, h - 4, 1.4, stone("#857d70", 6), { bevel: 0.3 });
      for (let i = 0; i < 3; i++) {
        const by = oy - h + 20 + i * 26;
        t.slab(ox, by, w - 11, 9, 4.6, wood("#6e4d30", i), { bevel: 0.7 });
        t.add(ox, by, w - 13, 7.4, 0, (u, v) => (Math.abs(v) > 7.4 ? NaN : 4.7 + noise(u * 0.6, v * 0.6 + i)), soil);
        if (stage < 2) continue;
        const q = rnd(i * 5 + 2);
        for (let k = 0; k < 9; k++) {
          const px = ox - w + 22 + k * 17;
          for (let l = 0; l < 26; l++) {
            const a = q() * 6.28;
            const d = Math.sqrt(q()) * 7;
            const m = 0.5 + q() * 0.5;
            t.leaf(px + Math.cos(a) * d, by + Math.sin(a) * d, 7 + (7 - d) * 0.7 + q(), 3.2, 1.3, a, -Math.cos(a) * 0.4, -Math.sin(a) * 0.4, 0.34 * m, (k % 3 ? 0.52 : 0.62) * m, 0.2 * m);
          }
          if (stage >= 3 && (k + i) % 3 === 0) for (let f = 0; f < 3; f++) t.ball(px + Math.cos(f * 2.1) * 3, by + Math.sin(f * 2.1) * 3, 1.7, 1.7, 2.4, 12, plain(["#c9983a", "#b8493c", "#8f6fc0"][(k + i + f) % 3], 0.5));
        }
      }
      // white-painted glazing bars with a real ridge
      const paint = plain("#b9beb8", 0.2);
      const cols = 6;
      for (let c = 0; c <= cols; c++) {
        const x = ox - w + (c * w * 2) / cols;
        for (const s of [-1, 1]) t.add(x, oy + (s * h) / 2, 1, h / 2, 0, (u, v) => (Math.abs(u) > 1 || Math.abs(v) > h / 2 ? NaN : 27 - Math.abs(v * s + h / 2) * 0.28), paint);
      }
      for (const v of [-0.66, 0.66]) t.slab(ox, oy + v * h, w, 0.8, 19, paint, { bevel: 0.3 });
      for (const v of [-1, 1]) t.slab(ox, oy + v * h, w + 1, 1.4, 15, paint, { bevel: 0.4 });
      t.slab(ox, oy, w + 1, 1.7, 30, paint, { bevel: 0.7 });
      if (stage < 2) scaffold(t, ox + w - 16, oy + h, 14, 30);
      else if (stage >= 3) t.rod(ox + w - 17, oy - h - 16, ox + w - 17, oy - h + 4, 4, 14, metal("#4b4846", 0.4));
    },
  };
}

/** How high the Lookout Post's floor stands: a rung or two more with every level. */
export const lookoutHeight = (level: number) => 28 + Math.min(level, 10) * 4;

/** The Lookout Post: a floor on legs, then a roof over it, then a lantern under the roof. */
export function lookoutPost(level: number): Work {
  const H = lookoutHeight(level);
  const w = 15;
  const ox = 32;
  const oy = H + 46;
  const py = oy - H;
  return {
    w: 64, h: oy + 12, x: ox, y: oy,
    sculpt: (t) => {
      for (const s of [-1, 1]) {
        t.boulder(ox + s * w, oy + 1, 4.6, 3.8, rnd(s + 14), stone("#7a756e", s + 23, 0.4));
        pole(t, ox + s * w * 0.66, oy - 7, ox + s * w * 0.54, py, 1.7, 2, s + 140, "#5d4128");
      }
      // one more pair of braces for each stretch of leg
      const bays = level >= 7 ? 3 : level >= 3 ? 2 : 1;
      for (let k = 0; k < bays; k++) {
        const y0 = oy - (H * k) / bays - 2;
        const y1 = oy - (H * (k + 1)) / bays;
        pole(t, ox - w * 0.94, y0, ox + w * 0.86, y1, 1.1, 8, k + 120, "#6c4b2d");
        pole(t, ox + w * 0.94, y0, ox - w * 0.86, y1, 1.1, 10, k + 130, "#6c4b2d");
      }
      for (const s of [-1, 1]) pole(t, ox + s * w, oy, ox + s * w * 0.84, py, 2.2, 12, s + 150, "#7e5a37");
      for (const s of [-1, 1]) pole(t, ox + s * 4, oy + 1, ox + s * 3.6, py, 0.8, 16, s + 160, "#94704a");
      for (let y = oy - 5; y > py + 3; y -= 5.4) pole(t, ox - 4, y, ox + 4, y, 0.7, 17.2, y + 162, "#94704a");
      boards(t, ox - w - 4, py - 4, ox + w + 4, py + 4, 3, 24, "#7a5735", 19);
      // posts and a rail to lean on; they carry the roof once there is one
      const roof = level >= 4;
      for (const s of [-1, 1]) pole(t, ox + s * w, py - 3, ox + s * w, py - (roof ? 23 : 13), 1.4, 26, s + 170);
      pole(t, ox - w - 3, py - 11, ox + w + 3, py - 11, 1.1, 28, 172);
      if (level >= 7) {
        t.rod(ox, py - 24, ox, py - 19, 0.7, 20, metal(IRON, 0.4));
        t.slab(ox, py - 16, 3.2, 3.8, 21, metal("#3f3b38", 0.5), { bevel: 0.6, corner: 0.8 });
      }
      if (roof) gable(t, ox, py - 38, py - 20, w + 9, 34, "#68402f", 17);
    },
  };
}

export function watchtower(stage: number): Work {
  const ox = 56;
  const oy = 166;
  const w = 30;
  const H = 96;
  return {
    w: 112, h: 186, x: ox, y: oy,
    sculpt: (t) => {
      for (const s of [-1, 1]) {
        t.boulder(ox + s * w, oy + 2, 7, 6, rnd(s + 4), stone("#7a756e", s + 3, 0.4));
        pole(t, ox + s * w * 0.7, oy - 10, ox + s * w * 0.56, oy - H, 2.6, 2, s + 40, "#5d4128");
      }
      for (let k = 0; k < 3; k++) {
        const y0 = oy - (H * k) / 3;
        const y1 = oy - (H * (k + 1)) / 3;
        pole(t, ox - w * 0.94, y0, ox + w * 0.86, y1, 1.6, 9, k + 20, "#6c4b2d");
        pole(t, ox + w * 0.94, y0, ox - w * 0.86, y1, 1.6, 11, k + 30, "#6c4b2d");
      }
      for (const s of [-1, 1]) pole(t, ox + s * w, oy, ox + s * w * 0.8, oy - H, 3.3, 12, s + 50, "#7e5a37");
      pole(t, ox - 6, oy, ox - 5, oy - H, 1.1, 17, 60, "#94704a");
      pole(t, ox + 6, oy, ox + 5, oy - H, 1.1, 17, 61, "#94704a");
      for (let k = 1; k < 11; k++) pole(t, ox - 6, oy - (H * k) / 11, ox + 6, oy - (H * k) / 11, 0.9, 18.4, 62 + k, "#94704a");
      if (stage < 2) return scaffold(t, ox, oy - H + 6, w + 6, 20);
      const py = oy - H;
      boards(t, ox - w - 6, py - 6, ox + w + 6, py + 7, 3, 26, "#7a5735", 9);
      for (const s of [-1, 1]) pole(t, ox + s * w, py - 6, ox + s * w, py - 32, 2, 28, s + 70);
      pole(t, ox - w - 4, py - 16, ox + w + 4, py - 16, 1.5, 30, 72);
      // a gable of shingles facing us
      gable(t, ox, py - 54, py - 27, w + 15, 36, "#68402f", 7);
    },
  };
}

/** A shingled triangle: peak at y0, eaves at y1, `half` wide at the bottom. */
function gable(t: Relief, x: number, y0: number, y1: number, half: number, z: number, color: string, seed: number): void {
  const rows = 5;
  const rh = (y1 - y0) / rows;
  for (let j = rows - 1; j >= 0; j--) {
    const w = (half * (j + 1)) / rows;
    const r = rnd(seed * 9 + j);
    for (let a = -w; a < w; a += 6) {
      const b = Math.min(w, a + 6);
      const skin = wood(shade(color, (r() - 0.6) * 0.4), seed + j * 7 + a, 0.7);
      const hh = rh * 0.66;
      const cy = y0 + j * rh + hh;
      const mid = (a + b) / 2;
      const hw = (b - a) / 2 - 0.15;
      t.add(x + mid, cy, hw, hh, 0, (u, v) => {
        // cut along the slope at the sides
        const edge = (half * (cy + v - y0)) / (y1 - y0);
        return Math.abs(mid + u) > edge || Math.abs(u) > hw ? NaN : z + (rows - j) * 0.12 + (v / hh) * 0.9;
      }, (u, v, h, o) => skin(v, u, h, o));
    }
  }
}

export function hall(stage: number): Work {
  const w = 92;
  const h = 44;
  const ox = 118;
  const oy = 78;
  return {
    w: 236, h: 146, x: ox, y: oy,
    sculpt: (t) => {
      masonry(t, ox - w - 6, oy - h - 4, ox + w + 6, oy + h + 12, 12, 3, 7);
      boards(t, ox - w, oy - h, ox + w, oy + h, 11, 5, "#86623d", 20);
      if (stage < 2) return scaffold(t, ox - w + 20, oy + h, 16, 34);
      const eave = oy + h - 18;
      const ridge = oy - h + 4;
      const x0 = ox - w - 8;
      const span = (w + 8) * 2;
      // the wall under the eaves, in upright planks
      boards(t, ox - w + 4, eave - 2, ox + w - 4, oy + h + 7, 23, 12, "#6f4c2d", 31, { along: "y", rough: 0.3, nails: false });
      for (const dx of [-w + 5, -44, 44, w - 5]) pole(t, ox + dx, eave, ox + dx, oy + h + 8, 2.4, 11, dx + 100, "#5f4128");
      if (stage >= 3) {
        for (const dx of [-66, -26, 26, 66]) {
          t.slab(ox + dx, eave + 11, 8, 6.4, 17, wood("#4e3520", dx), { bevel: 0.7 });
          t.add(ox + dx, eave + 11, 6, 4.4, 0, (u, v) => (Math.abs(u) < 0.6 || Math.abs(v) < 0.5 || Math.abs(u) > 6 || Math.abs(v) > 4.4 ? NaN : 17.2), plain("#d79a4c", 0.6));
        }
        t.slab(ox, eave + 13, 12.5, 12.4, 17, wood("#4e3520", 88), { bevel: 0.8 });
        boards(t, ox - 10, eave + 3, ox + 10, oy + h + 7, 5, 18, "#69462a", 44, { along: "y", rough: 0.1 });
        t.drum(ox + 6, eave + 14, 1.4, 20.5, metal("#77706a", 0.7), { bevel: 0.5, hole: 0.7, floor: 18 });
      }
      const cover = stage >= 3 ? 1 : 0.55;
      if (stage < 3) for (let x = x0 + span * cover + 6; x < x0 + span; x += 16) pole(t, x, ridge - 12, x, eave, 2, 30, x);
      // back slope, front slope, then the ridge beam with its carved ends
      shingles(t, x0, ridge - 14, x0 + span * cover, ridge, 3, 32, "#4b2e22", 3);
      shingles(t, x0, ridge, x0 + span * cover, eave + 1, 9, 34, "#6d4431", 5);
      pole(t, x0 - 2, ridge, x0 + span + 2, ridge, 3, 35, 90, "#553722");
      if (stage < 3) return;
      for (const s of [-1, 1]) {
        const ex = ox + s * (w + 8);
        let px = ex;
        let py = ridge;
        for (let i = 1; i <= 7; i++) {
          const k = i / 7;
          const nx = ex + s * (32 * k * (1 - k) + 12 * k * k);
          const ny = ridge - 12 * k * (1 - k) - 20 * k * k;
          pole(t, px, py, nx, ny, 3 - k * 1.1, 34, i, "#5d3d26");
          px = nx;
          py = ny;
        }
        t.ball(px, py, 3.6, 2.6, 5, 36, wood("#5d3d26", 9));
      }
      t.add(ox + 34, ridge + 10, 8, 4.4, 0, DISC(8, 4.4, 40, 0.2), plain("#17100b"));
    },
  };
}

export function statue(): Work {
  return {
    w: 60, h: 92, x: 26, y: 76,
    sculpt: (t) => {
      const x = 26;
      const y = 76;
      masonry(t, x - 18, y - 12, x + 18, y + 3, 2, 10, 5);
      t.slab(x, y - 14, 16, 3.4, 13, stone("#8a857c", 4), { bevel: 1 });
      const marble = stone("#99958b", 8, 0.35);
      // the cloak, in long folds
      t.add(x, y - 30, 11, 16, 0, (u, v) => {
        const k = (v + 16) / 32;
        const half = 3.4 + 7 * Math.sqrt(Math.max(0, k));
        return Math.abs(u) > half ? NaN : 8 + Math.sqrt(1 - (u / half) ** 2) * half + Math.sin(u * 1.5 + v * 0.05) * 0.9 * k;
      }, marble);
      t.rod(x + 4, y - 36, x + 11.5, y - 55, 2, 10, marble, 0.75);
      t.ball(x, y - 50, 5.4, 6, 9, 10, marble);
      t.ball(x, y - 47, 6.6, 4.4, 6, 8, marble);
      t.rod(x + 11, y - 52, x + 13, y - 60, 1.5, 12, metal("#7a6238", 0.6));
    },
  };
}

/** A planned work: stakes, and a board with nothing on it yet. On 160 x 120, spot at 80,70. */
export const plannedPlot: Sculpt = (t) => {
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 6.283;
    pole(t, 80 + Math.cos(a) * 70, 70 + Math.sin(a) * 34, 80 + Math.cos(a) * 70, 61 + Math.sin(a) * 34, 1.7, 1, i);
  }
  pole(t, 80, 74, 80, 48, 1.9, 1, 14, "#6b4b2d");
  boards(t, 62, 38, 98, 56, 3, 7, "#a07c50", 6);
  for (const [y, w] of [[43, 11], [49, 8]]) t.slab(78 + (w - 11) * 0.8, y, w, 0.7, 7.6, plain("#4a3422"), { bevel: 0.2 });
};

export const lanternPost: Sculpt = (t) => {
  // on 20 x 40, foot at 6,36
  t.rod(6, 36, 6, 5, 1.4, 1, wood("#4f3a28", 3));
  t.rod(5.5, 5.4, 15, 5.4, 1, 2, metal(IRON, 0.4));
  t.slab(14, 11, 4.6, 5.6, 6, metal("#3f3b38", 0.5), { bevel: 0.7, corner: 1 });
};

// ---------- the pond ----------

/** A lily pad of radius r, its notch at +x, on a (2r+10) square. */
export const lily = (r: number, seed: number, flower: boolean): Sculpt => (t) => {
  const c = r + 5;
  t.add(c, c, r, r, seed, (u, v) => {
    const d = Math.hypot(u, v);
    const a = Math.atan2(v, u);
    const rim = r * (0.95 + Math.sin(a * 5 + seed) * 0.02 + noise(a * 3 + 9, seed) * 0.05);
    if (d > rim || Math.abs(a) < 0.17 + (d / r) * 0.06) return NaN;
    // cupped, with ribs running out from the stem
    return 1 + (d / r) ** 3 * 1 + Math.max(0, Math.cos(a * 13)) ** 8 * 0.25;
  }, (u, v, _h, o) => {
    const d = Math.hypot(u, v) / r;
    const a = Math.atan2(v, u);
    const n = fbm(u * 0.35 + seed * 9, v * 0.35);
    const rib = Math.max(0, Math.cos(a * 13)) ** 10 * 0.14;
    const k = 0.7 + n * 0.5 + rib;
    // browning at the rim, and in the odd spot
    const old = Math.min(1, Math.max(0, d - 0.86) * 4 + Math.max(0, noise(u * 0.8, v * 0.8 + seed) - 0.78) * 3);
    o.r = (0.22 + old * 0.24) * k;
    o.g = (0.36 - old * 0.04) * k;
    o.b = 0.15 * k;
    o.gloss = 0.5;
    o.bump = n * 0.3;
  });
  if (!flower) return;
  for (let l = 0; l < 3; l++) for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.283 + l * 0.4;
    const len = 4.4 - l * 1.1;
    const w = 0.62 + l * 0.1;
    t.leaf(c + Math.cos(a) * len * 0.5 - r * 0.25, c + Math.sin(a) * len * 0.5, 3 + l * 1.4, len * 0.55, 1, a, -Math.cos(a) * 0.6, -Math.sin(a) * 0.6, w * 1.08, w * 0.96, w * 0.98);
  }
  t.ball(c - r * 0.25, c, 1.1, 1.1, 1.4, 6, plain("#b98a2a"));
};

/** A clump of reeds and cattails, leaning up the picture, on 60 x 60 with its foot in the middle. */
export const reeds = (seed: number): Sculpt => (t) => {
  const r = rnd(30 + seed);
  for (let j = 0; j < 34; j++) {
    const x = 30 + (r() - 0.5) * 22;
    const y = 32 + (r() - 0.5) * 11;
    const len = 9 + r() * 14;
    const lean = -1.45 + (r() - 0.5) * 1.5;
    const bend = (r() - 0.5) * 0.7;
    const m = 0.7 + r() * 0.5;
    const dry = r() < 0.25;
    let px = x;
    let py = y;
    for (let s = 0; s < 6; s++) {
      const a = lean + bend * (s / 5);
      const l = len / 6;
      px += Math.cos(a) * l;
      py += Math.sin(a) * l;
      const [cr, cg, cb] = dry ? [0.46, 0.39, 0.22] : [0.27 + s * 0.02, 0.36 + s * 0.015, 0.15];
      t.leaf(px, py, 2 + s * 3, l * 0.75, 0.85 - s * 0.1, a, 0.3, -0.2, cr * m, cg * m, cb * m);
    }
    if (j % 6 === 0) {
      t.rod(px, py, px + Math.cos(lean) * 5, py + Math.sin(lean) * 5, 1.15, 20, cloth("#5a3820", 0.1, j));
      t.leaf(px + Math.cos(lean) * 6, py + Math.sin(lean) * 6, 21, 1.4, 0.3, lean, 0, 0, 0.5, 0.42, 0.26);
    }
  }
};

/** One shore stone of radius r, on a (3r+4) square. */
export const shoreStone = (r: number, seed: number): Sculpt => (t) => {
  const c = r * 1.5 + 2;
  t.boulder(c, c, r, r * 0.9, rnd(seed * 7 + 5), stone(STONES[seed % 4], seed, 0.35));
};

/** A trader's covered cart, on 100 x 60, shafts to the right. */
export const wagon: Sculpt = (t) => {
  for (const y of [11, 49]) for (const x of [24, 58]) t.slab(x, y, 9, 2.2, 8, wood("#5a3f28", x + y), { bevel: 0.8, corner: 1.2 });
  boards(t, 14, 15, 74, 45, 5, 9, "#77552f", 3);
  for (const y of [23, 37]) t.rod(74, y, 96, y + (30 - y) * 0.2, 1.3, 6, wood("#7d5a34", y));
  const canvas = cloth("#a89a7e", 1.4, 11);
  t.add(40, 30, 24, 15.5, 0, (u, v) => {
    const hoop = Math.cos((u / 24) * Math.PI * 3) * 0.9;
    const half = 14.4 + hoop * 0.5;
    return Math.abs(v) > half ? NaN : 12 + Math.sqrt(1 - (v / half) ** 2) * 13 + hoop;
  }, canvas);
  t.slab(69, 30, 3, 9, 13, wood("#866139", 8), { bevel: 0.8 });
};
