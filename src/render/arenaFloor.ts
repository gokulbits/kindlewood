// Ground for the fighting ring, one look per zone: sculpted once on a background thread (see
// floors.ts) and faded in over the camp's dirt, plus a little weather and glow drawn live on top.
import { RecPath } from "./gpu/recpath";
import type { ZoneDef } from "../engine/content";
import { bakeCtx } from "./bake";
import { carveAll } from "./carving";
import { FLOOR_PAD, FLOOR_RES, THEMES, planFloor } from "./floors";
import type { ArenaTheme } from "./floors";

export { FLOOR_PAD } from "./floors";
export type { ArenaTheme } from "./floors";

export function themeFor(zone: ZoneDef): ArenaTheme {
  return THEMES[Math.min(zone.index, THEMES.indexOf("deepwild"))];
}

type G = CanvasRenderingContext2D;

export interface ArenaFloor {
  canvas: HTMLCanvasElement;
  /** false until the picture is in */
  ready: boolean;
  /** glowing lines (lava, runes) to pulse on top */
  glowPath?: Path2D;
  glowColor?: string;
  /** glowing points (crystals) */
  sparks?: Array<[number, number, number]>;
  sparkColor?: string;
}

const GLOW: Partial<Record<ArenaTheme, string>> = { cinder: "#ff7a28", spire: "#9a6ae0", starfall: "#a88ae8" };

export function bakeArenaFloor(theme: ArenaTheme, R: number): ArenaFloor {
  const px = Math.ceil((R + FLOOR_PAD) * 2 * FLOOR_RES);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = px;
  const out: ArenaFloor = { canvas, ready: false };
  void carveAll([{ kind: "floor", name: theme, w: px, h: px, seed: 0, theme, R }]).then(([{ pic }]) => {
    bakeCtx(canvas).putImageData(new ImageData(pic.data, pic.w, pic.h), 0, 0);
    out.ready = true;
  });
  const plan = planFloor(theme, R);
  if (plan.lines.length) {
    const p = new RecPath();
    for (const l of plan.lines) l.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
    out.glowPath = p;
    out.glowColor = GLOW[theme];
  }
  if (plan.points.length) {
    out.sparks = plan.points;
    out.sparkColor = GLOW[theme];
  }
  return out;
}

/** Pulsing glow for lava cracks, runes and crystals; drawn in world space centred on the ring. */
export function drawFloorGlow(ctx: G, f: ArenaFloor, x: number, y: number, t: number, alpha: number): void {
  if (!f.glowPath && !f.sparks) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalCompositeOperation = "lighter";
  if (f.glowPath && f.glowColor) {
    const pulse = 0.55 + 0.3 * Math.sin(t * 1.7) + 0.15 * Math.sin(t * 4.3);
    ctx.globalAlpha = alpha * pulse * 0.22;
    ctx.strokeStyle = f.glowColor;
    ctx.lineWidth = 6;
    ctx.lineJoin = "round";
    ctx.stroke(f.glowPath);
    ctx.globalAlpha = alpha * pulse * 0.6;
    ctx.lineWidth = 0.9;
    ctx.stroke(f.glowPath);
  }
  if (f.sparks && f.sparkColor) {
    for (const [sx, sy, ph] of f.sparks) {
      const a = alpha * (0.35 + 0.25 * Math.sin(t * 2 + ph * 10));
      const grd = ctx.createRadialGradient(sx, sy, 0, sx, sy, 16);
      grd.addColorStop(0, f.sparkColor);
      grd.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = a;
      ctx.fillStyle = grd;
      ctx.fillRect(sx - 16, sy - 16, 32, 32);
    }
  }
  ctx.restore();
}

/**
 * Weather over the ring: snow, rising embers, drifting motes or spores. Positions come from
 * the clock, so nothing is allocated per frame.
 */
export function drawWeather(ctx: G, theme: ArenaTheme, x: number, y: number, R: number, t: number, alpha: number): void {
  const spec = WEATHER[theme];
  if (!spec) return;
  ctx.save();
  ctx.translate(x, y);
  if (spec.glow) ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = spec.color;
  for (let i = 0; i < spec.n; i++) {
    const h1 = fract(Math.sin(i * 12.9898) * 43758.5453);
    const h2 = fract(Math.sin(i * 78.233) * 12345.678);
    const h3 = fract(Math.sin(i * 39.425) * 9876.543);
    const life = fract(t / spec.period + h3);
    const px = (h1 - 0.5) * 2 * R + spec.dx * life * R + Math.sin(t * 1.3 + i) * spec.wobble;
    const py = (h2 - 0.5) * 2 * R + spec.dy * life * R;
    if (px * px + py * py > R * R * 1.1) continue;
    const fade = Math.sin(life * Math.PI);
    ctx.globalAlpha = alpha * fade * spec.alpha;
    ctx.beginPath();
    ctx.arc(px, py, spec.size * (0.6 + h3 * 0.8), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

const fract = (v: number) => v - Math.floor(v);

const WEATHER: Partial<Record<ArenaTheme, { n: number; color: string; size: number; period: number; dx: number; dy: number; wobble: number; alpha: number; glow?: boolean }>> = {
  frost: { n: 46, color: "#ffffff", size: 1.4, period: 5, dx: -0.25, dy: 0.5, wobble: 4, alpha: 0.85 },
  cinder: { n: 22, color: "#ffa040", size: 1.1, period: 3.2, dx: 0.1, dy: -0.6, wobble: 3, alpha: 0.9, glow: true },
  starfall: { n: 18, color: "#d8c8ff", size: 1.2, period: 6, dx: 0, dy: -0.15, wobble: 6, alpha: 0.7, glow: true },
  spire: { n: 16, color: "#c8a0ff", size: 1, period: 7, dx: 0.05, dy: -0.2, wobble: 5, alpha: 0.6, glow: true },
  barrows: { n: 14, color: "#b8f07a", size: 1.1, period: 8, dx: 0.1, dy: -0.1, wobble: 8, alpha: 0.55, glow: true },
  deepwild: { n: 12, color: "#e8e070", size: 1, period: 6, dx: 0.1, dy: -0.05, wobble: 7, alpha: 0.6, glow: true },
  briar: { n: 10, color: "#f4e8b0", size: 0.9, period: 9, dx: 0.3, dy: 0.05, wobble: 6, alpha: 0.5 },
};
