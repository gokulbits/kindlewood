import { Color, FillGradient, ImageSource, Matrix, Texture } from "pixi.js";
import type { FillInput, GraphicsContext, StrokeInput } from "pixi.js";
import { RecPath } from "./recpath";
import type { PathCmd } from "./recpath";
import { busy, forget, subTexture } from "./textures";
import { bakeCtx } from "../bake";

// The art was written for Canvas 2D. This takes the same calls and turns them into GPU
// geometry and textured quads, so the whole map draws in a handful of GPU batches instead
// of thousands of separate canvas fills.
//
// Paths are flattened here, in Canvas 2D's own transform rules (local translate/rotate/scale,
// arcs that scale with the transform), then handed over in world coordinates.

export type Blend = "normal" | "add" | "multiply" | "screen" | "erase";

/** Where the drawing lands: a run of GPU graphics that changes when blending or clipping does. */
export interface Sink {
  gc(): GraphicsContext;
  setBlend(b: Blend): void;
  /** clip to these outlines (world coords), or none */
  setClip(polys: number[][] | null): void;
  /** device pixels per world unit, so curves get enough points and text stays sharp */
  detail(): number;
  /** note an image drawn, so it isn't freed while it's still showing */
  use(img: object): void;
}

type Mat = [number, number, number, number, number, number];
type Style = string | Gradient;

interface State {
  m: Mat;
  fillStyle: Style;
  strokeStyle: Style;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  miterLimit: number;
  globalAlpha: number;
  op: GlobalCompositeOperation;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  dash: number[];
  clip: number[][] | null;
}

interface Sub {
  pts: number[];
  closed: boolean;
}

export class Gradient {
  stops: [number, string][] = [];
  constructor(
    readonly kind: "linear" | "radial",
    readonly p: number[],
  ) {}
  addColorStop(offset: number, color: string): void {
    // each set of stops is a texture that's kept, so a glow that pulses has to do it in steps: every
    // tiny change of alpha used to add another one, for as long as the game ran
    this.stops.push([offset, color.replace(/,\s*([\d.]+(?:e-?\d+)?)\)$/, (all, a: string) => (color.startsWith("rgba") ? `,${Math.round(Number(a) * 50) / 50})` : all))]);
  }
}

const TAU = Math.PI * 2;

const colors = new Map<string, [number, number]>();
function parseColor(c: string): [number, number] {
  let v = colors.get(c);
  if (!v) {
    try {
      Color.shared.setValue(c);
      v = [Color.shared.toNumber(), Color.shared.alpha];
    } catch {
      v = [0, 1];
    }
    if (colors.size > 4000) colors.clear();
    colors.set(c, v);
  }
  return v;
}

// A gradient's colours become a small texture, shared by every gradient with the same stops and
// shape; each fill only places it. Moving lights would otherwise make a new texture every frame.
const SIZE = 256;
const ramps = new Map<string, Texture>();

function ramp(key: string, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): Texture {
  let tex = ramps.get(key);
  if (!tex) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    paint(bakeCtx(c));
    tex = new Texture({ source: new ImageSource({ resource: c, addressMode: "clamp-to-edge" }) });
    ramps.set(key, tex);
  }
  return tex;
}

