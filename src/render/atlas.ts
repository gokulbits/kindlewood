import { items, skills } from "../engine/content";
import { WEAR_SIZE, wearFrames } from "./wear";
import { RES, SWORD_H, SWORD_W } from "./carve";
import type { Carved, Job, Pixels } from "./carve";
import { carveAll } from "./carving";
import { grain, light, rnd, shade } from "./paint";
import { enemyFrames } from "./beasts";
import type { EnemyLook } from "./beasts";
import { bakeCtx } from "./bake";
import { PART_RES, creatureParts } from "./creatures";
import { DOG_PARTS, DOG_RES } from "./dog";
import type { Part } from "./creatures";
import { CONIFERS, TREE_SIZE, leafy } from "./foliage";
import { Relief, fbm, noise, inflate } from "./relief";
import type { Finish } from "./relief";
import { bodyFrames } from "./body";
import { anvil, bench, bucket, firepit, fishBody, furnace, hammer, jetty, logpile, stake, tent } from "./props";
import { oreChip } from "./ore";
import type { Sculpt } from "./props";

/**
 * Every sprite is drawn once at boot into a single atlas canvas and blitted with drawImage.
 * The art is procedural and top-down, so there are no image files to ship.
 */
export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
  /** anchor in atlas pixels */
  ax: number;
  ay: number;
  /** atlas pixels per sprite unit, when it isn't RES */
  res?: number;
}

type Painter = (g: CanvasRenderingContext2D, w: number, h: number) => void;

/** A sculpted sprite, `units` wide. */
const sculpted = (units: number, sculpt: Sculpt, finish?: Finish): Painter => (g, w, h) => {
  const t = new Relief(w, h, w / units);
  sculpt(t);
  t.paint(g, finish);
};

/** Sculpted at three times the size and shrunk, for thin things whose slanting edges would show as steps. */
const fine = (units: number, sculpt: Sculpt, finish?: Finish): Painter => (g, w, h) => {
  const big = document.createElement("canvas");
  big.width = w * 3;
  big.height = h * 3;
  sculpted(units, sculpt, finish)(big.getContext("2d")!, big.width, big.height);
  g.imageSmoothingQuality = "high";
  g.drawImage(big, 0, 0, w, h);
};

/** A flat painting given some body. */
const raised = (units: number, paint: Painter, fat = 5): Painter => (g, w, h) => {
  paint(g, w, h);
  inflate(g, w, h, w / units, fat);
};

/** Axe lying along +x from its grip. */
/** Metal colours tools come in, one per smithing tier. Tinted tool frames are named `axe@<colour>`. */
export const METALS = [...new Set(items.filter((i) => i.category === "tools").map((i) => i.color))];

/** Swords by the metal they were forged from, as `sword@<colour>`. */
export const SWORDS = [...new Set(items.filter((i) => i.equip?.slot === "weapon").map((i) => i.color))];

/** Fine enough that the long slant of the edge doesn't show as steps. */
const SWORD_RES = 8;
const swords = ["", ...SWORDS].map((c) => ({ name: c ? `sword@${c}` : "sword", color: c || "#8d949c" }));

const TOOL_INK = "rgba(30,18,8,0.45)";

/** A wooden handle along +x from the grip to `end`, `t` thick, with a swell at the grip end. */
function haft(g: CanvasRenderingContext2D, w: number, h: number, end: number, t: number): void {
  const cy = h / 2;
  g.beginPath();
  g.moveTo(0, cy - t * 0.72);
  g.quadraticCurveTo(w * 0.05, cy - t * 0.72, w * 0.1, cy - t / 2);
  g.lineTo(end, cy - t * 0.56);
  g.lineTo(end, cy + t * 0.56);
  g.lineTo(w * 0.1, cy + t / 2);
  g.quadraticCurveTo(w * 0.05, cy + t * 0.72, 0, cy + t * 0.72);
  g.closePath();
  const grd = g.createLinearGradient(0, cy - t * 0.6, 0, cy + t * 0.6);
  grd.addColorStop(0, "#c99a62");
  grd.addColorStop(0.4, "#a3723f");
  grd.addColorStop(1, "#5c381c");
  g.fillStyle = grd;
  g.fill();
  g.lineWidth = h * 0.045;
  g.strokeStyle = TOOL_INK;
  g.stroke();
  // grain, and a worn shine along the top
  g.lineWidth = h * 0.014;
  g.strokeStyle = "rgba(70,40,18,0.5)";
  for (const [y, wob] of [[-0.12, 0.05], [0.2, -0.04]]) {
    g.beginPath();
    g.moveTo(w * 0.13, cy + t * y);
    g.bezierCurveTo(w * 0.35, cy + t * (y + wob), w * 0.55, cy + t * (y - wob), end - w * 0.04, cy + t * y);
    g.stroke();
  }
  g.strokeStyle = "rgba(255,232,190,0.4)";
  g.lineWidth = h * 0.02;
  g.beginPath();
  g.moveTo(w * 0.12, cy - t * 0.3);
  g.lineTo(end - w * 0.06, cy - t * 0.33);
  g.stroke();
  // darker where the hands have held it
  g.fillStyle = "rgba(40,22,10,0.25)";
  g.fillRect(w * 0.02, cy - t * 0.5, w * 0.14, t);
}

