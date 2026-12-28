// The things people leave about where they work, and the rocks and fallen trunks that were there
// before them. Sculpted like every other prop (relief.ts); sizes are in world units.
import { STONES } from "./ore";
import { rnd, shade } from "./paint";
import { bark, cloth, endgrain, fbm, metal, noise, plain, rgb, stone, wood } from "./relief";
import type { Skin } from "./relief";
import { boards, log } from "./props";
import type { Sculpt } from "./props";

const IRON = "#4b4d52";

const strawSkin = (seed: number): Skin => (u, v, _h, o) => {
  const s = noise(u * 0.5 + seed, v * 2.6);
  const k = 0.56 + s * 0.5 + (noise(u * 2.2, v * 2.2 + seed) - 0.5) * 0.36;
  o.r = 0.66 * k;
  o.g = 0.54 * k;
  o.b = 0.3 * k;
  o.bump = s * 0.9;
  o.gloss = 0;
};

const mossy = (base: Skin, seed: number, much: number): Skin => (u, v, h, o) => {
  base(u, v, h, o);
  const m = Math.min(0.92, Math.max(0, (fbm(u * 0.1 + seed, v * 0.1 + seed * 3) - 0.62 + much * 0.24) * 6));
  const f = 0.6 + noise(u * 1.6, v * 1.6) * 0.6;
  o.r += (0.25 * f - o.r) * m;
  o.g += (0.32 * f - o.g) * m;
  o.b += (0.11 * f - o.b) * m;
  o.bump += m * noise(u * 2.2, v * 2.2) * 1.2;
};

/** What's left of a tree: roots gripping the ground, a sawn top, moss on the old ones. On 44 x 44. */
export const stump = (r: number, seed: number, old: number): Sculpt => (t) => {
  const q = rnd(seed * 17 + 3);
  const skin = mossy(bark("#5a412b", seed), seed, old);
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + q() * 0.6;
    const len = r * (1 + q() * 0.4);
    t.add(22 + Math.cos(a) * len * 0.62, 22 + Math.sin(a) * len * 0.62, len * 0.62, r * 0.34, a, (u, v) => {
      const k = 0.5 - u / (len * 1.24);
      const half = r * (0.08 + 0.34 * k);
      return Math.abs(v) > half ? NaN : 0.4 + k * 6 * Math.sqrt(1 - (v / half) ** 2);
    }, skin);
  }
  t.drum(22, 22, r, 9, skin, { bevel: 1.6 });
  t.drum(22, 22, r * 0.88, 9.8, mossy(endgrain(old > 0.3 ? "#7d6a4c" : "#b08a56", r * 0.88, seed), seed + 4, old * 0.6), { bevel: 0.5 });
};

/** A split log to sit on, flat side up, on (len + 12) x 22. */
export const seat = (len: number, seed: number): Sculpt => (t) => {
  for (const x of [len * 0.24 + 6, len * 0.76 + 6]) t.slab(x, 11, 2.6, 8, 4, bark("#54402c", seed + x), { bevel: 1.4 });
  t.add(len / 2 + 6, 11, len / 2, 7, 0, (u, v) => {
    const d = v / 7;
    return Math.abs(u) > len / 2 - noise(v * 0.4, seed) * 1.2 || Math.abs(d) > 1 ? NaN : Math.min(9.4, 4 + Math.sqrt(1 - d * d) * 8);
  }, (u, v, h, o) => (h > 9.2 ? wood("#8b6b46", seed, 0.8)(u, v, h, o) : bark("#5d452e", seed)(u, v, h, o)));
};

