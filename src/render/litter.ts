// What's lying about on the ground: stones, fallen leaves, and the mess each trade makes. It's
// painted into the ground with it (gpu/ground.ts), so there can be as much as there would be.
import { HUB, TRAILS, walk } from "./layout";
import type { Wear } from "./layout";
import { rnd } from "./paint";
import { noise } from "./relief";
import { Bit, FLECK } from "./gpu/ground";
import type { Area } from "./gpu/ground";

type Tone = [number, number, number];

const STONE: Tone[] = [[0.56, 0.54, 0.5], [0.48, 0.46, 0.43], [0.62, 0.57, 0.49], [0.42, 0.41, 0.4]];
const LEAVES: Tone[] = [[0.47, 0.31, 0.15], [0.39, 0.25, 0.13], [0.55, 0.4, 0.19], [0.5, 0.25, 0.12], [0.42, 0.38, 0.17], [0.6, 0.48, 0.24]];
const SHAVING: Tone[] = [[0.74, 0.59, 0.38], [0.66, 0.5, 0.31], [0.8, 0.67, 0.46], [0.56, 0.41, 0.25]];
const BARK: Tone[] = [[0.33, 0.23, 0.15], [0.4, 0.29, 0.19], [0.27, 0.19, 0.13]];
const STRAW: Tone[] = [[0.72, 0.61, 0.35], [0.63, 0.52, 0.29], [0.79, 0.69, 0.43]];
const COAL: Tone[] = [[0.13, 0.12, 0.12], [0.19, 0.17, 0.16], [0.1, 0.1, 0.11]];
const PETAL: Tone[] = [[0.87, 0.85, 0.8], [0.72, 0.6, 0.8], [0.86, 0.74, 0.36], [0.77, 0.51, 0.62], [0.56, 0.64, 0.82]];