const paintAxe: Painter = (g, w, h) => tintAxe("#c9d1d8")(g, w, h);
/** Felling axe side on: the swing is flat, so this is how it looks from above. Bit toward -y. */
const tintAxe = (metal: string): Painter => (g, w, h) => {
  const cy = h / 2;
  haft(g, w, h, w * 0.88, h * 0.16);
  g.beginPath();
  g.moveTo(w * 0.73, cy + h * 0.2);
  g.lineTo(w * 0.73, cy - h * 0.12);
  g.quadraticCurveTo(w * 0.72, cy - h * 0.3, w * 0.63, h * 0.07);
  g.quadraticCurveTo(w * 0.8, h * 0.0, w * 0.97, h * 0.1);
  g.quadraticCurveTo(w * 0.88, cy - h * 0.28, w * 0.87, cy - h * 0.12);
  g.lineTo(w * 0.87, cy + h * 0.2);
  g.quadraticCurveTo(w * 0.8, cy + h * 0.27, w * 0.73, cy + h * 0.2);
  g.closePath();
  const grd = g.createLinearGradient(0, h * 0.05, 0, cy + h * 0.24);
  grd.addColorStop(0, shade(metal, 0.6));
  grd.addColorStop(0.2, shade(metal, 0.12));
  grd.addColorStop(0.55, metal);
  grd.addColorStop(1, shade(metal, -0.4));
  g.fillStyle = grd;
  g.fill();
  g.lineWidth = h * 0.045;
  g.strokeStyle = TOOL_INK;
  g.stroke();
  // the bevel behind the honed edge
  g.strokeStyle = "rgba(0,0,0,0.22)";
  g.lineWidth = h * 0.025;
  g.beginPath();
  g.moveTo(w * 0.67, h * 0.17);
  g.quadraticCurveTo(w * 0.8, h * 0.11, w * 0.93, h * 0.18);
  g.stroke();
  g.strokeStyle = "rgba(255,255,255,0.85)";
  g.lineWidth = h * 0.04;
  g.beginPath();
  g.moveTo(w * 0.655, h * 0.08);
  g.quadraticCurveTo(w * 0.8, h * 0.025, w * 0.955, h * 0.11);
  g.stroke();
  // a glint on the cheek
  g.fillStyle = "rgba(255,255,255,0.45)";
  g.beginPath();
  g.ellipse(w * 0.78, cy - h * 0.24, w * 0.035, h * 0.04, -0.3, 0, Math.PI * 2);
  g.fill();
};

/** One tongue of flame from above: hot white core fading to a deep orange edge. Points up (-y). */
const paintFlame: Painter = (g, w, h) => {
  const cx = w / 2;
  const tongue = (k: number, col: string) => {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(cx, h * (0.04 + (1 - k) * 0.25));
    g.bezierCurveTo(cx + w * 0.5 * k, h * 0.42, cx + w * 0.46 * k, h * 0.92, cx, h * 0.96);
    g.bezierCurveTo(cx - w * 0.46 * k, h * 0.92, cx - w * 0.5 * k, h * 0.42, cx, h * (0.04 + (1 - k) * 0.25));
    g.fill();
  };
  g.filter = `blur(${RES * 0.5}px)`;
  tongue(1, "rgba(196,52,20,0.85)");
  tongue(0.74, "rgba(246,120,36,0.95)");
  tongue(0.5, "rgba(255,190,70,1)");
  tongue(0.26, "rgba(255,240,190,1)");
  g.filter = "none";
};

/** A soft puff of woodsmoke. */
const paintSmoke: Painter = (g, w, h) => {
  const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  grd.addColorStop(0, "rgba(200,196,190,0.5)");
  grd.addColorStop(0.6, "rgba(180,176,170,0.22)");
  grd.addColorStop(1, "rgba(170,166,160,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
};

const paintGlow: Painter = (g, w, h) => {
  const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  grd.addColorStop(0, "rgba(255,190,90,0.55)");
  grd.addColorStop(1, "rgba(255,150,60,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
};

/** A broken lump of ore: a few flat faces, lit from the top left. */
const paintNugget = (color: string, seed: number): Painter => (g, w, h) => {
  const r = rnd(seed * 13 + 5);
  const cx = w / 2;
  const cy = h / 2;
  const pts: [number, number][] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r() * 0.5;
    const d = w * (0.36 + r() * 0.12);
    pts.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d]);
  }
  const outline = () => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
  };
  g.fillStyle = "rgba(25,20,16,0.85)";
  outline();
  g.lineWidth = RES * 0.9;
  g.strokeStyle = "rgba(25,20,16,0.85)";
  g.stroke();
  g.fillStyle = shade(color, -0.3);
  g.fill();
  // facets: each wedge from a off-centre peak gets its own tone
  const px = cx - w * 0.08;
  const py = cy - h * 0.1;
  for (let i = 0; i < 6; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % 6];
    const mid = Math.atan2((ay + by) / 2 - cy, (ax + bx) / 2 - cx);
    const lightness = -Math.cos(mid + Math.PI * 0.25) * 0.3;
    g.fillStyle = shade(color, lightness);
    g.beginPath();
    g.moveTo(px, py);
    g.lineTo(ax, ay);
    g.lineTo(bx, by);
    g.closePath();
    g.fill();
  }
  g.fillStyle = "rgba(255,255,255,0.55)";
  g.fillRect(px - RES * 0.6, py - RES * 0.6, RES * 1.1, RES * 1.1);
};