function gpuGradient(g: Gradient, m: Mat): FillGradient {
  const [a, b, c, d, e, f] = m;
  const s = Math.sqrt(Math.abs(a * d - b * c));
  const tx = (x: number, y: number) => ({ x: a * x + c * y + e, y: b * x + d * y + f });
  const colorStops = g.stops.map(([offset, color]) => ({ offset, color }));
  const stopKey = g.stops.map(([o, col]) => o + col).join(",");
  const addStops = (grd: CanvasGradient) => {
    for (const [o, col] of g.stops) grd.addColorStop(Math.min(1, Math.max(0, o)), col);
  };
  const mat = new Matrix();
  let fg: FillGradient;
  if (g.kind === "linear") {
    const p0 = tx(g.p[0], g.p[1]);
    const p1 = tx(g.p[2], g.p[3]);
    fg = new FillGradient({ type: "linear", start: p0, end: p1, colorStops, textureSpace: "global" });
    fg.texture = ramp("l" + stopKey, SIZE, 1, (ctx) => {
      const grd = ctx.createLinearGradient(0, 0, SIZE, 0);
      addStops(grd);
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, SIZE, 1);
    });
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    mat.scale(Math.max(1e-6, Math.hypot(dx, dy)) / SIZE, 1);
    mat.rotate(Math.atan2(dy, dx));
    mat.translate(p0.x, p0.y);
  } else {
    const c0 = tx(g.p[0], g.p[1]);
    const c1 = tx(g.p[3], g.p[4]);
    const r0 = g.p[2] * s;
    const r1 = Math.max(0.01, g.p[5] * s);
    fg = new FillGradient({ type: "radial", center: c0, innerRadius: r0, outerCenter: c1, outerRadius: r1, colorStops, textureSpace: "global" });
    // the texture only depends on where the inner circle sits relative to the outer one
    const q = (v: number) => Math.round(v * 100) / 100;
    const fx = q((c0.x - c1.x) / r1);
    const fy = q((c0.y - c1.y) / r1);
    const fr = q(r0 / r1);
    fg.texture = ramp(`r${fx},${fy},${fr}|${stopKey}`, SIZE, SIZE, (ctx) => {
      const k = SIZE / 2;
      const grd = ctx.createRadialGradient(k + fx * k, k + fy * k, fr * k, k, k, k);
      addStops(grd);
      // past the outer circle the browser keeps the last colour, which is what canvas fills do too
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, SIZE, SIZE);
    });
    mat.scale((2 * r1) / SIZE, (2 * r1) / SIZE);
    mat.translate(c1.x - r1, c1.y - r1);
  }
  fg.transform = mat;
  return fg;
}

// text is drawn once into a small canvas and reused as a texture
interface TextImg {
  img: HTMLCanvasElement;
  ax: number;
  ay: number;
  w: number;
  h: number;
  r: number;
}
const texts = new Map<string, TextImg>();
let measurer: CanvasRenderingContext2D | null = null;
function measure(): CanvasRenderingContext2D {
  measurer ??= document.createElement("canvas").getContext("2d")!;
  return measurer;
}

function blendOf(op: GlobalCompositeOperation): Blend {
  switch (op) {
    case "lighter":
      return "add";
    case "multiply":
      return "multiply";
    case "screen":
      return "screen";
    case "destination-out":
      return "erase";
    default:
      return "normal";
  }
}

function sweep(a0: number, a1: number, ccw: boolean): number {
  let d = a1 - a0;
  if (!ccw) {
    if (d >= TAU) return TAU;
    d %= TAU;
    if (d < 0) d += TAU;
  } else {
    if (-d >= TAU) return -TAU;
    d %= TAU;
    if (d > 0) d -= TAU;
  }
  return d;
}

export class GpuCanvas {
  private st: State = GpuCanvas.fresh();
  private stack: State[] = [];
  private subs: Sub[] = [];
  private cur: Sub | null = null;
  /** for code that checks ctx.canvas size; there's no real canvas behind this */
  readonly canvas = { width: 0, height: 0 };
  imageSmoothingEnabled = true;
  imageSmoothingQuality: ImageSmoothingQuality = "high";
  shadowBlur = 0;
  shadowColor = "transparent";
  shadowOffsetX = 0;
  shadowOffsetY = 0;
  filter = "none";
  lineDashOffset = 0;

  constructor(private sink: Sink) {}

  private static fresh(): State {
    return {
      m: [1, 0, 0, 1, 0, 0],
      fillStyle: "#000",
      strokeStyle: "#000",
      lineWidth: 1,
      lineCap: "butt",
      lineJoin: "miter",
      miterLimit: 10,
      globalAlpha: 1,
      op: "source-over",
      font: "10px sans-serif",
      textAlign: "start",
      textBaseline: "alphabetic",
      dash: [],
      clip: null,
    };
  }

  /** Start over, as on a freshly made canvas. */
  reset(): void {
    this.st = GpuCanvas.fresh();
    this.stack.length = 0;
    this.subs = [];
    this.cur = null;
    this.sink.setBlend("normal");
    this.sink.setClip(null);
  }

  // ---- state ----

