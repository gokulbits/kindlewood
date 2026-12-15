// The homestead stations, seen from above: the farm field, the herb meadow, the camp kitchen and
// the brewery. Chunky shapes with bold outlines, and workers who walk to their next job rather
// than popping there.
import type { Atlas } from "./atlas";
import { shade } from "./atlas";
import type { Plot } from "../engine/farm";
import { cropDef } from "../engine/farm";
import type { Sprites } from "./sprites";

export interface Pen {
  ctx: CanvasRenderingContext2D;
  atlas: Atlas;
  time: number;
  /** when set, small repeated bits (plants, clumps) are drawn from cached pictures */
  sprites?: Sprites;
}

export const FIELD = { w: 150, h: 105 };
export const MEADOW = { w: 125, h: 92 };
export const HEARTH = { w: 100, h: 72 };
export const CAULDRON = { w: 105, h: 78 };

const INK = "rgba(28,18,10,0.9)";
const PLOT_W = 52;
const PLOT_H = 38;

const ease = (k: number) => k * k * (3 - 2 * k);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

function ink(ctx: CanvasRenderingContext2D, w = 2): void {
  ctx.lineWidth = w;
  ctx.strokeStyle = INK;
  ctx.stroke();
}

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

/**
 * Someone who works a spot for a while, then walks to the next one. Returns where they are,
 * which way they're heading, and how long they've been at the current job.
 */
function rounds(time: number, i: number, work: number, walk: number, spot: (k: number) => { x: number; y: number }) {
  const period = work + walk;
  const t = time + i * 2.3;
  const k = Math.floor(t / period);
  const into = t - k * period;
  const a = spot(k);
  if (into < work) return { x: a.x, y: a.y, walking: false, step: 0, work: into, dir: 0, k };
  const b = spot(k + 1);
  const u = ease((into - work) / walk);
  return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), walking: true, step: (into - work) * 9, work: 0, dir: Math.atan2(b.y - a.y, b.x - a.x), k };
}

/** Walk bob: a little squash and stretch with each step. */
const bob = (walking: boolean, step: number) => (walking ? 1 + Math.abs(Math.sin(step)) * 0.06 : 1);

// ---------- farm ----------

function fence(p: Pen, x: number, y: number, w: number, h: number): void {
  const { ctx } = p;
  // two rails
  for (const off of [-2.5, 2.5]) {
    ctx.beginPath();
    ctx.roundRect(x - w + off, y - h + off, w * 2 - off * 2, h * 2 - off * 2, 10);
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = off < 0 ? "#a0703f" : "#8a5c32";
    ctx.stroke();
  }
  const post = (px: number, py: number) => {
    ctx.fillStyle = "rgba(20,12,4,0.3)";
    ctx.beginPath();
    ctx.arc(px + 2, py + 3, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, py, 4.6, 0, Math.PI * 2);
    ctx.fillStyle = "#7a5230";
    ctx.fill();
    ink(ctx, 1.6);
    ctx.fillStyle = "#b8895a";
    ctx.beginPath();
    ctx.arc(px - 1, py - 1, 2.4, 0, Math.PI * 2);
    ctx.fill();
  };
  for (let i = 0; i <= 8; i++) {
    const fx = x - w + 8 + (i / 8) * (w * 2 - 16);
    post(fx, y - h);
    post(fx, y + h);
  }
  for (let i = 1; i < 5; i++) {
    const fy = y - h + (i / 5) * h * 2;
    post(x - w, fy);
    post(x + w, fy);
  }
}