/** A cast bar from above: a narrower top face inside a darker sloped rim. */
const paintIngot = (color: string): Painter => (g, w, h) => {
  g.fillStyle = shade(color, -0.4);
  g.beginPath();
  g.roundRect(0, 0, w, h, RES * 0.6);
  g.fill();
  g.fillStyle = shade(color, -0.05);
  g.fillRect(w * 0.16, h * 0.22, w * 0.68, h * 0.56);
  g.fillStyle = "rgba(255,255,255,0.45)";
  g.fillRect(w * 0.2, h * 0.26, w * 0.6, h * 0.12);
};

/** A wood splinter: tapered at both ends, with a grain line. */
const paintSplinter = (color: string): Painter => (g, w, h) => {
  g.fillStyle = shade(color, -0.25);
  g.beginPath();
  g.moveTo(0, h * 0.55);
  g.quadraticCurveTo(w * 0.4, 0, w, h * 0.35);
  g.quadraticCurveTo(w * 0.6, h, 0, h * 0.55);
  g.fill();
  g.fillStyle = shade(color, 0.15);
  g.beginPath();
  g.moveTo(w * 0.1, h * 0.5);
  g.quadraticCurveTo(w * 0.45, h * 0.15, w * 0.9, h * 0.38);
  g.quadraticCurveTo(w * 0.5, h * 0.5, w * 0.1, h * 0.5);
  g.fill();
};

/** One fallen leaf, or a sprig of needles off a pine. */
const leafSculpt = (id: string, color: string): Sculpt => (t) => {
  const [r, g, b] = leafy(color);
  if (CONIFERS.has(id)) {
    const q = rnd(4);
    for (let i = 0; i < 16; i++) {
      const u = i / 15;
      const m = 0.7 + q() * 0.4;
      t.leaf(1.5 + u * 5.4, 3 + (i % 2 ? 0.7 : -0.7), 1 + u, 1.3, 0.3, (i % 2 ? 1 : -1) * 0.75, 0, 0, r * m, g * m, b * m);
    }
    return;
  }
  t.leaf(4.5, 3, 1, 3.6, 1.7, 0.12, 0.05, -0.12, r, g, b);
  t.leaf(1.2, 2.6, 0.8, 1, 0.25, 0.12, 0, 0, r * 0.5, g * 0.45, b * 0.4);
};

const paintSpark: Painter = (g, w, h) => {
  const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.3, "rgba(255,240,180,0.9)");
  grd.addColorStop(1, "rgba(255,200,80,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
};

