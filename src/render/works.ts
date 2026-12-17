// Great works and seal-shop decorations, drawn straight onto the map. Works grow with each
// stage: stage 0 is a roped-off plot with a sign, the last stage is the finished landmark.
import { shade } from "./atlas";

type Ctx = CanvasRenderingContext2D;

const STONE = "#8d8a82";
const STONE_DK = "#5f5c56";
const TIMBER = "#8a5a32";
const TIMBER_DK = "#5a3a20";
const ROOF = "#6b3b2a";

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

function rect(ctx: Ctx, x: number, y: number, w: number, h: number, fill: string, stroke?: string, lw = 2): void {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  if (stroke) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = stroke;
    ctx.strokeRect(x, y, w, h);
  }
}

function line(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, color: string, lw: number): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = "round";
  ctx.stroke();
}

/** Ground shadow under a footprint. */
function shadow(ctx: Ctx, x: number, y: number, rx: number, ry: number): void {
  ctx.save();
  ctx.globalAlpha = 0.28;
  ellipse(ctx, x + 6, y + 6, rx, ry, "#0d1408");
  ctx.restore();
}

/** Stakes and a rope around a plot, and a little sign: a work that's been planned but not begun. */
function plot(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  const pts: [number, number][] = [];
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([x + Math.cos(a) * w, y + Math.sin(a) * h]);
  }
  ctx.save();
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  ctx.closePath();
  ctx.strokeStyle = "rgba(240,220,170,0.75)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  for (const [px, py] of pts) {
    line(ctx, px, py, px, py - 9, TIMBER_DK, 4);
    line(ctx, px, py - 1, px, py - 8, TIMBER, 2);
  }
  // the sign
  line(ctx, x, y + 4, x, y - 18, TIMBER_DK, 4);
  rect(ctx, x - 18, y - 32, 36, 18, "#c9a46a", TIMBER_DK, 2);
  line(ctx, x - 11, y - 26, x + 11, y - 26, "rgba(60,40,20,0.6)", 1.5);
  line(ctx, x - 11, y - 20, x + 6, y - 20, "rgba(60,40,20,0.6)", 1.5);
}

/** Scaffold poles around something half built. */
function scaffold(ctx: Ctx, x: number, y: number, w: number, top: number): void {
  for (const dx of [-w, w]) {
    line(ctx, x + dx, y, x + dx, y - top, TIMBER_DK, 4);
    line(ctx, x + dx, y, x + dx, y - top, TIMBER, 2);
  }
  for (let k = 1; k <= 3; k++) {
    const yy = y - (top * k) / 3.4;
    line(ctx, x - w, yy, x + w, yy, TIMBER_DK, 3);
  }
  line(ctx, x - w, y, x + w, y - top * 0.85, "rgba(90,58,32,0.8)", 2);
}

// ---------- the four works ----------

function lighthouse(ctx: Ctx, x: number, y: number, stage: number, _t: number, lit: boolean): void {
  shadow(ctx, x, y + 4, 52, 22);
  // the footing: a ring of dressed stone
  ellipse(ctx, x, y, 50, 22, STONE_DK);
  ellipse(ctx, x, y - 4, 48, 20, STONE, STONE_DK);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    line(ctx, x + Math.cos(a) * 30, y - 4 + Math.sin(a) * 12, x + Math.cos(a) * 46, y - 4 + Math.sin(a) * 19, "rgba(60,58,52,0.6)", 1.5);
  }
  if (stage < 2) {
    ellipse(ctx, x, y - 6, 30, 12, "#6f6b63");
    scaffold(ctx, x, y - 4, 34, 60);
    return;
  }
  // the tower: a tapering cylinder in white and red bands
  const H = 118;
  const r0 = 26;
  const r1 = 17;
  const bands = 5;
  for (let i = 0; i < bands; i++) {
    const a = i / bands;
    const b = (i + 1) / bands;
    const ya = y - 6 - H * a;
    const yb = y - 6 - H * b;
    const ra = r0 + (r1 - r0) * a;
    const rb = r0 + (r1 - r0) * b;
    ctx.beginPath();
    ctx.moveTo(x - ra, ya);
    ctx.lineTo(x - rb, yb);
    ctx.lineTo(x + rb, yb);
    ctx.lineTo(x + ra, ya);
    ctx.closePath();
    const c = i % 2 ? "#c2463a" : "#efe6d4";
    const g = ctx.createLinearGradient(x - ra, 0, x + ra, 0);
    g.addColorStop(0, shade(c, -0.25));
    g.addColorStop(0.45, c);
    g.addColorStop(1, shade(c, -0.35));
    ctx.fillStyle = g;
    ctx.fill();
  }
  // a door and two little windows
  rect(ctx, x - 5, y - 22, 10, 15, "#4a2e1a");
  rect(ctx, x - 3, y - 58, 6, 8, "#3a3530");
  rect(ctx, x - 2, y - 92, 5, 7, "#3a3530");
  const top = y - 6 - H;
  // gallery
  ellipse(ctx, x, top, r1 + 8, 5, "#3a3a3a");
  if (stage < 3) {
    scaffold(ctx, x, top + 2, 16, 26);
    return;
  }
  // the lamp room, its glass lit after dark, and a cap. The beam itself is a light in the scene
  rect(ctx, x - 11, top - 20, 22, 20, lit ? "#f6e7a4" : "#7f969a", "#2e2e2e", 2);
  if (!lit) line(ctx, x - 9, top - 4, x - 2, top - 17, "rgba(255,255,255,0.45)", 2);
  line(ctx, x, top - 20, x, top, "#2e2e2e", 1.5);
  ctx.beginPath();
  ctx.moveTo(x - 15, top - 20);
  ctx.lineTo(x, top - 36);
  ctx.lineTo(x + 15, top - 20);
  ctx.closePath();
  ctx.fillStyle = "#c2463a";
  ctx.fill();
}

