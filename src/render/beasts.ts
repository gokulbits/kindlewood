// Enemy looks: each named enemy is a body plan plus colours and features, painted from above
// facing +x. The arena picks its attack animation from `attack`.
import { blobPath } from "./paint";

export type Plan = "beast" | "lizard" | "wyrm" | "humanoid" | "spirit" | "golem" | "crawler";
export type EnemyAttack = "pounce" | "charge" | "bite" | "slam" | "cast" | "breath";
type Feature =
  | "longEars" | "pointEars" | "roundEars" | "tuftEars"
  | "puffTail" | "bushyTail" | "thinTail" | "shortTail"
  | "spines" | "bristles" | "stripes" | "spots" | "moss" | "shell" | "ribs"
  | "tusks" | "antlers" | "horns" | "wings" | "armor" | "thorns" | "cracks" | "roots";

export interface EnemyLook {
  plan: Plan;
  attack: EnemyAttack;
  color: string;
  accent: string;
  /** glow for eyes, cracks, spells and breath */
  magic?: string;
  /** drawn size relative to a wolf */
  size: number;
  /** body length vs width for beasts */
  long?: number;
  features: Feature[];
}

export const ENEMY_LOOKS: Record<string, EnemyLook> = {
  "Thornback Hare": { plan: "beast", attack: "pounce", color: "#a08a68", accent: "#5f7a3a", size: 0.7, long: 1.1, features: ["longEars", "puffTail", "spines"] },
  "Bramble Boar": { plan: "beast", attack: "charge", color: "#6b4a36", accent: "#3a2a1e", size: 0.95, long: 1.25, features: ["roundEars", "shortTail", "bristles", "tusks"] },
  "Briar Wolf": { plan: "beast", attack: "pounce", color: "#76706a", accent: "#4f6a34", size: 0.9, long: 1.35, features: ["pointEars", "bushyTail", "thorns"] },
  "Barrow Rat": { plan: "beast", attack: "bite", color: "#6a5f55", accent: "#d8a0a0", size: 0.6, long: 1.3, features: ["roundEars", "thinTail"] },
  "Moss Ghoul": { plan: "humanoid", attack: "slam", color: "#7a8a6e", accent: "#4f7a3a", magic: "#b8f07a", size: 0.95, features: ["moss", "ribs"] },
  "Grave Hound": { plan: "beast", attack: "pounce", color: "#4a4440", accent: "#2a2624", magic: "#9af07a", size: 0.95, long: 1.4, features: ["pointEars", "thinTail", "ribs"] },
  "Ash Lizard": { plan: "lizard", attack: "bite", color: "#8a6a58", accent: "#e0602a", magic: "#ff9a40", size: 0.85, features: ["spots"] },
  "Cinder Imp": { plan: "humanoid", attack: "cast", color: "#b8442a", accent: "#3a1a14", magic: "#ffb040", size: 0.65, features: ["horns", "wings"] },
  "Coal Golem": { plan: "golem", attack: "slam", color: "#3c3c42", accent: "#26262a", magic: "#ff8a30", size: 1.15, features: ["cracks"] },
  "Snow Lynx": { plan: "beast", attack: "pounce", color: "#e4ded2", accent: "#8a8278", size: 0.85, long: 1.3, features: ["tuftEars", "shortTail", "spots"] },
  "Frost Wight": { plan: "spirit", attack: "cast", color: "#cfe6f2", accent: "#7aa8c8", magic: "#a8e8ff", size: 0.95, features: [] },
  "Icefang Bear": { plan: "beast", attack: "charge", color: "#e6ecef", accent: "#9ab8c8", size: 1.25, long: 1.2, features: ["roundEars", "shortTail"] },
  "Crater Crawler": { plan: "crawler", attack: "bite", color: "#4e4270", accent: "#2a2240", magic: "#c8a8ff", size: 0.85, features: [] },
  "Star-eaten Stag": { plan: "beast", attack: "charge", color: "#8a7a96", accent: "#d8c8ff", magic: "#e8dcff", size: 1.1, long: 1.4, features: ["pointEars", "shortTail", "antlers", "spots"] },
  "Meteor Wyrm": { plan: "wyrm", attack: "breath", color: "#6a3a7a", accent: "#2e1a3a", magic: "#ff9a50", size: 1.3, features: ["wings", "horns", "spots"] },
  "Hollow Knight": { plan: "humanoid", attack: "slam", color: "#4c4e5a", accent: "#2a2a32", magic: "#c8a0ff", size: 1.0, features: ["armor"] },
  "Spire Wraith": { plan: "spirit", attack: "cast", color: "#5a3a7a", accent: "#2a1a3a", magic: "#d08aff", size: 1.0, features: [] },
  "Echo Drake": { plan: "wyrm", attack: "breath", color: "#4a2a6a", accent: "#1e1030", magic: "#c8a8ff", size: 1.3, features: ["wings", "horns"] },
  "Wildborn Stalker": { plan: "beast", attack: "pounce", color: "#4a5a3a", accent: "#22301a", magic: "#e8e070", size: 1.1, long: 1.45, features: ["pointEars", "thinTail", "stripes"] },
  "Rootbound Titan": { plan: "golem", attack: "slam", color: "#5e4e36", accent: "#3a2e1e", magic: "#9ae07a", size: 1.4, features: ["roots", "moss"] },
  "Feral Thornlord": { plan: "humanoid", attack: "slam", color: "#3e6a3a", accent: "#24401e", magic: "#e0f07a", size: 1.2, features: ["thorns", "horns"] },
  "Mossback Behemoth": { plan: "beast", attack: "charge", color: "#5a6a46", accent: "#3a4a2a", size: 1.4, long: 1.2, features: ["roundEars", "shortTail", "shell", "moss"] },
  Gloomhorn: { plan: "beast", attack: "charge", color: "#2e2c3a", accent: "#4a4660", magic: "#a8a0ff", size: 1.2, long: 1.35, features: ["horns", "shortTail", "pointEars"] },
};