const paintCoin: Painter = (g, w, h) => {
  g.fillStyle = "#b8860b";
  g.beginPath();
  g.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#ffd24a";
  g.beginPath();
  g.arc(w / 2, h / 2, w / 2.6, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#fff1a8";
  g.fillRect(w * 0.42, h * 0.3, w * 0.12, h * 0.4);
};

/** Soft dark blob: the shadow a cloud casts on the ground. */
const paintCloudShadow: Painter = (g, w, h) => {
  const r = rnd(3);
  for (let i = 0; i < 7; i++) {
    const x = w * (0.2 + r() * 0.6);
    const y = h * (0.3 + r() * 0.4);
    const rad = w * (0.15 + r() * 0.12);
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, "rgba(10,30,20,0.22)");
    grd.addColorStop(1, "rgba(10,30,20,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
  }
};

/** Soft round shadow, drawn under trees and rocks. */
const paintSoftShadow: Painter = (g, w, h) => {
  const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  grd.addColorStop(0, "rgba(16,28,10,0.42)");
  grd.addColorStop(0.6, "rgba(16,28,10,0.3)");
  grd.addColorStop(1, "rgba(16,28,10,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
};

const paintPick: Painter = (g, w, h) => tintPick("#9aa1a8")(g, w, h);
/** Where the pick's point ends, as a fraction of the frame from the grip and from the middle. */
export const PICK_TIP_X = 0.68;
export const PICK_TIP_Y = 0.47;
/**
 * Pickaxe side on, head across the end of the handle and curving back toward the grip like a
 * real one. Miners swing it so the -y point goes into the stone.
 */
const tintPick = (metal: string): Painter => (g, w, h) => {
  const cy = h / 2;
  haft(g, w, h, w * 0.82, h * 0.13);
  const grd = g.createLinearGradient(w * 0.66, 0, w * 0.88, 0);
  grd.addColorStop(0, shade(metal, -0.4));
  grd.addColorStop(0.5, metal);
  grd.addColorStop(1, shade(metal, 0.4));
  const arm = (side: 1 | -1) => {
    const y = (k: number) => cy + side * h * k;
    g.beginPath();
    g.moveTo(w * 0.85, y(0.08));
    g.quadraticCurveTo(w * 0.87, y(0.42), w * PICK_TIP_X, y(PICK_TIP_Y));
    g.quadraticCurveTo(w * 0.76, y(0.28), w * 0.75, y(0.08));
    g.closePath();
    g.fillStyle = grd;
    g.fill();
    g.lineWidth = h * 0.04;
    g.strokeStyle = TOOL_INK;
    g.stroke();
    g.strokeStyle = "rgba(255,255,255,0.5)";
    g.lineWidth = h * 0.022;
    g.beginPath();
    g.moveTo(w * 0.83, y(0.12));
    g.quadraticCurveTo(w * 0.845, y(0.38), w * 0.71, y(0.44));
    g.stroke();
  };
  arm(-1);
  arm(1);
  // collar round the handle
  g.beginPath();
  g.roundRect(w * 0.735, cy - h * 0.15, w * 0.125, h * 0.3, h * 0.05);
  const col = g.createLinearGradient(0, cy - h * 0.15, 0, cy + h * 0.15);
  col.addColorStop(0, shade(metal, 0.3));
  col.addColorStop(1, shade(metal, -0.45));
  g.fillStyle = col;
  g.fill();
  g.lineWidth = h * 0.04;
  g.strokeStyle = TOOL_INK;
  g.stroke();
  g.fillStyle = "rgba(255,255,255,0.4)";
  g.fillRect(w * 0.75, cy - h * 0.11, w * 0.09, h * 0.035);
};

const paintSign: Painter = (g, w, h) => {
  g.fillStyle = "#6b4a2e";
  g.fillRect(w * 0.45, h * 0.5, w * 0.1, h * 0.5);
  g.fillStyle = "#c9a26a";
  g.beginPath();
  g.roundRect(0, 0, w, h * 0.6, RES * 3);
  g.fill();
  g.fillStyle = "#8a6a40";
  g.fillRect(w * 0.15, h * 0.2, w * 0.7, RES * 2);
  g.fillRect(w * 0.15, h * 0.35, w * 0.5, RES * 2);
};

/** A drop of water: see-through, darker at the rim, with the sky in it. */
const paintDrop: Painter = (g, w, h) => {
  const r = w / 2;
  const grd = g.createRadialGradient(r * 0.9, r * 0.9, 0, r, r, r);
  grd.addColorStop(0, "rgba(176,204,212,0.35)");
  grd.addColorStop(0.7, "rgba(126,162,176,0.6)");
  grd.addColorStop(0.92, "rgba(66,100,116,0.75)");
  grd.addColorStop(1, "rgba(50,84,100,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  g.fillStyle = "rgba(246,252,255,0.95)";
  g.beginPath();
  g.ellipse(w * 0.36, h * 0.34, w * 0.13, h * 0.09, -0.7, 0, Math.PI * 2);
  g.fill();
};

/** A flying spark: a white-hot head on the +x end, cooling back along its tail. */
const paintStreak: Painter = (g, w, h) => {
  const body = (thick: number, stops: [number, string][]) => {
    const grd = g.createLinearGradient(0, 0, w, 0);
    for (const [o, c] of stops) grd.addColorStop(o, c);
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(0, h / 2);
    g.quadraticCurveTo(w * 0.7, h / 2 - thick, w - thick, h / 2 - thick);
    g.arc(w - thick, h / 2, thick, -Math.PI / 2, Math.PI / 2);
    g.quadraticCurveTo(w * 0.7, h / 2 + thick, 0, h / 2);
    g.fill();
  };
  body(h * 0.46, [[0, "rgba(180,50,10,0)"], [0.6, "rgba(230,100,24,0.4)"], [1, "rgba(255,170,70,0.65)"]]);
  body(h * 0.22, [[0.2, "rgba(255,170,80,0)"], [0.75, "rgba(255,214,140,0.9)"], [1, "rgba(255,250,232,1)"]]);
};

/** A puff of dry dust. */
const paintPoof: Painter = (g, w, h) => {
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (x / w) * 2 - 1;
      const v = (y / h) * 2 - 1;
      const r = Math.hypot(u, v);
      const k = Math.max(0, 1 - r) * Math.max(0, 1 - r - (fbm(x * 0.09, y * 0.09) - 0.5) * 0.9);
      const lit = 1 - (u + v) * 0.09;
      const i = (y * w + x) * 4;
      img.data[i] = 196 * lit;
      img.data[i + 1] = 180 * lit;
      img.data[i + 2] = 156 * lit;
      img.data[i + 3] = Math.min(1, k * 1.7) * 200;
    }
  g.putImageData(img, 0, 0);
};

/**
 * A mark pressed into whatever it's drawn over: only light and shade, so it suits any ground.
 * `deep(u, v)` is how far down, in units from the middle, under 0 for the lip thrown up round it.
 */
const pressed = (units: number, deep: (u: number, v: number) => number, burn = 0): Painter => (g, w, h) => {
  const img = g.createImageData(w, h);
  const k = units / w;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5 - w / 2) * k;
      const v = (y + 0.5 - h / 2) * k;
      const d = deep(u, v);
      const e = 0.4;
      // the sun's at the top left: the near wall of a dent is dark and its far wall catches light
      const lit = (deep(u - e, v - e) - deep(u + e, v + e)) * 0.55 - Math.max(0, d) * (0.16 + burn);
      const i = (y * w + x) * 4;
      const light = lit > 0;
      img.data[i] = light ? 255 : 22;
      img.data[i + 1] = light ? 240 : 15;
      img.data[i + 2] = light ? 212 : 9;
      img.data[i + 3] = Math.min(0.72, Math.abs(lit) * (light ? 0.4 : 0.75)) * 255;
    }
  g.putImageData(img, 0, 0);
};