/** Slatted box, open on top unless `full` is empty; on 32 x 28. */
export const crate = (seed: number, full?: { colors: string[]; size: number; shape: "round" | "fish" | "leaf" }): Sculpt => (t) => {
  t.slab(16, 14, 12, 10, 9, wood("#6f5031", seed), { bevel: 0.6 });
  if (!full) {
    boards(t, 4, 4, 28, 24, 4, 12, "#8d6a43", seed, { rough: 0.5 });
    for (const x of [8, 24]) t.slab(x, 14, 1.5, 10, 13.2, wood("#7a5836", seed + x), { bevel: 0.4 });
    return;
  }
  t.slab(16, 14, 10.6, 8.6, 9.4, plain("#1f160e"), { bevel: 0.2 });
  const r = rnd(seed * 29 + 1);
  const { size, shape, colors } = full;
  for (let i = 0; i < (shape === "leaf" ? 110 : shape === "fish" ? 13 : 26); i++) {
    const tint = shade(colors[Math.floor(r() * colors.length)], -0.25 + r() * 0.2);
    if (shape === "leaf") {
      const [cr, cg, cb] = rgb(tint);
      t.leaf(16 + (r() - 0.5) * 18, 14 + (r() - 0.5) * 14, 9 + r() * 4, size * 0.6, 1, r() * 6.28, r() - 0.5, r() - 0.5, cr, cg, cb);
    } else if (shape === "fish") {
      // laid side by side, heads all the same way
      const x = 16 + (r() - 0.5) * 6;
      const y = 7.5 + (i % 7) * 2.2;
      const a = 0.1 + (r() - 0.5) * 0.4;
      const [cr, cg, cb] = rgb(tint);
      t.add(x, y, size, 1.7, a, (u, v) => ((u / size) ** 2 + (v / 1.7) ** 2 > 1 ? NaN : 10 + (i > 6 ? 1.4 : 0) + Math.sqrt(1 - (u / size) ** 2 - (v / 1.7) ** 2) * 2), (u, v, _h, o) => {
        // dark along the back, pale below
        const k = 0.75 + (v / 1.7) * 0.4 + (noise(u * 3, v * 3 + i) - 0.5) * 0.3 - (u > size * 0.62 ? 0.2 : 0);
        o.r = cr * k;
        o.g = cg * k;
        o.b = cb * k;
        o.bump = 0;
        o.gloss = 0.5;
      });
      for (const s of [-0.5, 0.5]) t.leaf(x - Math.cos(a) * (size + 0.8), y - Math.sin(a) * (size + 0.8) + s, 11, 1.8, 0.6, a + s * 1.4, 0, 0, cr * 0.7, cg * 0.7, cb * 0.7);
    } else t.ball(16 + (r() - 0.5) * 18, 14 + (r() - 0.5) * 14, size, size * (0.8 + r() * 0.2), size * 1.6, 8 + r() * 1.6, plain(tint, 0.3, 0.3));
  }
  for (const [x, y, w, h, rot] of [[16, 4.4, 12.4, 1.4, 0], [16, 23.6, 12.4, 1.4, 0], [4.4, 14, 10, 1.4, 1.571], [27.6, 14, 10, 1.4, 1.571]]) t.slab(x, y, w, h, 13.4, wood("#8d6a43", seed + x), { rot, bevel: 0.5 });
};

/** On 26 x 26. `fill`: a lid of staves, or what's in it. */
export const barrel = (seed: number, fill?: "water" | "ale"): Sculpt => (t) => {
  const stave = (u: number, v: number) => Math.floor(((Math.atan2(v, u) + 3.142) / 6.283) * 14);
  t.drum(13, 13, 10.4, 12, (u, v, h, o) => wood("#74502f", seed + stave(u, v) * 3)(h * 2, Math.atan2(v, u) * 10, h, o), { bevel: 3 });
  for (const [r, z] of [[10.6, 9], [9.6, 14.4]]) t.drum(13, 13, r, z, metal(IRON, 0.35, seed), { bevel: 0.5, hole: r - 1 });
  if (fill) {
    const [cr, cg, cb] = rgb(fill === "water" ? "#1d2e31" : "#4a2a12");
    t.drum(13, 13, 8.4, 12.6, (u, v, _h, o) => {
      const w = noise(u * 0.5 + seed, v * 0.5);
      o.r = cr * (0.7 + w * 0.6);
      o.g = cg * (0.7 + w * 0.6);
      o.b = cb * (0.7 + w * 0.6);
      o.bump = w * 0.5;
      o.gloss = 0.35;
    }, { bevel: 0.1 });
  } else boards(t, 7, 7, 19, 19, 4, 13.4, "#846040", seed, { nails: false, rough: 0 });
};

/** On 40 x 26. */
export const hay = (seed: number): Sculpt => (t) => {
  t.slab(20, 13, 16, 9.6, 12, strawSkin(seed), { bevel: 2.6, corner: 2.6 });
  for (const x of [13, 27]) t.slab(x, 13, 0.5, 9.8, 12.5, plain("#5b4426"), { bevel: 0.3 });
  const r = rnd(seed * 7 + 2);
  for (let i = 0; i < 46; i++) t.leaf(20 + (r() - 0.5) * 38, 13 + (r() - 0.5) * 24, 1 + r() * 2, 3 + r() * 2.4, 0.35, r() * 6.28, 0, 0, 0.62 * (0.7 + r() * 0.4), 0.5 * (0.7 + r() * 0.4), 0.27);
};