const NAMES = Object.keys(ENEMY_LOOKS);
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_");

/** Atlas frame for an enemy; names without a look borrow one, so new content never breaks. */
export function enemyFrame(name: string): string {
  if (ENEMY_LOOKS[name]) return `enemy_${slug(name)}`;
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `enemy_${slug(NAMES[h % NAMES.length])}`;
}

export function enemyLook(name: string): EnemyLook {
  return ENEMY_LOOKS[name] ?? ENEMY_LOOKS[NAMES[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0) % NAMES.length]];
}

export function enemyFrames(): [string, EnemyLook][] {
  return NAMES.map((n) => [`enemy_${slug(n)}`, ENEMY_LOOKS[n]]);
}

// ---------- painting ----------

type G = CanvasRenderingContext2D;

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function shadeHex(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** The dark that gathers where one part lies over another; faint enough not to read as a line. */
const SHADE = "rgba(20,14,10,0.34)";

/** Fill a shape twice: soft shade grown by `o`, then the colour. */
function inked(g: G, path: (grow: number) => void, fill: string | CanvasGradient, o: number, ink = SHADE): void {
  g.fillStyle = ink;
  path(o);
  g.fill();
  g.fillStyle = fill;
  path(0);
  g.fill();
}

function ellipse(g: G, x: number, y: number, rx: number, ry: number, rot = 0): void {
  g.beginPath();
  g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, Math.PI * 2);
}

function eyes(g: G, x: number, y: number, gap: number, r: number, glow?: string): void {
  for (const sy of [-1, 1]) {
    if (glow) {
      const grd = g.createRadialGradient(x, y + sy * gap, 0, x, y + sy * gap, r * 3);
      grd.addColorStop(0, glow);
      grd.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grd;
      g.fillRect(x - r * 3, y + sy * gap - r * 3, r * 6, r * 6);
    }
    g.fillStyle = glow ?? "#1a1210";
    ellipse(g, x, y + sy * gap, r, r * 0.8);
    g.fill();
    if (!glow) {
      g.fillStyle = "rgba(255,255,255,0.8)";
      ellipse(g, x + r * 0.3, y + sy * gap - r * 0.3, r * 0.35, r * 0.35);
      g.fill();
    }
  }
}

/**
 * A coat of fur over what's painted so far: short hairs in the colour under them, lying back
 * toward the tail and out from the spine, and running over the edge so it isn't cut clean.
 */
export function fur(g: G, w: number, h: number, seed: number): void {
  const r = rng(seed * 7 + 5);
  const d = g.getImageData(0, 0, w, h).data;
  const u = w / 100;
  g.lineCap = "round";
  for (let i = 0; i < 2600; i++) {
    const x = (0.04 + r() * 0.92) * w;
    const y = (0.2 + r() * 0.6) * h;
    const at = (Math.floor(y) * w + Math.floor(x)) * 4;
    if (d[at + 3] < 230) continue;
    const k = 0.62 + r() * 0.78;
    // eyes, noses and claws stay bare
    if (d[at] + d[at + 1] + d[at + 2] < 90) continue;
    const out = (y - h / 2) / h;
    const len = (1.6 + r() * 2.2) * u;
    const a = Math.PI - out * 2.6 + (r() - 0.5) * 0.5;
    g.strokeStyle = `rgba(${Math.min(255, d[at] * k)},${Math.min(255, d[at + 1] * k)},${Math.min(255, d[at + 2] * k)},0.8)`;
    g.lineWidth = (0.35 + r() * 0.4) * u;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    g.stroke();
  }
}

export function paintEnemy(look: EnemyLook, seed: number) {
  return (g: G, w: number, h: number): void => {
    const u = w / 100;
    const r = rng(seed);
    g.lineCap = "round";
    g.lineJoin = "round";
    switch (look.plan) {
      case "beast":
        return paintBeastPlan(g, w, h, u, r, look);
      case "lizard":
      case "wyrm":
        return paintLizardPlan(g, w, h, u, r, look);
      case "humanoid":
        return paintHumanoid(g, w, h, u * 1.35, r, look);
      case "spirit":
        return paintSpirit(g, w, h, u, look);
      case "golem":
        return paintGolem(g, w, h, u, r, look);
      case "crawler":
        return paintCrawler(g, w, h, u, r, look);
    }
  };
}