const MARK = 40;
const dentAt = (d: number, deep: number) => (d < 1 ? (1 - d * d) * deep : d < 1.5 ? -(1.5 - d) * deep * 0.5 : 0);
/** What each blow leaves on the arena floor. */
const MARKS: [string, Painter][] = [
  ["mark_slash", pressed(MARK, (u, v) => {
    const along = 1 - (u / 16) ** 2;
    return along <= 0 ? 0 : dentAt(Math.abs(v - u * u * 0.018 + 1.5) / (1.5 * Math.sqrt(along) * (0.7 + noise(u * 0.7, 3) * 0.6)), 1.7) * along;
  })],
  ["mark_claw", pressed(MARK, (u, v) => {
    let d = 0;
    for (const k of [-1, 0, 1]) {
      const along = 1 - ((u - Math.abs(k) * -2) / 11) ** 2;
      if (along > 0) d += dentAt(Math.abs(v - k * (4 + u * 0.09)) / (1.15 * Math.sqrt(along)), 1.4) * along;
    }
    return d;
  })],
  ["mark_skid", pressed(MARK, (u, v) => {
    let d = 0;
    for (const k of [-1, 1]) {
      const along = 1 - ((u + k * 1.5) / 14) ** 2;
      if (along > 0) d += dentAt(Math.abs(v - k * 4 - Math.sin(u * 0.2) * 0.6) / (2 * Math.sqrt(along)), 1.1 * (0.6 + noise(u * 0.9, v * 0.5 + 7) * 0.7)) * along;
    }
    return d;
  })],
  ["mark_pit", pressed(MARK, (u, v) => dentAt(Math.hypot(u, v) / 11 + (noise(u * 0.4 + 5, v * 0.4) - 0.5) * 0.45, 2.6))],
  ["mark_burn", pressed(MARK, (u, v) => Math.max(0, 1 - Math.hypot(u, v) / 17 - (fbm(u * 0.2 + 9, v * 0.2) - 0.5) * 0.9) * 1.2, 0.8)],
];

/** Sculpted sprites come out already lit. */
const SCULPTED = /^(wear_|bench$|tent$|logpile$|firepit$|dock$|anvil$|furnace$|bucket$|stake$|chip_\w+_ore$|chip_coal$|fish_|leaf_|chest_|head_|arm_|hand|boot|hammer|sword|spark$|drop$)/;

/** Trees to a row in the pictures the forest shader reads. */
const TREES_ACROSS = 5;

/** Effects and glows stay clean; grain on them looks like dirt. */
const NO_FINISH = new Set(["glow", "cloudshadow", "softshadow", "poof", "flame", "smoke", ...MARKS.map(([n]) => n)]);

const ROCK_W = 180;
const ROCK_H = 150;

/** Every piece of every enemy, by the name its frame goes under. */
const enemyParts = (() => {
  let made: { name: string; seed: number; look: EnemyLook; part: Part }[] | null = null;
  return () => (made ??= enemyFrames().flatMap(([name, look], i) => creatureParts(look, 100 + i).map((part) => ({ name: `${name}.${part.id}`, seed: 100 + i, look, part }))));
})();

