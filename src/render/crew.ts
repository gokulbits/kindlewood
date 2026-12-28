// How the camp works: each trade's swings and strokes in key poses, with the weight going back
// before a blow and through it after, feet that stay where they're put, and a breather now and
// then. Everything follows from the time alone, so a slow frame skips ahead without a jolt.
import type { Atlas } from "./atlas";
import { beside, between, braced, doze, drawBody, walking } from "./body";
import type { Doze, Going, Pt, Stance } from "./body";
import { blend, clamp, keyed, mix, posed, ring, seg } from "./poses";
import type { Key } from "./poses";
import { prop } from "./props";
import type { Sculpt } from "./props";
import { bark, cloth, endgrain, honed, plain, wood } from "./relief";
import type { Skin } from "./relief";

type Ctx = CanvasRenderingContext2D;
/** Tools and loads get turned, so they're lit from nearly overhead. */
const HELD = { turns: true };

/** When a swung tool lands, as a fraction of its cycle. Chips and sparks fly on this beat. */
export const STRIKE_AT = 0.62;

export interface Shift {
  /** 0 to 1 through one blow */
  u: number;
  /** which blow of the run */
  blow: number;
  /** 0 to 1, taking a breather */
  rest: number;
  /** seconds into the breather */
  since: number;
  /** which breather, so no two alike follow each other */
  n: number;
  /** seconds one blow takes */
  secs: number;
  /** nothing to work with */
  nap?: Doze;
}

/** The same shift with the tools coming to rest as they nod off. */
export const napping = (w: Shift, nap: Doze): Shift => (nap.k > 0 ? { ...w, rest: Math.max(w.rest, nap.k), nap } : w);

const BREATHER = 2.6;

/** Everyone's own pace: up to 9% either side of `period`. */
export const pace = (i: number, period: number) => period * (1 + (((i * 37) % 11) / 10 - 0.5) * 0.18);

/** A run of blows, then a breather, everyone at their own pace. */
export function shift(time: number, i: number, period: number): Shift {
  const secs = pace(i, period);
  const blows = 6 + ((i * 5) % 4);
  const long = blows * secs + BREATHER;
  const all = time + i * 2.37 * secs;
  const t = all % long;
  const n = Math.floor(all / long) + i * 3;
  if (t < blows * secs) return { u: (t / secs) % 1, blow: Math.floor(t / secs), rest: 0, since: 0, n, secs };
  const since = t - blows * secs;
  return { u: 0, blow: 0, rest: seg(Math.min(since, BREATHER - since), 0, 0.5), since, n, secs };
}

/** Lean the whole body off its feet, which stay planted: `ahead` and `aside` of where it stood. */
export function weight(x: number, y: number, face: number, ahead: number, aside: number, front = 3.6, wide = 5): Pt & { feet: NonNullable<Stance["feet"]> } {
  return { ...beside(x, y, face, ahead, aside), feet: { left: { x: front - ahead, y: -wide - aside }, right: { x: -front - ahead, y: wide - aside } } };
}

/** What a breather looks like: wiping their brow, a look round, a stretch, or spitting in a palm. */
export function breather(s: Stance, x: number, y: number, w: Pick<Shift, "rest" | "since" | "n" | "nap">, free: "left" | "right"): void {
  // no fidgeting once they're dozing
  const k = w.rest * (1 - (w.nap?.k ?? 0));
  if (k > 0) fidget(s, x, y, w, free, k);
  if (w.nap) doze(s, x, y, w.nap);
}

function fidget(s: Stance, x: number, y: number, w: Pick<Shift, "since" | "n">, free: "left" | "right", k: number): void {
  const side = free === "left" ? -1 : 1;
  const own = s[free] ?? beside(x, y, s.face, 3, side * 9);
  const kind = w.n % 4;
  const hand = (ahead: number, aside: number) => (s[free] = between(own, beside(x, y, s.face, ahead, aside), k));
  if (kind === 0) {
    hand(7, side * 0.6 + Math.sin(w.since * 7.5) * 2.4);
    s.look = (s.look ?? 0) * (1 - k) - side * (0.16 + Math.sin(w.since * 7.5) * 0.06) * k;
    s.lean = (s.lean ?? 0) - 0.8 * k;
  } else if (kind === 1) {
    const turn = Math.sin(w.since * 2.4);
    hand(-1, side * 9);
    s.look = (s.look ?? 0) * (1 - k) + turn * 0.95 * k;
    s.twist = (s.twist ?? 0) * (1 - k) + turn * 0.24 * k;
  } else if (kind === 2) {
    hand(-4.4, side * 4.6);
    s.lean = (s.lean ?? 0) - 2.6 * k;
    s.twist = (s.twist ?? 0) * (1 - k) + Math.sin(w.since * 3.1) * 0.34 * k;
    s.look = (s.look ?? 0) * (1 - k);
  } else {
    hand(7.4 + Math.sin(w.since * 9) * 0.5, side * 0.8);
    s.lean = (s.lean ?? 0) + 0.8 * k;
    s.crouch = (s.crouch ?? 0) + 0.2 * k;
  }
}

// ---------- blows from over the head: hammers and hoes ----------

interface Swing {
  /** the tool's angle above level; past upright it hangs behind */
  up: number;
  /** where the working hand is ahead of where they stand */
  hand: number;
  /** hips, ahead of or behind the feet */
  go: number;
  twist: number;
  lean: number;
  crouch: number;
  /** how far the head has been dragged back toward them */
  pull: number;
}

