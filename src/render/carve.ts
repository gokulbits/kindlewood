// The big sculptures: each a job that can run on any thread, with pixels as the answer.
import type { EnemyLook } from "./beasts";
import { scratch } from "./bake";
import { PART_RES, blade, creatureParts } from "./creatures";
import { DOG_PARTS, DOG_RES } from "./dog";
import { sculptFloor } from "./floors";
import type { ArenaTheme } from "./floors";
import { TREE_SIZE, growTree } from "./foliage";
import { lode, packLode, veined } from "./ore";
import { rnd } from "./paint";
import { Relief, stone } from "./relief";

/** atlas pixels per sprite unit, keeps things crisp on hi-dpi */
export const RES = 2;
export const SWORD_W = 38;
export const SWORD_H = 12;

/** `w` and `h` are in pixels. */
export type Job = { name: string; w: number; h: number; seed: number } & (
  | { kind: "tree"; id: string; color: string }
  | { kind: "rock"; color: string }
  | { kind: "part"; look: EnemyLook; part: string }
  | { kind: "dog"; part: string }
  | { kind: "sword"; color: string }
  | { kind: "floor"; theme: ArenaTheme; R: number }
);

export interface Pixels {
  w: number;
  h: number;
  data: Uint8ClampedArray<ArrayBuffer>;
}

export interface Carved {
  name: string;
  pic: Pixels;
  /** how far the solid edge is from the middle, all the way round */
  edge?: number[];
  /** trees again, unlit, for the forest shader */
  leaves?: Pixels;
  form?: Pixels;
}

type Ctx = CanvasRenderingContext2D;
const pixels = (g: Ctx, w: number, h: number): Pixels => ({ w, h, data: g.getImageData(0, 0, w, h).data as Uint8ClampedArray<ArrayBuffer> });

export function carve(job: Job): Carved {
  const { name, w, h, seed } = job;
  const g = scratch(w, h);
  if (job.kind === "part") {
    const part = creatureParts(job.look, seed).find((p) => p.id === job.part)!;
    const t = new Relief(w, h, PART_RES);
    part.sculpt(t);
    if (!part.turns) t.mirror();
    t.paint(g, { turns: part.turns });
    return { name, pic: pixels(g, w, h) };
  }
  if (job.kind === "dog") {
    const t = new Relief(w, h, DOG_RES);
    DOG_PARTS.find((p) => p.id === job.part)!.sculpt(t);
    t.paint(g, { turns: true });
    return { name, pic: pixels(g, w, h) };
  }
  if (job.kind === "sword") {
    const t = new Relief(w, h, w / SWORD_W);
    blade(t, SWORD_H / 2, 4, SWORD_W - 0.6, 1.55, job.color);
    t.paint(g, { turns: true });
    return { name, pic: pixels(g, w, h) };
  }
  if (job.kind === "floor") {
    sculptFloor(g, w, job.theme, job.R);
    return { name, pic: pixels(g, w, h) };
  }
  if (job.kind === "rock") {
    paintRock(g, w, h, job.color, seed);
    const pic = pixels(g, w, h);
    return { name, pic, edge: edgeProfile(pic) };
  }
  const tree = growTree(job.id, job.color, seed, w / TREE_SIZE);
  tree.paint(g, { gaps: 0.9 });
  paintFruit(g, w, h, job.id, seed);
  const pic = pixels(g, w, h);
  const { color, form } = tree.maps();
  const u = scratch(w, h);
  u.putImageData(color, 0, 0);
  paintFruit(u, w, h, job.id, seed);
  return { name, pic, edge: edgeProfile(pic), leaves: pixels(u, w, h), form: { w, h, data: form.data as Uint8ClampedArray<ArrayBuffer> } };
}

const GLOWING: Record<string, string> = { emberwood: "#ffd27a", starwood: "#fff6c8", heartwood: "#ffc2cf" };

/** Little lit fruits or embers caught in the leaves of the stranger trees. */
function paintFruit(g: CanvasRenderingContext2D, w: number, h: number, id: string, seed: number): void {
  const glow = GLOWING[id];
  if (!glow) return;
  const r = rnd(seed * 53 + 29);
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * w * 0.37;
    const x = w / 2 + Math.cos(a) * d;
    const y = h / 2 + Math.sin(a) * d;
    const rad = RES * (0.8 + r() * 1.1);
    const grd = g.createRadialGradient(x, y, 0, x, y, rad * 2.6);
    grd.addColorStop(0, "#fffdf0");
    grd.addColorStop(0.3, glow);
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, rad * 2.6, 0, Math.PI * 2);
    g.fill();
  }
}

/** Walk rays out from the centre and note where the sprite stops being solid. */
function edgeProfile({ w, h, data }: Pixels): number[] {
  const out: number[] = [];
  const max = Math.hypot(w, h) / 2;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    let last = 0;
    for (let d = 0; d < max; d += 1) {
      const x = Math.round(w / 2 + Math.cos(a) * d);
      const y = Math.round(h / 2 + Math.sin(a) * d);
      if (x < 0 || y < 0 || x >= w || y >= h) break;
      if (data[(y * w + x) * 4 + 3] > 200) last = d;
    }
    out.push(last);
  }
  return out;
}

/** Boulder pile from above: weathered stones leaning on each other, lichen on top, ore in the breaks. */
function paintRock(g: Ctx, w: number, h: number, vein: string, seed: number): void {
  const r = rnd(seed * 31 + 5);
  const k = w / 180;
  const t = new Relief(w, h, k);
  const cx = 90;
  const cy = 75;
  const tones = ["#8d8983", "#7f7c78", "#96918a", "#868179"];
  const pile: [number, number, number, number][] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + r() * 0.5;
    const d = 30 + r() * 13;
    pile.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.8, 23 + r() * 10, 0]);
  }
  pile.push([cx - 4, cy - 2, 33, 13], [cx + 14, cy + 9, 21, 19]);
  const lean = 0.5 + r() * 0.5;
  const lodes = [lode(cx - 8, cy - 14, lean, 96, 3.6, seed * 5 + 1), lode(cx + 14, cy + 14, lean + 0.3, 78, 3, seed * 5 + 2), lode(cx - 26, cy + 16, lean - 0.25, 46, 2.3, seed * 5 + 3), lode(cx + 22, cy - 14, lean + 1.5, 40, 1.9, seed * 5 + 4)];
  pile.forEach(([x, y, rad, z], i) => t.boulder(x, y, rad, rad * 0.95, r, veined(stone(tones[i % 4], seed * 11 + i * 7, 0.45), vein, x, y, lodes, seed), z));
  // broken bits round the foot
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2;
    const d = 52 + r() * 20;
    const s = 1.6 + r() * 3.4;
    t.boulder(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.8, s, s, r, stone(tones[i % 4], i), 0, 7);
  }
  lodes.forEach((l, i) => packLode(t, l, vein, seed * 17 + i));
  t.paint(g);
}