/** The sculptures slow enough to be worth a background thread, slowest first. */
function bigJobs(): Job[] {
  const jobs: Job[] = [];
  for (const sk of skills)
    if (sk.station.kind === "rock") (sk.nodes ?? []).forEach((n, seed) => jobs.push({ kind: "rock", name: `rock_${n.id}`, w: ROCK_W * RES, h: ROCK_H * RES, seed, color: n.color }));
  (skills.find((s) => s.kind === "gathering")?.nodes ?? []).forEach((n, seed) =>
    jobs.push({ kind: "tree", name: `canopy_${n.id}`, w: TREE_SIZE * RES, h: TREE_SIZE * RES, seed, id: n.id, color: n.color }));
  WILD.forEach((p, i) => jobs.push({ kind: "tree", name: p.name, w: CELL * p.size, h: CELL * p.size, seed: 40 + i, id: p.id, color: p.color }));
  for (const { name, seed, look, part } of enemyParts()) jobs.push({ kind: "part", name, w: part.w * PART_RES, h: part.h * PART_RES, seed, look, part: part.id });
  for (const p of DOG_PARTS) jobs.push({ kind: "dog", name: `dog.${p.id}`, w: p.w * DOG_RES, h: p.h * DOG_RES, seed: 0, part: p.id });
  for (const { name, color } of swords) jobs.push({ kind: "sword", name, w: SWORD_W * SWORD_RES, h: SWORD_H * SWORD_RES, seed: 0, color });
  return jobs;
}

/**
 * The wild wood round the camp: trees nobody fells and the plants under them, for the forest
 * shader only. Each has its place in the tree sheets: column, row, and how much of a cell it takes.
 */
const WILD: { name: string; id: string; color: string; at: [number, number]; size: number }[] = [
  { name: "canopy_wild_fir", id: "fir", color: "#4c7350", at: [4, 1], size: 1 },
  { name: "canopy_wild_oak", id: "wild_oak", color: "#5d7f36", at: [0, 2], size: 1 },
  { name: "under_fern", id: "fern", color: "#5d7f36", at: [1, 2], size: 0.5 },
  { name: "under_shrub", id: "shrub", color: "#5d7f36", at: [1.5, 2], size: 0.5 },
  { name: "under_bramble", id: "bramble", color: "#5d7f36", at: [1, 2.5], size: 0.5 },
  { name: "under_bracken", id: "bracken", color: "#5d7f36", at: [1.5, 2.5], size: 0.5 },
];
const CELL = TREE_SIZE * RES;
/** Rows in the tree sheets. */
const TREES_DOWN = 3;

let started: Promise<Carved[]> | null = null;

/** Get the slow sculptures going before anything else needs doing. The next atlas picks them up. */
export function startCarving(): void {
  started ??= carveAll(bigJobs());
}

export class Atlas {
  canvas: HTMLCanvasElement;
  frames = new Map<string, Frame>();
  /** every tree again, unlit, for the forest shader: colours, then slopes and heights */
  readonly leaves = document.createElement("canvas");
  readonly form = document.createElement("canvas");
  private trees = new Map<string, Frame>();
  /** when the trees, rocks and enemies are in */
  readonly ready: Promise<void>;