  get fillStyle(): Style {
    return this.st.fillStyle;
  }
  set fillStyle(v: Style) {
    this.st.fillStyle = v;
  }
  get strokeStyle(): Style {
    return this.st.strokeStyle;
  }
  set strokeStyle(v: Style) {
    this.st.strokeStyle = v;
  }
  get lineWidth(): number {
    return this.st.lineWidth;
  }
  set lineWidth(v: number) {
    if (v > 0 && Number.isFinite(v)) this.st.lineWidth = v;
  }
  get lineCap(): CanvasLineCap {
    return this.st.lineCap;
  }
  set lineCap(v: CanvasLineCap) {
    this.st.lineCap = v;
  }
  get lineJoin(): CanvasLineJoin {
    return this.st.lineJoin;
  }
  set lineJoin(v: CanvasLineJoin) {
    this.st.lineJoin = v;
  }
  get miterLimit(): number {
    return this.st.miterLimit;
  }
  set miterLimit(v: number) {
    this.st.miterLimit = v;
  }
  get globalAlpha(): number {
    return this.st.globalAlpha;
  }
  set globalAlpha(v: number) {
    if (v >= 0 && v <= 1) this.st.globalAlpha = v;
  }
  get globalCompositeOperation(): GlobalCompositeOperation {
    return this.st.op;
  }
  set globalCompositeOperation(v: GlobalCompositeOperation) {
    this.st.op = v;
    this.sink.setBlend(blendOf(v));
  }
  get font(): string {
    return this.st.font;
  }
  set font(v: string) {
    this.st.font = v;
  }
  get textAlign(): CanvasTextAlign {
    return this.st.textAlign;
  }
  set textAlign(v: CanvasTextAlign) {
    this.st.textAlign = v;
  }
  get textBaseline(): CanvasTextBaseline {
    return this.st.textBaseline;
  }
  set textBaseline(v: CanvasTextBaseline) {
    this.st.textBaseline = v;
  }
  setLineDash(d: number[]): void {
    this.st.dash = d.length % 2 ? [...d, ...d] : [...d];
  }
  getLineDash(): number[] {
    return [...this.st.dash];
  }

  save(): void {
    this.stack.push({ ...this.st, m: [...this.st.m] as Mat });
  }

  restore(): void {
    const s = this.stack.pop();
    if (!s) return;
    const blendChanged = blendOf(s.op) !== blendOf(this.st.op);
    const clipChanged = s.clip !== this.st.clip;
    this.st = s;
    if (blendChanged) this.sink.setBlend(blendOf(s.op));
    if (clipChanged) this.sink.setClip(s.clip);
  }

  // ---- transform (Canvas 2D rules: each step applies in the current local space) ----

  setTransform(a: number | DOMMatrix2DInit, b?: number, c?: number, d?: number, e?: number, f?: number): void {
    if (typeof a === "object") {
      this.st.m = [a.a ?? 1, a.b ?? 0, a.c ?? 0, a.d ?? 1, a.e ?? 0, a.f ?? 0];
      return;
    }
    this.st.m = [a, b!, c!, d!, e!, f!];
  }
  resetTransform(): void {
    this.st.m = [1, 0, 0, 1, 0, 0];
  }
  getTransform(): DOMMatrix {
    const [a, b, c, d, e, f] = this.st.m;
    return new DOMMatrix([a, b, c, d, e, f]);
  }
  transform(a2: number, b2: number, c2: number, d2: number, e2: number, f2: number): void {
    const [a, b, c, d, e, f] = this.st.m;
    this.st.m = [a * a2 + c * b2, b * a2 + d * b2, a * c2 + c * d2, b * c2 + d * d2, a * e2 + c * f2 + e, b * e2 + d * f2 + f];
  }
  translate(x: number, y: number): void {
    const m = this.st.m;
    m[4] += m[0] * x + m[2] * y;
    m[5] += m[1] * x + m[3] * y;
  }
  scale(sx: number, sy: number): void {
    const m = this.st.m;
    m[0] *= sx;
    m[1] *= sx;
    m[2] *= sy;
    m[3] *= sy;
  }
  rotate(t: number): void {
    const m = this.st.m;
    const cos = Math.cos(t);
    const sin = Math.sin(t);
    const [a, b, c, d] = m;
    m[0] = a * cos + c * sin;
    m[1] = b * cos + d * sin;
    m[2] = c * cos - a * sin;
    m[3] = d * cos - b * sin;
  }

  /** how much the current transform scales lengths */
  private get k(): number {
    const [a, b, c, d] = this.st.m;
    return Math.sqrt(Math.abs(a * d - b * c));
  }