const swing = posed<Swing>({ up: 0.3, hand: 8, go: 0, twist: 0.04, lean: 0.8, crouch: 0.1, pull: 0 });
const SWINGS = {
  // quick, mostly from the elbow, with a tap as it bounces
  hammer: [
    swing(0, "both", {}),
    swing(0.4, "out", { up: 1.95, hand: 4.6, go: -1.6, twist: 0.4, lean: -1, crouch: 0 }),
    swing(0.5, "both", { up: 2.05, hand: 4.4, go: -1.8, twist: 0.44, lean: -1.2, crouch: 0 }),
    swing(STRIKE_AT, "in", { up: 0.06, hand: 9.4, go: 1.6, twist: -0.32, lean: 2, crouch: 0.3 }),
    swing(0.71, "out", { up: 0.6, hand: 8.8, go: 1.1, twist: -0.2, lean: 1.5, crouch: 0.2 }),
    swing(0.8, "in", { up: 0.08, hand: 9.2, go: 1.1, twist: -0.2, lean: 1.5, crouch: 0.2 }),
    swing(1, "both", {}),
  ],
  // the whole back goes into it, and the anvil throws the hammer up again
  sledge: [
    swing(0, "both", { up: 0.7 }),
    swing(0.36, "out", { up: 2.4, hand: 3, go: -2.6, twist: 0.6, lean: -1.8, crouch: 0 }),
    swing(0.49, "both", { up: 2.55, hand: 2.8, go: -3, twist: 0.66, lean: -2, crouch: 0 }),
    swing(STRIKE_AT, "in", { up: 0.06, hand: 10.2, go: 2.8, twist: -0.42, lean: 2.8, crouch: 0.7 }),
    swing(0.72, "out", { up: 0.95, hand: 8.6, go: 1.6, twist: -0.1, lean: 1.6, crouch: 0.25 }),
    swing(1, "both", { up: 0.7 }),
  ],
  // both hands: bites into the soil, then the weight goes back and drags it toward them
  hoe: [
    swing(0, "both", {}),
    swing(0.34, "out", { up: 2.1, hand: 3.4, go: -2.6, twist: 0.2, lean: -1.8, crouch: 0 }),
    swing(0.48, "both", { up: 2.25, hand: 3, go: -2.9, twist: 0.22, lean: -2, crouch: 0 }),
    swing(STRIKE_AT, "in", { up: 0.05, hand: 9.4, go: 2.6, twist: -0.16, lean: 2.8, crouch: 0.75 }),
    swing(0.68, "both", { up: 0.05, hand: 9.2, go: 2.2, twist: -0.14, lean: 2.6, crouch: 0.8 }),
    swing(0.9, "both", { up: 0.05, hand: 2, go: -2.6, twist: 0.12, lean: -0.4, crouch: 0.35, pull: 7.2 }),
    swing(1, "both", { pull: 3 }),
  ],
} satisfies Record<string, Key<Swing>[]>;
const LOWERED: Swing = { up: 0.12, hand: 7, go: -0.8, twist: 0, lean: 0, crouch: 0, pull: 0 };

interface Blow {
  x: number;
  y: number;
  /** the way the body faces */
  face: number;
  /** where the tool's head should come down */
  at: Pt;
  /** draws the tool from its grip at 0,0 along +x */
  tool: () => void;
  /** both hands on the handle, this far apart; otherwise `left` is where the other hand is */
  grip?: number;
  left?: Pt;
  /** 0 to 1, tool lowered, on arriving or leaving */
  idle?: number;
}

/** A blow from over the head. The tool looks short as it rises toward us. Gives how far it's been dragged. */
export function strike(ctx: Ctx, atlas: Atlas, who: string, kind: keyof typeof SWINGS, w: Shift, b: Blow): number {
  const rest = Math.max(w.rest, b.idle ?? 0);
  let p = keyed<Swing>(SWINGS[kind], w.u);
  if (rest > 0) p = blend(p, LOWERED, rest);
  // the jolt of landing runs up the arms
  const jolt = rest > 0 ? 0 : ring((w.u - STRIKE_AT) * w.secs, 42, 13);
  const reach = Math.cos(p.up);
  const body = weight(b.x, b.y, b.face, p.go - jolt * 0.5, 0);
  const aside = b.grip ? 2.6 : 5.4 - Math.sin(p.up) * 0.8;
  const g = beside(b.x, b.y, b.face, p.hand, aside);
  const aim = Math.atan2(b.at.y - g.y, b.at.x - g.x) + jolt * 0.05;
  // the shoulders set off after the hips, so the head is still looking at the work as they turn
  const s: Stance = {
    face: b.face,
    twist: p.twist * (b.grip ? 0.7 : 1),
    lean: p.lean,
    look: -p.twist * 0.12,
    crouch: p.crouch,
    right: g,
    left: b.grip ? { x: g.x + Math.cos(aim) * reach * b.grip, y: g.y + Math.sin(aim) * reach * b.grip } : b.left,
    feet: body.feet,
  };
  if (!b.idle || w.nap) breather(s, body.x, body.y, w, "left");
  drawBody(ctx, atlas, who, body.x, body.y, s, () => {
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(aim);
    ctx.scale(Math.abs(reach) < 0.1 ? 0.1 : reach, 1);
    b.tool();
    ctx.restore();
  }, reach < 0.25);
  return p.pull;
}

// ---------- swings from over the shoulder: axes and picks ----------

interface Chop {
  /** 0 with the head in the work, 1 and more with it back over the shoulder */
  wound: number;
  /** hips toward the work */
  go: number;
  twist: number;
  crouch: number;
  /** 1 while the head's held fast in the work and the hands have to follow it */
  held: number;
  /** head levered from side to side */
  pry: number;
}

