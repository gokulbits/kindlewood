// Everyone in camp shares this body: boots that stay planted, a chest that turns with the work,
// arms with elbows that reach for whatever the hands hold, and a head that watches it.
import type { Atlas } from "./atlas";
import type { Hair, Hat, Sculpt, Tone, Wear } from "./props";
import { clamp, mix, smooth } from "./poses";
import { TONES, armSculpt, bootSculpt, chestSculpt, gloveSculpt, handSculpt, headSculpt } from "./props";

export interface Pt {
  x: number;
  y: number;
}

interface Look {
  tunic: string;
  hair: string;
  hat?: Hat;
  /** the hat's colour, or whatever's worn over the shoulders */
  trim?: string;
  apron?: string;
  skin?: Tone;
  style?: Hair;
  wear?: Wear;
  beard?: boolean;
  /** children are smaller */
  size?: number;
}

export const LOOKS: Record<string, Look> = {
  worker: { tunic: "#4b6c94", hair: "#5a3b22" },
  apprentice: { tunic: "#9a5a44", hair: "#2b2b2b" },
  fighter: { tunic: "#3f5a80", hair: "#a8843f" },
  miner: { tunic: "#7a6a5a", hair: "#3a2a1a" },
  angler: { tunic: "#55775a", hair: "#7d6238" },
  smith: { tunic: "#6a4a3a", hair: "#1f1c1a", apron: "#4a3626" },
  trader: { tunic: "#7a3a54", hair: "#b8aa8c" },
  porter: { tunic: "#75603f", hair: "#4a2a14" },
  farmhand: { tunic: "#56759f", hair: "#6a4a24", hat: "straw", apron: "#3e5878" },
  herbalist: { tunic: "#84694a", hair: "#a89a80", hat: "scarf" },
  cook: { tunic: "#b5ae9f", hair: "#3a2a1a", hat: "toque", apron: "#8f3a2e" },
  brewer: { tunic: "#41685a", hair: "#2a1a10", hat: "brim" },
  // the regulars, as their stories have them (data/regulars.json)
  visitor_marra: { tunic: "#6f8596", hair: "#6b4526", hat: "kerchief", trim: "#d2c8b2", apron: "#cbbfa5" },
  visitor_tobin: { tunic: "#59603f", hair: "#b9b2a4", style: "bald", beard: true },
  visitor_wen: { tunic: "#3a3842", hair: "#2a2422", hat: "veil", trim: "#34323c", skin: "deep" },
  visitor_ilse: { tunic: "#2f4468", hair: "#8a3d1e", hat: "cocked", trim: "#c79a3c", style: "long" },
  visitor_pell: { tunic: "#8c5a2c", hair: "#c06a24", style: "curls", hat: "goggles", skin: "fair" },
  visitor_rowan: { tunic: "#56694c", hair: "#1f1712", hat: "hood", trim: "#48603f", skin: "brown" },
  visitor_hesk: { tunic: "#5d6c74", hair: "#6f6557", hat: "knit", trim: "#3a5d7a", beard: true },
  visitor_juniper: { tunic: "#b0682f", hair: "#7a3f1c", style: "bunches", trim: "#5b8a4a", size: 0.78, skin: "fair" },
  visitor_bram: { tunic: "#7c4632", hair: "#3b291a", hat: "straw", beard: true },
  visitor_odile: { tunic: "#5d3b58", hair: "#1c1513", style: "curls", wear: "patches", skin: "deep" },
  visitor_fenwick: { tunic: "#a34c36", hair: "#7c5632", style: "bald", apron: "#d0c4ab", skin: "fair" },
  visitor_ysolde: { tunic: "#37707a", hair: "#c9a860", style: "long", hat: "feather", trim: "#2f5d52" },
  visitor_aldous: { tunic: "#7b6a86", hair: "#d5cfc4", style: "bun", wear: "shawl", trim: "#c49a36" },
  visitor_reeve: { tunic: "#2f3036", hair: "#8f8a82", hat: "tall", trim: "#25262b", wear: "collar" },
};

