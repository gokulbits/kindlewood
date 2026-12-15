import { Container, Graphics, autoDetectRenderer } from "pixi.js";
import type { GraphicsContext, Renderer } from "pixi.js";
import { GpuCanvas } from "./canvas";
import { track, untrack } from "./textures";
import type { Blend, Sink } from "./canvas";

// Owns the WebGL renderer and the world. Drawing comes in through GpuCanvas objects: one for
// what's drawn fresh every frame, and one per retained layer (station art that's built once
// and kept on the GPU until it changes).

interface Piece {
  holder: Container;
  g: Graphics;
  mask: Graphics | null;
}

interface Box {
  box: Container;
  pieces: Piece[];
  used: number;
}

/**
 * A stream of drawing split into boxes (z-order slots in the world) and pieces (GPU graphics,
 * split where blending or clipping changes). Pieces are reused from frame to frame.
 */
export class Run implements Sink {
  readonly ctx: GpuCanvas;
  private boxes: Box[] = [];
  private nBoxes = 0;
  private openBox: Box | null = null;
  private open: Graphics | null = null;
  private blend: Blend = "normal";
  private clip: number[][] | null = null;
  /** images drawn since the last begin */
  private uses = new Set<object>();

  constructor(
    private detailOf: () => number,
    private place: (box: Container) => void,
  ) {
    this.ctx = new GpuCanvas(this);
    track(this.uses);
  }

  use(img: object): void {
    this.uses.add(img);
  }

  detail(): number {
    return this.detailOf();
  }

  begin(): void {
    this.nBoxes = 0;
    this.openBox = null;
    this.open = null;
    this.uses.clear();
    this.ctx.reset();
  }

  /** Close the current box: whatever is drawn next lands above what was placed in between. */
  cut(): void {
    this.openBox = null;
    this.open = null;
  }

  end(): void {
    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i];
      const used = i < this.nBoxes ? b.used : 0;
      for (let j = used; j < b.pieces.length; j++) {
        const p = b.pieces[j];
        if (p.holder.visible) {
          p.holder.visible = false;
          p.g.context.clear();
        }
      }
    }
    this.open = null;
    this.openBox = null;
  }

  /** The first box, for a retained layer that only ever has one. */
  get first(): Container | null {
    return this.nBoxes ? this.boxes[0].box : null;
  }

  setBlend(b: Blend): void {
    if (b === this.blend) return;
    this.blend = b;
    this.open = null;
  }

  setClip(polys: number[][] | null): void {
    if (polys === this.clip) return;
    this.clip = polys;
    this.open = null;
  }

  gc(): GraphicsContext {
    if (!this.open) this.open = this.nextPiece();
    return this.open.context;
  }

  private nextPiece(): Graphics {
    if (!this.openBox) {
      let b = this.boxes[this.nBoxes];
      if (!b) {
        // its own render group, so a change here (or the world reordering) doesn't re-batch the rest
        b = { box: new Container({ isRenderGroup: true }), pieces: [], used: 0 };
        this.boxes.push(b);
      }
      this.nBoxes++;
      b.used = 0;
      this.openBox = b;
      this.place(b.box);
    }
    const b = this.openBox;
    let p = b.pieces[b.used];
    if (!p) {
      const holder = new Container();
      const g = new Graphics();
      holder.addChild(g);
      p = { holder, g, mask: null };
      b.pieces.push(p);
      b.box.addChild(holder);
    }
    b.used++;
    p.holder.visible = true;
    p.g.context.clear();
    p.g.blendMode = this.blend;
    if (this.clip) {
      if (!p.mask) {
        p.mask = new Graphics();
        p.holder.addChild(p.mask);
      }
      const m = p.mask.context;
      m.clear();
      for (const poly of this.clip) m.poly(poly, true);
      m.fill(0xffffff);
      p.mask.visible = true;
      p.g.mask = p.mask;
    } else if (p.g.mask) {
      p.g.mask = null;
      if (p.mask) p.mask.visible = false;
    }
    return p.g;
  }

  destroy(): void {
    for (const b of this.boxes) b.box.destroy({ children: true });
    this.boxes = [];
    untrack(this.uses);
  }
}

export interface Layer {
  run: Run;
  /** sim time it was last built */
  at: number;
  key?: string;
  /** detail it was built at; zooming well past it rebuilds so curves stay smooth */
  builtDetail: number;
  built: boolean;
}

export class Stage {
  readonly world = new Container();
  private root = new Container();
  /** what gets drawn fresh this frame */
  readonly live: Run;
  readonly layers = new Map<string, Layer>();
  private order: Container[] = [];
  private zoom = 1;
  private dpr = 1;

  private constructor(readonly renderer: Renderer) {
    this.root.addChild(this.world);
    this.live = new Run(
      () => this.zoom * this.dpr,
      (box) => this.order.push(box),
    );
  }

  static async create(canvas: HTMLCanvasElement): Promise<Stage> {
    const r = canvas.getBoundingClientRect();
    const renderer = await autoDetectRenderer({
      canvas,
      preference: "webgl",
      antialias: true,
      backgroundColor: 0x5f9e3c,
      width: Math.max(1, r.width),
      height: Math.max(1, r.height),
      resolution: 1,
      autoDensity: false,
      powerPreference: "high-performance",
      // the map handles its own pointer input
      eventFeatures: { move: false, globalMove: false, click: false, wheel: false },
    });
    return new Stage(renderer);
  }

  resize(w: number, h: number, dpr: number): void {
    this.dpr = dpr;
    this.renderer.resize(w, h, dpr);
  }

  setCamera(zoom: number, x: number, y: number, w: number, h: number): void {
    this.zoom = zoom;
    this.world.scale.set(zoom);
    this.world.position.set(w / 2 - x * zoom, h / 2 - y * zoom);
  }

  /** Detail for building retained art: at least what the screen needs now. */
  layerDetail(): number {
    return Math.max(1.5, this.zoom * this.dpr);
  }

  beginFrame(): void {
    this.order = [];
    this.live.begin();
  }

  layer(id: string): Layer {
    let l = this.layers.get(id);
    if (!l) {
      const holder: { box: Container | null } = { box: null };
      const run = new Run(
        () => this.layerDetail(),
        (box) => (holder.box = box),
      );
      l = { run, at: -1e9, builtDetail: 0, built: false };
      this.layers.set(id, l);
    }
    return l;
  }

  /** Put a layer's art at this point in the frame's drawing order. */
  placeLayer(l: Layer): void {
    this.live.cut();
    const box = l.run.first;
    if (box) this.order.push(box);
  }

  dropLayers(): void {
    for (const l of this.layers.values()) l.run.destroy();
    this.layers.clear();
  }

  endFrame(): void {
    this.live.end();
    const kids = this.world.children;
    let same = kids.length === this.order.length;
    for (let i = 0; same && i < kids.length; i++) same = kids[i] === this.order[i];
    if (!same) {
      this.world.removeChildren();
      if (this.order.length) this.world.addChild(...this.order);
    }
    this.renderer.render(this.root);
  }
}