const chop = posed<Chop>({ wound: 0.32, go: 0, twist: 0.12, crouch: 0.1, held: 0, pry: 0 });
const CONTACT = 3.2;
const back = [
  chop(0, "both", {}),
  chop(0.32, "out", { wound: 1.2, go: -3, twist: 0.74, crouch: 0 }),
  chop(0.49, "both", { wound: 1.36, go: -3.6, twist: 0.86, crouch: 0 }),
];
const CHOPS = {
  // bites and stays: haul on it till it comes loose
  axe: [
    ...back,
    chop(STRIKE_AT, "in", { wound: 0, go: CONTACT, twist: -0.42, crouch: 0.6, held: 1 }),
    chop(0.7, "both", { wound: 0, go: 2.6, twist: -0.36, crouch: 0.5, held: 1 }),
    chop(0.87, "both", { wound: 0, go: -1.8, twist: -0.02, crouch: 0.35, held: 1 }),
    chop(0.92, "out", { wound: 0.3, go: -2.2, twist: 0.16, crouch: 0.1 }),
    chop(1, "both", {}),
  ],
  // stone throws it back
  pick: [
    ...back,
    chop(STRIKE_AT, "in", { wound: 0, go: CONTACT, twist: -0.42, crouch: 0.75 }),
    chop(0.7, "out", { wound: 0.36, go: 1.4, twist: -0.1, crouch: 0.3 }),
    chop(0.81, "in", { wound: 0.14, go: 1.8, twist: -0.12, crouch: 0.35 }),
    chop(1, "both", {}),
  ],
  // now and then it goes into a crack, and they lean on it to break some off
  pry: [
    ...back,
    chop(STRIKE_AT, "in", { wound: 0, go: CONTACT, twist: -0.42, crouch: 0.75, held: 1 }),
    chop(0.72, "both", { wound: 0, go: 1.4, twist: 0.05, crouch: 0.5, held: 1, pry: 0.17 }),
    chop(0.82, "both", { wound: 0, go: 3.6, twist: -0.4, crouch: 0.8, held: 1, pry: -0.15 }),
    chop(0.92, "both", { wound: 0, go: 0.4, twist: 0.1, crouch: 0.4, held: 1, pry: 0.17 }),
    chop(1, "out", {}),
  ],
} satisfies Record<string, Key<Chop>[]>;
const LEANING: Chop = { wound: 0, go: -2.4, twist: 0.05, crouch: 0, held: 1, pry: 0 };

/**
 * A flat swing in at the work from over the shoulder. `head` is where the tool bites, measured
 * from its grip along and across the handle. Whoever swings stands side-on and turns through it.
 */
export function swingIn(ctx: Ctx, atlas: Atlas, who: string, kind: "axe" | "pick", w: Shift, at: Pt, into: number, head: Pt, tool: () => void): void {
  const keys = kind === "axe" ? CHOPS.axe : w.blow % 5 === 3 ? CHOPS.pry : CHOPS.pick;
  let p = keyed<Chop>(keys, w.u);
  if (w.rest > 0) p = blend(p, LEANING, w.rest);
  const jolt = w.rest > 0 ? 0 : ring((w.u - STRIKE_AT) * w.secs, 46, kind === "axe" ? 9 : 14);
  const face = into + 0.8;
  const grip = (v: number): Pt => {
    const a = face + 0.46 + v * 0.7;
    const r = 7.6 - v * 0.8;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  };
  const ic = Math.cos(into);
  const is = Math.sin(into);
  // stand where the head lands exactly on its mark, with the weight thrown in behind it
  const g0 = grip(0);
  const x = at.x - (-is * head.x - ic * head.y) - g0.x - ic * CONTACT;
  const y = at.y - (ic * head.x - is * head.y) - g0.y - is * CONTACT;
  const go = p.go - jolt * 0.7;
  const body = weight(x, y, face, go * Math.cos(into - face), go * Math.sin(into - face), 4.4, 5.6);
  const g = grip(p.wound);
  // hands move with the body, unless the tool's stuck where it landed
  const lag = (CONTACT - go) * p.held;
  const gx = body.x + g.x + ic * lag;
  const gy = body.y + g.y + is * lag;
  const turn = into + Math.PI / 2 + p.wound * 1.75 + p.pry + jolt * (p.held ? 0.05 : 0.09);
  const short = 1 - 0.38 * Math.sin(clamp(p.wound, 0, 1) * 1.7);
  // the top hand slides down the handle as the blow comes through
  const slide = 5 + clamp(p.wound, 0, 1.1) * 5;
  const s: Stance = {
    face,
    twist: p.twist,
    look: -0.45 - p.twist * 0.25,
    lean: go * 0.35,
    crouch: p.crouch,
    left: { x: gx, y: gy },
    right: { x: gx + Math.cos(turn) * slide * short, y: gy + Math.sin(turn) * slide * short },
    feet: body.feet,
  };
  breather(s, body.x, body.y, w, "right");
  drawBody(ctx, atlas, who, body.x, body.y, s, () => {
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(turn);
    ctx.scale(short, 1);
    tool();
    ctx.restore();
  }, p.wound > 0.55);
}

// ---------- the workbench ----------

/** One loose bit of something. A square is far cheaper than a circle, and no different at this size. */
export const fleck = (ctx: Ctx, x: number, y: number, r: number): void => ctx.fillRect(x - r, y - r * 0.85, r * 2, r * 1.7);

/** Loose bits falling away from where a tool has just worked, k running 0 to 1. */
function crumbs(ctx: Ctx, at: Pt, k: number, color: string, n: number, far: number, seed: number): void {
  if (k <= 0 || k >= 1) return;
  const was = ctx.globalAlpha;
  ctx.globalAlpha = was * (1 - k) * 0.9;
  ctx.fillStyle = color;
  for (let c = 0; c < n; c++) {
    const a = c * 2.4 + seed;
    const d = far * k * (0.6 + ((c * 7) % 5) * 0.14);
    fleck(ctx, at.x + Math.cos(a) * d, at.y + Math.sin(a) * d * 0.7 - Math.sin(k * Math.PI) * 4, 1.2 - k * 0.45 - (c % 2) * 0.3);
  }
  ctx.globalAlpha = was;
}