function paintBeastPlan(g: G, w: number, h: number, u: number, r: () => number, L: EnemyLook): void {
  const f = new Set(L.features);
  const cx = w * 0.46;
  const cy = h / 2;
  const len = 24 * u * (L.long ?? 1.2);
  // heavy animals (boar, bear) are broad across the shoulders; runners are slim
  const bulk = (L.long ?? 1.2) <= 1.25 ? 1.3 : 1;
  const wid = 10 * u * bulk;
  const dark = shadeHex(L.color, -0.45);
  const o = 1.6 * u;
  // tail
  const tailX = cx - len;
  g.strokeStyle = SHADE;
  if (f.has("bushyTail")) {
    inked(g, (k) => { g.beginPath(); g.moveTo(tailX + 4 * u, cy); g.quadraticCurveTo(tailX - 10 * u, cy - 8 * u, tailX - 20 * u, cy - 2 * u + 0 * k); g.quadraticCurveTo(tailX - 12 * u, cy + 7 * u + k, tailX + 4 * u, cy + 3 * u + k); g.closePath(); }, shadeHex(L.color, -0.1), o);
  } else if (f.has("thinTail")) {
    g.lineWidth = 3.4 * u;
    g.beginPath();
    g.moveTo(tailX + 4 * u, cy);
    g.bezierCurveTo(tailX - 10 * u, cy - 10 * u, tailX - 16 * u, cy + 12 * u, tailX - 28 * u, cy + 4 * u);
    g.stroke();
    // a rat's bare pink tail uses its accent; everything else a darker fur tone
    g.strokeStyle = L.size < 0.7 ? L.accent : shadeHex(L.color, -0.15);
    g.lineWidth = 1.8 * u;
    g.stroke();
  } else if (f.has("puffTail")) {
    inked(g, (k) => ellipse(g, tailX + 1 * u, cy, 6 * u + k, 6 * u + k), "#f2ece0", o);
  } else {
    inked(g, (k) => ellipse(g, tailX + 2 * u, cy, 5 * u + k, 3.5 * u + k), shadeHex(L.color, -0.15), o);
  }
  // legs in a trotting stride: mostly hidden under the body, paws showing past it
  const stride = Math.sin(r() * 6) > 0 ? 1 : -1;
  const legs: [number, number, number][] = [
    [cx + len * 0.5, -1, stride],
    [cx + len * 0.5, 1, -stride],
    [cx - len * 0.55, -1, -stride],
    [cx - len * 0.55, 1, stride],
  ];
  for (const [lx, side, step] of legs) {
    const px = lx + step * 5 * u;
    const py = cy + side * wid * 1.12;
    for (const pass of [0, 1]) {
      g.strokeStyle = pass ? dark : SHADE;
      g.lineWidth = ((pass ? 3.2 : 5.6) * u) * Math.max(1, bulk * 0.9);
      g.beginPath();
      g.moveTo(lx, cy + side * wid * 0.4);
      g.lineTo(px, py);
      g.stroke();
    }
    inked(g, (k) => ellipse(g, px + 0.6 * u, py, 2.8 * u * bulk + k, 2.3 * u * bulk + k), dark, o * 0.7);
  }
  // body: deep chest, a slight waist, then the haunches
  const body = (k: number) => {
    const pts: [number, number][] = [
      [cx - len - k, cy],
      [cx - len * 0.55, cy - wid * 0.85 - k],
      [cx - len * 0.05, cy - wid * 0.74 - k],
      [cx + len * 0.45, cy - wid - k],
      [cx + len * 0.92 + k, cy - wid * 0.5 - k],
      [cx + len * 0.92 + k, cy + wid * 0.5 + k],
      [cx + len * 0.45, cy + wid + k],
      [cx - len * 0.05, cy + wid * 0.74 + k],
      [cx - len * 0.55, cy + wid * 0.85 + k],
    ];
    g.beginPath();
    const mid = (i: number) => {
      const [ax, ay] = pts[i % pts.length];
      const [bx, by] = pts[(i + 1) % pts.length];
      return [(ax + bx) / 2, (ay + by) / 2] as const;
    };
    g.moveTo(...mid(0));
    for (let i = 1; i <= pts.length; i++) {
      const [x, y] = pts[i % pts.length];
      g.quadraticCurveTo(x, y, ...mid(i));
    }
    g.closePath();
  };
  const grd = g.createLinearGradient(0, cy - wid, 0, cy + wid);
  grd.addColorStop(0, shadeHex(L.color, 0.12));
  grd.addColorStop(0.5, L.color);
  grd.addColorStop(1, shadeHex(L.color, -0.2));
  inked(g, body, grd, o);
  // spine shading down the back
  g.strokeStyle = shadeHex(L.color, -0.25);
  g.lineWidth = 6 * u;
  g.globalAlpha = 0.5;
  g.beginPath();
  g.moveTo(cx - len * 0.85, cy);
  g.lineTo(cx + len * 0.6, cy);
  g.stroke();
  g.globalAlpha = 1;
  // fur strokes for texture
  g.strokeStyle = shadeHex(L.color, -0.3);
  g.lineWidth = 0.9 * u;
  g.globalAlpha = 0.5;
  g.beginPath();
  for (let i = 0; i < 40; i++) {
    const t = r() * 2 - 1;
    const sx = cx + t * len * 0.8;
    const sy = cy + (r() - 0.5) * wid * 1.5;
    g.moveTo(sx, sy);
    g.lineTo(sx - 3 * u, sy + (r() - 0.5) * u);
  }
  g.stroke();
  g.globalAlpha = 1;
  if (f.has("shell")) {
    inked(g, (k) => { g.beginPath(); blobPath(g, cx - 4 * u, cy, len * 0.8 + k, rng(3), 9, 0.05, (wid * 1.05 + k) / (len * 0.8 + k)); }, shadeHex(L.accent, 0.1), o);
    g.strokeStyle = shadeHex(L.accent, -0.35);
    g.lineWidth = 1.2 * u;
    for (const [px, py, pr] of [[-4, 0, 8], [-16, -7, 5], [-16, 7, 5], [8, -7, 5], [8, 7, 5]]) {
      g.beginPath();
      g.arc(cx + px * u, cy + py * u, pr * u, 0, Math.PI * 2);
      g.stroke();
    }
  }
  if (f.has("stripes")) {
    g.strokeStyle = L.accent;
    g.lineWidth = 2.6 * u;
    for (let i = -3; i <= 2; i++) {
      g.beginPath();
      g.moveTo(cx + i * 7 * u, cy - wid * 0.9);
      g.quadraticCurveTo(cx + i * 7 * u + 3 * u, cy, cx + i * 7 * u, cy + wid * 0.9);
      g.stroke();
    }
  }
  if (f.has("spots")) {
    g.fillStyle = L.accent;
    for (let i = 0; i < 12; i++) {
      ellipse(g, cx + (r() * 2 - 1) * len * 0.75, cy + (r() - 0.5) * wid * 1.4, 1.6 * u, 1.3 * u);
      g.fill();
    }
  }
  if (f.has("spines") || f.has("thorns")) {
    g.fillStyle = f.has("thorns") ? L.accent : shadeHex(L.accent, -0.2);
    for (let i = 0; i < 7; i++) {
      const sx = cx - len * 0.7 + i * len * 0.2;
      for (const side of [-1, 1]) {
        g.beginPath();
        g.moveTo(sx - 2 * u, cy + side * 2 * u);
        g.lineTo(sx - 5 * u, cy + side * (6 + r() * 3) * u);
        g.lineTo(sx + 1 * u, cy + side * 2 * u);
        g.fill();
      }
    }
  }
  if (f.has("bristles")) {
    g.strokeStyle = L.accent;
    g.lineWidth = 1.2 * u;
    g.beginPath();
    for (let i = 0; i < 16; i++) {
      const sx = cx - len * 0.6 + i * len * 0.08;
      g.moveTo(sx, cy + (r() - 0.5) * 3 * u);
      g.lineTo(sx - 3 * u, cy + (r() - 0.5) * 6 * u);
    }
    g.stroke();
  }
  if (f.has("ribs")) {
    g.strokeStyle = "rgba(230,222,200,0.55)";
    g.lineWidth = 1.2 * u;
    for (let i = 0; i < 4; i++) {
      const sx = cx - 4 * u + i * 5 * u;
      g.beginPath();
      g.moveTo(sx, cy - wid * 0.7);
      g.quadraticCurveTo(sx - 3 * u, cy, sx, cy + wid * 0.7);
      g.stroke();
    }
  }
  if (f.has("moss")) mossPatches(g, cx - 4 * u, cy, len * 0.7, wid * 0.8, u, r);
  // head
  const v = u * (0.72 + bulk * 0.12);
  const hx = cx + len * 0.95 + 4 * v;
  const hr = 10 * v * (f.has("tusks") ? 1.1 : 1);
  const snout = f.has("roundEars") && !f.has("tusks") && L.size < 0.7 ? 6 : f.has("pointEars") || f.has("tusks") || f.has("tuftEars") ? 9 : 5;
  const head = (k: number) => {
    g.beginPath();
    g.ellipse(hx, cy, hr + k, hr * 0.85 + k, 0, 0, Math.PI * 2);
    g.ellipse(hx + snout * v, cy, hr * 0.62 + k, hr * 0.48 + k, 0, 0, Math.PI * 2);
  };
  // ears behind/beside the head
  if (f.has("longEars")) {
    for (const s of [-1, 1]) inked(g, (k) => ellipse(g, hx - 10 * v, cy + s * 5 * v, 12 * v + k, 3.4 * v + k, s * 0.25), shadeHex(L.color, -0.05), o);
    g.fillStyle = "#d8a8a0";
    for (const s of [-1, 1]) {
      ellipse(g, hx - 10 * v, cy + s * 5 * v, 8 * v, 1.6 * v, s * 0.25);
      g.fill();
    }
  }
  if (f.has("antlers") || f.has("horns")) {
    const glow = f.has("antlers") ? L.accent : shadeHex(L.accent, 0.4);
    g.strokeStyle = SHADE;
    for (const pass of [0, 1]) {
      g.lineWidth = (pass ? 2.2 : 3.8) * v * (f.has("horns") ? 1.4 : 1);
      if (pass) g.strokeStyle = f.has("antlers") ? "#cdb890" : glow;
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(hx - 2 * v, cy + s * 5 * v);
        if (f.has("antlers")) {
          g.quadraticCurveTo(hx - 8 * v, cy + s * 16 * v, hx - 4 * v, cy + s * 24 * v);
          g.moveTo(hx - 6 * v, cy + s * 13 * v);
          g.lineTo(hx + 3 * v, cy + s * 16 * v);
          g.moveTo(hx - 5 * v, cy + s * 19 * v);
          g.lineTo(hx - 12 * v, cy + s * 23 * v);
        } else {
          g.quadraticCurveTo(hx - 10 * v, cy + s * 14 * v, hx - 16 * v, cy + s * 10 * v);
        }
        g.stroke();
      }
    }
    if (f.has("antlers") && L.magic) {
      for (let i = 0; i < 6; i++) {
        const grd = g.createRadialGradient(0, 0, 0, 0, 0, 3 * v);
        grd.addColorStop(0, L.magic);
        grd.addColorStop(1, "rgba(0,0,0,0)");
        g.save();
        g.translate(hx - (2 + r() * 10) * v, cy + (r() < 0.5 ? -1 : 1) * (10 + r() * 12) * v);
        g.fillStyle = grd;
        g.fillRect(-3 * v, -3 * v, 6 * v, 6 * v);
        g.restore();
      }
    }
  }
  inked(g, head, shadeHex(L.color, 0.05), o);
  if (f.has("pointEars") || f.has("tuftEars")) {
    for (const s of [-1, 1]) {
      inked(g, (k) => { g.beginPath(); g.moveTo(hx - 4 * v, cy + s * (3 * v - k)); g.lineTo(hx - 11 * v - k, cy + s * (10 * v + k)); g.lineTo(hx - 1 * v + k, cy + s * (8 * v + k)); g.closePath(); }, shadeHex(L.color, -0.15), o * 0.8);
      if (f.has("tuftEars")) {
        g.strokeStyle = "#2a2420";
        g.lineWidth = 1.2 * v;
        g.beginPath();
        g.moveTo(hx - 10 * v, cy + s * 9.5 * v);
        g.lineTo(hx - 14 * v, cy + s * 13 * v);
        g.stroke();
      }
    }
  }
  if (f.has("roundEars")) {
    for (const s of [-1, 1]) inked(g, (k) => ellipse(g, hx - 4 * v, cy + s * 8 * v, 3.6 * v + k, 3.6 * v + k), shadeHex(L.color, -0.15), o * 0.8);
  }
  if (f.has("tusks")) {
    g.strokeStyle = "#f2ead6";
    g.lineWidth = 2 * v;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(hx + 10 * v, cy + s * 4 * v);
      g.quadraticCurveTo(hx + 16 * v, cy + s * 8 * v, hx + 14 * v, cy + s * 11 * v);
      g.stroke();
    }
  }
  // nose and eyes
  g.fillStyle = "#1a1210";
  ellipse(g, hx + snout * v + hr * 0.55, cy, 2 * v, 2.4 * v);
  g.fill();
  // on a stag the glow is in its antlers, not its eyes
  eyes(g, hx + 2 * v, cy, 5 * v, 1.6 * v, f.has("antlers") ? undefined : L.magic);
}

