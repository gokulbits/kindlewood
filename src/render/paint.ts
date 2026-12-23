// Painting helpers: lumpy shapes, soft light, a bit of grain, and the shades of a colour.
import { rgb } from "./relief";

export type Rng = () => number;

/** A wobbly closed blob around (x, y); `lumps` bumps, each pushed out by up to `wob` of r. */
export function blobPath(g: CanvasRenderingContext2D | Path2D, x: number, y: number, r: number, r1: Rng, lumps = 9, wob = 0.22, squash = 1): void {
  const pts: [number, number][] = [];
  const phase = r1() * Math.PI * 2;
  for (let i = 0; i < lumps; i++) {
    const a = phase + (i / lumps) * Math.PI * 2;
    const rr = r * (1 - wob / 2 + r1() * wob);
    pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr * squash]);
  }
  // smooth closed curve through midpoints
  const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(pts[pts.length - 1], pts[0]);
  g.moveTo(start[0], start[1]);
  for (let i = 0; i < pts.length; i++) {
    const m = mid(pts[i], pts[(i + 1) % pts.length]);
    g.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]);
  }
  g.closePath();
}

/** Light from the top-left, shade toward the bottom-right, painted only over what's already there. */
export function light(g: CanvasRenderingContext2D, w: number, h: number, strength = 1): void {
  g.save();
  g.globalCompositeOperation = "source-atop";
  const grd = g.createLinearGradient(w * 0.1, h * 0.05, w * 0.9, h * 0.95);
  grd.addColorStop(0, `rgba(255,236,170,${0.22 * strength})`);
  grd.addColorStop(0.45, "rgba(255,236,170,0)");
  grd.addColorStop(0.6, "rgba(10,25,20,0)");
  grd.addColorStop(1, `rgba(10,25,20,${0.34 * strength})`);
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  g.restore();
}

/** Speckled grain on opaque pixels only, so flat fills read as painted rather than plastic. */
export function grain(g: CanvasRenderingContext2D, w: number, h: number, r1: Rng, amount = 14): void {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue;
    const n = (r1() - 0.5) * amount;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n * 0.8));
  }
  g.putImageData(img, 0, 0);
}

/** Mix two #rrggbb colours. */
export function mix(a: string, b: string, t: number): string {
  // takes "#rrggbb" or "rgb(r,g,b)"
  const p = (h: string) =>
    h.startsWith("#") ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) : (h.match(/\d+/g) ?? ["128", "128", "128"]).slice(0, 3).map(Number);
  const x = p(a);
  const y = p(b);
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(",")})`;
}

export function shade(color: string, amt: number): string {
  const [r, g, b] = rgb(color);
  const f = (c: number) => Math.round(255 * (amt >= 0 ? c + (1 - c) * amt : c * (1 + amt)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

export function rnd(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