const PINE = "#b98f5e";
const saw = (color: string): Sculpt => (t) => {
  // on 34 x 10, stood on its teeth: a thin line of blade behind a closed handle
  t.slab(19, 5, 13.5, 0.95, 4.5, honed(color, 0.8), { bevel: 0.35 });
  t.slab(4.4, 5, 3.6, 1.9, 6.4, wood("#6d4526", 9, 0), { bevel: 1.1, corner: 1.6 });
};
const plane = (color: string): Sculpt => (t) => {
  // on 20 x 10: a beech block, the iron wedged in it, a knob in front and a horn behind
  t.slab(10, 5, 8.6, 3, 5, wood("#8a5c34", 21, 0.2), { bevel: 0.9, corner: 0.9 });
  t.slab(11, 5, 1.7, 2, 6.6, honed(color, 0.7), { bevel: 0.4, rot: 0.02 });
  t.ball(15.6, 5, 1.6, 1.6, 4, 4.6, wood("#6b4021", 23, 0));
  t.ball(4.8, 5, 2.4, 1.2, 4.4, 4.6, wood("#6b4021", 24, 0));
};
const plank: Sculpt = (t) => t.slab(20, 5, 16, 3.9, 3, wood(PINE, 61, 0.1), { bevel: 0.6, corner: 0.5 });

/** Long pushes with a saw through a plank, dust falling on each, the other hand holding it down. */
export function sawing(ctx: Ctx, atlas: Atlas, who: string, x: number, y: number, face: number, w: Shift, color: string): void {
  // a hard push away, an easier draw back
  const push = w.u < 0.45 ? mix(-1, 1, seg(w.u, 0, 0.45)) : mix(1, -1, seg(w.u, 0.45, 1));
  const k = push * (1 - w.rest);
  const mark = beside(x, y, face, 21, 3.4);
  ctx.save();
  ctx.translate(mark.x, mark.y);
  ctx.rotate(face + Math.PI / 2);
  prop(ctx, "plank", 40, 10, 3, 0, plank, undefined, 4);
  ctx.restore();
  const body = weight(x, y, face, k * 2.4, 0, 5, 5);
  const hand = beside(x, y, face, 8.4 + k * 4.2, 3.6);
  const s: Stance = { face, lean: 2 + k * 1.4, twist: -k * 0.26 + 0.05, look: 0.06, crouch: 0.15, right: hand, left: beside(x, y, face, 14, -6), feet: body.feet };
  breather(s, body.x, body.y, w, "left");
  drawBody(ctx, atlas, who, body.x, body.y, s, () => {
    ctx.save();
    ctx.translate(hand.x, hand.y);
    ctx.rotate(face - 0.03);
    prop(ctx, `saw|${color}`, 34, 10, 12.6, 0, saw(color), HELD, 4);
    ctx.restore();
  });
  if (w.rest === 0) crumbs(ctx, beside(mark.x, mark.y, face, -4, 0), (w.u - 0.12) / 0.6, "#d8b380", 6, 6, w.blow);
}