  constructor() {
    // no painter: one of the big sculptures, filled in when it's ready
    const defs: [string, number, number, Painter | null, number?][] = [];
    const forestry = skills.find((s) => s.kind === "gathering");
    for (const c of [this.leaves, this.form]) {
      c.width = TREE_SIZE * RES * TREES_ACROSS;
      c.height = CELL * TREES_DOWN;
    }
    (forestry?.nodes ?? []).forEach((n) =>
      defs.push([`canopy_${n.id}`, TREE_SIZE, TREE_SIZE, null]));
    // tools are small but held up close, so they get extra pixels for the shading
    const TOOL_RES = 4;
    const BODY_RES = 4;
    defs.push(["axe", 26, 12, paintAxe, TOOL_RES]);
    defs.push(["hammer", 20, 10, sculpted(20, hammer("#8f979e"), { turns: true }), TOOL_RES]);
    for (const [name, w, h, sculpt] of bodyFrames()) defs.push([name, w, h, (name.startsWith("boot") || name.startsWith("hand") ? fine : sculpted)(w, sculpt, { turns: true }), BODY_RES]);
    defs.push(["bench", 176, 96, sculpted(176, bench), 3]);
    defs.push(["tent", 70, 56, sculpted(70, tent), 3]);
    defs.push(["logpile", 50, 40, sculpted(50, logpile), 3]);
    defs.push(["firepit", 72, 72, sculpted(72, firepit), 3]);
    defs.push(["flame", 20, 34, paintFlame]);
    defs.push(["smoke", 40, 40, paintSmoke]);
    defs.push(["glow", 120, 120, paintGlow]);
    defs.push(["spark", 16, 16, paintSpark]);
    defs.push(["coin", 12, 12, paintCoin]);
    defs.push(["cloudshadow", 220, 140, paintCloudShadow]);
    for (const it of items) {
      const woody = it.category === "logs" || it.category === "planks" || it.category === "goods";
      if (it.id.endsWith("_ore") || it.id === "coal") defs.push([`chip_${it.id}`, 7, 7, sculpted(7, oreChip(it.color, it.id.length), { turns: true }), 5]);
      else if (it.category === "bars") defs.push([`chip_${it.id}`, 9, 5, paintIngot(it.color)]);
      else defs.push([`chip_${it.id}`, woody ? 9 : 7, woody ? 4 : 7, woody ? paintSplinter(it.color) : paintNugget(it.color, it.id.length)]);
    }
    for (const n of forestry?.nodes ?? []) defs.push([`leaf_${n.id}`, 9, 6, sculpted(9, leafSculpt(n.id, n.color), { turns: true }), 4]);
    for (const sk of skills) {
      if (sk.station.kind === "rock") for (const n of sk.nodes ?? []) defs.push([`rock_${n.id}`, ROCK_W, ROCK_H, null]);
      if (sk.station.kind === "pond") for (const n of sk.nodes ?? []) defs.push([`fish_${n.id}`, 30, 14, sculpted(30, fishBody(n.color), { turns: true }), 3]);
    }
    const joints = new Map<string, Part>();
    for (const { name, part } of enemyParts()) {
      defs.push([name, part.w, part.h, null, PART_RES]);
      joints.set(name, part);
    }
    for (const p of DOG_PARTS) {
      defs.push([`dog.${p.id}`, p.w, p.h, null, DOG_RES]);
      joints.set(`dog.${p.id}`, p);
    }
    // boots and gloves are worn on the feet and hands themselves (see body.ts)
    for (const [name, paint] of wearFrames()) if (!/boots$|gloves$/.test(name)) defs.push([name, WEAR_SIZE, WEAR_SIZE, raised(WEAR_SIZE, paint, 1.6), 4]);
    for (const { name } of swords) defs.push([name, SWORD_W, SWORD_H, null, SWORD_RES]);
    defs.push(["pick", 24, 14, paintPick, TOOL_RES]);
    for (const c of METALS) {
      defs.push([`axe@${c}`, 26, 12, tintAxe(c), TOOL_RES]);
      defs.push([`pick@${c}`, 24, 14, tintPick(c), TOOL_RES]);
      defs.push([`hammer@${c}`, 20, 10, sculpted(20, hammer(c), { turns: true }), TOOL_RES]);
    }
    defs.push(["dock", 40, 90, sculpted(40, jetty), 3]);
    defs.push(["anvil", 66, 58, sculpted(66, anvil), 3]);
    defs.push(["furnace", 104, 80, sculpted(104, furnace), 3]);
    defs.push(["bucket", 26, 26, sculpted(26, bucket), 4]);
    defs.push(["stake", 16, 16, sculpted(16, stake), 5]);
    defs.push(["sign", 40, 30, paintSign]);
    defs.push(["drop", 5, 5, paintDrop, 5]);
    defs.push(["streak", 14, 4, paintStreak, 5]);
    defs.push(["poof", 40, 40, paintPoof]);
    defs.push(["softshadow", 100, 100, paintSoftShadow]);
    for (const [name, paint] of MARKS) defs.push([name, MARK, MARK, paint]);

    // shelf packing, tallest first so the shelves fill up: plenty of phones stop at 4096 pixels
    defs.sort((a, b) => b[2] * (b[4] ?? RES) - a[2] * (a[4] ?? RES));
    const W = 2048;
    const pad = 2;
    let x = 0;
    let y = 0;
    let rowH = 0;
    const placed: [string, number, number, number, number, Painter | null, number, number, number][] = [];
    for (const [name, w0, h0, paint, res = RES] of defs) {
      const w = w0 * res;
      const h = h0 * res;
      if (x + w > W) {
        x = 0;
        y += rowH + pad;
        rowH = 0;
      }
      placed.push([name, x, y, w, h, paint, w0, h0, res]);
      x += w + pad;
      rowH = Math.max(rowH, h);
    }
    this.canvas = document.createElement("canvas");
    this.canvas.width = W;
    this.canvas.height = y + rowH;
    const ctx = bakeCtx(this.canvas);
    for (const [name, fx, fy, w, h, paint, w0, h0, res] of placed) {
      // paint each sprite on its own CPU-side canvas: reading pixels back from the big
      // GPU-backed atlas for the grain pass was the slow part of boot
      // tools pivot at their grip, everything else at the centre
      const base = name.split("@")[0];
      const grip = base === "axe" || base === "hammer" || base === "pick";
      this.frames.set(name, { x: fx, y: fy, w, h, ax: grip ? 0 : w / 2, ay: h / 2, ...(res !== RES ? { res } : {}) });
      const joint = joints.get(name);
      if (joint) {
        const f = this.frames.get(name)!;
        f.ax = (joint.turns ? joint.ax : joint.w - joint.ax) * res;
        f.ay = joint.ay * res;
      }
      if (base === "sword") this.frames.get(name)!.ax = 5.6 * res;
      if (!paint) continue;
      const finish = w0 >= 40 && h0 >= 24 && !NO_FINISH.has(name) && !SCULPTED.test(name);
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d", { willReadFrequently: finish || base.startsWith("wear_") })!;
      paint(g, w, h);
      // bigger props get the same light and grain so everything sits in one painted world
      if (finish) {
        light(g, w, h, 0.7);
        grain(g, w, h, rnd(fx * 3 + fy), 16);
      }
      ctx.drawImage(c, fx, fy);
    }
    this.ready = (started ?? carveAll(bigJobs())).then((all) => this.place(all));
    started = null;
  }

