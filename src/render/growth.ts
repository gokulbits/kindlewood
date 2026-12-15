// Stations fill out as the player invests in them: log piles at the tree, carts at the rocks,
// a longer dock and a boat at the pond, racks at the workbench, a taller chimney at the forge,
// banners round the arena. Everything here is seen from above, like the rest of the camp, and
// drawn chunky: dark outlines, a lit top edge, a shadow offset down-right.
import type { GameState } from "../engine/state";
import { shade } from "./atlas";
import type { Pen } from "./homestead";

const lvl = (s: GameState, id: string) => s.upgrades[id] ?? 0;
const bld = (s: GameState, id: string) => s.buildings[id] ?? 0;

const INK = "rgba(28,18,10,0.9)";

function ink(ctx: CanvasRenderingContext2D, w = 2): void {
  ctx.lineWidth = w;
  ctx.strokeStyle = INK;
  ctx.stroke();
}

/** A thick dark line with a coloured line on top, so poles and rails read at any zoom. */
function bar(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, w: number, color: string): void {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineCap = "round";
  ctx.lineWidth = w + 2;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.lineWidth = w;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.lineCap = "butt";
}

function knob(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ink(ctx, 1.4);
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.beginPath();
  ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.4, 0, Math.PI * 2);
  ctx.fill();
}

/** 0-3 from how many levels went into a station's two shop upgrades. */
export function upgradeStage(s: GameState, ids: string[]): number {
  const n = ids.reduce((a, id) => a + lvl(s, id), 0);
  return n >= 25 ? 3 : n >= 10 ? 2 : n >= 3 ? 1 : 0;
}

function shadow(p: Pen, x: number, y: number, w: number, h: number, r = 4): void {
  p.ctx.fillStyle = "rgba(20,12,4,0.3)";
  p.ctx.beginPath();
  p.ctx.roundRect(x - w / 2 + 3, y - h / 2 + 4, w, h, r);
  p.ctx.fill();
}

/** A log seen from above: bark sides, pale cut end with rings. */
function log(p: Pen, x: number, y: number, len: number, r: number, bark: string): void {
  const { ctx } = p;
  ctx.beginPath();
  ctx.roundRect(x - len / 2, y - r, len, r * 2, r);
  ctx.fillStyle = bark;
  ctx.fill();
  ink(ctx, 1.6);
  ctx.strokeStyle = "rgba(255,235,200,0.3)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x - len / 2 + 4, y - r * 0.5);
  ctx.lineTo(x + len / 2 - 8, y - r * 0.5);
  ctx.stroke();
  ctx.strokeStyle = shade(bark, -0.3);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - len / 2 + 6, y + r * 0.35);
  ctx.lineTo(x + len / 2 - 10, y + r * 0.35);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x + len / 2 - 1, y, r * 0.5, r * 0.95, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#ecd09a";
  ctx.fill();
  ink(ctx, 1.2);
  ctx.strokeStyle = "#b08a55";
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.ellipse(x + len / 2 - 1, y, r * 0.24, r * 0.48, 0, 0, Math.PI * 2);
  ctx.stroke();
}

