import { BlurFilter, Container, DisplacementFilter, Graphics, ImageSource, Matrix, RenderTexture, Sprite, Texture, autoDetectRenderer } from "pixi.js";
import type { GraphicsContext, Renderer } from "pixi.js";
import { GpuCanvas } from "./canvas";
import { TracedLights } from "./lights";
import type { LightOpts, Occluder } from "./lights";
import { textureOf, track, untrack } from "./textures";
import type { Blend, Sink } from "./canvas";
import { Air } from "./air";
import { Fire } from "./fire";
import { Focus } from "./focus";
import { Forest } from "./forest";
import { Terrain } from "./terrain";
import { Weather } from "./wind";
import { bakeCtx } from "../bake";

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

  /** How many boxes have been opened since the last begin. */
  get count(): number {
    return this.nBoxes;
  }

  box(i: number): Container {
    return this.boxes[i].box;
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

/** How far treetops slide against the ground as the view moves, per unit of their size. */
const TREE_LIFT = 0.0009;

/** The ground, trees and air, drawn by their own shaders. WebGL only; elsewhere they stay flat pictures. */
export interface Nature {
  weather: Weather;
  terrain: Terrain;
  forest: Forest;
  /** the one big tree at the woodcutters' station */
  crown: Forest;
  air: Air;
  fire: Fire;
  forge: Fire;
}

export interface Layer {
  run: Run;
  /** its turn among layers of the same kind, so they don't all rebuild on one frame */
  slot: number;
  /** sim time it was last built */
  at: number;
  key?: string;
  /** detail it was built at; zooming well past it rebuilds so curves stay smooth */
  builtDetail: number;
  built: boolean;
}

/** A soft round falloff, white in the middle: lights and glows are this, tinted and scaled. */
function falloff(): Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = bakeCtx(c);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.35, "rgba(255,255,255,0.6)");
  grd.addColorStop(0.7, "rgba(255,255,255,0.18)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return new Texture({ source: new ImageSource({ resource: c }) });
}

/** Tileable ripples for the water: red pushes sideways, green up and down. */
function ripples(): Texture {
  const N = 128;
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const g = bakeCtx(c);
  const img = g.createImageData(N, N);
  const k = (Math.PI * 2) / N;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = Math.sin(x * k * 2 + Math.sin(y * k * 3) * 1.4) + Math.sin((x + y) * k * 3) * 0.5;
      const v = Math.sin(y * k * 2 + Math.sin(x * k * 2) * 1.6) + Math.sin((x - y) * k * 2) * 0.5;
      const i = (y * N + x) * 4;
      img.data[i] = 128 + u * 80;
      img.data[i + 1] = 128 + v * 80;
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  return new Texture({ source: new ImageSource({ resource: c, addressMode: "repeat" }) });
}

/** Make these the container's children, touching it only when they've changed. */
function fill(box: Container, list: Container[]): void {
  const kids = box.children;
  let same = kids.length === list.length;
  for (let i = 0; same && i < kids.length; i++) same = kids[i] === list[i];
  if (same) return;
  box.removeChildren();
  if (list.length) box.addChild(...list);
}

export class Stage {
  readonly world = new Container();
  private root = new Container();
  /** the camp itself, which can go out of focus */
  private camp = new Container();
  /** text and rings laid over it, which never do */
  private over = new Container();
  private sharpFrom = -1;
  private focus: Focus | null = null;
  /** how strongly things away from the middle blur, 0 to 1 */
  depth = 0;
  private w = 1;
  private h = 1;
  private cam = { x: 0, y: 0 };

  // night: a light map drawn at half size, then multiplied over the world at its place in the order
  private glowTex = falloff();
  private lightScene = new Container();
  private lightPool: Sprite[] = [];
  private nLights = 0;
  private lightRT: RenderTexture | null = null;
  private lightHolder = new Container();
  private lightSprite = new Sprite();
  private ambient = 0xffffff;
  private lightOn = false;
  /** shadow-casting lights, on WebGL; elsewhere lights stay plain glow sprites */
  private traced: TracedLights | null = null;