function glasshouse(ctx: Ctx, x: number, y: number, stage: number, t: number): void {
  const w = 82;
  const h = 46;
  shadow(ctx, x, y + 8, w + 6, h * 0.7);
  // brick footing
  rect(ctx, x - w, y - h, w * 2, h * 2, "#8a5a44", "#5a3a2a", 3);
  // the beds inside
  for (let i = 0; i < 3; i++) {
    const by = y - h + 12 + i * 26;
    rect(ctx, x - w + 12, by, w * 2 - 24, 16, "#5b3d26");
    if (stage >= 2)
      for (let k = 0; k < 9; k++) {
        const px = x - w + 22 + k * 17;
        ellipse(ctx, px, by + 8, 7, 6, k % 3 === 0 ? "#7cc04f" : "#4f9a38", "#2f5e22", 1);
        if (stage >= 3 && (k + i) % 3 === 0) ellipse(ctx, px + 2, by + 6, 2.6, 2.6, ["#ffcf4a", "#ff7a6a", "#c99aff"][(k + i) % 3]);
      }
  }
  // the glass: a frame grid, with panes going in
  const cols = 6;
  const rows = 3;
  const panes = stage >= 2 ? cols * rows : 7;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (i >= panes) continue;
      const px = x - w + (c * w * 2) / cols;
      const py = y - h + (r * h * 2) / rows;
      ctx.fillStyle = "rgba(170,220,235,0.16)";
      ctx.fillRect(px + 2, py + 2, (w * 2) / cols - 4, (h * 2) / rows - 4);
      // a glint across the corner of each pane
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.beginPath();
      ctx.moveTo(px + 4, py + 4);
      ctx.lineTo(px + 14, py + 4);
      ctx.lineTo(px + 4, py + 14);
      ctx.closePath();
      ctx.fill();
    }
  for (let c = 0; c <= cols; c++) line(ctx, x - w + (c * w * 2) / cols, y - h, x - w + (c * w * 2) / cols, y + h, "rgba(215,225,220,0.85)", 2);
  for (let r = 0; r <= rows; r++) line(ctx, x - w, y - h + (r * h * 2) / rows, x + w, y - h + (r * h * 2) / rows, "rgba(215,225,220,0.85)", 2);
  // ridge, and the brick front showing under the near edge
  line(ctx, x - w, y, x + w, y, "#eef2ee", 3);
  rect(ctx, x - w, y + h, w * 2, 9, "#7a4a36", "#4e2e22", 1.5);
  if (stage < 2) scaffold(ctx, x + w - 16, y + h, 14, 30);
  if (stage >= 3) {
    // a little stove pipe keeps it warm
    rect(ctx, x + w - 22, y - h - 16, 9, 20, "#3a3530");
    ctx.save();
    ctx.globalAlpha = 0.35 + Math.sin(t * 2) * 0.1;
    ellipse(ctx, x + w - 17, y - h - 24 - ((t * 10) % 12), 6, 4, "#d8d4cc");
    ctx.restore();
  }
}

