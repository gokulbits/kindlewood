// Little painted item icons for the HTML panels, in each item's own colour.
// Drawn once per item into a data URL and cached.
import { itemById } from "../engine/content";
import type { ItemDef } from "../engine/content";
import { shade } from "./atlas";
import { wearFrames } from "./wear";

let wear: Map<string, (g: CanvasRenderingContext2D, w: number, h: number) => void> | null = null;
const wearPainter = (id: string) => (wear ??= new Map(wearFrames())).get(`wear_${id}`);

const SIZE = 40;
const cache = new Map<string, string>();

export function itemIcon(id: string): string {
  const hit = cache.get(id);
  if (hit) return hit;
  const it = itemById.get(id);
  const c = document.createElement("canvas");
  c.width = c.height = SIZE * 2;
  const g = c.getContext("2d")!;
  g.scale(2, 2);
  if (it) paint(g, it);
  const url = c.toDataURL();
  cache.set(id, url);
  return url;
}

function paint(g: CanvasRenderingContext2D, it: ItemDef): void {
  const col = it.color ?? "#a08060";
  g.lineJoin = "round";
  g.lineCap = "round";
  switch (it.category) {
    case "logs": return log(g, col);
    case "planks": return planks(g, col);
    case "ore": return ore(g, col, it.id.length);
    case "bars": return ingot(g, col);
    case "fish": return fish(g, col);
    case "goods": return crate(g, col);
    case "rare": return gem(g, col);
    case "tools": return tool(g, col, it.toolFor);
    case "crops": return crop(g, col);
    case "herbs": return herb(g, col);
    case "meals": return meal(g, col);
    case "potions": return potion(g, col);
    default: {
      // counter gear reuses the piece the fighter wears in the arena
      const worn = it.ward ? wearPainter(it.id) : undefined;
      if (worn) return worn(g, SIZE, SIZE);
      return it.equip?.slot === "armor" ? armor(g, col) : it.equip?.slot === "weapon" ? sword(g, col) : charm(g, col);
    }
  }
}

const ink = "rgba(20,14,8,0.85)";

function outline(g: CanvasRenderingContext2D, w = 2): void {
  g.lineWidth = w;
  g.strokeStyle = ink;
  g.stroke();
}

function log(g: CanvasRenderingContext2D, bark: string): void {
  g.save();
  g.translate(20, 21);
  g.rotate(-0.45);
  const grad = g.createLinearGradient(0, -7, 0, 7);
  grad.addColorStop(0, shade(bark, 0.25));
  grad.addColorStop(1, shade(bark, -0.35));
  g.beginPath();
  g.roundRect(-14, -7, 26, 14, 4);
  g.fillStyle = grad;
  g.fill();
  outline(g);
  // cut end with rings
  g.beginPath();
  g.ellipse(12, 0, 4.5, 7, 0, 0, Math.PI * 2);
  g.fillStyle = "#e6c995";
  g.fill();
  outline(g, 1.6);
  g.beginPath();
  g.ellipse(12, 0, 2.2, 3.6, 0, 0, Math.PI * 2);
  g.strokeStyle = "rgba(140,90,40,0.7)";
  g.lineWidth = 1;
  g.stroke();
  g.restore();
}

function planks(g: CanvasRenderingContext2D, wood: string): void {
  for (const [y, k] of [[25, -0.12], [16, 0.08]] as const) {
    g.beginPath();
    g.roundRect(6, y - 4, 28, 8, 1.5);
    g.fillStyle = shade(wood, k);
    g.fill();
    outline(g, 1.6);
    g.beginPath();
    g.moveTo(10, y);
    g.quadraticCurveTo(20, y - 2, 30, y + 0.5);
    g.strokeStyle = shade(wood, -0.3);
    g.lineWidth = 0.8;
    g.stroke();
  }
}

