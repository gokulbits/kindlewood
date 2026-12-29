// Great works and seal-shop decorations, drawn straight onto the map. Works grow with each
// stage: stage 0 is a roped-off plot with a sign, the last stage is the finished landmark.
import { shade } from "./paint";
import { greenhouse, hall, lampCap, lanternPost, lighthouse as tower, plannedPlot, prop, statue, vapour, watchtower as lookout } from "./props";
import type { Work } from "./props";

type Ctx = CanvasRenderingContext2D;

function ellipse(ctx: Ctx, x: number, y: number, rx: number, ry: number, fill: string, stroke?: string, lw = 2): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

export function line(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, color: string, lw: number): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = "round";
  ctx.stroke();
}

/** Ground shadow under a footprint. */
export function shadow(ctx: Ctx, x: number, y: number, rx: number, ry: number): void {
  ctx.save();
  ctx.globalAlpha = 0.28;
  ellipse(ctx, x + 6, y + 6, rx, ry, "#0d1408");
  ctx.restore();
}

/** Stand a sculpted work on its spot, sculpting it the first time it's needed. */
export function stand(ctx: Ctx, key: string, x: number, y: number, make: () => Work): void {
  let w = works.get(key);
  if (!w) works.set(key, (w = make()));
  prop(ctx, key, w.w, w.h, x - w.x + w.w / 2, y - w.y + w.h / 2, w.sculpt);
}
const works = new Map<string, Work>();

/** Stakes and a rope around a plot, and a little sign: a work that's been planned but not begun. */
function plot(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  prop(ctx, "plot", 160, 120, x, y - 10, plannedPlot);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const b = ((i + 1) / 10) * Math.PI * 2;
    const [x0, y0, x1, y1] = [x + Math.cos(a) * w, y + Math.sin(a) * h - 7, x + Math.cos(b) * w, y + Math.sin(b) * h - 7];
    ctx.moveTo(x0, y0);
    // slack between the stakes
    ctx.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + 5, x1, y1);
  }
  ctx.strokeStyle = "rgba(176,156,118,0.9)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

// ---------- the four works ----------

function lighthouse(ctx: Ctx, x: number, y: number, stage: number, _t: number, lit: boolean): void {
  shadow(ctx, x, y + 4, 52, 22);
  stand(ctx, `lighthouse${stage}`, x, y, () => tower(stage));
  if (stage < 3) return;
  // the lamp room, its glass lit after dark, and a cap. The beam itself is a light in the scene
  const top = y - 124;
  const g = ctx.createLinearGradient(x - 11, 0, x + 11, 0);
  for (const [k, c] of (lit ? [[0, "#b98a3c"], [0.45, "#fff0b8"], [1, "#a87830"]] : [[0, "#2f3d42"], [0.3, "#8fa6aa"], [0.45, "#5c7175"], [1, "#222c30"]]) as [number, string][]) g.addColorStop(k, c);
  ctx.fillStyle = g;
  ctx.fillRect(x - 11, top - 20, 22, 20);
  for (const dx of [-11, -4, 4, 11]) line(ctx, x + dx, top - 20, x + dx, top, "#2b2b2c", 1.2);
  prop(ctx, "lampcap", 40, 24, x, top - 28, lampCap, undefined, 4);
}

function glasshouse(ctx: Ctx, x: number, y: number, stage: number, t: number): void {
  const w = 82;
  const h = 46;
  shadow(ctx, x, y + 8, w + 6, h * 0.7);
  stand(ctx, `greenhouse${stage}`, x, y, () => greenhouse(stage));
  // the glass, panes going in as it's built: the near slope darker, the far one holding the sky
  const cols = 6;
  const panes = stage >= 2 ? cols * 2 : 5;
  for (let i = 0; i < panes; i++) {
    const c = i % cols;
    const px = x - w + (c * w * 2) / cols + 1;
    const py = i < cols ? y - h : y + 1;
    const pw = (w * 2) / cols - 2;
    ctx.fillStyle = i < cols ? "rgba(188,214,222,0.2)" : "rgba(110,146,156,0.13)";
    ctx.fillRect(px, py, pw, h - 1);
    // clouds sliding across the glass
    const u = ((t * 0.03 + c * 0.13 + (i < cols ? 0 : 0.4)) % 1) * 1.6 - 0.3;
    ctx.fillStyle = `rgba(255,255,255,${0.13 * Math.max(0, Math.sin(Math.min(1, Math.max(0, u)) * Math.PI))})`;
    ctx.beginPath();
    ctx.moveTo(px + pw * 0.55, py);
    ctx.lineTo(px + pw, py);
    ctx.lineTo(px + pw * 0.45, py + h - 1);
    ctx.lineTo(px, py + h - 1);
    ctx.fill();
  }
  if (stage < 3) return;
  // a little stove pipe keeps it warm
  puff(ctx, x + w - 17, y - h - 20, t, 0.3);
}

/** Thin smoke rising and spreading. */
function puff(ctx: Ctx, x: number, y: number, t: number, a: number): void {
  for (let i = 0; i < 4; i++) {
    const u = (t * 0.22 + i / 4) % 1;
    vapour(ctx, "196,192,186", x + Math.sin(t * 0.8 + i * 2) * 2 * u + u * 9, y - u * 26, 5 + u * 13, a * 1.7 * Math.sin(u * Math.PI), i * 1.6 + u);
  }
}

