// The homestead stations, seen from above: the farm field, the herb meadow, the camp kitchen and
// the brewery. The things in them are sculpted in props.ts; the people move as in body.ts.
import type { Atlas } from "./atlas";
import { shade } from "./paint";
import type { Plot } from "../engine/farm";
import { cropDef } from "../engine/farm";
import { between, beside, drawBody, labour, onTour, overheadBlow, tour, walking } from "./body";
import type { Pt } from "./body";
import { basket, bed, bottle, bottleRack, bundle, crossbar, fence, hoe, knife, morsel, paddle, pot, potRing, prepTable, prop, rosette, sack, sickle, vapour } from "./props";
import { fbm, plain } from "./relief";
import type { Skin } from "./relief";

export interface Pen {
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

/**
 * Farmhands work along the edge of a bed with a hoe, both hands on it, then shoulder it and walk
 * round by the lanes to another.
 */
export function drawFarmhands(p: Pen, x: number, y: number, plots: Plot[], count: number, hoeColor: string): void {
  const { ctx, atlas } = p;
  const n = Math.max(4, plots.length);
  const blade = hoe(hoeColor);
  const drawHoe = () => prop(ctx, `hoe|${hoeColor}`, 30, 12, 14, 0, blade, HELD, 4);
  for (let i = 0; i < count; i++) {
    // everyone on the same round, spread out along it, so they don't end up in a heap
    const round = tour(`farm|${x},${y}|${n}`, () => ({
      stops: Array.from({ length: n }, (_, k) => {
        const at = (k * (n % 3 ? 3 : 5)) % n;
        const s = plotSpot(at, n, x, y);
        const side = k % 2 ? 1 : -1;
        return { x: s.x + side * (PLOT_W / 2 + 7), y: s.y + ((k * 7) % 3 - 1) * 9, face: side < 0 ? 0 : Math.PI, work: 8 };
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
    const w = onTour(round, p.time + (i / count) * round.total);
    if (w.walking) {
      const s = walking(w.x, w.y, w.face, w.phase, w.ease, "right");
      const grip = s.right!;
      drawBody(ctx, atlas, "farmhand", s.x, s.y, s, () => {
        // over the shoulder, blade behind
        ctx.save();
        ctx.translate(grip.x, grip.y);
        ctx.rotate(w.face + Math.PI + 0.16);
        ctx.scale(0.86, 1);
        drawHoe();
        ctx.restore();
      });
      continue;
    }
    const { u, rest } = labour(p.time, i, 1.5);
    const mark = beside(w.x, w.y, w.face, 28 - (u > 0.64 ? Math.sin(Math.min(1, (u - 0.64) / 0.3) * Math.PI) * 4 : 0), 0.5);
    overheadBlow(ctx, atlas, "farmhand", { x: w.x, y: w.y, face: w.face, u, rest: Math.max(rest, 1 - w.settled), at: mark, tool: drawHoe, grip: 9.5 });
    // dirt kicked up where the blade lands
    if (rest === 0 && w.settled > 0.9 && u > 0.62 && u < 0.92) {
      const k = (u - 0.62) / 0.3;
      ctx.fillStyle = `rgba(74,50,30,${0.85 * (1 - k)})`;
      for (let c = 0; c < 5; c++) {
        const a = c * 1.9 + i;
        ctx.beginPath();
        ctx.arc(mark.x + Math.cos(a) * 7 * k, mark.y + Math.sin(a) * 4 * k - Math.sin(k * Math.PI) * 5, 1.5 - k * 0.7 - (c % 2) * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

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
    const basketAt = beside(w.x, w.y, w.face, lerp(9, 5, down), lerp(6, -14, down));
    if (down > 0.5) cane(basketAt);
    // reach in and gather, draw the blade through, carry the stems across
    const u = (w.work / 2.3) % 1;
    const plantAt = beside(w.x, w.y, w.face, 12, -1.5);
    const rest = beside(w.x, w.y, w.face, 8, 5);
    const cut = u < 0.35 ? 0 : u < 0.55 ? (u - 0.35) / 0.2 : u < 0.7 ? 1 - (u - 0.55) / 0.15 : 0;
    const bladeAt = between(rest, beside(w.x, w.y, w.face, 11.5, 0.5), cut);
    const away = u < 0.55 ? 0 : u < 0.75 ? (u - 0.55) / 0.2 : u < 0.82 ? 1 : 1 - (u - 0.82) / 0.18;
    const gather = u < 0.55 ? Math.sin(Math.min(1, u / 0.3) * 1.57) : 1;
    const e = away * away * (3 - 2 * away);
    const left = between(between(beside(w.x, w.y, w.face, 7, -5), plantAt, gather), basketAt, e);
    const sway = Math.sin(u * Math.PI * 2) * 0.08;
    const face = w.face;
    drawBody(ctx, atlas, "herbalist", w.x, w.y, { face, crouch: down, twist: (sway - e * 0.4) * down, look: -e * 0.5, left: between(beside(w.x, w.y, face, 4, -9), left, down), right: bladeAt, lean: 1.5 * down }, () => {
      ctx.save();
      ctx.translate(bladeAt.x, bladeAt.y);
      ctx.rotate(face - 0.35 - cut * 0.9);
      prop(ctx, `sickle|${blade}`, 20, 14, 7, 0, sickle(blade), HELD, 4);
      ctx.restore();
      if (u > 0.5 && u < 0.78 && down > 0.9) prop(ctx, `sprig|${color}`, 10, 18, left.x, left.y, bundle(color, 9), HELD, 4);
    });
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
export function drawHearth(p: Pen, x: number, y: number, stew: string, spit: boolean, veg: string[]): void {
  const { ctx, time } = p;
  const fx = x - 30;
  stoneRing(p, fx, y, 32);
  fire(p, fx, y, 1);
  kettle(p, fx, y, 17, stew);
  if (spit) {
    // a spit over the coals with a roast turning on it
    dropShadow(ctx, fx, y + 26, 40, 4, 0.22);
    prop(ctx, "crossbar76", 90, 14, fx, y + 22, crossbar(76));
    const turn = Math.sin(time * 1.5);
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

/**
 * Someone fetching from one spot and tossing it in at another: picks the item up in both hands,
 * carries it over, flicks it into the pot, walks back empty-handed.
 */
function fetcher(p: Pen, who: string, i: number, from: Pt, to: Pt, into: Pt, item: string): void {
  const { ctx, atlas } = p;
  const round = tour(`${who}|fetch|${i}|${from.x},${from.y}`, () => ({
    stops: [
      { ...from, face: Math.atan2(from.y - to.y, from.x - to.x), work: 2.2 },
      { ...to, face: Math.atan2(into.y - to.y, into.x - to.x), work: 1.8 },
    ],
  }));
  const w = onTour(round, p.time + i * 2.7);
  const blob = (at: Pt) => prop(ctx, `morsel|${item}`, 10, 10, at.x, at.y, morsel(item), HELD, 4);
  if (w.walking) {
    const loaded = w.k === 0;
    const s = walking(w.x, w.y, w.face, w.phase, w.ease, loaded ? "both" : undefined);
    drawBody(ctx, atlas, who, s.x, s.y, s, loaded ? () => blob(beside(s.x, s.y, w.face, 10, 0)) : undefined);
    return;
  }
  if (w.k === 0) {
    // bend down, take hold, straighten up
    const bend = Math.sin(Math.min(1, w.work / 2) * Math.PI);
    const hands = beside(w.x, w.y, w.face, 8 + bend * 5, 0);
    drawBody(ctx, atlas, who, w.x, w.y, { face: w.face, crouch: bend, left: beside(hands.x, hands.y, w.face, 0, -3), right: beside(hands.x, hands.y, w.face, 0, 3) }, w.work > 1 ? () => blob(hands) : undefined);
    return;
  }
  // swing back, then throw: it leaves the hands at 0.7s
  const u = w.work;
  const cast = u < 0.45 ? -Math.sin((u / 0.45) * 1.57) : u < 0.7 ? lerp(-1, 1, (u - 0.45) / 0.25) : Math.max(0, 1 - (u - 0.7) / 0.6);
  const hands = beside(w.x, w.y, w.face, 9 + cast * 3.4, 0);
  drawBody(ctx, atlas, who, w.x, w.y, { face: w.face, lean: cast * 1.8, left: beside(hands.x, hands.y, w.face, 0, -3.2), right: beside(hands.x, hands.y, w.face, 0, 3.2) }, u < 0.7 ? () => blob(hands) : undefined);
  if (u >= 0.7 && u < 1.25) {
    const k = (u - 0.7) / 0.55;
    const at = beside(w.x, w.y, w.face, 12.4, 0);
    blob({ x: lerp(at.x, into.x, k), y: lerp(at.y, into.y, k) - Math.sin(k * Math.PI) * 13 });
  }
}

/** Someone working a long pole round a pot with both hands, the whole body following it. */
function stirrer(p: Pen, who: string, around: Pt, a: number, out: number, r: number, speed: number, blade: number, color: string): void {
  const { ctx, atlas } = p;
  // not a machine: the pace drifts
  const st = p.time * speed + Math.sin(p.time * 0.7) * 0.35;
  const end = { x: around.x + Math.cos(st) * r, y: around.y + Math.sin(st) * r * 0.94 };
  const x = around.x + Math.cos(a) * out;
  const y = around.y + Math.sin(a) * out * 0.92;
  const face = Math.atan2(around.y - y, around.x - x);
  // how far the pole has been pushed away, and to which side
  const push = Math.cos(st - a - Math.PI);
  const side = -Math.sin(st - a - Math.PI);
  const top = beside(x, y, face, 7 + push * 2.6, 2 - side * 3);
  const aim = Math.atan2(end.y - top.y, end.x - top.x);
  const len = Math.hypot(end.x - top.x, end.y - top.y);
  const natural = 44;
  drawBody(ctx, atlas, who, x, y, {
    face, lean: push * 2.2, twist: -side * 0.22, look: side * -0.12, feet: { left: { x: 3.4, y: -5 }, right: { x: -3.4, y: 5 } },
    right: top, left: { x: top.x + Math.cos(aim) * 7, y: top.y + Math.sin(aim) * 7 },
  }, () => {
    ctx.save();
    ctx.translate(top.x, top.y);
    ctx.rotate(aim);
    ctx.scale((len + 5) / (natural + 4), 1);
    prop(ctx, `paddle|${blade}|${color}`, 50, 14, 21, 0, paddle(blade, color), HELD, 4);
    ctx.restore();
  });
}

/** Cooks: one stirs the pot, one chops at the board, one turns the spit, the rest bring food over. */
export function drawCooks(p: Pen, x: number, y: number, count: number, blade: string, veg: string[], spit: boolean): void {
  const { ctx, atlas, time } = p;
  const fx = x - 30;
  const tx = x + 52;
  for (let i = 0; i < count; i++) {
    if (i === 0) {
      stirrer(p, "cook", { x: fx, y }, 3.6, 46, 8, 1.9, 4, "#8a6238");
    } else if (i === 1) {
      // chopping: a run of quick cuts working along the board, then scraping it aside
      const wx = tx;
      const wy = y - 48;
      const face = Math.PI / 2;
      const cycle = (time / 2.9) % 1;
      const cutting = cycle < 0.72;
      const run = cycle / 0.72;
      const chop = cutting ? Math.abs(Math.sin(run * Math.PI * 7)) : 0;
      const scrape = cutting ? 0 : Math.sin(((cycle - 0.72) / 0.28) * Math.PI);
      const drift = cutting ? 4 - run * 8 : -4 + ((cycle - 0.72) / 0.28) * 8;
      const right = beside(wx, wy, face, 9.5, 2 - drift * 0.5 + scrape * 3);
      const left = beside(wx, wy, face, 12, -3.5 - drift * 0.5 + scrape * 2);
      drawBody(ctx, atlas, "cook", wx, wy, { face, lean: 1.4 + chop * 0.3, twist: -0.12 + scrape * 0.16, look: 0.05 - drift * 0.02, right, left }, () => {
        ctx.save();
        ctx.translate(right.x, right.y);
        ctx.rotate(face - 0.25 - scrape * 0.5);
        // the tip stays down and the heel lifts
        ctx.scale(1 - chop * 0.22, 1);
        prop(ctx, `knife|${blade}`, 18, 6, 6, 0, knife(blade), HELD, 5);
        ctx.restore();
      });
    } else if (i === 2 && spit) {
      // turning the spit by its crank
      const wx = fx - 53;
      const wy = y + 18;
      const a = time * 1.5;
      const hand = { x: fx - 43 + Math.cos(a) * 3, y: y + 22 + Math.sin(a) * 3 };
      ctx.beginPath();
      ctx.moveTo(fx - 38, y + 22);
      ctx.lineTo(hand.x, hand.y);
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = "#3d3a38";
      ctx.stroke();
      const face = 0.1 + Math.sin(time * 0.4) * 0.05;
      drawBody(ctx, atlas, "cook", wx, wy, { face, lean: Math.cos(a) * 0.9, twist: -0.1 - Math.cos(a) * 0.07, right: hand, look: Math.sin(time * 0.37) * 0.25 });
    } else fetcher(p, "cook", i, { x: tx - 6 + (i - 3) * 14, y: y + 52 }, { x: fx + 28 - (i - 3) * 16, y: y + 42 }, { x: fx, y }, veg[i % Math.max(1, veg.length)] ?? "#e08a3a");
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
 * Brewers: one works a long paddle round the cauldron, leaning into it; one carries finished
 * bottles over to the shelf; the rest fetch herbs from the sack and toss them in.
 */
export function drawBrewers(p: Pen, x: number, y: number, count: number, pole: string, brew: string, herb: string): void {
  const { ctx, atlas, time } = p;
  for (let i = 0; i < count; i++) {
    if (i === 0) stirrer(p, "brewer", { x, y }, 3.9, 60, 16, 1.25, 6, pole);
    else if (i === 1) {
      const round = tour(`brew|shelf|${x},${y}`, () => ({
        stops: [
          { x: x + 34, y: y + 52, face: Math.atan2(-52, -34), work: 2.6 },
          { x: x + 62, y: y - 14, face: -0.3, work: 1.7 },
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
      if (w.walking) {
        const loaded = w.k === 0;
        const s = walking(w.x, w.y, w.face, w.phase, w.ease, loaded ? "both" : undefined);
        drawBody(ctx, atlas, "brewer", s.x, s.y, s, loaded ? () => vial(beside(s.x, s.y, w.face, 9.5, 0), w.face + 1.3) : undefined);
        continue;
      }
      // filling one from the cauldron, or setting it on the shelf
      const reach = Math.sin(Math.min(1, w.work / (w.k ? 1.6 : 2.4)) * Math.PI);
      const left = beside(w.x, w.y, w.face, 7.5 + reach * 5, -2.5);
      const right = beside(w.x, w.y, w.face, 7.5 + reach * 5, 3);
      const holding = w.k === 0 ? w.work > 0.3 : w.work < 0.85;
      drawBody(ctx, atlas, "brewer", w.x, w.y, { face: w.face, lean: reach * 2.4, left, right }, holding ? () => vial(between(left, right, 0.5), w.face + 1.3 * (1 - reach)) : undefined);
    } else {
      // round the near side, clear of whoever's stirring at the top left
      const a = 2.52 + (i % 2) * 0.42;
      const out = 60 + Math.floor((i - 2) / 2) * 19;
      fetcher(p, "brewer", i, { x: x - 66 - (i % 2) * 38, y: y + 40 - (i % 2) * 20 + Math.floor((i - 2) / 2) * 16 }, { x: x + Math.cos(a) * out, y: y + Math.sin(a) * out }, { x, y }, herb);
    }
  }
}

function hexRgb(c: string): string {
  if (c.startsWith("rgb")) return c.replace(/rgba?\(|\)/g, "").split(",").slice(0, 3).join(",");
  const n = parseInt(c.slice(1), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}
