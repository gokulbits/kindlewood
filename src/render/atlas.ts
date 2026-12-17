import { items, skills } from "../engine/content";
import { WEAR_SIZE, wearFrames } from "./wear";
import { blobPath, grain, light } from "./paint";
import { enemyFrames, paintEnemy } from "./beasts";
import { bakeCtx } from "./bake";

/** Enemy sprites are painted on this many world units square. */
export const ENEMY_SIZE = 64;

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

const RES = 2; // atlas pixels per sprite unit, keeps things crisp on hi-dpi

export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

export function rnd(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const CONIFERS = new Set(["pine", "frostpine"]);
const GLOWING: Record<string, string> = { emberwood: "#ffd27a", starwood: "#fff6c8", heartwood: "#ffc2cf" };

/** Tree seen from above, painted: leafy clumps with a dark rim, leaf texture and soft top-left light. */
function paintCanopy(id: string, color: string, seed: number): Painter {
  return (g, w, h) => {
    const r = rnd(seed * 97 + 13);
    const cx = w / 2;
    const cy = h / 2;
    const R = w * 0.44;
    if (CONIFERS.has(id)) paintConifer(g, cx, cy, R, color, r, id === "frostpine");
    else paintBroadleaf(g, cx, cy, R, color, r, id);
    const glow = GLOWING[id];
    if (glow) {
      // little lit fruits or embers caught in the leaves
      for (let i = 0; i < 26; i++) {
        const a = r() * Math.PI * 2;
        const d = Math.sqrt(r()) * R * 0.85;
        const x = cx + Math.cos(a) * d;
        const y = cy + Math.sin(a) * d;
        const rad = RES * (0.9 + r() * 1.3);
        const grd = g.createRadialGradient(x, y, 0, x, y, rad * 2.6);
        grd.addColorStop(0, glow);
        grd.addColorStop(0.3, glow);
        grd.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = grd;
        g.beginPath();
        g.arc(x, y, rad * 2.6, 0, Math.PI * 2);
        g.fill();
      }
    }
  };
}

function paintBroadleaf(g: CanvasRenderingContext2D, cx: number, cy: number, R: number, color: string, r: () => number, id: string): void {
  // clumps: one big crown made of overlapping leafy lumps
  const clumps: [number, number, number][] = [[cx, cy, R * 0.62]];
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + r() * 0.5;
    const d = R * (0.42 + r() * 0.16);
    clumps.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d, R * (0.3 + r() * 0.12)]);
  }
  for (let i = 0; i < 6; i++) {
    const a = r() * Math.PI * 2;
    const d = R * r() * 0.35;
    clumps.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d, R * (0.26 + r() * 0.1)]);
  }
  const lumpy = (x: number, y: number, rad: number, grow: number, seed: number) => {
    const rr = rnd(seed);
    g.beginPath();
    blobPath(g, x, y, rad + grow, rr, 11, 0.28);
  };
  // dark rim, then the crown in shadow tone
  const outline = shade(color, -0.68);
  clumps.forEach(([x, y, rad], i) => {
    g.fillStyle = outline;
    lumpy(x, y, rad, RES * 3, i + 1);
    g.fill();
  });
  clumps.forEach(([x, y, rad], i) => {
    g.fillStyle = shade(color, -0.34);
    lumpy(x, y, rad, 0, i + 1);
    g.fill();
  });
  // each clump gets its own lit face toward the top-left, leaving dark gaps between clumps
  const order = clumps.map((c, i) => [c, i] as const).sort((p, q) => p[0][1] - q[0][1]);
  for (const [[x, y, rad], i] of order) {
    g.fillStyle = shade(color, -0.08);
    lumpy(x - rad * 0.12, y - rad * 0.14, rad * 0.8, 0, i + 50);
    g.fill();
    g.fillStyle = shade(color, 0.16);
    lumpy(x - rad * 0.3, y - rad * 0.32, rad * 0.42, 0, i + 90);
    g.fill();
  }
  // leaf texture, clipped to the crown
  g.save();
  g.beginPath();
  clumps.forEach(([x, y, rad], i) => blobPath(g, x, y, rad, rnd(i + 1), 11, 0.28));
  g.clip();
  const tones = [shade(color, -0.45), shade(color, -0.2), shade(color, 0.12), shade(color, 0.3)];
  // one path per tone: 900 separate fills made boot noticeably slow
  const leaves = tones.map(() => new Path2D());
  for (let i = 0; i < 900; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * R * 1.02;
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d;
    // lit side gets the light leaves, the far side the dark ones
    const side = (x - cx + y - cy) / (R * 2);
    const t = Math.max(0, Math.min(3, Math.floor((0.5 - side) * 2.6 + r() * 1.6)));
    const rx = RES * (1.6 + r() * 1.6);
    const rot = r() * Math.PI;
    leaves[t].moveTo(x + Math.cos(rot) * rx, y + Math.sin(rot) * rx);
    leaves[t].ellipse(x, y, rx, RES * (0.9 + r() * 0.7), rot, 0, Math.PI * 2);
  }
  g.globalAlpha = 0.55;
  tones.forEach((t, i) => {
    g.fillStyle = t;
    g.fill(leaves[i]);
  });
  g.globalAlpha = 1;
  if (id === "birch") {
    // birch crowns are airy: a few gaps of pale light
    g.fillStyle = "rgba(240,250,210,0.25)";
    for (let i = 0; i < 14; i++) {
      g.beginPath();
      g.arc(cx + (r() - 0.5) * R * 1.4, cy + (r() - 0.5) * R * 1.4, RES * (2 + r() * 3), 0, Math.PI * 2);
      g.fill();
    }
  }
  if (id === "maple") {
    g.fillStyle = "#f6b04a";
    for (let i = 0; i < 40; i++) {
      g.globalAlpha = 0.7;
      g.beginPath();
      g.ellipse(cx + (r() - 0.6) * R * 1.3, cy + (r() - 0.6) * R * 1.3, RES * 2.2, RES * 1.3, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  g.restore();
}

function paintConifer(g: CanvasRenderingContext2D, cx: number, cy: number, R: number, color: string, r: () => number, snow: boolean): void {
  // from above a conifer is tiers of drooping branches, each tier smaller and lighter
  const tiers = 5;
  const branch = (len: number, a: number, width: number, fill: string) => {
    const tx = cx + Math.cos(a) * len;
    const ty = cy + Math.sin(a) * len;
    const nx = -Math.sin(a) * width;
    const ny = Math.cos(a) * width;
    const bend = (r() - 0.5) * width * 0.8;
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(cx + nx * 0.3, cy + ny * 0.3);
    g.quadraticCurveTo(cx + Math.cos(a) * len * 0.55 + nx + bend, cy + Math.sin(a) * len * 0.55 + ny + bend, tx, ty);
    g.quadraticCurveTo(cx + Math.cos(a) * len * 0.55 - nx + bend, cy + Math.sin(a) * len * 0.55 - ny + bend, cx - nx * 0.3, cy - ny * 0.3);
    g.fill();
  };
  // dark rim under the lowest tier
  const outline = shade(color, -0.62);
  const n0 = 22;
  // uneven branch lengths keep it from reading as a star
  const reach = Array.from({ length: n0 }, () => 0.82 + r() * 0.22);
  for (let i = 0; i < n0; i++) branch(R * (reach[i] + 0.06), (i / n0) * Math.PI * 2, R * 0.2, outline);
  for (let t = 0; t < tiers; t++) {
    const len = R * (0.96 - t * 0.16);
    const n = n0 - t * 3;
    const off = t * 0.41;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + off + (r() - 0.5) * 0.25;
      // branches pointing to the top-left catch the light
      const lit = Math.cos(a - Math.PI * 1.25);
      const tone = -0.3 + t * 0.11 + lit * 0.1;
      const k = t === 0 ? reach[i % n0] : 0.85 + r() * 0.2;
      branch(len * k, a, R * (0.17 - t * 0.015), shade(color, tone));
      // needles: short strokes along the branch
      g.strokeStyle = shade(color, tone + 0.18);
      g.lineWidth = RES * 0.9;
      g.globalAlpha = 0.6;
      g.beginPath();
      for (let k = 0; k < 6; k++) {
        const d = len * (0.3 + k * 0.11);
        const px = cx + Math.cos(a) * d;
        const py = cy + Math.sin(a) * d;
        for (const side of [-1, 1]) {
          g.moveTo(px, py);
          g.lineTo(px + Math.cos(a + side * 0.9) * RES * 4, py + Math.sin(a + side * 0.9) * RES * 4);
        }
      }
      g.stroke();
      g.globalAlpha = 1;
      if (snow && t < 3 && lit > -0.2) {
        g.fillStyle = "rgba(250,253,255,0.9)";
        g.beginPath();
        blobPath(g, cx + Math.cos(a) * len * 0.7, cy + Math.sin(a) * len * 0.7, RES * (3 + r() * 3), r, 7, 0.4);
        g.fill();
      }
    }
  }
  g.fillStyle = shade(color, 0.25);
  g.beginPath();
  blobPath(g, cx - RES, cy - RES, R * 0.09, r, 7, 0.4);
  g.fill();
}

/** A person from above, facing +x: shoulders, arms forward, head with hair. */
function paintPerson(tunic: string, hair: string): Painter {
  return (g, w, h) => {
    const cx = w * 0.45;
    const cy = h / 2;
    g.fillStyle = shade(tunic, -0.25);
    g.beginPath();
    g.ellipse(cx, cy, w * 0.2, h * 0.4, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = tunic;
    g.beginPath();
    g.ellipse(cx - w * 0.02, cy, w * 0.17, h * 0.36, 0, 0, Math.PI * 2);
    g.fill();
    // hands
    g.fillStyle = "#f1c7a0";
    g.beginPath();
    g.arc(cx + w * 0.22, cy - h * 0.2, w * 0.07, 0, Math.PI * 2);
    g.arc(cx + w * 0.22, cy + h * 0.2, w * 0.07, 0, Math.PI * 2);
    g.fill();
    // head
    g.fillStyle = "#f1c7a0";
    g.beginPath();
    g.arc(cx + w * 0.04, cy, w * 0.17, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = hair;
    g.beginPath();
    g.arc(cx - w * 0.01, cy, w * 0.16, Math.PI * 0.55, Math.PI * 1.45);
    g.fill();
    g.beginPath();
    g.arc(cx + w * 0.01, cy, w * 0.12, 0, Math.PI * 2);
    g.fill();
  };
}

/** Axe lying along +x from its grip. */
/** Metal colours tools come in, one per smithing tier. Tinted tool frames are named `axe@<colour>`. */
export const METALS = [...new Set(items.filter((i) => i.category === "tools").map((i) => i.color))];

type Hat = "straw" | "scarf" | "toque" | "brim";

/**
 * A homestead worker: the usual body with a bold outline and a hat that says what they do.
 * Faces +x like everyone else; the hat sits on the head at (cx + w*0.04, cy).
 */
function paintWorker(tunic: string, hair: string, hat: Hat, apron?: string): Painter {
  const body = paintPerson(tunic, hair);
  return (g, w, h) => {
    const cx = w * 0.45;
    const cy = h / 2;
    const ink = "rgba(28,18,10,0.9)";
    // chunky outline round the shoulders first, so the body paints over its inner half
    g.lineWidth = w * 0.07;
    g.strokeStyle = ink;
    g.beginPath();
    g.ellipse(cx, cy, w * 0.2, h * 0.4, 0, 0, Math.PI * 2);
    g.stroke();
    body(g, w, h);
    if (apron) {
      g.fillStyle = apron;
      g.beginPath();
      g.ellipse(cx + w * 0.08, cy, w * 0.07, h * 0.24, 0, 0, Math.PI * 2);
      g.fill();
    }
    const hx = cx + w * 0.04;
    const hy = cy;
    const disc = (r: number, fill: string, x = hx, y = hy) => {
      g.fillStyle = fill;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    };
    const outline = (r: number, x = hx, y = hy) => {
      g.lineWidth = w * 0.045;
      g.strokeStyle = ink;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.stroke();
    };
    switch (hat) {
      case "straw": {
        // wide straw hat with a red band
        outline(w * 0.27);
        disc(w * 0.27, "#e6c46a");
        g.strokeStyle = "rgba(150,110,40,0.55)";
        g.lineWidth = w * 0.02;
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          g.beginPath();
          g.moveTo(hx + Math.cos(a) * w * 0.14, hy + Math.sin(a) * w * 0.14);
          g.lineTo(hx + Math.cos(a) * w * 0.26, hy + Math.sin(a) * w * 0.26);
          g.stroke();
        }
        disc(w * 0.14, "#c0392b");
        disc(w * 0.115, "#f0d27e");
        disc(w * 0.05, "rgba(255,255,255,0.45)", hx - w * 0.04, hy - w * 0.04);
        break;
      }
      case "scarf": {
        // headscarf knotted at the back
        disc(w * 0.06, "#3f8f4a", hx - w * 0.2, hy);
        outline(w * 0.18);
        disc(w * 0.18, "#4fae5c");
        g.fillStyle = "#e8f0c8";
        for (const [dx, dy] of [[-0.06, -0.08], [0.05, 0.06], [-0.02, 0.1], [0.08, -0.05]]) {
          g.beginPath();
          g.arc(hx + dx * w, hy + dy * w, w * 0.022, 0, Math.PI * 2);
          g.fill();
        }
        disc(w * 0.05, "rgba(255,255,255,0.35)", hx - w * 0.05, hy - w * 0.05);
        break;
      }
      case "toque": {
        // puffy cook's hat
        outline(w * 0.2);
        for (const [dx, dy] of [[-0.07, -0.06], [0.06, -0.07], [-0.06, 0.07], [0.07, 0.06]]) {
          outline(w * 0.1, hx + dx * w, hy + dy * w);
        }
        disc(w * 0.2, "#f7f4ee");
        for (const [dx, dy] of [[-0.07, -0.06], [0.06, -0.07], [-0.06, 0.07], [0.07, 0.06]]) disc(w * 0.1, "#ffffff", hx + dx * w, hy + dy * w);
        disc(w * 0.08, "#e4ddd0");
        break;
      }
      case "brim": {
        // wide floppy brim with a tall crown, seen from above
        outline(w * 0.29);
        disc(w * 0.29, "#4a2f6a");
        disc(w * 0.2, "#5e3d86");
        disc(w * 0.13, "#7550a6");
        disc(w * 0.06, "#8d68c0", hx - w * 0.03, hy - w * 0.02);
        g.strokeStyle = "#e0b84a";
        g.lineWidth = w * 0.035;
        g.beginPath();
        g.arc(hx, hy, w * 0.2, 0, Math.PI * 2);
        g.stroke();
        break;
      }
    }
  };
}

const TOOL_INK = "rgba(30,18,8,0.85)";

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

const paintHammer: Painter = (g, w, h) => tintHammer("#8f979e")(g, w, h);
const tintHammer = (metal: string): Painter => (g, w, h) => {
  g.fillStyle = "#8a5a33";
  g.fillRect(0, h * 0.4, w * 0.8, h * 0.2);
  g.fillStyle = metal;
  g.fillRect(w * 0.72, h * 0.08, w * 0.26, h * 0.84);
  // a darker face so pale metals still read against the ground
  g.fillStyle = "rgba(0,0,0,0.25)";
  g.fillRect(w * 0.92, h * 0.08, w * 0.06, h * 0.84);
};

/** A worn plank workbench from above: boards, a vise, tools, a stack of planks and shavings round it. */
const paintBench: Painter = (g, w, h) => {
  const r = rnd(7);
  // the table sits in the middle; the margin is for shadow, the vise and shavings
  const mx = 13 * RES;
  const my = 14 * RES;
  const tw = w - mx * 2;
  const th = h - my * 2;
  const onTable = (x: number, y: number) => x > mx - RES * 2 && x < mx + tw + RES * 2 && y > my - RES * 2 && y < my + th + RES * 2;
  // sawdust, thickest close to the bench
  for (let i = 0; i < 240; i++) {
    const x = r() * w;
    const y = r() * h;
    if (onTable(x, y)) continue;
    const near = Math.max(Math.abs(x - w / 2) - tw / 2, Math.abs(y - h / 2) - th / 2, 0);
    if (r() < near / (mx * 1.2)) continue;
    g.fillStyle = r() < 0.6 ? "rgba(226,196,140,0.8)" : "rgba(186,150,98,0.75)";
    g.beginPath();
    g.ellipse(x, y, RES * (0.6 + r() * 1.1), RES * (0.4 + r() * 0.5), r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // curled shavings
  g.strokeStyle = "rgba(232,204,150,0.95)";
  g.lineWidth = RES * 1.1;
  g.lineCap = "round";
  for (let i = 0; i < 16; i++) {
    const x = r() * w;
    const y = r() * h;
    if (onTable(x, y)) continue;
    g.beginPath();
    g.arc(x, y, RES * (1.5 + r() * 1.5), r() * 6, r() * 6 + 3.5);
    g.stroke();
  }
  // soft shadow falling to the bottom-right
  g.filter = `blur(${RES * 3}px)`;
  g.fillStyle = "rgba(20,12,4,0.45)";
  g.beginPath();
  g.roundRect(mx + RES * 4, my + RES * 5, tw, th, RES * 4);
  g.fill();
  g.filter = "none";
  // vise jaw sticking out of the left end, with its screw handle
  g.fillStyle = "#3e2a18";
  g.fillRect(mx - RES * 8, my + th * 0.28 - RES, RES * 10, th * 0.44 + RES * 2);
  g.fillStyle = "#8a5a30";
  g.fillRect(mx - RES * 7, my + th * 0.28, RES * 8, th * 0.44);
  g.strokeStyle = "#5a5f66";
  g.lineWidth = RES * 1.6;
  g.beginPath();
  g.moveTo(mx - RES * 11, my + th * 0.5);
  g.lineTo(mx - RES * 6, my + th * 0.5);
  g.moveTo(mx - RES * 11, my + th * 0.5 - RES * 5);
  g.lineTo(mx - RES * 11, my + th * 0.5 + RES * 5);
  g.stroke();
  // table: a dark rim, then four boards, each its own tone
  g.fillStyle = "#3e2a18";
  g.beginPath();
  g.roundRect(mx - RES * 1.2, my - RES * 1.2, tw + RES * 2.4, th + RES * 2.4, RES * 4);
  g.fill();
  const tones = ["#b07c44", "#a3713c", "#b8874e", "#9c6a37"];
  const bh = th / 4;
  for (let i = 0; i < 4; i++) {
    const y = my + i * bh;
    const grd = g.createLinearGradient(0, y, 0, y + bh);
    grd.addColorStop(0, shade(tones[i], 0.1));
    grd.addColorStop(1, shade(tones[i], -0.08));
    g.fillStyle = grd;
    g.beginPath();
    g.roundRect(mx, y + RES * 0.4, tw, bh - RES * 0.8, RES * 2.5);
    g.fill();
    // grain running the length of the board
    g.strokeStyle = "rgba(90,55,25,0.3)";
    g.lineWidth = RES * 0.6;
    for (let k = 0; k < 3; k++) {
      const gy = y + bh * (0.25 + k * 0.25) + (r() - 0.5) * RES;
      g.beginPath();
      g.moveTo(mx + RES * 2, gy);
      g.bezierCurveTo(mx + tw * 0.3, gy + (r() - 0.5) * RES * 3, mx + tw * 0.7, gy + (r() - 0.5) * RES * 3, mx + tw - RES * 2, gy);
      g.stroke();
    }
    // a knot here and there
    if (r() < 0.6) {
      const kx = mx + tw * (0.15 + r() * 0.7);
      const ky = y + bh * 0.5;
      g.strokeStyle = "rgba(80,48,20,0.55)";
      g.beginPath();
      g.ellipse(kx, ky, RES * 2.6, RES * 1.3, 0, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = "rgba(70,40,16,0.6)";
      g.beginPath();
      g.ellipse(kx, ky, RES * 1, RES * 0.6, 0, 0, Math.PI * 2);
      g.fill();
    }
    // nail heads near each end
    g.fillStyle = "#3a3530";
    for (const nx of [mx + RES * 4, mx + tw - RES * 4]) {
      g.beginPath();
      g.arc(nx, y + bh / 2, RES * 0.8, 0, Math.PI * 2);
      g.fill();
    }
  }
  // worn, paler patch where the work happens
  const wear = g.createRadialGradient(mx + tw * 0.35, my + th * 0.5, 0, mx + tw * 0.35, my + th * 0.5, tw * 0.3);
  wear.addColorStop(0, "rgba(255,232,190,0.22)");
  wear.addColorStop(1, "rgba(255,232,190,0)");
  g.fillStyle = wear;
  g.fillRect(mx, my, tw, th);
  // stack of planks on the right, each a little askew, end grain showing
  const pc = ["#dcb47c", "#cfa66d", "#e2bf8c"];
  for (let i = 0; i < 3; i++) {
    g.save();
    g.translate(mx + tw * 0.75, my + th * (0.24 + i * 0.26));
    g.rotate((r() - 0.5) * 0.08);
    const pw = tw * 0.36;
    const ph = th * 0.17;
    g.fillStyle = "rgba(40,24,10,0.35)";
    g.fillRect(-pw / 2 + RES * 1.5, -ph / 2 + RES * 2, pw, ph);
    g.fillStyle = "#6b4a2a";
    g.fillRect(-pw / 2 - RES * 0.6, -ph / 2 - RES * 0.6, pw + RES * 1.2, ph + RES * 1.2);
    g.fillStyle = pc[i];
    g.fillRect(-pw / 2, -ph / 2, pw, ph);
    g.strokeStyle = "rgba(150,110,60,0.45)";
    g.lineWidth = RES * 0.5;
    g.beginPath();
    g.moveTo(-pw / 2 + RES, -ph * 0.1);
    g.lineTo(pw / 2 - RES, -ph * 0.1 + RES * 0.6);
    g.stroke();
    g.fillStyle = "#e9cf9f";
    g.fillRect(pw / 2 - RES * 1.4, -ph / 2, RES * 1.4, ph);
    g.restore();
  }
  // handsaw: steel blade with teeth, wooden grip
  g.save();
  g.translate(mx + tw * 0.08, my + th * 0.3);
  g.rotate(0.12);
  const blade = g.createLinearGradient(0, -RES * 4, 0, RES * 4);
  blade.addColorStop(0, "#e4e9ee");
  blade.addColorStop(1, "#8f99a3");
  g.fillStyle = "#4a5056";
  g.beginPath();
  g.moveTo(RES * 7, -RES * 4.6);
  g.lineTo(tw * 0.36, -RES * 2.6);
  g.lineTo(tw * 0.36, RES * 2.4);
  g.lineTo(RES * 7, RES * 4.6);
  g.closePath();
  g.fill();
  g.fillStyle = blade;
  g.beginPath();
  g.moveTo(RES * 7.5, -RES * 3.8);
  g.lineTo(tw * 0.355, -RES * 2);
  g.lineTo(tw * 0.355, RES * 1.8);
  g.lineTo(RES * 7.5, RES * 3.8);
  g.closePath();
  g.fill();
  g.strokeStyle = "#5c646b";
  g.lineWidth = RES * 0.5;
  g.beginPath();
  for (let x = RES * 8; x < tw * 0.35; x += RES * 1.6) {
    g.moveTo(x, RES * 3.6);
    g.lineTo(x + RES * 0.8, RES * 4.4);
  }
  g.stroke();
  g.fillStyle = "#3e2a18";
  g.beginPath();
  g.roundRect(-RES * 0.6, -RES * 5.6, RES * 9.2, RES * 11.2, RES * 3);
  g.fill();
  g.fillStyle = "#7a4a26";
  g.beginPath();
  g.roundRect(0, -RES * 5, RES * 8, RES * 10, RES * 2.6);
  g.fill();
  g.fillStyle = "#3e2a18";
  g.beginPath();
  g.ellipse(RES * 3.6, 0, RES * 1.6, RES * 2.8, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
  // mallet
  g.save();
  g.translate(mx + tw * 0.3, my + th * 0.74);
  g.rotate(-0.35);
  g.fillStyle = "#3e2a18";
  g.fillRect(-RES * 0.6, -RES * 1.6, tw * 0.16 + RES * 1.2, RES * 3.2);
  g.fillStyle = "#c49a62";
  g.fillRect(0, -RES * 1, tw * 0.16, RES * 2);
  g.fillStyle = "#3e2a18";
  g.beginPath();
  g.roundRect(-RES * 5.6, -RES * 4.6, RES * 6.4, RES * 9.2, RES * 1.5);
  g.fill();
  g.fillStyle = "#8c5c32";
  g.beginPath();
  g.roundRect(-RES * 5, -RES * 4, RES * 5.2, RES * 8, RES * 1.2);
  g.fill();
  g.restore();
  // steel square
  g.strokeStyle = "#4a5056";
  g.lineWidth = RES * 2.2;
  g.lineCap = "butt";
  g.beginPath();
  g.moveTo(mx + tw * 0.08, my + th * 0.58);
  g.lineTo(mx + tw * 0.08, my + th * 0.86);
  g.lineTo(mx + tw * 0.22, my + th * 0.86);
  g.stroke();
  g.strokeStyle = "#b9c1c8";
  g.lineWidth = RES * 1.3;
  g.stroke();
};

/** Canvas ridge tent from above: two sloped panels, a sunlit one and a shaded one, pegged out. */
const paintTent: Painter = (g, w, h) => {
  const r = rnd(19);
  const l = w * 0.12;
  const rt = w * 0.88;
  const top = h * 0.14;
  const bot = h * 0.86;
  const mid = h * 0.48;
  // guy ropes and pegs
  g.strokeStyle = "rgba(90,70,44,0.8)";
  g.lineWidth = RES * 0.6;
  g.beginPath();
  for (const [x0, y0, x1, y1] of [[l, top, w * 0.02, h * 0.02], [rt, top, w * 0.98, h * 0.02], [l, bot, w * 0.02, h * 0.98], [rt, bot, w * 0.98, h * 0.98]]) {
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
  }
  g.stroke();
  g.fillStyle = "#4a3420";
  for (const [x, y] of [[w * 0.02, h * 0.02], [w * 0.98, h * 0.02], [w * 0.02, h * 0.98], [w * 0.98, h * 0.98]]) g.fillRect(x - RES, y - RES, RES * 2, RES * 2);
  // dark rim
  g.fillStyle = "#3e3020";
  g.beginPath();
  g.moveTo(l - RES * 1.5, top - RES * 1.5);
  g.quadraticCurveTo(w / 2, top + RES * 2, rt + RES * 1.5, top - RES * 1.5);
  g.lineTo(rt + RES * 1.5, bot + RES * 1.5);
  g.quadraticCurveTo(w / 2, bot - RES * 2, l - RES * 1.5, bot + RES * 1.5);
  g.closePath();
  g.fill();
  // sunlit panel (north) and shaded panel (south), the cloth sagging between poles
  const panel = (y0: number, sag: number, c0: string, c1: string) => {
    const grd = g.createLinearGradient(0, y0, 0, mid);
    grd.addColorStop(0, c0);
    grd.addColorStop(1, c1);
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(l, y0);
    g.quadraticCurveTo(w / 2, y0 + sag, rt, y0);
    g.lineTo(rt, mid);
    g.lineTo(l, mid);
    g.closePath();
    g.fill();
  };
  panel(top, RES * 3, "#dcc79a", "#ecdcb4");
  panel(bot, -RES * 3, "#9c8660", "#b8a27a");
  // seams and creases
  g.strokeStyle = "rgba(110,88,56,0.45)";
  g.lineWidth = RES * 0.7;
  g.beginPath();
  for (let i = 1; i < 4; i++) {
    const x = l + ((rt - l) * i) / 4 + (r() - 0.5) * RES * 2;
    g.moveTo(x, top + RES * 2);
    g.lineTo(x, bot - RES * 2);
  }
  g.stroke();
  // ridge pole
  g.strokeStyle = "#6b5232";
  g.lineWidth = RES * 1.6;
  g.beginPath();
  g.moveTo(l - RES, mid);
  g.lineTo(rt + RES, mid);
  g.stroke();
  // open flap at the front, facing the fire
  g.fillStyle = "#3a2a1a";
  g.beginPath();
  g.moveTo(l, mid - h * 0.16);
  g.lineTo(l + w * 0.1, mid);
  g.lineTo(l, mid + h * 0.16);
  g.closePath();
  g.fill();
};

/** Stacked firewood from above: round logs with bark and pale cut ends. */
const paintLogPile: Painter = (g, w, h) => {
  const r = rnd(77);
  for (let i = 0; i < 4; i++) {
    const y = h * (0.16 + i * 0.2) + (r() - 0.5) * RES * 2;
    const x0 = w * (0.06 + r() * 0.06);
    const x1 = w * (0.84 + r() * 0.04);
    const th = h * 0.17;
    // log body with a dark rim
    g.fillStyle = "#3b2818";
    g.beginPath();
    g.roundRect(x0 - RES, y - RES, x1 - x0 + RES * 2, th + RES * 2, th / 2);
    g.fill();
    const bark = g.createLinearGradient(0, y, 0, y + th);
    bark.addColorStop(0, "#9a6a3e");
    bark.addColorStop(0.5, "#7a5230");
    bark.addColorStop(1, "#4e321c");
    g.fillStyle = bark;
    g.beginPath();
    g.roundRect(x0, y, x1 - x0, th, th / 2);
    g.fill();
    // bark grain
    g.strokeStyle = "rgba(40,24,12,0.5)";
    g.lineWidth = RES * 0.7;
    g.beginPath();
    for (let k = 0; k < 7; k++) {
      const gx = x0 + th / 2 + r() * (x1 - x0 - th);
      const gy = y + th * (0.25 + r() * 0.5);
      g.moveTo(gx, gy);
      g.lineTo(gx + RES * (3 + r() * 5), gy + (r() - 0.5) * RES);
    }
    g.stroke();
    // cut end: pale wood with rings
    const ex = x1 - th * 0.2;
    const ey = y + th / 2;
    const end = g.createRadialGradient(ex, ey, 0, ex, ey, th * 0.5);
    end.addColorStop(0, "#e9c68e");
    end.addColorStop(0.8, "#c99a5c");
    end.addColorStop(1, "#8a6236");
    g.fillStyle = end;
    g.beginPath();
    g.ellipse(ex, ey, th * 0.34, th * 0.5, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(140,96,52,0.6)";
    g.lineWidth = RES * 0.6;
    for (const k of [0.18, 0.32]) {
      g.beginPath();
      g.ellipse(ex, ey, th * k * 0.7, th * k, 0, 0, Math.PI * 2);
      g.stroke();
    }
  }
};

/** Fire pit from above: uneven fieldstones, a sooty bed of ash, charred logs and coals. */
const paintFirePit: Painter = (g, w, h) => {
  const r = rnd(311);
  const cx = w / 2;
  const cy = h / 2;
  // scorched ground around it
  const scorch = g.createRadialGradient(cx, cy, w * 0.2, cx, cy, w * 0.5);
  scorch.addColorStop(0, "rgba(40,28,20,0.55)");
  scorch.addColorStop(1, "rgba(40,28,20,0)");
  g.fillStyle = scorch;
  g.fillRect(0, 0, w, h);
  // ash bed
  const ash = g.createRadialGradient(cx - w * 0.04, cy - h * 0.04, 0, cx, cy, w * 0.3);
  ash.addColorStop(0, "#3a2c24");
  ash.addColorStop(0.6, "#5a524c");
  ash.addColorStop(1, "#2a201a");
  g.fillStyle = ash;
  g.beginPath();
  blobPath(g, cx, cy, w * 0.3, r, 10, 0.12);
  g.fill();
  // ash speckle
  for (let i = 0; i < 50; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * w * 0.27;
    g.fillStyle = r() < 0.5 ? "rgba(160,150,140,0.5)" : "rgba(20,14,10,0.5)";
    g.fillRect(cx + Math.cos(a) * d, cy + Math.sin(a) * d, RES * (0.6 + r()), RES * (0.6 + r()));
  }
  // charred logs leaning in, burnt toward the middle with glowing tips
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4 + (r() - 0.5) * 0.3;
    const len = w * (0.26 + r() * 0.05);
    const th = w * 0.055;
    g.save();
    g.translate(cx, cy);
    g.rotate(a);
    const wood = g.createLinearGradient(len, 0, w * 0.03, 0);
    wood.addColorStop(0, "#7a5230");
    wood.addColorStop(0.45, "#4a3020");
    wood.addColorStop(0.8, "#1c130e");
    wood.addColorStop(1, "#ff8a3a");
    g.fillStyle = "#1a110b";
    g.beginPath();
    g.roundRect(w * 0.02, -th / 2 - RES * 0.8, len + RES, th + RES * 1.6, th / 2);
    g.fill();
    g.fillStyle = wood;
    g.beginPath();
    g.roundRect(w * 0.03, -th / 2, len, th, th / 2);
    g.fill();
    // ember cracks
    g.strokeStyle = "rgba(255,120,40,0.85)";
    g.lineWidth = RES * 0.6;
    g.beginPath();
    for (let k = 0; k < 3; k++) {
      const x = w * (0.05 + r() * 0.08);
      g.moveTo(x, -th * 0.3);
      g.lineTo(x + RES * 1.5, th * 0.25);
    }
    g.stroke();
    g.restore();
  }
  // coals
  for (let i = 0; i < 14; i++) {
    const a = r() * Math.PI * 2;
    const d = r() * w * 0.08;
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d;
    const rad = RES * (1.2 + r() * 1.4);
    g.fillStyle = ["#ff6a28", "#ffb04a", "#c2361a", "#2a1a12"][Math.floor(r() * 4)];
    g.beginPath();
    blobPath(g, x, y, rad, r, 6, 0.4);
    g.fill();
  }
  // ring of fieldstones, each its own size and shade
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (r() - 0.5) * 0.2;
    const d = w * (0.37 + (r() - 0.5) * 0.03);
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d;
    const rad = w * (0.065 + r() * 0.03);
    const base = ["#7e7a72", "#8c867c", "#6e6b66", "#958e82"][Math.floor(r() * 4)];
    g.fillStyle = "#2e2b28";
    g.beginPath();
    blobPath(g, x, y, rad + RES * 1.2, r, 8, 0.3);
    g.fill();
    g.fillStyle = base;
    g.beginPath();
    blobPath(g, x, y, rad, r, 8, 0.3);
    g.fill();
    g.fillStyle = "rgba(255,248,230,0.28)";
    g.beginPath();
    blobPath(g, x - rad * 0.25, y - rad * 0.3, rad * 0.5, r, 7, 0.3);
    g.fill();
    // soot on the side facing the fire
    g.fillStyle = "rgba(20,14,10,0.45)";
    g.beginPath();
    g.arc(x - Math.cos(a) * rad * 0.45, y - Math.sin(a) * rad * 0.45, rad * 0.5, 0, Math.PI * 2);
    g.fill();
  }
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

/** Walk rays out from the centre and note where the sprite stops being solid. */
function edgeProfile(g: CanvasRenderingContext2D, w: number, h: number): number[] {
  const data = g.getImageData(0, 0, w, h).data;
  const out: number[] = [];
  const max = Math.hypot(w, h) / 2;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    let last = 0;
    for (let d = 0; d < max; d += 1) {
      const x = Math.round(w / 2 + Math.cos(a) * d);
      const y = Math.round(h / 2 + Math.sin(a) * d);
      if (x < 0 || y < 0 || x >= w || y >= h) break;
      if (data[(y * w + x) * 4 + 3] > 200) last = d;
    }
    out.push(last);
  }
  return out;
}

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

const paintLeaf = (color: string): Painter => (g, w, h) => {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(w / 2, h / 2, w / 2, h / 3.2, 0.5, 0, Math.PI * 2);
  g.fill();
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

/** Boulder pile from above: chunky faceted stones, moss on top, ore crystals in the cracks. */
function paintRock(vein: string, seed: number): Painter {
  return (g, w, h) => {
    const r = rnd(seed * 31 + 5);
    const cx = w / 2;
    const cy = h / 2;
    const stones: [number, number, number][] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + r() * 0.6;
      const d = w * (0.12 + r() * 0.08);
      stones.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.85, w * (0.15 + r() * 0.07)]);
    }
    stones.push([cx, cy - w * 0.02, w * 0.2]);
    stones.sort((p, q) => p[1] - q[1]);
    const poly = (x: number, y: number, rad: number, rr: () => number) => {
      const n = 7 + Math.floor(rr() * 3);
      const ph = rr() * 6;
      const pts: [number, number][] = [];
      for (let i = 0; i < n; i++) {
        const a = ph + (i / n) * Math.PI * 2;
        const k = 0.8 + rr() * 0.25;
        pts.push([x + Math.cos(a) * rad * k, y + Math.sin(a) * rad * k * 0.9]);
      }
      return pts;
    };
    const fillPoly = (pts: [number, number][]) => {
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.fill();
    };
    for (const [x, y, rad] of stones) {
      const seedR = rnd(Math.floor(x * 7 + y * 13));
      const pts = poly(x, y, rad, seedR);
      // rim, shadow body, then the lit top face shifted up-left
      g.lineJoin = "round";
      g.strokeStyle = "#2c2a2e";
      g.lineWidth = RES * 3;
      g.fillStyle = "#5b5a60";
      g.beginPath();
      pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.closePath();
      g.stroke();
      g.fill();
      g.fillStyle = "#86858b";
      fillPoly(pts.map(([px, py]) => [x + (px - x) * 0.78 - rad * 0.1, y + (py - y) * 0.74 - rad * 0.14]));
      g.fillStyle = "#a6a4a8";
      fillPoly(pts.map(([px, py]) => [x + (px - x) * 0.42 - rad * 0.26, y + (py - y) * 0.38 - rad * 0.3]));
      // a crack
      g.strokeStyle = "rgba(40,38,44,0.7)";
      g.lineWidth = RES * 1.2;
      g.beginPath();
      const a = seedR() * 6;
      g.moveTo(x + Math.cos(a) * rad * 0.1, y + Math.sin(a) * rad * 0.1);
      g.lineTo(x + Math.cos(a + 0.4) * rad * 0.45, y + Math.sin(a + 0.4) * rad * 0.45);
      g.lineTo(x + Math.cos(a + 0.1) * rad * 0.75, y + Math.sin(a + 0.1) * rad * 0.75);
      g.stroke();
    }
    // moss on the sunny tops
    for (let i = 0; i < 5; i++) {
      const [x, y, rad] = stones[Math.floor(r() * stones.length)];
      g.fillStyle = r() < 0.5 ? "rgba(96,140,60,0.75)" : "rgba(130,170,80,0.7)";
      g.beginPath();
      blobPath(g, x - rad * 0.35, y - rad * 0.4, rad * (0.18 + r() * 0.12), r, 8, 0.5);
      g.fill();
    }
    // ore: chunky crystals with a glint
    for (let i = 0; i < 9; i++) {
      const [x, y, rad] = stones[i % stones.length];
      const a = r() * Math.PI * 2;
      const px = x + Math.cos(a) * rad * 0.55;
      const py = y + Math.sin(a) * rad * 0.5;
      const s = RES * (2.5 + r() * 2.5);
      g.fillStyle = shade(vein, -0.45);
      g.beginPath();
      g.moveTo(px, py - s * 1.2);
      g.lineTo(px + s, py);
      g.lineTo(px, py + s * 1.1);
      g.lineTo(px - s, py);
      g.closePath();
      g.fill();
      g.fillStyle = vein;
      g.beginPath();
      g.moveTo(px, py - s);
      g.lineTo(px + s * 0.7, py);
      g.lineTo(px, py + s * 0.2);
      g.lineTo(px - s * 0.7, py);
      g.closePath();
      g.fill();
      g.fillStyle = "rgba(255,255,255,0.8)";
      g.fillRect(px - s * 0.3, py - s * 0.6, RES * 1.2, RES * 1.2);
    }
  };
}

/** Soft round shadow, drawn under trees and rocks. */
const paintSoftShadow: Painter = (g, w, h) => {
  const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  grd.addColorStop(0, "rgba(16,28,10,0.42)");
  grd.addColorStop(0.6, "rgba(16,28,10,0.3)");
  grd.addColorStop(1, "rgba(16,28,10,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
};

const paintFish = (color: string): Painter => (g, w, h) => {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(w * 0.45, h / 2, w * 0.36, h * 0.32, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(w * 0.78, h / 2);
  g.lineTo(w, h * 0.12);
  g.lineTo(w, h * 0.88);
  g.fill();
  g.fillStyle = "#1a1a1a";
  g.beginPath();
  g.arc(w * 0.2, h * 0.42, RES * 1.2, 0, Math.PI * 2);
  g.fill();
};

/** Anvil on a tree-stump block, seen from above. Horn points right. */
const paintAnvil: Painter = (g, w, h) => {
  const r = rnd(41);
  const cx = w * 0.46;
  const cy = h * 0.52;
  // shadow, then the stump: bark rim, pale cut face with rings
  g.filter = `blur(${RES * 2.5}px)`;
  g.fillStyle = "rgba(20,12,4,0.45)";
  g.beginPath();
  g.ellipse(cx + RES * 4, cy + RES * 5, h * 0.42, h * 0.4, 0, 0, Math.PI * 2);
  g.fill();
  g.filter = "none";
  g.fillStyle = "#3a2616";
  g.beginPath();
  blobPath(g, cx, cy, h * 0.42, r, 12, 0.08);
  g.fill();
  g.fillStyle = "#6b4528";
  g.beginPath();
  blobPath(g, cx, cy, h * 0.39, r, 12, 0.08);
  g.fill();
  const face = g.createRadialGradient(cx - RES * 3, cy - RES * 3, 0, cx, cy, h * 0.34);
  face.addColorStop(0, "#d8b07a");
  face.addColorStop(1, "#a97d4c");
  g.fillStyle = face;
  g.beginPath();
  g.arc(cx, cy, h * 0.34, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(120,80,40,0.45)";
  g.lineWidth = RES * 0.6;
  for (let k = 1; k <= 4; k++) {
    g.beginPath();
    g.arc(cx + RES * 0.5, cy, h * 0.075 * k, 0, Math.PI * 2);
    g.stroke();
  }
  // anvil: splayed feet under a wide face, a short horn tapering to the right
  const feet = (grow: number) => {
    g.beginPath();
    g.moveTo(w * 0.2 - grow, cy - h * 0.27 - grow);
    g.lineTo(w * 0.32, cy - h * 0.17);
    g.lineTo(w * 0.48, cy - h * 0.17);
    g.lineTo(w * 0.6 + grow, cy - h * 0.27 - grow);
    g.lineTo(w * 0.6 + grow, cy + h * 0.27 + grow);
    g.lineTo(w * 0.48, cy + h * 0.17);
    g.lineTo(w * 0.32, cy + h * 0.17);
    g.lineTo(w * 0.2 - grow, cy + h * 0.27 + grow);
    g.closePath();
  };
  const body = (grow: number) => {
    const hh = h * 0.18 + grow;
    g.beginPath();
    g.moveTo(w * 0.1 - grow, cy - hh * 0.8);
    g.lineTo(w * 0.16, cy - hh);
    g.lineTo(w * 0.64, cy - hh);
    g.quadraticCurveTo(w * 0.8, cy - hh * 0.75, w * 0.95 + grow, cy - h * 0.015);
    g.quadraticCurveTo(w * 0.97 + grow, cy, w * 0.95 + grow, cy + h * 0.015);
    g.quadraticCurveTo(w * 0.8, cy + hh * 0.75, w * 0.64, cy + hh);
    g.lineTo(w * 0.16, cy + hh);
    g.lineTo(w * 0.1 - grow, cy + hh * 0.8);
    g.closePath();
  };
  g.fillStyle = "rgba(10,10,12,0.4)";
  g.save();
  g.translate(RES * 2.5, RES * 3.5);
  body(0);
  g.fill();
  feet(0);
  g.fill();
  g.restore();
  g.fillStyle = "#16181b";
  feet(RES * 1.2);
  g.fill();
  g.fillStyle = "#3a3d43";
  feet(0);
  g.fill();
  g.fillStyle = "#16181b";
  body(RES * 1.2);
  g.fill();
  const steel = g.createLinearGradient(0, cy - h * 0.18, 0, cy + h * 0.18);
  steel.addColorStop(0, "#8a9099");
  steel.addColorStop(0.5, "#5a5f67");
  steel.addColorStop(1, "#3a3d43");
  g.fillStyle = steel;
  body(0);
  g.fill();
  // polished working face, hardy and pritchel holes at the heel
  const shine = g.createLinearGradient(w * 0.14, 0, w * 0.62, 0);
  shine.addColorStop(0, "rgba(220,228,236,0.2)");
  shine.addColorStop(0.45, "rgba(236,242,248,0.6)");
  shine.addColorStop(1, "rgba(220,228,236,0.15)");
  g.fillStyle = shine;
  g.beginPath();
  g.roundRect(w * 0.15, cy - h * 0.13, w * 0.48, h * 0.26, RES);
  g.fill();
  g.fillStyle = "#121417";
  g.fillRect(w * 0.19, cy - RES * 1.6, RES * 3.2, RES * 3.2);
  g.beginPath();
  g.arc(w * 0.27, cy, RES * 1.1, 0, Math.PI * 2);
  g.fill();
};

/** Stone forge hearth from above: fieldstone walls, a bed of hot coals, leather bellows on the left. */
const paintFurnace: Painter = (g, w, h) => {
  const r = rnd(83);
  const cx = w * 0.6;
  const cy = h / 2;
  const R = h * 0.44;
  g.filter = `blur(${RES * 3}px)`;
  g.fillStyle = "rgba(20,12,4,0.45)";
  g.beginPath();
  g.arc(cx + RES * 4, cy + RES * 5, R, 0, Math.PI * 2);
  g.fill();
  g.filter = "none";
  // bellows: two wooden boards with leather between, nozzle into the hearth
  g.save();
  g.translate(w * 0.2, cy + h * 0.06);
  g.rotate(-0.12);
  g.fillStyle = "#2e2016";
  g.beginPath();
  g.moveTo(-w * 0.17, -h * 0.17);
  g.lineTo(w * 0.1, -h * 0.06);
  g.lineTo(w * 0.1, h * 0.06);
  g.lineTo(-w * 0.17, h * 0.17);
  g.closePath();
  g.fill();
  g.fillStyle = "#7a4a2a";
  g.beginPath();
  g.moveTo(-w * 0.155, -h * 0.15);
  g.lineTo(w * 0.09, -h * 0.05);
  g.lineTo(w * 0.09, h * 0.05);
  g.lineTo(-w * 0.155, h * 0.15);
  g.closePath();
  g.fill();
  g.strokeStyle = "rgba(40,24,12,0.6)";
  g.lineWidth = RES * 0.7;
  g.beginPath();
  for (let k = 1; k < 5; k++) {
    const x = -w * 0.155 + (w * 0.245 * k) / 5;
    const hh = h * (0.15 - (0.1 * k) / 5);
    g.moveTo(x, -hh);
    g.lineTo(x, hh);
  }
  g.stroke();
  g.fillStyle = "#a8774a";
  g.fillRect(-w * 0.2, -RES * 1.4, w * 0.06, RES * 2.8);
  g.fillStyle = "#4a4f56";
  g.fillRect(w * 0.08, -RES * 1.6, w * 0.12, RES * 3.2);
  g.restore();
  // mortar bed and stone walls
  g.fillStyle = "#3a3632";
  g.beginPath();
  blobPath(g, cx, cy, R, r, 12, 0.06);
  g.fill();
  const n = 13;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (r() - 0.5) * 0.15;
    const d = R * (0.78 + (r() - 0.5) * 0.05);
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d;
    const rad = R * (0.2 + r() * 0.07);
    g.fillStyle = "#26231f";
    g.beginPath();
    blobPath(g, x, y, rad + RES, r, 7, 0.25);
    g.fill();
    g.fillStyle = ["#7e786e", "#8c857a", "#6c6862", "#958d80"][Math.floor(r() * 4)];
    g.beginPath();
    blobPath(g, x, y, rad, r, 7, 0.25);
    g.fill();
    g.fillStyle = "rgba(255,246,226,0.25)";
    g.beginPath();
    blobPath(g, x - rad * 0.25, y - rad * 0.3, rad * 0.45, r, 6, 0.3);
    g.fill();
    // soot creeping up the inside face
    g.fillStyle = "rgba(16,10,6,0.5)";
    g.beginPath();
    g.arc(x - Math.cos(a) * rad * 0.5, y - Math.sin(a) * rad * 0.5, rad * 0.55, 0, Math.PI * 2);
    g.fill();
  }
  // coal bed: hottest in the middle
  g.fillStyle = "#1a110c";
  g.beginPath();
  blobPath(g, cx, cy, R * 0.58, r, 10, 0.08);
  g.fill();
  for (let i = 0; i < 46; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * R * 0.52;
    const t = d / (R * 0.52);
    const col = t < 0.35 ? (r() < 0.5 ? "#ffd27a" : "#ffb04a") : t < 0.7 ? (r() < 0.5 ? "#ff8a32" : "#e0521e") : r() < 0.5 ? "#8a2a12" : "#2a1a12";
    g.fillStyle = col;
    g.beginPath();
    blobPath(g, cx + Math.cos(a) * d, cy + Math.sin(a) * d, RES * (1.4 + r() * 1.6), r, 6, 0.35);
    g.fill();
  }
  const heat = g.createRadialGradient(cx, cy, 0, cx, cy, R * 0.6);
  heat.addColorStop(0, "rgba(255,200,110,0.55)");
  heat.addColorStop(1, "rgba(255,120,40,0)");
  g.fillStyle = heat;
  g.beginPath();
  g.arc(cx, cy, R * 0.6, 0, Math.PI * 2);
  g.fill();
};

/** Water bucket by the anvil, for quenching. */
const paintBucket: Painter = (g, w, h) => {
  const cx = w / 2;
  const cy = h / 2;
  const R = w * 0.42;
  g.filter = `blur(${RES * 1.5}px)`;
  g.fillStyle = "rgba(20,12,4,0.45)";
  g.beginPath();
  g.arc(cx + RES * 2, cy + RES * 3, R, 0, Math.PI * 2);
  g.fill();
  g.filter = "none";
  g.fillStyle = "#3a2616";
  g.beginPath();
  g.arc(cx, cy, R + RES, 0, Math.PI * 2);
  g.fill();
  for (let i = 0; i < 12; i++) {
    g.fillStyle = i % 2 ? "#8a5c34" : "#9c6a3c";
    g.beginPath();
    g.moveTo(cx, cy);
    g.arc(cx, cy, R, (i / 12) * Math.PI * 2, ((i + 1) / 12) * Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = "#4a4f56";
  g.lineWidth = RES * 1.2;
  g.beginPath();
  g.arc(cx, cy, R * 0.92, 0, Math.PI * 2);
  g.stroke();
  const water = g.createRadialGradient(cx - R * 0.2, cy - R * 0.2, 0, cx, cy, R * 0.75);
  water.addColorStop(0, "#5f9fb8");
  water.addColorStop(1, "#24506a");
  g.fillStyle = water;
  g.beginPath();
  g.arc(cx, cy, R * 0.75, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "rgba(255,255,255,0.45)";
  g.beginPath();
  g.ellipse(cx - R * 0.25, cy - R * 0.3, R * 0.22, R * 0.08, -0.6, 0, Math.PI * 2);
  g.fill();
};

/** Jetty planks from above: boards with gaps, round posts at the corners. */
const paintJetty: Painter = (g, w, h) => {
  const r = rnd(61);
  const n = 8;
  const bh = (h - RES * 4) / n;
  g.fillStyle = "#3a2616";
  g.fillRect(RES * 2, RES * 1, w - RES * 4, h - RES * 2);
  for (let i = 0; i < n; i++) {
    const y = RES * 2 + i * bh;
    const off = (r() - 0.5) * RES * 2;
    g.fillStyle = shade(["#a97b4b", "#9a6e42", "#b3864f", "#8f653c"][Math.floor(r() * 4)], 0);
    g.beginPath();
    g.roundRect(RES * 3 + off, y + RES * 0.5, w - RES * 6, bh - RES * 1.2, RES);
    g.fill();
    g.strokeStyle = "rgba(70,44,20,0.35)";
    g.lineWidth = RES * 0.5;
    g.beginPath();
    g.moveTo(RES * 5 + off, y + bh * 0.5);
    g.lineTo(w - RES * 5 + off, y + bh * 0.5 + (r() - 0.5) * RES);
    g.stroke();
    g.fillStyle = "#3a3530";
    for (const nx of [RES * 7, w - RES * 7]) {
      g.beginPath();
      g.arc(nx + off, y + bh / 2, RES * 0.7, 0, Math.PI * 2);
      g.fill();
    }
  }
  for (const [x, y] of [[RES * 3, RES * 3], [w - RES * 3, RES * 3], [RES * 3, h - RES * 3], [w - RES * 3, h - RES * 3], [RES * 3, h / 2], [w - RES * 3, h / 2]]) {
    g.fillStyle = "#2a1a10";
    g.beginPath();
    g.arc(x, y, RES * 3.2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#8a6038";
    g.beginPath();
    g.arc(x, y, RES * 2.4, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(60,36,16,0.6)";
    g.lineWidth = RES * 0.5;
    g.beginPath();
    g.arc(x, y, RES * 1.2, 0, Math.PI * 2);
    g.stroke();
  }
};

const paintSword: Painter = (g, w, h) => {
  g.fillStyle = "#6b4a2e";
  g.fillRect(0, h * 0.4, w * 0.22, h * 0.2);
  g.fillStyle = "#c9a04a";
  g.fillRect(w * 0.2, h * 0.15, w * 0.06, h * 0.7);
  g.fillStyle = "#dfe6ec";
  g.beginPath();
  g.moveTo(w * 0.26, h * 0.36);
  g.lineTo(w * 0.9, h * 0.36);
  g.lineTo(w, h * 0.5);
  g.lineTo(w * 0.9, h * 0.64);
  g.lineTo(w * 0.26, h * 0.64);
  g.fill();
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

const paintStake: Painter = (g, w, h) => {
  g.fillStyle = "#7a5534";
  g.beginPath();
  g.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#a57b4e";
  g.beginPath();
  g.arc(w / 2 - 1, h / 2 - 1, w / 3, 0, Math.PI * 2);
  g.fill();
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

const paintDrop: Painter = (g, w, h) => {
  g.fillStyle = "rgba(200,235,255,0.9)";
  g.beginPath();
  g.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2);
  g.fill();
};

const paintPoof: Painter = (g, w, h) => {
  const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  grd.addColorStop(0, "rgba(240,240,240,0.9)");
  grd.addColorStop(1, "rgba(200,200,200,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
};

/** Effects and glows stay clean; grain on them looks like dirt. */
const NO_FINISH = new Set(["glow", "cloudshadow", "softshadow", "poof", "flame", "smoke"]);

export class Atlas {
  canvas: HTMLCanvasElement;
  frames = new Map<string, Frame>();

  constructor() {
    const defs: [string, number, number, Painter, number?][] = [];
    const forestry = skills.find((s) => s.kind === "gathering");
    (forestry?.nodes ?? []).forEach((n, i) => defs.push([`canopy_${n.id}`, 200, 200, paintCanopy(n.id, n.color, i)]));
    defs.push(["worker", 28, 28, paintPerson("#4f7fbf", "#5a3b22")]);
    defs.push(["apprentice", 28, 28, paintPerson("#bf6a4f", "#2b2b2b")]);
    // tools are small but held up close, so they get extra pixels for the shading
    const TOOL_RES = 4;
    defs.push(["axe", 26, 12, paintAxe, TOOL_RES]);
    defs.push(["hammer", 20, 10, paintHammer]);
    defs.push(["bench", 176, 96, paintBench]);
    defs.push(["tent", 70, 56, paintTent]);
    defs.push(["logpile", 50, 40, paintLogPile]);
    defs.push(["firepit", 72, 72, paintFirePit]);
    defs.push(["flame", 20, 34, paintFlame]);
    defs.push(["smoke", 40, 40, paintSmoke]);
    defs.push(["glow", 120, 120, paintGlow]);
    defs.push(["spark", 16, 16, paintSpark]);
    defs.push(["coin", 12, 12, paintCoin]);
    defs.push(["cloudshadow", 220, 140, paintCloudShadow]);
    for (const it of items) {
      const woody = it.category === "logs" || it.category === "planks" || it.category === "goods";
      if (it.category === "bars") defs.push([`chip_${it.id}`, 9, 5, paintIngot(it.color)]);
      else defs.push([`chip_${it.id}`, woody ? 9 : 7, woody ? 4 : 7, woody ? paintSplinter(it.color) : paintNugget(it.color, it.id.length)]);
    }
    for (const n of forestry?.nodes ?? []) defs.push([`leaf_${n.id}`, 9, 6, paintLeaf(n.color)]);
    for (const sk of skills) {
      if (sk.station.kind === "rock") (sk.nodes ?? []).forEach((n, i) => defs.push([`rock_${n.id}`, 180, 150, paintRock(n.color, i)]));
      if (sk.station.kind === "pond") for (const n of sk.nodes ?? []) defs.push([`fish_${n.id}`, 22, 10, paintFish(n.color)]);
    }
    enemyFrames().forEach(([name, look], i) => defs.push([name, ENEMY_SIZE, ENEMY_SIZE, paintEnemy(look, 100 + i)]));
    defs.push(["fighter", 28, 28, paintPerson("#3f5f8f", "#c9a04a")]);
    for (const [name, paint] of wearFrames()) defs.push([name, WEAR_SIZE, WEAR_SIZE, paint]);
    defs.push(["miner", 28, 28, paintPerson("#7a6a5a", "#3a2a1a")]);
    defs.push(["angler", 28, 28, paintPerson("#5a8a5a", "#8a6a3a")]);
    defs.push(["smith", 28, 28, paintPerson("#6a4a3a", "#1a1a1a")]);
    defs.push(["trader", 28, 28, paintPerson("#8a3a5a", "#e0d0b0")]);
    defs.push(["visitor_a", 28, 28, paintPerson("#4a7a8a", "#5a3a1a")]);
    defs.push(["visitor_b", 28, 28, paintPerson("#9a7a3a", "#2a1a10")]);
    defs.push(["visitor_c", 28, 28, paintPerson("#6a5a8a", "#c8c0b0")]);
    defs.push(["porter", 28, 28, paintPerson("#7a6040", "#4a2a14")]);
    defs.push(["farmhand", 28, 28, paintWorker("#5d86c4", "#6a4a24", "straw", "#3e5f92")]);
    defs.push(["herbalist", 28, 28, paintWorker("#8a6a44", "#d8c8a8", "scarf")]);
    defs.push(["cook", 28, 28, paintWorker("#e8e0d0", "#3a2a1a", "toque", "#c0392b")]);
    defs.push(["brewer", 28, 28, paintWorker("#3d6b5a", "#2a1a10", "brim")]);
    defs.push(["sword", 30, 10, paintSword]);
    defs.push(["pick", 24, 14, paintPick, TOOL_RES]);
    for (const c of METALS) {
      defs.push([`axe@${c}`, 26, 12, tintAxe(c), TOOL_RES]);
      defs.push([`pick@${c}`, 24, 14, tintPick(c), TOOL_RES]);
      defs.push([`hammer@${c}`, 20, 10, tintHammer(c)]);
    }
    defs.push(["dock", 40, 90, paintJetty]);
    defs.push(["anvil", 66, 58, paintAnvil]);
    defs.push(["furnace", 104, 80, paintFurnace]);
    defs.push(["bucket", 26, 26, paintBucket]);
    defs.push(["stake", 8, 8, paintStake]);
    defs.push(["sign", 40, 30, paintSign]);
    defs.push(["drop", 5, 5, paintDrop]);
    defs.push(["poof", 40, 40, paintPoof]);
    defs.push(["softshadow", 100, 100, paintSoftShadow]);

    // shelf packing
    const W = 2048;
    const pad = 2;
    let x = 0;
    let y = 0;
    let rowH = 0;
    const placed: [string, number, number, number, number, Painter, number, number, number][] = [];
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
      const finish = w0 >= 40 && h0 >= 24 && !NO_FINISH.has(name);
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d", { willReadFrequently: finish })!;
      paint(g, w, h);
      // bigger props get the same light and grain so everything sits in one painted world
      if (finish) {
        light(g, w, h, name.startsWith("canopy_") || name.startsWith("rock_") ? 1 : 0.7);
        grain(g, w, h, rnd(fx * 3 + fy), 16);
      }
      if (name.startsWith("rock_") || name.startsWith("canopy_")) this.edges.set(name, edgeProfile(g, w, h));
      ctx.drawImage(c, fx, fy);
      // tools pivot at their grip, everything else at the centre
      const base = name.split("@")[0];
      const grip = base === "axe" || base === "hammer" || base === "sword" || base === "pick";
      this.frames.set(name, { x: fx, y: fy, w, h, ax: grip ? 0 : w / 2, ay: h / 2, ...(res !== RES ? { res } : {}) });
    }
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

  paint(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, scale = 1, rot = 0, alpha = 1): void {
    let f = this.frames.get(name);
    if (!f) {
      const alias = this.deepAlias(name);
      f = alias ? this.frames.get(alias) : undefined;
      if (!f) return;
      this.frames.set(name, f);
    }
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