function mossPatches(g: G, cx: number, cy: number, rx: number, ry: number, u: number, r: () => number): void {
  for (let i = 0; i < 9; i++) {
    const x = cx + (r() * 2 - 1) * rx;
    const y = cy + (r() * 2 - 1) * ry;
    g.fillStyle = r() < 0.5 ? "#5f8a3a" : "#7aa048";
    g.beginPath();
    blobPath(g, x, y, (2.5 + r() * 3) * u, r, 7, 0.35);
    g.fill();
  }
}

function paintLizardPlan(g: G, w: number, h: number, u: number, r: () => number, L: EnemyLook): void {
  const f = new Set(L.features);
  const wyrm = L.plan === "wyrm";
  const cx = w * 0.5;
  const cy = h / 2;
  const o = 1.6 * u;
  const dark = shadeHex(L.color, -0.4);
  // tail: a tapered S-curve behind
  const tail: [number, number][] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    tail.push([cx - 12 * u - t * (wyrm ? 34 : 30) * u, cy + Math.sin(t * 4) * 7 * u * t]);
  }
  for (const pass of [0, 1]) {
    for (let i = 0; i < tail.length - 1; i++) {
      const t = i / 12;
      g.strokeStyle = pass ? L.color : SHADE;
      g.lineWidth = (wyrm ? 9 : 7) * u * (1 - t * 0.85) + (pass ? 0 : o * 2);
      g.beginPath();
      g.moveTo(...tail[i]);
      g.lineTo(...tail[i + 1]);
      g.stroke();
    }
  }
  if (f.has("wings")) {
    for (const s of [-1, 1]) {
      const wing = (k: number) => {
        g.beginPath();
        g.moveTo(cx + 4 * u, cy + s * 5 * u);
        g.lineTo(cx - 2 * u - k, cy + s * (40 * u + k));
        g.quadraticCurveTo(cx - 8 * u, cy + s * 34 * u, cx - 14 * u, cy + s * (38 * u + k));
        g.quadraticCurveTo(cx - 18 * u, cy + s * 28 * u, cx - 26 * u - k, cy + s * (30 * u + k));
        g.quadraticCurveTo(cx - 22 * u, cy + s * 18 * u, cx - 10 * u, cy + s * 6 * u);
        g.closePath();
      };
      const mem = g.createLinearGradient(0, cy, 0, cy + s * 40 * u);
      mem.addColorStop(0, shadeHex(L.accent, 0.15));
      mem.addColorStop(1, shadeHex(L.color, 0.15));
      inked(g, wing, mem, o);
      g.strokeStyle = dark;
      g.lineWidth = 1.4 * u;
      g.beginPath();
      for (const [ex, ey] of [[-2, 40], [-14, 38], [-26, 30]]) {
        g.moveTo(cx + 2 * u, cy + s * 6 * u);
        g.lineTo(cx + ex * u, cy + s * ey * u);
      }
      g.stroke();
    }
  }
  // splayed legs with toes
  for (const [lx, s] of [[8, -1], [8, 1], [-10, -1], [-10, 1]]) {
    g.strokeStyle = SHADE;
    g.lineWidth = 5.5 * u;
    const kx = cx + lx * u;
    const fx = kx + (lx > 0 ? 6 : -6) * u;
    const fy = cy + s * 15 * u;
    for (const pass of [0, 1]) {
      g.strokeStyle = pass ? dark : SHADE;
      g.lineWidth = (pass ? 3.4 : 5.6) * u;
      g.beginPath();
      g.moveTo(kx, cy + s * 4 * u);
      g.lineTo(kx - (lx > 0 ? -2 : 2) * u, cy + s * 11 * u);
      g.lineTo(fx, fy);
      g.stroke();
    }
    g.strokeStyle = dark;
    g.lineWidth = 1.2 * u;
    g.beginPath();
    for (const a of [-0.5, 0, 0.5]) {
      g.moveTo(fx, fy);
      g.lineTo(fx + Math.cos(s * Math.PI / 2 + a) * 3.5 * u, fy + Math.sin(s * Math.PI / 2 + a) * 3.5 * u);
    }
    g.stroke();
  }
  // body and neck
  const body = (k: number) => {
    g.beginPath();
    g.ellipse(cx, cy, 17 * u + k, 9 * u + k, 0, 0, Math.PI * 2);
  };
  const grd = g.createLinearGradient(0, cy - 9 * u, 0, cy + 9 * u);
  grd.addColorStop(0, shadeHex(L.color, 0.15));
  grd.addColorStop(1, shadeHex(L.color, -0.2));
  inked(g, body, grd, o);
  // back ridge of scales
  g.fillStyle = L.accent;
  for (let i = 0; i < 9; i++) {
    const sx = cx - 14 * u + i * 3.6 * u;
    g.beginPath();
    g.moveTo(sx, cy - 1.4 * u);
    g.lineTo(sx + 2 * u, cy);
    g.lineTo(sx, cy + 1.4 * u);
    g.lineTo(sx - 2 * u, cy);
    g.fill();
  }
  if (f.has("spots")) {
    for (let i = 0; i < 10; i++) {
      const grd2 = g.createRadialGradient(0, 0, 0, 0, 0, 2.2 * u);
      grd2.addColorStop(0, L.magic ?? L.accent);
      grd2.addColorStop(1, "rgba(0,0,0,0)");
      g.save();
      g.translate(cx + (r() * 2 - 1) * 14 * u, cy + (r() - 0.5) * 12 * u);
      g.fillStyle = grd2;
      g.fillRect(-2.2 * u, -2.2 * u, 4.4 * u, 4.4 * u);
      g.restore();
    }
  }
  // head: a long wedge with a jaw line
  const hx = cx + 20 * u;
  const head = (k: number) => {
    g.beginPath();
    g.moveTo(hx - 4 * u, cy - 6 * u - k);
    g.quadraticCurveTo(hx + 8 * u, cy - 7 * u - k, hx + 16 * u + k, cy - 1.5 * u);
    g.quadraticCurveTo(hx + 18 * u + k, cy, hx + 16 * u + k, cy + 1.5 * u);
    g.quadraticCurveTo(hx + 8 * u, cy + 7 * u + k, hx - 4 * u, cy + 6 * u + k);
    g.closePath();
  };
  inked(g, head, shadeHex(L.color, 0.05), o);
  if (f.has("horns")) {
    g.lineWidth = 2.4 * u;
    for (const s of [-1, 1]) {
      g.strokeStyle = SHADE;
      g.lineWidth = 3.8 * u;
      g.beginPath();
      g.moveTo(hx, cy + s * 4 * u);
      g.quadraticCurveTo(hx - 6 * u, cy + s * 10 * u, hx - 12 * u, cy + s * 9 * u);
      g.stroke();
      g.strokeStyle = "#d8ccb0";
      g.lineWidth = 2.2 * u;
      g.stroke();
    }
  }
  g.strokeStyle = shadeHex(L.color, -0.45);
  g.lineWidth = 0.8 * u;
  g.beginPath();
  g.moveTo(hx + 2 * u, cy);
  g.lineTo(hx + 15 * u, cy);
  g.stroke();
  eyes(g, hx + 4 * u, cy, 4 * u, 1.5 * u, L.magic);
}