function watchtower(ctx: Ctx, x: number, y: number, stage: number, t: number): void {
  const w = 30;
  const H = 96;
  shadow(ctx, x, y + 4, 46, 18);
  // four legs and cross braces
  const legs: [number, number][] = [[-w, 0], [w, 0], [-w * 0.7, -10], [w * 0.7, -10]];
  for (const [dx, dy] of legs.slice(2)) line(ctx, x + dx, y + dy, x + dx * 0.8, y - H, TIMBER_DK, 6);
  for (let k = 0; k < 3; k++) {
    const y0 = y - (H * k) / 3;
    const y1 = y - (H * (k + 1)) / 3;
    line(ctx, x - w, y0, x + w * 0.8, y1, TIMBER_DK, 3);
    line(ctx, x + w, y0, x - w * 0.8, y1, TIMBER_DK, 3);
  }
  for (const [dx, dy] of legs.slice(0, 2)) {
    line(ctx, x + dx, y + dy, x + dx * 0.8, y - H, TIMBER_DK, 7);
    line(ctx, x + dx, y + dy, x + dx * 0.8, y - H, TIMBER, 4);
  }
  // a ladder up the middle
  line(ctx, x - 6, y, x - 5, y - H, "#a8784a", 2);
  line(ctx, x + 6, y, x + 5, y - H, "#a8784a", 2);
  for (let k = 1; k < 10; k++) line(ctx, x - 6, y - (H * k) / 10, x + 6, y - (H * k) / 10, "#a8784a", 1.5);
  if (stage < 2) {
    scaffold(ctx, x, y - H + 6, w + 6, 20);
    return;
  }
  // the lookout platform and its roof
  const py = y - H;
  rect(ctx, x - w - 6, py - 6, (w + 6) * 2, 12, "#7a4e2a", TIMBER_DK, 2);
  for (const dx of [-w, w]) line(ctx, x + dx, py - 6, x + dx, py - 30, TIMBER_DK, 4);
  line(ctx, x - w - 4, py - 16, x + w + 4, py - 16, TIMBER, 3);
  ctx.beginPath();
  ctx.moveTo(x - w - 14, py - 28);
  ctx.lineTo(x, py - 52);
  ctx.lineTo(x + w + 14, py - 28);
  ctx.closePath();
  ctx.fillStyle = ROOF;
  ctx.fill();
  ctx.strokeStyle = shade(ROOF, -0.35);
  ctx.lineWidth = 2;
  ctx.stroke();
  if (stage < 3) return;
  // the signal fire in an iron basket, and a pennant on the peak
  rect(ctx, x - 9, py - 15, 18, 9, "#3a3530");
  const f = Math.sin(t * 13) * 2;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ellipse(ctx, x, py - 20 + f * 0.3, 8, 10 + f, "rgba(255,140,40,0.9)");
  ellipse(ctx, x, py - 18, 4, 6, "rgba(255,230,140,0.95)");
  ctx.restore();
  line(ctx, x, py - 52, x, py - 72, "#3a3530", 2);
  const wave = Math.sin(t * 4) * 3;
  ctx.beginPath();
  ctx.moveTo(x, py - 72);
  ctx.lineTo(x + 22, py - 67 + wave);
  ctx.lineTo(x, py - 62);
  ctx.closePath();
  ctx.fillStyle = "#c2463a";
  ctx.fill();
}