/** A barrow parked on its legs, handles to the left; on 60 x 32. */
export const barrow = (load: "ore" | "earth" | "wood", tint: string, seed: number): Sculpt => (t) => {
  for (const y of [8, 24]) t.rod(3, y + (16 - y) * -0.1, 48, 16 + (y - 16) * 0.42, 1.2, 5, wood("#80603c", seed + y));
  t.slab(51, 16, 5.4, 1.5, 9, metal(IRON, 0.4), { bevel: 0.7, corner: 1.2 });
  t.slab(32, 16, 13, 10, 13, wood("#775534", seed), { bevel: 1.2, corner: 1.4 });
  t.slab(32, 16, 11, 8, 13.1, plain("#20170f"), { bevel: 0.1 });
  const r = rnd(seed * 41 + 7);
  for (let i = 0; i < 30; i++) {
    const x = 32 + (r() - 0.5) * 18;
    const y = 16 + (r() - 0.5) * 12;
    if (load === "wood") log(t, 32 + (r() - 0.5) * 3, 10 + (i % 4) * 4, 17, 2.1, 11 + Math.floor(i / 4) * 0.5, tint, i);
    else t.boulder(x, y, 2 + r() * 2.4, 3.4, r, load === "ore" && r() < 0.3 ? stone(tint, i, 0) : load === "ore" ? stone(STONES[i % 4], i) : plain("#4a3422", 0, 0.5), 12 + r() * 2.5, 7);
    if (load === "wood" && i > 6) break;
  }
};

/** A wheel in its frame over a drip tray, on 36 x 30. */
export const grindstone: Sculpt = (t) => {
  for (const y of [6, 24]) t.slab(18, y, 14, 1.9, 9, wood("#76552f", y), { bevel: 0.7 });
  for (const x of [6, 30]) t.slab(x, 15, 1.7, 10, 7, wood("#6b4c2b", x), { bevel: 0.6 });
  t.slab(18, 15, 9.6, 2.7, 16, stone("#8b8479", 5), { bevel: 1.4, corner: 2.4 });
  t.rod(18, 4, 18, 26, 0.9, 11, metal(IRON, 0.6));
  t.rod(18, 26, 23, 28.4, 0.8, 11, metal(IRON, 0.6));
};

/** On 52 x 42. */
export const coalHeap = (seed: number): Sculpt => (t) => {
  const r = rnd(seed * 13 + 1);
  const coal: Skin = (u, v, _h, o) => {
    const g = 0.085 + noise(u * 0.8 + seed, v * 0.8) * 0.09;
    o.r = g * 1.02;
    o.g = g;
    o.b = g * 1.04;
    o.bump = 0;
    o.gloss = 0.42;
  };
  for (let i = 0; i < 120; i++) {
    const a = r() * 6.28;
    const d = Math.sqrt(r());
    t.boulder(26 + Math.cos(a) * d * 20, 21 + Math.sin(a) * d * 15, 1.7 + r() * 2.4, 3.2, r, coal, (1 - d * d) * 10, 7);
  }
};

/** Bars cooling in a crossed stack, on 26 x 24. */
export const bars = (color: string): Sculpt => (t) => {
  for (let i = 0; i < 3; i++) t.slab(13, 6 + i * 6, 9.4, 2.3, 4, metal(shade(color, -0.12), 0.7, i), { bevel: 1.2, corner: 0.6 });
  for (let i = 0; i < 2; i++) t.slab(9 + i * 8, 12, 9, 2.3, 7.6, metal(shade(color, -0.08), 0.75, i + 5), { rot: 1.5, bevel: 1.2, corner: 0.6 });
};

/** Lying where it was dropped, along x: spade, rake or fork. On 46 x 14. */
export const tool = (kind: "spade" | "rake" | "fork", seed: number): Sculpt => (t) => {
  t.rod(3, 7, 34, 7, 0.95, 0.4, wood("#94704a", seed, 0.9));
  if (kind === "spade") {
    t.slab(3.6, 7, 1.2, 3.2, 2.4, wood("#7f5d3a", seed), { bevel: 0.5 });
    t.slab(38, 7, 5.4, 4, 2.4, metal("#767b80", 0.6, seed), { bevel: 0.8, corner: 2 });
  } else {
    t.slab(35, 7, 1.1, 5.6, 2.6, kind === "rake" ? wood("#80603b", seed) : metal(IRON, 0.5), { bevel: 0.5 });
    for (let i = -2; i <= 2; i++) t.rod(35.6, 7 + i * 2.4, kind === "rake" ? 38.4 : 43, 7 + i * 2.2, 0.42, 1, metal("#5d6064", 0.5));
  }
};