/** Everything lying on the ground, ready for the painter, bottom first. */
export function scatter(area: Area, open: Set<string>, wear: Wear): Float32Array {
  const r = rnd(4207);
  let data = new Float32Array(FLECK * 16384);
  let n = 0;
  const lay = (x: number, y: number, len: number, wid: number, turn: number, kind: Bit, [cr, cg, cb]: Tone, a = 1) => {
    if ((n + 1) * FLECK > data.length) {
      const more = new Float32Array(data.length * 2);
      more.set(data);
      data = more;
    }
    data.set([x, y, len, wid, turn, kind, cr, cg, cb, a], n++ * FLECK);
  };
  const k = wear.w / (area.x1 - area.x0);
  const at = (map: Uint8Array, x: number, y: number, c: number) => {
    const px = Math.floor((x - area.x0) * k);
    const py = Math.floor((y - area.y0) * k);
    return px < 0 || py < 0 || px >= wear.w || py >= wear.h ? 0 : map[(py * wear.w + px) * 4 + c] / 255;
  };
  const pick = (list: Tone[], spread = 0.24): Tone => {
    const c = list[Math.floor(r() * list.length)];
    const m = 1 - spread / 2 + r() * spread;
    return [c[0] * m, c[1] * m, c[2] * m];
  };
  /** Thrown about a spot, thickest in the middle. */
  const strew = (x: number, y: number, rx: number, ry: number, count: number, put: (x: number, y: number) => void) => {
    for (let i = 0; i < count; i++) {
      const a = r() * 6.283;
      const d = Math.pow(r(), 0.7);
      put(x + Math.cos(a) * d * rx, y + Math.sin(a) * d * ry);
    }
  };
  const smudge = (x: number, y: number, rx: number, ry: number, c: Tone, a: number, turn = 0) => lay(x, y, rx, ry, turn, Bit.Smudge, c, a);
  const chips = (x: number, y: number, rx: number, ry: number, count: number, tones = SHAVING, size = 1) =>
    strew(x, y, rx, ry, count, (px, py) => lay(px, py, (1.2 + r() * 2.2) * size, (0.5 + r() * 0.7) * size, r() * 6.283, Bit.Chip, pick(tones)));
  const straws = (x: number, y: number, rx: number, ry: number, count: number) =>
    strew(x, y, rx, ry, count, (px, py) => lay(px, py, 2.6 + r() * 4, 0.3 + r() * 0.2, r() * 6.283, Bit.Straw, pick(STRAW)));
  const stones = (x: number, y: number, rx: number, ry: number, count: number, big: number, tones = STONE) =>
    strew(x, y, rx, ry, count, (px, py) => {
      const s = 0.8 + r() * r() * r() * big;
      lay(px, py, s, s * (0.68 + r() * 0.28), r() * 6.283, Bit.Stone, pick(tones));
    });

  // wheels and feet have pressed two lines along the wider trails
  for (const t of TRAILS) {
    if (!t.for.some((f) => open.has(f))) continue;
    const line = walk(t.pts, 9);
    for (let i = 0; i + 1 < line.length; i++) {
      const [x, y] = line[i];
      const dir = Math.atan2(line[i + 1][1] - y, line[i + 1][0] - x);
      const fade = 0.55 + 0.45 * noise(i * 0.35, t.w * 7);
      if (t.w < 11 || t.worn < 0.8) {
        if (t.worn >= 0.7) smudge(x, y, 9, 3.6, [0.68, 0.59, 0.46], 0.2 * fade, dir);
        continue;
      }
      for (const off of [-5.6, 5.6]) {
        const ox = x - Math.sin(dir) * off;
        const oy = y + Math.cos(dir) * off;
        smudge(ox, oy, 9, 1.7, [0.29, 0.22, 0.155], 0.34 * fade, dir);
        smudge(ox + 0.9, oy + 1.7, 9, 1, [0.74, 0.65, 0.51], 0.24 * fade, dir);
      }
    }
  }
  // stones work up out of bare earth, and leaves lie wherever trees hang over
  const cell = 9;
  for (let y = area.y0; y < area.y1; y += cell)
    for (let x = area.x0; x < area.x1; x += cell) {
      const px = x + r() * cell;
      const py = y + r() * cell;
      const luck = r();
      const bare = at(wear.a, px, py, 0);
      const shade = at(wear.a, px, py, 1);
      const lush = at(wear.a, px, py, 2);
      if (bare > 0.42) {
        if (luck < 0.17) {
          const s = 0.7 + r() * r() * r() * 3.4;
          lay(px, py, s, s * (0.66 + r() * 0.3), r() * 6.283, Bit.Stone, pick(STONE));
        } else if (luck < 0.21 + shade * 0.5) lay(px, py, 1.8 + r() * 1.5, 0.8 + r() * 0.6, r() * 6.283, Bit.Leaf, pick(LEAVES));
      } else if (shade > 0.24) {
        for (let i = 0; i < 1 + shade * 1.6; i++) {
          if (r() > 0.25 + shade) continue;
          const lx = px + (r() - 0.5) * cell;
          const ly = py + (r() - 0.5) * cell;
          if (r() < 0.12) lay(lx, ly, 3 + r() * 7, 0.45 + r() * 0.5, r() * 6.283, Bit.Straw, pick(BARK));
          else lay(lx, ly, 1.7 + r() * 2, 0.8 + r() * 0.8, r() * 6.283, Bit.Leaf, pick(LEAVES, 0.5));
        }
      } else if (lush > 0.2 ? luck < 0.13 * lush : luck < 0.05 && noise(px * 0.013 + 3, py * 0.013) > 0.6) {
        // flowers keep company with their own kind
        const kind = PETAL[Math.floor(noise(px * 0.009 + 50, py * 0.009) * 7.4) % PETAL.length];
        for (let i = 0; i < 3 + r() * 4; i++) {
          const s = 1.15 + r() * 0.8;
          const m = 0.85 + r() * 0.2;
          lay(px + (r() - 0.5) * 17, py + (r() - 0.5) * 12, s, s, r() * 6.283, Bit.Flower, [kind[0] * m, kind[1] * m, kind[2] * m]);
        }
      }
    }

  // ash and cinders round the fire
  smudge(HUB.x, HUB.y, 54, 48, [0.16, 0.14, 0.125], 0.5);
  smudge(HUB.x + 8, HUB.y + 6, 40, 36, [0.42, 0.39, 0.36], 0.3);
  strew(HUB.x, HUB.y, 56, 50, 70, (x, y) => lay(x, y, 0.7 + r() * 1.3, 0.6 + r() * 0.8, r() * 6.283, Bit.Stone, pick(COAL)));
  chips(495, 470, 52, 40, 90, [...BARK, SHAVING[3]]);

  if (open.has("forestry")) {
    smudge(300, 262, 118, 106, [0.62, 0.49, 0.33], 0.26);
    strew(300, 262, 40, 40, 110, (x, y) => {
      // chips fly out from the trunk and land in a ring
      const a = Math.atan2(y - 262, x - 300);
      const d = 62 + r() * 58;
      lay(300 + Math.cos(a) * d, 262 + Math.sin(a) * d * 0.95, 1.5 + r() * 2.2, 0.6 + r() * 0.8, r() * 6.283, Bit.Chip, pick(SHAVING));
    });
    chips(300, 262, 142, 132, 130, [...SHAVING, ...BARK]);
    chips(414, 324, 46, 34, 120, [...SHAVING, ...BARK]);
    strew(300, 262, 128, 118, 120, (x, y) => lay(x, y, 1.8 + r() * 2, 0.45, r() * 6.283, Bit.Straw, pick([[0.3, 0.34, 0.16], [0.38, 0.31, 0.16]])));
  }
  if (open.has("joinery")) {
    smudge(900, 262, 120, 66, [0.8, 0.67, 0.46], 0.42);
    smudge(850, 250, 60, 50, [0.8, 0.68, 0.48], 0.26);
    chips(900, 262, 132, 76, 420, SHAVING, 0.9);
    chips(778, 276, 40, 34, 90);
    strew(900, 318, 90, 16, 40, (x, y) => lay(x, y, 2 + r() * 1.6, 1.3 + r() * 0.8, r() * 6.283, Bit.Chip, pick(SHAVING)));
  }
  if (open.has("mining")) {
    smudge(300, 650, 128, 98, [0.5, 0.48, 0.45], 0.34);
    stones(300, 648, 132, 100, 360, 5.4);
    stones(372, 700, 44, 26, 120, 6.5);
    stones(186, 636, 34, 62, 80, 3.2);
    smudge(186, 636, 26, 62, [0.4, 0.37, 0.34], 0.34);
  }
  if (open.has("smithing")) {
    smudge(862, 640, 84, 66, [0.15, 0.135, 0.125], 0.5);
    smudge(960, 648, 52, 40, [0.24, 0.215, 0.195], 0.4);
    strew(840, 646, 92, 66, 190, (x, y) => lay(x, y, 0.8 + r() * r() * 2.4, 0.7 + r() * 1.3, r() * 6.283, Bit.Stone, pick(COAL)));
    // scale flakes off the hot iron round the anvil
    strew(957, 640, 48, 40, 90, (x, y) => lay(x, y, 0.8 + r(), 0.4 + r() * 0.4, r() * 6.283, Bit.Chip, pick([[0.32, 0.3, 0.3], [0.45, 0.38, 0.33]])));
  }
  if (open.has("farming")) {
    smudge(-30, 520, 184, 132, [0.39, 0.29, 0.19], 0.3);
    straws(136, 500, 56, 60, 130);
    straws(-30, 646, 150, 24, 110);
    straws(-30, 396, 140, 20, 70);
  }
  if (open.has("herbalism")) strew(74, -30, 62, 34, 70, (x, y) => lay(x, y, 1.6 + r() * 1.4, 0.7 + r() * 0.4, r() * 6.283, Bit.Leaf, pick([[0.3, 0.42, 0.2], [0.4, 0.46, 0.24]])));
  if (open.has("cooking")) {
    smudge(1170, 450, 60, 52, [0.16, 0.14, 0.125], 0.48);
    chips(1254, 462, 44, 52, 90, [[0.72, 0.5, 0.27], [0.45, 0.5, 0.24], [0.76, 0.68, 0.5]], 0.7);
    chips(1086, 480, 34, 30, 90, [...BARK, ...SHAVING]);
  }
  if (open.has("brewing")) {
    smudge(1200, 40, 70, 62, [0.15, 0.13, 0.13], 0.48);
    smudge(1178, 96, 40, 18, [0.23, 0.26, 0.16], 0.4);
    strew(1120, 78, 40, 30, 80, (x, y) => lay(x, y, 1.6 + r() * 1.4, 0.7 + r() * 0.5, r() * 6.283, Bit.Leaf, pick([[0.33, 0.42, 0.22], [0.42, 0.33, 0.4], [0.46, 0.44, 0.25]])));
  }
  if (open.has("fishing")) {
    stones(600, 860, 200, 160, 90, 3.6);
    smudge(712, 756, 62, 26, [0.27, 0.23, 0.18], 0.4);
  }
  for (const [id, x, y] of [["work:hall", 1170, 940], ["work:lighthouse", 870, 960], ["work:greenhouse", 30, 950], ["work:watchtower", 880, -96]] as const)
    if (open.has(id)) {
      stones(x, y, 90, 30, 60, 3.4);
      chips(x, y, 90, 30, 70);
    }
  return data.slice(0, n * FLECK);
}