  /** bright things (flames, sparks) drawn a second time, blurred and added on top */
  readonly glow: Run;
  private glowBox: Container | null = null;
  private blur = new BlurFilter({ strength: 10, quality: 3, resolution: 0.5 });

  // water: a slow ripple map, kept in world space so it doesn't slide when the camera moves
  private fxWorld = new Container();
  private rippleMap = new Sprite(ripples());
  private water = new DisplacementFilter({ sprite: this.rippleMap, scale: 7 });
  private time = 0;

  // soft shadows: everything that stands up goes into a low-res map of the whole camp, a few
  // pieces a frame, and each finished pass is blurred once. One dark sheet under the stations shows it.
  private shade: { x0: number; y0: number; k: number; raw: RenderTexture; map: RenderTexture; at: Matrix } | null = null;
  private shadeSprite = new Sprite();
  private softSprite = new Sprite();
  private softHolder = new Container();
  private soft = new BlurFilter({ strength: 3, quality: 2 });
  private casters: Container[] = [];
  private castAt = 0;
  shadows = true;
  nature: Nature | null = null;
  private slots: Record<string, number> = {};
  /** what gets drawn fresh this frame */
  readonly live: Run;
  readonly layers = new Map<string, Layer>();
  private order: Container[] = [];
  private zoom = 1;
  private dpr = 1;

  private constructor(readonly renderer: Renderer) {
    this.camp.addChild(this.fxWorld, this.world);
    this.root.addChild(this.camp, this.over);
    this.lightHolder.addChild(this.lightSprite);
    if (renderer.name === "webgl") {
      this.traced = new TracedLights();
      this.lightScene.addChild(this.traced.scene);
    }
    this.lightSprite.blendMode = "multiply";
    this.rippleMap.renderable = false;
    this.rippleMap.scale.set(1.6);
    this.fxWorld.addChild(this.rippleMap);
    this.blur.blendMode = "add";
    this.shadeSprite.tint = 0x000000;
    this.softHolder.addChild(this.softSprite);
    this.softHolder.filters = [this.soft];
    this.glow = new Run(
      () => this.zoom * this.dpr,
      (box) => (this.glowBox = box),
    );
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
      backgroundColor: 0x5c7638,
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
    this.w = w;
    this.h = h;
    this.cam = { x, y };
    this.world.scale.set(zoom);
    this.world.position.set(w / 2 - x * zoom, h / 2 - y * zoom);
    this.fxWorld.scale.set(zoom);
    this.fxWorld.position.copyFrom(this.world.position);
    this.over.scale.set(zoom);
    this.over.position.copyFrom(this.world.position);
  }

  /** A light at world x,y reaching r units, in a 0xRRGGBB colour at strength a (0..1). */
  light(x: number, y: number, r: number, color: number, a: number, o: LightOpts = {}): void {
    if (r <= 0 || a <= 0) return;
    if (this.traced) {
      this.traced.add(x, y, r, color, a, o);
      return;
    }
    // no shader lights here, so no beams either
    if (o.beam) return;
    let s = this.lightPool[this.nLights];
    if (!s) {
      s = new Sprite(this.glowTex);
      s.anchor.set(0.5);
      s.blendMode = "add";
      this.lightPool.push(s);
      this.lightScene.addChild(s);
    }
    this.nLights++;
    s.visible = true;
    s.position.set(x, y);
    s.scale.set((r * 2) / 128);
    s.tint = color;
    s.alpha = a;
  }

  /** Darken everything drawn so far to `ambient`, lit by this frame's lights. */
  placeLightMap(ambient: number): void {
    this.live.cut();
    this.ambient = ambient;
    this.lightOn = true;
    this.order.push(this.lightHolder);
    if (this.traced) this.order.push(this.traced.haze);
  }

  /** What stands up in the camp and blocks light, redrawn only when `key` changes. */
  occluders(x0: number, y0: number, x1: number, y1: number, list: Occluder[], key: string): void {
    this.traced?.occluders(x0, y0, x1, y1, 0.2, list, key);
  }

  /** Ray steps for light shadows; 0 turns them off. */
  set lightSteps(n: number) {
    if (this.traced) this.traced.steps = n;
  }