/** On 22 x 22. */
export const rope = (seed: number): Sculpt => (t) => {
  for (let i = 3; i >= 0; i--) {
    const r = 4 + i * 1.7;
    t.add(11 + (i % 2) * 0.6, 11, r + 1, r + 1, 0, (u, v) => {
      const d = Math.abs(Math.hypot(u, v) - r);
      return d > 1 ? NaN : 1.4 + (3 - i) * 0.5 + Math.sqrt(1 - d * d) * 1.4;
    }, (u, v, _h, o) => {
      const tw = 0.5 + 0.5 * Math.sin(Math.atan2(v, u) * r * 2.6 + Math.hypot(u, v) * 3 + seed);
      const k = 0.62 + tw * 0.4;
      o.r = 0.56 * k;
      o.g = 0.46 * k;
      o.b = 0.31 * k;
      o.bump = tw * 0.4;
      o.gloss = 0;
    });
  }
};

/** Felled trunks waiting to be sawn, on 130 x 48. */
export const trunks = (seed: number): Sculpt => (t) => {
  for (const x of [28, 100]) t.slab(x, 25, 2.6, 19, 3, bark("#4c3825", x), { bevel: 1.4 });
  const tones = ["#6a4d33", "#5d432c", "#735539"];
  for (let i = 0; i < 3; i++) log(t, 63 + ((i * 5) % 7), 11 + i * 13, 112 - ((i * 9) % 14), 6.4, 1.6, tones[i], seed + i * 7);
  for (let i = 0; i < 2; i++) log(t, 67 - i * 5, 17.5 + i * 13, 106 - i * 8, 5.8, 11.6, tones[(i + 1) % 3], seed + 30 + i * 7);
};

/** A net spread to dry, corks along its edge, on 70 x 46. */
export const net: Sculpt = (t) => {
  const r = rnd(71);
  const cord = plain("#7d7359");
  const sway = (x: number, y: number): Spot => [x + Math.sin(y * 0.2) * 2.6, y + Math.sin(x * 0.13) * 3];
  type Spot = [number, number];
  for (let i = 0; i <= 14; i++)
    for (const flip of [0, 1]) {
      let from: Spot | null = null;
      for (let k = 0; k <= 8; k++) {
        const x = 8 + i * 4 + (flip ? -k : k) * 2.4 + (flip ? 12 : -8);
        const y = 7 + k * 4;
        if (x < 6 || x > 64) {
          from = null;
          continue;
        }
        const to = sway(x, y);
        if (from) t.rod(from[0], from[1], to[0], to[1], 0.34, 0.3 + r() * 0.5, cord);
        from = to;
      }
    }
  for (let i = 0; i < 9; i++) {
    const [x, y] = sway(8 + i * 6.8, 6);
    t.ball(x, y, 2, 1.7, 2.6, 0, plain("#a5713f", 0.1, 0.3));
  }
};

/** A straw beehive on its stand, on 30 x 30. */
export const skep = (seed: number): Sculpt => (t) => {
  t.slab(15, 16, 12, 11, 4, wood("#7a5a37", seed), { bevel: 0.8 });
  t.add(15, 14, 9.6, 9.4, 0, (u, v) => {
    const d = Math.hypot(u / 9.6, v / 9.4);
    return d > 1 ? NaN : 5 + Math.sqrt(1 - d * d) * 13 + Math.abs(Math.sin(d * 14)) * 0.7;
  }, (u, v, h, o) => strawSkin(seed)(Math.atan2(v, u) * 7, Math.hypot(u, v) * 1.4, h, o));
  t.ball(15, 23, 2, 1.4, 3, 5, plain("#19110a"));
};