function paintHumanoid(g: G, w: number, h: number, u: number, r: () => number, L: EnemyLook): void {
  const f = new Set(L.features);
  const cx = w * 0.48;
  const cy = h / 2;
  const o = 1.6 * u;
  if (f.has("wings")) {
    for (const s of [-1, 1]) {
      inked(g, (k) => {
        g.beginPath();
        g.moveTo(cx - 4 * u, cy + s * 6 * u);
        g.quadraticCurveTo(cx - 20 * u - k, cy + s * 16 * u, cx - 26 * u - k, cy + s * (30 * u + k));
        g.quadraticCurveTo(cx - 14 * u, cy + s * 22 * u, cx - 10 * u, cy + s * 24 * u);
        g.quadraticCurveTo(cx - 8 * u, cy + s * 14 * u, cx - 2 * u, cy + s * 10 * u);
        g.closePath();
      }, shadeHex(L.accent, 0.2), o);
    }
  }
  // arms reaching forward, with claws or fists
  for (const s of [-1, 1]) {
    const ax = cx + 14 * u;
    const ay = cy + s * 15 * u;
    for (const pass of [0, 1]) {
      g.strokeStyle = pass ? (f.has("armor") ? "#6a6e7a" : shadeHex(L.color, -0.1)) : SHADE;
      g.lineWidth = (pass ? 5 : 7.6) * u;
      g.beginPath();
      g.moveTo(cx, cy + s * 12 * u);
      g.quadraticCurveTo(cx + 8 * u, cy + s * 18 * u, ax, ay);
      g.stroke();
    }
    inked(g, (k) => ellipse(g, ax + 2 * u, ay, 4 * u + k, 3.6 * u + k), f.has("armor") ? "#7a7e8a" : shadeHex(L.color, 0.05), o * 0.8);
    if (!f.has("armor")) {
      g.strokeStyle = "#e8e0c8";
      g.lineWidth = 1 * u;
      g.beginPath();
      for (const a of [-0.5, 0, 0.5]) {
        g.moveTo(ax + 5 * u, ay + a * 4 * u);
        g.lineTo(ax + 9 * u, ay + a * 5 * u);
      }
      g.stroke();
    }
  }
  if (f.has("armor")) {
    // greatsword held out in front
    g.strokeStyle = SHADE;
    g.lineWidth = 5 * u;
    g.beginPath();
    g.moveTo(cx + 16 * u, cy + 14 * u);
    g.lineTo(cx + 44 * u, cy + 4 * u);
    g.stroke();
    g.strokeStyle = "#cfd6de";
    g.lineWidth = 3 * u;
    g.stroke();
    g.strokeStyle = "#8a6a3a";
    g.lineWidth = 6 * u;
    g.beginPath();
    g.moveTo(cx + 15 * u, cy + 9 * u);
    g.lineTo(cx + 17 * u, cy + 19 * u);
    g.stroke();
  }
  // shoulders / torso seen from above
  const torso = (k: number) => {
    g.beginPath();
    g.ellipse(cx, cy, 10 * u + k, 16 * u + k, 0, 0, Math.PI * 2);
  };
  const grd = g.createLinearGradient(0, cy - 16 * u, 0, cy + 16 * u);
  grd.addColorStop(0, shadeHex(L.color, 0.15));
  grd.addColorStop(1, shadeHex(L.color, -0.2));
  inked(g, torso, grd, o);
  if (f.has("armor")) {
    for (const s of [-1, 1]) inked(g, (k) => ellipse(g, cx, cy + s * 11 * u, 8 * u + k, 6 * u + k), "#7a7e8a", o * 0.7);
    g.strokeStyle = "rgba(255,255,255,0.35)";
    g.lineWidth = 1 * u;
    g.beginPath();
    g.moveTo(cx - 6 * u, cy - 4 * u);
    g.lineTo(cx + 6 * u, cy - 4 * u);
    g.moveTo(cx - 6 * u, cy + 4 * u);
    g.lineTo(cx + 6 * u, cy + 4 * u);
    g.stroke();
  }
  if (f.has("ribs")) {
    g.strokeStyle = "rgba(230,222,200,0.5)";
    g.lineWidth = 1.1 * u;
    for (let i = -2; i <= 2; i++) {
      g.beginPath();
      g.moveTo(cx - 6 * u, cy + i * 4 * u);
      g.quadraticCurveTo(cx, cy + i * 4 * u + 2 * u, cx + 6 * u, cy + i * 4 * u);
      g.stroke();
    }
  }
  if (f.has("moss")) mossPatches(g, cx - 2 * u, cy, 8 * u, 13 * u, u, r);
  if (f.has("thorns")) {
    g.fillStyle = L.accent;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const bx = cx + Math.cos(a) * 9 * u;
      const by = cy + Math.sin(a) * 15 * u;
      g.beginPath();
      g.moveTo(bx - Math.sin(a) * 1.6 * u, by + Math.cos(a) * 1.6 * u);
      g.lineTo(bx + Math.cos(a) * 6 * u, by + Math.sin(a) * 6 * u);
      g.lineTo(bx + Math.sin(a) * 1.6 * u, by - Math.cos(a) * 1.6 * u);
      g.fill();
    }
  }
  // head
  const hx = cx + 6 * u;
  if (f.has("horns")) {
    for (const s of [-1, 1]) {
      for (const pass of [0, 1]) {
        g.strokeStyle = pass ? "#d8ccb0" : SHADE;
        g.lineWidth = (pass ? 2.2 : 3.8) * u;
        g.beginPath();
        g.moveTo(hx, cy + s * 4 * u);
        g.quadraticCurveTo(hx - 3 * u, cy + s * 11 * u, hx - 10 * u, cy + s * 12 * u);
        g.stroke();
      }
    }
  }
  inked(g, (k) => ellipse(g, hx, cy, 7.5 * u + k, 7 * u + k), f.has("armor") ? "#6a6e7a" : shadeHex(L.color, 0.08), o);
  if (f.has("armor")) {
    g.fillStyle = "#16161c";
    g.fillRect(hx + 3 * u, cy - 4.5 * u, 2 * u, 9 * u);
    g.fillStyle = L.magic ?? "#fff";
    g.fillRect(hx + 3.4 * u, cy - 3 * u, 1.2 * u, 1.6 * u);
    g.fillRect(hx + 3.4 * u, cy + 1.4 * u, 1.2 * u, 1.6 * u);
    // plume
    g.strokeStyle = "#8a2a3a";
    g.lineWidth = 2.4 * u;
    g.beginPath();
    g.moveTo(hx - 2 * u, cy);
    g.quadraticCurveTo(hx - 10 * u, cy + 2 * u, hx - 16 * u, cy - 2 * u);
    g.stroke();
  } else {
    if (f.has("thorns")) {
      g.fillStyle = L.magic ?? L.accent;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        g.beginPath();
        g.arc(hx + Math.cos(a) * 6 * u, cy + Math.sin(a) * 6 * u, 1.3 * u, 0, Math.PI * 2);
        g.fill();
      }
    }
    eyes(g, hx + 4 * u, cy, 3 * u, 1.3 * u, L.magic);
  }
}