function ore(g: CanvasRenderingContext2D, col: string, seed: number): void {
  // a rough grey chunk with coloured crystals poking out
  g.beginPath();
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 12 + ((seed * (i + 3)) % 4);
    g[i ? "lineTo" : "moveTo"](20 + Math.cos(a) * r, 21 + Math.sin(a) * r * 0.85);
  }
  g.closePath();
  g.fillStyle = "#6f6a64";
  g.fill();
  outline(g);
  for (const [x, y, s] of [[16, 18, 6], [24, 23, 5], [21, 14, 3.5]] as const) {
    g.beginPath();
    g.moveTo(x, y - s);
    g.lineTo(x + s * 0.8, y);
    g.lineTo(x, y + s);
    g.lineTo(x - s * 0.8, y);
    g.closePath();
    g.fillStyle = col;
    g.fill();
    g.fillStyle = "rgba(255,255,255,0.45)";
    g.beginPath();
    g.moveTo(x, y - s);
    g.lineTo(x + s * 0.8, y);
    g.lineTo(x, y);
    g.closePath();
    g.fill();
  }
}

function ingot(g: CanvasRenderingContext2D, col: string): void {
  g.beginPath();
  g.moveTo(5, 28);
  g.lineTo(11, 15);
  g.lineTo(31, 15);
  g.lineTo(35, 28);
  g.closePath();
  g.fillStyle = shade(col, -0.3);
  g.fill();
  outline(g);
  g.beginPath();
  g.moveTo(11, 15);
  g.lineTo(31, 15);
  g.lineTo(29, 21);
  g.lineTo(13, 21);
  g.closePath();
  g.fillStyle = shade(col, 0.2);
  g.fill();
  g.fillStyle = "rgba(255,255,255,0.5)";
  g.fillRect(14, 16.5, 12, 1.6);
}

function fish(g: CanvasRenderingContext2D, col: string): void {
  g.beginPath();
  g.ellipse(18, 20, 12, 7, 0, 0, Math.PI * 2);
  g.moveTo(28, 20);
  g.lineTo(36, 13);
  g.lineTo(36, 27);
  g.closePath();
  const grad = g.createLinearGradient(0, 13, 0, 27);
  grad.addColorStop(0, shade(col, 0.2));
  grad.addColorStop(1, shade(col, -0.25));
  g.fillStyle = grad;
  g.fill();
  outline(g);
  g.beginPath();
  g.arc(11, 18.5, 1.6, 0, Math.PI * 2);
  g.fillStyle = "#111";
  g.fill();
  g.beginPath();
  g.moveTo(19, 14);
  g.quadraticCurveTo(21, 20, 19, 26);
  g.strokeStyle = shade(col, -0.35);
  g.lineWidth = 1;
  g.stroke();
}

function crate(g: CanvasRenderingContext2D, wood: string): void {
  g.beginPath();
  g.rect(8, 9, 24, 23);
  g.fillStyle = shade(wood, 0.05);
  g.fill();
  outline(g);
  g.strokeStyle = shade(wood, -0.4);
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(8, 16.5);
  g.lineTo(32, 16.5);
  g.moveTo(8, 24.5);
  g.lineTo(32, 24.5);
  g.moveTo(9, 31);
  g.lineTo(31, 10);
  g.stroke();
}

function gem(g: CanvasRenderingContext2D, col: string): void {
  const glow = g.createRadialGradient(20, 20, 2, 20, 20, 18);
  glow.addColorStop(0, shade(col, 0.3).replace("rgb(", "rgba(").replace(")", ",0.65)"));
  glow.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, 40, 40);
  g.beginPath();
  g.moveTo(12, 14);
  g.lineTo(28, 14);
  g.lineTo(33, 19);
  g.lineTo(20, 33);
  g.lineTo(7, 19);
  g.closePath();
  g.fillStyle = col;
  g.fill();
  outline(g);
  g.beginPath();
  g.moveTo(12, 14);
  g.lineTo(16, 19);
  g.lineTo(24, 19);
  g.lineTo(28, 14);
  g.closePath();
  g.fillStyle = "rgba(255,255,255,0.45)";
  g.fill();
}