/** A scarecrow with its arms out, on 54 x 34. */
export const scarecrow: Sculpt = (t) => {
  t.rod(5, 17, 49, 17, 1.1, 14, wood("#7b5a37", 3));
  const coat = cloth("#5c4a35", 1.6, 9);
  t.ball(27, 18, 8, 8, 7, 9, coat);
  for (const s of [-1, 1]) t.rod(27 + s * 4, 17, 27 + s * 17, 17.6, 3.1, 12, coat, 0.86);
  for (const s of [-1, 1]) for (let i = -2; i <= 2; i++) t.rod(27 + s * 17, 17.4, 27 + s * 22, 17.4 + i * 2, 0.4, 13, plain("#b39a5e"));
  t.add(27, 14, 9.6, 9.2, 0, (u, v) => (Math.hypot(u / 9.6, v / 9.2) > 1 ? NaN : 21 + (1 - Math.hypot(u, v) / 9.6) * 2 + noise(u * 0.4, v * 0.4)), strawSkin(8));
  t.ball(27, 14, 4.6, 4.4, 5, 22, strawSkin(5));
};

/** A blanket roll, half undone, on 48 x 24. */
export const bedroll = (color: string): Sculpt => (t) => {
  t.slab(28, 12, 17, 8, 2.6, cloth(color, 1.6, 4), { bevel: 1.4, corner: 2 });
  for (const x of [36, 40]) t.slab(x, 12, 0.8, 8, 3, cloth(shade(color, 0.3), 0.6, 2), { bevel: 0.6 });
  t.rod(9, 3.4, 9, 20.6, 4.4, 0.4, cloth(shade(color, -0.1), 1.2, 7));
  t.slab(17, 12, 4.4, 6, 4.6, cloth("#a3957a", 1.8, 3), { bevel: 2, corner: 2 });
};

/** Dressed stone and a mason's leftovers, on 54 x 36. */
export const blocks = (seed: number): Sculpt => (t) => {
  const r = rnd(seed * 23 + 11);
  for (let i = 0; i < 9; i++) t.slab(10 + (i % 4) * 11 + r() * 1.6, 10 + Math.floor(i / 4) * 9 + r() * 1.4, 4.8, 3.7, 6 + (i > 5 ? 5 : 0), stone(STONES[i % 4], seed + i, 0.1), { rot: (r() - 0.5) * 0.16, bevel: 0.9, corner: 0.8 });
  for (let i = 0; i < 3; i++) t.slab(18 + i * 11, 12.4 + r(), 4.8, 3.7, 12, stone(STONES[(i + 1) % 4], seed + i + 20), { rot: (r() - 0.5) * 0.2, bevel: 0.9, corner: 0.8 });
};

/** Boulders that were always there, sunk in and mossed over, on 72 x 60. */
export const outcrop = (seed: number): Sculpt => (t) => {
  const r = rnd(seed * 97 + 31);
  const n = 2 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28;
    const d = i ? 11 + r() * 8 : 0;
    const s = i ? 7 + r() * 7 : 13 + r() * 6;
    t.boulder(36 + Math.cos(a) * d, 30 + Math.sin(a) * d * 0.7, s, s * 0.95, r, mossy(stone(STONES[(seed + i) % 4], seed * 3 + i, 0.4), seed + i, 0.5), 0, 10);
  }
  for (let i = 0; i < 6; i++) {
    const a = r() * 6.28;
    const s = 1.6 + r() * 2.4;
    t.boulder(36 + Math.cos(a) * 26, 30 + Math.sin(a) * 19, s, s, r, stone(STONES[i % 4], i, 0.4), 0, 7);
  }
};

/** A trunk that came down years ago, going back to the forest, on 130 x 44. */
export const deadfall = (seed: number): Sculpt => (t) => {
  const r = rnd(seed * 59 + 17);
  const skin = mossy(bark("#4f3b28", seed), seed, 0.72);
  t.rod(12, 24, 112, 20 + r() * 5, 8, 0, skin, 0.72);
  t.add(12, 24, 4, 8.6, 0, (u, v) => ((u / 4) ** 2 + (v / 8.6) ** 2 > 1 ? NaN : 15.5 - Math.abs(noise(u, v * 0.9 + seed)) * 5), endgrain("#6d5638", 8.6, seed));
  for (let i = 0; i < 4; i++) {
    const x = 40 + i * 17 + r() * 8;
    const s = r() < 0.5 ? -1 : 1;
    t.rod(x, 22, x + 9 + r() * 7, 22 + s * (13 + r() * 6), 2.1, 3, skin, 0.4);
  }
  // shelf fungus along its side
  for (let i = 0; i < 7; i++) t.ball(24 + r() * 74, 27 + r() * 4, 2.4 + r() * 1.4, 1.6 + r(), 3, 7 + r() * 3, plain("#b59a72", 0, 0.4));
};