function paintSpirit(g: G, w: number, h: number, u: number, L: EnemyLook): void {
  const cx = w * 0.52;
  const cy = h / 2;
  // a hooded shape trailing off into tatters behind
  const cloak = new Path2D();
  cloak.moveTo(cx + 12 * u, cy);
  cloak.bezierCurveTo(cx + 12 * u, cy - 18 * u, cx - 10 * u, cy - 22 * u, cx - 20 * u, cy - 16 * u);
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const y = cy - 16 * u + t * 32 * u;
    cloak.lineTo(cx - (i % 2 ? 26 : 38) * u, y);
  }
  cloak.bezierCurveTo(cx - 10 * u, cy + 22 * u, cx + 12 * u, cy + 18 * u, cx + 12 * u, cy);
  const glow = g.createRadialGradient(cx, cy, 0, cx, cy, 44 * u);
  glow.addColorStop(0, L.magic ?? L.color);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  g.globalAlpha = 0.35;
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);
  g.globalAlpha = 1;
  const grd = g.createLinearGradient(cx + 12 * u, 0, cx - 38 * u, 0);
  grd.addColorStop(0, L.color);
  grd.addColorStop(0.6, shadeHex(L.color, -0.2));
  grd.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grd;
  g.fill(cloak);
  g.strokeStyle = shadeHex(L.accent, -0.2);
  g.lineWidth = 1.2 * u;
  g.globalAlpha = 0.6;
  g.stroke(cloak);
  g.globalAlpha = 1;
  // reaching wisps for hands
  for (const s of [-1, 1]) {
    g.strokeStyle = L.color;
    g.lineWidth = 3 * u;
    g.beginPath();
    g.moveTo(cx + 2 * u, cy + s * 12 * u);
    g.quadraticCurveTo(cx + 14 * u, cy + s * 18 * u, cx + 20 * u, cy + s * 12 * u);
    g.stroke();
  }
  // dark hood opening and burning eyes
  g.fillStyle = shadeHex(L.accent, -0.6);
  ellipse(g, cx + 4 * u, cy, 7 * u, 8 * u);
  g.fill();
  eyes(g, cx + 6 * u, cy, 3 * u, 1.4 * u, L.magic ?? "#fff");
}