function greatHall(ctx: Ctx, x: number, y: number, stage: number, t: number): void {
  const w = 92;
  const h = 44;
  shadow(ctx, x, y + 10, w + 10, h * 0.8);
  // the floor: a plank deck on stone footings
  rect(ctx, x - w - 6, y - h - 4, (w + 6) * 2, (h + 4) * 2 + 8, STONE_DK);
  rect(ctx, x - w, y - h, w * 2, h * 2, "#a87a4a", TIMBER_DK, 2);
  for (let k = 1; k < 9; k++) line(ctx, x - w, y - h + (k * h * 2) / 9, x + w, y - h + (k * h * 2) / 9, "rgba(90,58,32,0.55)", 1.5);
  if (stage < 2) {
    scaffold(ctx, x - w + 20, y + h, 16, 34);
    return;
  }
  // seen from above and in front: a front wall along the near edge, a long roof over the rest
  const eave = y + h - 18;
  const ridge = y - h + 4;
  const wallTop = eave;
  const wallBot = y + h + 6;
  // front wall: upright planks, with windows lit from inside
  rect(ctx, x - w + 4, wallTop, (w - 4) * 2, wallBot - wallTop, "#7a4e2a", TIMBER_DK, 2);
  for (let k = 1; k < 18; k++) line(ctx, x - w + 4 + k * 10, wallTop + 1, x - w + 4 + k * 10, wallBot - 1, "rgba(50,30,16,0.45)", 1);
  if (stage >= 3) {
    for (const dx of [-58, -30, 30, 58]) rect(ctx, x + dx - 6, wallTop + 6, 12, 9, "#ffcf7a", "#3a2416", 1.5);
    rect(ctx, x - 11, wallTop + 4, 22, wallBot - wallTop - 4, "#3a2416", "#2a1a10", 2);
  }
  // the roof: a pale front slope down to the eave, a darker strip of back slope behind the ridge
  const cover = stage >= 3 ? 1 : 0.55;
  const x0 = x - w - 8;
  const span = (w + 8) * 2;
  const g = ctx.createLinearGradient(0, ridge, 0, eave);
  g.addColorStop(0, shade(ROOF, 0.12));
  g.addColorStop(1, shade(ROOF, -0.15));
  ctx.fillStyle = shade(ROOF, -0.4);
  ctx.fillRect(x0, ridge - 12, span * cover, 12);
  ctx.fillStyle = g;
  ctx.fillRect(x0, ridge, span * cover, eave - ridge);
  // shingle courses and a carved ridge beam
  for (let k = 1; k < 7; k++) {
    const yy = ridge + ((eave - ridge) * k) / 7;
    line(ctx, x0, yy, x0 + span * cover, yy, "rgba(40,20,12,0.35)", 1.5);
  }
  if (stage < 3) {
    // bare rafters where the roof isn't on yet
    for (let xx = x0 + span * cover + 6; xx < x0 + span; xx += 16) line(ctx, xx, ridge - 10, xx, eave, TIMBER, 4);
    line(ctx, x0, ridge, x0 + span, ridge, TIMBER_DK, 5);
    return;
  }
  line(ctx, x0, ridge, x0 + span, ridge, "#4a2a18", 6);
  for (const s of [-1, 1]) {
    // carved beast heads curl up from the ridge ends
    const ex = x + s * (w + 8);
    ctx.beginPath();
    ctx.moveTo(ex, ridge);
    ctx.quadraticCurveTo(ex + s * 16, ridge - 6, ex + s * 12, ridge - 20);
    ctx.strokeStyle = "#4a2a18";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.stroke();
  }
  // smoke from the hearth hole
  ellipse(ctx, x + 34, ridge + 10, 8, 4, "#2a1a10");
  ctx.save();
  ctx.globalAlpha = 0.32 + Math.sin(t * 1.7) * 0.08;
  ellipse(ctx, x + 36, ridge - 2 - ((t * 9) % 18), 9, 5, "#d8d4cc");
  ctx.restore();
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
  line(ctx, x, y, x, y - 30, "#2e2a26", 3);
  line(ctx, x, y - 30, x + 8, y - 30, "#2e2a26", 2);
  const f = 0.85 + Math.sin(t * 7 + x) * 0.1;
  rect(ctx, x + 4, y - 30, 8, 10, `rgba(255,${Math.round(200 * f)},110,0.95)`, "#2e2a26", 1.5);
}

export function drawBanner(ctx: Ctx, x: number, y: number, t: number, color: string): void {
  line(ctx, x, y, x, y - 54, "#3a2a1a", 3);
  const wave = Math.sin(t * 2.4 + x * 0.1) * 3;
  ctx.beginPath();
  ctx.moveTo(x + 1, y - 52);
  ctx.lineTo(x + 20 + wave, y - 50);
  ctx.lineTo(x + 18 + wave * 0.6, y - 26);
  ctx.lineTo(x + 10, y - 31);
  ctx.lineTo(x + 1, y - 26);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = shade(color, -0.4);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // a little flame sigil
  ellipse(ctx, x + 10 + wave * 0.4, y - 40, 3, 4.5, "#ffcf6a");
}

export function drawStatue(ctx: Ctx, x: number, y: number): void {
  shadow(ctx, x, y + 2, 22, 9);
  rect(ctx, x - 18, y - 12, 36, 14, STONE_DK);
  rect(ctx, x - 15, y - 16, 30, 6, STONE);
  // a cloaked figure holding up a torch
  ctx.beginPath();
  ctx.moveTo(x - 10, y - 16);
  ctx.quadraticCurveTo(x - 9, y - 40, x, y - 46);
  ctx.quadraticCurveTo(x + 9, y - 40, x + 10, y - 16);
  ctx.closePath();
  const g = ctx.createLinearGradient(x - 10, 0, x + 10, 0);
  g.addColorStop(0, "#7d7a72");
  g.addColorStop(0.5, "#b3afa5");
  g.addColorStop(1, "#6a675f");
  ctx.fillStyle = g;
  ctx.fill();
  ellipse(ctx, x, y - 50, 6, 6, "#a9a59b");
  line(ctx, x + 5, y - 34, x + 12, y - 56, "#9a968c", 3);
  ellipse(ctx, x + 12, y - 59, 3.5, 4.5, "#ffb54a");
}