  /** Whatever's drawn after this stays in focus. */
  sharpFromHere(): void {
    this.live.cut();
    this.sharpFrom = this.order.length;
  }

  /** Put the bloom (whatever was drawn into `glow` this frame) here in the order. */
  placeGlow(): void {
    this.live.cut();
    if (this.glowBox) this.order.push(this.glowBox);
  }

  /** Ripple whatever this layer holds, as if seen through water; off when `on` is false. */
  waterOn(l: Layer, on: boolean): void {
    const box = l.run.first;
    if (!box) return;
    const want = on ? [this.water] : null;
    if ((box.filters?.length ?? 0) !== (want?.length ?? 0)) box.filters = want;
  }

  /** The world area shadows can fall in, and texels per world unit for the shadow map. */
  shadowArea(x0: number, y0: number, x1: number, y1: number, k: number): void {
    const opts = { width: Math.ceil((x1 - x0) * k), height: Math.ceil((y1 - y0) * k), resolution: 1 };
    const raw = RenderTexture.create(opts);
    const map = RenderTexture.create(opts);
    this.shade = { x0, y0, k, raw, map, at: new Matrix(k, 0, 0, k, -x0 * k, -y0 * k) };
    this.softSprite.texture = raw;
    this.shadeSprite.texture = map;
    this.shadeSprite.scale.set(1 / k);
  }

  /** This layer stands up off the ground, so it throws a shadow. */
  castShadow(l: Layer): void {
    const box = l.run.first;
    if (box) this.casters.push(box);
  }

  /** Everything `draw` puts straight into the live drawing stands up and throws a shadow. */
  castLive(draw: () => void): void {
    this.live.cut();
    const from = this.live.count;
    draw();
    this.live.cut();
    if (!this.shade || !this.shadows) return;
    for (let i = from; i < this.live.count; i++) this.casters.push(this.live.box(i));
  }

  /** Lay the shadows down here in the order, pushed (dx, dy) away from the sun. */
  placeShadows(dx: number, dy: number, alpha: number): void {
    const s = this.shade;
    if (!s || !this.shadows || alpha <= 0) return;
    this.live.cut();
    this.shadeSprite.position.set(s.x0 + dx, s.y0 + dy);
    this.shadeSprite.alpha = alpha;
    this.order.push(this.shadeSprite);
  }

  private castShadows(): void {
    const s = this.shade;
    if (!s || !this.shadows) return;
    const list = this.casters;
    if (!list.length) return;
    // a few each frame keeps the cost flat; a pass over the camp takes several frames
    for (let n = 0; n < 2 && this.castAt < list.length; n++, this.castAt++) {
      this.renderer.render({ container: list[this.castAt], target: s.raw, clear: this.castAt === 0, transform: s.at });
    }
    if (this.castAt >= list.length) {
      this.renderer.render({ container: this.softHolder, target: s.map, clear: true });
      this.castAt = 0;
    }
  }

  set bloom(on: boolean) {
    this.blurOn = on;
  }
  private blurOn = true;

  private renderLights(): void {
    const q = 0.5;
    // the whole canvas, which can run on under the panel past the camera's view
    const sw = this.renderer.screen.width;
    const sh = this.renderer.screen.height;
    const w = Math.max(1, Math.ceil(sw * q));
    const h = Math.max(1, Math.ceil(sh * q));
    if (!this.lightRT || this.lightRT.width !== w || this.lightRT.height !== h) {
      this.lightRT?.destroy(true);
      this.lightRT = RenderTexture.create({ width: w, height: h, resolution: 1 });
      this.lightSprite.texture = this.lightRT;
    }
    for (let i = this.nLights; i < this.lightPool.length; i++) this.lightPool[i].visible = false;
    this.traced?.end();
    this.lightScene.scale.set(this.zoom * q);
    this.lightScene.position.set((this.w / 2 - this.cam.x * this.zoom) * q, (this.h / 2 - this.cam.y * this.zoom) * q);
    const a = this.ambient;
    this.renderer.render({ container: this.lightScene, target: this.lightRT, clear: true, clearColor: [((a >> 16) & 255) / 255, ((a >> 8) & 255) / 255, (a & 255) / 255, 1] });
    // the holder undoes the camera, so the light map lies flat over the screen
    this.lightHolder.scale.set(1 / this.zoom);
    this.lightHolder.position.set(this.cam.x - this.w / 2 / this.zoom, this.cam.y - this.h / 2 / this.zoom);
    this.lightSprite.width = sw;
    this.lightSprite.height = sh;
  }