function paintGolem(g: G, w: number, h: number, u: number, r: () => number, L: EnemyLook): void {
  const f = new Set(L.features);
  const cx = w * 0.46;
  const cy = h / 2;
  const o = 1.8 * u;
  const rock = (x: number, y: number, rad: number, seed: number, tone: number) =>
    inked(g, (k) => { g.beginPath(); blobPath(g, x, y, rad + k, rng(seed), 7, 0.22); }, shadeHex(L.color, tone), o);
  // fists out front, shoulders, body, head: all boulders
  rock(cx + 20 * u, cy - 22 * u, 8 * u, 11, 0.05);
  rock(cx + 20 * u, cy + 22 * u, 8 * u, 12, 0.05);
  rock(cx + 2 * u, cy - 19 * u, 10 * u, 13, 0);
  rock(cx + 2 * u, cy + 19 * u, 10 * u, 14, -0.05);
  rock(cx - 4 * u, cy, 19 * u, 15, 0.08);
  rock(cx + 14 * u, cy, 8 * u, 16, 0.15);
  // facets: light top-left edges
  g.strokeStyle = "rgba(255,255,255,0.22)";
  g.lineWidth = 1.4 * u;
  g.beginPath();
  g.arc(cx - 4 * u, cy, 15 * u, Math.PI * 1.05, Math.PI * 1.5);
  g.stroke();
  if (f.has("cracks") && L.magic) {
    g.strokeStyle = L.magic;
    g.lineWidth = 1.4 * u;
    g.shadowColor = L.magic;
    g.shadowBlur = 4 * u;
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      let x = cx - 4 * u + (r() - 0.5) * 20 * u;
      let y = cy + (r() - 0.5) * 22 * u;
      g.moveTo(x, y);
      for (let k = 0; k < 3; k++) {
        x += (r() - 0.5) * 8 * u;
        y += (r() - 0.5) * 8 * u;
        g.lineTo(x, y);
      }
    }
    g.stroke();
    g.shadowBlur = 0;
  }
  if (f.has("roots")) {
    g.strokeStyle = "#4a3620";
    g.lineWidth = 2 * u;
    g.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = r() * Math.PI * 2;
      g.moveTo(cx - 4 * u + Math.cos(a) * 8 * u, cy + Math.sin(a) * 8 * u);
      g.quadraticCurveTo(cx - 4 * u + Math.cos(a + 0.5) * 18 * u, cy + Math.sin(a + 0.5) * 18 * u, cx - 4 * u + Math.cos(a + 0.3) * 26 * u, cy + Math.sin(a + 0.3) * 26 * u);
    }
    g.stroke();
  }
  if (f.has("moss")) mossPatches(g, cx - 4 * u, cy, 14 * u, 22 * u, u, r);
  eyes(g, cx + 18 * u, cy, 3 * u, 1.5 * u, L.magic ?? "#ffd080");
}

