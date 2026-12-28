// The keepsake shelf by the fire, and the fourteen things the regulars leave on it. It's one
// picture, sculpted again when something new goes up.
import { rnd, shade } from "./paint";
import { boards, prop } from "./props";
import type { Sculpt } from "./props";
import { REGULARS } from "../engine/regulars";
import { cloth, metal, noise, plain, rgb, wood } from "./relief";
import type { Relief, Skin } from "./relief";
import { HUB } from "./layout";

export const SHELF = { x: HUB.x + 62, y: HUB.y + 122, w: 92, h: 40 };

const BRASS = metal("#b08438", 0.7);
const GLASS = plain("#8fb0a4", 1, 0.15);
const PINE = wood("#b98a55", 5, 0.2);

const NINE = ["#d9d2c0", "#d6a63a", "#c2542c", "#8a2f2a", "#e0b85c", "#5b6b8c", "#4f7a5a", "#7a4a6e", "#c98a4a"];
const quilt: Skin = (u, v, _h, o) => {
  const [a, b] = [Math.min(2, Math.max(0, Math.floor((u + 4) / 2.67))), Math.min(2, Math.max(0, Math.floor((v + 4) / 2.67)))];
  const [r, g, bl] = rgb(NINE[(a + b * 3 + 4) % 9]);
  const k = 0.72 + noise(u * 2.4, v * 2.4) * 0.3;
  o.r = r * k;
  o.g = g * k;
  o.b = bl * k;
  // padded, and pulled in at the seams
  o.bump = Math.sin((((u + 4) / 2.67) % 1) * Math.PI) * Math.sin((((v + 4) / 2.67) % 1) * Math.PI) * 0.9;
  o.gloss = 0;
};