/** A plane run the length of a board (`dir` 1 when that's to their right) with the body walking its weight along behind it, and a curl coming off. */
export function planing(ctx: Ctx, atlas: Atlas, who: string, x: number, y: number, face: number, dir: 1 | -1, w: Shift, color: string): void {
  const u = w.u;
  // shove, lift clear, and float back to the start
  const along = u < 0.56 ? mix(-1, 1, seg(u, 0.06, 0.56) ** 0.85) : mix(1, -1, seg(u, 0.64, 0.98));
  const up = Math.sin(clamp((u - 0.58) / 0.38, 0, 1) * Math.PI) * (1 - w.rest);
  const k = along * (1 - w.rest) - 0.2 * w.rest;
  const side = -Math.sin(face) * dir; // which way the stroke runs, along x
  const body = { x: x + side * k * 6.4, y };
  const turned = face + dir * 0.5;
  const px = x + side * (4 + k * 14);
  const at = { x: px, y: y + Math.sin(face) * (18.4 - up * 1.2) };
  const rot = side > 0 ? 0 : Math.PI;
  const c = Math.cos(turned);
  const n = Math.sin(turned);
  // feet stay put under the reach, given back in the body's own frame
  const foot = (fx: number, fy: number): Pt => ({ x: (fx - body.x) * c + (fy - body.y) * n, y: -(fx - body.x) * n + (fy - body.y) * c });
  const [front, rear] = [foot(x + side * 7, y), foot(x - side * 7, y - Math.sin(face) * 2)];
  const s: Stance = {
    face: turned,
    lean: 3.4 + k * 1.2,
    twist: dir * (0.08 + k * 0.12),
    look: -dir * 0.1,
    crouch: 0.3 * (1 - up),
    right: { x: at.x - side * 5.4, y: at.y },
    left: { x: at.x + side * 5.6, y: at.y },
    feet: dir > 0 ? { left: rear, right: front } : { left: front, right: rear },
  };
  if (dir > 0) [s.left, s.right] = [s.right, s.left];
  breather(s, body.x, body.y, w, "left");
  drawBody(ctx, atlas, who, body.x, body.y, s, () => {
    // the curl rolls up out of the mouth, then drops off the end
    const grown = w.rest > 0 ? 0 : clamp((u - 0.12) / 0.42, 0, 1);
    const fall = clamp((u - 0.58) / 0.36, 0, 1);
    if (grown > 0 && fall < 1) {
      ctx.globalAlpha = 1 - fall * fall;
      ctx.strokeStyle = "#dcb989";
      ctx.lineWidth = 1.7;
      ctx.lineCap = "round";
      ctx.beginPath();
      const end = x + side * 18;
      const cx = fall > 0 ? end + side * fall * 5 : at.x + side * 1.2;
      const cy = (fall > 0 ? y + Math.sin(face) * 18.4 : at.y) - Math.sin(face) * (3.4 + fall * 7);
      for (let i = 0; i <= 9; i++) {
        const a = i * 0.8 + fall * 5 + u * 6;
        const r = (0.6 + i * 0.36) * grown;
        ctx[i ? "lineTo" : "moveTo"](cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(rot);
    ctx.scale(1 + up * 0.08, 1 + up * 0.08);
    prop(ctx, `plane|${color}`, 20, 10, 0, 0, plane(color), HELD, 4);
    ctx.restore();
  });
}

/** Something to hammer on: a short plank under the hammer. */
export function workpiece(ctx: Ctx, at: Pt, turn: number): void {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(turn);
  prop(ctx, "plank", 40, 10, 0, 0, plank, undefined, 4);
  ctx.restore();
}

// ---------- the anvil ----------

/** Tongs from a hand to whatever they're holding. */
export function tongs(ctx: Ctx, from: Pt, to: Pt): void {
  const a = Math.atan2(to.y - from.y, to.x - from.x);
  const nx = -Math.sin(a);
  const ny = Math.cos(a);
  ctx.strokeStyle = "#2f2c2a";
  ctx.lineWidth = 1.2;
  ctx.lineCap = "round";
  ctx.beginPath();
  // two arms crossing at a rivet near the jaws
  for (const o of [-1, 1]) {
    ctx.moveTo(from.x + nx * 1.3 * o, from.y + ny * 1.3 * o);
    ctx.lineTo(to.x - Math.cos(a) * 4 - nx * 0.9 * o, to.y - Math.sin(a) * 4 - ny * 0.9 * o);
    ctx.lineTo(to.x, to.y);
  }
  ctx.stroke();
}

/** A bar on the anvil: hot from the fire, dulling as it's worked, rolled over while the hammers wait. */
export function hotBar(ctx: Ctx, x: number, y: number, w: Shift, blows = 6): void {
  const heat = w.rest > 0 ? w.rest : 1 - (w.blow + w.u) / (blows * 1.6);
  const roll = w.rest > 0 ? seg(w.since, 0.6, 1.5) * Math.PI : 0;
  const h = 4.4 * (0.62 + 0.38 * Math.abs(Math.cos(roll)));
  ctx.fillStyle = "#7c2c16";
  ctx.fillRect(x - 9, y - h / 2, 18, h);
  const was = ctx.globalAlpha;
  ctx.globalAlpha = was * clamp(0.35 + heat * 0.65, 0, 1);
  ctx.fillStyle = "#ff9a40";
  ctx.fillRect(x - 8.4, y - h / 2 + 0.4, 16.8, h - 0.8);
  ctx.globalAlpha = was * clamp(heat, 0, 1) * 0.7;
  ctx.fillStyle = "#ffe0a0";
  ctx.fillRect(x - 5, y - h / 2 + 1.1, 11, h * 0.4);
  ctx.globalAlpha = was;
}

// ---------- the pond ----------

interface Cast {
  /** rod, off straight ahead */
  side: number;
  /** how long the rod looks: short raised toward us, below 0 swung back behind */
  reach: number;
  /** tip pulled over by the load */
  bend: number;
  /** float: 0 in hand, 1 where it was cast */
  out: number;
  go: number;
  twist: number;
  lean: number;
}
const cast = posed<Cast>({ side: 0.32, reach: 0.86, bend: 0, out: 1, go: 0, twist: 0, lean: 0.4 });
/** When the float lands, a fish takes it, they strike, and it's out of the water. */
export const FISHING = { period: 11, lands: 0.1, bite: 0.72, strike: 0.77, out: 0.92 };
const CASTS: Key<Cast>[] = [
  cast(0, "both", { out: 0.14, reach: 0.6 }),
  cast(0.045, "out", { side: 0.85, reach: -0.6, out: 0.05, go: -3, twist: 0.58, lean: -1.6 }),
  cast(0.066, "both", { side: 0.95, reach: -0.72, out: 0.03, go: -3.4, twist: 0.64, lean: -2 }),
  cast(0.084, "in", { side: 0.05, reach: 1, bend: 0.5, out: 0.5, go: 2.8, twist: -0.4, lean: 2.8 }),
  cast(FISHING.lands, "out", { side: 0.05, reach: 1, out: 1, go: 3, twist: -0.42, lean: 3 }),
  cast(0.16, "both", {}),
  cast(FISHING.bite, "both", {}),
  cast(0.735, "out", { reach: 0.95, bend: 0.35, go: 1.2, lean: 1.6 }),
  cast(0.755, "both", { reach: 0.95, bend: 0.5, go: 1.4, lean: 1.8 }),
  cast(FISHING.strike, "in", { side: 0.12, reach: 0.4, bend: 1, go: -3.2, twist: 0.3, lean: -2.4 }),
  cast(FISHING.out, "both", { side: 0.12, reach: 0.44, bend: 0.8, out: 0.4, go: -2.2, twist: 0.2, lean: -1.4 }),
  cast(0.945, "out", { side: 0.2, reach: 0.3, bend: 0.4, out: 0.2, go: -1.2, twist: 0.1, lean: 0 }),
  cast(1, "both", { out: 0.14, reach: 0.6 }),
];

/** Woven cane: strands going over and under, each catching the light on its crown. */
const wicker: Skin = (u, v, _h, o) => {
  const row = Math.floor(v / 1.3);
  const over = Math.sin(u * 2.1 + row * Math.PI);
  const across = 1 - Math.abs((v / 1.3 - row) * 2 - 1);
  const k = 0.42 + across * 0.32 + over * 0.14;
  o.r = 0.55 * k;
  o.g = 0.38 * k;
  o.b = 0.2 * k;
  o.bump = across * 0.5 + over * 0.35;
  o.gloss = 0.05;
};
const creel: Sculpt = (t) => {
  // on 18 x 14: a wicker fish basket with a strap
  t.slab(9, 7, 7.4, 5, 7, wicker, { bevel: 1.6, corner: 2.6 });
  t.slab(9, 7, 4, 1.9, 8.2, plain("#1c1410"), { bevel: 0.2, corner: 1 });
  t.rod(1.6, 3.4, 16.4, 3.4, 0.6, 6.4, cloth("#4a3220", 0.2, 3));
};

interface Angling {
  ctx: Ctx;
  atlas: Atlas;
  time: number;
  i: number;
  x: number;
  y: number;
  face: number;
  fish?: string;
  reel: string | null;
}

/**
 * One angler: back over the shoulder and a whipped cast, a long wait, a bite that pulls the rod
 * down, a strike with the weight thrown back, then pumping the rod and winding till the fish
 * swings in and goes in the creel. Gives how far through they are and where the float is.
 */
export function angling({ ctx, atlas, time, i, x, y, face, fish, reel }: Angling): { u: number; float: Pt; caught: boolean } {
  const all = time / FISHING.period + i * 0.41;
  const u = all % 1;
  const turn = Math.floor(all);
  // about one cast in three comes back with nothing on it
  const caught = !!fish && (turn * 7 + i * 5) % 3 !== 0;
  const p = keyed(CASTS, u);
  const winding = u > FISHING.strike + 0.012 && u < FISHING.out;
  const waiting = u > 0.16 && u < FISHING.bite;
  // heave the rod back, then reel as it's lowered again
  const pump = winding ? Math.sin((u - FISHING.strike) * FISHING.period * 4.2) * (caught ? 1 : 0.4) : 0;
  const go = p.go - pump * 1.5;
  const reach = p.reach - pump * 0.13;
  const body = weight(x, y, face, go, 0, 2.8);
  const fx = Math.cos(face);
  const fy = Math.sin(face);
  const side = p.side + (waiting ? Math.sin(time * 0.5 + i * 2) * 0.05 : 0);
  const h = beside(body.x, body.y, face, 6.4, 3);
  const far = 52 + (i % 3) * 6;
  // a hooked fish runs from side to side
  const runs = winding && caught ? Math.sin(time * 5.2 + i) * 5 * (1 - seg(u, 0.86, FISHING.out)) : 0;
  const bob = waiting ? Math.sin(time * 2 + i) * 1.2 + (Math.sin(time * 9 + i * 3) > 0.97 ? 1.5 : 0) : 0;
  const under = u > FISHING.bite && u < FISHING.strike;
  const float = beside(x, y, face, far * p.out, 4 + runs);
  float.y += bob;
  const dir = face + side;
  const len = 32;
  const root = { x: h.x + Math.cos(dir) * len * reach * 0.55, y: h.y + Math.sin(dir) * len * reach * 0.55 };
  let tx = h.x + Math.cos(dir) * len * reach;
  let ty = h.y + Math.sin(dir) * len * reach;
  const d = Math.hypot(float.x - tx, float.y - ty) || 1;
  const give = Math.min(9, d * 0.5) * (p.bend + pump * 0.2) + ring((u - 0.084) * FISHING.period, 24, 6) * 3;
  tx += ((float.x - tx) / d) * give;
  ty += ((float.y - ty) / d) * give;
  // line: slack while waiting, tight with something on it
  const sag = u > FISHING.lands && u < FISHING.bite ? 6 : 0.5;
  const landed = u >= FISHING.out;
  // once it's out the fish swings to the free hand and goes in the creel
  const keep = beside(x, y, face, -9, -13.5);
  const store = seg(u, 0.95, 0.985);
  const held = between(beside(body.x, body.y, face, 10.5, -4), keep, store);
  prop(ctx, "creel", 18, 14, keep.x, keep.y, creel, undefined, 4);
  if (!landed || !caught || u < 0.95) {
    ctx.strokeStyle = "rgba(255,255,255,0.65)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    const end = landed && caught ? between(float, held, seg(u, FISHING.out, 0.95)) : float;
    ctx.quadraticCurveTo((tx + end.x) / 2, (ty + end.y) / 2 + sag, end.x, end.y);
    ctx.stroke();
  }
  // float: red and white, half under when it's been taken
  if (p.out > 0.12 && !(landed && caught)) {
    ctx.fillStyle = under ? "rgba(232,74,58,0.5)" : "#e84a3a";
    ctx.beginPath();
    ctx.arc(float.x, float.y, under ? 1.6 : 2.4, 0, Math.PI * 2);
    ctx.fill();
    if (!under) {
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(float.x - 0.6, float.y - 0.6, 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const wind = time * 11;
  const at = (k: number, off: number): Pt => ({ x: h.x + Math.cos(dir) * len * reach * k + fy * off, y: h.y + Math.sin(dir) * len * reach * k - fx * off });
  // the other hand: up the rod, cranking the reel, or taking the fish off
  const crank = at(0.12, 2.4);
  const up = Math.abs(reach) > 0.3 ? at(0.2, 0) : { x: h.x + Math.cos(dir) * 5, y: h.y + Math.sin(dir) * 5 };
  const left = landed && caught ? between(up, held, seg(u, FISHING.out, 0.945)) : winding ? { x: crank.x + Math.cos(wind) * 2.3, y: crank.y + Math.sin(wind) * 2.3 } : up;
  const s: Stance = {
    face,
    lean: p.lean - pump,
    twist: p.twist - store * 0.5 * (caught ? Math.sin(clamp((u - 0.945) / 0.05, 0, 1) * Math.PI) : 0),
    look: waiting ? Math.sin(time * 0.4 + i * 2) * 0.35 : landed && caught ? -0.5 * Math.sin(clamp((u - 0.93) / 0.07, 0, 1) * Math.PI) : -p.twist * 0.4 + (winding ? runs * 0.03 : 0),
    scale: 1 + Math.sin(time * 1.5 + i) * 0.006,
    left,
    right: h,
    feet: body.feet,
  };
  // something to do while nothing's biting
  const since = (u - 0.36 - (turn % 3) * 0.08) * FISHING.period;
  if (waiting && since > 0 && since < BREATHER) breather(s, body.x, body.y, { rest: seg(Math.min(since, BREATHER - since), 0, 0.5), since, n: turn + i }, "left");
  drawBody(ctx, atlas, "angler", body.x, body.y, s, () => {
    ctx.lineCap = "round";
    let ax = h.x - Math.cos(dir) * 4 * Math.sign(reach);
    let ay = h.y - Math.sin(dir) * 4 * Math.sign(reach);
    for (let q = 1; q <= 4; q++) {
      const k = q / 4;
      const bx = (1 - k) * (1 - k) * h.x + 2 * k * (1 - k) * root.x + k * k * tx;
      const by = (1 - k) * (1 - k) * h.y + 2 * k * (1 - k) * root.y + k * k * ty;
      ctx.strokeStyle = q < 2 ? "#6f4d2d" : "#a07d4e";
      ctx.lineWidth = 2.8 - q * 0.44;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ax = bx;
      ay = by;
    }
    // the reel shows the rod's metal
    if (reel) {
      const r = at(0.12, 0);
      ctx.fillStyle = reel;
      ctx.beginPath();
      ctx.arc(r.x, r.y, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(20,14,8,0.7)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }, reach < -0.2);
  if (landed && caught && u < 0.99) {
    const on = between(float, held, seg(u, FISHING.out, 0.95));
    const flap = Math.sin(time * 26) * 0.4 * (1 - store);
    atlas.draw(ctx, `fish_${fish}`, on.x, on.y, 0.8 * (1 - store * 0.35), face + Math.PI / 2 + flap, 1 - seg(u, 0.978, 0.99));
  }
  return { u, float, caught };
}

// ---------- carrying ----------

const pannier: Sculpt = (t) => {
  // on 24 x 20: a deep two-handled basket
  t.slab(12, 10, 8.6, 7.4, 8, wicker, { bevel: 1.4, corner: 2.4 });
  t.slab(12, 10, 6.6, 5.4, 9.2, plain("#2a1c10", 0, 0.3), { bevel: 0.2, corner: 1.6 });
  for (const s of [-1, 1]) t.rod(9, 10 + s * 8.4, 15, 10 + s * 8.4, 0.9, 6, cloth("#5f4322", 0.5, 7));
};

/** Seconds a porter spends loading up and putting down. */
export const LOADING = { log: { pick: 2.4, drop: 1.9 }, basket: { pick: 3.6, drop: 2.4 } };

/**
 * One porter on their round. Logs go up on the shoulder with a heave; ore and fish are piled into
 * a basket, hugged across leaning back against the weight, and tipped out. `goods` draws one
 * piece of what they carry.
 */
export function porter(ctx: Ctx, atlas: Atlas, w: Going, p: Pt, kind: "log" | "basket", goods: (at: Pt, rot: number, scale: number) => void): void {
  const f = w.face;
  const base: Partial<Stance> = { scale: 0.95 };
  const box = (at: Pt, rot: number, full: number, tip = 0) => {
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(rot + Math.PI / 2);
    ctx.scale(1, 1 - tip * 0.3);
    prop(ctx, "pannier", 24, 20, 0, 0, pannier, HELD, 4);
    ctx.restore();
    const heap = [[0, -3], [-2.6, 2], [2.8, 1.6], [0.4, 0]];
    for (let i = 0; i < heap.length; i++) {
      if (full * heap.length < i + 0.5) break;
      goods(beside(at.x, at.y, rot, heap[i][0], heap[i][1]), rot + i * 1.9, 1);
    }
  };
  if (w.walking) {
    const out = w.k === 0;
    const s = walking(p.x, p.y, f, w.phase, w.ease, out || kind === "basket" ? "both" : undefined);
    // the load rides a little behind the steps
    const bob = Math.sin(w.phase * Math.PI * 4 - 0.9) * w.ease;
    if (kind === "log") {
      if (out) {
        s.right = beside(s.x, s.y, f, 9 + bob * 0.4, 5.6);
        s.left = beside(s.x, s.y, f, 1.8 - Math.sin(w.phase * Math.PI * 2) * 5 * w.ease, -9.4);
        s.look = -0.1;
        s.twist = (s.twist ?? 0) * 0.5 - 0.06;
        s.lean = 2.2 * w.ease;
        const at = beside(s.x, s.y, f, 1.6 + bob * 0.7, 6.8);
        drawBody(ctx, atlas, "porter", s.x, s.y, { ...s, ...base }, () => goods(at, f + 0.05 + bob * 0.02, 1), true);
      } else drawBody(ctx, atlas, "porter", s.x, s.y, { ...s, ...base });
      return;
    }
    const at = beside(s.x, s.y, f, (out ? 12.4 : 11) + bob * 0.6, Math.cos(w.phase * Math.PI * 2) * 0.7 * w.ease);
    s.lean = out ? -1.8 : 0.6;
    s.left = beside(at.x, at.y, f, 0, -8);
    s.right = beside(at.x, at.y, f, 0, 8);
    drawBody(ctx, atlas, "porter", s.x, s.y, { ...s, ...base }, () => box(at, f, out ? 1 : 0));
    return;
  }
  const t = w.work;
  const secs = LOADING[kind];
  if (kind === "log") {
    // 0 on the ground, 1 on the shoulder; down is the same thing the other way about
    const picking = w.k === 0;
    const v = picking ? t : secs.drop + 0.35 - t;
    const down = seg(v, 0.25, 0.8) * (1 - seg(v, 1.0, 1.5));
    const raise = seg(v, 0.95, 1.65);
    const dip = Math.sin(clamp((v - 1.6) / 0.45, 0, 1) * Math.PI);
    const ground = beside(p.x, p.y, f, 15, 0);
    const shoulder = beside(p.x, p.y, f, 1.6, 6.8);
    const at = between(ground, shoulder, raise);
    const rot = f + mix(Math.PI / 2 - 0.2, 0.05, raise);
    const hold = v > 0.75;
    const grip = (o: number) => ({ x: at.x + Math.cos(rot) * o, y: at.y + Math.sin(rot) * o });
    const s: Stance = {
      ...base,
      face: f,
      crouch: down + dip * 0.35,
      lean: down * 3.4 - Math.sin(raise * Math.PI) * 2.6,
      twist: Math.sin(raise * Math.PI) * 0.3,
      feet: braced(3.2 * Math.min(1, w.settled * 1.5), 4.6),
    };
    if (hold) {
      s.right = between(grip(mix(6, 7.4, raise)), beside(p.x, p.y, f, 9, 5.6), raise);
      s.left = between(grip(-6), beside(p.x, p.y, f, 2, -9.4), seg(raise, 0.55, 1));
    } else {
      const reach = seg(v, 0.2, 0.75);
      s.right = between(beside(p.x, p.y, f, 3, 9), grip(6), reach);
      s.left = between(beside(p.x, p.y, f, 3, -9), grip(-6), reach);
    }
    const fade = picking ? clamp(t / 0.3, 0, 1) : clamp((secs.drop - t) / 0.35, 0, 1);
    const was = ctx.globalAlpha;
    const load = () => {
      ctx.globalAlpha = was * fade;
      goods(at, rot, 1 + Math.sin(raise * Math.PI) * 0.06);
      ctx.globalAlpha = was;
    };
    if (raise < 0.5) load();
    drawBody(ctx, atlas, "porter", p.x, p.y, s, raise < 0.5 ? undefined : load, true);
    return;
  }
  if (w.k === 0) {
    // set the empty basket down, scoop it full, and up with it
    const low = seg(t, 0.1, 0.55) * (1 - seg(t, 2.7, 3.3));
    const scoop = clamp((t - 0.65) / 1.8, 0, 0.999) * 3;
    const busy = t > 0.65 && t < 2.45;
    const at = beside(p.x, p.y, f, mix(12, 14, low), 0);
    const fling = Math.sin((scoop % 1) * Math.PI);
    const pile = beside(p.x, p.y, f, 12, Math.floor(scoop) % 2 ? -13 : 13);
    const over = busy ? fling : 0;
    const near = Math.floor(scoop) % 2 ? "left" : "right";
    const s: Stance = {
      ...base, face: f, crouch: low, lean: low * 1.6 - Math.sin(seg(t, 2.6, 3.4) * Math.PI) * 3 - 1.8 * seg(t, 3, 3.5),
      twist: over * (near === "left" ? -0.4 : 0.4),
      left: beside(at.x, at.y, f, 0, -8), right: beside(at.x, at.y, f, 0, 8), feet: braced(2.8 * w.settled, 4.6),
    };
    s[near] = between(s[near]!, pile, over);
    drawBody(ctx, atlas, "porter", p.x, p.y, s, () => {
      box(at, f, t < 0.65 ? 0 : clamp((t - 0.95) / 1.5, 0, 1));
      if (busy && scoop % 1 > 0.5) goods(s[near]!, scoop, 1);
    });
    return;
  }
  // tip it out and shake out the last bits
  const low = seg(t, 0.1, 0.5) * (1 - seg(t, 1.7, 2.2));
  const tip = seg(t, 0.45, 0.85) * (1 - seg(t, 1.5, 1.9));
  const shake = t > 0.85 && t < 1.5 ? Math.sin(t * 22) * 1.2 : 0;
  const at = beside(p.x, p.y, f, 12 + tip * 2.6 + shake, 0);
  const s: Stance = { ...base, face: f, crouch: low * 0.8, lean: -1.8 * (1 - seg(t, 0.4, 0.9)) + tip * 2.4, left: beside(at.x, at.y, f, 0, -8), right: beside(at.x, at.y, f, 0, 8), feet: braced(2.8 * w.settled, 4.6) };
  if (t > 0.6)
    for (let i = 0; i < 4; i++) {
      const k = clamp((t - 0.62 - i * 0.14) / 0.4, 0, 1);
      if (k <= 0) continue;
      const was = ctx.globalAlpha;
      ctx.globalAlpha = was * clamp((secs.drop - t) / 0.5, 0, 1);
      goods(beside(p.x, p.y, f, 17 + k * 6, (i - 1.5) * 4 * k), i * 1.9 + k * 2, 1);
      ctx.globalAlpha = was;
    }
  drawBody(ctx, atlas, "porter", p.x, p.y, s, () => box(at, f, 1 - seg(t, 0.55, 1), tip));
}

/** A length of timber for the shoulder, in the wood's own colour. */
export function timber(ctx: Ctx, color: string, at: Pt, rot: number, scale: number): void {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  prop(ctx, `timber|${color}`, 40, 11, 0, 0, (t) => {
    t.rod(4, 5.5, 35, 5.5, 4, 0, bark(color, 7));
    t.ball(4, 5.5, 1.8, 3.8, 8, 0, bark(color, 8));
    t.add(35, 5.5, 2.2, 4, 0, (u, v) => ((u * u) / 4.8 + (v * v) / 16 > 1 ? NaN : 7.8 - Math.max(0, u) * 1.2), (u, v, h, o) => endgrain("#b98f5e", 4, 7)(u * 1.8, v, h, o));
  }, HELD, 4);
  ctx.restore();
}
