// Stations fill out as the player invests in them: log piles at the tree, carts at the rocks,
// a longer dock and a boat at the pond, racks at the workbench, a taller chimney at the forge,
// banners and a lookout by the arena. The things themselves are sculpted in props.ts.
import type { GameState } from "../engine/state";
import { shade } from "./paint";
import type { Pen } from "./homestead";
import { boat, cart, chimney, crossbar, crucible, dockEnd, dummy, hungFish, lookoutHeight, lookoutPost, plankStack, prop, rails, sawhorse, toolRack, vapour, woodpile } from "./props";
import { flag, line, shadow as footShade, stand } from "./works";

const lvl = (s: GameState, id: string) => s.upgrades[id] ?? 0;
const bld = (s: GameState, id: string) => s.buildings[id] ?? 0;

/** 0-3 from how many levels went into a station's two shop upgrades. */
export function upgradeStage(s: GameState, ids: string[]): number {
  const n = ids.reduce((a, id) => a + lvl(s, id), 0);
  return n >= 25 ? 3 : n >= 10 ? 2 : n >= 3 ? 1 : 0;
}

function shadow(p: Pen, x: number, y: number, w: number, h: number, r = 4): void {
  p.ctx.fillStyle = "rgba(20,12,4,0.24)";
  p.ctx.beginPath();
  p.ctx.roundRect(x - w / 2 + 3, y - h / 2 + 4, w, h, r);
  p.ctx.fill();
}

/** Woodpile by the tree: one more log for each Lumber Shed level, stacked in a pyramid. */
export function drawWoodpile(p: Pen, s: GameState, x: number, y: number, bark: string): void {
  const n = bld(s, "lumber_shed");
  if (n <= 0) return;
  const rows = n >= 6 ? 3 : n >= 3 ? 2 : 1;
  shadow(p, x, y, 52, 14 + rows * 9, 6);
  // a bigger shed gets a chopping block with an axe in it
  prop(p.ctx, `woodpile|${n}|${bark}`, 78, 52, x - 11, y, woodpile(Math.min(n, 9), bark, n >= 5));
}