  /** Detail for building retained art: at least what the screen needs now. */
  layerDetail(): number {
    return Math.max(1.5, this.zoom * this.dpr);
  }

  beginFrame(dt = 0): void {
    this.order = [];
    this.sharpFrom = -1;
    this.live.begin();
    this.glow.begin();
    this.nLights = 0;
    this.traced?.begin();
    this.lightOn = false;
    this.casters = [];
    this.time += dt;
    // the ripples drift slowly, so the water seems to move
    this.rippleMap.position.set((this.time * 9) % 205, (this.time * 5) % 205);
  }

  layer(id: string, kind = ""): Layer {
    let l = this.layers.get(id);
    if (!l) {
      const holder: { box: Container | null } = { box: null };
      const run = new Run(
        () => this.layerDetail(),
        (box) => (holder.box = box),
      );
      l = { run, slot: (this.slots[kind] = (this.slots[kind] ?? -1) + 1), at: -1e9, builtDetail: 0, built: false };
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

  /** Set up the ground, tree and air shaders, where the renderer can run them. */
  grow(area: { x0: number; y0: number; x1: number; y1: number }, surround: { x0: number; y0: number; x1: number; y1: number }, res: number, leaves: HTMLCanvasElement, form: HTMLCanvasElement, fire: { x: number; y: number }, hearth: { x: number; y: number }): void {
    if (this.renderer.name !== "webgl") return;
    const weather = new Weather();
    const trees = textureOf(leaves).source;
    const shape = textureOf(form).source;
    this.nature = {
      weather,
      terrain: new Terrain(weather, area, surround, res),
      forest: new Forest(weather, trees, shape, TREE_LIFT),
      crown: new Forest(weather, trees, shape, 0),
      air: new Air(weather),
      fire: new Fire(weather, fire.x, fire.y),
      forge: new Fire(weather, hearth.x, hearth.y, true),
    };
  }

  /** Put something with its own shader at this point in the frame's drawing order. */
  place(c: Container): void {
    this.live.cut();
    this.order.push(c);
  }

  dropLayers(): void {
    for (const l of this.layers.values()) l.run.destroy();
    this.layers.clear();
  }

  endFrame(): void {
    this.live.end();
    this.glow.end();
    if (this.glowBox) {
      const want = this.blurOn ? [this.blur] : null;
      if ((this.glowBox.filters?.length ?? 0) !== (want?.length ?? 0)) this.glowBox.filters = want;
      // the glow pass only adds light; without the blur it isn't worth drawing twice
      this.glowBox.visible = this.blurOn;
    }
    if (this.lightOn) this.renderLights();
    this.castShadows();
    const cut = this.sharpFrom < 0 ? this.order.length : this.sharpFrom;
    fill(this.world, this.order.slice(0, cut));
    fill(this.over, this.order.slice(cut));
    this.focusOn();
    this.renderer.render(this.root);
  }

  /** Swap the camp for its depth-of-field picture while there's any blur to see. */
  private focusOn(): void {
    const on = this.depth > 0.02 && this.renderer.name === "webgl";
    const { width, height } = this.renderer.screen;
    if (this.focus && (!on || !this.focus.fits(width, height, this.dpr))) {
      // kept through a drag, when the blur only goes for a moment
      if (on) {
        this.focus.destroy();
        this.focus = null;
      } else if (this.focus.view.parent) this.root.removeChild(this.focus.view);
    }
    if (!on) {
      if (!this.camp.parent) this.root.addChildAt(this.camp, 0);
      return;
    }
    this.focus ??= new Focus(width, height, this.dpr);
    if (this.camp.parent) this.root.removeChild(this.camp);
    if (!this.focus.view.parent) this.root.addChildAt(this.focus.view, 0);
    this.focus.render(this.renderer, this.camp, this.depth);
  }
}