function handle(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.lineWidth = 5;
  g.strokeStyle = ink;
  g.stroke();
  g.lineWidth = 3;
  g.strokeStyle = "#8a5a33";
  g.stroke();
}

function tool(g: CanvasRenderingContext2D, col: string, kind?: string): void {
  if (kind === "fishing") {
    g.beginPath();
    g.moveTo(8, 33);
    g.quadraticCurveTo(22, 20, 32, 6);
    g.lineWidth = 4;
    g.strokeStyle = ink;
    g.stroke();
    g.lineWidth = 2.2;
    g.strokeStyle = col;
    g.stroke();
    g.beginPath();
    g.moveTo(32, 6);
    g.lineTo(33, 24);
    g.strokeStyle = "rgba(240,240,240,0.8)";
    g.lineWidth = 0.8;
    g.stroke();
    g.beginPath();
    g.arc(13, 28, 3, 0, Math.PI * 2);
    g.fillStyle = shade(col, -0.2);
    g.fill();
    outline(g, 1.4);
    return;
  }
  handle(g, 10, 33, 27, 10);
  g.beginPath();
  if (kind === "mining") {
    // pick head across the top of the handle
    g.moveTo(15, 6);
    g.quadraticCurveTo(28, 6, 35, 18);
    g.quadraticCurveTo(27, 11, 15, 10);
    g.closePath();
  } else if (kind === "forestry") {
    g.moveTo(24, 7);
    g.lineTo(33, 4);
    g.quadraticCurveTo(37, 12, 33, 20);
    g.lineTo(27, 14);
    g.closePath();
  } else {
    g.roundRect(20, 4, 14, 9, 2);
  }
  g.fillStyle = col;
  g.fill();
  outline(g, 1.8);
}

function sword(g: CanvasRenderingContext2D, col: string): void {
  g.beginPath();
  g.moveTo(32, 6);
  g.lineTo(34, 8);
  g.lineTo(16, 26);
  g.lineTo(13, 23);
  g.closePath();
  g.fillStyle = shade(col, 0.15);
  g.fill();
  outline(g, 1.8);
  g.beginPath();
  g.moveTo(10, 20);
  g.lineTo(19, 29);
  g.lineWidth = 4;
  g.strokeStyle = ink;
  g.stroke();
  g.lineWidth = 2.4;
  g.strokeStyle = "#c9a04a";
  g.stroke();
  handle(g, 14, 26, 7, 33);
}

function armor(g: CanvasRenderingContext2D, col: string): void {
  g.beginPath();
  g.moveTo(13, 7);
  g.lineTo(17, 10);
  g.lineTo(23, 10);
  g.lineTo(27, 7);
  g.lineTo(34, 12);
  g.lineTo(30, 18);
  g.lineTo(29, 33);
  g.lineTo(11, 33);
  g.lineTo(10, 18);
  g.lineTo(6, 12);
  g.closePath();
  const grad = g.createLinearGradient(0, 7, 0, 33);
  grad.addColorStop(0, shade(col, 0.25));
  grad.addColorStop(1, shade(col, -0.25));
  g.fillStyle = grad;
  g.fill();
  outline(g);
  g.beginPath();
  g.moveTo(20, 12);
  g.lineTo(20, 31);
  g.strokeStyle = shade(col, -0.4);
  g.lineWidth = 1;
  g.stroke();
}

function charm(g: CanvasRenderingContext2D, col: string): void {
  g.beginPath();
  g.moveTo(20, 6);
  g.lineTo(31, 10);
  g.quadraticCurveTo(31, 26, 20, 34);
  g.quadraticCurveTo(9, 26, 9, 10);
  g.closePath();
  g.fillStyle = col;
  g.fill();
  outline(g);
  g.beginPath();
  g.arc(20, 18, 4, 0, Math.PI * 2);
  g.fillStyle = "rgba(255,255,255,0.5)";
  g.fill();
}