/** Ore cart on a short run of rails; more track and a lantern as mining is upgraded. */
export function drawMineCart(p: Pen, stage: number, x: number, y: number, ore: string, metal: string | null): void {
  if (stage <= 0) return;
  const { ctx } = p;
  const rail = 30 + stage * 22;
  if (stage >= 2) prop(ctx, `rails${rail}`, 28, rail + 12, x, y, rails(rail));
  const carts = stage >= 3 ? 2 : 1;
  for (let c = 0; c < carts; c++) {
    const cy = y + (c - (carts - 1) / 2) * 30 + Math.sin(p.time * 0.4 + c) * (stage >= 2 ? 6 : 0);
    shadow(p, x, cy, 26, 29, 5);
    prop(ctx, `cart|${metal}|${ore}`, 36, 40, x, cy, cart(metal ?? "#6e6a66", ore));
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
    ctx.beginPath();
    ctx.arc(lx, ly, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = "#33271c";
    ctx.fill();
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
  prop(ctx, `dock${len}`, 48, len + 6, x, y + len / 2 + 1, dockEnd(len));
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
  prop(ctx, "boat", 34, 66, 0, 0, boat);
  ctx.restore();
}

/** Smokehouse rack on the bank, a fish hanging for each level. */
export function drawFishRack(p: Pen, s: GameState, x: number, y: number, fish: string): void {
  const n = Math.min(10, bld(s, "smokehouse"));
  if (n <= 0) return;
  const { ctx, time } = p;
  const w = 22 + n * 6;
  // only the bar and the fish throw any shade; there's nothing between them
  shadow(p, x, y, w + 8, 5, 2);
  ctx.fillStyle = "rgba(20,12,4,0.2)";
  for (let i = 0; i < n; i++) {
    ctx.beginPath();
    ctx.ellipse(x - w / 2 + 10 + i * 6, y + 15, 2.6, 8, -0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  prop(ctx, `crossbar${w}`, w + 14, 14, x, y, crossbar(w));
  for (let i = 0; i < n; i++) {
    ctx.save();
    ctx.translate(x - w / 2 + 6 + i * 6, y + 1);
    ctx.rotate(Math.sin(time * 1.5 + i) * 0.15);
    prop(ctx, `hungfish|${fish}`, 8, 20, 0, 9, hungFish(fish), undefined, 4);
    ctx.restore();
  }
  // a thin curl of smoke over it
  for (let k = 0; k < 3; k++) {
    const u = (time * 0.25 + k / 3) % 1;
    vapour(ctx, "205,200,194", x + Math.sin(time + k) * 4, y - 6 - u * 26, 7 + u * 13, 0.34 * (1 - u) * Math.min(1, u * 6), k * 2 + u);
  }
}

/** Tool rack on a post: one tool more for each Sawmill level, in the camp's metal. */
export function drawToolRack(p: Pen, s: GameState, x: number, y: number, metal: string): void {
  const n = Math.min(10, bld(s, "sawmill"));
  if (n <= 0) return;
  const tools = Math.min(n, 6);
  const h = 26 + tools * 6;
  shadow(p, x, y, 12, h + 4, 3);
  prop(p.ctx, `toolrack|${tools}|${metal}`, 56, h + 12, x, y, toolRack(tools, metal));
  // a saw horse with a board on it once the shop is well set up
  if (n < 3) return;
  const sy = y + h / 2 + 24;
  shadow(p, x, sy, 42, 14, 2);
  prop(p.ctx, "sawhorse", 50, 22, x, sy, sawhorse);
}

/** Stack of finished planks that grows with the Sawmill. */
export function drawPlankStack(p: Pen, s: GameState, x: number, y: number, wood: string): void {
  const n = Math.min(10, bld(s, "sawmill"));
  if (n < 2) return;
  const layers = Math.min(5, Math.ceil(n / 2));
  shadow(p, x, y, 42, 14 + layers * 2, 3);
  prop(p.ctx, `planks|${layers}|${wood}`, 52, 34, x, y, plankStack(layers, wood));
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
  prop(ctx, `chimney${n}`, size + 8, size + 8, x, y, chimney(size));
  ctx.fillStyle = `rgba(255,140,50,${0.4 + Math.sin(time * 7) * 0.1})`;
  ctx.fillRect(x - size / 2 + 6, y - size / 2 + 6, size - 12, size - 12);
  if (lowFx) return;
  const puffs = 3 + Math.floor(n / 3);
  for (let k = 0; k < puffs; k++) {
    const u = (time * 0.3 + k / puffs) % 1;
    vapour(ctx, "92,86,82", x + u * 30 + Math.sin(time + k) * 4, y - u * 40, 9 + u * 20, 0.62 * (1 - u) * Math.min(1, u * 7), k * 1.9 + u);
  }
}

/** Crucibles of molten metal lined up by the forge, one per three Smelter levels. */
export function drawCrucibles(p: Pen, s: GameState, x: number, y: number, metal: string): void {
  const n = Math.min(3, Math.floor(bld(s, "smelter") / 3));
  const { ctx, time } = p;
  for (let i = 0; i < n; i++) {
    const cx = x + i * 19;
    shadow(p, cx, y, 16, 16, 8);
    prop(ctx, "crucible", 22, 22, cx, y, crucible, undefined, 4);
    ctx.globalCompositeOperation = "lighter";
    const g = ctx.createRadialGradient(cx, y, 1, cx, y, 14);
    g.addColorStop(0, "rgba(255,170,80,0.35)");
    g.addColorStop(1, "rgba(255,120,40,0)");
    ctx.fillStyle = g;
    ctx.fillRect(cx - 14, y - 14, 28, 28);
    ctx.globalCompositeOperation = "source-over";
    // molten metal: hottest in the middle, crusting at the rim. The centre stays put, since the
    // GPU canvas bakes a texture for every new offset
    const pool = ctx.createRadialGradient(cx, y, 0, cx, y, 5.4);
    pool.addColorStop(0, "#fff2cc");
    pool.addColorStop(0.35, "#ffc061");
    pool.addColorStop(0.75, "#d9691f");
    pool.addColorStop(1, "#5a2412");
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.arc(cx, y, 5.2, 0, Math.PI * 2);
    ctx.fill();
    // skin forming on top in the metal's own colour, drifting round
    ctx.fillStyle = shade(metal, -0.1);
    ctx.globalAlpha = 0.5;
    for (let j = 0; j < 3; j++) {
      const a = time * 0.35 + i + j * 2.1;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * 3.3, y + Math.sin(a) * 3.3, 1.7, 0.8, a + 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

/** Banners on poles round the arena, one per Lookout Post level, fluttering in the wind. */
export function drawBanners(p: Pen, s: GameState, x: number, y: number, r: number, color: string): void {
  const n = Math.min(10, bld(s, "watchtower"));
  const { ctx, time } = p;
  for (let i = 0; i < n; i++) {
    // spread round the rim, skipping the bottom where the path comes in
    const a = -Math.PI / 2 + (i - (n - 1) / 2) * (Math.PI * 1.5 / Math.max(n, 6));
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    const flap = Math.sin(time * 4 + i * 1.3);
    ctx.fillStyle = "rgba(20,12,4,0.16)";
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
    // folds: a dip in shade and a crest in the light, running out with the flap
    for (let f = 0; f < 3; f++) {
      const u = (time * 0.9 + f / 3 + i * 0.2) % 1;
      ctx.fillStyle = f % 2 ? `rgba(255,235,200,${0.16 * Math.sin(u * Math.PI)})` : `rgba(20,6,2,${0.3 * Math.sin(u * Math.PI)})`;
      ctx.fillRect(px + 1 + u * 13, py + flap * u * 2, 3.4, 10);
    }
    // a stripe in the camp's gold
    ctx.strokeStyle = "#b8913f";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px + 2, py + 5);
    ctx.lineTo(px + 18, py + 5 + flap * 1.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = "#4a3321";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px - 0.7, py - 0.7, 1.9, 0, Math.PI * 2);
    ctx.fillStyle = "#8b6b47";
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
    shadow(p, dx, dy, 18, 18, 9);
    ctx.save();
    ctx.translate(dx, dy);
    ctx.rotate(wob * 0.05);
    prop(ctx, "dummy", 30, 30, 0, 0, dummy, undefined, 4);
    ctx.restore();
  }
}

/** The Lookout Post's lantern, once it has one: where it hangs, and how far over the ground. */
export function lookoutLamp(s: GameState, x: number, y: number): { x: number; y: number; h: number } | null {
  const n = bld(s, "watchtower");
  const h = lookoutHeight(n) + 16;
  return n >= 7 ? { x, y: y - h, h } : null;
}

/** The Lookout Post off the yard's corner, taller with every level. */
export function drawLookout(p: Pen, s: GameState, x: number, y: number): void {
  const n = Math.min(10, bld(s, "watchtower"));
  if (n <= 0) return;
  footShade(p.ctx, x, y + 2, 24, 9);
  stand(p.ctx, `lookout${n}`, x, y, () => lookoutPost(n));
  const lamp = lookoutLamp(s, x, y);
  if (!lamp) return;
  p.ctx.fillStyle = "rgba(255,196,104,0.95)";
  p.ctx.fillRect(lamp.x - 2, lamp.y - 2.4, 4, 4.8);
  p.ctx.fillStyle = "rgba(255,244,206,0.9)";
  p.ctx.fillRect(lamp.x - 0.8, lamp.y - 1.4, 1.6, 3);
}

/** A pennant on its peak at the last level. */
export function drawLookoutFlag(p: Pen, s: GameState, x: number, y: number, color: string): void {
  if (bld(s, "watchtower") < 10) return;
  const top = y - lookoutHeight(10) - 37;
  line(p.ctx, x, top, x, top - 15, "#2f2a26", 1.3);
  flag(p.ctx, x, top - 15, 17, 8, p.time * 1.6, color, true);
}