  // ---- paths ----

  beginPath(): void {
    this.subs = [];
    this.cur = null;
  }

  private push(x: number, y: number, start: boolean): void {
    const [a, b, c, d, e, f] = this.st.m;
    const px = a * x + c * y + e;
    const py = b * x + d * y + f;
    if (start || !this.cur) {
      this.cur = { pts: [px, py], closed: false };
      this.subs.push(this.cur);
    } else this.cur.pts.push(px, py);
  }

  moveTo(x: number, y: number): void {
    this.push(x, y, true);
  }
  lineTo(x: number, y: number): void {
    this.push(x, y, false);
  }
  closePath(): void {
    const c = this.cur;
    if (!c || c.pts.length < 2) return;
    c.closed = true;
    // a new subpath starts where this one began
    this.cur = { pts: [c.pts[0], c.pts[1]], closed: false };
    this.subs.push(this.cur);
  }

  private segs(screenLen: number): number {
    return Math.max(2, Math.min(96, Math.ceil(screenLen)));
  }

  arc(x: number, y: number, r: number, a0: number, a1: number, ccw = false): void {
    this.ellipse(x, y, r, r, 0, a0, a1, ccw);
  }

  ellipse(x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw = false): void {
    if (rx < 0 || ry < 0) return;
    const d = sweep(a0, a1, ccw);
    const rs = Math.max(rx, ry) * this.k * this.sink.detail();
    const n = this.segs(Math.abs(d) * Math.sqrt(Math.max(rs, 0.5)) * 0.85);
    this.sweepTo(x, y, rx, ry, rot, a0, d, n);
  }

  /**
   * Add n + 1 points along an ellipse. Most of the camp is made of round things, so this is the
   * busiest loop in the renderer: it turns one point into the next instead of calling sin and cos
   * for each, and writes them straight out in world coordinates.
   */
  private sweepTo(x: number, y: number, rx: number, ry: number, rot: number, a0: number, d: number, n: number): void {
    const m = this.st.m;
    const cr = Math.cos(rot);
    const sr = Math.sin(rot);
    // the ellipse's two axes and centre, in world units
    const ux = (m[0] * cr + m[2] * sr) * rx;
    const uy = (m[1] * cr + m[3] * sr) * rx;
    const vx = (m[2] * cr - m[0] * sr) * ry;
    const vy = (m[3] * cr - m[1] * sr) * ry;
    const ox = m[0] * x + m[2] * y + m[4];
    const oy = m[1] * x + m[3] * y + m[5];
    let cos = Math.cos(a0);
    let sin = Math.sin(a0);
    const dc = Math.cos(d / n);
    const ds = Math.sin(d / n);
    if (!this.cur) {
      this.cur = { pts: [], closed: false };
      this.subs.push(this.cur);
    }
    const pts = this.cur.pts;
    for (let i = 0; i <= n; i++) {
      pts.push(ox + ux * cos + vx * sin, oy + uy * cos + vy * sin);
      const next = cos * dc - sin * ds;
      sin = sin * dc + cos * ds;
      cos = next;
    }
  }