/** Sprites everyone is put together from: name, width, height, sculpture. */
export function bodyFrames(): [string, number, number, Sculpt][] {
  const out: [string, number, number, Sculpt][] = [
    ["hand", 12, 6, handSculpt()],
    ...Object.keys(TONES).map((t): [string, number, number, Sculpt] => [`hand@${t}`, 12, 6, handSculpt(TONES[t as Tone])]),
    ["boot", 12, 6, bootSculpt()],
    ["boot@thornproof_boots", 12, 6, bootSculpt("#6a4428", "#b07848")],
    ["boot@wildwalker_boots", 12, 6, bootSculpt("#3c6a48", "#86b078")],
    ["hand@fur_gloves", 12, 6, gloveSculpt],
  ];
  for (const [id, l] of Object.entries(LOOKS)) {
    out.push([`chest_${id}`, 28, 28, chestSculpt(l.tunic, l.apron, l.wear, l.trim)]);
    out.push([`head_${id}`, 20, 20, headSculpt(l.hair, l.hat, l)]);
    out.push([`arm_${id}`, 12, 7, armSculpt(l.tunic)]);
  }
  return out;
}

export interface Stance {
  /** which way the hips face */
  face: number;
  /** chest turned against the hips, radians */
  twist?: number;
  /** how far the shoulders are out ahead of the feet */
  lean?: number;
  /** head turned against the hips */
  look?: number;
  /** hands, in world units; left out, they hang at the sides */
  left?: Pt;
  right?: Pt;
  /** feet, ahead of and beside the hips; left out, they're under the body and unseen */
  feet?: { left: Pt; right: Pt };
  scale?: number;
  /** 0 to 1 while crouched */
  crouch?: number;
  /** off the ground, for leaps */
  up?: number;
  /** below 1 while fading in or out */
  alpha?: number;
  /** gloves or boots worn instead of their own */
  gear?: { hand?: string; boot?: string };
}

const SHOULDER = 7.6;
const UPPER = 6.4;
const FORE = 6.8;


/** Stretch a limb's sprite from one joint to the next. */
function limb(ctx: CanvasRenderingContext2D, atlas: Atlas, frame: string, ax: number, ay: number, bx: number, by: number, natural: number, k: number, alpha: number): void {
  const len = Math.hypot(bx - ax, by - ay);
  if (len < 0.4) return;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(Math.atan2(by - ay, bx - ax));
  // an arm pointing up at us looks short, so it squashes along its length only
  ctx.scale(len / natural, k);
  atlas.draw(ctx, frame, natural / 2, 0, 1, 0, alpha);
  ctx.restore();
}

/** The sprites someone is drawn from. Foes that walk upright bring their own hands and feet. */
const dress = (who: string) =>
  who.startsWith("enemy_")
    ? { chest: `${who}.chest`, head: `${who}.head`, arm: `${who}.arm`, hand: `${who}.hand`, boot: `${who}.boot` }
    : { chest: `chest_${who}`, head: `head_${who}`, arm: `arm_${who}`, hand: LOOKS[who]?.skin ? `hand@${LOOKS[who].skin}` : "hand", boot: "boot" };

/**
 * Draw someone at x,y. `tool` is drawn in their grip, under the hands; with `high` it's over
 * their head instead, as at the top of a swing.
 */