/** Each stands in a space about eleven wide and thirteen tall, `z` up from the ground. */
const LEFT: Record<string, (t: Relief, x: number, y: number, z: number) => void> = {
  marra: (t, x, y, z) => {
    t.drum(x, y, 4.2, z + 1.6, PINE, { bevel: 0.4, hole: 2.9 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      t.rod(x, y, x + Math.cos(a) * 3.6, y + Math.sin(a) * 3.6, 0.4, z + 0.6, PINE);
      // one paddle has been chewed
      t.slab(x + Math.cos(a) * 4.7, y + Math.sin(a) * 4.7, i === 5 ? 0.5 : 1, 1.1, z + 2.2, PINE, { rot: a, bevel: 0.3 });
    }
    t.ball(x, y, 1.2, 1.2, 1.4, z + 1, wood("#7a5230", 2));
  },
  tobin: (t, x, y, z) => {
    t.ball(x, y + 0.8, 3.5, 2.7, 3.6, z, PINE, 0.15);
    t.rod(x - 2.6, y + 0.2, x - 4.8, y - 3, 0.8, z + 1, PINE, 0.7);
    t.ball(x + 2.6, y - 1.6, 1.9, 1.8, 3, z + 1.2, PINE);
    t.rod(x + 4, y - 1.9, x + 5.2, y - 2.6, 0.45, z + 2.6, wood("#8a5f36", 2), 0.4);
    t.ball(x + 3, y - 2.2, 0.42, 0.42, 0.8, z + 3.8, plain("#1a120c", 0.8));
    for (const k of [0, 1]) t.rod(x - 1.8 + k * 0.6, y + 0.4 + k, x + 1.4, y + 1.2 + k * 0.5, 0.28, z + 3.4, wood("#8f6238", 4));
  },
  wen: (t, x, y, z) => {
    t.add(x, y, 4.4, 4.8, 0, (u, v) => {
      const k = (v + 4.8) / 9.6;
      const half = k < 0.8 ? 1.4 + k * 2 : 3 + (k - 0.8) * 7;
      return Math.abs(u) > half ? NaN : z + Math.sqrt(1 - (u / half) ** 2) * 3.4;
    }, BRASS);
    t.ball(x, y + 5, 1, 0.9, 1.4, z + 0.6, metal("#4b4d52", 0.4));
    t.drum(x, y - 5.4, 1.4, z + 2, BRASS, { hole: 0.7, bevel: 0.3 });
  },
  ilse: (t, x, y, z) => {
    t.slab(x - 0.6, y + 0.4, 4.4, 3.1, z + 2.6, GLASS, { corner: 2.6, bevel: 1.6 });
    t.slab(x + 4.4, y + 0.4, 1.2, 1.2, z + 2.2, GLASS, { corner: 0.4, bevel: 0.6 });
    t.slab(x + 5.6, y + 0.4, 0.7, 1, z + 2.6, wood("#a87c4c", 2), { bevel: 0.3 });
    t.slab(x - 0.8, y + 1.9, 2.6, 0.8, z + 3.6, wood("#5a3520", 3), { corner: 0.7, bevel: 0.3 });
    t.rod(x - 0.8, y + 1.4, x - 0.8, y - 2, 0.25, z + 3, wood("#5a3520", 3));
    for (const [dx, w] of [[-1.7, 0.9], [0.5, 1.1]] as const) t.slab(x + dx, y - 0.3, w, 1.4, z + 3.9, cloth("#e4dcc8", 0.4), { bevel: 0.4 });
    for (const s of [-1, 1]) t.slab(x + s * 3, y + 3.8, 0.7, 0.9, z + 2, wood("#6b4526", 1), { bevel: 0.3 });
  },
  pell: (t, x, y, z) => {
    for (const s of [-1, 1]) for (const k of [-1, 0, 1]) t.rod(x + s * 1.6, y + 0.6 + k * 1.6, x + s * 4.4, y + 0.6 + k * 2.7, 0.35, z + 0.6, BRASS);
    t.ball(x, y - 3, 1.7, 1.5, 2, z, metal("#7d5c26", 0.6));
    for (const s of [-1, 1]) {
      t.ball(x + s * 1.35, y + 0.9, 1.75, 3.5, 3.4, z + 0.2, BRASS);
      t.rod(x + s * 0.6, y - 4, x + s * 2, y - 5.4, 0.22, z + 1, BRASS);
      t.ball(x + s * 0.9, y - 3.6, 0.45, 0.45, 0.7, z + 1.6, plain("#3b7f86", 1));
    }
  },
  rowan: (t, x, y, z) => {
    t.rod(x - 4.6, y + 3.4, x - 1.4, y + 1, 2, z, BRASS);
    t.rod(x - 1.6, y + 1.2, x + 1.8, y - 1.4, 1.6, z + 0.3, plain("#5a3522", 0.3));
    t.rod(x + 1.6, y - 1.2, x + 4.8, y - 3.6, 1.2, z + 0.5, BRASS);
    t.ball(x - 4.9, y + 3.6, 1.4, 1.4, 1.6, z + 1, GLASS);
  },
  hesk: (t, x, y, z) => {
    for (let i = 0; i < 40; i++) {
      const a = -2.6 + (i / 40) * 5.6;
      t.ball(x + Math.sin(a) * 3.6, y - 1.6 - Math.cos(a) * 3, 0.42, 0.42, 0.8, z + 0.4, plain("#6a4a30"));
    }
    t.drum(x, y + 2, 3.2, z + 1.8, metal("#a8643a", 0.6), { bevel: 0.6 });
    t.drum(x, y + 2, 1.9, z + 2.1, metal("#b87348", 0.8), { bevel: 0.4, hole: 0.5 });
  },
  juniper: (t, x, y, z) => {
    t.slab(x, y, 3.9, 4.9, z + 1.4, plain("#c9cbb8", 0.9), { bevel: 0.5 });
    for (const [dx, dy, w, h] of [[0, -4.8, 4.2, 0.5], [0, 4.8, 4.2, 0.5], [-3.9, 0, 0.5, 5], [3.9, 0, 0.5, 5]] as const) t.slab(x + dx, y + dy, w, h, z + 2, wood("#7a5230", 4), { bevel: 0.2 });
    t.rod(x + 0.8, y + 3.6, x - 0.4, y - 1, 0.3, z + 1.4, plain("#4f6f3a"));
    const r = rnd(12);
    for (let i = 0; i < 20; i++) t.ball(x - 0.4 + (r() - 0.5) * 1.9 - i * 0.03, y + 0.6 - i * 0.21, 0.55, 0.45, 0.8, z + 1.5, plain(shade("#7a62a8", (r() - 0.5) * 0.25)));
  },
  bram: (t, x, y, z) => {
    // open end up, to hold the luck in
    const iron = metal("#5b5f66", 0.55, 3);
    for (let i = 0; i <= 40; i++) {
      const a = -0.5 + (i / 40) * (Math.PI + 1);
      t.ball(x + Math.cos(a) * 3.7, y + Math.sin(a) * 4.2 - 0.4, 1.1, 1.1, 1.6, z + 0.2, iron);
    }
    for (const a of [0.2, 0.9, 2.2, 2.9]) t.ball(x + Math.cos(a) * 3.7, y + Math.sin(a) * 4.2 - 0.4, 0.35, 0.35, 0.4, z + 1.7, plain("#1c1a19"));
    t.ball(x - 2.6, y + 2.8, 0.9, 0.6, 0.5, z + 1.6, plain("#4f8a4a", 0.3), 0.8);
  },
  odile: (t, x, y, z) => t.slab(x, y, 4, 4, z + 2, quilt, { bevel: 0.7, corner: 0.6, rot: 0.08 }),
  fenwick: (t, x, y, z) => {
    t.slab(x - 0.8, y + 0.4, 3, 4.2, z + 3, wood("#9a6a3c", 8, 0.3), { bevel: 1.4, corner: 0.8 });
    for (const dy of [-2.6, 3.2]) t.slab(x - 0.8, y + dy, 3.1, 0.45, z + 3.4, metal("#4b4d52", 0.5), { bevel: 0.3 });
    for (let i = 0; i <= 14; i++) {
      const a = -1.4 + (i / 14) * 2.8;
      t.ball(x + 2.2 + Math.cos(a) * 2.2, y + 0.4 + Math.sin(a) * 2.6, 0.6, 0.6, 1, z + 1.2, wood("#7d5330", 3));
    }
    for (const [dx, dy, q] of [[-2.6, -4, 1.4], [-0.8, -4.4, 1.7], [1, -4, 1.4]] as const) t.ball(x + dx, y + dy, q, q * 0.8, 1.6, z + 2.4, plain("#ded5c0", 0.1));
  },
  ysolde: (t, x, y, z) => {
    const reed = plain("#b7a05c", 0.25, 0.3);
    t.rod(x - 4.4, y + 4, x + 4.2, y - 4, 1.15, z + 0.4, reed);
    for (const k of [0.3, 0.42, 0.54, 0.66]) t.ball(x - 4.4 + 8.6 * k, y + 4 - 8 * k, 0.45, 0.45, 0.4, z + 2.4, plain("#2a1d10"));
    for (const k of [0.12, 0.84]) t.ball(x - 4.4 + 8.6 * k, y + 4 - 8 * k, 1.3, 0.5, 2.2, z + 0.6, cloth("#8a3326", 0.4), 0.82);
  },
  aldous: (t, x, y, z) => {
    t.slab(x, y + 1, 3.4, 3.7, z + 3, plain("#c07c1c", 1, 0.2), { bevel: 1.5, corner: 1.4 });
    t.slab(x, y + 1.6, 2, 1.5, z + 3.5, plain("#dcd0b4", 0.1), { bevel: 0.2 });
    t.add(x, y - 3.2, 4, 1.9, 0, (u, v) => {
      const d = (u / 4) ** 2 + (v / 1.9) ** 2;
      return d > 1 + Math.sin(u * 4) * 0.1 ? NaN : z + 3 + Math.sqrt(Math.max(0, 1 - d)) * 1.6;
    }, cloth("#a2462f", 1.2, 4));
    t.slab(x, y - 2, 3, 0.35, z + 4.2, plain("#d6c49a"), { bevel: 0.2 });
  },
  reeve: (t, x, y, z) => {
    t.slab(x + 0.5, y + 0.5, 3.7, 4.7, z + 1.4, plain("#cfc5ab", 0.05), { bevel: 0.2 });
    t.slab(x, y, 3.8, 4.8, z + 2.6, plain("#5a2b2a", 0.35), { bevel: 0.5, corner: 0.4 });
    t.slab(x - 3, y, 0.7, 4.8, z + 3, plain("#40201f", 0.3), { bevel: 0.4 });
    t.slab(x + 0.7, y - 1.6, 1.7, 1, z + 2.9, plain("#cdb678", 0.2), { bevel: 0.2 });
    t.slab(x + 3.2, y + 0.6, 0.8, 0.8, z + 3, BRASS, { bevel: 0.3 });
  },
};

/** Two steps of rough planks with a place for each of them. */
const stand = (got: string[]): Sculpt => (t) => {
  const { w, h } = SHELF;
  for (const x of [5, w - 5]) t.slab(x, h / 2, 1.8, h / 2 - 2, 4, wood("#452e1d", 3), { bevel: 0.6 });
  boards(t, 3, 2.5, w - 3, 18, 2, 8, "#5d4330", 21);
  boards(t, 3, 21, w - 3, 36.5, 2, 4, "#573e2c", 24);
  t.slab(w / 2, 37.4, w / 2 - 2, 0.9, 5, wood("#452e1d", 5), { bevel: 0.4 });
  t.slab(w / 2, 19.6, w / 2 - 2, 0.9, 8.6, wood("#452e1d", 6), { bevel: 0.4 });
  REGULARS.forEach((r, i) => {
    if (got.includes(r.id)) LEFT[r.id]?.(t, 10.4 + (i % 7) * 11.9, i < 7 ? 10.4 : 28.8, i < 7 ? 8.4 : 4.4);
  });
};

export function drawShelf(ctx: CanvasRenderingContext2D, got: string[]): void {
  prop(ctx, `shelf|${got.join()}`, SHELF.w, SHELF.h, SHELF.x, SHELF.y, stand(got), undefined, 6);
}

/** Everyone who hasn't anything to leave: a keepsake nobody can see is a mistake. */
export const unshelved = (): string[] => REGULARS.filter((r) => !LEFT[r.id]).map((r) => r.id);
