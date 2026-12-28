// The homestead stations, seen from above: the farm field, the herb meadow, the camp kitchen and
// the brewery. The things in them are sculpted in props.ts; the people move as in body.ts.
import type { Atlas } from "./atlas";
import { shade } from "./paint";
import type { Plot } from "../engine/farm";
import { cropDef } from "../engine/farm";
import { STRIKE_AT, breather, fleck, shift, strike, weight } from "./crew";
import { between, beside, doze, drawBody, onTour, tour, walking } from "./body";
import type { Doze, Going, Pt, Stance } from "./body";
import { clamp, ring, seg } from "./poses";
import { basket, bed, bottle, bottleRack, bundle, crossbar, fence, hoe, knife, morsel, paddle, pot, potRing, prepTable, prop, rosette, sack, sickle, vapour } from "./props";
import { cloth, fbm, plain, stone } from "./relief";
import type { Sculpt } from "./props";
import type { Skin } from "./relief";

export interface Pen {
  /** nothing to work with: their hands come off the work */
  nap?: Doze;
  ctx: CanvasRenderingContext2D;
  atlas: Atlas;
  time: number;
}

export const FIELD = { w: 150, h: 105 };
export const MEADOW = { w: 125, h: 92 };
export const HEARTH = { w: 100, h: 72 };
export const CAULDRON = { w: 105, h: 78 };

const PLOT_W = 52;
const PLOT_H = 38;

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** Tools and food get turned, so they're lit from nearly overhead. */
const HELD = { turns: true };

function dropShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, a = 0.28): void {
  ctx.fillStyle = `rgba(20,12,4,${a})`;
  ctx.beginPath();
  ctx.ellipse(x + 3, y + 4, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Where plot i sits: four to a row, rows filling from the top. */
export function plotSpot(i: number, n: number, x: number, y: number): { x: number; y: number } {
  const cols = 4;
  const rows = Math.ceil(n / cols);
  const r = Math.floor(i / cols);
  const c = i % cols;
  return { x: x + (c - 1.5) * (PLOT_W + 12), y: y + (r - (rows - 1) / 2) * (PLOT_H + 14) };
}

// ---------- farm ----------

/** One crop plant: a sprout, then a leafy rosette, then the crop itself swelling up and ripening. */
function plant(p: Pen, x: number, y: number, color: string, g: number, seed: number, ripePop: number): void {
  const { ctx } = p;
  // growth in steps and a few different plants keep the set of sculptures small
  const step = g >= 1 ? 8 : Math.min(7, Math.floor(g * 8));
  const k = step / 8;
  const turn = seed & 3;
  const size = 14;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.sin(p.time * 1.6 + seed) * 0.07);
  if (ripePop > 0.02) ctx.scale(1 + ripePop * 0.07, 1 + ripePop * 0.07);
  prop(ctx, `plant|${color}|${step}|${turn}`, size * 2, size * 2, 0, 0, rosette({
    r: 3.2 + Math.min(1, k / 0.6) * 6,
    leaves: k < 0.2 ? 3 : 5,
    layers: k < 0.2 ? 1 : k < 0.5 ? 2 : 3,
    seed: turn + 1,
    fruit: k >= 0.55 ? (k >= 1 ? color : shade(color, -0.3)) : undefined,
    size: 1.7 + (k - 0.55) * 5.4,
  }), { shadow: 0.6 }, 4);
  ctx.restore();
}

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, a: number): void {
  ctx.fillStyle = `rgba(255,244,190,${a})`;
  ctx.beginPath();
  ctx.moveTo(x, y - s);
  ctx.quadraticCurveTo(x, y, x + s, y);
  ctx.quadraticCurveTo(x, y, x, y + s);
  ctx.quadraticCurveTo(x, y, x - s, y);
  ctx.quadraticCurveTo(x, y, x, y - s);
  ctx.fill();
}

export function drawField(p: Pen, x: number, y: number, plots: Plot[]): void {
  drawFieldBase(p, x, y, plots);
  drawCrops(p, x, y, plots);
}

/** The field without its crops: earth, beds, furrows, growth bars and the fence. */
export function drawFieldBase(p: Pen, x: number, y: number, plots: Plot[]): void {
  const { ctx } = p;
  const n = Math.max(4, plots.length);
  const rows = Math.ceil(n / 4);
  const w = FIELD.w;
  const h = Math.max(62, (rows * (PLOT_H + 14)) / 2 + 18);
  // packed earth inside the fence
  const ground = ctx.createLinearGradient(x, y - h, x, y + h);
  ground.addColorStop(0, "rgba(112,84,54,0.5)");
  ground.addColorStop(1, "rgba(96,70,44,0.5)");
  ctx.fillStyle = ground;
  ctx.beginPath();
  ctx.roundRect(x - w, y - h, w * 2, h * 2, 12);
  ctx.fill();
  for (let i = 0; i < n; i++) {
    const s = plotSpot(i, n, x, y);
    const plot = plots[i];
    dropShadow(ctx, s.x, s.y, PLOT_W / 2 + 2, PLOT_H / 2 + 2, 0.18);
    prop(ctx, `bed${i % 3}`, PLOT_W + 10, PLOT_H + 10, s.x, s.y, bed(PLOT_W, PLOT_H, (i % 3) + 1));
    const def = cropDef(plot?.crop ?? null);
    if (!def || !plot) continue;
    const g = Math.min(1, plot.grown);
    if (g < 1) {
      // growth pill under the plot
      const bx = s.x - 16;
      const by = s.y + PLOT_H / 2 + 4;
      ctx.beginPath();
      ctx.roundRect(bx, by, 32, 5, 2.5);
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fill();
      if (g > 0.02) {
        ctx.beginPath();
        ctx.roundRect(bx + 1, by + 1, 30 * g, 3, 1.5);
        ctx.fillStyle = "#9be06a";
        ctx.fill();
      }
    }
  }
  prop(ctx, `fence${h}`, w * 2 + 20, h * 2 + 20, x, y, fence(w * 2, h * 2));
}

/** The plants in each bed, swaying, and a sparkle over ripe ones. */
export function drawCrops(p: Pen, x: number, y: number, plots: Plot[]): void {
  const { ctx } = p;
  const n = Math.max(4, plots.length);
  for (let i = 0; i < n; i++) {
    const plot = plots[i];
    const def = cropDef(plot?.crop ?? null);
    if (!def || !plot) continue;
    const s = plotSpot(i, n, x, y);
    const g = Math.min(1, plot.grown);
    // a ripe crop gives a little bounce now and then so it catches the eye
    const pop = g >= 1 ? Math.max(0, Math.sin(p.time * 3 + i * 1.7)) ** 8 : 0;
    for (let f = -1; f <= 1; f++) for (let k = 0; k < 4; k++) plant(p, s.x - 18 + k * 12, s.y + f * 10 - 1, def.color, g, i * 7 + k + f * 3, pop);
    if (g >= 1) {
      for (let k = 0; k < 2; k++) {
        const u = (p.time * 0.7 + i * 0.37 + k * 0.5) % 1;
        sparkle(ctx, s.x - 20 + ((i * 13 + k * 29) % 40), s.y - 12 + ((i * 7 + k * 17) % 24), 2 + Math.sin(u * Math.PI) * 3, Math.sin(u * Math.PI));
      }
    }
  }
}