export function drawBody(ctx: CanvasRenderingContext2D, atlas: Atlas, who: string, x: number, y: number, s: Stance, tool?: () => void, high = false): void {
  const k = (s.scale ?? 1) * (1 - (s.crouch ?? 0) * 0.07);
  const c = Math.cos(s.face);
  const n = Math.sin(s.face);
  const up = s.up ?? 0;
  const alpha = s.alpha ?? 1;
  const wears = { ...dress(who), ...s.gear };
  atlas.draw(ctx, "softshadow", x + 3 + up * 0.2, y + 4.5 + up * 0.35, 0.34 * k * (1 - Math.min(0.4, up * 0.015)), 0, alpha);
  const gy = y - up;
  if (s.feet)
    for (const f of [s.feet.left, s.feet.right]) {
      // the toes point where the hips do
      atlas.draw(ctx, wears.boot, x + (c * f.x - n * f.y) * k, gy + (n * f.x + c * f.y) * k, k, s.face, alpha);
    }
  const lean = (s.lean ?? 0) + (s.crouch ?? 0) * 2;
  const turn = s.face + (s.twist ?? 0);
  const tc = Math.cos(turn);
  const tn = Math.sin(turn);
  const bx = x + c * lean * k;
  const by = gy + n * lean * k;
  atlas.draw(ctx, wears.chest, bx, by, k, turn, alpha);
  if (tool && !high) tool();
  for (const side of [-1, 1]) {
    // shoulders sit a touch behind the middle of the chest
    const sx = bx + (tc * -1.2 - tn * side * SHOULDER) * k;
    const sy = by + (tn * -1.2 + tc * side * SHOULDER) * k;
    const want = side < 0 ? s.left : s.right;
    const hang = 4.2;
    let hx = want ? want.x : sx + (tc * hang - tn * side * 1.6) * k;
    let hy = want ? want.y : sy + (tn * hang + tc * side * 1.6) * k;
    const max = (UPPER + FORE - 0.3) * k;
    let d = Math.hypot(hx - sx, hy - sy);
    if (d > max) {
      hx = sx + ((hx - sx) * max) / d;
      hy = sy + ((hy - sy) * max) / d;
      d = max;
    }
    // the elbow bends outward, less so the straighter the arm; seen from above it's foreshortened
    const along = clamp(d * 0.48, 0, UPPER * k);
    const out = Math.sqrt(Math.max(0, (UPPER * k) ** 2 - along * along)) * 0.55;
    const ux = d > 0.01 ? (hx - sx) / d : tc;
    const uy = d > 0.01 ? (hy - sy) / d : tn;
    const ex = sx + ux * along - uy * side * out;
    const ey = sy + uy * along + ux * side * out;
    limb(ctx, atlas, wears.hand, ex, ey, hx, hy, 8, k, alpha);
    limb(ctx, atlas, wears.arm, sx, sy, ex, ey, 7, k, alpha);
  }
  const look = s.face + (s.look ?? (s.twist ?? 0) * 0.35);
  // the head leads the lean
  atlas.draw(ctx, wears.head, bx + c * (lean * 0.35 + 0.2) * k, by + n * (lean * 0.35 + 0.2) * k, k, look, alpha);
  if (tool && high) tool();
}

/** Someone with nothing to work with. */
export interface Doze {
  /** 0 at work, 1 nodded off */
  k: number;
  /** seconds, for breathing */
  time: number;
  /** where each one stands, filled in as they're drawn */
  at: Pt[];
}

/** Let go of the work: hands at their sides, shoulders slumped, head tipped, breathing slowly. */
export function doze(s: Stance, x: number, y: number, d: Doze): void {
  const k = d.k;
  if (k <= 0) return;
  // each breathes on their own count
  const breath = Math.sin(d.time * 1.4 + d.at.length * 2.1);
  d.at.push({ x, y });
  const hang = (side: number) => beside(x, y, s.face, 2.4, side * 9.4);
  s.left = between(s.left ?? hang(-1), hang(-1), k);
  s.right = between(s.right ?? hang(1), hang(1), k);
  s.lean = mix(s.lean ?? 0, 1.5 + breath * 0.3, k);
  s.crouch = mix(s.crouch ?? 0, 0.3, k);
  s.twist = mix(s.twist ?? 0, 0, k);
  s.look = mix(s.look ?? 0, 0.3, k);
  s.scale = (s.scale ?? 1) * (1 + breath * 0.022 * k);
}