/** One crop plant: a sprout, then a leafy rosette, then the crop itself swelling up and ripening. */
function plant(p: Pen, x: number, y: number, color: string, g: number, seed: number, ripePop: number): void {
  const { ctx } = p;
  const sway = Math.sin(p.time * 1.6 + seed) * 0.08;
  if (p.sprites) {
    // growth and the ripe bounce in steps, and a handful of leaf turns, keep the set small
    const gq = g >= 1 ? 1 : Math.min(0.95, Math.round(g * 20) / 20);
    const pop = Math.round(ripePop * 3) / 3;
    const turn = seed % 8;
    p.sprites.draw(ctx, `plant|${color}|${gq}|${turn}|${pop}`, 14, x, y, sway, (c) => paintPlant(c, color, gq, turn, pop));
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(sway);
  paintPlant(ctx, color, g, seed, ripePop);
  ctx.restore();
}

function paintPlant(ctx: CanvasRenderingContext2D, color: string, g: number, seed: number, ripePop: number): void {
  if (g < 0.2) {
    // two little seed leaves
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(s * 2.4, 0, 2.6, 1.5, s * 0.5, 0, Math.PI * 2);
      ctx.fillStyle = "#7cc45a";
      ctx.fill();
      ink(ctx, 0.9);
    }
    return;
  }
  const leaf = 3 + Math.min(1, g / 0.6) * 3.2;
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + seed;
    ctx.beginPath();
    ctx.ellipse(Math.cos(a) * leaf * 0.75, Math.sin(a) * leaf * 0.75, leaf, leaf * 0.5, a, 0, Math.PI * 2);
    ctx.fillStyle = k % 2 ? "#5aa83e" : "#6dbb4a";
    ctx.fill();
    ink(ctx, 1);
  }
  if (g >= 0.55) {
    const r = (1.8 + (Math.min(1, g) - 0.55) * 7) * (1 + ripePop * 0.25);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = g >= 1 ? color : shade(color, -0.3);
    ctx.fill();
    ink(ctx, 1.1);
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.beginPath();
    ctx.arc(-r * 0.35, -r * 0.35, r * 0.32, 0, Math.PI * 2);
    ctx.fill();
  }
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
  ground.addColorStop(0, "rgba(150,108,62,0.5)");
  ground.addColorStop(1, "rgba(120,84,46,0.5)");
  ctx.fillStyle = ground;
  ctx.beginPath();
  ctx.roundRect(x - w, y - h, w * 2, h * 2, 12);
  ctx.fill();
  for (let i = 0; i < n; i++) {
    const s = plotSpot(i, n, x, y);
    const plot = plots[i];
    // raised bed: dark outline, rich soil, a lit top edge
    ctx.fillStyle = "rgba(20,12,4,0.3)";
    ctx.beginPath();
    ctx.roundRect(s.x - PLOT_W / 2 + 3, s.y - PLOT_H / 2 + 4, PLOT_W, PLOT_H, 8);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(s.x - PLOT_W / 2, s.y - PLOT_H / 2, PLOT_W, PLOT_H, 8);
    const soil = ctx.createLinearGradient(s.x, s.y - PLOT_H / 2, s.x, s.y + PLOT_H / 2);
    soil.addColorStop(0, "#7d5431");
    soil.addColorStop(1, "#5c3c20");
    ctx.fillStyle = soil;
    ctx.fill();
    ink(ctx, 2.2);
    ctx.strokeStyle = "rgba(255,220,170,0.25)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(s.x - PLOT_W / 2 + 6, s.y - PLOT_H / 2 + 2.5);
    ctx.lineTo(s.x + PLOT_W / 2 - 6, s.y - PLOT_H / 2 + 2.5);
    ctx.stroke();
    // furrows: a dark groove with a lit ridge under it
    for (let f = -1; f <= 1; f++) {
      ctx.strokeStyle = "rgba(35,20,8,0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(s.x - PLOT_W / 2 + 6, s.y + f * 10);
      ctx.lineTo(s.x + PLOT_W / 2 - 6, s.y + f * 10);
      ctx.stroke();
      ctx.strokeStyle = "rgba(160,115,70,0.45)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(s.x - PLOT_W / 2 + 6, s.y + f * 10 + 2);
      ctx.lineTo(s.x + PLOT_W / 2 - 6, s.y + f * 10 + 2);
      ctx.stroke();
    }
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
      ink(ctx, 1.2);
      if (g > 0.02) {
        ctx.beginPath();
        ctx.roundRect(bx + 1, by + 1, 30 * g, 3, 1.5);
        ctx.fillStyle = "#9be06a";
        ctx.fill();
      }
    }
  }
  fence(p, x, y, w, h);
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
 * Farmhands work a plot for a while, chopping the soil between the rows with a hoe, then walk
 * over to another plot. The hoe goes up (shorter from above), then bites in with a puff of dirt.
 */