/** Woodpile by the tree: one more log for each Lumber Shed level, stacked in a pyramid. */
export function drawWoodpile(p: Pen, s: GameState, x: number, y: number, bark: string): void {
  const n = bld(s, "lumber_shed");
  if (n <= 0) return;
  const rows = n >= 6 ? 3 : n >= 3 ? 2 : 1;
  shadow(p, x, y, 52, 14 + rows * 9, 6);
  // logs side by side; each row up sits in the grooves of the one below
  let left = n;
  for (let r = 0; r < rows && left > 0; r++) {
    const per = Math.min(left, 4 - r);
    for (let i = 0; i < per; i++) log(p, x + r * 2, y + (i - (per - 1) / 2) * 9.6 - r * 2, 46, 4.8, shade(bark, 0.06 * r));
    left -= per;
  }
  // a bigger shed gets a chopping block with an axe in it
  if (n >= 5) {
    const { ctx } = p;
    const bx = x - 40;
    const by = y + 6;
    ctx.fillStyle = "rgba(20,12,4,0.3)";
    ctx.beginPath();
    ctx.arc(bx + 3, by + 4, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(bx, by, 9.5, 0, Math.PI * 2);
    ctx.fillStyle = "#7a5230";
    ctx.fill();
    ink(ctx, 2);
    ctx.beginPath();
    ctx.arc(bx, by, 7, 0, Math.PI * 2);
    ctx.fillStyle = "#d8b47e";
    ctx.fill();
    ctx.strokeStyle = "#b08a55";
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(bx, by, 3.5, 0, Math.PI * 2);
    ctx.stroke();
    bar(ctx, bx, by, bx - 15, by - 11, 2.4, "#a8743f");
    ctx.beginPath();
    ctx.roundRect(bx - 3, by - 4, 7, 5, 1.5);
    ctx.fillStyle = "#b8bcc2";
    ctx.fill();
    ink(ctx, 1.1);
  }
}

/** Ore cart on a short run of rails; more track and a lantern as mining is upgraded. */
export function drawMineCart(p: Pen, stage: number, x: number, y: number, ore: string, metal: string | null): void {
  if (stage <= 0) return;
  const { ctx } = p;
  const rail = 30 + stage * 22;
  if (stage >= 2) {
    for (let k = -rail / 2; k <= rail / 2; k += 9) {
      ctx.beginPath();
      ctx.roundRect(x - 10, y + k - 2, 20, 4.4, 1.5);
      ctx.fillStyle = "#7a5230";
      ctx.fill();
      ink(ctx, 1.2);
    }
    for (const dx of [-6, 6]) bar(ctx, x + dx, y - rail / 2, x + dx, y + rail / 2, 1.8, "#a4acb4");
  }
  const carts = stage >= 3 ? 2 : 1;
  for (let c = 0; c < carts; c++) {
    const cy = y + (c - (carts - 1) / 2) * 30 + Math.sin(p.time * 0.4 + c) * (stage >= 2 ? 6 : 0);
    shadow(p, x, cy, 24, 28, 5);
    // wheels peeking out at the sides
    for (const wy of [-8, 8]) for (const wx of [-12, 12]) knob(ctx, x + wx, cy + wy, 2.6, "#3a3430");
    ctx.beginPath();
    ctx.roundRect(x - 12, cy - 14, 24, 28, 5);
    ctx.fillStyle = metal ?? "#6e6a66";
    ctx.fill();
    ink(ctx, 2.2);
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.fillRect(x - 10, cy - 12.5, 20, 2);
    ctx.beginPath();
    ctx.roundRect(x - 8.5, cy - 10, 17, 20, 3);
    ctx.fillStyle = "#2c2622";
    ctx.fill();
    // heaped ore
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(x - 5 + (i % 3) * 5, cy - 5 + Math.floor(i / 3) * 9, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = shade(ore, (i % 3) * 0.12 - 0.05);
      ctx.fill();
      ink(ctx, 0.9);
      ctx.fillStyle = "rgba(255,255,255,0.4)";
      ctx.beginPath();
      ctx.arc(x - 6 + (i % 3) * 5, cy - 6 + Math.floor(i / 3) * 9, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (stage >= 3) {
    // lantern post
    const lx = x + 22;
    const ly = y - rail / 2 - 4;
    ctx.globalCompositeOperation = "lighter";
    const g = ctx.createRadialGradient(lx, ly, 1, lx, ly, 28);
    g.addColorStop(0, `rgba(255,200,110,${0.45 + Math.sin(p.time * 5) * 0.05})`);
    g.addColorStop(1, "rgba(255,170,60,0)");
    ctx.fillStyle = g;
    ctx.fillRect(lx - 28, ly - 28, 56, 56);
    ctx.globalCompositeOperation = "source-over";
    knob(ctx, lx, ly, 4.5, "#4a3320");
    ctx.fillStyle = "#ffd89a";
    ctx.beginPath();
    ctx.arc(lx, ly, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Planks carrying the dock further out over the water. Returns how much longer it got. */
export function dockExtension(stage: number): number {
  return stage * 18;
}

export function drawDockExtension(p: Pen, stage: number, x: number, y: number): void {
  const len = dockExtension(stage);
  if (len <= 0) return;
  const { ctx } = p;
  ctx.fillStyle = "rgba(10,30,40,0.3)";
  ctx.fillRect(x - 20 + 5, y + 5, 40, len);
  for (let k = 0; k < len; k += 6) {
    ctx.fillStyle = (k / 6) % 2 ? "#b0814f" : "#a07445";
    ctx.fillRect(x - 20, y + k, 40, 5.4);
    ctx.fillStyle = "rgba(255,230,190,0.2)";
    ctx.fillRect(x - 20, y + k, 40, 1.2);
  }
  ctx.beginPath();
  ctx.rect(x - 20, y, 40, len);
  ink(ctx, 2);
  // posts at the far corners
  for (const dx of [-20, 20]) knob(ctx, x + dx, y + len - 2, 3.8, "#5a3b22");
}

/** A little rowboat tied up beside the dock, rocking on the water. */
export function drawBoat(p: Pen, x: number, y: number): void {
  const { ctx, time } = p;
  const bob = Math.sin(time * 1.1) * 1.5;
  const tilt = Math.sin(time * 0.8) * 0.05;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.rotate(0.25 + tilt);
  ctx.fillStyle = "rgba(10,30,40,0.3)";
  ctx.beginPath();
  ctx.ellipse(4, 5, 13, 30, 0, 0, Math.PI * 2);
  ctx.fill();
  const hull = (s: number) => {
    ctx.beginPath();
    ctx.moveTo(0, -30 * s);
    ctx.quadraticCurveTo(14 * s, -14 * s, 12 * s, 18 * s);
    ctx.quadraticCurveTo(0, 28 * s, -12 * s, 18 * s);
    ctx.quadraticCurveTo(-14 * s, -14 * s, 0, -30 * s);
  };
  hull(1);
  ctx.fillStyle = "#7a4e2c";
  ctx.fill();
  ink(ctx, 2.4);
  hull(0.8);
  ctx.fillStyle = "#b08050";
  ctx.fill();
  ink(ctx, 1.2);
  for (const by of [-8, 8]) {
    ctx.beginPath();
    ctx.rect(-9, by, 18, 3.5);
    ctx.fillStyle = "#6b4226";
    ctx.fill();
    ink(ctx, 0.9);
  }
  // oars shipped along the sides
  for (const sx of [-1, 1]) bar(ctx, sx * 5, -14, sx * 6, 16, 1.6, "#d8b47e");
  // rim highlight
  ctx.strokeStyle = "rgba(255,230,190,0.35)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-2, -27);
  ctx.quadraticCurveTo(-11, -14, -10, 10);
  ctx.stroke();
  ctx.restore();
}

/** Smokehouse rack on the bank, a fish hanging for each level. */
export function drawFishRack(p: Pen, s: GameState, x: number, y: number, fish: string): void {
  const n = Math.min(10, bld(s, "smokehouse"));
  if (n <= 0) return;
  const { ctx, time } = p;
  const w = 22 + n * 6;
  shadow(p, x, y + 6, w + 6, 16, 3);
  bar(ctx, x - w / 2, y, x + w / 2, y, 3, "#7a5230");
  for (const dx of [-w / 2, w / 2]) knob(ctx, x + dx, y, 3.6, "#5a3b22");
  for (let i = 0; i < n; i++) {
    const fx = x - w / 2 + 6 + i * 6;
    const sw = Math.sin(time * 1.5 + i) * 0.15;
    ctx.save();
    ctx.translate(fx, y + 2);
    ctx.rotate(sw);
    ctx.beginPath();
    ctx.ellipse(0, 6.5, 2.4, 6, 0, 0, Math.PI * 2);
    ctx.fillStyle = shade(fish, -0.1);
    ctx.fill();
    ink(ctx, 1);
    // tail
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.lineTo(-2.2, 15);
    ctx.lineTo(2.2, 15);
    ctx.closePath();
    ctx.fill();
    ink(ctx, 0.8);
    ctx.restore();
  }
  // a thin curl of smoke over it
  for (let k = 0; k < 3; k++) {
    const u = (time * 0.25 + k / 3) % 1;
    ctx.fillStyle = `rgba(210,205,200,${0.18 * (1 - u)})`;
    ctx.beginPath();
    ctx.arc(x + Math.sin(time + k) * 4, y - 6 - u * 26, 4 + u * 8, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Tool rack on a post: one tool more for each Sawmill level, in the camp's metal. */
export function drawToolRack(p: Pen, s: GameState, x: number, y: number, metal: string): void {
  const n = Math.min(10, bld(s, "sawmill"));
  if (n <= 0) return;
  const { ctx } = p;
  const h = 26 + Math.min(n, 6) * 6;
  shadow(p, x, y, 12, h + 4, 3);
  for (let i = 0; i < Math.min(n, 6); i++) {
    const ty = y - h / 2 + 7 + i * 6;
    const right = i % 2 === 0;
    const sx = right ? 1 : -1;
    bar(ctx, x, ty, x + sx * 12, ty, 1.6, "#a8743f");
    ctx.beginPath();
    // saw, chisel, mallet... drawn as their heads
    if (i % 3 === 0) ctx.roundRect(x + (right ? 10 : -17), ty - 3.5, 7, 7, 1.5);
    else if (i % 3 === 1) ctx.roundRect(x + (right ? 11 : -15), ty - 1.5, 4, 3, 1);
    else {
      ctx.moveTo(x + sx * 8, ty - 1.5);
      ctx.lineTo(x + sx * 21, ty - 3.5);
      ctx.lineTo(x + sx * 21, ty + 2.5);
      ctx.closePath();
    }
    ctx.fillStyle = metal;
    ctx.fill();
    ink(ctx, 1.1);
  }
  ctx.beginPath();
  ctx.roundRect(x - 4.5, y - h / 2, 9, h, 2);
  ctx.fillStyle = "#7a5230";
  ctx.fill();
  ink(ctx, 2);
  ctx.fillStyle = "rgba(255,230,190,0.25)";
  ctx.fillRect(x - 3, y - h / 2 + 2, 1.5, h - 4);
  // a saw horse with a board on it once the shop is well set up
  if (n >= 3) {
    const sx = x;
    const sy = y + h / 2 + 24;
    shadow(p, sx, sy, 42, 14, 2);
    for (const dx of [-14, 14]) {
      bar(ctx, sx + dx - 5, sy - 7, sx + dx + 5, sy + 7, 2.4, "#6b4a2b");
      bar(ctx, sx + dx + 5, sy - 7, sx + dx - 5, sy + 7, 2.4, "#6b4a2b");
    }
    ctx.beginPath();
    ctx.roundRect(sx - 21, sy - 3.5, 42, 7, 1.5);
    ctx.fillStyle = "#d8b47e";
    ctx.fill();
    ink(ctx, 1.6);
    ctx.fillStyle = "rgba(255,240,210,0.4)";
    ctx.fillRect(sx - 19, sy - 2.5, 38, 1.2);
  }
}

/** Stack of finished planks that grows with the Sawmill. */
export function drawPlankStack(p: Pen, s: GameState, x: number, y: number, wood: string): void {
  const n = Math.min(10, bld(s, "sawmill"));
  if (n < 2) return;
  const { ctx } = p;
  const layers = Math.min(5, Math.ceil(n / 2));
  shadow(p, x, y, 42, 14 + layers * 2, 3);
  for (let i = 0; i < layers; i++) {
    const px = x - 20 + i * 0.8;
    const py = y - 6 - i * 2.4;
    ctx.beginPath();
    ctx.roundRect(px, py, 40, 12, 1.5);
    ctx.fillStyle = shade(wood, 0.12 - i * 0.04);
    ctx.fill();
    ink(ctx, 1.4);
    ctx.fillStyle = "rgba(255,240,210,0.35)";
    ctx.fillRect(px + 2, py + 1.5, 36, 1.2);
  }
  // the top board's grain
  const ty = y - 6 - (layers - 1) * 2.4;
  ctx.strokeStyle = "rgba(90,58,30,0.35)";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(x - 16, ty + 6);
  ctx.quadraticCurveTo(x, ty + 4, x + 16, ty + 7);
  ctx.stroke();
}

/**
 * Chimney beside the furnace, taller with each Smelter level. From above a taller stack
 * shows as a bigger top and a longer shadow, with more smoke coming off it.
 */
export function drawChimney(p: Pen, s: GameState, x: number, y: number, lowFx: boolean): void {
  const n = Math.min(10, bld(s, "smelter"));
  if (n <= 0) return;
  const { ctx, time } = p;
  const size = 15 + n * 1.2;
  const reach = 6 + n * 4;
  // long shadow falling away from the light
  ctx.fillStyle = "rgba(20,12,4,0.3)";
  ctx.beginPath();
  ctx.moveTo(x - size / 2, y + size / 2);
  ctx.lineTo(x + size / 2, y - size / 2);
  ctx.lineTo(x + size / 2 + reach, y - size / 2 + reach * 0.8);
  ctx.lineTo(x - size / 2 + reach, y + size / 2 + reach * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x - size / 2, y - size / 2, size, size, 3);
  ctx.fillStyle = "#8f7d70";
  ctx.fill();
  ink(ctx, 2.4);
  // brick courses round the rim
  ctx.strokeStyle = "rgba(40,30,25,0.45)";
  ctx.lineWidth = 1;
  for (let k = 0; k < 4; k++) {
    const t = -size / 2 + (k + 0.5) * (size / 4);
    ctx.beginPath();
    ctx.moveTo(x + t, y - size / 2);
    ctx.lineTo(x + t, y - size / 2 + 3.5);
    ctx.moveTo(x + t, y + size / 2);
    ctx.lineTo(x + t, y + size / 2 - 3.5);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(255,235,210,0.3)";
  ctx.fillRect(x - size / 2 + 2, y - size / 2 + 1.5, size - 4, 1.5);
  ctx.beginPath();
  ctx.roundRect(x - size / 2 + 4, y - size / 2 + 4, size - 8, size - 8, 2);
  ctx.fillStyle = "#1c1513";
  ctx.fill();
  ink(ctx, 1.2);
  ctx.fillStyle = `rgba(255,140,50,${0.4 + Math.sin(time * 7) * 0.1})`;
  ctx.fillRect(x - size / 2 + 6, y - size / 2 + 6, size - 12, size - 12);
  if (lowFx) return;
  const puffs = 3 + Math.floor(n / 3);
  for (let k = 0; k < puffs; k++) {
    const u = (time * 0.3 + k / puffs) % 1;
    ctx.fillStyle = `rgba(80,74,70,${0.3 * (1 - u)})`;
    ctx.beginPath();
    ctx.arc(x + u * 30 + Math.sin(time + k) * 4, y - u * 40, 5 + u * 12, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Crucibles of molten metal lined up by the forge, one per three Smelter levels. */
export function drawCrucibles(p: Pen, s: GameState, x: number, y: number, metal: string): void {
  const n = Math.min(3, Math.floor(bld(s, "smelter") / 3));
  const { ctx, time } = p;
  for (let i = 0; i < n; i++) {
    const cx = x + i * 19;
    shadow(p, cx, y, 16, 16, 8);
    ctx.beginPath();
    ctx.arc(cx, y, 8, 0, Math.PI * 2);
    ctx.fillStyle = "#4a4440";
    ctx.fill();
    ink(ctx, 2);
    ctx.globalCompositeOperation = "lighter";
    const g = ctx.createRadialGradient(cx, y, 1, cx, y, 14);
    g.addColorStop(0, "rgba(255,170,80,0.35)");
    g.addColorStop(1, "rgba(255,120,40,0)");
    ctx.fillStyle = g;
    ctx.fillRect(cx - 14, y - 14, 28, 28);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = shade(metal, 0.25);
    ctx.globalAlpha = 0.85 + Math.sin(time * 4 + i) * 0.15;
    ctx.beginPath();
    ctx.arc(cx, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.beginPath();
    ctx.arc(cx - 1.8, y - 1.8, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Banners on poles round the arena, one per Watchtower level, fluttering in the wind. */
export function drawBanners(p: Pen, s: GameState, x: number, y: number, r: number, color: string): void {
  const n = Math.min(10, bld(s, "watchtower"));
  const { ctx, time } = p;
  for (let i = 0; i < n; i++) {
    // spread round the rim, skipping the bottom where the path comes in
    const a = -Math.PI / 2 + (i - (n - 1) / 2) * (Math.PI * 1.5 / Math.max(n, 6));
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    const flap = Math.sin(time * 4 + i * 1.3);
    ctx.fillStyle = "rgba(20,12,4,0.25)";
    ctx.beginPath();
    ctx.moveTo(px + 4, py + 5);
    ctx.lineTo(px + 26, py + 3 + flap * 3);
    ctx.lineTo(px + 26, py + 17 + flap * 3);
    ctx.lineTo(px + 4, py + 15);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + 22, py - 3 + flap * 3);
    ctx.lineTo(px + 17, py + 5 + flap * 1.5);
    ctx.lineTo(px + 22, py + 13 + flap * 3);
    ctx.lineTo(px, py + 10);
    ctx.closePath();
    ctx.fillStyle = i % 2 ? color : shade(color, -0.2);
    ctx.fill();
    ink(ctx, 1.6);
    // a stripe in the camp's gold
    ctx.strokeStyle = "#f0c868";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px + 2, py + 5);
    ctx.lineTo(px + 18, py + 5 + flap * 1.5);
    ctx.stroke();
    knob(ctx, px, py, 3.6, "#5a3b22");
  }
}

/** Straw training dummies outside the ring, more with sparring practice. */
export function drawDummies(p: Pen, stage: number, x: number, y: number, r: number): void {
  const { ctx, time } = p;
  const spots = [2.35, 0.8, 2.9];
  for (let i = 0; i < stage; i++) {
    const a = spots[i];
    const dx = x + Math.cos(a) * (r + 30);
    const dy = y + Math.sin(a) * (r + 22);
    const wob = Math.sin(time * 3 + i * 2) * 0.6;
    shadow(p, dx, dy, 18, 18, 9);
    // arms
    bar(ctx, dx - 12, dy + wob, dx + 12, dy - wob, 3, "#8a5c32");
    ctx.beginPath();
    ctx.arc(dx, dy, 8, 0, Math.PI * 2);
    ctx.fillStyle = "#e0c070";
    ctx.fill();
    ink(ctx, 2);
    // straw tufts and a target
    ctx.strokeStyle = "rgba(150,110,40,0.6)";
    ctx.lineWidth = 0.9;
    for (let k = 0; k < 5; k++) {
      const b = (k / 5) * Math.PI * 2 + i;
      ctx.beginPath();
      ctx.moveTo(dx + Math.cos(b) * 4, dy + Math.sin(b) * 4);
      ctx.lineTo(dx + Math.cos(b) * 7, dy + Math.sin(b) * 7);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(dx, dy, 3.4, 0, Math.PI * 2);
    ctx.fillStyle = "#c0452f";
    ctx.fill();
    ink(ctx, 1);
    ctx.fillStyle = "#f4e2b0";
    ctx.beginPath();
    ctx.arc(dx, dy, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
}