/** Ground covered in one full stride, left foot to left foot. */
const STRIDE = 40;
/** Share of the stride each foot spends on the ground. */
const PLANTED = 0.6;

/** Where a foot is ahead of the hips: still on the ground, then swung through to the front. */
function foot(phase: number): number {
  const p = phase - Math.floor(phase);
  const reach = (STRIDE * PLANTED) / 2;
  if (p < PLANTED) return reach * (1 - (2 * p) / PLANTED);
  const q = (p - PLANTED) / (1 - PLANTED);
  return -reach + 2 * reach * q * q * (3 - 2 * q);
}

/** Strides for a walk of `len`, a whole number of steps, so it starts and ends with feet together. */
export function strides(len: number): number {
  return Math.max(1, Math.round((len / STRIDE) * 2)) / 2;
}

/**
 * A walking body. `phase` counts strides and should follow the distance covered, so feet don't
 * slide. `ease` runs from 0 standing to 1 in full stride. Loaded arms (`carry`) don't swing.
 */
export function walking(x: number, y: number, face: number, phase: number, ease: number, carry?: "both" | "right"): Stance & Pt {
  const l = foot(phase) * ease;
  const r = foot(phase + 0.5) * ease;
  const swing = Math.sin(phase * Math.PI * 2) * ease;
  const c = Math.cos(face);
  const n = Math.sin(face);
  // weight goes over whichever foot is down
  const sway = Math.cos(phase * Math.PI * 2 - 0.6) * -0.9 * ease;
  const px = x - n * sway;
  const py = y + c * sway;
  const at = (f: number, side: number): Pt => ({ x: px + c * f - n * side, y: py + n * f + c * side });
  // each arm goes forward with the opposite leg
  const reach = (l - r) * 0.24;
  return {
    x: px,
    y: py,
    face,
    twist: swing * (carry ? 0.06 : 0.13),
    look: 0,
    lean: 1.1 * ease,
    // a slight rise as the legs pass each other
    scale: 1 + Math.cos(phase * Math.PI * 4) * -0.012 * ease,
    feet: { left: { x: l, y: -3.2 }, right: { x: r, y: 3.2 } },
    left: carry === "both" ? at(8.5, -3.4) : at(1.8 - reach, -9.4),
    right: carry ? at(8.5, 3.4) : at(1.8 + reach, 9.4),
  };
}

/** Feet set apart for heavy work, one ahead of the other. */
export const braced = (front: number, wide = 5): Stance["feet"] => ({ left: { x: front, y: -wide }, right: { x: -front, y: wide } });