function crop(g: CanvasRenderingContext2D, col: string): void {
  // leafy top over a round crop
  g.fillStyle = "#5fa043";
  for (const [x, a] of [[16, -0.5], [20, 0], [24, 0.5]] as const) {
    g.save();
    g.translate(x, 13);
    g.rotate(a);
    g.beginPath();
    g.ellipse(0, -4, 3, 7, 0, 0, Math.PI * 2);
    g.fill();
    outline(g, 1.5);
    g.restore();
  }
  g.beginPath();
  g.ellipse(20, 25, 11, 9, 0, 0, Math.PI * 2);
  const grad = g.createRadialGradient(16, 21, 1, 20, 25, 12);
  grad.addColorStop(0, shade(col, 0.3));
  grad.addColorStop(1, shade(col, -0.2));
  g.fillStyle = grad;
  g.fill();
  outline(g);
  g.beginPath();
  g.arc(16, 22, 2.2, 0, Math.PI * 2);
  g.fillStyle = "rgba(255,255,255,0.5)";
  g.fill();
}

function herb(g: CanvasRenderingContext2D, col: string): void {
  // a small tied bundle of stems
  g.strokeStyle = "#4f8f3a";
  g.lineWidth = 2;
  for (const dx of [-5, 0, 5]) {
    g.beginPath();
    g.moveTo(20, 34);
    g.quadraticCurveTo(20 + dx * 0.6, 22, 20 + dx * 1.4, 10);
    g.stroke();
  }
  for (const [x, y] of [[13, 12], [20, 8], [27, 12], [16, 18], [24, 18]]) {
    g.beginPath();
    g.arc(x, y, 3.6, 0, Math.PI * 2);
    g.fillStyle = col;
    g.fill();
    outline(g, 1.2);
  }
  g.fillStyle = "#c9a26e";
  g.fillRect(16, 26, 8, 3);
}

function meal(g: CanvasRenderingContext2D, col: string): void {
  // a bowl from slightly above
  g.beginPath();
  g.ellipse(20, 24, 15, 9, 0, 0, Math.PI * 2);
  g.fillStyle = "#8a5f38";
  g.fill();
  outline(g);
  g.beginPath();
  g.ellipse(20, 21, 12, 6, 0, 0, Math.PI * 2);
  g.fillStyle = col;
  g.fill();
  g.fillStyle = shade(col, 0.35);
  for (const [x, y] of [[15, 20], [22, 19], [25, 22]]) {
    g.beginPath();
    g.arc(x, y, 1.8, 0, Math.PI * 2);
    g.fill();
  }
  // steam
  g.strokeStyle = "rgba(255,255,255,0.55)";
  g.lineWidth = 1.5;
  for (const x of [15, 21, 27]) {
    g.beginPath();
    g.moveTo(x, 13);
    g.quadraticCurveTo(x - 3, 9, x, 5);
    g.stroke();
  }
}

function potion(g: CanvasRenderingContext2D, col: string): void {
  g.beginPath();
  g.moveTo(17, 7);
  g.lineTo(23, 7);
  g.lineTo(23, 14);
  g.arc(20, 25, 10, -Math.PI * 0.35, Math.PI * 1.35);
  g.closePath();
  g.fillStyle = "rgba(220,235,240,0.35)";
  g.fill();
  outline(g);
  g.beginPath();
  g.arc(20, 25, 8.2, Math.PI * 0.05, Math.PI * 0.95);
  g.closePath();
  g.fillStyle = col;
  g.fill();
  g.beginPath();
  g.arc(20, 25, 8.2, -Math.PI * 0.05, Math.PI * 1.05, true);
  g.fillStyle = shade(col, -0.1);
  g.fill();
  g.fillStyle = "#8a5f38";
  g.fillRect(16.5, 4, 7, 4);
  g.fillStyle = "rgba(255,255,255,0.6)";
  g.fillRect(14, 21, 2, 6);
}