function paintCrawler(g: G, w: number, h: number, u: number, r: () => number, L: EnemyLook): void {
  const cx = w * 0.46;
  const cy = h / 2;
  const o = 1.5 * u;
  const dark = shadeHex(L.color, -0.5);
  // six jointed legs
  for (const lx of [-10, 0, 10]) {
    for (const s of [-1, 1]) {
      for (const pass of [0, 1]) {
        g.strokeStyle = pass ? dark : "rgba(10,8,14,0.9)";
        g.lineWidth = (pass ? 2 : 3.6) * u;
        g.beginPath();
        g.moveTo(cx + lx * u, cy + s * 6 * u);
        g.lineTo(cx + (lx + 4) * u, cy + s * 16 * u);
        g.lineTo(cx + (lx - 3) * u, cy + s * 26 * u);
        g.stroke();
      }
    }
  }
  // segmented abdomen and carapace
  inked(g, (k) => ellipse(g, cx - 14 * u, cy, 12 * u + k, 10 * u + k), shadeHex(L.color, -0.1), o);
  inked(g, (k) => ellipse(g, cx + 2 * u, cy, 12 * u + k, 11 * u + k), L.color, o);
  g.strokeStyle = dark;
  g.lineWidth = 1 * u;
  g.beginPath();
  for (const x of [-20, -14, -8]) {
    g.moveTo(cx + x * u, cy - 8 * u);
    g.quadraticCurveTo(cx + (x + 2) * u, cy, cx + x * u, cy + 8 * u);
  }
  g.moveTo(cx + 2 * u, cy - 11 * u);
  g.lineTo(cx + 2 * u, cy + 11 * u);
  g.stroke();
  g.fillStyle = "rgba(255,255,255,0.25)";
  ellipse(g, cx - 1 * u, cy - 4 * u, 5 * u, 2.5 * u, -0.3);
  g.fill();
  if (L.magic) {
    for (let i = 0; i < 6; i++) {
      const grd = g.createRadialGradient(0, 0, 0, 0, 0, 2.4 * u);
      grd.addColorStop(0, L.magic);
      grd.addColorStop(1, "rgba(0,0,0,0)");
      g.save();
      g.translate(cx - 14 * u + (r() - 0.5) * 16 * u, cy + (r() - 0.5) * 14 * u);
      g.fillStyle = grd;
      g.fillRect(-2.4 * u, -2.4 * u, 4.8 * u, 4.8 * u);
      g.restore();
    }
  }
  // head with mandibles
  inked(g, (k) => ellipse(g, cx + 16 * u, cy, 6 * u + k, 7 * u + k), shadeHex(L.color, 0.1), o);
  for (const s of [-1, 1]) {
    for (const pass of [0, 1]) {
      g.strokeStyle = pass ? "#d8c8a0" : "rgba(10,8,14,0.9)";
      g.lineWidth = (pass ? 1.8 : 3.2) * u;
      g.beginPath();
      g.moveTo(cx + 20 * u, cy + s * 3 * u);
      g.quadraticCurveTo(cx + 28 * u, cy + s * 6 * u, cx + 27 * u, cy + s * 1 * u);
      g.stroke();
    }
  }
  eyes(g, cx + 18 * u, cy, 3.4 * u, 1.3 * u, L.magic);
}
