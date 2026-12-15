// Ground for the fighting ring, one look per zone: painted once into a canvas and faded in
// over the camp's dirt, plus a little weather drawn live on top.
import { RecPath } from "./gpu/recpath";
import type { ZoneDef } from "../engine/content";
import { blobPath, grain } from "./paint";

export type ArenaTheme = "briar" | "barrows" | "cinder" | "frost" | "starfall" | "spire" | "deepwild";
const BY_INDEX: ArenaTheme[] = ["briar", "barrows", "cinder", "frost", "starfall", "spire"];

export function themeFor(zone: ZoneDef): ArenaTheme {
  return BY_INDEX[zone.index] ?? "deepwild";
}

/** Floor canvases are this many pixels per world unit. */
export const FLOOR_RES = 1.5;
/** How far past the ring the floor fades out. */
export const FLOOR_PAD = 34;

type G = CanvasRenderingContext2D;
type Rng = () => number;

function rng(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** A random point in the disc, a bit denser toward the middle if `bias` > 1. */
function inDisc(r: Rng, R: number, bias = 1): [number, number] {
  const a = r() * Math.PI * 2;
  const d = Math.pow(r(), 0.5 * bias) * R;
  return [Math.cos(a) * d, Math.sin(a) * d];
}

function blob(g: G, x: number, y: number, rad: number, r: Rng, fill: string | CanvasGradient, lumps = 8, wob = 0.35, squash = 1): void {
  g.fillStyle = fill;
  g.beginPath();
  blobPath(g, x, y, rad, r, lumps, wob, squash);
  g.fill();
}

function soft(g: G, x: number, y: number, rad: number, color: string, alpha: number): void {
  const grd = g.createRadialGradient(x, y, 0, x, y, rad);
  grd.addColorStop(0, color);
  grd.addColorStop(1, "rgba(0,0,0,0)");
  g.globalAlpha = alpha;
  g.fillStyle = grd;
  g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  g.globalAlpha = 1;
}

function tufts(g: G, r: Rng, R: number, n: number, colors: string[], len = 5): void {
  g.lineCap = "round";
  for (const c of colors) {
    g.strokeStyle = c;
    g.lineWidth = 1.1;
    g.beginPath();
    for (let i = 0; i < n / colors.length; i++) {
      const [x, y] = inDisc(r, R);
      for (let k = 0; k < 4; k++) {
        const a = -Math.PI / 2 + (r() - 0.5) * 1.6;
        const l = len * (0.5 + r() * 0.7);
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      }
    }
    g.stroke();
  }
}

function pebbles(g: G, r: Rng, R: number, n: number, base: string, light: string, size = 2.4): void {
  for (let i = 0; i < n; i++) {
    const [x, y] = inDisc(r, R);
    const s = size * (0.5 + r());
    g.fillStyle = "rgba(0,0,0,0.25)";
    g.beginPath();
    g.ellipse(x + 0.6, y + 0.8, s, s * 0.75, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = base;
    g.beginPath();
    g.ellipse(x, y, s, s * 0.75, r(), 0, Math.PI * 2);
    g.fill();
    g.fillStyle = light;
    g.beginPath();
    g.ellipse(x - s * 0.3, y - s * 0.3, s * 0.4, s * 0.3, 0, 0, Math.PI * 2);
    g.fill();
  }
}

function stone(g: G, x: number, y: number, rad: number, r: Rng, base: string, top: string, squash = 0.8): void {
  blob(g, x + rad * 0.15, y + rad * 0.25, rad, rng(Math.floor(r() * 1e6)), "rgba(0,0,0,0.3)", 7, 0.25, squash);
  const seed = Math.floor(r() * 1e6);
  blob(g, x, y, rad, rng(seed), base, 7, 0.25, squash);
  blob(g, x - rad * 0.12, y - rad * 0.15, rad * 0.75, rng(seed), top, 7, 0.25, squash);
}

// ---------- the themes ----------

function paintBriar(g: G, R: number, r: Rng): void {
  g.fillStyle = "#6f6a3e";
  g.fillRect(-R - FLOOR_PAD, -R - FLOOR_PAD, (R + FLOOR_PAD) * 2, (R + FLOOR_PAD) * 2);
  for (let i = 0; i < 26; i++) {
    const [x, y] = inDisc(r, R);
    blob(g, x, y, 10 + r() * 22, r, r() < 0.5 ? "#5f7034" : "#7c7446", 9, 0.4);
  }
  // trampled dirt in the middle where the fighting happens
  const mid = g.createRadialGradient(0, 8, 0, 0, 8, R * 0.7);
  mid.addColorStop(0, "rgba(128,100,66,0.85)");
  mid.addColorStop(1, "rgba(128,100,66,0)");
  g.fillStyle = mid;
  g.fillRect(-R, -R, R * 2, R * 2);
  tufts(g, r, R, 160, ["#4f6a2a", "#6f8a3a", "#8a9a4a"], 6);
  // bramble clumps round the edge: dark tangles of thorny canes with red berries
  for (let i = 0; i < 9; i++) {
    const a = r() * Math.PI * 2;
    const d = R * (0.72 + r() * 0.2);
    const cx = Math.cos(a) * d;
    const cy = Math.sin(a) * d;
    blob(g, cx + 2, cy + 3, 14 + r() * 6, r, "rgba(0,0,0,0.28)", 9, 0.4);
    blob(g, cx, cy, 13 + r() * 6, r, "#2f4a22", 9, 0.45);
    g.strokeStyle = "#5a3a24";
    g.lineWidth = 1.4;
    g.beginPath();
    for (let k = 0; k < 6; k++) {
      const a0 = r() * Math.PI * 2;
      g.moveTo(cx, cy);
      g.quadraticCurveTo(cx + Math.cos(a0 + 0.8) * 10, cy + Math.sin(a0 + 0.8) * 10, cx + Math.cos(a0) * 18, cy + Math.sin(a0) * 18);
    }
    g.stroke();
    for (let k = 0; k < 10; k++) {
      g.fillStyle = r() < 0.5 ? "#3f6a2a" : "#507a34";
      g.beginPath();
      g.ellipse(cx + (r() - 0.5) * 22, cy + (r() - 0.5) * 22, 3, 1.8, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "#b0283a";
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      g.arc(cx + (r() - 0.5) * 18, cy + (r() - 0.5) * 18, 1.4, 0, Math.PI * 2);
      g.fill();
    }
  }
  // fallen leaves
  for (let i = 0; i < 40; i++) {
    const [x, y] = inDisc(r, R);
    g.fillStyle = ["#a8742e", "#8a5a24", "#c08a3a"][i % 3];
    g.beginPath();
    g.ellipse(x, y, 2.4, 1.3, r() * 3, 0, Math.PI * 2);
    g.fill();
  }
}

function paintBarrows(g: G, R: number, r: Rng): void {
  g.fillStyle = "#4a4e3e";
  g.fillRect(-R - FLOOR_PAD, -R - FLOOR_PAD, (R + FLOOR_PAD) * 2, (R + FLOOR_PAD) * 2);
  for (let i = 0; i < 30; i++) {
    const [x, y] = inDisc(r, R);
    blob(g, x, y, 8 + r() * 20, r, r() < 0.6 ? "#3e5a34" : "#55583f", 9, 0.4);
  }
  // burial mounds: long low humps, lit on top
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + r() * 0.6;
    const d = R * (0.68 + r() * 0.12);
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d;
    const rot = a + Math.PI / 2;
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.fillStyle = "rgba(0,0,0,0.3)";
    g.beginPath();
    g.ellipse(2, 3, 22, 10, 0, 0, Math.PI * 2);
    g.fill();
    const hump = g.createLinearGradient(0, -10, 0, 10);
    hump.addColorStop(0, "#5f7a44");
    hump.addColorStop(1, "#33452a");
    g.fillStyle = hump;
    g.beginPath();
    g.ellipse(0, 0, 21, 9, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    // a weathered headstone at one end
    const hx = x + Math.cos(rot) * 24;
    const hy = y + Math.sin(rot) * 24;
    stone(g, hx, hy, 5.5, r, "#6f7070", "#9a9a94", 0.55);
  }
  // standing stones in a broken ring
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    if (r() < 0.25) continue;
    stone(g, Math.cos(a) * R * 0.93, Math.sin(a) * R * 0.93, 6 + r() * 3, r, "#5f625c", "#8a8c84");
  }
  // moss creeping over everything, and the odd bone
  for (let i = 0; i < 18; i++) {
    const [x, y] = inDisc(r, R);
    blob(g, x, y, 2 + r() * 4, r, r() < 0.5 ? "#6a9a3a" : "#4f7a30", 7, 0.5);
  }
  g.strokeStyle = "#ded6c0";
  g.lineCap = "round";
  g.lineWidth = 1.6;
  for (let i = 0; i < 6; i++) {
    const [x, y] = inDisc(r, R * 0.8);
    const a = r() * Math.PI;
    g.beginPath();
    g.moveTo(x - Math.cos(a) * 4, y - Math.sin(a) * 4);
    g.lineTo(x + Math.cos(a) * 4, y + Math.sin(a) * 4);
    g.stroke();
  }
  soft(g, 0, 0, R * 1.1, "rgba(40,60,50,1)", 0.25);
}

function cracks(r: Rng, R: number, n: number): Path2D {
  const p = new RecPath();
  for (let i = 0; i < n; i++) {
    let [x, y] = inDisc(r, R * 0.95);
    let a = r() * Math.PI * 2;
    p.moveTo(x, y);
    const steps = 4 + Math.floor(r() * 5);
    for (let k = 0; k < steps; k++) {
      a += (r() - 0.5) * 1.2;
      x += Math.cos(a) * (5 + r() * 7);
      y += Math.sin(a) * (5 + r() * 7);
      p.lineTo(x, y);
      if (r() < 0.25) {
        p.moveTo(x, y);
        p.lineTo(x + Math.cos(a + 1.2) * 6, y + Math.sin(a + 1.2) * 6);
        p.moveTo(x, y);
      }
    }
  }
  return p;
}

function paintCinder(g: G, R: number, r: Rng): Path2D {
  g.fillStyle = "#3a3634";
  g.fillRect(-R - FLOOR_PAD, -R - FLOOR_PAD, (R + FLOOR_PAD) * 2, (R + FLOOR_PAD) * 2);
  for (let i = 0; i < 30; i++) {
    const [x, y] = inDisc(r, R);
    blob(g, x, y, 8 + r() * 22, r, ["#2e2a2a", "#4a4440", "#5a524c"][i % 3], 8, 0.4);
  }
  // pale ash drifts
  for (let i = 0; i < 12; i++) {
    const [x, y] = inDisc(r, R);
    soft(g, x, y, 12 + r() * 14, "rgba(160,150,140,1)", 0.35);
  }
  // cracked crust: the glow inside is drawn live so it can pulse
  const cr = cracks(r, R, 14);
  g.strokeStyle = "#1a1210";
  g.lineWidth = 3.2;
  g.lineJoin = "round";
  g.stroke(cr);
  g.strokeStyle = "#8a2a10";
  g.lineWidth = 1.2;
  g.stroke(cr);
  // charred stumps and scorched rocks
  for (let i = 0; i < 4; i++) {
    const a = r() * Math.PI * 2;
    const d = R * (0.75 + r() * 0.15);
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d;
    blob(g, x + 1.5, y + 2, 7, r, "rgba(0,0,0,0.4)", 8, 0.3);
    blob(g, x, y, 6.5, r, "#1e1a18", 8, 0.3);
    g.strokeStyle = "#3a302a";
    g.lineWidth = 0.8;
    for (const rr of [2, 4]) {
      g.beginPath();
      g.arc(x, y, rr, 0, Math.PI * 2);
      g.stroke();
    }
  }
  pebbles(g, r, R, 30, "#2a2624", "#5a524c", 2.6);
  return cr;
}

function paintFrost(g: G, R: number, r: Rng): void {
  g.fillStyle = "#dfe8ee";
  g.fillRect(-R - FLOOR_PAD, -R - FLOOR_PAD, (R + FLOOR_PAD) * 2, (R + FLOOR_PAD) * 2);
  // drifts: soft blue shadows on their lee side, bright crests
  for (let i = 0; i < 16; i++) {
    const [x, y] = inDisc(r, R);
    const rad = 12 + r() * 20;
    blob(g, x + 3, y + 4, rad, rng(i * 7 + 1), "rgba(120,150,190,0.22)", 9, 0.35);
    blob(g, x, y, rad, rng(i * 7 + 1), "#eef4f8", 9, 0.35);
  }
  // frozen puddles of ice with streaks
  for (let i = 0; i < 5; i++) {
    const [x, y] = inDisc(r, R * 0.8);
    const rad = 10 + r() * 14;
    const ice = g.createLinearGradient(x - rad, y - rad, x + rad, y + rad);
    ice.addColorStop(0, "#a8d0ea");
    ice.addColorStop(1, "#7aa8cc");
    blob(g, x, y, rad, r, ice, 10, 0.3, 0.7);
    g.strokeStyle = "rgba(255,255,255,0.7)";
    g.lineWidth = 1;
    g.beginPath();
    for (let k = 0; k < 3; k++) {
      const sx = x - rad * 0.5 + r() * rad * 0.4;
      const sy = y - rad * 0.3 + k * 3;
      g.moveTo(sx, sy);
      g.lineTo(sx + rad * 0.5, sy - rad * 0.15);
    }
    g.stroke();
  }
  // trodden slush in the middle
  soft(g, 0, 8, R * 0.55, "rgba(150,160,170,1)", 0.35);
  // rocks poking through, capped with snow
  for (let i = 0; i < 6; i++) {
    const a = r() * Math.PI * 2;
    const d = R * (0.7 + r() * 0.25);
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d;
    const rad = 5 + r() * 5;
    stone(g, x, y, rad, r, "#5f6a74", "#7a8590");
    blob(g, x - rad * 0.2, y - rad * 0.3, rad * 0.55, r, "#f6fafc", 7, 0.3);
  }
  // dead grass stalks through the snow
  tufts(g, r, R, 50, ["#9a8a6a", "#b8a888"], 4);
}

function paintStarfall(g: G, R: number, r: Rng): Array<[number, number, number]> {
  g.fillStyle = "#4a4258";
  g.fillRect(-R - FLOOR_PAD, -R - FLOOR_PAD, (R + FLOOR_PAD) * 2, (R + FLOOR_PAD) * 2);
  // the crater bowl: dark floor, sunlit far rim, shadowed near rim
  const bowl = g.createRadialGradient(-R * 0.15, -R * 0.2, R * 0.1, 0, 0, R);
  bowl.addColorStop(0, "#3a3248");
  bowl.addColorStop(0.75, "#4e4560");
  bowl.addColorStop(0.92, "#6a5f7e");
  bowl.addColorStop(1, "#4a4258");
  g.fillStyle = bowl;
  g.beginPath();
  g.arc(0, 0, R, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(200,180,230,0.35)";
  g.lineWidth = 5;
  g.beginPath();
  g.arc(0, 0, R * 0.96, Math.PI * 0.95, Math.PI * 1.75);
  g.stroke();
  g.strokeStyle = "rgba(10,6,20,0.4)";
  g.beginPath();
  g.arc(0, 0, R * 0.96, Math.PI * 0.05, Math.PI * 0.85);
  g.stroke();
  // rubble thrown out by the impact, streaking outward
  for (let i = 0; i < 40; i++) {
    const a = r() * Math.PI * 2;
    const d = R * (0.5 + r() * 0.5);
    g.strokeStyle = "rgba(30,24,40,0.35)";
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(Math.cos(a) * d, Math.sin(a) * d);
    g.lineTo(Math.cos(a) * (d + 6 + r() * 8), Math.sin(a) * (d + 6 + r() * 8));
    g.stroke();
  }
  pebbles(g, r, R, 45, "#3a3248", "#6a5f7e", 2.4);
  // small secondary craters
  for (let i = 0; i < 5; i++) {
    const [x, y] = inDisc(r, R * 0.85);
    const rad = 4 + r() * 6;
    g.fillStyle = "rgba(20,14,30,0.45)";
    g.beginPath();
    g.ellipse(x, y, rad, rad * 0.85, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(200,180,230,0.35)";
    g.lineWidth = 1.2;
    g.beginPath();
    g.ellipse(x, y, rad, rad * 0.85, 0, Math.PI, Math.PI * 1.8);
    g.stroke();
  }
  // crystal clusters; their glow is drawn live
  const crystals: Array<[number, number, number]> = [];
  for (let i = 0; i < 7; i++) {
    const a = r() * Math.PI * 2;
    const d = R * (0.55 + r() * 0.35);
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d;
    crystals.push([x, y, r()]);
    for (let k = 0; k < 4; k++) {
      const ca = r() * Math.PI * 2;
      const len = 5 + r() * 6;
      const tx = x + Math.cos(ca) * len;
      const ty = y + Math.sin(ca) * len;
      const nx = -Math.sin(ca) * 2;
      const ny = Math.cos(ca) * 2;
      g.fillStyle = "#2a1e40";
      g.beginPath();
      g.moveTo(x + nx * 1.3, y + ny * 1.3);
      g.lineTo(tx, ty);
      g.lineTo(x - nx * 1.3, y - ny * 1.3);
      g.fill();
      g.fillStyle = k % 2 ? "#b89aff" : "#d8c8ff";
      g.beginPath();
      g.moveTo(x + nx, y + ny);
      g.lineTo(tx, ty);
      g.lineTo(x, y);
      g.fill();
      g.fillStyle = "#8a6ae0";
      g.beginPath();
      g.moveTo(x - nx, y - ny);
      g.lineTo(tx, ty);
      g.lineTo(x, y);
      g.fill();
    }
  }
  // the meteor itself, half buried off to one side
  stone(g, R * 0.45, -R * 0.55, 11, r, "#2a2430", "#4a4058");
  return crystals;
}

function paintSpire(g: G, R: number, r: Rng): Path2D {
  g.fillStyle = "#2e2a36";
  g.fillRect(-R - FLOOR_PAD, -R - FLOOR_PAD, (R + FLOOR_PAD) * 2, (R + FLOOR_PAD) * 2);
  // flagstones laid in rings
  const rings = [0, 22, 46, 72, 98, R + 20];
  for (let ri = 0; ri < rings.length - 1; ri++) {
    const r0 = rings[ri];
    const r1 = rings[ri + 1];
    const n = ri === 0 ? 1 : Math.round((Math.PI * 2 * (r0 + r1)) / 2 / 22);
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2 + ri * 0.3;
      const a1 = ((i + 1) / n) * Math.PI * 2 + ri * 0.3;
      const tone = 0.85 + r() * 0.3;
      const c = (v: number) => Math.round(v * tone);
      g.fillStyle = `rgb(${c(84)},${c(78)},${c(96)})`;
      g.beginPath();
      if (ri === 0) g.arc(0, 0, r1 - 1.5, 0, Math.PI * 2);
      else {
        g.arc(0, 0, r1 - 1.5, a0 + 0.02, a1 - 0.02);
        g.arc(0, 0, r0 + 1.5, a1 - 0.02, a0 + 0.02, true);
        g.closePath();
      }
      g.fill();
      // worn top-left edge
      g.strokeStyle = "rgba(255,255,255,0.08)";
      g.lineWidth = 1;
      g.stroke();
      if (r() < 0.2) {
        g.strokeStyle = "rgba(10,8,14,0.6)";
        g.beginPath();
        const ma = (a0 + a1) / 2;
        const mr = (r0 + r1) / 2;
        g.moveTo(Math.cos(ma) * mr, Math.sin(ma) * mr);
        g.lineTo(Math.cos(ma + 0.08) * (mr + 6), Math.sin(ma + 0.08) * (mr + 6));
        g.lineTo(Math.cos(ma + 0.03) * (mr + 10), Math.sin(ma + 0.03) * (mr + 10));
        g.stroke();
      }
    }
  }
  // dust and rubble in the gaps
  pebbles(g, r, R, 25, "#3a3444", "#6a6278", 1.8);
  // a rune circle; its glow is drawn live
  const runes = new RecPath();
  runes.arc(0, 0, 58, 0, Math.PI * 2);
  runes.moveTo(52, 0);
  runes.arc(0, 0, 52, 0, Math.PI * 2);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x = Math.cos(a) * 55;
    const y = Math.sin(a) * 55;
    runes.moveTo(x - 2.5, y - 2.5);
    runes.lineTo(x + 2.5, y + 2.5);
    runes.moveTo(x + 2.5, y - 2.5);
    runes.lineTo(x, y);
  }
  g.strokeStyle = "rgba(20,10,30,0.7)";
  g.lineWidth = 2.6;
  g.stroke(runes);
  // broken pillar stumps round the edge
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.25;
    if (r() < 0.2) continue;
    const x = Math.cos(a) * R * 0.9;
    const y = Math.sin(a) * R * 0.9;
    g.fillStyle = "rgba(0,0,0,0.35)";
    g.beginPath();
    g.arc(x + 2, y + 3, 9, 0, Math.PI * 2);
    g.fill();
    const col = g.createRadialGradient(x - 3, y - 3, 1, x, y, 9);
    col.addColorStop(0, "#7a7488");
    col.addColorStop(1, "#4a4456");
    g.fillStyle = col;
    g.beginPath();
    g.arc(x, y, 8.5, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(20,16,26,0.6)";
    g.lineWidth = 1;
    g.beginPath();
    g.arc(x, y, 5, 0, Math.PI * 2);
    g.stroke();
  }
  return runes;
}

function paintDeepwild(g: G, R: number, r: Rng): void {
  g.fillStyle = "#2e3e24";
  g.fillRect(-R - FLOOR_PAD, -R - FLOOR_PAD, (R + FLOOR_PAD) * 2, (R + FLOOR_PAD) * 2);
  for (let i = 0; i < 34; i++) {
    const [x, y] = inDisc(r, R);
    blob(g, x, y, 8 + r() * 18, r, ["#26341e", "#3a4a2a", "#4a3a26"][i % 3], 9, 0.4);
  }
  // thick roots snaking across
  for (let i = 0; i < 7; i++) {
    const a = r() * Math.PI * 2;
    let x = Math.cos(a) * R * 1.05;
    let y = Math.sin(a) * R * 1.05;
    let dir = a + Math.PI + (r() - 0.5) * 0.8;
    const pts: [number, number][] = [[x, y]];
    for (let k = 0; k < 6; k++) {
      dir += (r() - 0.5) * 0.7;
      x += Math.cos(dir) * 14;
      y += Math.sin(dir) * 14;
      pts.push([x, y]);
    }
    for (const [w, c] of [[7, "rgba(0,0,0,0.35)"], [5.5, "#4a3420"], [2, "#6a4c30"]] as const) {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.lineCap = "round";
      g.beginPath();
      pts.forEach(([px, py], k) => (k ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.stroke();
    }
  }
  // ferns: fronds radiating from a heart
  for (let i = 0; i < 10; i++) {
    const a = r() * Math.PI * 2;
    const d = R * (0.65 + r() * 0.3);
    const cx = Math.cos(a) * d;
    const cy = Math.sin(a) * d;
    for (let k = 0; k < 6; k++) {
      const fa = (k / 6) * Math.PI * 2 + r();
      const len = 10 + r() * 6;
      g.strokeStyle = "#2a4a1e";
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(fa) * len, cy + Math.sin(fa) * len);
      g.stroke();
      g.fillStyle = k % 2 ? "#4f7a34" : "#5f8a3a";
      for (let j = 2; j < len; j += 2.2) {
        const px = cx + Math.cos(fa) * j;
        const py = cy + Math.sin(fa) * j;
        const leaf = 3.5 * (1 - j / len) + 1;
        for (const s of [-1, 1]) {
          g.beginPath();
          g.ellipse(px - Math.sin(fa) * s * leaf * 0.6, py + Math.cos(fa) * s * leaf * 0.6, leaf * 0.7, 0.9, fa + s * 0.9, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
  }
  // mushrooms and leaf litter
  for (let i = 0; i < 12; i++) {
    const [x, y] = inDisc(r, R * 0.9);
    g.fillStyle = "rgba(0,0,0,0.3)";
    g.beginPath();
    g.arc(x + 0.8, y + 1, 2.4, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = i % 3 ? "#c8b48a" : "#b04a3a";
    g.beginPath();
    g.arc(x, y, 2.2, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 50; i++) {
    const [x, y] = inDisc(r, R);
    g.fillStyle = ["#6a5430", "#5a4a26", "#7a6a3a"][i % 3];
    g.beginPath();
    g.ellipse(x, y, 2.2, 1.2, r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  soft(g, 0, 0, R * 1.1, "rgba(10,20,10,1)", 0.3);
}

// ---------- baking and live layers ----------

export interface ArenaFloor {
  canvas: HTMLCanvasElement;
  /** glowing lines (lava, runes) to pulse on top */
  glowPath?: Path2D;
  glowColor?: string;
  /** glowing points (crystals) */
  sparks?: Array<[number, number, number]>;
  sparkColor?: string;
}

export function bakeArenaFloor(theme: ArenaTheme, R: number): ArenaFloor {
  const span = R + FLOOR_PAD;
  const px = Math.ceil(span * 2 * FLOOR_RES);
  const c = document.createElement("canvas");
  c.width = px;
  c.height = px;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.setTransform(FLOOR_RES, 0, 0, FLOOR_RES, span * FLOOR_RES, span * FLOOR_RES);
  const r = rng(7919 * (BY_INDEX.indexOf(theme) + 2));
  const out: ArenaFloor = { canvas: c };
  switch (theme) {
    case "briar":
      paintBriar(g, R, r);
      break;
    case "barrows":
      paintBarrows(g, R, r);
      break;
    case "cinder":
      out.glowPath = paintCinder(g, R, r);
      out.glowColor = "#ff8a30";
      break;
    case "frost":
      paintFrost(g, R, r);
      break;
    case "starfall":
      out.sparks = paintStarfall(g, R, r);
      out.sparkColor = "#c8a8ff";
      break;
    case "spire":
      out.glowPath = paintSpire(g, R, r);
      out.glowColor = "#b88aff";
      break;
    case "deepwild":
      paintDeepwild(g, R, r);
      break;
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  grain(g, px, px, rng(31), 10);
  // ragged, soft edge so it sits in the camp ground instead of reading as a disc
  const mask = g.createRadialGradient(px / 2, px / 2, R * 0.86 * FLOOR_RES, px / 2, px / 2, span * FLOOR_RES);
  mask.addColorStop(0, "rgba(0,0,0,1)");
  mask.addColorStop(1, "rgba(0,0,0,0)");
  g.globalCompositeOperation = "destination-in";
  g.fillStyle = mask;
  g.fillRect(0, 0, px, px);
  g.globalCompositeOperation = "source-over";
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
    ctx.globalAlpha = alpha * pulse * 0.5;
    ctx.strokeStyle = f.glowColor;
    ctx.lineWidth = 4;
    ctx.lineJoin = "round";
    ctx.stroke(f.glowPath);
    ctx.globalAlpha = alpha * pulse;
    ctx.lineWidth = 1.2;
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