  /** Put the big sculptures in the places kept for them. */
  private place(all: Carved[]): void {
    const put = (c: HTMLCanvasElement, p: Pixels, x: number, y: number) => bakeCtx(c).putImageData(new ImageData(p.data, p.w, p.h), x, y);
    const order = bigJobs().map((j) => j.name);
    for (const { name, pic, edge, leaves, form } of all) {
      const wild = WILD.find((p) => p.name === name);
      if (wild && leaves && form) {
        const x = wild.at[0] * CELL;
        const y = wild.at[1] * CELL;
        put(this.leaves, leaves, x, y);
        put(this.form, form, x, y);
        this.trees.set(name, { x, y, w: pic.w, h: pic.h, ax: pic.w / 2, ay: pic.h / 2, res: pic.w / TREE_SIZE });
        continue;
      }
      const f = this.frames.get(name)!;
      put(this.canvas, pic, f.x, f.y);
      if (edge) this.edges.set(name, edge);
      if (!leaves || !form) continue;
      const i = order.filter((n) => n.startsWith("canopy_")).indexOf(name);
      const x = (i % TREES_ACROSS) * pic.w;
      const y = Math.floor(i / TREES_ACROSS) * pic.h;
      put(this.leaves, leaves, x, y);
      put(this.form, form, x, y);
      this.trees.set(name, { ...f, x, y });
    }
  }

  /** Where a tree sits in `leaves` and `form`. */
  tree(name: string): Frame | undefined {
    return this.trees.get(name) ?? this.trees.get(this.deepAlias(name) ?? "");
  }

  private edges = new Map<string, number[]>();

  /** How far a sprite's solid edge is from its centre in direction `a`, at scale 1. */
  edge(name: string, a: number): number | undefined {
    const prof = this.edges.get(name) ?? this.edges.get(this.deepAlias(name) ?? "");
    if (!prof) return undefined;
    const n = prof.length;
    const t = ((((a / (Math.PI * 2)) * n) % n) + n) % n;
    const i = Math.floor(t);
    const f = t - i;
    return (prof[i] * (1 - f) + prof[(i + 1) % n] * f) / RES;
  }

  /** Draw a frame at (x, y); scale 1 = the sprite's design size in CSS pixels. */
  /** Called after every draw, so a renderer can send some frames (flames, sparks) somewhere else too. */
  echo: ((ctx: CanvasRenderingContext2D, name: string, x: number, y: number, scale: number, rot: number, alpha: number) => void) | null = null;

  draw(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, scale = 1, rot = 0, alpha = 1): void {
    this.paint(ctx, name, x, y, scale, rot, alpha);
    if (this.echo) this.echo(ctx, name, x, y, scale, rot, alpha);
  }

  /** Deepwild trees, rocks and fish have no art of their own, so they borrow the top regular tier's. */
  private deepAlias(name: string): string | undefined {
    const m = /^(canopy|rock|fish|leaf|chip)_deep_([a-z_]+?)_\d+$/.exec(name);
    const last = m && skills.find((k) => k.id === m[2])?.nodes?.at(-1);
    if (!m || !last) return undefined;
    return m[1] === "chip" ? `chip_${last.item}` : `${m[1]}_${last.id}`;
  }

  /** Where a sprite sits in the atlas. */
  frame(name: string): Frame | undefined {
    let f = this.frames.get(name);
    if (!f) {
      const alias = this.deepAlias(name);
      f = alias ? this.frames.get(alias) : undefined;
      if (f) this.frames.set(name, f);
    }
    return f;
  }

  paint(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, scale = 1, rot = 0, alpha = 1): void {
    const f = this.frame(name);
    if (!f) return;
    const k = scale / (f.res ?? RES);
    if (rot === 0) {
      if (alpha !== 1) ctx.globalAlpha = alpha;
      ctx.drawImage(this.canvas, f.x, f.y, f.w, f.h, x - f.ax * k, y - f.ay * k, f.w * k, f.h * k);
      if (alpha !== 1) ctx.globalAlpha = 1;
      return;
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.drawImage(this.canvas, f.x, f.y, f.w, f.h, -f.ax * k, -f.ay * k, f.w * k, f.h * k);
    ctx.restore();
  }
}