  private lastLocal(): [number, number] {
    // curves need the current point back in local space
    const c = this.cur;
    if (!c) return [0, 0];
    const wx = c.pts[c.pts.length - 2];
    const wy = c.pts[c.pts.length - 1];
    const [a, b, cc, d, e, f] = this.st.m;
    const det = a * d - b * cc || 1;
    const x = wx - e;
    const y = wy - f;
    return [(d * x - cc * y) / det, (a * y - b * x) / det];
  }

  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    if (!this.cur) this.push(cx, cy, true);
    const [x0, y0] = this.lastLocal();
    const len = (Math.hypot(cx - x0, cy - y0) + Math.hypot(x - cx, y - cy)) * this.k * this.sink.detail();
    const n = this.segs(len / 5);
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const u = 1 - t;
      this.push(u * u * x0 + 2 * u * t * cx + t * t * x, u * u * y0 + 2 * u * t * cy + t * t * y, false);
    }
  }

  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void {
    if (!this.cur) this.push(c1x, c1y, true);
    const [x0, y0] = this.lastLocal();
    const len = (Math.hypot(c1x - x0, c1y - y0) + Math.hypot(c2x - c1x, c2y - c1y) + Math.hypot(x - c2x, y - c2y)) * this.k * this.sink.detail();
    const n = this.segs(len / 5);
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const u = 1 - t;
      const a = u * u * u;
      const b = 3 * u * u * t;
      const c = 3 * u * t * t;
      const d = t * t * t;
      this.push(a * x0 + b * c1x + c * c2x + d * x, a * y0 + b * c1y + c * c2y + d * y, false);
    }
  }

  rect(x: number, y: number, w: number, h: number): void {
    this.push(x, y, true);
    this.push(x + w, y, false);
    this.push(x + w, y + h, false);
    this.push(x, y + h, false);
    this.cur!.closed = true;
    this.push(x, y, true);
  }

  roundRect(x: number, y: number, w: number, h: number, radii: number | DOMPointInit | (number | DOMPointInit)[] = 0): void {
    if (w < 0) {
      x += w;
      w = -w;
    }
    if (h < 0) {
      y += h;
      h = -h;
    }
    const list = (Array.isArray(radii) ? radii : [radii]).map((r) => (typeof r === "number" ? r : (r.x ?? 0)));
    let tl: number, tr: number, br: number, bl: number;
    if (list.length >= 4) [tl, tr, br, bl] = list;
    else if (list.length === 3) [tl, tr, br, bl] = [list[0], list[1], list[2], list[1]];
    else if (list.length === 2) [tl, tr, br, bl] = [list[0], list[1], list[0], list[1]];
    else tl = tr = br = bl = list[0] ?? 0;
    // like the browser, shrink all corners together when they'd overlap
    const f = Math.min(1, w / Math.max(1e-6, tl + tr), w / Math.max(1e-6, bl + br), h / Math.max(1e-6, tl + bl), h / Math.max(1e-6, tr + br));
    tl *= f;
    tr *= f;
    br *= f;
    bl *= f;
    this.push(x + tl, y, true);
    this.cornerArc(x + w - tr, y + tr, tr, -Math.PI / 2);
    this.cornerArc(x + w - br, y + h - br, br, 0);
    this.cornerArc(x + bl, y + h - bl, bl, Math.PI / 2);
    this.cornerArc(x + tl, y + tl, tl, Math.PI);
    this.cur!.closed = true;
    this.push(x, y, true);
  }

  private cornerArc(cx: number, cy: number, r: number, a0: number): void {
    if (r <= 0) {
      this.push(cx, cy, false);
      return;
    }
    const n = this.segs(Math.sqrt(Math.max(r * this.k * this.sink.detail(), 0.5)) * 1.3);
    this.sweepTo(cx, cy, r, r, 0, a0, Math.PI / 2, n);
  }

  /** Replay a recorded path into the current one. */
  private replay(cmds: PathCmd[]): void {
    for (const c of cmds) {
      switch (c[0]) {
        case "m":
          this.moveTo(c[1], c[2]);
          break;
        case "l":
          this.lineTo(c[1], c[2]);
          break;
        case "q":
          this.quadraticCurveTo(c[1], c[2], c[3], c[4]);
          break;
        case "b":
          this.bezierCurveTo(c[1], c[2], c[3], c[4], c[5], c[6]);
          break;
        case "a":
          this.arc(c[1], c[2], c[3], c[4], c[5], c[6]);
          break;
        case "e":
          this.ellipse(c[1], c[2], c[3], c[4], c[5], c[6], c[7], c[8]);
          break;
        case "r":
          this.rect(c[1], c[2], c[3], c[4]);
          break;
        case "z":
          this.closePath();
          break;
      }
    }
  }

  /** Run `fn` against a path given as an argument (a Path2D), leaving the current path alone. */
  private withPath(path: unknown, fn: () => void): void {
    if (!(path instanceof RecPath)) {
      fn();
      return;
    }
    const subs = this.subs;
    const cur = this.cur;
    this.subs = [];
    this.cur = null;
    this.replay(path.cmds);
    try {
      fn();
    } finally {
      this.subs = subs;
      this.cur = cur;
    }
  }

  // ---- painting ----

  private style(s: Style, alpha: number): FillInput | null {
    if (alpha <= 0) return null;
    if (s instanceof Gradient) return { fill: gpuGradient(s, [1, 0, 0, 1, 0, 0] as Mat), alpha };
    if (typeof s !== "string") return { color: 0xffffff, alpha };
    const [c, a] = parseColor(s);
    return a * alpha > 0 ? { color: c, alpha: a * alpha } : null;
  }

  fill(path?: unknown): void {
    this.withPath(path, () => this.fillNow());
  }

  private fillNow(): void {
    const s = this.st.fillStyle;
    // gradients are given in the space the path was built in, so map them with the current transform
    const style = s instanceof Gradient ? (this.st.globalAlpha > 0 ? { fill: gpuGradient(s, this.st.m), alpha: this.st.globalAlpha } : null) : this.style(s, this.st.globalAlpha);
    if (!style) return;
    const gc = this.sink.gc();
    gc.beginPath();
    let any = false;
    for (const sub of this.subs) {
      if (sub.pts.length < 6) continue;
      gc.poly(sub.pts, true);
      any = true;
    }
    if (any) gc.fill(style);
  }

  stroke(path?: unknown): void {
    this.withPath(path, () => this.strokeNow());
  }

  private strokeNow(): void {
    const s = this.st.strokeStyle;
    const alpha = this.st.globalAlpha;
    const base = s instanceof Gradient ? (alpha > 0 ? { fill: gpuGradient(s, this.st.m), alpha } : null) : this.style(s, alpha);
    if (!base) return;
    const width = this.st.lineWidth * this.k;
    const style: StrokeInput = { ...(base as object), width, cap: this.st.lineCap, join: this.st.lineJoin, miterLimit: this.st.miterLimit, alignment: 0.5 };
    const gc = this.sink.gc();
    gc.beginPath();
    let any = false;
    const dash = this.st.dash.length ? this.st.dash.map((v) => v * this.k) : null;
    for (const sub of this.subs) {
      if (sub.pts.length < 4) continue;
      if (dash) {
        for (const piece of dashes(sub, dash)) {
          gc.poly(piece, false);
          any = true;
        }
        continue;
      }
      gc.poly(sub.pts, sub.closed);
      any = true;
    }
    if (any) gc.stroke(style);
  }

  fillRect(x: number, y: number, w: number, h: number): void {
    const subs = this.subs;
    const cur = this.cur;
    this.subs = [];
    this.cur = null;
    this.rect(x, y, w, h);
    this.fillNow();
    this.subs = subs;
    this.cur = cur;
  }

  strokeRect(x: number, y: number, w: number, h: number): void {
    const subs = this.subs;
    const cur = this.cur;
    this.subs = [];
    this.cur = null;
    this.rect(x, y, w, h);
    this.strokeNow();
    this.subs = subs;
    this.cur = cur;
  }

  clearRect(): void {
    // nothing to clear: every frame starts from empty GPU graphics
  }

  clip(path?: unknown): void {
    this.withPath(path, () => {
      const polys = this.subs.filter((s) => s.pts.length >= 6).map((s) => s.pts.slice());
      this.st.clip = polys;
      this.sink.setClip(polys);
    });
  }

  // ---- images ----

  drawImage(img: CanvasImageSource, ...a: number[]): void {
    const src = img as HTMLCanvasElement;
    if (!src.width || !src.height) return;
    let sx = 0,
      sy = 0,
      sw = src.width,
      sh = src.height,
      dx: number,
      dy: number,
      dw: number,
      dh: number;
    if (a.length >= 8) [sx, sy, sw, sh, dx, dy, dw, dh] = a;
    else if (a.length >= 4) [dx, dy, dw, dh] = a;
    else {
      [dx, dy] = a;
      dw = sw;
      dh = sh;
    }
    if (!dw || !dh || this.st.globalAlpha <= 0) return;
    this.sink.use(src);
    this.quad(subTexture(src, sx, sy, sw, sh), dx, dy, dw, dh);
  }

  private quad(tex: ReturnType<typeof subTexture>, dx: number, dy: number, dw: number, dh: number): void {
    const gc = this.sink.gc();
    const [a, b, c, d, e, f] = this.st.m;
    gc.setTransform(a, b, c, d, e, f);
    gc.setFillStyle({ color: 0xffffff, alpha: this.st.globalAlpha });
    gc.texture(tex, 0xffffff, dx, dy, dw, dh);
    gc.setTransform(1, 0, 0, 1, 0, 0);
  }

  createLinearGradient(x0: number, y0: number, x1: number, y1: number): Gradient {
    return new Gradient("linear", [x0, y0, x1, y1]);
  }
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): Gradient {
    return new Gradient("radial", [x0, y0, r0, x1, y1, r1]);
  }
  createPattern(): null {
    return null;
  }

  // ---- text ----

  measureText(text: string): TextMetrics {
    const m = measure();
    m.font = this.st.font;
    return m.measureText(text);
  }

  fillText(text: string, x: number, y: number): void {
    this.text(text, x, y, false);
  }
  strokeText(text: string, x: number, y: number): void {
    this.text(text, x, y, true);
  }

  private text(text: string, x: number, y: number, stroke: boolean): void {
    if (!text || this.st.globalAlpha <= 0) return;
    const style = stroke ? this.st.strokeStyle : this.st.fillStyle;
    const color = typeof style === "string" ? style : "#fff";
    const r = Math.min(4, Math.max(1, Math.ceil(this.k * this.sink.detail() * 2) / 2));
    const { font, textAlign, textBaseline } = this.st;
    const lw = stroke ? this.st.lineWidth : 0;
    const key = `${font}|${textAlign}|${textBaseline}|${stroke ? "s" + lw : "f"}|${color}|${r}|${text}`;
    let t = texts.get(key);
    if (t) {
      texts.delete(key);
      texts.set(key, t);
    } else {
      if (texts.size > 600) {
        // oldest first, skipping any still showing in a kept layer
        for (const [k, v] of texts) {
          if (busy(v.img)) continue;
          forget(v.img);
          texts.delete(k);
          break;
        }
      }
      const m = measure();
      m.font = font;
      const mt = m.measureText(text);
      const asc = mt.fontBoundingBoxAscent ?? mt.actualBoundingBoxAscent ?? 10;
      const desc = mt.fontBoundingBoxDescent ?? mt.actualBoundingBoxDescent ?? 3;
      const pad = Math.ceil(lw) + 2;
      const w = Math.ceil(mt.width) + pad * 2;
      const h = Math.ceil(asc + desc) * 2 + pad * 2;
      const ax = textAlign === "center" ? w / 2 : textAlign === "right" || textAlign === "end" ? w - pad : pad;
      const ay = h / 2;
      const img = document.createElement("canvas");
      img.width = Math.ceil(w * r);
      img.height = Math.ceil(h * r);
      const g = bakeCtx(img);
      g.scale(r, r);
      g.font = font;
      g.textAlign = textAlign;
      g.textBaseline = textBaseline;
      g.lineJoin = "round";
      if (stroke) {
        g.lineWidth = lw;
        g.strokeStyle = color;
        g.strokeText(text, ax, ay);
      } else {
        g.fillStyle = color;
        g.fillText(text, ax, ay);
      }
      t = { img, ax, ay, w, h, r };
      texts.set(key, t);
    }
    this.sink.use(t.img);
    this.quad(subTexture(t.img, 0, 0, t.img.width, t.img.height), x - t.ax, y - t.ay, t.w, t.h);
  }
}