function watchtower(ctx: Ctx, x: number, y: number, stage: number, t: number): void {
  shadow(ctx, x, y + 4, 46, 18);
  stand(ctx, `watchtower${Math.min(stage, 2)}`, x, y, () => lookout(stage));
  if (stage < 3) return;
  // the signal fire in an iron basket, and a pennant on the peak
  const py = y - 96;
  ctx.fillStyle = "#26221f";
  ctx.fillRect(x - 8, py - 14, 16, 8);
  const f = Math.sin(t * 13) * 1.4 + Math.sin(t * 7.3) * 1.2;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ellipse(ctx, x + f * 0.3, py - 18, 7, 8 + f, "rgba(255,110,30,0.6)");
  ellipse(ctx, x - f * 0.2, py - 16, 4.4, 6 + f * 0.5, "rgba(255,170,60,0.7)");
  ellipse(ctx, x, py - 14, 2.6, 3.4, "rgba(255,240,190,0.9)");
  ctx.restore();
  line(ctx, x, py - 52, x, py - 72, "#2f2a26", 1.6);
  flag(ctx, x, py - 72, 22, 10, t * 1.6, "#93362a", true);
}

/** Cloth on a pole: ripples run out along it, lit on the crest and shaded in the dip. */
export function flag(ctx: Ctx, x: number, y: number, w: number, h: number, t: number, color: string, point = false): void {
  const n = 9;
  const dip = (k: number) => Math.sin(k * 6 - t * 2.6) * 2.2 * k;
  for (let i = 0; i < n; i++) {
    const a = i / n;
    const b = (i + 1) / n;
    const ha = point ? h * (1 - a) : h;
    const hb = point ? h * (1 - b) : h;
    const top = point ? h / 2 : 0;
    ctx.beginPath();
    ctx.moveTo(x + a * w, y + top - (point ? ha / 2 : 0) + dip(a));
    ctx.lineTo(x + b * w + 0.3, y + top - (point ? hb / 2 : 0) + dip(b));
    ctx.lineTo(x + b * w + 0.3, y + top + (point ? hb / 2 : hb) + dip(b));
    ctx.lineTo(x + a * w, y + top + (point ? ha / 2 : ha) + dip(a));
    ctx.fillStyle = shade(color, Math.round(Math.cos(((a + b) / 2) * 6 - t * 2.6) * -4) * 0.06);
    ctx.fill();
  }
}

function greatHall(ctx: Ctx, x: number, y: number, stage: number, t: number): void {
  shadow(ctx, x, y + 10, 102, 35);
  stand(ctx, `hall${stage}`, x, y, () => hall(stage));
  // smoke from the hearth hole
  if (stage >= 3) puff(ctx, x + 34, y - 32, t, 0.34);
}

const DRAW: Record<string, (ctx: Ctx, x: number, y: number, stage: number, t: number, lit: boolean) => void> = {
  lighthouse,
  greenhouse: glasshouse,
  watchtower,
  hall: greatHall,
};

/** How far below a work's spot its name sits. */
export const WORK_LABEL_DY: Record<string, number> = { lighthouse: 44, greenhouse: 70, watchtower: 30, hall: 72 };

/** Size of a work's footprint, for taps and clearing trees. */
export const WORK_RADIUS = 110;

export function drawWork(ctx: Ctx, id: string, x: number, y: number, stage: number, t: number, lit = false): void {
  if (stage <= 0) {
    plot(ctx, x, y, 70, 34);
    return;
  }
  DRAW[id]?.(ctx, x, y, stage, t, lit);
}

/**
 * Where a finished work's light sits, for the night glow: x,y is the lamp as drawn, `h` how far
 * it stands above the ground (so the ground spot is y + h), and `skip` the work's own footprint.
 */
export function workLight(id: string, x: number, y: number, stage: number): { x: number; y: number; sc: number; h: number; skip: number } | null {
  if (stage < 3) return null;
  if (id === "lighthouse") return { x, y: y - 140, sc: 1.4, h: 134, skip: 34 };
  if (id === "watchtower") return { x, y: y - 116, sc: 1.1, h: 110, skip: 36 };
  if (id === "hall") return { x, y: y + 34, sc: 0.9, h: 0, skip: 20 };
  return null;
}

// ---------- seal shop decorations ----------

export function drawLantern(ctx: Ctx, x: number, y: number, t: number): void {
  prop(ctx, "lanternpost", 20, 40, x + 4, y - 16, lanternPost, undefined, 4);
  const f = 0.85 + Math.sin(t * 7 + x) * 0.1;
  ctx.fillStyle = `rgba(255,${Math.round(196 * f)},104,0.95)`;
  ctx.fillRect(x + 5.2, y - 29, 6, 7.4);
  ctx.fillStyle = "rgba(255,244,206,0.9)";
  ctx.fillRect(x + 7.2, y - 27, 2, 4);
}

export function drawBanner(ctx: Ctx, x: number, y: number, t: number, color: string): void {
  line(ctx, x, y, x, y - 54, "#3b2b1c", 2.4);
  line(ctx, x - 0.5, y, x - 0.5, y - 54, "#7a5c3c", 0.8);
  flag(ctx, x + 1, y - 52, 19, 24, t + x * 0.1, shade(color, -0.15));
  // a little flame sigil
  ellipse(ctx, x + 10, y - 40 + Math.sin(3 - (t + x * 0.1) * 2.6) * 1.1, 2.8, 4.2, "#c79a48");
}

export function drawStatue(ctx: Ctx, x: number, y: number): void {
  shadow(ctx, x, y + 2, 22, 9);
  stand(ctx, "statue", x, y, statue);
  ellipse(ctx, x + 13, y - 62, 2.8, 3.9, "#f0963c");
  ellipse(ctx, x + 13, y - 61, 1.4, 2.2, "#ffe2a0");
}