export function drawFarmhands(p: Pen, x: number, y: number, plots: Plot[], count: number, hoeColor: string): void {
  const { ctx, atlas } = p;
  const n = Math.max(4, plots.length);
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const spot = (k: number) => {
      const s = plotSpot((k * 3 + i * 5) % n, n, x, y);
      return { x: s.x + side * (PLOT_W / 2 + 9), y: s.y + ((i * 7) % 3 - 1) * 9 };
    };
    const w = rounds(p.time, i, 6.5, 1.8, spot);
    const face = w.walking ? w.dir : side < 0 ? 0 : Math.PI;
    atlas.draw(ctx, "softshadow", w.x + 3, w.y + 5, 0.36);
    if (!w.walking) {
      const u = (w.work / 1.05) % 1;
      // wind up slow, chop fast, a beat in the dirt
      const lift = u < 0.55 ? ease(u / 0.55) : u < 0.68 ? 1 - ease((u - 0.55) / 0.13) : 0;
      const reach = 8 + (1 - lift) * 9;
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.rotate(face);
      ctx.scale(1 - lift * 0.35, 1);
      ctx.beginPath();
      ctx.moveTo(4, 2);
      ctx.lineTo(4 + reach, 2);
      ctx.lineWidth = 4;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = "#a8743f";
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(4 + reach - 1, -3, 4, 10, 1.5);
      ctx.fillStyle = hoeColor;
      ctx.fill();
      ink(ctx, 1.2);
      ctx.restore();
      atlas.draw(ctx, "farmhand", w.x, w.y, 1, face);
      // dirt kicked up where the blade lands
      if (u > 0.66 && u < 0.95) {
        const k = (u - 0.66) / 0.29;
        const dx = w.x + Math.cos(face) * (reach + 8);
        const dy = w.y + Math.sin(face) * 2 + 2;
        ctx.fillStyle = `rgba(120,82,46,${0.8 * (1 - k)})`;
        for (let c = 0; c < 3; c++) {
          ctx.beginPath();
          ctx.arc(dx + (c - 1) * 4 * k, dy - k * 6 - c, Math.max(0.3, 2.2 - k), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else {
      // hoe carried over the shoulder
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.rotate(face - 0.6);
      ctx.beginPath();
      ctx.moveTo(-6, 4);
      ctx.lineTo(10, 4);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = "#a8743f";
      ctx.stroke();
      ctx.fillStyle = hoeColor;
      ctx.fillRect(9, 1, 3, 7);
      ctx.restore();
      atlas.draw(ctx, "farmhand", w.x, w.y, bob(true, w.step), face + Math.sin(w.step) * 0.08);
    }
  }
}

// ---------- meadow ----------

const CLUMPS = 7;

/** Fixed clump spots, golden-angle spread so they never line up. */
function clumpSpot(i: number, x: number, y: number): { x: number; y: number } {
  const a = i * 2.39996;
  const r = 22 + ((i * 37) % 70);
  return { x: x + Math.cos(a) * r * 1.05, y: y + Math.sin(a) * r * 0.72 };
}

export function drawMeadow(p: Pen, x: number, y: number, color: string, level: number): void {
  const { ctx } = p;
  // a soft lighter patch of long grass
  const g = ctx.createRadialGradient(x, y, 10, x, y, MEADOW.w);
  g.addColorStop(0, "rgba(170,220,110,0.5)");
  g.addColorStop(1, "rgba(170,220,110,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, MEADOW.w, MEADOW.h, 0, 0, Math.PI * 2);
  ctx.fill();
  const clumps = CLUMPS + Math.min(6, Math.floor(level / 15));
  for (let i = 0; i < clumps; i++) {
    const c = clumpSpot(i, x, y);
    const sway = Math.sin(p.time * 1.3 + i) * 0.1;
    dropShadow(ctx, c.x, c.y, 10, 7, 0.22);
    if (p.sprites) {
      p.sprites.draw(ctx, `clump|${color}|${i}`, 14, c.x, c.y, sway, (g) => paintClump(g, color, i));
      continue;
    }
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(sway);
    paintClump(ctx, color, i);
    ctx.restore();
  }
  dryingRack(p, x, y, color);
}

/** A herb clump at 0,0: a ring of leaves with the herb's berries in the middle. */
function paintClump(ctx: CanvasRenderingContext2D, color: string, i: number): void {
  {
    for (let k = 0; k < 6; k++) {
      const b = (k / 6) * Math.PI * 2 + i;
      ctx.beginPath();
      ctx.ellipse(Math.cos(b) * 5.5, Math.sin(b) * 4.5, 6.5, 3, b, 0, Math.PI * 2);
      ctx.fillStyle = k % 2 ? "#4f9a3c" : "#62b04a";
      ctx.fill();
      ink(ctx, 1.1);
    }
    for (let k = 0; k < 4; k++) {
      const b = (k / 4) * Math.PI * 2 + i * 0.7;
      ctx.beginPath();
      ctx.arc(Math.cos(b) * 4, Math.sin(b) * 3, 2.6, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ink(ctx, 0.9);
    }
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.beginPath();
    ctx.arc(-1.5, -1.5, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function dryingRack(p: Pen, x: number, y: number, color: string): void {
  const { ctx } = p;
  // drying rack with bundles swinging a little
  const rx = x + MEADOW.w * 0.62;
  const ry = y - MEADOW.h * 0.55;
  dropShadow(ctx, rx, ry + 6, 30, 6, 0.2);
  ctx.beginPath();
  ctx.moveTo(rx - 28, ry);
  ctx.lineTo(rx + 28, ry);
  ctx.lineWidth = 5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#8a5c32";
  ctx.stroke();
  for (const dx of [-28, 28]) {
    ctx.beginPath();
    ctx.arc(rx + dx, ry, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = "#6b4426";
    ctx.fill();
    ink(ctx, 1.2);
  }
  for (let k = 0; k < 4; k++) {
    const swing = Math.sin(p.time * 1.7 + k) * 0.12;
    ctx.save();
    ctx.translate(rx - 18 + k * 12, ry + 1);
    ctx.rotate(swing);
    ctx.beginPath();
    ctx.ellipse(0, 6, 3.8, 6.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = shade(color, -0.25 + k * 0.08);
    ctx.fill();
    ink(ctx, 1);
    ctx.fillStyle = "#c9a26e";
    ctx.fillRect(-2.5, 0, 5, 2);
    ctx.restore();
  }
}

/**
 * Herbalists go clump to clump: crouch, snip a few stems with a sickle, drop them in the basket
 * on their arm, then stand and walk to the next.
 */
export function drawHerbalists(p: Pen, x: number, y: number, count: number, sickle: string, color: string): void {
  const { ctx, atlas } = p;
  for (let i = 0; i < count; i++) {
    const clumpOf = (k: number) => clumpSpot((k * 3 + i * 4) % CLUMPS, x, y);
    const spot = (k: number) => {
      const c = clumpOf(k);
      // kneel just off the clump, on the side toward the middle
      const a = Math.atan2(y - c.y, x - c.x);
      return { x: c.x + Math.cos(a) * 15, y: c.y + Math.sin(a) * 12 };
    };
    const w = rounds(p.time, i, 5, 2.2, spot);
    const target = clumpOf(w.k);
    const face = w.walking ? w.dir : Math.atan2(target.y - w.y, target.x - w.x);
    atlas.draw(ctx, "softshadow", w.x + 3, w.y + 5, 0.34);
    // basket on the far arm
    const bx = w.x - Math.sin(face) * 9;
    const by = w.y + Math.cos(face) * 9;
    ctx.beginPath();
    ctx.arc(bx, by, 5, 0, Math.PI * 2);
    ctx.fillStyle = "#c08a4a";
    ctx.fill();
    ink(ctx, 1.3);
    ctx.beginPath();
    ctx.arc(bx, by, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    if (!w.walking) {
      // short sweeps across the stems, then a pause to drop them in the basket
      const u = (w.work / 1.25) % 1;
      const sweep = u < 0.6 ? Math.sin((u / 0.6) * Math.PI * 2) * 0.7 : 0.9;
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.rotate(face + sweep * 0.6);
      ctx.beginPath();
      ctx.moveTo(5, 3);
      ctx.lineTo(11, 3);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = "#8a5c32";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(14, 3, 4.2, -Math.PI * 0.9, Math.PI * 0.2);
      ctx.lineWidth = 3.4;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = sickle;
      ctx.stroke();
      ctx.restore();
      // crouched: a touch smaller, leaning in
      atlas.draw(ctx, "herbalist", w.x + Math.cos(face) * 1.5, w.y + Math.sin(face) * 1.5, 0.92, face);
      // a sprig flying to the basket after each pass
      if (u > 0.6 && u < 0.9) {
        const k = (u - 0.6) / 0.3;
        const sx = lerp(w.x + Math.cos(face) * 14, bx, k);
        const sy = lerp(w.y + Math.sin(face) * 14, by, k) - Math.sin(k * Math.PI) * 8;
        ctx.beginPath();
        ctx.ellipse(sx, sy, 3, 1.6, k * 4, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ink(ctx, 0.8);
      }
    } else {
      atlas.draw(ctx, "herbalist", w.x, w.y, bob(true, w.step), face + Math.sin(w.step) * 0.08);
    }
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
  const { ctx } = p;
  ctx.fillStyle = "rgba(30,20,12,0.55)";
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.85, 0, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const sx = x + Math.cos(a) * r;
    const sy = y + Math.sin(a) * r * 0.85;
    dropShadow(ctx, sx, sy, 7, 5.5, 0.25);
    ctx.beginPath();
    ctx.ellipse(sx, sy, 7.5, 6, a, 0, Math.PI * 2);
    ctx.fillStyle = shade("#9a948c", ((i * 7) % 5) * 0.05 - 0.1);
    ctx.fill();
    ink(ctx, 1.6);
    ctx.fillStyle = "rgba(255,255,255,0.3)";
    ctx.beginPath();
    ctx.ellipse(sx - 2, sy - 2, 3, 2, a, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A pot seen from above: thick rim, bubbling surface in the brew's colour. Bubbles swell and pop. */
function pot(p: Pen, x: number, y: number, r: number, color: string): void {
  const { ctx, time } = p;
  dropShadow(ctx, x, y, r, r, 0.35);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = "#3a3430";
  ctx.fill();
  ink(ctx, 2.4);
  ctx.beginPath();
  ctx.arc(x, y, r - 2.5, -Math.PI * 0.95, -Math.PI * 0.35);
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = 2;
  ctx.stroke();
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r * 0.8);
  g.addColorStop(0, shade(color, 0.35));
  g.addColorStop(1, shade(color, -0.3));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.78, 0, Math.PI * 2);
  ctx.fill();
  ink(ctx, 1.2);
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
      ctx.fillStyle = shade(color, 0.25);
      ctx.fill();
      ctx.strokeStyle = "rgba(20,12,4,0.5)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.beginPath();
      ctx.arc(bx - br * 0.35, by - br * 0.35, br * 0.3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // pop: a ring that spreads and fades
      const k = (u - 0.8) / 0.2;
      ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - k)})`;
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
    ctx.fillStyle = `rgba(${rgb},${0.28 * Math.sin(u * Math.PI)})`;
    ctx.beginPath();
    ctx.arc(x + Math.sin(time * 0.9 + i * 2) * 6 + u * 10, y - u * height, 6 + u * 12, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Kitchen: a fire pit with a stew pot, a spit, and a prep table with a chopping board. */
export function drawHearth(p: Pen, x: number, y: number, stew: string, spit: boolean, veg: string[]): void {
  const { ctx, time } = p;
  const fx = x - 30;
  stoneRing(p, fx, y, 32);
  fire(p, fx, y, 1);
  pot(p, fx, y, 17, stew);
  if (spit) {
    // a spit over the coals with something turning on it
    for (const dx of [-38, 38]) {
      ctx.beginPath();
      ctx.arc(fx + dx, y + 22, 3, 0, Math.PI * 2);
      ctx.fillStyle = "#4a3320";
      ctx.fill();
      ink(ctx, 1.2);
    }
    ctx.beginPath();
    ctx.moveTo(fx - 38, y + 22);
    ctx.lineTo(fx + 38, y + 22);
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = "#6b4a2b";
    ctx.stroke();
    const turn = Math.sin(time * 1.5);
    ctx.beginPath();
    ctx.ellipse(fx + 14, y + 22, 9, 5 + turn * 1.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = shade("#b8652e", turn * 0.12);
    ctx.fill();
    ink(ctx, 1.4);
  }
  steam(p, fx, y - 6, "245,240,235", 4, 44);
  // prep table
  const tx = x + 52;
  ctx.fillStyle = "rgba(20,12,4,0.3)";
  ctx.beginPath();
  ctx.roundRect(tx - 22, y - 30, 50, 66, 5);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(tx - 25, y - 34, 50, 66, 5);
  ctx.fillStyle = "#9a6a3e";
  ctx.fill();
  ink(ctx, 2.2);
  ctx.strokeStyle = "rgba(60,36,16,0.45)";
  ctx.lineWidth = 1;
  for (const dy of [-12, 10]) {
    ctx.beginPath();
    ctx.moveTo(tx - 23, y + dy);
    ctx.lineTo(tx + 23, y + dy);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(255,230,190,0.25)";
  ctx.fillRect(tx - 22, y - 32, 44, 3);
  // chopping board with today's ingredients
  ctx.beginPath();
  ctx.roundRect(tx - 14, y - 12, 28, 20, 4);
  ctx.fillStyle = "#d8b47e";
  ctx.fill();
  ink(ctx, 1.4);
  veg.slice(0, 3).forEach((c, i) => {
    ctx.beginPath();
    ctx.arc(tx - 7 + i * 7, y + 18 + (i % 2) * 4, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = c;
    ctx.fill();
    ink(ctx, 1);
  });
  // diced bits on the board
  ctx.fillStyle = veg[0] ?? "#e08a3a";
  for (let i = 0; i < 5; i++) ctx.fillRect(tx - 9 + (i % 3) * 5, y - 7 + Math.floor(i / 3) * 6, 3, 3);
}

/**
 * Someone fetching from one spot and tossing it in at another: carries the item out, flicks it
 * into the pot in a little arc, walks back empty-handed.
 */
function fetcher(p: Pen, sprite: string, i: number, from: { x: number; y: number }, to: { x: number; y: number }, pot: { x: number; y: number }, item: string): void {
  const { ctx, atlas } = p;
  const w = rounds(p.time, i, 1.4, 2.6, (k) => (k % 2 ? to : from));
  const loaded = w.k % 2 === 0;
  const at = w.k % 2 === 1;
  const face = w.walking ? w.dir : at ? Math.atan2(pot.y - w.y, pot.x - w.x) : Math.atan2(from.y - to.y, from.x - to.x);
  atlas.draw(ctx, "softshadow", w.x + 3, w.y + 5, 0.36);
  atlas.draw(ctx, sprite, w.x, w.y, bob(w.walking, w.step), face + (w.walking ? Math.sin(w.step) * 0.08 : 0));
  const blob = (bx: number, by: number) => {
    ctx.beginPath();
    ctx.arc(bx, by, 3.4, 0, Math.PI * 2);
    ctx.fillStyle = item;
    ctx.fill();
    ink(ctx, 1);
  };
  if (loaded) blob(w.x + Math.cos(face) * 9, w.y + Math.sin(face) * 9);
  else if (at && w.work < 0.6) {
    // the toss
    const k = w.work / 0.6;
    const sx = w.x + Math.cos(face) * 9;
    const sy = w.y + Math.sin(face) * 9;
    blob(lerp(sx, pot.x, k), lerp(sy, pot.y, k) - Math.sin(k * Math.PI) * 14);
  }
}

/** Cooks: one stirs the pot, one chops at the board, one turns the spit, the rest bring food over. */
export function drawCooks(p: Pen, x: number, y: number, count: number, knife: string, veg: string[], spit: boolean): void {
  const { ctx, atlas, time } = p;
  const fx = x - 30;
  const tx = x + 52;
  for (let i = 0; i < count; i++) {
    if (i === 1) {
      // chopping: quick taps of the knife on the board, then a pause to scrape it aside
      const wx = tx;
      const wy = y - 48;
      const face = Math.PI / 2;
      const u = (time / 0.32) % 4;
      const down = u < 3 ? Math.abs(Math.sin((u % 1) * Math.PI)) : 0;
      atlas.draw(ctx, "softshadow", wx + 3, wy + 5, 0.36);
      ctx.save();
      ctx.translate(wx + 3, wy + 8);
      ctx.rotate(face);
      ctx.scale(0.65 + (1 - down) * 0.35, 1);
      ctx.beginPath();
      ctx.roundRect(8, -1, 13, 4, 1.5);
      ctx.fillStyle = knife;
      ctx.fill();
      ink(ctx, 1);
      ctx.fillStyle = "#5a3b22";
      ctx.fillRect(3, -0.5, 6, 3);
      ctx.restore();
      atlas.draw(ctx, "cook", wx, wy + down * 1.2, 1, face);
      continue;
    }
    if (i === 2 && spit) {
      // turning the spit by its crank
      const wx = fx - 52;
      const wy = y + 22;
      const a = time * 1.5;
      const hx = fx - 42 + Math.cos(a) * 3;
      const hy = y + 22 + Math.sin(a) * 3;
      atlas.draw(ctx, "softshadow", wx + 3, wy + 5, 0.36);
      ctx.beginPath();
      ctx.moveTo(fx - 38, y + 22);
      ctx.lineTo(hx, hy);
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#4a3320";
      ctx.stroke();
      atlas.draw(ctx, "cook", wx + Math.cos(a) * 0.8, wy, 1, 0);
      continue;
    }
    if (i >= 2) {
      fetcher(p, "cook", i, { x: tx - 6, y: y + 52 }, { x: fx + 24, y: y + 40 }, { x: fx, y }, veg[i % Math.max(1, veg.length)] ?? "#e08a3a");
      continue;
    }
    // stirring: the ladle goes round the pot and the cook sways with it
    const a = 3.6;
    const st = time * 2.2;
    const lean = Math.cos(st - a) * 2.5;
    const wx = fx + Math.cos(a) * (52 - lean);
    const wy = y + Math.sin(a) * (46 - lean);
    const face = a + Math.PI;
    const lx = fx + Math.cos(st) * 8;
    const ly = y + Math.sin(st) * 8;
    atlas.draw(ctx, "softshadow", wx + 3, wy + 5, 0.36);
    ctx.beginPath();
    ctx.moveTo(wx + Math.cos(face) * 8, wy + Math.sin(face) * 8);
    ctx.lineTo(lx, ly);
    ctx.lineWidth = 3.6;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#a8743f";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(lx, ly, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = "#6e6862";
    ctx.fill();
    ink(ctx, 1);
    atlas.draw(ctx, "cook", wx, wy, 1, face + Math.sin(st - a) * 0.12);
  }
}

/** Brewery: a big cauldron over a fire, coloured steam, and a shelf of bottles that fills as it grows. */
export function drawCauldron(p: Pen, x: number, y: number, brew: string, bottles: number): void {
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
  pot(p, x, y, 32, brew);
  steam(p, x, y - 8, hexRgb(brew), 5, 58);
  // a sack of herbs waiting to go in
  const kx = x - 86;
  const ky = y + 34;
  dropShadow(ctx, kx, ky, 13, 11, 0.3);
  ctx.beginPath();
  ctx.ellipse(kx, ky, 13, 11, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#b89464";
  ctx.fill();
  ink(ctx, 2);
  ctx.beginPath();
  ctx.ellipse(kx, ky, 7.5, 6, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#4f9a3c";
  ctx.fill();
  ink(ctx, 1.2);
  ctx.fillStyle = "#6dbb4a";
  for (const [dx, dy] of [[-3, -2], [3, 1], [0, 3]]) {
    ctx.beginPath();
    ctx.arc(kx + dx, ky + dy, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  // bottle shelf
  const sx = x + 80;
  const sy = y - 30;
  ctx.fillStyle = "rgba(20,12,4,0.3)";
  ctx.beginPath();
  ctx.roundRect(sx - 8 + 3, sy - 34 + 4, 16, 70, 4);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(sx - 8, sy - 34, 16, 70, 4);
  ctx.fillStyle = "#7a5230";
  ctx.fill();
  ink(ctx, 2);
  const n = Math.max(2, Math.min(10, bottles));
  for (let i = 0; i < n; i++) {
    const by = sy - 27 + i * 6.6;
    ctx.beginPath();
    ctx.arc(sx, by, 3.4, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 ? shade(brew, 0.2) : shade(brew, -0.15);
    ctx.fill();
    ink(ctx, 1);
    ctx.fillStyle = "#c9a26e";
    ctx.fillRect(sx - 1, by - 1, 2, 2);
  }
}

/**
 * Brewers: one works a long paddle round the cauldron, leaning into it; one carries finished
 * bottles over to the shelf; the rest fetch herbs from the sack and toss them in.
 */
export function drawBrewers(p: Pen, x: number, y: number, count: number, paddle: string, brew: string, herb: string): void {
  const { ctx, atlas, time } = p;
  for (let i = 0; i < count; i++) {
    if (i === 1) {
      const from = { x: x + 34, y: y + 50 };
      const to = { x: x + 62, y: y - 2 };
      const w = rounds(time, 0, 2.2, 2.4, (k) => (k % 2 ? to : from));
      // loaded on the way out to the shelf, empty-handed coming back
      const carrying = w.k % 2 === 0;
      const face = w.walking ? w.dir : w.k % 2 ? Math.atan2(y - 30 - w.y, x + 80 - w.x) : Math.atan2(y - w.y, x - w.x);
      atlas.draw(ctx, "softshadow", w.x + 3, w.y + 5, 0.36);
      atlas.draw(ctx, "brewer", w.x, w.y, bob(w.walking, w.step), face + (w.walking ? Math.sin(w.step) * 0.08 : 0));
      if (carrying) {
        ctx.beginPath();
        ctx.arc(w.x + Math.cos(face) * 9, w.y + Math.sin(face) * 9, 3.4, 0, Math.PI * 2);
        ctx.fillStyle = shade(brew, 0.1);
        ctx.fill();
        ink(ctx, 1);
      }
      continue;
    }
    if (i >= 2) {
      const side = i % 2 ? -1 : 1;
      fetcher(p, "brewer", i, { x: x - 64, y: y + 44 + side * 6 }, { x: x - 44, y: y + side * 30 }, { x, y }, herb);
      continue;
    }
    const a = 3.9;
    const st = time * 1.4;
    const lean = Math.cos(st - a) * 3;
    const wx = x + Math.cos(a) * (62 - lean);
    const wy = y + Math.sin(a) * (54 - lean);
    const face = a + Math.PI;
    const lx = x + Math.cos(st) * 16;
    const ly = y + Math.sin(st) * 16;
    atlas.draw(ctx, "softshadow", wx + 3, wy + 5, 0.36);
    ctx.beginPath();
    ctx.moveTo(wx + Math.cos(face) * 8, wy + Math.sin(face) * 8);
    ctx.lineTo(lx, ly);
    ctx.lineWidth = 5;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = paddle;
    ctx.stroke();
    // the paddle blade working the surface
    ctx.beginPath();
    ctx.ellipse(lx, ly, 5, 2.8, st, 0, Math.PI * 2);
    ctx.fillStyle = shade(paddle, -0.1);
    ctx.fill();
    ink(ctx, 1);
    atlas.draw(ctx, "brewer", wx, wy, 1, face + Math.sin(st - a) * 0.14);
  }
}

function hexRgb(c: string): string {
  if (c.startsWith("rgb")) return c.replace(/rgba?\(|\)/g, "").split(",").slice(0, 3).join(",");
  const n = parseInt(c.slice(1), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}