/** Split a polyline into the "on" pieces of a dash pattern (lengths already in world units). */
function dashes(sub: Sub, dash: number[]): number[][] {
  const pts = sub.closed ? [...sub.pts, sub.pts[0], sub.pts[1]] : sub.pts;
  const out: number[][] = [];
  let di = 0;
  let left = dash[0];
  let on = true;
  let piece: number[] = [pts[0], pts[1]];
  for (let i = 2; i < pts.length; i += 2) {
    let x0 = pts[i - 2];
    let y0 = pts[i - 1];
    const x1 = pts[i];
    const y1 = pts[i + 1];
    let seg = Math.hypot(x1 - x0, y1 - y0);
    while (seg > 0) {
      const step = Math.min(seg, left);
      const t = step / seg;
      const nx = x0 + (x1 - x0) * t;
      const ny = y0 + (y1 - y0) * t;
      if (on) piece.push(nx, ny);
      seg -= step;
      left -= step;
      x0 = nx;
      y0 = ny;
      if (left <= 1e-6) {
        if (on && piece.length >= 4) out.push(piece);
        on = !on;
        di = (di + 1) % dash.length;
        left = dash[di];
        piece = [x0, y0];
      }
    }
  }
  if (on && piece.length >= 4) out.push(piece);
  return out;
}