/** Turn from one angle to another the short way round. */
export function turnTo(a: number, b: number, k: number): number {
  const d = ((((b - a) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + d * k;
}

/** Standing about: shifting weight, looking round, arms loose. */
export function standing(x: number, y: number, face: number, time: number, seed: number): Stance & Pt {
  const s = seed * 1.7;
  const shift = Math.sin(time * 0.55 + s) * 0.9;
  return {
    x: x - Math.sin(face) * shift,
    y: y + Math.cos(face) * shift,
    face,
    twist: Math.sin(time * 0.4 + s * 2) * 0.09,
    look: Math.sin(time * 0.33 + s) * 0.3 + Math.sin(time * 0.71 + s * 3) * 0.16,
    scale: 1 + Math.sin(time * 1.5 + s) * 0.008,
  };
}

// ---------- getting from job to job ----------

export interface Stop extends Pt {
  /** which way they face while working here */
  face: number;
  /** seconds spent here */
  work: number;
}

interface Tour {
  stops: Stop[];
  /** the way from each stop to the next, with the distance along it at each corner */
  ways: { pts: Pt[]; far: number[]; secs: number }[];
  total: number;
}

/** Walking pace, units a second: about one stride each second. */
const PACE = 40;
const tours = new Map<string, Tour>();

/** A round of stops, walked at an even pace. Kept by key, since nothing about it changes. */
export function tour(key: string, make: () => { stops: Stop[]; via?: (a: Stop, b: Stop) => Pt[] }): Tour {
  let t = tours.get(key);
  if (t) return t;
  const { stops, via } = make();
  const ways = stops.map((a, i) => {
    const b = stops[(i + 1) % stops.length];
    const pts = [a, ...(via?.(a, b) ?? []), b];
    const far = [0];
    for (let k = 1; k < pts.length; k++) far.push(far[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y));
    const len = far[far.length - 1];
    return { pts, far, secs: len < 1 ? 0 : len / PACE + 0.5 };
  });
  t = { stops, ways, total: stops.reduce((n, s, i) => n + s.work + ways[i].secs, 0) };
  if (tours.size > 300) tours.clear();
  tours.set(key, t);
  return t;
}

function along(w: Tour["ways"][number], d: number): Pt {
  let i = 1;
  while (i < w.far.length - 1 && d > w.far[i]) i++;
  const span = w.far[i] - w.far[i - 1] || 1;
  const k = clamp((d - w.far[i - 1]) / span, 0, 1);
  return { x: mix(w.pts[i - 1].x, w.pts[i].x, k), y: mix(w.pts[i - 1].y, w.pts[i].y, k) };
}

export interface Going extends Pt {
  walking: boolean;
  /** which stop they're at, or on the way from */
  k: number;
  face: number;
  /** seconds into the work here, and how settled into it: 0 on arriving and leaving, 1 between */
  work: number;
  settled: number;
  phase: number;
  ease: number;
}

/** Where someone on a round has got to. */
export function onTour(t: Tour, time: number): Going {
  let at = ((time % t.total) + t.total) % t.total;
  let k = 0;
  while (k < t.stops.length - 1 && at >= t.stops[k].work + t.ways[k].secs) {
    at -= t.stops[k].work + t.ways[k].secs;
    k++;
  }
  const s = t.stops[k];
  const w = t.ways[k];
  if (at < s.work || w.secs === 0) return { x: s.x, y: s.y, walking: false, k, face: s.face, work: at, settled: smooth(clamp(Math.min(at, s.work - at) / 0.45, 0, 1)), phase: 0, ease: 0 };
  const into = at - s.work;
  const len = w.far[w.far.length - 1];
  // half a second to get going and half a second to stop
  const top = len / Math.max(0.01, w.secs - 0.5);
  const left = w.secs - into;
  const d = into < 0.5 ? top * into * into : left < 0.5 ? len - top * left * left : top * (into - 0.25);
  // looking a few steps either side rounds the corners off
  const a = along(w, clamp(d - 7, 0, len));
  const b = along(w, clamp(d + 7, 0, len));
  const m = along(w, d);
  const near = clamp(Math.min(d, len - d) / 7, 0, 1);
  const head = Math.atan2(b.y - a.y, b.x - a.x);
  const next = t.stops[(k + 1) % t.stops.length];
  let face = head;
  if (into < 0.5) face = turnTo(s.face, head, smooth(into / 0.5));
  else if (left < 0.5) face = turnTo(next.face, head, smooth(left / 0.5));
  return {
    x: mix(m.x, (a.x + b.x) / 2, near),
    y: mix(m.y, (a.y + b.y) / 2, near),
    walking: true,
    k,
    face,
    work: 0,
    settled: 0,
    phase: (d / len) * strides(len),
    ease: smooth(clamp(Math.min(into, left) / 0.5, 0, 1)),
  };
}

/** Move a hand from where it is toward where it's wanted. */
export const between = (a: Pt, b: Pt, k: number): Pt => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k) });

/** A point ahead of and beside someone. */
export function beside(x: number, y: number, face: number, ahead: number, side: number): Pt {
  const c = Math.cos(face);
  const n = Math.sin(face);
  return { x: x + c * ahead - n * side, y: y + n * ahead + c * side };
}
