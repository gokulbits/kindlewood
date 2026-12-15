// Stations fill out as the player invests in them: log piles at the tree, carts at the rocks,
// a longer dock and a boat at the pond, racks at the workbench, a taller chimney at the forge,
// banners round the arena. Everything here is seen from above, like the rest of the camp.
import type { GameState } from "../engine/state";
import { shade } from "./atlas";
import type { Pen } from "./homestead";

const lvl = (s: GameState, id: string) => s.upgrades[id] ?? 0;
const bld = (s: GameState, id: string) => s.buildings[id] ?? 0;

/** 0-3 from how many levels went into a station's two shop upgrades. */
export function upgradeStage(s: GameState, ids: string[]): number {
  const n = ids.reduce((a, id) => a + lvl(s, id), 0);
  return n >= 25 ? 3 : n >= 10 ? 2 : n >= 3 ? 1 : 0;
}

function shadow(p: Pen, x: number, y: number, w: number, h: number, r = 4): void {
  p.ctx.fillStyle = "rgba(20,12,4,0.28)";
  p.ctx.beginPath();
  p.ctx.roundRect(x - w / 2 + 3, y - h / 2 + 4, w, h, r);
  p.ctx.fill();
}

/** A log seen from above: bark sides, pale cut end. */
function log(p: Pen, x: number, y: number, len: number, r: number, bark: string): void {
  const { ctx } = p;
  ctx.fillStyle = bark;
  ctx.beginPath();
  ctx.roundRect(x - len / 2, y - r, len, r * 2, r);
  ctx.fill();
  ctx.strokeStyle = "rgba(20,12,4,0.55)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = shade(bark, -0.25);
  ctx.beginPath();
  ctx.moveTo(x - len / 2 + 4, y - r * 0.3);
  ctx.lineTo(x + len / 2 - 6, y - r * 0.3);
  ctx.stroke();
  ctx.fillStyle = "#e2c48f";
  ctx.beginPath();
  ctx.ellipse(x + len / 2 - 1, y, r * 0.45, r * 0.92, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#b08a55";
  ctx.beginPath();
  ctx.ellipse(x + len / 2 - 1, y, r * 0.22, r * 0.45, 0, 0, Math.PI * 2);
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
    for (let i = 0; i < per; i++) log(p, x + r * 2, y + (i - (per - 1) / 2) * 9.2 - r * 2, 46, 4.6, shade(bark, 0.06 * r));
    left -= per;
  }
  // a bigger shed gets a chopping block with an axe in it
  if (n >= 5) {
    const { ctx } = p;
    ctx.fillStyle = "#7a5230";
    ctx.beginPath();
    ctx.arc(x - 38, y + 6, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c9a26e";
    ctx.beginPath();
    ctx.arc(x - 38, y + 6, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#8a5a33";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 38, y + 6);
    ctx.lineTo(x - 52, y - 4);
    ctx.stroke();
  }
}

/** Ore cart on a short run of rails; more track and a lantern as mining is upgraded. */
export function drawMineCart(p: Pen, stage: number, x: number, y: number, ore: string, metal: string | null): void {
  if (stage <= 0) return;
  const { ctx } = p;
  const rail = 30 + stage * 22;
  if (stage >= 2) {
    ctx.strokeStyle = "#6b4a2b";
    ctx.lineWidth = 3;
    for (let k = -rail / 2; k <= rail / 2; k += 9) {
      ctx.beginPath();
      ctx.moveTo(x - 9, y + k);
      ctx.lineTo(x + 9, y + k);
      ctx.stroke();
    }
    ctx.strokeStyle = "#7d858c";
    ctx.lineWidth = 1.6;
    for (const dx of [-6, 6]) {
      ctx.beginPath();
      ctx.moveTo(x + dx, y - rail / 2);
      ctx.lineTo(x + dx, y + rail / 2);
      ctx.stroke();
    }
  }
  const carts = stage >= 3 ? 2 : 1;
  for (let c = 0; c < carts; c++) {
    const cy = y + (c - (carts - 1) / 2) * 30 + Math.sin(p.time * 0.4 + c) * (stage >= 2 ? 6 : 0);
    shadow(p, x, cy, 22, 26, 4);
    ctx.fillStyle = metal ?? "#6e6a66";
    ctx.beginPath();
    ctx.roundRect(x - 11, cy - 13, 22, 26, 4);
    ctx.fill();
    ctx.strokeStyle = "rgba(20,14,8,0.75)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#2c2622";
    ctx.fillRect(x - 8, cy - 10, 16, 20);
    // heaped ore
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = shade(ore, (i % 3) * 0.12 - 0.1);
      ctx.beginPath();
      ctx.arc(x - 5 + (i % 3) * 5, cy - 5 + Math.floor(i / 3) * 9, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (stage >= 3) {
    // lantern post
    const lx = x + 20;
    const ly = y - rail / 2 - 4;
    ctx.fillStyle = "#4a3320";
    ctx.beginPath();
    ctx.arc(lx, ly, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "lighter";
    const g = ctx.createRadialGradient(lx, ly, 1, lx, ly, 26);
    g.addColorStop(0, `rgba(255,200,110,${0.45 + Math.sin(p.time * 5) * 0.05})`);
    g.addColorStop(1, "rgba(255,170,60,0)");
    ctx.fillStyle = g;
    ctx.fillRect(lx - 26, ly - 26, 52, 52);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#ffd89a";
    ctx.beginPath();
    ctx.arc(lx, ly, 2, 0, Math.PI * 2);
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
  ctx.fillStyle = "rgba(10,30,40,0.25)";
  ctx.fillRect(x - 20 + 5, y + 5, 40, len);
  for (let k = 0; k < len; k += 6) {
    ctx.fillStyle = (k / 6) % 2 ? "#a77a4b" : "#9a6f43";
    ctx.fillRect(x - 20, y + k, 40, 5.4);
  }
  ctx.strokeStyle = "rgba(40,24,10,0.6)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x - 20, y, 40, len);
  // posts at the far corners
  ctx.fillStyle = "#5a3b22";
  for (const dx of [-20, 20]) {
    ctx.beginPath();
    ctx.arc(x + dx, y + len - 2, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A little rowboat tied up beside the dock, rocking on the water. */
export function drawBoat(p: Pen, x: number, y: number): void {
  const { ctx, time } = p;
  const bob = Math.sin(time * 1.1) * 1.5;
  const tilt = Math.sin(time * 0.8) * 0.05;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.rotate(0.25 + tilt);
  ctx.fillStyle = "rgba(10,30,40,0.25)";
  ctx.beginPath();
  ctx.ellipse(4, 5, 13, 30, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7a4e2c";
  ctx.beginPath();
  ctx.moveTo(0, -30);
  ctx.quadraticCurveTo(14, -14, 12, 18);
  ctx.quadraticCurveTo(0, 28, -12, 18);
  ctx.quadraticCurveTo(-14, -14, 0, -30);
  ctx.fill();
  ctx.strokeStyle = "#3e2614";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "#a67748";
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.quadraticCurveTo(9, -10, 8, 15);
  ctx.quadraticCurveTo(0, 22, -8, 15);
  ctx.quadraticCurveTo(-9, -10, 0, -24);
  ctx.fill();
  ctx.fillStyle = "#6b4226";
  for (const by of [-8, 8]) ctx.fillRect(-9, by, 18, 3.5);
  // oars shipped along the sides
  ctx.strokeStyle = "#c9a26e";
  ctx.lineWidth = 1.6;
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sx * 5, -14);
    ctx.lineTo(sx * 6, 16);
    ctx.stroke();
  }
  ctx.restore();
}

/** Smokehouse rack on the bank, a fish hanging for each level. */
export function drawFishRack(p: Pen, s: GameState, x: number, y: number, fish: string): void {
  const n = Math.min(10, bld(s, "smokehouse"));
  if (n <= 0) return;
  const { ctx, time } = p;
  const w = 20 + n * 5;
  shadow(p, x, y, w + 6, 14, 3);
  ctx.strokeStyle = "#5a3b22";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y);
  ctx.lineTo(x + w / 2, y);
  ctx.stroke();
  for (let i = 0; i < n; i++) {
    const fx = x - w / 2 + 5 + i * 5;
    const sw = Math.sin(time * 1.5 + i) * 0.15;
    ctx.save();
    ctx.translate(fx, y + 2);
    ctx.rotate(sw);
    ctx.fillStyle = shade(fish, -0.15);
    ctx.beginPath();
    ctx.ellipse(0, 6, 2, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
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
  const h = 24 + Math.min(n, 6) * 6;
  shadow(p, x, y, 10, h + 4, 3);
  ctx.fillStyle = "#6b4a2b";
  ctx.fillRect(x - 4, y - h / 2, 8, h);
  ctx.strokeStyle = "rgba(30,18,8,0.7)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x - 4, y - h / 2, 8, h);
  for (let i = 0; i < Math.min(n, 6); i++) {
    const ty = y - h / 2 + 6 + i * 6;
    const right = i % 2 === 0;
    ctx.strokeStyle = "#8a5a33";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, ty);
    ctx.lineTo(x + (right ? 12 : -12), ty);
    ctx.stroke();
    ctx.fillStyle = metal;
    // saw, chisel, mallet, plane... drawn as their heads
    if (i % 3 === 0) ctx.fillRect(x + (right ? 10 : -16), ty - 3, 6, 6);
    else if (i % 3 === 1) ctx.fillRect(x + (right ? 11 : -14), ty - 1, 3, 2.5);
    else {
      ctx.beginPath();
      ctx.moveTo(x + (right ? 8 : -8), ty - 1);
      ctx.lineTo(x + (right ? 20 : -20), ty - 3);
      ctx.lineTo(x + (right ? 20 : -20), ty + 2);
      ctx.closePath();
      ctx.fill();
    }
  }
  // a saw horse with a board on it once the shop is well set up
  if (n >= 3) {
    const sx = x;
    const sy = y + h / 2 + 22;
    shadow(p, sx, sy, 38, 12, 2);
    ctx.strokeStyle = "#5a3b22";
    ctx.lineWidth = 2.5;
    for (const dx of [-14, 14]) {
      ctx.beginPath();
      ctx.moveTo(sx + dx - 5, sy - 6);
      ctx.lineTo(sx + dx + 5, sy + 6);
      ctx.moveTo(sx + dx + 5, sy - 6);
      ctx.lineTo(sx + dx - 5, sy + 6);
      ctx.stroke();
    }
    ctx.fillStyle = "#d2ae78";
    ctx.fillRect(sx - 20, sy - 3, 40, 6);
  }
}

/** Stack of finished planks that grows with the Sawmill. */
export function drawPlankStack(p: Pen, s: GameState, x: number, y: number, wood: string): void {
  const n = Math.min(10, bld(s, "sawmill"));
  if (n < 2) return;
  const { ctx } = p;
  const layers = Math.min(5, Math.ceil(n / 2));
  shadow(p, x, y, 40, 14 + layers * 2, 2);
  for (let i = 0; i < layers; i++) {
    ctx.fillStyle = shade(wood, 0.1 - i * 0.04);
    ctx.fillRect(x - 20 + i * 0.8, y - 6 - i * 2.2, 40, 12);
    ctx.strokeStyle = "rgba(40,24,10,0.4)";
    ctx.lineWidth = 0.8;
    ctx.strokeRect(x - 20 + i * 0.8, y - 6 - i * 2.2, 40, 12);
  }
}

/**
 * Chimney beside the furnace, taller with each Smelter level. From above a taller stack
 * shows as a bigger top and a longer shadow, with more smoke coming off it.
 */
export function drawChimney(p: Pen, s: GameState, x: number, y: number, lowFx: boolean): void {
  const n = Math.min(10, bld(s, "smelter"));
  if (n <= 0) return;
  const { ctx, time } = p;
  const size = 14 + n * 1.2;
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
  ctx.fillStyle = "#7d6f66";
  ctx.fillRect(x - size / 2, y - size / 2, size, size);
  // brick courses
  ctx.strokeStyle = "rgba(40,30,25,0.5)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x - size / 2, y - size / 2, size, size);
  ctx.strokeRect(x - size / 2 + 2.5, y - size / 2 + 2.5, size - 5, size - 5);
  ctx.fillStyle = "#1c1513";
  ctx.fillRect(x - size / 2 + 4, y - size / 2 + 4, size - 8, size - 8);
  ctx.fillStyle = `rgba(255,140,50,${0.35 + Math.sin(time * 7) * 0.1})`;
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
    const cx = x + i * 18;
    shadow(p, cx, y, 14, 14, 7);
    ctx.fillStyle = "#4a4440";
    ctx.beginPath();
    ctx.arc(cx, y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shade(metal, 0.2);
    ctx.globalAlpha = 0.85 + Math.sin(time * 4 + i) * 0.15;
    ctx.beginPath();
    ctx.arc(cx, y, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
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
    ctx.fillStyle = "rgba(20,12,4,0.3)";
    ctx.beginPath();
    ctx.arc(px + 3, py + 4, 3, 0, Math.PI * 2);
    ctx.fill();
    const flap = Math.sin(time * 4 + i * 1.3);
    ctx.fillStyle = "rgba(20,12,4,0.22)";
    ctx.beginPath();
    ctx.moveTo(px + 4, py + 5);
    ctx.lineTo(px + 26, py + 3 + flap * 3);
    ctx.lineTo(px + 26, py + 17 + flap * 3);
    ctx.lineTo(px + 4, py + 15);
    ctx.fill();
    ctx.fillStyle = i % 2 ? color : shade(color, -0.2);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + 22, py - 3 + flap * 3);
    ctx.lineTo(px + 17, py + 5 + flap * 1.5);
    ctx.lineTo(px + 22, py + 13 + flap * 3);
    ctx.lineTo(px, py + 10);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(20,12,4,0.55)";
    ctx.lineWidth = 1;
    ctx.stroke();
    // a stripe in the camp's gold
    ctx.strokeStyle = "#e8c06a";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px + 2, py + 5);
    ctx.lineTo(px + 18, py + 5 + flap * 1.5);
    ctx.stroke();
    ctx.fillStyle = "#5a3b22";
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, Math.PI * 2);
    ctx.fill();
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
    shadow(p, dx, dy, 16, 16, 8);
    ctx.strokeStyle = "#6b4a2b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(dx - 11, dy + wob);
    ctx.lineTo(dx + 11, dy - wob);
    ctx.stroke();
    ctx.fillStyle = "#d9b866";
    ctx.beginPath();
    ctx.arc(dx, dy, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#9a7a3a";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = "#b0452f";
    ctx.beginPath();
    ctx.arc(dx, dy, 3, 0, Math.PI * 2);
    ctx.stroke();
  }
}