/** What each farmhand settled on doing at their current stop, so it can't change halfway. */
const chores = new Map<number, { stop: string; job: "hoe" | "pick" | "sow" | "weed" }>();

/**
 * Farmhands go bed to bed by the lanes, hoe on the shoulder. Ripe beds they pick, new ones they
 * sow, and the rest get hoed between the rows or weeded by hand.
 */
export function drawFarmhands(p: Pen, x: number, y: number, plots: Plot[], count: number, hoeColor: string): void {
  const { ctx, atlas } = p;
  const n = Math.max(4, plots.length);
  const blade = hoe(hoeColor);
  // held a little way up the handle, so the butt shows behind
  const drawHoe = () => prop(ctx, `hoe|${hoeColor}`, 30, 12, 8, 0, blade, HELD, 4);
  const spot = (k: number) => (k * (n % 3 ? 3 : 5)) % n;
  for (let i = 0; i < count; i++) {
    // everyone on the same round, spread out along it, so they don't end up in a heap
    const round = tour(`farm|${x},${y}|${n}`, () => ({
      stops: Array.from({ length: n }, (_, k) => {
        const s = plotSpot(spot(k), n, x, y);
        const side = k % 2 ? 1 : -1;
        return { x: s.x + side * (PLOT_W / 2 + 7), y: s.y + ((k * 7) % 3 - 1) * 9, face: side < 0 ? 0 : Math.PI, work: 8.4 };
      }),
      // up the lane, along between the rows, and down the next lane: never over the crops
      via: (a, b) => {
        if (Math.abs(a.x - b.x) < 1) return [];
        const row = plotSpot(0, n, x, y).y;
        const gap = PLOT_H + 14;
        const between = row + (Math.floor((Math.min(a.y, b.y) - row) / gap + 0.5) + 0.5) * gap;
        return [{ x: a.x, y: between }, { x: b.x, y: between }];
      },
    }));
    const own = p.time + (i / count) * round.total;
    const w = onTour(round, own);
    if (w.walking) {
      // keep to the right, so two in one lane can pass
      const at = beside(w.x, w.y, w.face, 0, 4 * w.ease);
      const s = walking(at.x, at.y, w.face, w.phase, w.ease, "right");
      const grip = s.right!;
      const bob = Math.sin(w.phase * Math.PI * 4 - 0.9) * w.ease;
      drawBody(ctx, atlas, "farmhand", s.x, s.y, s, () => {
        // over the shoulder, blade behind and nodding with each step
        ctx.save();
        ctx.translate(grip.x, grip.y);
        ctx.rotate(w.face + Math.PI + 0.16 + bob * 0.035);
        ctx.scale(0.86, 1);
        drawHoe();
        ctx.restore();
      });
      continue;
    }
    const plot = plots[spot(w.k)];
    const stop = `${w.k}|${Math.floor(own / round.total)}|${n}`;
    let chore = chores.get(i);
    if (chore?.stop !== stop) chores.set(i, (chore = { stop, job: !plot?.crop ? "hoe" : plot.grown >= 0.8 ? "pick" : plot.grown < 0.12 ? "sow" : (w.k + i) % 3 === 1 ? "weed" : "hoe" }));
    if (chore.job !== "hoe") {
      // the hoe's laid down along the lane beside them
      const lay = beside(w.x, w.y, w.face, 0, 24);
      ctx.save();
      ctx.translate(lay.x, lay.y);
      ctx.rotate(w.face + Math.PI / 2 + 0.06);
      ctx.globalAlpha = clamp(w.settled * 3, 0, 1);
      prop(ctx, `hoe|${hoeColor}`, 30, 12, 0, 0, blade, HELD, 4);
      ctx.restore();
      ctx.globalAlpha = 1;
      if (chore.job === "sow") sowing(p, w, i);
      else picking(p, w, i, chore.job === "weed" ? "#567a34" : (cropDef(plot?.crop ?? null)?.color ?? "#c08a3a"));
      continue;
    }
    const sh = shift(p.time, i, 1.9);
    // each blow lands a little further along the row
    const mark = beside(w.x, w.y, w.face, 29, (sh.blow % 4) * 2.4 - 3.6);
    const pull = strike(ctx, atlas, "farmhand", "hoe", sh, { x: w.x, y: w.y, face: w.face, at: mark, tool: drawHoe, grip: 9.5, idle: 1 - w.settled });
    if (sh.rest > 0 || w.settled < 0.9) continue;
    // soil thrown up as the blade bites, then a ridge of it drawn along
    clods(ctx, mark, (sh.u - STRIKE_AT) / 0.24, i + sh.blow);
    if (sh.u > 0.68 && pull > 0.4) {
      const at = beside(mark.x, mark.y, w.face, -pull - 1.4, 0);
      ctx.fillStyle = `rgba(66,44,26,${0.8 * (1 - seg(sh.u, 0.9, 1))})`;
      ctx.beginPath();
      ctx.ellipse(at.x, at.y, 1.8, 4.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Soil or seed scattered from a spot, k running 0 to 1. */
function clods(ctx: CanvasRenderingContext2D, at: Pt, k: number, seed: number): void {
  if (k <= 0 || k >= 1) return;
  ctx.fillStyle = `rgba(74,50,30,${0.9 * (1 - k)})`;
  for (let c = 0; c < 6; c++) {
    const a = c * 1.9 + seed;
    fleck(ctx, at.x + Math.cos(a) * 9 * k, at.y + Math.sin(a) * 5 * k - Math.sin(k * Math.PI) * 6, 1.5 - k * 0.6 - (c % 2) * 0.35);
  }
}

/** Down among the plants: get hold of one, tug till it gives, and tuck it in the apron. */
function picking(p: Pen, w: Going, i: number, color: string): void {
  const { ctx, atlas } = p;
  const all = w.work / 1.5;
  const u = all % 1;
  const turn = Math.floor(all);
  const side = turn % 2 ? -1 : 1;
  const near = side < 0 ? "left" : "right";
  const from = beside(w.x, w.y, w.face, 14.5, side * (3 + (turn % 3) * 2));
  const apron = beside(w.x, w.y, w.face, 5.4, side * 1.4);
  // the plant holds, then lets go all at once
  const tug = seg(u, 0.24, 0.44) * (1 - seg(u, 0.5, 0.56));
  const free = seg(u, 0.46, 0.68);
  const reach = seg(u, 0, 0.24) * (1 - free);
  const back = beside(from.x, from.y, w.face, -tug * 1.6, 0);
  const hand = between(apron, back, reach);
  const jerk = ring((u - 0.48) * 1.5, 20, 7);
  const down = w.settled;
  const body = weight(w.x, w.y, w.face, (reach * 2.6 - tug * 1.8 - jerk * 1.4) * down, reach * side * 1.4 * down, 3.4, 5);
  const s: Stance = {
    face: w.face, crouch: down * (0.75 + reach * 0.25), lean: 1.4 * down + reach * 1.6, twist: -side * (reach * 0.3 - free * (1 - seg(u, 0.75, 1)) * 0.16) * down, look: side * reach * 0.12, feet: body.feet,
    left: beside(w.x, w.y, w.face, 5.2, -3.4), right: beside(w.x, w.y, w.face, 5.2, 3.4),
  };
  s[near] = between(beside(w.x, w.y, w.face, 3, side * 9), hand, down);
  drawBody(ctx, atlas, "farmhand", body.x, body.y, s, u > 0.24 && u < 0.86 && down > 0.8 ? () => {
    prop(ctx, `morsel|${color}`, 10, 10, hand.x, hand.y, morsel(color), HELD, 4);
  } : undefined);
  if (down > 0.9) clods(ctx, from, (u - 0.47) / 0.3, i + turn);
}

/** A bag on the hip, and seed cast from it in a wide swing of the arm. */
function sowing(p: Pen, w: Going, i: number): void {
  const { ctx, atlas } = p;
  const all = w.work / 1.7;
  const u = all % 1;
  // into the bag, out across the front, and back for more
  const fling = u < 0.3 ? 0 : seg(u, 0.36, 0.62);
  const home = seg(u, 0.78, 1);
  const a = -0.7 + (fling - home) * 2.1;
  const r = 8 + Math.sin(clamp((u - 0.3) / 0.5, 0, 1) * Math.PI) * 5.5;
  const hand = { x: w.x + Math.cos(w.face + a) * r, y: w.y + Math.sin(w.face + a) * r };
  const bag = beside(w.x, w.y, w.face, 5, -7);
  const go = (fling - home) * 2 * w.settled;
  const body = weight(w.x, w.y, w.face, go, go * 0.5, 3.6, 4.6);
  drawBody(ctx, atlas, "farmhand", body.x, body.y, {
    face: w.face, twist: (-0.2 + (fling - home) * 0.5) * w.settled, look: a * 0.2, lean: 0.8 + go * 0.4, feet: body.feet, left: bag, right: hand,
  }, () => prop(ctx, "seedbag", 14, 14, bag.x, bag.y, seedbag, HELD, 4));
  const k = (u - 0.42) / 0.5;
  if (k <= 0 || k >= 1 || w.settled < 0.9) return;
  ctx.fillStyle = `rgba(214,186,124,${1 - k * k})`;
  for (let c = 0; c < 12; c++) {
    const b = w.face - 0.6 + (c / 11) * 1.3;
    const d = 12 + k * (9 + ((c * 5 + i) % 7) * 1.6);
    fleck(ctx, w.x + Math.cos(b) * d, w.y + Math.sin(b) * d - Math.sin(k * Math.PI) * 5, 0.85);
  }
}

const seedbag: Sculpt = (t) => {
  t.ball(7, 7, 5, 4.6, 6, 0, cloth("#97815a", 1.3, 9));
  t.ball(7, 7, 3, 2.6, 2, 4.6, plain("#c9ad6c", 0, 0.5));
};

// ---------- meadow ----------

const CLUMPS = 11;

/** Fixed clump spots, golden-angle spread so they never line up. */
function clumpSpot(i: number, x: number, y: number): { x: number; y: number } {
  const a = i * 2.39996;
  const r = 30 + ((i * 37) % 71);
  return { x: x + Math.cos(a) * r * 1.05, y: y + Math.sin(a) * r * 0.72 };
}

export function drawMeadow(p: Pen, x: number, y: number, color: string, level: number): void {
  const { ctx } = p;
  // a soft lighter patch of long grass
  const g = ctx.createRadialGradient(x, y, 10, x, y, MEADOW.w);
  g.addColorStop(0, "rgba(140,165,90,0.35)");
  g.addColorStop(1, "rgba(140,165,90,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, MEADOW.w, MEADOW.h, 0, 0, Math.PI * 2);
  ctx.fill();
  const clumps = CLUMPS + Math.min(5, Math.floor(level / 15));
  for (let i = 0; i < clumps; i++) {
    const c = clumpSpot(i, x, y);
    const sway = Math.sin(p.time * 1.3 + i) * 0.1;
    dropShadow(ctx, c.x, c.y, 10, 7, 0.2);
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(sway);
    prop(ctx, `clump|${color}|${i % 5}`, 34, 34, 0, 0, rosette({ r: 12.5, leaves: 8, layers: 4, seed: i % 5 + 2, color: "#547d3a", wide: 0.3, fruit: color, fruits: 5, size: 1.7 }), undefined, 4);
    ctx.restore();
  }
  dryingRack(p, x, y, color);
}

function dryingRack(p: Pen, x: number, y: number, color: string): void {
  const { ctx } = p;
  const rx = x + MEADOW.w * 0.62;
  const ry = y - MEADOW.h * 0.55;
  dropShadow(ctx, rx, ry + 8, 30, 6, 0.24);
  prop(ctx, "crossbar56", 70, 14, rx, ry, crossbar(56));
  for (let k = 0; k < 4; k++) {
    ctx.save();
    ctx.translate(rx - 18 + k * 12, ry);
    ctx.rotate(Math.sin(p.time * 1.7 + k) * 0.12);
    prop(ctx, `bundle|${color}|${k}`, 10, 18, 0, 7, bundle(color, k), undefined, 4);
    ctx.restore();
  }
}

/**
 * Herbalists go clump to clump: get down beside one, gather a handful of stems, cut them with a
 * sickle and lay them in the basket, then pick it up and walk to the next.
 */
export function drawHerbalists(p: Pen, x: number, y: number, count: number, blade: string, color: string): void {
  const { ctx, atlas } = p;
  const cane = (at: Pt) => prop(ctx, `basket|${color}`, 14, 14, at.x, at.y, basket(color), HELD, 4);
  for (let i = 0; i < count; i++) {
    // everyone on the same round, spread out along it, so no two pick the same clump
    const round = tour(`herbs|${x},${y}`, () => ({
      stops: Array.from({ length: CLUMPS }, (_, k) => {
        const c = clumpSpot((k * 3) % CLUMPS, x, y);
        // just off the clump, on whichever side has more room
        const a = Math.atan2(c.y - y, c.x - x) + (Math.hypot(c.x - x, c.y - y) > 60 ? Math.PI : 0);
        const at = { x: c.x + Math.cos(a) * 16, y: c.y + Math.sin(a) * 15 };
        return { ...at, face: Math.atan2(c.y - at.y, c.x - at.x), work: 7 };
      }),
    }));
    const w = onTour(round, p.time + (i / count) * round.total);
    if (w.walking) {
      const s = walking(w.x, w.y, w.face, w.phase, w.ease, "right");
      const held = beside(s.x, s.y, w.face, 9, 6);
      drawBody(ctx, atlas, "herbalist", s.x, s.y, { ...s, right: held }, () => cane(held));
      continue;
    }
    const down = w.settled;
    const f = w.face;
    const basketAt = beside(w.x, w.y, f, lerp(9, 5, down), lerp(6, -14, down));
    if (down > 0.5) cane(basketAt);
    const all = w.work / 2.4;
    const u = all % 1;
    const cuts = Math.floor(all);
    // get hold of a handful and pull it taut, draw the blade through till it snaps free, look it
    // over now and then, and lay it in the basket
    const clump = beside(w.x, w.y, f, 13, -2.5 + (cuts % 3) * 1.5);
    const take = seg(u, 0.02, 0.24);
    const taut = seg(u, 0.24, 0.38) * (1 - seg(u, 0.55, 0.58));
    const slice = seg(u, 0.38, 0.56) * (1 - seg(u, 0.62, 0.8));
    const snap = ring((u - 0.55) * 2.4, 17, 6);
    const smell = cuts % 3 === 1 ? seg(u, 0.6, 0.7) * (1 - seg(u, 0.8, 0.86)) : 0;
    const away = seg(u, smell > 0 || cuts % 3 === 1 ? 0.8 : 0.62, 0.9) * (1 - seg(u, 0.95, 1));
    const bladeAt = between(beside(w.x, w.y, f, 7, 7), beside(clump.x, clump.y, f, -2.6, 2.6 - slice * 1.5), Math.max(slice, seg(u, 0.28, 0.4) * (1 - seg(u, 0.62, 0.8))));
    const held = beside(clump.x, clump.y, f, -taut * 2.4 - (u > 0.55 ? 3 : 0) - snap * 2, 0);
    const start = beside(w.x, w.y, f, 7, -5);
    let left = u < 0.9 ? between(start, held, take) : start;
    left = between(left, beside(w.x, w.y, f, 7.2, -0.6), smell);
    left = between(left, basketAt, away);
    const body = weight(w.x, w.y, f, (take * 1.8 * (1 - seg(u, 0.56, 0.7)) - taut * 2 - snap * 1.6) * down, -away * 1.6 * down, 3, 4.6);
    drawBody(ctx, atlas, "herbalist", body.x, body.y, {
      face: f, crouch: down * (0.85 + take * 0.15 - smell * 0.4), twist: (slice * 0.22 - taut * 0.12 - away * 0.42) * down, look: -away * 0.55 + smell * 0.1, lean: (1.4 + taut * -1 + slice * 0.8 - smell * 1.2) * down,
      left: between(beside(w.x, w.y, f, 4, -9), left, down), right: bladeAt, feet: body.feet,
    }, () => {
      ctx.save();
      ctx.translate(bladeAt.x, bladeAt.y);
      ctx.rotate(f - 0.2 - slice * 1.15);
      prop(ctx, `sickle|${blade}`, 20, 14, 7, 0, sickle(blade), HELD, 4);
      ctx.restore();
      if (u > 0.55 && u < 0.92 && down > 0.9) {
        ctx.save();
        ctx.translate(left.x, left.y);
        ctx.rotate(f - Math.PI / 2 + snap * 0.5 - away * 0.6);
        prop(ctx, `sprig|${color}`, 10, 18, 0, 3, bundle(color, 9), HELD, 4);
        ctx.restore();
      }
    });
    // clippings
    if (down > 0.9) bits(ctx, clump, (u - 0.54) / 0.2, "88,128,58", cuts);
  }
}

/** A few leaves or crumbs off whatever's just been cut, k running 0 to 1. */
function bits(ctx: CanvasRenderingContext2D, at: Pt, k: number, rgb: string, seed: number): void {
  if (k <= 0 || k >= 1) return;
  ctx.fillStyle = `rgba(${rgb},${1 - k * k})`;
  for (let c = 0; c < 5; c++) {
    const a = c * 2.2 + seed;
    fleck(ctx, at.x + Math.cos(a) * 8 * k, at.y + Math.sin(a) * 6 * k - Math.sin(k * Math.PI) * 5, 1.1);
  }
}

// ---------- kitchen and brewery ----------

/** Fire glow and a few flames, shared by the kitchen and the brewery. */
function fire(p: Pen, x: number, y: number, size: number): void {
  const { ctx, atlas, time } = p;
  ctx.globalCompositeOperation = "lighter";
  const flick = 0.9 + Math.sin(time * 9) * 0.05 + Math.sin(time * 23) * 0.04;
  const gl = ctx.createRadialGradient(x, y, 2, x, y, 44 * size * flick);
  gl.addColorStop(0, "rgba(255,170,70,0.55)");
  gl.addColorStop(1, "rgba(255,120,40,0)");
  ctx.fillStyle = gl;
  ctx.fillRect(x - 46 * size, y - 46 * size, 92 * size, 92 * size);
  ctx.globalCompositeOperation = "source-over";
  for (let i = 0; i < 5; i++) {
    const ph = i * 1.37;
    const f = 0.55 + 0.45 * Math.abs(Math.sin(time * (7 + i) + ph));
    atlas.draw(ctx, "flame", x + Math.cos(ph * 2) * 9 * size, y + Math.sin(ph * 2) * 7 * size, 0.42 * f * size, Math.sin(time * 2 + ph) * 0.18, 0.9);
  }
}

function stoneRing(p: Pen, x: number, y: number, r: number): void {
  dropShadow(p.ctx, x, y, r + 7, r * 0.85 + 7, 0.2);
  prop(p.ctx, `potring${r}`, r * 2 + 24, r * 2 + 24, x, y, potRing(r));
}

/** An iron pot from above, whatever's in it simmering. Bubbles swell and pop. */
function kettle(p: Pen, x: number, y: number, r: number, color: string): void {
  const { ctx, time } = p;
  dropShadow(ctx, x + 1, y + 2, r, r, 0.4);
  prop(ctx, `pot${r}`, r * 2 + 16, r * 2 + 16, x, y, pot(r));
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r * 0.8);
  g.addColorStop(0, shade(color, -0.08));
  g.addColorStop(0.7, shade(color, -0.32));
  g.addColorStop(1, shade(color, -0.62));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.77, 0, Math.PI * 2);
  ctx.fill();
  // the sky on the surface, sliding as it's stirred
  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  ctx.lineWidth = r * 0.09;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.55, -2.7 + Math.sin(time * 0.9) * 0.2, -1.7 + Math.sin(time * 1.2) * 0.25);
  ctx.stroke();
  for (let i = 0; i < 5; i++) {
    const per = 1.1 + (i % 3) * 0.3;
    const u = ((time + i * 0.41) / per) % 1;
    const n = Math.floor((time + i * 0.41) / per);
    const a = i * 2.1 + n * 1.7;
    const d = r * (0.15 + ((n * 7 + i * 3) % 5) * 0.11);
    const bx = x + Math.cos(a) * d;
    const by = y + Math.sin(a) * d;
    if (u < 0.8) {
      // swelling bubble with a glint
      const br = 1 + (u / 0.8) * r * 0.16;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = shade(color, -0.12);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.2)";
      ctx.lineWidth = 0.5;
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.beginPath();
      ctx.arc(bx - br * 0.35, by - br * 0.35, br * 0.22, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // pop: a ring that spreads and fades
      const k = (u - 0.8) / 0.2;
      ctx.strokeStyle = `rgba(255,255,255,${0.25 * (1 - k)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(bx, by, r * 0.16 + k * 4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function steam(p: Pen, x: number, y: number, rgb: string, n: number, height: number): void {
  const { ctx, time } = p;
  for (let i = 0; i < n; i++) {
    const u = (time * 0.32 + i / n) % 1;
    vapour(ctx, rgb, x + Math.sin(time * 0.9 + i * 2) * 5 + u * 10, y - u * height, 9 + u * 17, 0.5 * Math.sin(u * Math.PI), i * 1.7 + u * 0.8);
  }
}

/** Kitchen: a fire pit with a stew pot, a spit, and a prep table with a chopping board. */
export function drawHearth(p: Pen, x: number, y: number, stew: string, spit: boolean, veg: string[], roast = p.time): void {
  const { ctx } = p;
  const fx = x - 30;
  stoneRing(p, fx, y, 32);
  fire(p, fx, y, 1);
  kettle(p, fx, y, 17, stew);
  if (spit) {
    // a spit over the coals with a roast turning on it
    dropShadow(ctx, fx, y + 26, 40, 4, 0.22);
    prop(ctx, "crossbar76", 90, 14, fx, y + 22, crossbar(76));
    const turn = Math.sin(roast * 1.5);
    ctx.save();
    ctx.translate(fx + 14, y + 22);
    ctx.scale(1, 1 + turn * 0.1);
    prop(ctx, "roast", 26, 18, 0, 0, (t) => {
      const meat = morselSkin("#8a4a26");
      t.ball(12, 9, 9.5, 5.6, 9, 0, meat);
      t.ball(19, 9, 4, 3.4, 6, 0, meat);
    }, HELD, 4);
    ctx.restore();
  }
  steam(p, fx, y - 6, "245,240,235", 4, 44);
  const tx = x + 52;
  dropShadow(ctx, tx, y, 28, 36, 0.24);
  prop(ctx, "preptable", 62, 78, tx, y - 1, prepTable);
  // today's ingredients, some already diced
  veg.slice(0, 3).forEach((c, i) => prop(ctx, `morsel|${c}`, 10, 10, tx - 9 + i * 8, y + 17 + (i % 2) * 5, morsel(c), undefined, 4));
  const diced = morsel(veg[0] ?? "#e08a3a");
  for (let i = 0; i < 6; i++) prop(ctx, `morsel|${veg[0] ?? "#e08a3a"}`, 4, 4, tx - 7 + (i % 3) * 4, y - 5 + Math.floor(i / 3) * 5 + (i % 2), diced, undefined, 10);
}

/** Browned, with darker patches. */
const morselSkin = (color: string): Skin => {
  const base = plain(color, 0.45, 0.6);
  return (u, v, h, o) => {
    base(u, v, h, o);
    const k = 0.7 + fbm(u * 0.4, v * 0.4) * 0.6;
    o.r *= k;
    o.g *= k;
    o.b *= k;
  };
};

/** Someone at a pot: with nothing to cook they stand back from it and doze. */
function atPot(p: Pen, who: string, x: number, y: number, s: Stance, tool?: () => void): void {
  if (p.nap) doze(s, x, y, p.nap);
  drawBody(p.ctx, p.atlas, who, x, y, s, tool);
}

/** Where someone gathers what's needed, where they throw it in from, and the way between if it isn't straight. */
interface Errand {
  from: Pt;
  /** what they're picking it up out of */
  store: Pt;
  to: Pt;
  via?: Pt[];
}

/**
 * Someone fetching from one spot and tossing it in at another: rummages, gathers it up in both
 * hands, carries it over, swings back and lets go, and watches it splash in.
 */
function fetcher(p: Pen, who: string, i: number, e: Errand, into: Pt, item: string): void {
  const { ctx } = p;
  const round = tour(`${who}|fetch|${i}|${e.from.x},${e.from.y}`, () => ({
    stops: [
      { ...e.from, face: Math.atan2(e.store.y - e.from.y, e.store.x - e.from.x), work: 2.4 + (i % 3) * 0.5 },
      { ...e.to, face: Math.atan2(into.y - e.to.y, into.x - e.to.x), work: 2.3 },
    ],
    via: (a) => (!e.via ? [] : a.x === e.from.x && a.y === e.from.y ? e.via : [...e.via].reverse()),
  }));
  const w = onTour(round, p.time + i * 2.7);
  // brewers carry sprigs, cooks whatever's going in the pot
  const herbs = who === "brewer";
  const blob = (at: Pt, size = 1) => (herbs ? prop(ctx, `sprig|${item}`, 6.6 * size, 12 * size, at.x, at.y, bundle(item, 9), HELD, 4) : prop(ctx, `morsel|${item}`, 10 * size, 10 * size, at.x, at.y, morsel(item), HELD, 4));
  // an armful is three of them
  const armful = (at: Pt, f: number, many = 3) => {
    for (let k = 0; k < many; k++) blob(beside(at.x, at.y, f, k === 2 ? 2.4 : -0.8, k === 2 ? 0 : k ? 2.6 : -2.6));
  };
  const f = w.face;
  if (w.walking) {
    const loaded = w.k === 0;
    const s = walking(w.x, w.y, f, w.phase, w.ease, loaded ? "both" : undefined);
    const bob = Math.sin(w.phase * Math.PI * 4 - 0.9) * w.ease * 0.5;
    if (loaded) s.lean = -0.6;
    atPot(p, who, s.x, s.y, s, loaded ? () => armful(beside(s.x, s.y, f, 10.4 + bob, 0), f) : undefined);
    return;
  }
  if (w.k === 0) {
    // one hand then the other digs in and draws some back, then up with the lot
    const last = 1.7 + (i % 3) * 0.5;
    const bend = seg(w.work, 0.1, 0.5) * (1 - seg(w.work, last, last + 0.5));
    const dig = w.work > 0.4 && w.work < last ? Math.sin(((w.work - 0.4) / (last - 0.4)) * Math.PI * 4) : 0;
    const body = weight(w.x, w.y, f, bend * 2.2, dig * 0.9, 3, 4.6);
    const got = Math.floor(clamp((w.work - 0.6) / (last - 0.6), 0, 1) * 3);
    const lap = beside(body.x, body.y, f, 9.4 + bend, 0);
    atPot(p, who, body.x, body.y, {
      face: f, crouch: bend * 0.8, lean: bend * 1.6 - seg(w.work, last, last + 0.25) * (1 - seg(w.work, last + 0.25, last + 0.6)) * 2.4, twist: dig * 0.22, look: -dig * 0.1, feet: body.feet,
      left: beside(body.x, body.y, f, 8.6 + bend * 2 + Math.max(0, -dig) * 5, -3.2), right: beside(body.x, body.y, f, 8.6 + bend * 2 + Math.max(0, dig) * 5, 3.2),
    }, got ? () => armful(lap, f, got) : undefined);
    return;
  }
  // swing back and down, then up and over: it leaves the hands at 0.8s
  const u = w.work;
  const back = seg(u, 0.1, 0.5) * (1 - seg(u, 0.56, 0.8));
  const thrown = seg(u, 0.56, 0.8) * (1 - seg(u, 0.95, 1.4));
  const body = weight(w.x, w.y, f, thrown * 3 - back * 3, 0, 3.8, 4.8);
  const hands = beside(body.x, body.y, f, 9.6 - back * 4 + thrown * 3, 0);
  // then a look over the edge
  const peer = seg(u, 1.3, 1.6) * (1 - seg(u, 1.9, 2.2));
  const s: Stance = { face: f, lean: thrown * 3 - back * 2 + peer * 2.4, crouch: back * 0.7, look: peer * 0.2, feet: body.feet, left: beside(hands.x, hands.y, f, 0, -3.4 - thrown * 1.6), right: beside(hands.x, hands.y, f, 0, 3.4 + thrown * 1.6) };
  const drop = seg(u, 1.1, 1.5);
  if (drop > 0) {
    s.left = between(s.left!, beside(body.x, body.y, f, 3.4, -9), drop);
    s.right = between(s.right!, beside(body.x, body.y, f, 3.4, 9), drop);
  }
  atPot(p, who, body.x, body.y, s, u < 0.8 ? () => armful(hands, f) : undefined);
  if (u < 0.8) return;
  const from = beside(w.x, w.y, f, 15, 0);
  // nothing left hanging in the air over someone asleep
  ctx.globalAlpha = 1 - (p.nap?.k ?? 0);
  for (let k = 0; k < 3; k++) {
    const t = (u - 0.8 - k * 0.04) / 0.5;
    const end = { x: into.x + (k - 1) * 6, y: into.y + (k === 1 ? 4 : -2) };
    if (t < 1) blob({ x: lerp(from.x, end.x, t), y: lerp(from.y, end.y, t) - Math.sin(t * Math.PI) * (13 + k * 3) }, 1 + Math.sin(t * Math.PI) * 0.15);
    else if (t < 1.8) {
      const a = (t - 1) / 0.8;
      ctx.strokeStyle = `rgba(255,250,235,${0.55 * (1 - a)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(end.x, end.y, 2 + a * 7, 1.8 + a * 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

/** Seconds stirring, then stopping for a taste or a look. */
const STIR = 8.6;
const TASTE = 3.2;

/**
 * Someone working a long pole round a pot with both hands and their weight behind it. Every so
 * often they lift it out: a cook tastes what's on the ladle, a brewer leans in and has a sniff.
 */
function stirrer(p: Pen, who: string, around: Pt, a: number, out: number, r: number, speed: number, blade: number, color: string, tastes: boolean): void {
  const { ctx } = p;
  const round = Math.floor(p.time / (STIR + TASTE));
  const into = p.time - round * (STIR + TASTE);
  const t = into - STIR;
  // the pot waits while they taste; otherwise the pace drifts a little
  const turned = round * STIR + (into < STIR ? into : STIR);
  const st = turned * speed + Math.sin(turned * 0.7) * 0.35;
  const lift = seg(t, 0, 0.5) * (1 - seg(t, 2.6, 3.2)) * (1 - (p.nap?.k ?? 0));
  const x0 = around.x + Math.cos(a) * out;
  const y0 = around.y + Math.sin(a) * out * 0.92;
  const face = Math.atan2(around.y - y0, around.x - x0);
  // how far the pole has been pushed away, and to which side
  const push = Math.cos(st - a - Math.PI) * (1 - lift);
  const side = -Math.sin(st - a - Math.PI) * (1 - lift);
  const sip = tastes ? seg(t, 0.75, 1.1) * (1 - seg(t, 1.5, 1.8)) : 0;
  const peer = tastes ? 0 : seg(t, 0.6, 1) * (1 - seg(t, 2, 2.5));
  // the verdict: a nod or two, or a shake of the head
  const nod = tastes && t > 1.8 && t < 2.6 ? Math.sin((t - 1.8) * 15) * (1 - (t - 1.8) / 0.8) : 0;
  const body = weight(x0, y0, face, push * 3 - lift * 1.4 + peer * 3.4, -side * 2.6, 3.8, 5.4);
  const top = between(beside(x0, y0, face, 7.4 + push * 4, 2 - side * 4.6), beside(x0, y0, face, tastes ? 7 : 5, 6.5), lift);
  const inPot = { x: around.x + Math.cos(st) * r, y: around.y + Math.sin(st) * r * 0.94 };
  const end = between(inPot, tastes ? beside(x0, y0, face, 15 - sip * 5, -1) : beside(x0, y0, face, 30, 14), lift);
  const aim = Math.atan2(end.y - top.y, end.x - top.x);
  const len = Math.hypot(end.x - top.x, end.y - top.y);
  const natural = 44;
  const grip = Math.min(8, len * 0.5);
  atPot(p, who, body.x, body.y, {
    face, lean: push * 2.6 + sip * 2.4 + peer * 4 + nod * 0.5, twist: -side * 0.32 + lift * 0.12, look: -side * 0.16 + (tastes && round % 3 === 2 ? nod * 0.3 : 0), crouch: Math.max(0, push) * 0.25 + peer * 0.2, feet: body.feet,
    right: top, left: { x: top.x + Math.cos(aim) * grip, y: top.y + Math.sin(aim) * grip },
  }, () => {
    ctx.save();
    ctx.translate(top.x, top.y);
    ctx.rotate(aim);
    // held up toward us it looks short, but no thinner
    ctx.scale((len + 5) / (natural + 4), 1);
    prop(ctx, `paddle|${blade}|${color}`, 50, 14, 21, 0, paddle(blade, color), HELD, 4);
    ctx.restore();
  });
  // drips off the lifted end
  if (lift > 0.6 && t < 1.6) {
    const d = (t * 2.2) % 1;
    ctx.fillStyle = `rgba(222,190,120,${0.8 * (1 - d)})`;
    ctx.beginPath();
    ctx.arc(end.x, end.y + d * 5, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Chopping: raps along the board with the heel of the knife, scrapes it aside, reaches for more. */
function chopping(p: Pen, x: number, y: number, blade: string, food: string): void {
  const { ctx, time } = p;
  const face = Math.PI / 2;
  const all = time / 4.6;
  const cycle = all % 1;
  const cuts = 7;
  const run = clamp(cycle / 0.62, 0, 1);
  const cutting = cycle < 0.62;
  const beat = (run * cuts) % 1;
  // up slowly, down hard
  const up = cutting ? (beat < 0.6 ? seg(beat, 0, 0.6) : 1 - ((beat - 0.6) / 0.18) ** 2 * (beat < 0.78 ? 1 : 0) - (beat < 0.78 ? 0 : 1)) : 0;
  const scrape = seg(cycle, 0.64, 0.76) * (1 - seg(cycle, 0.8, 0.86));
  const reach = seg(cycle, 0.84, 0.91) * (1 - seg(cycle, 0.94, 1));
  const along = cutting ? lerp(5, -5, run) : lerp(-5, 5, seg(cycle, 0.84, 1));
  const body = weight(x, y, face, 1.6 - up * 1.4 + reach * 2, -along * 0.3 - reach * 2, 2.4, 5);
  const at = beside(x, y, face, 19, along);
  const right = beside(x, y, face, 10.4 - up * 1.6, 3.6 + along * 0.8 - scrape * 7);
  const left = between(beside(x, y, face, 13.4, -4.6 + along * 0.7 - scrape * 2), beside(x, y, face, 12, -13), reach);
  // what's left of it, and what's been cut
  if (reach < 0.5) {
    const gone = cutting ? run : 1;
    if (gone < 0.96) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(at.x - 14, at.y - 8, 14, 16);
      ctx.clip();
      prop(ctx, `morsel|${food}`, 17, 14, x, at.y, morsel(food), HELD, 5);
      ctx.restore();
    }
    const n = Math.floor(gone * cuts);
    for (let k = 0; k < n; k++) prop(ctx, `slice|${food}`, 5, 5, x + 5 - (k / cuts) * 10 + 4 + scrape * 9, at.y + ((k * 5) % 3) - 1 + scrape * 2, slice(food), HELD, 5);
  }
  atPot(p, "cook", body.x, body.y, { face, lean: 2 - up * 1, twist: -0.1 - up * 0.12 + scrape * 0.22 - reach * 0.3, look: -along * 0.03 - reach * 0.4, right, left, feet: body.feet }, () => {
    ctx.save();
    ctx.translate(right.x, right.y);
    ctx.rotate(face - 0.12 - scrape * 0.6);
    // the point stays near the board and the heel comes up at us
    ctx.scale(1 - up * 0.34, 1 + up * 0.2);
    prop(ctx, `knife|${blade}`, 18, 6, 6, 0, knife(blade), HELD, 5);
    ctx.restore();
  });
  if (cutting && !p.nap?.k) bits(ctx, at, (beat - 0.78) / 0.22, "236,214,150", Math.floor(run * cuts));
}

const slice = (color: string): Sculpt => (t) => t.drum(2.5, 2.5, 1.9, 1.4, plain(shade(color, -0.12), 0.1, 0.3), { bevel: 0.4 });

/** Cooks: one stirs the pot, one chops at the board, one turns the spit, the rest bring food over. */
export function drawCooks(p: Pen, x: number, y: number, count: number, blade: string, veg: string[], spit: boolean): void {
  const { ctx, time } = p;
  const fx = x - 30;
  const tx = x + 52;
  const pot = { x: fx, y };
  const table = (dx: number, dy: number): Pt => ({ x: tx + dx, y: y + dy });
  // each with their own way round, so they're never in each other's
  const errands: Errand[] = [
    { from: table(-15, 50), store: table(-15, 30), to: { x: fx + 33, y: y + 47 } },
    { from: table(-27, -46), store: table(-14, -28), to: { x: fx + 20, y: y - 49 } },
    { from: table(14, 50), store: table(10, 30), to: { x: fx + 1, y: y + 55 }, via: [table(6, 77), { x: fx + 12, y: y + 79 }] },
  ];
  let next = 0;
  for (let i = 0; i < count; i++) {
    const food = veg[i % Math.max(1, veg.length)] ?? "#e08a3a";
    if (i === 0) stirrer(p, "cook", pot, 3.6, 46, 9, 1.9, 4, "#8a6238", true);
    else if (i === 1) chopping(p, tx + 12, y - 48, blade, food);
    else if (i === 2 && spit) {
      // turning the spit by its crank, leaning into it as the hand goes over the top
      const wx = fx - 54;
      const wy = y + 17;
      const a = time * 1.7 + Math.sin(time * 1.7) * 0.35;
      const hand = { x: fx - 43 + Math.cos(a) * 4, y: y + 22 + Math.sin(a) * 4 };
      ctx.beginPath();
      ctx.moveTo(fx - 38, y + 22);
      ctx.lineTo(hand.x, hand.y);
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#3d3a38";
      ctx.stroke();
      const face = 0.12;
      const body = weight(wx, wy, face, Math.cos(a) * 1.8, Math.sin(a) * 1.2, 3, 4.8);
      const s: Stance = { face, lean: Math.cos(a) * 1.6 + 0.6, twist: -0.1 - Math.cos(a) * 0.16, right: hand, look: Math.sin(time * 0.37) * 0.25, feet: body.feet };
      // the heat gets to them
      const since = (time % 9.7) - 6;
      breather(s, body.x, body.y, { rest: seg(Math.min(since, 2.6 - since), 0, 0.5), since, n: 0 }, "left");
      atPot(p, "cook", body.x, body.y, s);
    } else if (next < errands.length) {
      // three is all there's room for
      const e = errands[next++];
      fetcher(p, "cook", i, e, pot, food);
    }
  }
}

/** Brewery: a big cauldron over a fire, coloured steam, and a shelf of bottles that fills as it grows. */
export function drawCauldron(p: Pen, x: number, y: number, brew: string, bottles: number, herb: string): void {
  const { ctx, time } = p;
  stoneRing(p, x, y, 42);
  fire(p, x, y, 1.3);
  // the brew's own glow
  ctx.globalCompositeOperation = "lighter";
  const glow = ctx.createRadialGradient(x, y, 4, x, y, 60);
  glow.addColorStop(0, `rgba(${hexRgb(brew)},${0.3 + Math.sin(time * 2) * 0.06})`);
  glow.addColorStop(1, `rgba(${hexRgb(brew)},0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(x - 60, y - 60, 120, 120);
  ctx.globalCompositeOperation = "source-over";
  kettle(p, x, y, 32, brew);
  steam(p, x, y - 8, hexRgb(brew), 5, 58);
  // a sack of herbs waiting to go in
  dropShadow(ctx, x - 86, y + 34, 13, 11, 0.24);
  prop(ctx, `sack|${herb}`, 34, 30, x - 86, y + 34, sack(herb));
  const n = Math.max(2, Math.min(10, bottles));
  dropShadow(ctx, x + 80, y - 30, 11, 37, 0.24);
  prop(ctx, `bottles|${n}|${brew}`, 26, 80, x + 80, y - 30, bottleRack(n, brew));
}

/**
 * Brewers: one works a long paddle round the cauldron, leaning into it; one ladles brew into
 * bottles and takes them to the shelf; one grinds herbs; the rest fetch them from the sack.
 */
export function drawBrewers(p: Pen, x: number, y: number, count: number, pole: string, brew: string, herb: string): void {
  const sack = { x: x - 86, y: y + 34 };
  const errands: Errand[] = [
    { from: { x: x - 74, y: y + 59 }, store: sack, to: { x: x - 37, y: y + 50 } },
    { from: { x: x - 92, y: y + 8 }, store: sack, to: { x: x - 61, y: y + 9 } },
    { from: { x: x - 112, y: y + 40 }, store: sack, to: { x: x - 9, y: y + 62 }, via: [{ x: x - 104, y: y + 72 }, { x: x - 72, y: y + 86 }, { x: x - 26, y: y + 84 }] },
  ];
  for (let i = 0; i < count; i++) {
    if (i === 0) stirrer(p, "brewer", { x, y }, 3.9, 60, 16, 1.25, 6, pole, false);
    else if (i === 1) bottling(p, x, y, brew);
    else if (i === 4) grinding(p, { x: x + 43, y: y - 52 }, { x, y }, herb);
    else fetcher(p, "brewer", i, errands[i < 4 ? i - 2 : (i - 3) % errands.length], { x, y }, herb);
  }
}

/** Fills a bottle from the cauldron a ladleful at a time and carries it over to the shelf. */
function bottling(p: Pen, x: number, y: number, brew: string): void {
  const { ctx, time } = p;
  const stand = { x: x + 32, y: y + 50 };
  const facing = Math.atan2(y - stand.y, x - stand.x);
  const round = tour(`brew|shelf|${x},${y}`, () => ({
    stops: [
      { ...stand, face: facing, work: 5.2 },
      { x: x + 60, y: y - 14, face: -0.3, work: 1.7 },
    ],
    via: () => [{ x: x + 60, y: y + 30 }],
  }));
  const w = onTour(round, time);
  const vial = (at: Pt, rot: number) => {
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(rot);
    prop(ctx, `bottle|${brew}`, 14, 8, 0, 0, bottle(brew), HELD, 4);
    ctx.restore();
  };
  // the ladle hangs on the rim with its bowl in the brew until it's wanted
  const hung = beside(stand.x, stand.y, facing, 15, 5);
  const ladle = (at: Pt, aim: number, long: number) => {
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(aim);
    ctx.scale(long, 0.8);
    prop(ctx, "paddle|4|#8a6238", 50, 14, 21, 0, paddle(4, "#8a6238"), HELD, 4);
    ctx.restore();
  };
  const f = w.face;
  const busy = !w.walking && w.k === 0;
  if (!busy) ladle(hung, facing + 0.05, 0.5);
  if (w.walking) {
    const loaded = w.k === 0;
    const s = walking(w.x, w.y, f, w.phase, w.ease, loaded ? "both" : undefined);
    atPot(p, "brewer", s.x, s.y, s, loaded ? () => vial(beside(s.x, s.y, f, 9.5, 0), f + 1.3) : undefined);
    return;
  }
  if (w.k === 1) {
    // up on its toes to set it on the shelf, and a nudge to straighten it
    const reach = seg(w.work, 0.05, 0.6) * (1 - seg(w.work, 1.1, 1.6));
    const nudge = w.work > 0.8 && w.work < 1.15 ? Math.sin((w.work - 0.8) * 18) * 0.8 : 0;
    const body = weight(w.x, w.y, f, reach * 3, 0, 3, 4.4);
    const left = beside(body.x, body.y, f, 8 + reach * 3.4, -2.5 + nudge);
    const right = beside(body.x, body.y, f, 8 + reach * 3.4, 3 + nudge);
    atPot(p, "brewer", body.x, body.y, { face: f, lean: reach * 3, left, right, feet: body.feet }, w.work < 0.75 ? () => vial(between(left, right, 0.5), f + 1.3 * (1 - reach)) : undefined);
    return;
  }
  // two ladlefuls: reach over and dip, lift it across, and pour
  const t = w.work - 0.5;
  const one = clamp(t % 2.05, 0, 2.05);
  const on = t > 0 && t < 4.1;
  const awake = 1 - (p.nap?.k ?? 0);
  const dip = on ? seg(one, 0, 0.42) * (1 - seg(one, 0.62, 1.05)) * awake : 0;
  const over = on ? seg(one, 0.66, 1.1) * (1 - seg(one, 1.78, 2.05)) * awake : 0;
  const pour = on ? seg(one, 1.14, 1.26) * (1 - seg(one, 1.7, 1.8)) * awake : 0;
  const body = weight(w.x, w.y, f, dip * 3.4 - over * 1.2, 0, 3.8, 4.8);
  const jar = beside(w.x, w.y, f, 10, -4.6);
  const take = seg(w.work, 0.1, 0.45) * (1 - seg(w.work, 4.7, 5.1)) * awake;
  const at = between(between(hung, beside(w.x, w.y, f, 16, 4), dip), beside(w.x, w.y, f, 9, 9.4), over);
  const aim = f + lerp(0.05, -1.25, over) - pour * 0.12;
  const long = lerp(0.5 + dip * 0.12, 0.3, over);
  const bowl = { x: at.x + Math.cos(aim) * 42 * long, y: at.y + Math.sin(aim) * 42 * long };
  const right = between(beside(w.x, w.y, f, 4, 9), at, take);
  atPot(p, "brewer", body.x, body.y, { face: f, lean: dip * 3.4 + pour * 0.8, twist: -dip * 0.24 + over * 0.12, look: dip * 0.05 - over * 0.32, crouch: dip * 0.2, left: jar, right, feet: body.feet }, () => {
    vial(jar, f - 0.5 - pour * 0.15);
    if (take <= 0.98 || over < 0.05) ladle(at, aim, long);
  });
  if (take > 0.98 && over >= 0.05) ladle(at, aim, long);
  if (pour <= 0) return;
  ctx.strokeStyle = brew;
  ctx.lineCap = "round";
  ctx.lineWidth = 1.7 * pour;
  const mouth = beside(jar.x, jar.y, f - 0.5, 5.6, 0);
  ctx.beginPath();
  ctx.moveTo(bowl.x, bowl.y);
  ctx.quadraticCurveTo(bowl.x + (mouth.x - bowl.x) * 0.7, bowl.y + (mouth.y - bowl.y) * 0.3, mouth.x, mouth.y);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.beginPath();
  ctx.arc(mouth.x, mouth.y, 1 + Math.sin(time * 30) * 0.3, 0, Math.PI * 2);
  ctx.fill();
}

/** Works a pestle round a mortar held against them, thumps it a few times, and tips it in. */
function grinding(p: Pen, at: Pt, pot: Pt, herb: string): void {
  const { ctx, time } = p;
  const t = time % 11;
  const face = Math.atan2(pot.y - at.y, pot.x - at.x);
  const tip = seg(t, 8.2, 8.9) * (1 - seg(t, 9.8, 10.6));
  const thump = t > 5.6 && t < 8 ? Math.max(0, Math.sin((t - 5.6) * 8)) : 0;
  const round = t < 5.6 ? 1 : 0;
  const a = time * 5.4;
  const body = weight(at.x, at.y, face, tip * 3.4 - thump * 0.8, Math.sin(a) * 0.6 * round, 3.2, 4.8);
  const bowl = beside(body.x, body.y, face, 9.6 + tip * 3.6, -1.8);
  const pestle = { x: bowl.x + Math.cos(a) * 2.4 * round, y: bowl.y + Math.sin(a) * 2.2 * round };
  const right = between(beside(pestle.x, pestle.y, face, -1.6 - thump * 2.4, 3.4), beside(body.x, body.y, face, 11.6, 4.4), tip);
  atPot(p, "brewer", body.x, body.y, { face, lean: tip * 3 + 0.4 - thump * 0.7, twist: Math.sin(a) * 0.06 * round - tip * 0.1, look: 0.05, left: beside(bowl.x, bowl.y, face, 0.6, -4.4), right, feet: body.feet }, () => {
    prop(ctx, `mortar|${herb}`, 14, 14, bowl.x, bowl.y, mortar(herb), HELD, 4);
    if (tip > 0.3) return;
    ctx.strokeStyle = "#7b7268";
    ctx.lineCap = "round";
    ctx.lineWidth = 2.6 + thump * 0.5;
    ctx.beginPath();
    ctx.moveTo(pestle.x, pestle.y);
    ctx.lineTo(right.x, right.y);
    ctx.stroke();
  });
  if (!p.nap?.k && (tip > 0.9 || (t > 8.8 && t < 9.7))) bits(ctx, beside(bowl.x, bowl.y, face, 8, 0), ((t - 8.7) / 0.5) % 1, hexRgb(herb), Math.floor(t * 2));
}

const mortar = (herb: string): Sculpt => (t) => {
  t.drum(7, 7, 5.6, 7, stone("#8b857b", 5), { bevel: 1.1, hole: 4 });
  t.ball(7, 7, 4, 4, 2, 2.4, plain(shade(herb, -0.3), 0, 0.5));
};

function hexRgb(c: string): string {
  if (c.startsWith("rgb")) return c.replace(/rgba?\(|\)/g, "").split(",").slice(0, 3).join(",");
  const n = parseInt(c.slice(1), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}
