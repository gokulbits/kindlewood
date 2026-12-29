import { Atlas, METALS, SWORDS, PICK_TIP_X, PICK_TIP_Y } from "./atlas";
import { CAULDRON, FIELD, HEARTH, MEADOW, drawBrewers, drawCauldron, drawCooks, drawCrops, drawFarmhands, drawFieldBase, drawHearth, drawHerbalists, drawMeadow } from "./homestead";
import { dockExtension, drawBanners, drawBoat, drawChimney, drawCrucibles, drawDockExtension, drawDummies, drawFishRack, drawLookout, drawLookoutFlag, drawMineCart, drawPlankStack, drawToolRack, drawWoodpile, lookoutLamp, upgradeStage } from "./growth";
import type { Pen } from "./homestead";
import { TIERS } from "./quality";
import { forget, reuploadAll, textureOf } from "./gpu/textures";
import { RecPath } from "./gpu/recpath";
import type { Layer, Stage } from "./gpu/stage";
import type { Tree } from "./gpu/forest";
import type { SunLight } from "./gpu/wind";
import type { Quality } from "./quality";
import { CAMP_EVENTS, windfallNode } from "../engine/camp";
import type { CampEventKind } from "../engine/camp";
import { ORDERS } from "../engine/orders";
import { clock } from "../clock";
import type { Order } from "../engine/orders";
import { WEAR_GLOW, WEAR_UNDER } from "./wear";
import { grain, rnd, shade } from "./paint";
import { fbm, noise, rgb } from "./relief";
import { fishBody, lily, mendProps, prop, propImage, reeds, shoreStone, wagon } from "./props";
import { LOOKS, beside, between, doze, drawBody, onTour, standing, tour } from "./body";
import type { Doze, Stance } from "./body";
import { smooth } from "./poses";
import { FISHING, LOADING, STRIKE_AT, angling, breather, hotBar, napping, pace, planing, porter, sawing, shift, strike, swingIn, timber, tongs, weight, workpiece } from "./crew";
import type { Pt } from "./body";
import { enemyFrame, enemyLook } from "./beasts";
import { FLOOR_PAD, bakeArenaFloor, drawFloorGlow, drawWeather, themeFor } from "./arenaFloor";
import type { ArenaFloor, ArenaTheme } from "./arenaFloor";
import { FIGHTER_MOVES, Fighter } from "./fighter";
import type { FighterMove } from "./fighter";
import { Puppet, attackAct } from "./puppet";
import type { EnemyLook } from "./beasts";
import { fmt, fmtTime } from "../engine/num";
import type { Decimal } from "../engine/num";
import { combatConfig, itemById, recipesBySkill, skillById, skills, toolsBySkill, upgrades, zoneAt, zoneById } from "../engine/content";
import { masteryRank } from "../engine/mastery";
import { WORKS, workById } from "../engine/works";
import { sealLevel } from "../engine/commissions";
import { WORK_LABEL_DY, WORK_RADIUS, drawBanner, drawLantern, drawStatue, drawWork, workLight } from "./works";
import type { LightOpts, Occluder } from "./gpu/lights";
import type { SkillDef, StationKind } from "../engine/content";
import type { GameState } from "../engine/state";
import { currentNode, currentRecipe, helperCrafts, skillUnlocked } from "../engine/sim";
import { naps, newNap, stepNap } from "./naps";
import { errand, strayAbout } from "../engine/dog";
import type { Errand } from "../engine/dog";
import { keepsakes, regularNamed } from "../engine/regulars";
import { SHELF, drawShelf } from "./shelf";
import { Dog } from "./companion";
import { STRAY, haunt } from "./haunts";
import { wayTo } from "./paths";
import { combatStats, combatStatus, currentFoe, fightOdds, foeOf } from "../engine/combat";
import { bestOwned, computeMods } from "../engine/modifiers";
import type { Mods } from "../engine/modifiers";
import { bakeCtx } from "./bake";
import { LOOKOUT, lanternSpots, openings, plantForest, plantSurround } from "./layout";
import { BOUNDS, GROUND, MAX_ZOOM, MIN_ZOOM, SURROUND, clampCamera, zoomFor } from "./camera";
import type { Plant } from "./layout";
import { drawClutter, STOOD } from "./furnish";
import { gloom, skyAt } from "./sky";

/** Particles live on the ground plane plus a height (z) so chips arc and bounce. */
interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  g: number;
  life: number;
  max: number;
  frame: string;
  rot: number;
  vr: number;
  scale: number;
  /** how much bigger it gets over its life, for dust and smoke that spread */
  grow: number;
}

/** A pond fish, in world units relative to the pond's centre. */
interface Fish {
  x: number;
  y: number;
  heading: number;
  speed: number;
  goal: number; // speed it's easing toward
  turn: number; // rad/s it's currently curving at
  timer: number; // seconds left in the current mood
  phase: number; // tail beat
  depth: number; // 0 near the surface, 1 near the bottom
  depthGoal: number;
  size: number;
}

interface Floater {
  text: string;
  x: number;
  y: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
}

interface Ring {
  x: number;
  y: number;
  life: number;
  max: number;
  color: string;
  radius: number;
  /** a ripple is a fine line on water; the rest are washes of light over the ground */
  ripple?: boolean;
}

export interface Hit {
  skill: string;
}

const MAX_PARTICLES = 900;
const MAX_FLOATERS = 90;
const MAX_VISIBLE_HELPERS = 6;
/** Miners' picks: drawn scale, and how far the point sits along and out from the handle. */
const PICK_SCALE = 1.15;
const PICK_HEAD = { x: PICK_TIP_X * 24 * PICK_SCALE, y: -PICK_TIP_Y * 14 * PICK_SCALE };
const AXE_HEAD = { x: 23, y: -6 };

const RING_SPOTS = [0, -0.7, 0.7, -1.4, 1.4, Math.PI];
const CAMPFIRE = { x: 600, y: 440 };
/** seal-shop banners stand in the gaps between the fire's paths (angles in radians) */
/** Which way from the fire, and how far. The first stands behind the keepsake shelf. */
const BANNERS = [[62, 126], [190, 150], [240, 150]].map(([d, r]) => ({ x: CAMPFIRE.x + Math.cos((d * Math.PI) / 180) * r, y: CAMPFIRE.y + Math.sin((d * Math.PI) / 180) * r * 0.9 }));
const STATUE = { x: CAMPFIRE.x + Math.cos((118 * Math.PI) / 180) * 165, y: CAMPFIRE.y + Math.sin((118 * Math.PI) / 180) * 165 };
const ZOOM_KEY = "kindlewood.zoom";
/** Ground pixels per world unit; more is sharper up close but costs memory, so phones get less. */
const GROUND_RES = typeof innerWidth === "number" && innerWidth > 820 ? 1.5 : 1.1;

// station footprints (world units)
/** still: repaint about once a second. sway: art that moves a little. crew: workers and fish. */
type LayerKind = "still" | "sway" | "crew";


const TREE_R = 90;
const ROCK_R = 80;
const POND_RX = 140;
const POND_RY = 100;
const BENCH_W = 150;
const BENCH_H = 68;
const ARENA_R = 120;
/** the furthest a big enemy stands back from its mark, to leave the fighter room */
const STEP_BACK = 26;

/**
 * Metal colour a skill's workers carry: the best tool owned if the skill has tools, otherwise
 * the best bar the smiths can make, since that's what the camp's tools would be forged from.
 */
function tierColor(s: GameState, skill: string): string | null {
  const list = toolsBySkill.get(skill);
  if (list) return bestOwned(s, list)?.color ?? null;
  if (!skillUnlocked(s, "smithing")) return null;
  let best: string | null = null;
  for (const r of recipesBySkill.get("smithing") ?? []) {
    if (!r.output.item.endsWith("_bar") || (s.skills.smithing?.level ?? 1) < r.level) continue;
    best = itemById.get(r.output.item)?.color ?? best;
  }
  return best;
}

function toolColor(s: GameState, skill: string, fallback: string): string {
  return tierColor(s, skill) ?? fallback;
}

/** Tool frame tinted to the skill's metal, e.g. `axe@#c8794a`. */
function toolFrame(s: GameState, skill: string, tool: string): string {
  const c = tierColor(s, skill);
  return c && METALS.includes(c) ? `${tool}@${c}` : tool;
}

function helperCount(s: GameState, skill: string): number {
  let n = 0;
  for (const u of upgrades) if (u.effects.some((e) => e.type === "autoRate" && e.skill === skill)) n += s.upgrades[u.id] ?? 0;
  return n;
}

/** People who've asked for less motion get light that fades where it is. */
const calm = matchMedia("(prefers-reduced-motion: reduce)");

const ringTints = new Map<string, number[]>();
/** A ring's colour as numbers, so it can fade. */
function rgbOf(c: string): number[] {
  let v = ringTints.get(c);
  if (!v) {
    v = rgb(c).map((n) => Math.round(n * 255));
    ringTints.set(c, v);
  }
  return v;
}

const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** How dark the camp is (0 day .. ~0.55 deep night), from local time. */
/** Layers that stand up off the ground and so throw a shadow. */
const CASTS = /^(work:|seals$)|^clutter$|^shelf$|:(pile|cart|rack|planks|crucibles|rim|post|crops|meadow|hearth|cauldron|rock|bench|forge)$/;

function darkness(hour: number): number {
  if (hour >= 7 && hour <= 18) return 0;
  if (hour > 18 && hour < 21) return ((hour - 18) / 3) * 0.55;
  if (hour >= 5 && hour < 7) return ((7 - hour) / 2) * 0.55;
  return 0.55;
}

function stationHalfSize(kind: StationKind): { w: number; h: number } {
  switch (kind) {
    case "tree":
      return { w: TREE_R, h: TREE_R };
    case "rock":
      return { w: ROCK_R, h: ROCK_R * 0.85 };
    case "pond":
      return { w: POND_RX, h: POND_RY };
    case "bench":
      return { w: BENCH_W / 2 + 10, h: BENCH_H / 2 + 26 };
    case "forge":
      return { w: 85, h: 60 };
    case "arena":
      return { w: ARENA_R, h: ARENA_R };
    case "field":
      return FIELD;
    case "meadow":
      return MEADOW;
    case "hearth":
      return HEARTH;
    case "cauldron":
      return CAULDRON;
  }
}

export class Scene {
  atlas = new Atlas();
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  W = 0;
  H = 0;
  zoom = 1;
  cam = { x: 300, y: 260 };
  private camTarget = { x: 300, y: 260 };
  private focus = "";
  private ground: HTMLCanvasElement | null = null;
  /** plain grass laid over a locked station's clearing and path, so the spot looks untouched */
  private covers = new Map<string, { img: HTMLCanvasElement; dirt: HTMLCanvasElement; x: number; y: number; w: number; h: number }>();
  /** the wood round the camp; what stands on a station's spot comes down once it's built */
  private decor: Plant[] = [];
  private particles: Particle[] = [];
  private floaters: Floater[] = [];
  private rings: Ring[] = [];
  private shadows: { x: number; y: number; s: number; v: number }[] = [];
  private shake: Record<string, number> = {};
  time = 0;
  /** set when the device struggles: drops cloud shadows and chimney smoke */
  lowFx = false;
  /** see quality.ts: how sharp the map is and how often moving station art rebuilds */
  quality: Quality = 2;
  readonly tiers = TIERS;
  /** layer repaints still allowed this frame, so they spread out instead of landing together */
  private layerBudget = 0;
  private frameNo = 0;
  /** how many layers of each moving kind the last frame drew, and how many frames apart each rebuilds */
  private moving = { sway: 0, crew: 0 };
  private beats = { sway: 1, crew: 1 };
  /** seconds between frames, smoothed */
  private frameTime = 1 / 60;
  private lastSwing: Record<string, number[]> = {};
  /** crafters' helpers as last drawn, so the z's know where their heads are */
  private dozers: Record<string, Doze> = {};
  private fpsFrames = 0;
  private fpsTime = 0;
  private dark = 0;
  private darkCheckedAt = -1;
  private lunge = { player: 0 };
  private enemyPop = 1;
  private fighter = new Fighter();
  private foe: Puppet | null = null;
  private foeSize = 1;
  /** how far it comes for its blow */
  private foeReach = 20;
  /** how far back from its mark it stands */
  private foeBack = 0;
  private fallen: Puppet | null = null;
  private fallenSize = 1;
  /** campfire grows a little with every doubling of embers earned */
  private fireBoost = 1;
  fps = 0;
  debug = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private gpu: Stage,
  ) {
    // the art still speaks Canvas 2D; this context turns it into GPU geometry
    this.ctx = gpu.live.ctx as unknown as CanvasRenderingContext2D;
    gpu.shadowArea(GROUND.x0, GROUND.y0, GROUND.x1, GROUND.y1, 0.3);
    // flames and sparks drawn live go out a second time to the bloom pass
    const live = gpu.live.ctx as unknown as CanvasRenderingContext2D;
    const bloom = gpu.glow.ctx as unknown as CanvasRenderingContext2D;
    this.atlas.echo = (ctx, name, x, y, sc, rot, a) => {
      if (ctx !== live || (name !== "flame" && name !== "spark" && name !== "streak") || this.lowFx) return;
      bloom.setTransform(ctx.getTransform());
      bloom.globalAlpha = ctx.globalAlpha;
      this.atlas.paint(bloom, name, x, y, sc * 1.15, rot, a);
    };
    for (let i = 0; i < 4; i++)
      this.shadows.push({ x: BOUNDS.x0 + Math.random() * 1600, y: BOUNDS.y0 + i * 380, s: 1.2 + Math.random() * 0.8, v: 6 + Math.random() * 6 });
    this.watch(this.atlas.canvas);
    const forge = skills.find((k) => k.station.kind === "forge")!.station;
    gpu.grow(GROUND, SURROUND, GROUND_RES, this.atlas.leaves, this.atlas.form, CAMPFIRE, { x: forge.x - 40, y: forge.y });
    // the GPU paints the ground where it can; this is the plain picture for everywhere else
    if (!gpu.nature) this.bakeGround();
    // the outer trees first, so the camp's own are drawn over them where they meet
    this.decor = [...plantSurround(GROUND, SURROUND), ...plantForest(GROUND, STOOD)];
  }

  /** The browser says it wiped a canvas (it can, under memory pressure): put the art back. */
  private watch(c: HTMLCanvasElement): void {
    c.addEventListener("contextrestored", () => this.recover());
  }

  /**
   * Phones can throw away a sleeping tab's canvases or their GPU copies, and the camp came back
   * as bare clearings. Repaint whatever came back blank, upload everything again and rebuild
   * the station art.
   */
  recover(): void {
    this.occluded = "";
    const pine = this.atlas.frames.get("canopy_pine");
    const atlasGone = !pine || blank(this.atlas.canvas, pine.x + pine.w / 2, pine.y + pine.h / 2);
    const groundGone = !!this.ground && blank(this.ground, this.ground.width / 2, this.ground.height / 2);
    if (atlasGone && !this.remaking) {
      const next = new Atlas();
      this.remaking = next.ready.then(() => {
        const old = this.atlas;
        next.echo = old.echo;
        this.atlas = next;
        this.watch(next.canvas);
        this.remaking = null;
        this.redraw();
        for (const c of [old.canvas, old.leaves, old.form]) forget(c);
      });
    }
    const old = this.ground;
    if (groundGone) this.bakeGround();
    // arena floors are solid in the middle once they're in, and get sculpted again when next needed
    for (const [theme, f] of this.floors)
      if (f.ready && blank(f.canvas, f.canvas.width / 2, f.canvas.height / 2)) {
        this.floors.delete(theme);
        forget(f.canvas);
      }
    this.redraw();
    if (groundGone && old) forget(old);
  }

  private remaking: Promise<void> | null = null;

  /** Build every layer again from the art as it is now. */
  private redraw(): void {
    this.gpu.dropLayers();
    this.gpu.nature?.terrain.reset();
    mendProps();
    reuploadAll();
  }

  /** When the whole camp can be drawn. */
  get ready(): Promise<void> {
    return this.atlas.ready;
  }

  // screen px covered by the floating panel, so stations center in what's visible
  private inset = { right: 0, bottom: 0 };

  setInset(right: number, bottom: number): void {
    this.inset = { right: Math.max(0, right), bottom: Math.max(0, bottom) };
    this.focus = "";
  }

  private aim(x: number, y: number): { x: number; y: number } {
    const c = { x: x + this.inset.right / 2 / this.zoom, y: y + this.inset.bottom / 2 / this.zoom };
    this.clampCam(c);
    return c;
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(TIERS[this.quality].dpr, window.devicePixelRatio || 1);
    this.W = Math.max(1, r.width);
    this.H = Math.max(1, r.height);
    this.gpu.resize(this.W, this.H, this.dpr);
    this.zoom = zoomFor(this.W, this.H, this.inset, this.userZoom);
    this.clampCam(this.cam);
    this.clampCam(this.camTarget);
  }

  setQuality(q: Quality): void {
    if (q === this.quality) return;
    this.quality = q;
    this.lowFx = !TIERS[q].fx;
    this.gpu.dropLayers();
    this.resize();
  }

  /** For QA: the retained layers by id. */
  get layers(): Stage["layers"] {
    return this.gpu.layers;
  }

  /**
   * Station art kept on the GPU between frames. `still` art rebuilds when its key changes (or
   * every couple of seconds without one, to pick up upgrades); `sway` and `crew` art rebuild at
   * the graphics level's rates, since it moves. The box is only for debugging.
   */
  private layer(id: string, x0: number, y0: number, x1: number, y1: number, kind: LayerKind, draw: (p: Pen) => void, key?: string): Layer {
    const l = this.gpu.layer(id, kind);
    const detail = this.gpu.layerDetail();
    // zoomed well past what it was built for: rebuild so curves and text stay crisp
    const soft = detail > l.builtDetail * 1.4;
    const must = !l.built || l.key !== key;
    // moving art takes turns: every nth frame, each layer on its own beat. On a shared clock they
    // all came due together, and that one frame cost several times the rest
    const beat = kind === "still" ? 0 : this.beats[kind];
    if (kind !== "still") this.moving[kind]++;
    const turn = beat ? (this.frameNo + l.slot) % beat === 0 : key === undefined && this.time - l.at >= 2;
    const due = must || soft || turn;
    const budgeted = !beat || !turn;
    if (must || (due && (!budgeted || this.layerBudget > 0))) {
      if (budgeted && !must) this.layerBudget--;
      l.run.begin();
      const main = this.ctx;
      this.ctx = l.run.ctx as unknown as CanvasRenderingContext2D;
      try {
        draw({ ctx: this.ctx, atlas: this.atlas, time: this.time });
      } finally {
        this.ctx = main;
        l.run.end();
      }
      l.at = this.time;
      l.key = key;
      l.builtDetail = detail;
      l.built = true;
    }
    this.gpu.placeLayer(l);
    if (CASTS.test(id)) this.gpu.castShadow(l);
    if (this.debug) {
      this.ctx.strokeStyle = "#f0f";
      this.ctx.lineWidth = 1;
      this.ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    }
    return l;
  }

  /** Player zoom, kept between visits (it's a view preference, not part of the save). */
  userZoom = clamp(Number(localStorage.getItem(ZOOM_KEY)) || 1, MIN_ZOOM, MAX_ZOOM);

  /** Zoom by `factor`, keeping the world point under screen (sx, sy) where it is. */
  zoomAt(factor: number, sx = this.W / 2, sy = this.H / 2): void {
    const next = clamp(this.userZoom * factor, MIN_ZOOM, MAX_ZOOM);
    if (next === this.userZoom) return;
    const before = this.toWorld(sx, sy);
    this.userZoom = next;
    this.zoom = zoomFor(this.W, this.H, this.inset, next);
    const after = this.toWorld(sx, sy);
    this.cam.x += before.x - after.x;
    this.cam.y += before.y - after.y;
    this.clampCam(this.cam);
    this.camTarget = { ...this.cam };
    localStorage.setItem(ZOOM_KEY, String(Math.round(next * 100) / 100));
  }

  resetZoom(): void {
    this.zoomAt(1 / this.userZoom);
    this.recenter();
  }

  // ---------- camera ----------

  toWorld(sx: number, sy: number): { x: number; y: number } {
    return { x: (sx - this.W / 2) / this.zoom + this.cam.x, y: (sy - this.H / 2) / this.zoom + this.cam.y };
  }

  private clampCam(c: { x: number; y: number }): void {
    clampCamera(c, { W: this.W, H: this.H, zoom: this.zoom, inset: this.inset });
  }

  /** Drag the map by a screen-space delta. */
  /** 1 while the map is being dragged, and a little over, so it waits a moment before easing back */
  private dragged = 0;

  pan(dx: number, dy: number): void {
    this.dragged = 1.5;
    this.camTarget.x -= dx / this.zoom;
    this.camTarget.y -= dy / this.zoom;
    this.clampCam(this.camTarget);
    this.cam.x = this.camTarget.x;
    this.cam.y = this.camTarget.y;
  }

  /** Fly back to the focused station even if it's already focused (after a drag). */
  recenter(): void {
    this.focus = "";
  }

  private follow(s: GameState, dt: number): void {
    if (s.focus !== this.focus) {
      const first = this.focus === "" && this.time < 0.1;
      this.focus = s.focus;
      const st = skillById.get(s.focus)?.station;
      if (st) {
        this.camTarget = this.aim(st.x, st.y);
        if (first) this.cam = { ...this.camTarget };
      }
    }
    const k = 1 - Math.exp(-dt * 6);
    this.cam.x += (this.camTarget.x - this.cam.x) * k;
    this.cam.y += (this.camTarget.y - this.cam.y) * k;
  }

  /** Where each kind of camp event turns up. */
  static eventSpot(kind: CampEventKind): { x: number; y: number } {
    const at = (skill: string, dx: number, dy: number) => {
      const st = skills.find((k) => k.id === skill)!.station;
      return { x: st.x + dx, y: st.y + dy };
    };
    if (kind === "fallenTree") return at("forestry", -140, 100);
    if (kind === "bigFish") return at("fishing", 60, 10);
    if (kind === "oreGlint") return at("mining", 45, -40);
    return { x: CAMPFIRE.x - 140, y: CAMPFIRE.y + 40 };
  }

  /** The current camp event, if one's waiting to be tapped (set by the game). */
  campEvent: { kind: CampEventKind; item: string | null; born: number; until: number } | null = null;

  eventHit(sx: number, sy: number): boolean {
    if (!this.campEvent) return false;
    const p = this.toWorld(sx, sy);
    const at = Scene.eventSpot(this.campEvent.kind);
    return Math.hypot(p.x - at.x, p.y - at.y) < 48;
  }

  /** Feedback when an event is tapped. */
  eventClaimed(s: GameState, text: string, frame: string | null): void {
    if (!this.campEvent) return;
    const at = Scene.eventSpot(this.campEvent.kind);
    this.rings.push({ x: at.x, y: at.y, life: 0, max: 0.8, color: "#ffe08a", radius: 70 });
    if (s.settings.particles) {
      this.motes(at.x, at.y, 16, 44);
      if (frame) this.burst(at.x, at.y, frame, 12, 170, 240, 1.1, 1.3);
    }
    this.float(text, at.x, at.y - 40, "#ffe08a", 18, 1.8);
  }

  private drawCampEvent(ctx: CanvasRenderingContext2D, s: GameState, dt: number): void {
    const ev = this.campEvent!;
    const { x, y } = Scene.eventSpot(ev.kind);
    const t = this.time - ev.born;
    const left = Math.max(0, ev.until - this.time);
    // fade in, and out over the last couple of seconds
    const a = Math.min(1, t * 2, left / 2);
    if (a <= 0) return;
    ctx.globalAlpha = a;
    if (ev.kind === "fallenTree") {
      const node = windfallNode(s, "fallenTree");
      const bark = itemById.get(node?.item ?? "")?.color ?? "#8a5a33";
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.35);
      ctx.fillStyle = "rgba(20,12,4,0.3)";
      ctx.beginPath();
      ctx.ellipse(4, 8, 52, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      const g = ctx.createLinearGradient(0, -9, 0, 9);
      g.addColorStop(0, shade(bark, 0.25));
      g.addColorStop(0.5, bark);
      g.addColorStop(1, shade(bark, -0.35));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(-46, -8, 80, 16, 6);
      ctx.fill();
      // torn stump end and the pale ring of the break
      ctx.fillStyle = "#e2c48e";
      ctx.beginPath();
      ctx.ellipse(-46, 0, 4, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      if (node) this.atlas.draw(ctx, `canopy_${node.id}`, x + Math.cos(-0.35) * 48, y + Math.sin(-0.35) * 48, 0.42, 0.6);
    } else if (ev.kind === "bigFish") {
      // a big dark shape circling under the surface
      const ang = this.time * 1.3;
      const fx = x + Math.cos(ang) * 22;
      const fy = y + Math.sin(ang) * 12;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(ang + Math.PI / 2);
      ctx.fillStyle = "rgba(15,35,55,0.55)";
      ctx.beginPath();
      ctx.ellipse(0, 0, 22, 8, 0, 0, Math.PI * 2);
      ctx.moveTo(-18, 0);
      ctx.lineTo(-32, -9 + Math.sin(this.time * 9) * 2);
      ctx.lineTo(-32, 9 + Math.sin(this.time * 9) * 2);
      ctx.fill();
      ctx.restore();
      this.fishRipple += dt;
      if (this.fishRipple > 0.7) {
        this.fishRipple = 0;
        this.rings.push({ x: fx, y: fy, life: 0, max: 1, color: "rgba(220,245,255,0.6)", radius: 26, ripple: true });
      }
    } else if (ev.kind === "oreGlint") {
      const ore = windfallNode(s, "oreGlint")?.item;
      if (ore) this.atlas.draw(ctx, `chip_${ore}`, x, y, 2.6, 0.4);
      // a four-point twinkle that keeps catching the light
      const tw = 0.6 + Math.abs(Math.sin(this.time * 4)) * 0.6;
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = "rgba(255,245,200,0.9)";
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 === 0 ? 16 * tw : 2.5;
        const an = (i / 8) * Math.PI * 2 + this.time * 0.5;
        if (i === 0) ctx.moveTo(x + Math.cos(an) * r, y - 6 + Math.sin(an) * r);
        else ctx.lineTo(x + Math.cos(an) * r, y - 6 + Math.sin(an) * r);
      }
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";
    } else {
      // a trader's covered cart, with the trader beside it
      ctx.fillStyle = "rgba(20,12,4,0.3)";
      ctx.beginPath();
      ctx.ellipse(x + 3, y + 6, 40, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      prop(ctx, "wagon", 100, 60, x + 4, y, wagon);
      const idle = standing(x + 14, y + 30, -Math.PI / 2, this.time, 5);
      drawBody(ctx, this.atlas, "trader", idle.x, idle.y, idle);
    }
    // a soft ring that shrinks as the chance runs out
    const k = left / CAMP_EVENTS.lasts;
    ctx.strokeStyle = `rgba(255,230,150,${0.5 + Math.sin(this.time * 5) * 0.25})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, 44, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
    ctx.stroke();
    const label = ev.kind === "trader" ? "A trader!" : ev.kind === "bigFish" ? "Big fish!" : ev.kind === "oreGlint" ? "A seam!" : "Windfall!";
    this.outlined(label, x, y - 54, "#ffe08a", 13);
    ctx.globalAlpha = 1;
  }
  private fishRipple = 0;

  /**
   * Porters walking goods along the production chain: logs to the workbench, ore to the forge,
   * fish up to the fighter. They carry a load out and walk back empty-handed.
   */
  private drawPorters(s: GameState): void {
    const ctx = this.ctx;
    const st = (id: string) => skills.find((k) => k.id === id)!.station;
    const routes: { from: string; to: string; item: string | undefined; path: { x: number; y: number }[] }[] = [];
    const add = (from: string, to: string, via: { x: number; y: number }[], r0: number, r1: number) => {
      if (!skillUnlocked(s, from) || !skillUnlocked(s, to) || helperCount(s, from) <= 0) return;
      const a = st(from);
      const b = st(to);
      const first = via[0] ?? b;
      const last = via[via.length - 1] ?? a;
      const d0 = Math.hypot(first.x - a.x, first.y - a.y) || 1;
      const d1 = Math.hypot(last.x - b.x, last.y - b.y) || 1;
      const path = [
        { x: a.x + ((first.x - a.x) / d0) * r0, y: a.y + ((first.y - a.y) / d0) * r0 },
        ...via,
        { x: b.x + ((last.x - b.x) / d1) * r1, y: b.y + ((last.y - b.y) / d1) * r1 },
      ];
      routes.push({ from, to, item: currentNode(s, from)?.item, path });
    };
    // between the fire and the tent, then up the trail
    add("forestry", "joinery", [{ x: 540, y: 284 }, { x: 604, y: 370 }, { x: 692, y: 385 }, { x: 746, y: 336 }, { x: 774, y: 321 }], TREE_R + 20, 88);
    add("mining", "smithing", [{ x: 600, y: 600 }], ROCK_R + 30, 142);
    // round the campfire, not through it
    add("fishing", "combat", [{ x: 720, y: 640 }, { x: 741, y: 400 }, { x: 741, y: 240 }], 110, ARENA_R + 16);
    for (const [ri, r] of routes.entries()) {
      const count = Math.min(3, 1 + Math.floor(helperCount(s, r.from) / 4));
      const a = st(r.from);
      const b = st(r.to);
      const kind = r.from === "forestry" ? "log" : "basket";
      const round = tour(`porter|${r.from}|${r.to}`, () => {
        const [first, last] = [r.path[0], r.path[r.path.length - 1]];
        const via = r.path.slice(1, -1);
        return {
          stops: [
            { ...first, face: Math.atan2(a.y - first.y, a.x - first.x), work: LOADING[kind].pick },
            { ...last, face: Math.atan2(b.y - last.y, b.x - last.x), work: LOADING[kind].drop },
          ],
          via: (from) => (from.x === first.x && from.y === first.y ? via : [...via].reverse()),
        };
      });
      const frame = r.from === "fishing" ? `fish_${currentNode(s, "fishing")?.id}` : `chip_${r.item}`;
      const bark = itemById.get(r.item ?? "")?.color ?? "#8a6238";
      const goods = (at: Pt, rot: number, scale: number) => {
        if (kind === "log") timber(ctx, bark, at, rot, scale);
        else if (r.item) this.atlas.draw(ctx, frame, at.x, at.y, (r.from === "fishing" ? 0.72 : 1.05) * scale, rot);
      };
      for (let k = 0; k < count; k++) {
        const w = onTour(round, this.time + (k / count + ri * 0.13) * round.total);
        // keep to the right, so those going and coming back pass each other
        porter(ctx, this.atlas, w, beside(w.x, w.y, w.face, 0, w.walking ? 6 * w.ease : 0), kind, goods);
      }
    }
  }

  /** Visitors with orders wait by the fire; one with an order you can fill has a "!" over them. */
  private drawVisitors(s: GameState): void {
    const ctx = this.ctx;
    this.stood.clear();
    s.orders.open.forEach((o, i) => {
      this.stood.set(o.id, i);
      const { x, y } = Scene.visitorSpot(i);
      const face = Math.atan2(CAMPFIRE.y - y, CAMPFIRE.x - x);
      const idle = standing(x, y, face, this.time, o.id);
      const who = `visitor_${regularNamed(o.who)?.id ?? "tobin"}`;
      // hands held out to the warmth now and then
      const warm = clamp(Math.sin(this.time * 0.5 + o.id * 2) * 2, 0, 1);
      if (warm > 0) {
        idle.left = between(beside(idle.x, idle.y, face, 3, -9), beside(idle.x, idle.y, face, 11, -3.4), warm);
        idle.right = between(beside(idle.x, idle.y, face, 3, 9), beside(idle.x, idle.y, face, 11, 3.4), warm);
      }
      drawBody(ctx, this.atlas, who, idle.x, idle.y, { ...idle, scale: (idle.scale ?? 1) * (LOOKS[who].size ?? 1) });
      if (s.inventory[o.item]?.gte(o.qty)) {
        const k = 1 + Math.sin(this.time * 4) * 0.1;
        this.outlined("!", x, y - 22 - Math.abs(Math.sin(this.time * 3)) * 3, "#ffd24a", 16 * k);
      }
    });
  }

  /** where each visitor was last drawn: a delivered order has left the list by the time its gold shows */
  private stood = new Map<number, number>();

  /** What the regulars have left you, once there's anything to put on it. */
  private drawShelf(s: GameState): void {
    const got = keepsakes(s).map((r) => r.id);
    if (!got.length) return;
    this.layer("shelf", SHELF.x - 60, SHELF.y - 40, SHELF.x + 60, SHELF.y + 40, "still", (p) => drawShelf(p.ctx, got), got.join());
  }

  /** True when a tap lands on the keepsake shelf. */
  shelfHit(sx: number, sy: number, s: GameState): boolean {
    const p = this.toWorld(sx, sy);
    return Math.abs(p.x - SHELF.x) < SHELF.w / 2 && Math.abs(p.y - SHELF.y) < SHELF.h / 2 && keepsakes(s).length > 0;
  }

  /** Something new has gone up. */
  shelved(): void {
    this.rings.push({ x: SHELF.x, y: SHELF.y, life: 0, max: 1.2, color: "#ffe2b0", radius: 80 });
  }

  private dog = new Dog();
  /** what the dog has gone to sit by, and what it's thinking of doing instead */
  private sat: { on: Errand | null; next: string; since: number; asked: number } = { on: null, next: "", since: 0, asked: -9 };
  /** a dog is on the map */
  private dogOut = false;

  private dogMark = false;

  private drawDog(s: GameState, dt: number): void {
    this.dogOut = !!s.dog.name || strayAbout(s);
    if (!this.dogOut) return;
    const { sat, dog, time } = this;
    if (time - sat.asked >= 1) {
      sat.asked = time;
      const e = s.dog.name ? errand(s) : null;
      const key = JSON.stringify(e);
      if (key !== sat.next) {
        sat.next = key;
        sat.since = time;
      }
      // makes up its mind slowly, so something that comes and goes doesn't have it running about
      if (time - sat.since >= 3 || !dog.at) sat.on = e;
      const to = s.dog.name ? haunt(s, sat.on, this.dark > 0.3, time, Scene.visitorSpot) : STRAY;
      dog.go(to, (a, b) => wayTo(this.openings(s), a, b));
    }
    let near: Pt | null = null;
    s.orders.open.forEach((_, i) => {
      const v = Scene.visitorSpot(i);
      if (Math.hypot(v.x - dog.x, v.y - dog.y) < 120) near = v;
    });
    dog.update(dt, near);
    dog.draw(this.ctx, this.atlas, !!s.dog.name);
    // visitors have a mark of their own
    this.dogMark = !s.dog.name || (!!sat.on && sat.on.why !== "order" && !!this.dogWaits());
    if (this.dogMark) {
      const k = 1 + Math.sin(time * 4) * 0.1;
      this.outlined(s.dog.name ? "!" : "?", dog.x, dog.y - 20 - Math.abs(Math.sin(time * 3)) * 3, "#ffd24a", 15 * k);
    }
  }

  /** True when a tap lands on the dog. */
  dogHit(sx: number, sy: number): boolean {
    const p = this.toWorld(sx, sy);
    if (!this.dogOut) return false;
    const dx = p.x - this.dog.x;
    const dy = p.y - this.dog.y;
    // the mark over its head counts too
    return Math.hypot(dx, dy) < 19 || (this.dogMark && Math.abs(dx) < 14 && dy < 0 && dy > -38);
  }

  /** What it's sitting by, once it's got there and for as long as that still needs doing. */
  dogWaits(): Errand | null {
    const { on, next } = this.sat;
    return this.dog.there && on && JSON.stringify(on) === next ? on : null;
  }

  petDog(): void {
    this.dog.pet();
    this.floaters.push({ text: "♥", x: this.dog.x, y: this.dog.y - 14, vy: -34, life: 0, max: 1.3, color: "#ff9a8a", size: 17 });
  }

  static visitorSpot(i: number): { x: number; y: number } {
    // upper left of the fire, clear of the woodpile and the side panel
    const a = -2.5 + i * 0.5;
    return { x: CAMPFIRE.x + Math.cos(a) * 72, y: CAMPFIRE.y + Math.sin(a) * 52 };
  }

  /** The order of the waiting visitor under a tap, if any. */
  visitorHit(sx: number, sy: number, s: GameState): Order | undefined {
    const p = this.toWorld(sx, sy);
    return s.orders.open.find((_, i) => {
      const v = Scene.visitorSpot(i);
      return Math.hypot(p.x - v.x, p.y - v.y) < 20;
    });
  }

  /** A great work under a tap, if any. */
  workHit(sx: number, sy: number, s: GameState): string | null {
    const p = this.toWorld(sx, sy);
    for (const w of WORKS) if (s.works[w.id] && Math.hypot((p.x - w.x) / 1.2, p.y - (w.y - 30)) < WORK_RADIUS * 0.8) return w.id;
    return null;
  }

  workRaised(s: GameState, id: string, label: string): void {
    const w = workById.get(id);
    if (!w) return;
    this.camTarget = this.aim(w.x, w.y - 40);
    this.rings.push({ x: w.x, y: w.y, life: 0, max: 1.2, color: "#ffe2b0", radius: 240 });
    if (s.settings.particles) this.dustRing(w.x, w.y, 70, 90, 32, 1.4);
    this.floaters.push({ text: label, x: w.x, y: w.y - 80, vy: -26, life: 0, max: 2.8, color: "#ffe2b0", size: 24 });
  }

  private drawWorks(s: GameState, visible: (x: number, y: number, r: number) => boolean): void {
    for (const w of WORKS) {
      const p = s.works[w.id];
      if (!p || !visible(w.x, w.y - 60, 220)) continue;
      const stage = p.stage;
      // the lighthouse lamp only burns after dark
      const lit = this.dark > 0.04;
      this.layer(`work:${w.id}`, w.x - 210, w.y - 240, w.x + 210, w.y + 110, "sway", (q) => drawWork(q.ctx, w.id, w.x, w.y, stage, q.time, lit), lit ? "lit" : "dark");
    }
  }

  /** Path lanterns stand along the trails. */
  private lanternSpots(s: GameState): { x: number; y: number }[] {
    const key = skills.map((sk) => (skillUnlocked(s, sk.id) ? 1 : 0)).join("");
    if (this.lanterns?.key !== key) this.lanterns = { key, at: lanternSpots(this.openings(s)) };
    return this.lanterns.at;
  }
  private lanterns: { key: string; at: { x: number; y: number }[] } | null = null;

  private drawSealDecor(s: GameState): void {
    const lanterns = sealLevel(s, "lanterns") > 0 ? this.lanternSpots(s) : [];
    const banners = sealLevel(s, "banners") > 0;
    const statue = sealLevel(s, "statue") > 0;
    if (!lanterns.length && !banners && !statue) return;
    const R = 300;
    this.layer("seals", CAMPFIRE.x - R, CAMPFIRE.y - R, CAMPFIRE.x + R, CAMPFIRE.y + R, "sway", ({ ctx, time }) => {
      for (const p of lanterns) drawLantern(ctx, p.x, p.y, time);
      if (banners) BANNERS.forEach((b, i) => drawBanner(ctx, b.x, b.y, time, i % 2 ? "#3d6aa8" : "#b8402e"));
      if (statue) drawStatue(ctx, STATUE.x, STATUE.y);
    });
  }

  hit(sx: number, sy: number, s: GameState): Hit | null {
    const p = this.toWorld(sx, sy);
    for (const sk of skills) {
      const st = sk.station;
      const hs = stationHalfSize(st.kind);
      const nx = (p.x - st.x) / hs.w;
      const ny = (p.y - st.y) / hs.h;
      const boxy = st.kind === "bench" || st.kind === "forge" || st.kind === "field" || st.kind === "hearth";
      const inside = boxy ? Math.abs(nx) < 1 && Math.abs(ny) < 1 : nx * nx + ny * ny < 1.05;
      // locked stations aren't on the map yet, so there's nothing to tap
      if (inside && skillUnlocked(s, sk.id)) return { skill: sk.id };
    }
    return null;
  }

  // ---------- world setup ----------

  /**
   * Paint the whole map's ground once: patchy grass, tufts, wildflowers, worn paths and clearings.
   * Drawing it as one image each frame is far cheaper than painting it live.
   */
  private bakeGround(): void {
    const x0 = GROUND.x0;
    const y0 = GROUND.y0;
    const w = GROUND.x1 - x0;
    const h = GROUND.y1 - y0;
    const c = document.createElement("canvas");
    c.width = Math.round(w * GROUND_RES);
    c.height = Math.round(h * GROUND_RES);
    const g = bakeCtx(c);
    g.scale(GROUND_RES, GROUND_RES);
    g.translate(-x0, -y0);
    const r = rnd(42);

    // grass: a base coat, then big soft patches of lighter and darker green
    g.fillStyle = "#5c7638";
    g.fillRect(x0, y0, w, h);
    const patch = ["#4a652f", "#6a8240", "#7a8848", "#526e33", "#858b4e", "#435c2b"];
    for (let i = 0; i < 520; i++) {
      const x = x0 + r() * w;
      const y = y0 + r() * h;
      const rad = 40 + r() * 140;
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      const col = patch[Math.floor(r() * patch.length)];
      grd.addColorStop(0, col);
      grd.addColorStop(1, "rgba(0,0,0,0)");
      g.globalAlpha = 0.22 + r() * 0.2;
      g.fillStyle = grd;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    g.globalAlpha = 1;
    const grassOnly = document.createElement("canvas");
    grassOnly.width = c.width;
    grassOnly.height = c.height;
    bakeCtx(grassOnly).drawImage(c, 0, 0);

    // worn ground: paths from the fire to each station, then clearings around them
    const clearings: [number, number, number, number][] = [[CAMPFIRE.x, CAMPFIRE.y, 78, 62]];
    for (const sk of skills) {
      const st = sk.station;
      if (st.kind === "pond") clearings.push([st.x, st.y, POND_RX + 34, POND_RY + 30]);
      else if (st.kind === "arena") clearings.push([st.x, st.y, ARENA_R + 24, ARENA_R + 16]);
      else {
        const hs = stationHalfSize(st.kind);
        clearings.push([st.x, st.y, hs.w * 1.45 + 22, hs.h * 1.35 + 22]);
      }
    }
    const paths: [number, number, number, number][] = skills.map((sk) => [CAMPFIRE.x, CAMPFIRE.y, sk.station.x, sk.station.y]);
    // a clearing's outline wanders in and out by a few percent, coarse bends with finer ones on top
    const rim = ([x, y]: number[], a: number) => {
      const q = x * 0.37 + y * 0.71;
      return 1 + Math.sin(a * 3 + q) * 0.045 + Math.sin(a * 5 + q * 2.1) * 0.03 + Math.sin(a * 11 + q * 3.7) * 0.014 + Math.sin(a * 23 + q) * 0.008;
    };
    // how far a path's edge is from its middle, `d` along it; `side` is -1 or 1
    const verge = (i: number, d: number, side: number) => 17 + Math.sin(d * 0.031 + i * 2 + side) * 2.6 + Math.sin(d * 0.113 + i * 5 + side * 2) * 1.5 + Math.sin(d * 0.31 + i + side * 4) * 0.7;
    const along = (i: number, d: number, off: number): [number, number] => {
      const [ax, ay, bx, by] = paths[i];
      const len = Math.hypot(bx - ax, by - ay);
      const wob = Math.sin((d / len) * 9 + ax * 0.01) * 4;
      return [ax + ((bx - ax) * d - (by - ay) * (off + wob)) / len, ay + ((by - ay) * d + (bx - ax) * (off + wob)) / len];
    };
    /** Every path and clearing as one outline, `grow` units past the edge. */
    const worn = (grow: number) => {
      const p = new Path2D();
      paths.forEach(([ax, ay, bx, by], i) => {
        const len = Math.hypot(bx - ax, by - ay);
        // wound the same way as the clearings, or the two would cut holes in each other
        for (let d = 0; d <= len; d += 6) p.lineTo(...along(i, d, -verge(i, d, -1) - grow));
        for (let d = len; d >= 0; d -= 6) p.lineTo(...along(i, d, verge(i, d, 1) + grow));
        p.closePath();
      });
      for (const c of clearings) {
        const [x, y, rx, ry] = c;
        for (let k = 0; k < 150; k++) {
          const a = (k / 150) * Math.PI * 2;
          const m = rim(c, a);
          const px = x + Math.cos(a) * (rx * m + grow);
          const py = y + Math.sin(a) * (ry * m + grow);
          if (k) p.lineTo(px, py);
          else p.moveTo(px, py);
        }
        p.closePath();
      }
      return p;
    };
    // trodden grass fades into the dirt over a few steps
    for (const [grow, alpha] of [[9, 0.1], [6, 0.14], [3, 0.2]] as const) {
      g.globalAlpha = alpha;
      g.fillStyle = "#6f6a34";
      g.fill(worn(grow));
    }
    g.globalAlpha = 1;
    const dirt = worn(0);
    g.fillStyle = "#846a4c";
    g.fill(dirt);
    g.save();
    g.clip(dirt);
    // damp and dusty patches, so no two bits of dirt are quite the same brown
    const soils = ["#67503a", "#735c42", "#998060", "#a78d6b", "#8c7354"];
    const soft = (x: number, y: number, rad: number, col: string, alpha: number, squash = 1) => {
      g.save();
      g.translate(x, y);
      g.scale(1, squash);
      const grd = g.createRadialGradient(0, 0, 0, 0, 0, rad);
      grd.addColorStop(0, col);
      grd.addColorStop(1, `${col}00`);
      g.globalAlpha = alpha;
      g.fillStyle = grd;
      g.fillRect(-rad, -rad, rad * 2, rad * 2);
      g.restore();
    };
    for (const c of clearings) {
      const [x, y, rx, ry] = c;
      for (let i = 0; i < 34; i++) {
        const a = r() * Math.PI * 2;
        const k = Math.sqrt(r());
        soft(x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k, 18 + r() * 46, soils[Math.floor(r() * soils.length)], 0.3 + r() * 0.3, 0.7);
      }
      // sun-baked and swept bare in the middle
      soft(x - rx * 0.08, y - ry * 0.08, rx * 0.9, "#b39a75", 0.5, ry / rx);
    }
    // paths are packed pale down the middle, with a pair of cart ruts
    paths.forEach(([ax, ay, bx, by], i) => {
      const len = Math.hypot(bx - ax, by - ay);
      for (let d = 0; d < len; d += 13) {
        const [x, y] = along(i, d, (r() - 0.5) * 8);
        soft(x, y, 11 + r() * 9, r() < 0.75 ? "#a68b68" : "#735c42", 0.24);
      }
      g.lineCap = "round";
      for (const [off, w, col, alpha] of [[-6.5, 3.4, "#5f4a34", 0.3], [6.5, 3.4, "#5f4a34", 0.3], [-7.6, 1, "#b7a17e", 0.3], [5.4, 1, "#b7a17e", 0.3]] as const) {
        g.strokeStyle = col;
        g.lineWidth = w;
        g.globalAlpha = alpha;
        g.beginPath();
        for (let d = 0; d <= len; d += 7) g.lineTo(...along(i, d, off + Math.sin(d * 0.05 + i) * 1.2));
        g.stroke();
      }
    });
    g.restore();
    g.globalAlpha = 1;
    // blades hang in over the edge all the way round, dark ones first
    const onPath = (x: number, y: number, except = -1) =>
      paths.some(([ax, ay, bx, by], i) => {
        if (i === except) return false;
        const t = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1);
        return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) < 17;
      });
    const fringe = (col: string, reach: number, n: number) => {
      g.strokeStyle = col;
      g.lineWidth = 0.95;
      g.lineCap = "round";
      g.beginPath();
      for (const c of clearings) {
        const [x, y, rx, ry] = c;
        for (let i = 0; i < ((rx + ry) / 150) * n; i++) {
          const a = r() * Math.PI * 2;
          const k = rim(c, a) + r() * 0.035;
          const ex = x + Math.cos(a) * rx * k;
          const ey = y + Math.sin(a) * ry * k;
          const l = reach * (0.5 + r());
          if (onPath(ex, ey)) continue;
          g.moveTo(ex, ey);
          g.quadraticCurveTo(ex - Math.cos(a) * l * 0.5, ey - Math.sin(a) * l * 0.5 - 1, ex - Math.cos(a) * l + (r() - 0.5) * 3, ey - Math.sin(a) * l - 1.5);
        }
      }
      g.stroke();
    };
    fringe("#3a5226", 7, 420);
    fringe("#4f6b32", 6, 360);
    fringe("#6c8444", 4.5, 150);
    // a dirt mask at quarter size, so placing tufts and pebbles is a lookup, not geometry
    const MS = 0.25;
    const mask = document.createElement("canvas");
    mask.width = Math.ceil(w * MS);
    mask.height = Math.ceil(h * MS);
    const mg = mask.getContext("2d", { willReadFrequently: true })!;
    mg.scale(MS, MS);
    mg.translate(-x0, -y0);
    mg.fillStyle = "#000";
    for (const [x, y, rx, ry] of clearings) {
      mg.beginPath();
      mg.ellipse(x, y, rx * 0.95, ry * 0.95, 0, 0, Math.PI * 2);
      mg.fill();
    }
    mg.lineWidth = 34;
    mg.strokeStyle = "#000";
    mg.beginPath();
    for (const [ax, ay, bx, by] of paths) {
      mg.moveTo(ax, ay);
      mg.lineTo(bx, by);
    }
    mg.stroke();
    const md = mg.getImageData(0, 0, mask.width, mask.height).data;
    const onDirt = (x: number, y: number) => md[(Math.floor((y - y0) * MS) * mask.width + Math.floor((x - x0) * MS)) * 4 + 3] > 0;
    // pebbles and scuffs on the dirt
    for (let i = 0; i < 2600; i++) {
      const x = x0 + r() * w;
      const y = y0 + r() * h;
      if (!onDirt(x, y)) continue;
      const rx = 1 + r() * r() * 3.4;
      const ry = rx * (0.6 + r() * 0.3);
      const rot = (r() - 0.5) * 1.2;
      const v = Math.round(118 + r() * 70);
      for (const [ox, oy, k, col] of [[0.7, 0.9, 1.05, "rgba(50,32,16,0.45)"], [0, 0, 1, `rgb(${v},${Math.round(v * 0.88)},${Math.round(v * 0.7)})`], [-rx * 0.22, -ry * 0.28, 0.5, "rgba(255,244,220,0.4)"]] as const) {
        g.fillStyle = col;
        g.beginPath();
        g.ellipse(x + ox, y + oy, rx * k, ry * k, rot, 0, Math.PI * 2);
        g.fill();
      }
    }

    // grass tufts: batched by tone so it's a handful of strokes, not thousands
    const tones = ["#3b5426", "#4a6730", "#687f42", "#7f8a50"];
    const blades: Path2D[] = tones.map(() => new Path2D());
    for (let i = 0; i < 16000; i++) {
      const x = x0 + r() * w;
      const y = y0 + r() * h;
      if (onDirt(x, y)) continue;
      const p = blades[Math.floor(r() * tones.length)];
      const n = 3 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) {
        const a = -Math.PI / 2 + (r() - 0.5) * 1.3;
        const len = 3 + r() * 4;
        p.moveTo(x + (k - n / 2) * 1.2, y);
        p.lineTo(x + (k - n / 2) * 1.2 + Math.cos(a) * len, y + Math.sin(a) * len);
      }
    }
    g.lineCap = "round";
    g.lineWidth = 0.8;
    tones.forEach((t, i) => {
      g.strokeStyle = t;
      g.globalAlpha = 0.7;
      g.stroke(blades[i]);
    });
    g.globalAlpha = 1;
    // taller clumps stand up out of the lawn, each with a dark foot and pale tips
    for (let i = 0; i < 700; i++) {
      const x = x0 + r() * w;
      const y = y0 + r() * h;
      if (onDirt(x, y) || onDirt(x - 8, y) || onDirt(x + 8, y)) continue;
      const big = 0.7 + r() * 0.8;
      g.fillStyle = "rgba(24,52,18,0.28)";
      g.beginPath();
      g.ellipse(x + 2, y + 1, 7 * big, 3.2 * big, 0, 0, Math.PI * 2);
      g.fill();
      for (const [col, lift, lw] of [["#314a21", 0, 1.5], ["#4f6b32", 1, 1.1], ["#76894a", 2, 0.7]] as const) {
        g.strokeStyle = col;
        g.lineWidth = lw;
        g.beginPath();
        for (let k = 0; k < 6; k++) {
          const lean = (k - 2.5) * 1.9 + (r() - 0.5) * 2;
          const len = (6 + r() * 5 + lift) * big;
          g.moveTo(x + (k - 2.5) * 1.1 * big, y);
          g.quadraticCurveTo(x + (k - 2.5) * 1.3 * big, y - len * 0.6, x + lean * big * 1.4, y - len);
        }
        g.stroke();
      }
    }
    g.lineWidth = 1.2;
    // grass creeping over the path edges
    for (const col of ["#3a5226", "#526e34"]) {
      g.strokeStyle = col;
      g.beginPath();
      paths.forEach(([ax, ay, bx, by], i) => {
        const len = Math.hypot(bx - ax, by - ay);
        for (let d = 0; d < len; d += 2.4) {
          for (const side of [-1, 1]) {
            if (r() < 0.45) continue;
            const off = verge(i, d, side) + r() * 2;
            const [ex, ey] = along(i, d, side * off);
            if (clearings.some(([cx, cy, rx, ry]) => ((ex - cx) / rx) ** 2 + ((ey - cy) / ry) ** 2 < 1.05)) continue;
            // two paths can share a stretch, as to the tree and the meadow past it
            if (onPath(ex, ey, i)) continue;
            const [tx, ty] = along(i, d + (r() - 0.5) * 5, side * (off - 3 - r() * 5));
            g.moveTo(ex, ey);
            g.lineTo(tx, ty - 1.5);
          }
        }
      });
      g.stroke();
    }
    // wildflowers in little clumps
    const petals = ["#d9c868", "#dedcd0", "#b9788f", "#8d9fc0", "#c08a50"];
    for (let i = 0; i < 170; i++) {
      const x = x0 + r() * w;
      const y = y0 + r() * h;
      if (onDirt(x, y)) continue;
      const col = petals[Math.floor(r() * petals.length)];
      for (let k = 0; k < 5 + r() * 6; k++) {
        const fx = x + (r() - 0.5) * 22;
        const fy = y + (r() - 0.5) * 16;
        g.fillStyle = "rgba(30,60,20,0.35)";
        g.beginPath();
        g.arc(fx + 0.5, fy + 0.7, 1.4, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = col;
        g.beginPath();
        g.arc(fx, fy, 1.2, 0, Math.PI * 2);
        g.fill();
      }
    }
    // fine grain from a small tile, far cheaper than touching every pixel of the big canvas
    const tile = document.createElement("canvas");
    tile.width = tile.height = 128;
    const tg = tile.getContext("2d", { willReadFrequently: true })!;
    tg.fillStyle = "#808080";
    tg.fillRect(0, 0, 128, 128);
    grain(tg, 128, 128, rnd(5), 60);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "overlay";
    g.globalAlpha = 0.35;
    g.fillStyle = g.createPattern(tile, "repeat")!;
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    this.ground = c;
    this.watch(c);

    // tufts and flowers on the plain grass too, with their own dice so the main ground doesn't shift
    const gg = bakeCtx(grassOnly);
    gg.save();
    gg.scale(GROUND_RES, GROUND_RES);
    gg.translate(-x0, -y0);
    const rg = rnd(91);
    const tuft: Path2D[] = tones.map(() => new Path2D());
    for (let i = 0; i < 16000; i++) {
      const x = x0 + rg() * w;
      const y = y0 + rg() * h;
      const p = tuft[Math.floor(rg() * tones.length)];
      const n = 3 + Math.floor(rg() * 3);
      for (let k = 0; k < n; k++) {
        const a = -Math.PI / 2 + (rg() - 0.5) * 1.3;
        const len = 3 + rg() * 4;
        p.moveTo(x + (k - n / 2) * 1.2, y);
        p.lineTo(x + (k - n / 2) * 1.2 + Math.cos(a) * len, y + Math.sin(a) * len);
      }
    }
    gg.lineCap = "round";
    gg.lineWidth = 0.8;
    gg.globalAlpha = 0.7;
    tones.forEach((tone, i) => {
      gg.strokeStyle = tone;
      gg.stroke(tuft[i]);
    });
    gg.globalAlpha = 1;
    for (let i = 0; i < 170; i++) {
      const x = x0 + rg() * w;
      const y = y0 + rg() * h;
      const col = petals[Math.floor(rg() * petals.length)];
      for (let k = 0; k < 5 + rg() * 6; k++) {
        const fx = x + (rg() - 0.5) * 22;
        const fy = y + (rg() - 0.5) * 16;
        gg.fillStyle = "rgba(30,60,20,0.35)";
        gg.beginPath();
        gg.arc(fx + 0.5, fy + 0.7, 1.4, 0, Math.PI * 2);
        gg.fill();
        gg.fillStyle = col;
        gg.beginPath();
        gg.arc(fx, fy, 1.2, 0, Math.PI * 2);
        gg.fill();
      }
    }
    gg.restore();
    // same grain on the plain grass so the covers match the ground around them
    gg.globalCompositeOperation = "overlay";
    gg.globalAlpha = 0.35;
    gg.fillStyle = gg.createPattern(tile, "repeat")!;
    gg.fillRect(0, 0, grassOnly.width, grassOnly.height);
    this.bakeCovers(grassOnly, clearings, paths);
  }

  /**
   * Per station, a feathered patch of plain grass to hide its clearing and path while it's locked,
   * and a patch of its own dirt laid back on top once it's built, in case a neighbour's grass overlaps.
   */
  private bakeCovers(grass: HTMLCanvasElement, clearings: [number, number, number, number][], paths: [number, number, number, number][]): void {
    const ground = this.ground!;
    const FIRE_GAP = 105; // near the fire the paths run together, so leave that bit alone
    skills.forEach((sk, i) => {
      const [cx, cy, rx, ry] = clearings[i + 1];
      const [ax, ay, qx, qy] = paths[i];
      const len = Math.hypot(qx - ax, qy - ay);
      const k = Math.min(1, FIRE_GAP / len);
      const px = ax + (qx - ax) * k;
      const py = ay + (qy - ay) * k;
      const pad = 60;
      const x = Math.floor(Math.min(cx - rx * 1.35, px, qx) - pad);
      const y = Math.floor(Math.min(cy - ry * 1.35, py, qy) - pad);
      const w = Math.ceil(Math.max(cx + rx * 1.35, px, qx) + pad - x);
      const h = Math.ceil(Math.max(cy + ry * 1.35, py, qy) + pad - y);
      const patch = (src: HTMLCanvasElement, grow: number, width: number, blur: number) => {
        // the soft-edged shape is drawn small and stretched: blurring full size is slow
        const MR = GROUND_RES / 4;
        const mask = document.createElement("canvas");
        mask.width = Math.max(1, Math.round(w * MR));
        mask.height = Math.max(1, Math.round(h * MR));
        const m = bakeCtx(mask);
        m.filter = `blur(${blur * MR}px)`; // where the browser can't blur, the edge is just harder
        m.scale(MR, MR);
        m.translate(-x, -y);
        m.fillStyle = m.strokeStyle = "#fff";
        m.lineCap = "round";
        m.beginPath();
        m.ellipse(cx, cy, rx * grow, ry * grow, 0, 0, Math.PI * 2);
        m.fill();
        m.lineWidth = width;
        m.beginPath();
        m.moveTo(px, py);
        m.lineTo(qx, qy);
        m.stroke();
        const img = document.createElement("canvas");
        img.width = Math.round(w * GROUND_RES);
        img.height = Math.round(h * GROUND_RES);
        const g = bakeCtx(img);
        g.drawImage(mask, 0, 0, img.width, img.height);
        g.globalCompositeOperation = "source-in";
        g.drawImage(src, Math.round((x - GROUND.x0) * GROUND_RES), Math.round((y - GROUND.y0) * GROUND_RES), img.width, img.height, 0, 0, img.width, img.height);
        return img;
      };
      // the grass reaches past the rim strokes and worn edges; the dirt stays inside them
      this.covers.set(sk.id, { img: patch(grass, 1.3, 84, 12), dirt: patch(ground, 1.12, 56, 6), x, y, w, h });
    });
  }

  // ---------- effects ----------

  private spawn(p: Partial<Particle> & { x: number; y: number; frame: string }): void {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push({ z: 0, vx: 0, vy: 0, vz: 0, g: 600, life: 0, max: 1, rot: 0, vr: 0, scale: 1, grow: 0, ...p });
  }

  /** Hot sparks thrown off a blow, mostly the way `dir` points, or all round. */
  private sparks(x: number, y: number, n: number, speed: number, dir?: number, scale = 1, z = 6): void {
    for (let i = 0; i < n; i++) {
      const a = dir === undefined ? Math.random() * Math.PI * 2 : dir + (Math.random() + Math.random() - 1) * 1.1;
      const v = speed * (0.35 + Math.random() * 0.75);
      this.spawn({ x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 40 + Math.random() * 130, g: 520, max: 0.22 + Math.random() * 0.32, frame: "streak", scale: scale * (0.55 + Math.random() * 0.6) });
    }
  }

  /** Dust driven out along the ground from `r` away, thinning as it goes. */
  private dustRing(x: number, y: number, r: number, speed: number, n: number, scale = 1): void {
    const turn = Math.random() * 6;
    for (let i = 0; i < n; i++) {
      const a = turn + ((i + Math.random() * 0.7) / n) * Math.PI * 2;
      const v = speed * (0.7 + Math.random() * 0.5);
      this.spawn({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * 0.85, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.85, vz: 5, g: 0, max: 0.75 + Math.random() * 0.5, frame: "poof", rot: Math.random() * 6, vr: (Math.random() - 0.5) * 1.6, scale: scale * (0.5 + Math.random() * 0.4), grow: 1.5 });
    }
  }

  private burst(x: number, y: number, frame: string, n: number, speed: number, up: number, max: number, scale = 1, g = 600): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.6);
      this.spawn({ x, y, z: 4, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: up * (0.5 + Math.random() * 0.5), g, max: max * (0.8 + Math.random() * 0.4), frame, vr: (Math.random() - 0.5) * 20, scale });
    }
  }

  private float(text: string, x: number, y: number, color = "#fff", size = 16, max = 1.3): void {
    if (this.floaters.length >= MAX_FLOATERS) this.floaters.shift();
    this.floaters.push({ text, x: x + (Math.random() - 0.5) * 20, y, vy: -60, life: 0, max, color, size });
  }

  private station(skill: string): { x: number; y: number } {
    return skillById.get(skill)?.station ?? CAMPFIRE;
  }

  /** Effects for clicking a gathering station; sx/sy are the tap in screen pixels. */
  gather(s: GameState, skill: string, sx: number, sy: number, itemName: string, item: string, qty: Decimal, xp: number): void {
    this.shake[skill] = 1;
    const p = this.toWorld(sx, sy);
    const st = this.station(skill);
    const kind = skillById.get(skill)?.station.kind;
    if (s.settings.particles) {
      if (kind === "pond") {
        for (let i = 0; i < 3; i++) this.rings.push({ x: p.x, y: p.y, life: -i * 0.13, max: 1 + i * 0.1, color: "rgba(222,240,246,0.75)", radius: 38 - i * 7, ripple: true });
        for (let i = 0; i < 18; i++) {
          // a crown of drops, the small ones thrown furthest
          const a = Math.random() * Math.PI * 2;
          const small = Math.random();
          const v = 26 + small * 74;
          this.spawn({ x: p.x + Math.cos(a) * 4, y: p.y + Math.sin(a) * 3, z: 1, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8, vz: 90 + Math.random() * 150, max: 0.45 + Math.random() * 0.3, frame: "drop", scale: 1.15 - small * 0.75 });
        }
        this.spawn({ x: p.x, y: p.y, z: 2, vx: (st.x - p.x) * 0.6, vy: -20, vz: 260, g: 520, max: 1, frame: `fish_${currentNode(s, skill)?.id}`, vr: 6, scale: 1.4 });
      } else {
        this.burst(p.x, p.y, `chip_${item}`, 8, 160, 220, 1.1, 1.3);
        if (kind === "tree") {
          const node = currentNode(s, skill);
          for (let i = 0; i < 9; i++) {
            const a = Math.random() * Math.PI * 2;
            const d = (0.35 + Math.random() * 0.65) * TREE_R;
            this.spawn({ x: st.x + Math.cos(a) * d, y: st.y + Math.sin(a) * d, z: 30, vx: (Math.random() - 0.5) * 40, vy: 10 + Math.random() * 20, g: 25, max: 2.4, frame: `leaf_${node?.id ?? "pine"}`, vr: (Math.random() - 0.5) * 4, scale: 0.8 + Math.random() * 0.6 });
          }
        } else if (kind === "rock") {
          this.sparks(p.x, p.y, 5, 150);
          this.spawn({ x: p.x, y: p.y, z: 3, vz: 6, g: 0, max: 0.8, frame: "poof", rot: Math.random() * 6, scale: 0.4, grow: 1.3 });
        }
      }
    }
    if (s.settings.floatingText) {
      // a farm tap with nothing ripe just tends the crops
      if (qty.lte(0)) return this.float("Tended", p.x, p.y - 12, "#c8f0a0", 15);
      this.float(`+${fmt(qty, s.settings.notation)} ${itemName}`, p.x, p.y - 12, "#fff4d6", 17);
      this.float(`+${fmt(xp, s.settings.notation)} XP`, p.x, p.y + 10, "#9be58a", 14);
    }
  }

  craft(s: GameState, skill: string, text: string, xp: number): void {
    this.shake[skill] = 1;
    const p = this.station(skill);
    if (s.settings.particles) this.workPuff(s, skill);
    if (s.settings.floatingText) {
      this.float(text, p.x, p.y - 22, "#ffe2b0", 17);
      this.float(`+${fmt(xp, s.settings.notation)} XP`, p.x, p.y, "#9be58a", 14);
    }
  }

  /** What flies off the work itself: sparks at the anvil, shavings at the bench, steam from a pot. */
  private workPuff(s: GameState, skill: string): void {
    const { x, y } = this.station(skill);
    const kind = skillById.get(skill)?.station.kind;
    if (kind === "forge") {
      this.sparks(x + 40, y - 2, 20, 170, undefined, 1.1, 10);
      return;
    }
    if (kind === "bench") {
      const chip = `chip_${Object.keys(currentRecipe(s, skill)?.inputs ?? {})[0]}`;
      for (let i = 0; i < 12; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 40 + Math.random() * 90;
        this.spawn({ x: x + (Math.random() - 0.5) * 60, y: y + (Math.random() - 0.5) * 20, z: 12, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 60 + Math.random() * 120, max: 0.7 + Math.random() * 0.4, frame: chip, rot: a, vr: (Math.random() - 0.5) * 22, scale: 0.5 + Math.random() * 0.6 });
      }
      for (let i = 0; i < 4; i++) this.spawn({ x: x + (Math.random() - 0.5) * 60, y: y + (Math.random() - 0.5) * 16, z: 10, vx: (Math.random() - 0.5) * 30, vy: 8, g: 0, max: 0.8, frame: "poof", rot: i, scale: 0.35, grow: 1.4 });
      return;
    }
    for (let i = 0; i < 6; i++) this.spawn({ x: x + (Math.random() - 0.5) * 24, y: y + (Math.random() - 0.5) * 14, z: 14, vx: 6 + (Math.random() - 0.5) * 16, vz: 34 + Math.random() * 26, g: -8, max: 1 + Math.random() * 0.6, frame: "smoke", rot: i, vr: 0.4, scale: 0.4 + Math.random() * 0.3, grow: 1.6 });
    this.sparks(x, y, 5, 70);
  }

  craftFail(skill: string, text: string): void {
    const p = this.station(skill);
    this.float(text, p.x, p.y - 20, "#ff9a8a", 14);
  }

  private arenaSpots(): { px: number; py: number; ex: number; ey: number } {
    const a = this.station("combat");
    return { px: a.x - 55, py: a.y + 10, ex: a.x + 50, ey: a.y + 10 };
  }

  strike(s: GameState, damage: number, counter = false): void {
    this.lunge.player = 1;
    this.foe?.hit(counter ? 1.6 : 0.6);
    if (counter) {
      const { ex: cx, ey: cy } = this.arenaSpots();
      this.rings.push({ x: cx, y: cy, life: 0, max: 0.6, color: "#9be3ff", radius: 70 });
      this.float("Counter!", cx, cy - 60, "#9be3ff", 18, 1.2);
    }
    // a tap is its own blow, so the bar can catch up straight away
    this.hp.sync = true;
    const { ex, ey } = this.arenaSpots();
    if (s.settings.particles) this.landPlayerHit(s, null, ex - 14, ey, false);
    if (s.settings.floatingText) this.float(`-${fmt(damage, s.settings.notation)}`, ex, ey - 26, "#ffffff", 18, 0.9);
  }

  kill(_s: GameState): void {
    this.hp.pendingKill = true;
  }

  drop(s: GameState, text: string, tier?: "epic" | "legendary"): void {
    const { ex, ey } = this.arenaSpots();
    const color = tier === "legendary" ? "#ffb54a" : tier === "epic" ? "#c98bff" : "#ffd24a";
    // the better the find, the bigger the fuss
    const big = tier === "legendary" ? 2.2 : tier === "epic" ? 1.5 : 1;
    this.rings.push({ x: ex, y: ey, life: 0, max: 0.8 * big, color, radius: 70 * big });
    if (tier) this.rings.push({ x: ex, y: ey, life: -0.2, max: 0.8 * big, color: "#ffe9c4", radius: 50 * big });
    if (s.settings.particles) this.motes(ex, ey, Math.round(12 * big * big), 34 * big);
    this.float(text, ex, ey - 40, color, Math.round(20 * Math.sqrt(big)), 2 * big);
  }

  /**
   * Gold taken in: coins at whoever paid, with the amount `dx, dy` from them.
   * A sale with no place on the map shows mid-screen.
   */
  sold(s: GameState, gold: Decimal, at?: { x: number; y: number }, dx = 0, dy = 0): void {
    const from = at ?? this.toWorld(this.W * 0.5, this.H * 0.2);
    if (at) this.rings.push({ x: at.x, y: at.y, life: 0, max: 0.8, color: "#ffe08a", radius: 50 });
    if (s.settings.particles) this.burst(from.x, from.y, "coin", 16, 200, 300, 1.2, 1.3);
    if (!s.settings.floatingText) return;
    let x = from.x + dx;
    let y = from.y + dy;
    if (at) {
      // whoever paid may be off screen or under the panel: hold the amount at the edge nearest them
      const lo = this.toWorld(70, 70);
      const hi = this.toWorld(this.W - this.inset.right - 70, this.H - this.inset.bottom - 30);
      x = clamp(x, lo.x, hi.x);
      y = clamp(y, lo.y, hi.y);
      // two handed over one after another read one above the other, not on top
      while (this.floaters.some((f) => f.text.endsWith(" gold") && Math.abs(f.x - x) < 90 && Math.abs(f.y - y) < 22)) y -= 24;
    }
    this.float(`+${fmt(gold, s.settings.notation)} gold`, x, y, "#ffd24a", 20);
  }

  soldToTrader(s: GameState, gold: Decimal): void {
    const cart = Scene.eventSpot("trader");
    this.sold(s, gold, { x: cart.x + 14, y: cart.y + 30 }, 0, -34);
  }

  soldToVisitor(s: GameState, gold: Decimal, id: number): void {
    const i = this.stood.get(id) ?? 0;
    this.sold(s, gold, Scene.visitorSpot(i), 0, -34);
  }

  /** A patron has no figure on the map: they're paid up at the next place round the fire. */
  soldToPatron(s: GameState, gold: Decimal): void {
    this.sold(s, gold, Scene.visitorSpot(ORDERS.maxOpen), 0, -34);
  }

  /** Embers lifting off the ground all round, swaying as they climb. */
  private motes(x: number, y: number, n: number, r: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * r;
      this.spawn({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * 0.8, z: Math.random() * 6, vx: Math.cos(a) * 14, vy: Math.sin(a) * 10, vz: 30 + Math.random() * 90, g: -30, max: 0.9 + Math.random() * 0.9, frame: "spark", scale: 0.16 + Math.random() * 0.26 });
    }
  }

  levelUp(s: GameState, skill: string, label: string, color: string): void {
    const { x, y } = this.station(skill);
    this.rings.push({ x, y, life: 0, max: 0.9, color, radius: 220 });
    this.rings.push({ x, y, life: -0.15, max: 0.9, color: "#ffe9c4", radius: 150 });
    if (s.settings.particles) this.motes(x, y, 44, 110);
    this.floaters.push({ text: label, x, y: y - 30, vy: -30, life: 0, max: 2.2, color, size: 26 });
  }

  built(s: GameState, building: string, skill: string | undefined, label: string): void {
    const p = building === "watchtower" ? LOOKOUT : skill ? this.station(skill) : CAMPFIRE;
    this.rings.push({ x: p.x, y: p.y, life: 0, max: 1, color: "#ffe2b0", radius: 200 });
    if (s.settings.particles) {
      // the ground jumps as it goes up: dust rolls out from under the walls
      this.dustRing(p.x, p.y, 62, 74, 26, 1.1);
      this.burst(p.x, p.y, "chip_pine_logs", 14, 170, 230, 1, 0.9);
    }
    this.floaters.push({ text: label, x: p.x, y: p.y - 30, vy: -30, life: 0, max: 2.4, color: "#ffe2b0", size: 22 });
  }

  rekindled(s: GameState): void {
    const { x, y } = CAMPFIRE;
    this.camTarget = this.aim(x, y);
    for (let i = 0; i < 3; i++) this.rings.push({ x, y, life: -i * 0.2, max: 1.4, color: i ? "#ffd27a" : "#ff8a3a", radius: 420 + i * 120 });
    if (s.settings.particles)
      for (let i = 0; i < 90; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 80 + Math.random() * 320;
        this.spawn({ x, y, z: 10, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 200 + Math.random() * 200, g: 140, max: 1.6 + Math.random(), frame: "spark", scale: 0.25 + Math.random() * 0.45 });
      }
    this.floaters.push({ text: "Rekindled!", x, y: y - 40, vy: -25, life: 0, max: 2.8, color: "#ffd27a", size: 30 });
  }

  /** Debug: fill the view with particles to check frame rate. */
  stress(n: number): void {
    for (let i = 0; i < n; i++) {
      const p = this.toWorld(Math.random() * this.W, Math.random() * this.H);
      this.spawn({ x: p.x, y: p.y, z: 10, vx: (Math.random() - 0.5) * 120, vy: (Math.random() - 0.5) * 120, vz: 200 * Math.random(), g: 300, max: 3 + Math.random() * 2, frame: i % 2 ? "spark" : "coin", vr: 3, scale: 1.2 });
    }
  }

  particleCount(): number {
    return this.particles.length;
  }

  // ---------- frame ----------

  render(s: GameState, dt: number): void {
    const ctx = this.ctx;
    this.time += dt;
    this.frameNo++;
    this.frameTime += (clamp(dt, 0.004, 0.1) - this.frameTime) * 0.05;
    this.fireDt = dt;
    this.fpsFrames++;
    this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      this.fps = this.fpsFrames / this.fpsTime;
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }
    if (this.time - this.darkCheckedAt > 30 || this.darkCheckedAt < 0) {
      const d = clock.date();
      this.dark = darkness(d.getHours() + d.getMinutes() / 60);
      this.darkCheckedAt = this.time;
      // no fade on first load: start the fire already in the right state
      if (this.fireLit < 0) this.fireLit = this.dark > 0 ? 1 : 0;
    }
    for (const k of Object.keys(this.shake)) this.shake[k] = Math.max(0, this.shake[k] - dt * (skillById.get(k)?.station.kind === "tree" ? 1.7 : 4)); // a tree takes longer to settle
    this.lunge.player = Math.max(0, this.lunge.player - dt * 4);
    this.enemyPop = Math.min(1, this.enemyPop + dt * 3.2);
    this.follow(s, dt);
    this.fireBoost = 1 + Math.min(0.8, Math.log2(1 + s.prestige.embersEarned.toNumber()) * 0.06);

    const tier = TIERS[this.quality];
    this.layerBudget = tier.budget;
    // as often as the level asks for, but never so many on one frame that it runs late
    for (const kind of ["sway", "crew"] as const) {
      const room = kind === "sway" ? tier.budget : tier.budget + 1;
      this.beats[kind] = Math.max(1, Math.round(tier[kind] / this.frameTime), Math.ceil(this.moving[kind] / room));
      this.moving[kind] = 0;
    }
    const z = this.zoom;
    this.gpu.beginFrame(dt);
    this.gpu.setCamera(z, this.cam.x, this.cam.y, this.W, this.H);
    this.gpu.bloom = !this.lowFx;
    // Close up, what's away from the middle goes soft. It clears while the map is being dragged,
    // and from high up everything is about as far away, so there's next to none.
    this.dragged = Math.max(0, this.dragged - dt * 1.6);
    const near = 1 - clamp((Math.min(this.W, this.H) / z - 560) / 560, 0, 1);
    const depth = tier.depth ? near * (1 - Math.min(1, this.dragged)) : 0;
    this.gpu.depth += (depth - this.gpu.depth) * Math.min(1, dt * 7);
    const pad = 120;
    const view = {
      x0: this.cam.x - this.W / 2 / z - pad,
      y0: this.cam.y - this.H / 2 / z - pad,
      x1: this.cam.x + this.W / 2 / z + pad,
      y1: this.cam.y + this.H / 2 / z + pad,
    };
    const visible = (x: number, y: number, r = 0) => x + r > view.x0 && x - r < view.x1 && y + r > view.y0 && y - r < view.y1;

    // ground, the grass over unbuilt sites and the camp props only change as stations open
    const sites = skills.map((sk) => (skillUnlocked(s, sk.id) ? 1 : 0)).join("");
    const woods = `${sites}|${Object.keys(s.works).sort().join(",")}|${s.buildings.watchtower ? "lookout" : ""}`;
    const sun = this.sun();
    const nature = this.gpu.nature;
    if (nature) {
      nature.weather.set(this.time, this.sunlight(sun), [this.cam.x, this.cam.y, this.W / 2 / z, this.H / 2 / z], this.quality);
      nature.terrain.compose(this.gpu.renderer, woods, () => ({ open: this.openings(s), forest: this.standing(s) }));
      this.gpu.place(nature.terrain.mesh);
    }
    this.layer(
      "ground",
      GROUND.x0,
      GROUND.y0,
      GROUND.x1,
      GROUND.y1,
      "still",
      (p) => {
        if (!nature) for (const g of this.groundPatches(s)) p.ctx.drawImage(g.img, g.x, g.y, g.w, g.h);
        this.drawGround(p.ctx);
      },
      sites,
    );

    this.overlay = [];
    // shadows lie on the ground, under everything that throws them
    this.gpu.shadows = !this.lowFx;
    this.gpu.placeShadows(sun.dx, sun.dy, sun.a);
    this.layer("clutter", GROUND.x0, GROUND.y0, GROUND.x1, GROUND.y1, "still", (p) => drawClutter(p.ctx, GROUND, this.openings(s)), woods);

    this.stepNaps(s, dt);
    this.forgeShown = false;
    for (const sk of skills) {
      const st = sk.station;
      if (!visible(st.x, st.y, 260)) continue;
      // nothing shows for a station until its building is up
      if (skillUnlocked(s, sk.id)) this.drawStation(s, sk);
    }
    this.drawFire(ctx, CAMPFIRE.x, CAMPFIRE.y, false);
    this.drawPorters(s);
    this.drawShelf(s);
    this.drawVisitors(s);
    this.drawDog(s, dt);

    this.drawWorks(s, visible);
    this.drawSealDecor(s);

    // the forest stands over everything on the ground; trees go as sites and works clear them
    if (nature) {
      nature.forest.plant(textureOf(this.atlas.leaves).source, textureOf(this.atlas.form).source, woods, () => this.forest(s));
      this.gpu.place(nature.forest.mesh);
    } else this.layer("decor", GROUND.x0, GROUND.y0, GROUND.x1, GROUND.y1, "still", (p) => this.drawDecor(p.ctx, s), woods);

    this.drawSmoke(ctx, dt);

    for (const c of this.lowFx || nature ? [] : this.shadows) {
      c.x += c.v * dt;
      if (c.x > BOUNDS.x1 + 300) c.x = BOUNDS.x0 - 300;
      if (visible(c.x, c.y, 250)) this.atlas.draw(ctx, "cloudshadow", c.x, c.y, c.s * 1.6);
    }

    this.updateParticles(ctx, dt);

    if (this.dark > 0) {
      this.nightLights(s);
      // a soft warm haze over the brightest lights
      ctx.globalAlpha = 0.2;
      this.drawFire(ctx, CAMPFIRE.x, CAMPFIRE.y, true);
      ctx.globalAlpha = 1;
      this.nightGlows(ctx, s);
    }
    if (nature) {
      this.gpu.place(nature.air.tint);
      // after the night's light, glow and tint, which would bleach the flames
      this.gpu.place(nature.fire.mesh);
      if (this.forgeShown) this.gpu.place(nature.forge.mesh);
    }
    if (nature && !this.lowFx) {
      nature.air.life = s.settings.particles;
      this.gpu.place(nature.air.scene);
    }
    this.gpu.placeGlow();

    this.gpu.sharpFromHere();
    const held = this.overlay;
    this.overlay = null;
    for (const draw of held) draw();
    if (this.campEvent) this.drawCampEvent(ctx, s, dt);
    this.drawLabels(s);
    this.drawRings(ctx, dt);
    this.drawSleep(ctx, s);
    this.drawFloaters(ctx, dt);

    this.gpu.endFrame();
  }

  private stepNaps(s: GameState, dt: number): void {
    for (const sk of skills) {
      if (sk.kind !== "production") continue;
      if (!skillUnlocked(s, sk.id) || helperCount(s, sk.id) <= 0) {
        naps.delete(sk.id);
        continue;
      }
      const made = helperCrafts(s, sk.id);
      let n = naps.get(sk.id);
      if (!n) naps.set(sk.id, (n = newNap(this.time, made)));
      stepNap(n, this.time, dt, made);
    }
  }

  /** How far a crew has nodded off; drawing them fills in where they are. */
  private dozing(skill: string): Doze {
    return (this.dozers[skill] = { k: smooth(naps.get(skill)?.level ?? 0), time: this.time, at: [] });
  }

  /** A crew's pen: their own clock, which stops while they doze. */
  private crewPen(p: Pen, skill: string): Pen {
    const nap = this.dozing(skill);
    return { ...p, time: naps.get(skill)?.work ?? p.time, nap: nap.k > 0 ? nap : undefined };
  }

  /** "z z Z" drifting up off each sleeper now and then, no two in step. */
  private drawSleep(ctx: CanvasRenderingContext2D, s: GameState): void {
    if (!s.settings.floatingText) return;
    const k = 1 / Math.max(0.75, Math.min(1, this.zoom));
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(20,14,10,0.45)";
    ctx.fillStyle = "#e9e4d6";
    let n = 0;
    for (const [skill, d] of Object.entries(this.dozers)) {
      // not until they've settled
      const settled = clamp(((naps.get(skill)?.level ?? 0) - 0.6) / 0.4, 0, 1);
      for (const head of d.at) {
        n++;
        if (settled <= 0) continue;
        const period = 4.4 + (n % 4) * 0.55;
        const into = (this.time + n * 1.37) % period;
        for (let j = 0; j < 3; j++) {
          const u = (into - j * 0.4) / 1.6;
          if (u <= 0 || u >= 1) continue;
          // with less motion asked for, they only fade in and out where they are
          const rise = calm.matches ? 0.5 : u;
          ctx.globalAlpha = settled * Math.sin(u * Math.PI) * 0.92;
          ctx.font = `700 ${((9 + j * 2 + rise * 2.5) * k).toFixed(1)}px system-ui, sans-serif`;
          const x = head.x + 8 + j * 7 + rise * 5 + Math.sin(rise * 5 + j) * 1.2;
          const y = head.y - 10 - j * 7 - rise * 12;
          const z = j === 2 ? "Z" : "z";
          ctx.strokeText(z, x, y);
          ctx.fillText(z, x, y);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  /** The painted ground, grass over locked stations, then built ones' dirt back on top where a neighbour's grass overlaps. */
  private groundPatches(s: GameState): { img: HTMLCanvasElement; x: number; y: number; w: number; h: number }[] {
    const out: { img: HTMLCanvasElement; x: number; y: number; w: number; h: number }[] = [];
    if (this.ground) out.push({ img: this.ground, x: GROUND.x0, y: GROUND.y0, w: GROUND.x1 - GROUND.x0, h: GROUND.y1 - GROUND.y0 });
    const covers = skills.flatMap((sk) => {
      const c = this.covers.get(sk.id);
      return c ? [{ ...c, open: skillUnlocked(s, sk.id) }] : [];
    });
    if (covers.every((c) => c.open)) return out;
    for (const c of covers) if (!c.open) out.push(c);
    for (const c of covers) if (c.open) out.push({ ...c, img: c.dirt });
    return out;
  }

  /** Forest trees not yet cleared for a station or a great work. */
  private standing(s: GameState): Plant[] {
    const open = this.openings(s);
    return this.decor.filter((d) => !d.site?.some((id) => open.has(id)));
  }

  /** Everything built or cleared so far, as the map sees it. */
  private openings(s: GameState): Set<string> {
    const sites = skills.filter((sk) => skillUnlocked(s, sk.id)).map((sk) => sk.id);
    if (s.buildings.watchtower) sites.push("lookout");
    return openings(sites, Object.keys(s.works));
  }

  /** What stands, lit by how closely it's hemmed in: the forest's edge catches the sun, its middle doesn't. */
  private forest(s: GameState): Tree[] {
    const up = this.standing(s);
    const cell = 120;
    const near = new Map<string, number>();
    const at = (x: number, y: number) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
    for (const d of up) if (d.tall > 0.5) near.set(at(d.x, d.y), (near.get(at(d.x, d.y)) ?? 0) + d.sc * d.sc);
    return up.flatMap((d) => {
      const frame = this.atlas.tree(d.frame);
      if (!frame) return [];
      let hemmed = 0;
      for (const dx of [-cell, 0, cell]) for (const dy of [-cell, 0, cell]) hemmed += near.get(at(d.x + dx, d.y + dy)) ?? 0;
      const open = clamp(1.35 - hemmed / 4.2, 0, 1);
      return [{ x: d.x, y: d.y, frame, sc: d.sc, rot: d.rot, tone: [...d.tone, open] as [number, number, number, number] }];
    });
  }

  private asTree(name: string, x: number, y: number, sc: number, rot: number): Tree[] {
    const frame = this.atlas.tree(name);
    return frame ? [{ x, y, frame, sc, rot }] : [];
  }

  private drawDecor(ctx: CanvasRenderingContext2D, s: GameState): void {
    for (const d of this.standing(s)) {
      if (d.tall < 0.5) continue;
      this.atlas.draw(ctx, "softshadow", d.x + 14 * d.sc, d.y + 18 * d.sc, d.sc * 2.15);
      // painted already lit here, so they can't be turned far
      this.atlas.draw(ctx, d.frame.replace("wild_fir", "pine").replace("wild_oak", "oak"), d.x, d.y, d.sc, d.rot * 0.2);
    }
  }

  private drawGround(ctx: CanvasRenderingContext2D): void {
    // the tent sits in the gap between the arena and brewery paths, clear of every trail
    this.atlas.draw(ctx, "softshadow", CAMPFIRE.x + 78, CAMPFIRE.y - 116, 0.95);
    this.atlas.draw(ctx, "tent", CAMPFIRE.x + 68, CAMPFIRE.y - 128, 1.1);
    this.atlas.draw(ctx, "softshadow", CAMPFIRE.x - 100, CAMPFIRE.y + 42, 0.6);
    this.atlas.draw(ctx, "logpile", CAMPFIRE.x - 105, CAMPFIRE.y + 35, 1);
    this.atlas.draw(ctx, "firepit", CAMPFIRE.x, CAMPFIRE.y, 1);
  }

  /**
   * Where shadows fall, from the clock: west in the morning, short around noon, east by
   * evening. By night only a faint moon shadow is left.
   */
  private sun(): { dx: number; dy: number; a: number } {
    const d = clock.date();
    const f = clamp((d.getHours() + d.getMinutes() / 60 - 6) / 14, 0, 1);
    const long = Math.abs(f - 0.5) * 2;
    // shadows draw out as the sun gets low
    const out = 1 + skyAt(d.getHours() + d.getMinutes() / 60).low * 0.45;
    return { dx: (-10 + 36 * f) * out, dy: (12 + 9 * long) * out, a: 0.36 * (1 - (this.dark / 0.55) * 0.6) };
  }

  /** The same sun for the shaders: which way it shines, how low it is and its colour. */
  private sunlight(sun: { dx: number; dy: number }): SunLight {
    const d = clock.date();
    const h = d.getHours() + d.getMinutes() / 60;
    const len = Math.hypot(sun.dx, sun.dy);
    const sky = skyAt(h);
    return {
      x: sun.dx / len,
      y: sun.dy / len,
      long: len / 42 + sky.low * 0.5,
      day: 1 - this.dark / 0.55,
      low: sky.low,
      color: sky.sun,
      shade: sky.shade,
      sunny: sky.sunny,
      mist: sky.mist,
    };
  }

  /**
   * Night: every light goes into a light map that's multiplied over the camp, so the ground
   * and buildings round a fire are really lit rather than just washed over.
   */
  private nightLights(s: GameState): void {
    const d = this.dark / 0.55;
    this.gpu.placeLightMap(gloom(d));
    const flick = 1 + Math.sin(this.time * 11) * 0.05 + Math.sin(this.time * 17.3) * 0.04;
    // lights sit at a spot on the ground and a height above it; the height sets how long the shadows run
    const L = (x: number, y: number, r: number, color: number, a: number, o: LightOpts = {}) => this.gpu.light(x, y, r, color, a * d, o);
    this.gpu.lightSteps = this.lowFx ? 0 : this.quality >= 2 ? 24 : 16;
    this.placeOccluders(s);
    if (this.fireLit > 0) {
      // the camp brightens and dims with the flames themselves
      const burn = 0.7 + 0.3 * (this.gpu.nature?.fire.strength ?? flick);
      L(CAMPFIRE.x, CAMPFIRE.y, 350 * this.fireBoost * burn, 0xff9f58, this.fireLit * 0.66 * burn, { h: 26, skip: 16 });
      L(CAMPFIRE.x, CAMPFIRE.y, 110 * burn, 0xffa058, this.fireLit * 0.1, { h: 26, skip: 16 });
    }
    for (const sk of skills) {
      if (!skillUnlocked(s, sk.id)) continue;
      const { x, y, kind } = sk.station;
      if (kind === "forge") {
        const burn = this.forgeBurn ?? flick;
        L(x - 40, y, 210 * burn, 0xff9a50, Math.min(1, burn), { h: 30 });
      }
      else if (kind === "hearth") L(x, y, 150 * flick, 0xffaa60, 0.85, { h: 26 });
      else if (kind === "cauldron") L(x, y, 140 * flick, 0xffb070, 0.75, { h: 24 });
    }
    for (const w of WORKS) {
      const l = workLight(w.id, w.x, w.y, s.works[w.id]?.stage ?? 0);
      if (!l) continue;
      L(l.x, l.y + l.h, 230 * l.sc, 0xffe2a0, 1, { h: Math.max(16, l.h), skip: l.skip });
      // the lighthouse lens turns, sweeping one beam out across the camp
      if (w.id === "lighthouse") {
        const beam = { h: l.h, skip: l.skip, beam: { angle: this.time * 0.55, spread: 0.13, land: 300 }, haze: 0.3, hazeAt: { x: l.x, y: l.y } };
        L(l.x, l.y + l.h, 1150, 0xfff0c8, 1.1, beam);
      }
    }
    const lamp = lookoutLamp(s, LOOKOUT.x, LOOKOUT.y);
    if (lamp) L(lamp.x, lamp.y + lamp.h, 130 * flick, 0xffc878, 0.85, { h: lamp.h, skip: 24 });
    if (sealLevel(s, "lanterns") > 0) for (const p of this.lanternSpots(s)) L(p.x + 8, p.y, 95 * flick, 0xffc878, 0.9, { h: 28, skip: 6 });
    const spell = this.spellLight;
    if (spell) L(spell.x, spell.y, spell.r, spell.color, spell.a, { h: 14, skip: 20 });
    this.spellLight = null;
    if (sealLevel(s, "statue") > 0) L(STATUE.x + 12, STATUE.y, 80, 0xd8e8ff, 0.7, { h: 62, skip: 18 });
  }

  /** The height map lights trace through: forest, the big tree and rocks, the tent, and the works. */
  private placeOccluders(s: GameState): void {
    const open = skills.filter((sk) => skillUnlocked(s, sk.id)).map((sk) => sk.id);
    const stages = WORKS.map((w) => s.works[w.id]?.stage ?? 0);
    const statue = sealLevel(s, "statue") > 0;
    const post = s.buildings.watchtower ?? 0;
    const key = `${open.join(",")}|${stages.join(",")}|${statue}|${post}`;
    if (key === this.occluded) return;
    this.occluded = key;
    const list: Occluder[] = [];
    for (const d of this.standing(s)) {
      if (d.tall < 0.5) continue;
      list.push({ x: d.x, y: d.y, rx: 82 * d.sc, ry: 82 * d.sc, z: 64 + 70 * d.sc });
    }
    for (const sk of skills) {
      if (!open.includes(sk.id)) continue;
      const { x, y, kind } = sk.station;
      if (kind === "tree") list.push({ x, y, rx: TREE_R * 0.85, ry: TREE_R * 0.85, z: 130 });
      else if (kind === "rock") list.push({ x, y, rx: ROCK_R * 0.8, ry: ROCK_R * 0.7, z: 46 });
    }
    list.push({ x: CAMPFIRE.x + 68, y: CAMPFIRE.y - 122, rx: 40, ry: 30, z: 40 });
    if (post) list.push({ x: LOOKOUT.x, y: LOOKOUT.y - 4, rx: 14, ry: 9, z: 30 + post * 4 });
    if (statue) list.push({ x: STATUE.x + 12, y: STATUE.y - 4, rx: 14, ry: 10, z: 60 });
    WORKS.forEach((w, i) => {
      const st = stages[i];
      if (st < 2) return;
      if (w.id === "lighthouse") list.push({ x: w.x, y: w.y - 6, rx: 26, ry: 22, z: st >= 3 ? 150 : 124 });
      else if (w.id === "watchtower") list.push({ x: w.x, y: w.y - 6, rx: 30, ry: 24, z: 100 });
      else if (w.id === "greenhouse") list.push({ x: w.x, y: w.y, rx: 82, ry: 46, z: 26, box: true });
      else if (w.id === "hall") list.push({ x: w.x, y: w.y, rx: 96, ry: 48, z: 70, box: true });
    });
    this.gpu.occluders(GROUND.x0, GROUND.y0, GROUND.x1, GROUND.y1, list, key);
  }

  private occluded = "";

  /** Halos on the lamps themselves, so each one reads as lit even inside the campfire's light. */
  private nightGlows(ctx: CanvasRenderingContext2D, s: GameState): void {
    ctx.globalAlpha = 0.7 * Math.min(1, this.dark / 0.55);
    const forge = skills.find((k) => k.station.kind === "forge");
    if (forge && skillUnlocked(s, forge.id)) this.glow(ctx, forge.station.x - 40, forge.station.y, 1.2, this.forgeBurn);
    for (const w of WORKS) {
      const l = workLight(w.id, w.x, w.y, s.works[w.id]?.stage ?? 0);
      if (l) this.glow(ctx, l.x, l.y, l.sc);
    }
    const lamp = lookoutLamp(s, LOOKOUT.x, LOOKOUT.y);
    if (lamp) this.glow(ctx, lamp.x, lamp.y, 0.4);
    if (sealLevel(s, "lanterns") > 0) for (const p of this.lanternSpots(s)) this.glow(ctx, p.x + 8, p.y - 25, 0.35);
    if (sealLevel(s, "statue") > 0) this.glow(ctx, STATUE.x + 12, STATUE.y - 59, 0.3);
    ctx.globalAlpha = 1;
  }

  private glow(ctx: CanvasRenderingContext2D, x: number, y: number, sc: number, flicker = 1 + Math.sin(this.time * 11) * 0.06 + Math.sin(this.time * 17.3) * 0.04): void {
    ctx.globalCompositeOperation = "lighter";
    this.atlas.draw(ctx, "glow", x, y, sc * flicker);
    ctx.globalCompositeOperation = "source-over";
  }

  private drawFire(ctx: CanvasRenderingContext2D, x: number, y: number, glowOnly: boolean): void {
    const t = this.time;
    if (glowOnly) {
      if (this.fireLit > 0) {
        ctx.globalAlpha = this.fireLit * 0.5;
        this.glow(ctx, x, y, (1.5 + this.dark) * this.fireBoost);
        ctx.globalAlpha = 1;
      }
      return;
    }
    // it never goes out: low by day, built up from dusk to dawn
    const hearth = this.gpu.nature?.fire;
    this.fireLit = clamp(this.fireLit + (this.dark > 0 ? 1 : -1) * Math.min(0.05, this.fireDt) * 0.4, 0, 1);
    const lit = this.fireLit;
    if (hearth) {
      hearth.burn(0.62 + 0.38 * lit, Math.sqrt(this.fireBoost) * (0.8 + 0.2 * lit), Math.min(0.1, this.fireDt));
    }
    if (lit < 1 && !hearth) {
      // by day it's banked: grey ash over the coals and a thin curl of smoke
      const ash = ctx.createRadialGradient(x, y, 0, x, y, 13);
      ash.addColorStop(0, `rgba(120,114,106,${0.85 * (1 - lit)})`);
      ash.addColorStop(0.7, `rgba(96,90,84,${0.6 * (1 - lit)})`);
      ash.addColorStop(1, "rgba(80,76,70,0)");
      ctx.fillStyle = ash;
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.fill();
    }
    if (lit <= 0) {
      if (t - this.smokeAt >= 0.6) {
        this.smokeAt = t;
        this.smoke.push({ x: x + 5 + (Math.random() - 0.5) * 6, y: y - 18, life: 0, thin: true });
        if (this.smoke.length > 14) this.smoke.shift();
      }
      return;
    }
    const boost = this.fireBoost * (0.3 + 0.7 * lit);
    if (!hearth) {
      ctx.globalAlpha = 0.3 * lit;
      this.glow(ctx, x, y + 4, 0.6 * boost);
      ctx.globalAlpha = 1;
    }
    // tongues of flame: outer ones first, so the hot middle sits on top
    const lean = Math.sin(t * 0.7) * 0.15 - 0.2;
    for (let i = hearth ? -1 : 6; i >= 0; i--) {
      const ph = i * 1.7;
      const flick = 0.6 + 0.4 * Math.abs(Math.sin(t * (6 + i * 0.9) + ph)) * (0.85 + 0.15 * Math.sin(t * 13.1 + ph));
      const ox = i ? Math.cos(ph * 2.3) * 7 : 0;
      const oy = i ? Math.sin(ph * 2.3) * 6 : 0;
      const sc = (i === 0 ? 0.95 : 0.6) * flick * boost;
      this.atlas.draw(ctx, "flame", x + ox, y + oy - 8 * sc, sc, lean + Math.sin(t * 3 + ph) * 0.12, (i ? 0.8 : 0.95) * lit);
    }
    // smoke drifting off on the breeze, and the odd spark
    if (t - this.smokeAt >= 0.35) {
      this.smokeAt = t;
      this.smoke.push({ x: x + (Math.random() - 0.5) * 6, y: y - (hearth ? 38 * boost : 10), life: 0 });
      if (this.smoke.length > 14) this.smoke.shift();
      if (Math.random() < 0.5 * lit) {
        this.spawn({ x: x + (Math.random() - 0.5) * 10, y, z: 14, vx: (Math.random() - 0.7) * 20, vy: -12 - Math.random() * 14, vz: 70 + Math.random() * 60, g: 30, max: 1 + Math.random(), frame: "spark", scale: 0.2 + Math.random() * 0.15 });
      }
    }
  }

  private smoke: { x: number; y: number; life: number; thin?: boolean }[] = [];
  private fireLit = -1;
  private fireDt = 0;
  private smokeAt = 0;

  private drawSmoke(ctx: CanvasRenderingContext2D, dt: number): void {
    if (this.lowFx) return;
    for (const p of this.smoke) {
      p.life += dt;
      p.x -= 9 * dt;
      p.y -= 16 * dt;
      const k = p.life / 4.5;
      if (k >= 1) continue;
      const sc = p.thin ? 0.35 + k * 1.2 : 0.8 + k * 2.2;
      this.atlas.draw(ctx, "smoke", p.x, p.y, sc, 0, (1 - k) * Math.min(1, p.life * 2) * (p.thin ? 0.16 : 0.28));
    }
    this.smoke = this.smoke.filter((p) => p.life < 4.5);
  }

  private drawStation(s: GameState, sk: SkillDef): void {
    const { x, y } = sk.station;
    const id = sk.id;
    switch (sk.station.kind) {
      case "tree": {
        const bark = itemById.get(currentNode(s, id)?.item ?? "")?.color ?? "#7a5230";
        this.layer(`${id}:pile`, x + 122 - 70, y + 66 - 70, x + 122 + 70, y + 66 + 70, "still", (p) => drawWoodpile(p, s, x + 122, y + 66, bark));
        return this.drawTree(s, sk);
      }
      case "rock": {
        const stage = upgradeStage(s, ["sturdy_pick", "miner"]);
        const ore = currentNode(s, id)?.color ?? "#c8794a";
        const metal = tierColor(s, id);
        this.layer(`${id}:cart`, x - 122 - 50, y - 6 - 90, x - 122 + 50, y - 6 + 90, stage >= 2 ? "sway" : "still", (p) => drawMineCart(p, stage, x - 122, y - 6, ore, metal));
        return this.drawRock(s, sk);
      }
      case "pond": {
        const fish = currentNode(s, id)?.color ?? "#d9a441";
        this.layer(`${id}:rack`, x + 118 - 70, y - POND_RY - 8 - 70, x + 118 + 70, y - POND_RY - 8 + 40, "sway", (p) => drawFishRack(p, s, x + 118, y - POND_RY - 8, fish));
        return this.drawPond(s, sk);
      }
      case "bench": {
        const r = currentRecipe(s, id);
        const wood = itemById.get(r ? Object.keys(r.inputs)[0] : "")?.color ?? "#c9a26e";
        const metal = toolColor(s, id, "#9aa0a6");
        const rx = x - BENCH_W / 2 - 46;
        const px = x + BENCH_W / 2 + 46;
        this.layer(`${id}:rack`, rx - 40, y - 14 - 60, rx + 40, y - 14 + 80, "still", (p) => drawToolRack(p, s, rx, y - 14, metal));
        this.layer(`${id}:planks`, px - 45, y - 60, px + 45, y + 60, "still", (p) => drawPlankStack(p, s, px, y, wood));
        return this.drawBench(s, sk);
      }
      case "forge": {
        const metal = toolColor(s, id, "#ff9a40");
        this.layer(`${id}:crucibles`, x - 70 - 25, y + 50 - 25, x - 70 + 70, y + 50 + 25, "sway", (p) => drawCrucibles(p, s, x - 70, y + 50, metal));
        this.drawForge(s, sk);
        return this.gpu.castLive(() => drawChimney(this.pen, s, x - 84, y - 34, this.lowFx));
      }
      case "arena": {
        this.drawArena(s, sk, computeMods(s));
        const stage = upgradeStage(s, ["sparring"]);
        const R = ARENA_R + 80;
        this.layer(`${id}:rim`, x - R, y - R, x + R, y + R, "sway", (p) => {
          drawDummies(p, stage, x, y, ARENA_R);
          drawBanners(p, s, x, y, ARENA_R + 8, "#b0452f");
        });
        const at = LOOKOUT;
        const n = s.buildings.watchtower ?? 0;
        if (n) this.layer(`${id}:post`, at.x - 40, at.y - 130, at.x + 40, at.y + 20, "still", (p) => drawLookout(p, s, at.x, at.y), String(n));
        if (n >= 10) this.layer(`${id}:pennant`, at.x - 10, at.y - 135, at.x + 30, at.y - 90, "sway", (p) => drawLookoutFlag(p, s, at.x, at.y, "#b0452f"));
        return;
      }
      case "field":
        return this.drawFarm(s, sk);
      case "meadow":
        return this.drawHerbs(s, sk);
      case "hearth":
        return this.drawKitchen(s, sk);
      case "cauldron":
        return this.drawBrewery(s, sk);
    }
  }

  private get pen(): Pen {
    return { ctx: this.ctx, atlas: this.atlas, time: this.time };
  }

  private drawFarm(s: GameState, sk: SkillDef): void {
    const { x, y } = sk.station;
    const plots = s.farm.plots;
    // beds and fence only change as crops grow, so they rebuild on that
    const beds = plots.map((p) => `${p.crop}${p.grown >= 1 ? "!" : Math.floor(p.grown * 32)}`).join(",");
    this.layer(`${sk.id}:field`, x - FIELD.w - 20, y - 150, x + FIELD.w + 20, y + 150, "still", (p) => drawFieldBase(p, x, y, plots), beds);
    this.layer(`${sk.id}:crops`, x - FIELD.w, y - 140, x + FIELD.w, y + 140, "sway", (p) => drawCrops(p, x, y, plots));
    const hands = Math.min(helperCount(s, sk.id), MAX_VISIBLE_HELPERS);
    const hoe = toolColor(s, sk.id, "#9aa0a6");
    this.layer(`${sk.id}:crew`, x - FIELD.w - 40, y - 160, x + FIELD.w + 40, y + 160, "crew", (p) => drawFarmhands(p, x, y, s.farm.plots, hands, hoe));
  }

  private drawHerbs(s: GameState, sk: SkillDef): void {
    const { x, y } = sk.station;
    const node = currentNode(s, sk.id);
    const herb = itemById.get(node?.item ?? "")?.color ?? node?.color ?? "#5fd08a";
    const lvl = s.skills[sk.id]?.level ?? 1;
    this.layer(`${sk.id}:meadow`, x - MEADOW.w - 50, y - MEADOW.h - 50, x + MEADOW.w + 50, y + MEADOW.h + 50, "sway", (p) => drawMeadow(p, x, y, herb, lvl));
    const pickers = Math.min(helperCount(s, sk.id), MAX_VISIBLE_HELPERS);
    const shears = toolColor(s, sk.id, "#c8ccd0");
    this.layer(`${sk.id}:crew`, x - MEADOW.w - 60, y - MEADOW.h - 60, x + MEADOW.w + 60, y + MEADOW.h + 60, "crew", (p) => drawHerbalists(p, x, y, pickers, shears, herb));
  }

  private drawKitchen(s: GameState, sk: SkillDef): void {
    const { x, y } = sk.station;
    const r = currentRecipe(s, sk.id);
    const veg = Object.keys(r?.inputs ?? {}).map((id) => itemById.get(id)?.color ?? "#e08a3a");
    const dish = itemById.get(r?.output.item ?? "")?.color ?? "#c9773a";
    const big = (s.skills[sk.id]?.level ?? 1) >= 10;
    this.layer(`${sk.id}:hearth`, x - HEARTH.w - 70, y - HEARTH.h - 70, x + HEARTH.w + 70, y + HEARTH.h + 70, "sway", (p) => drawHearth(p, x, y, dish, big, veg, naps.get(sk.id)?.work));
    const cooks = Math.min(helperCount(s, sk.id), MAX_VISIBLE_HELPERS);
    const knife = toolColor(s, sk.id, "#d0d4d8");
    this.layer(`${sk.id}:crew`, x - HEARTH.w - 80, y - HEARTH.h - 80, x + HEARTH.w + 80, y + HEARTH.h + 80, "crew", (p) => drawCooks(this.crewPen(p, sk.id), x, y, cooks, knife, veg, big));
  }

  private drawBrewery(s: GameState, sk: SkillDef): void {
    const { x, y } = sk.station;
    const r = currentRecipe(s, sk.id);
    const brew = itemById.get(r?.output.item ?? "")?.color ?? "#6fe0a0";
    const herb = itemById.get(Object.keys(r?.inputs ?? {})[0] ?? "")?.color ?? "#6dbb4a";
    const jars = 2 + Math.floor((s.skills[sk.id]?.level ?? 1) / 10);
    this.layer(`${sk.id}:cauldron`, x - CAULDRON.w - 70, y - CAULDRON.h - 70, x + CAULDRON.w + 70, y + CAULDRON.h + 70, "sway", (p) => drawCauldron(p, x, y, brew, jars, herb));
    const brewers = Math.min(helperCount(s, sk.id), MAX_VISIBLE_HELPERS);
    this.layer(`${sk.id}:crew`, x - CAULDRON.w - 80, y - CAULDRON.h - 80, x + CAULDRON.w + 80, y + CAULDRON.h + 80, "crew", (p) => drawBrewers(this.crewPen(p, sk.id), x, y, brewers, "#8a5f38", brew, herb));
  }

  private drawTree(s: GameState, sk: SkillDef): void {
    const ctx = this.ctx;
    const { x, y } = sk.station;
    const node = currentNode(s, sk.id);
    const sh = this.shake[sk.id] ?? 0;
    const sc = (TREE_R * 2) / (200 * 0.92);
    // the blow knocks the crown over, and it swings back and settles
    const jitter = Math.sin((1 - sh) * 15) * sh * sh * 7;
    const canopy = `canopy_${node?.id ?? "pine"}`;
    // under the crown, so the boughs hang over them
    const R = TREE_R + 80;
    this.layer(`${sk.id}:crew`, x - R, y - R, x + R, y + R, "crew", () => this.woodcutters(s, sk, node?.id ?? "pine", `chip_${node?.item}`, sc));
    const crown = this.gpu.nature?.crown;
    if (crown) {
      crown.plant(textureOf(this.atlas.leaves).source, textureOf(this.atlas.form).source, canopy, () => this.asTree(canopy, x, y, sc, 0));
      crown.nudge(jitter, jitter * -0.3, sh * sh * 0.03);
      this.gpu.place(crown.mesh);
    } else {
      this.atlas.draw(ctx, "softshadow", x + TREE_R * 0.16, y + TREE_R * 0.2, (TREE_R * 2.3) / 100);
      this.atlas.draw(ctx, canopy, x + jitter, y, sc * (1 + sh * 0.05));
    }
  }

  /** Woodcutters round the tree, standing under the edge of the crown and swinging in at the trunk. */
  private woodcutters(s: GameState, sk: SkillDef, nodeId: string, chip: string, canopyScale: number): void {
    const ctx = this.ctx;
    const axe = toolFrame(s, sk.id, "axe");
    const { x: cx, y: cy } = sk.station;
    const n = helperCount(s, sk.id);
    const shown = Math.min(n, MAX_VISIBLE_HELPERS);
    const last = (this.lastSwing[sk.id] ??= []);
    for (let i = 0; i < shown; i++) {
      const at = Math.PI / 2 + RING_SPOTS[i];
      const w = shift(this.time, i, 1.9);
      const u = w.u;
      const R = (this.atlas.edge(`canopy_${nodeId}`, at) ?? TREE_R * 0.8) * canopyScale - 4;
      const tipX = cx + Math.cos(at) * R;
      const tipY = cy + Math.sin(at) * R;
      swingIn(ctx, this.atlas, "worker", "axe", w, { x: tipX, y: tipY }, at + Math.PI, AXE_HEAD, () => this.atlas.draw(ctx, axe, 0, 0, 1.1));
      const prev = last[i] ?? u;
      if (prev < STRIKE_AT && u >= STRIKE_AT && s.settings.particles && this.particles.length < MAX_PARTICLES - 50) {
        for (let c = 0; c < 3; c++) {
          const a = at + (Math.random() - 0.5) * 1.6;
          const v = 40 + Math.random() * 50;
          this.spawn({ x: tipX, y: tipY, z: 8, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 100 + Math.random() * 60, max: 0.8, frame: chip, vr: (Math.random() - 0.5) * 12, scale: 1 });
        }
        // the odd leaf shaken loose from the crown
        if (Math.random() < 0.35) {
          const a = Math.random() * Math.PI * 2;
          const d = Math.random() * TREE_R * 0.7;
          this.spawn({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, z: 30, vx: (Math.random() - 0.5) * 30, vy: 10 + Math.random() * 15, g: 25, max: 2.2, frame: `leaf_${nodeId}`, vr: (Math.random() - 0.5) * 4, scale: 1.3 });
        }
      }
      last[i] = u;
    }
  }

  private drawRock(s: GameState, sk: SkillDef): void {
    const { x, y } = sk.station;
    const node = currentNode(s, sk.id);
    const sh = this.shake[sk.id] ?? 0;
    const rock = `rock_${node?.id ?? "copper"}`;
    const R = ROCK_R + 80;
    // only rebuilt while it's shaking from a hit
    this.layer(`${sk.id}:rock`, x - R, y - R, x + R, y + R, "still", ({ ctx }) => {
      this.atlas.draw(ctx, "softshadow", x + 12, y + 14, (ROCK_R * 2.3) / 100);
      const jitter = Math.sin(sh * 50) * sh * 3;
      this.atlas.draw(ctx, rock, x + jitter, y, ((ROCK_R * 2) / 180) * 1.1 * (1 + sh * 0.03));
    }, `${rock}${sh}`);
    this.layer(`${sk.id}:crew`, x - R, y - R, x + R, y + R, "crew", () => this.minerHelpers(s, sk, `rock_${node?.id ?? "copper"}`, ((ROCK_R * 2) / 180) * 1.1, `chip_${node?.item}`));
  }

  private fish: Fish[] = Array.from({ length: 4 }, (_, i) => {
    const r = rnd(500 + i);
    return {
      x: (r() - 0.5) * POND_RX,
      y: (r() - 0.5) * POND_RY,
      heading: r() * Math.PI * 2,
      speed: 10,
      goal: 12,
      turn: 0,
      timer: r() * 3,
      phase: r() * 6,
      depth: r(),
      depthGoal: r(),
      size: 0.8 + r() * 0.45,
    };
  });
  private fishAt = 0;

  /** Wander: cruise, idle or dart, curve about, and turn back before the shore. */
  private swim(f: Fish, dt: number): void {
    f.timer -= dt;
    if (f.timer <= 0) {
      const roll = Math.random();
      if (roll < 0.15) {
        // a quick dart, then it glides to a stop
        f.goal = 70 + Math.random() * 30;
        f.turn = (Math.random() - 0.5) * 1.5;
        f.timer = 0.35;
      } else if (roll < 0.45) {
        f.goal = 2 + Math.random() * 3;
        f.turn = (Math.random() - 0.5) * 0.4;
        f.timer = 1 + Math.random() * 2.5;
      } else {
        f.goal = 12 + Math.random() * 14;
        f.turn = (Math.random() - 0.5) * 1.4;
        f.timer = 1.5 + Math.random() * 3.5;
      }
      if (Math.random() < 0.3) f.depthGoal = Math.random();
    }
    // after a dart, ease back to cruising
    if (f.goal > 40 && f.timer <= 0.05) {
      f.goal = 14;
      f.timer = 1 + Math.random() * 2;
    }
    const ease = f.goal > f.speed ? 6 : 1.6; // quick to speed up, slow to glide down
    f.speed += (f.goal - f.speed) * (1 - Math.exp(-dt * ease));
    f.depth += (f.depthGoal - f.depth) * (1 - Math.exp(-dt * 0.5));
    // stay well inside the water (lily pads sit at 0.8 of the radius)
    const edge = (f.x / POND_RX) ** 2 + (f.y / POND_RY) ** 2;
    let turn = f.turn;
    if (edge > 0.42) {
      const home = Math.atan2(-f.y + Math.sin(f.phase * 0.1) * 20, -f.x);
      const diff = Math.atan2(Math.sin(home - f.heading), Math.cos(home - f.heading));
      turn = Math.sign(diff) * Math.min(3.2, 1.2 + (edge - 0.42) * 12);
      if (edge > 0.6) f.goal = Math.min(f.goal, 18);
    }
    f.heading += turn * dt * Math.min(1, 0.3 + f.speed / 20);
    f.x += Math.cos(f.heading) * f.speed * dt;
    f.y += Math.sin(f.heading) * f.speed * dt;
    // tail beats faster the harder it swims; a resting fish still fans slowly
    f.phase += dt * (3 + f.speed * 0.32);
  }

  /** A fish under the water: its picture cut across into slices that follow a bend down the body. */
  private drawFish(ctx: CanvasRenderingContext2D, x: number, y: number, f: Fish, color: string): void {
    const W = 30;
    const H = 14;
    const N = 11;
    const RES_F = 4;
    const img = propImage(`fish|${color}`, W, H, fishBody(color), { turns: true }, RES_F);
    const k = f.size;
    const len = W * k;
    const amp = len * (0.035 + Math.min(1, f.speed / 40) * 0.075);
    // the head hardly moves; the wave grows as it runs back to the tail
    const bend = (t: number) => Math.sin(f.phase - t * 3.4) * amp * (0.06 + t * t);
    const step = W / N;
    const body = () => {
      for (let i = 0; i < N; i++) {
        const t0 = i / N;
        const t1 = (i + 1) / N;
        const s0 = bend(t0);
        const tilt = Math.atan2(bend(t1) - s0, len / N);
        ctx.save();
        ctx.translate(-t0 * len, s0);
        ctx.rotate(Math.PI + -tilt);
        // a sliver of overlap, so no gaps open on the outside of the bend
        const w = Math.min(step + 0.08, W - i * step);
        ctx.drawImage(img, i * step * RES_F, 0, w * RES_F, H * RES_F, 0, (-H * k) / 2, w * k, H * k);
        ctx.restore();
      }
    };
    const deep = f.depth;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = `rgba(4,16,22,${0.3 - deep * 0.14})`;
    // the deeper it swims, the nearer the bottom its shadow is
    const drop = 3 + (1 - deep) * 5;
    ctx.beginPath();
    ctx.ellipse(-Math.cos(f.heading) * len * 0.45 + drop, -Math.sin(f.heading) * len * 0.45 + drop * 1.2, len * 0.42, 2.8 * k, f.heading, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(f.heading);
    // water between it and us
    ctx.globalAlpha = 0.86 - deep * 0.42;
    body();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /** Shore wobble at angle a: 1 is the plain ellipse. */
  private static shore(a: number): number {
    return 1 + Math.sin(a * 3 + 1.1) * 0.035 + Math.sin(a * 5 + 2.3) * 0.02 + Math.sin(a * 2 + 0.4) * 0.025;
  }

  private static pondPath(cx: number, cy: number, grow: number, extra = 0, seed = 0): Path2D {
    const p = new RecPath();
    const r = rnd(seed);
    const N = 72;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const k = Scene.shore(a) * grow + (extra ? Math.sin(a * 11 + seed) * extra + (r() - 0.5) * extra : 0);
      const px = cx + Math.cos(a) * POND_RX * k;
      const py = cy + Math.sin(a) * POND_RY * k;
      if (i === 0) p.moveTo(px, py);
      else p.lineTo(px, py);
    }
    p.closePath();
    return p;
  }

  private pondImg: HTMLCanvasElement | null = null;
  private static readonly POND_PAD = 60;

  /** Bank, shallows, deep water and shore stones, painted once. Ripples, fish and reeds go on top live. */
  private bakePond(): HTMLCanvasElement {
    const P = Scene.POND_PAD;
    const RESP = 2;
    const w = (POND_RX + P) * 2;
    const h = (POND_RY + P) * 2;
    const c = document.createElement("canvas");
    c.width = w * RESP;
    c.height = h * RESP;
    const g = bakeCtx(c);
    g.scale(RESP, RESP);
    const cx = w / 2;
    const cy = h / 2;
    const r = rnd(77);
    // The bank slopes down through dry earth and wet mud to the water, which goes from sandy
    // shallows to dark deeps. Worked out pixel by pixel, since every edge here is a soft one.
    const img = g.createImageData(c.width, c.height);
    const mix3 = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i] - v) * k);
    const step = (a: number, b: number, v: number) => {
      const k = clamp((v - a) / (b - a), 0, 1);
      return k * k * (3 - 2 * k);
    };
    // the shoreline, looked up by angle
    const shores = Float32Array.from({ length: 1024 }, (_, i) => Scene.shore((i / 1024) * Math.PI * 2));
    for (let py = 0; py < c.height; py++)
      for (let px = 0; px < c.width; px++) {
        const x = px / RESP - cx;
        const y = py / RESP - cy;
        const ex = x / POND_RX;
        const ey = y / POND_RY;
        const flat = Math.hypot(ex, ey);
        if (flat > 1.34) continue;
        const a = Math.atan2(ey, ex);
        const k = flat / shores[Math.floor(((a / (Math.PI * 2) + 1) % 1) * 1024)];
        const n = fbm(x * 0.055 + 40, y * 0.055 + 40);
        const fine = noise(x * 0.55 + 9, y * 0.55);
        const grit = noise(x * 1.9, y * 1.9 + 5);
        let col: number[];
        let alpha = 1;
        const edge = k + (fine - 0.5) * 0.012;
        if (edge < 1) {
          const deep = step(0, 0.42, 1 - k + (n - 0.5) * 0.12);
          col = mix3([104, 96, 66], [48, 74, 66], step(0, 0.35, deep));
          col = mix3(col, [21, 52, 60], step(0.25, 1, deep));
          // stones and weed on the bottom, lost as it deepens
          const bottom = (1 - deep) ** 2;
          const pebble = noise(x * 0.32 + 77, y * 0.32);
          const m = 1 + ((fine - 0.5) * 0.35 + (pebble > 0.62 ? 0.22 : pebble < 0.3 ? -0.2 : 0)) * bottom;
          col = col.map((v) => v * m);
          // the bank shades the water along the side the light comes from
          const shade = 1 - 0.45 * step(0.9, 1, k) * clamp(-(ex * 0.65 + ey * 0.76) * 1.6, 0, 1);
          col = col.map((v) => v * shade);
        } else {
          const out = k - 1;
          // mud is dark and slick at the waterline and dries out going up
          col = mix3([50, 40, 28], [112, 92, 66], step(0.005, 0.1, out + (n - 0.5) * 0.05));
          const slope = (ex * 0.65 + ey * 0.76) / Math.max(0.01, flat);
          const lit = 1 + slope * 0.24 * (1 - step(0.02, 0.13, out)) + (fine - 0.5) * 0.3 + (grit - 0.5) * 0.24;
          col = col.map((v) => v * lit);
          alpha = 1 - step(0.09, 0.19, out + (n - 0.5) * 0.13 + (fine - 0.5) * 0.05);
        }
        const i = (py * c.width + px) * 4;
        img.data[i] = col[0];
        img.data[i + 1] = col[1];
        img.data[i + 2] = col[2];
        img.data[i + 3] = alpha * 255;
      }
    g.putImageData(img, 0, 0);
    // grass leaning in over the top of the bank
    g.lineCap = "round";
    for (const [col, n, lw] of [["#38502a", 420, 1.1], ["#506c33", 380, 0.9], ["#738648", 170, 0.7]] as const) {
      g.strokeStyle = col;
      g.lineWidth = lw;
      g.beginPath();
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2;
        const k = Scene.shore(a) * (1.13 + r() * 0.08);
        const ex = cx + Math.cos(a) * POND_RX * k;
        const ey = cy + Math.sin(a) * POND_RY * k;
        const l = 3 + r() * 6;
        g.moveTo(ex, ey);
        g.quadraticCurveTo(ex - Math.cos(a) * l * 0.5, ey - Math.sin(a) * l * 0.5 - 2, ex - Math.cos(a) * l + (r() - 0.5) * 3, ey - Math.sin(a) * l - 1);
      }
      g.stroke();
    }
    // shore stones, some of them half in the water
    for (let i = 0; i < 22; i++) {
      const a = r() * Math.PI * 2;
      if (Math.abs(a - Math.PI * 1.5) < 0.35) continue; // keep the jetty's spot clear
      const k = Scene.shore(a) * (0.98 + r() * 0.13);
      const rad = 2 + Math.round(r() * r() * 7);
      prop(g, `shore|${i}`, rad * 3 + 4, rad * 3 + 4, cx + Math.cos(a) * POND_RX * k, cy + Math.sin(a) * POND_RY * k, shoreStone(rad, i));
    }
    return c;
  }

  /** Fish, glints and ripples, all kept inside the water. */
  private pondWater(x: number, y: number, fishColor: string): void {
    const ctx = this.ctx;
    const t = this.time;
    // everything under or on the surface stays inside the water
    ctx.save();
    ctx.clip(Scene.pondPath(x, y, 1));
    const dt = Math.min(0.1, Math.max(0, t - this.fishAt));
    this.fishAt = t;
    for (const f of this.fish) {
      this.swim(f, dt);
      this.drawFish(ctx, x + f.x, y + f.y, f, fishColor);
    }
    const day = 1 - this.dark * 0.75;
    // caustics: light through the ripples, two sheets drifting across each other
    if (!this.lowFx) {
      const img = (this.caustics ??= Scene.makeCaustics());
      ctx.globalCompositeOperation = "lighter";
      for (const [T, vx, vy, a] of [
        [170, 7, 3, 0.1 * day],
        [250, -5, 4, 0.07 * day],
      ]) {
        ctx.globalAlpha = a;
        const ox = (((t * vx) % T) + T) % T;
        const oy = (((t * vy) % T) + T) % T;
        for (let gx = x - POND_RX - T + ox; gx < x + POND_RX; gx += T)
          for (let gy = y - POND_RY - T + oy; gy < y + POND_RY; gy += T) ctx.drawImage(img, gx, gy, T, T);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
    // the breeze ruffles the surface in patches, and each ripple catches the sky
    const sheen = (this.sheen ??= Scene.makeSheen());
    ctx.globalCompositeOperation = "lighter";
    for (const [T, vx, vy, a] of this.lowFx ? [[230, 9, 4, 0.2]] : [[230, 9, 4, 0.2], [160, 14, -3, 0.13]]) {
      ctx.globalAlpha = a * day;
      const ox = (((t * vx) % T) + T) % T;
      const oy = (((t * vy) % T) + T) % T;
      for (let gx = x - POND_RX - T + ox; gx < x + POND_RX; gx += T)
        for (let gy = y - POND_RY - T + oy; gy < y + POND_RY; gy += T) ctx.drawImage(sheen, gx, gy, T, T);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    // rings spreading from where something touched the water
    ctx.strokeStyle = "rgba(205,225,230,0.22)";
    ctx.lineWidth = 0.9;
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.3 + i / 3) % 1;
      ctx.globalAlpha = (1 - k) * 0.9;
      ctx.beginPath();
      ctx.ellipse(x + 34 - i * 46, y - 4 + i * 22, 4 + k * 30, 2.6 + k * 19, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  private caustics: HTMLCanvasElement | null = null;
  private sheen: HTMLCanvasElement | null = null;

  /** Tileable cat's-paws: short bright ripples across the wind, in patches with calm between. */
  private static makeSheen(): HTMLCanvasElement {
    const N = 256;
    const c = document.createElement("canvas");
    c.width = c.height = N;
    const g = bakeCtx(c);
    const img = g.createImageData(N, N);
    const k = (Math.PI * 2) / N;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        // whole-number frequencies again, so it tiles
        const u = x * k;
        const v = y * k;
        const bend = Math.sin(u * 2 + v) * 1.4 + Math.sin(u * 5 - v * 2) * 0.7;
        const wave = Math.sin(v * 26 + bend * 2.2 + Math.sin(u * 7 + v * 3) * 1.6) * 0.6 + Math.sin(v * 17 - u * 4 + bend * 3) * 0.4;
        const patch = 0.5 + 0.28 * Math.sin(u + Math.sin(v * 2) * 1.2) + 0.28 * Math.sin(v * 2 - u + Math.sin(u * 3) * 0.8);
        const lit = Math.max(0, wave) ** 3 * clamp(patch * 1.5 - 0.45, 0, 1);
        const i = (y * N + x) * 4;
        img.data[i] = 206;
        img.data[i + 1] = 226;
        img.data[i + 2] = 236;
        img.data[i + 3] = Math.round(255 * lit);
      }
    g.putImageData(img, 0, 0);
    return c;
  }

  /** Tileable web of bright wavy lines, like sun through ripples on a pond floor. */
  private static makeCaustics(): HTMLCanvasElement {
    const N = 128;
    const c = document.createElement("canvas");
    c.width = c.height = N;
    const g = bakeCtx(c);
    const img = g.createImageData(N, N);
    const k = (Math.PI * 2) / N;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        // whole-number frequencies keep it seamless at the edges
        const u = x * k;
        const v = y * k;
        const s = Math.sin(u * 3 + Math.sin(v * 2) * 1.3) + Math.sin(v * 3 + Math.sin(u * 2) * 1.3) + Math.sin((u + v) * 2 + Math.sin(u - v) * 0.8);
        const line = Math.max(0, 1 - Math.abs(s) * 1.6);
        const i = (y * N + x) * 4;
        img.data[i] = 225;
        img.data[i + 1] = 245;
        img.data[i + 2] = 255;
        img.data[i + 3] = Math.round(255 * line * line * line);
      }
    g.putImageData(img, 0, 0);
    return c;
  }

  /** Lily pads, reeds and the jetty: the pond's still dressing, drawn over the fish. */
  private pondDressing(p: Pen, s: GameState, x: number, y: number): void {
    const ctx = p.ctx;
    const t = p.time;
    // lily pads float over the fish, nodding a little
    const r = rnd(9);
    for (let i = 0; i < 7; i++) {
      const a = r() * Math.PI * 2;
      const k = 0.62 + r() * 0.2;
      const lx = x + Math.cos(a) * POND_RX * k;
      const ly = y + Math.sin(a) * POND_RY * k;
      const rad = 6 + r() * 5;
      const turn = r() * 6;
      ctx.fillStyle = "rgba(6,20,22,0.34)";
      ctx.beginPath();
      ctx.arc(lx + 2.5, ly + 3.5, rad * 0.95, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(Math.sin(t * 0.6 + i) * 0.08);
      const size = Math.round(rad) * 2 + 10;
      prop(ctx, `lily|${i}`, size, size, 0, 0, lily(Math.round(rad), turn, i % 3 === 0), undefined, 4);
      ctx.restore();
    }
    // reeds and cattails in clumps along the edge, swaying in the breeze
    const clumps = [2.6, 0.5, 3.6, 5.7];
    ctx.lineCap = "round";
    for (let ci = 0; ci < clumps.length; ci++) {
      const a = clumps[ci];
      const k = Scene.shore(a) * 0.98;
      const bx = x + Math.cos(a) * POND_RX * k;
      const by = y + Math.sin(a) * POND_RY * k;
      // the whole clump leans together, near enough to each stem bending on its own
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(Math.sin(t * 1.3 + bx * 0.05) * 0.07);
      prop(ctx, `reeds|${ci}`, 60, 60, 0, -2, reeds(ci), undefined, 4);
      ctx.restore();
    }
    // the jetty's shadow lands on the water only, then the jetty
    ctx.save();
    ctx.clip(Scene.pondPath(x, y, 1));
    ctx.fillStyle = "rgba(10,30,40,0.22)";
    ctx.beginPath();
    ctx.roundRect(x - 20 - 22 + 6, y - POND_RY + 30 - 52 + 7, 44, 104, 6);
    ctx.fill();
    ctx.restore();
    this.atlas.draw(ctx, "dock", x - 20, y - POND_RY + 30, 1.2);
    // the dock reaches further out, and a boat turns up, as fishing is upgraded
    const stage = upgradeStage(s, ["fine_bait", "angler"]);
    const ext = dockExtension(stage);
    drawDockExtension(p, stage, x - 20, y - POND_RY + 84);
    if (stage >= 2) drawBoat(p, x + 24, y - POND_RY + 84 + ext * 0.4);
  }

  private drawPond(s: GameState, sk: SkillDef): void {
    const ctx = this.ctx;
    const { x, y } = sk.station;
    const node = currentNode(s, sk.id);
    this.pondImg ??= this.bakePond();
    const P = Scene.POND_PAD;
    ctx.drawImage(this.pondImg, x - POND_RX - P, y - POND_RY - P, (POND_RX + P) * 2, (POND_RY + P) * 2);
    const fishColor = node?.color ?? "#d9a441";
    const water = this.layer(`${sk.id}:water`, x - POND_RX, y - POND_RY, x + POND_RX, y + POND_RY, "crew", () => this.pondWater(x, y, fishColor));
    this.gpu.waterOn(water, !this.lowFx);
    const stage = upgradeStage(s, ["fine_bait", "angler"]);
    const ext = dockExtension(stage);
    this.layer(`${sk.id}:dress`, x - POND_RX - 50, y - POND_RY - 60, x + POND_RX + 50, y + POND_RY + 50, "sway", (p) => this.pondDressing(p, s, x, y));
    // anglers on the dock and shore, with lines and bobbers
    const n = Math.min(helperCount(s, sk.id), MAX_VISIBLE_HELPERS);
    // anglers stand on the bank, just outside the wobbly shore
    const bank = (a: number, k = 1.1) => [x + Math.cos(a) * POND_RX * Scene.shore(a) * k, y + Math.sin(a) * POND_RY * Scene.shore(a) * k];
    const spots: [number, number, number][] = [
      [x - 20, y - POND_RY + 72 + ext, Math.PI / 2],
      [...bank(Math.PI), 0] as [number, number, number],
      [...bank(0), Math.PI] as [number, number, number],
      [...bank(1.15), -Math.PI / 2 - 0.4] as [number, number, number],
      [...bank(2.05), -Math.PI / 2 + 0.4] as [number, number, number],
      [...bank(-1.0), Math.PI / 2 + 0.3] as [number, number, number],
    ];
    this.layer(`${sk.id}:crew`, x - POND_RX - 90, y - POND_RY - 90, x + POND_RX + 90, y + POND_RY + 90, "crew", () => {
      for (let i = 0; i < n; i++) {
        const [ax, ay, face] = spots[i];
        this.angler(s, i, ax, ay, face, currentNode(s, sk.id)?.id);
      }
    });
  }

  private angler(s: GameState, i: number, ax: number, ay: number, face: number, fishId: string | undefined): void {
    const { u, float, caught } = angling({ ctx: this.ctx, atlas: this.atlas, time: this.time, i, x: ax, y: ay, face, fish: fishId, reel: tierColor(s, "fishing") });
    const last = (this.lastSwing[`angler${i}`] ??= [u]);
    const crossed = (at: number) => last[0] < at && u >= at;
    const ripple = (radius: number) => this.rings.push({ x: float.x, y: float.y, life: 0, max: 0.8, color: "rgba(220,245,255,0.8)", radius, ripple: true });
    // the float lands, a fish takes it, and it comes up out of the water
    if (crossed(FISHING.lands)) ripple(14);
    if (crossed(FISHING.bite)) ripple(10);
    if (crossed(FISHING.strike) || (caught && crossed(FISHING.out))) {
      ripple(18);
      if (s.settings.particles && this.particles.length < MAX_PARTICLES - 50)
        for (let c = 0; c < 6; c++) this.spawn({ x: float.x, y: float.y, z: 1, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 45, vz: 70 + Math.random() * 60, max: 0.45, frame: "drop", scale: 0.5 + Math.random() * 0.4 });
    }
    last[0] = u;
  }

  private drawBench(s: GameState, sk: SkillDef): void {
    const { x, y } = sk.station;
    const k = 1 + (this.shake[sk.id] ?? 0) * 0.04;
    // the sprite carries its own shadow and shavings
    this.layer(`${sk.id}:bench`, x - BENCH_W, y - BENCH_H, x + BENCH_W, y + BENCH_H, "still", ({ ctx }) => this.atlas.draw(ctx, "bench", x, y, k), String(k));
    this.layer(`${sk.id}:crew`, x - BENCH_W / 2 - 90, y - BENCH_H / 2 - 90, x + BENCH_W / 2 + 90, y + BENCH_H / 2 + 90, "crew", () => this.benchHelpers(s, sk));
  }

  private drawForge(s: GameState, sk: SkillDef): void {
    const ctx = this.ctx;
    const { x, y } = sk.station;
    const k = 1 + (this.shake[sk.id] ?? 0) * 0.05;
    const made = currentRecipe(s, sk.id)?.output.item;
    this.layer(`${sk.id}:forge`, x - 130, y - 80, x + 130, y + 80, "still", (p) => {
      // hearth centre sits at x - 40; the bellows stick out to its left
      this.atlas.draw(p.ctx, "furnace", x - 50, y, 1);
      this.atlas.draw(p.ctx, "anvil", x + 44, y, k);
      this.atlas.draw(p.ctx, "bucket", x + 84, y - 30, 1);
      if (made) this.atlas.draw(p.ctx, `chip_${made}`, x + 38, y - 2, 2.2);
    }, `${made}${k}`);
    const t = this.time;
    // a pump on the bellows makes the coals flare
    const heat = 0.8 + Math.sin(t * 6) * 0.1 + Math.sin(t * 13) * 0.05 + this.bellowsPump * 0.25;
    const hearth = this.gpu.nature?.forge;
    if (hearth) {
      // the air reaches the coals quickly and they're slower to settle
      const dt = Math.min(0.1, this.fireDt);
      this.blast += (this.bellowsPump - this.blast) * (1 - Math.exp(-dt * (this.bellowsPump > this.blast ? 8 : 2.5)));
      hearth.burn(0.5 + 0.5 * this.blast, 0.85 + 0.4 * this.blast, dt);
      this.forgeShown = true;
    }
    ctx.globalAlpha = 0.5;
    this.glow(ctx, x - 40, y, 0.42 * (this.forgeBurn ?? heat), hearth ? 1 : undefined);
    ctx.globalAlpha = 1;
    // without the shader: low flames licking up from the coals
    for (let i = hearth ? 4 : 0; i < 4; i++) {
      const ph = i * 1.9;
      const f = 0.5 + 0.5 * Math.abs(Math.sin(t * (7 + i) + ph));
      this.atlas.draw(ctx, "flame", x - 40 + Math.cos(ph) * 7, y + Math.sin(ph) * 5 - 4, 0.45 * f * heat, -0.2 + Math.sin(t * 2 + ph) * 0.15, 0.85);
    }
    this.layer(`${sk.id}:crew`, x - 190, y - 140, x + 190, y + 140, "crew", () => {
      // only pushed while someone's on the bellows
      this.bellowsPump = 0;
      this.smithHelpers(s, sk);
    });
  }

  /** How strong the forge fire is this moment, about 1: its light and glow go by it. Unset without the shader. */
  private get forgeBurn(): number | undefined {
    const hearth = this.gpu.nature?.forge;
    return hearth && (0.7 + 0.3 * hearth.strength) * (1 + 0.12 * this.blast);
  }

  private drawArena(s: GameState, sk: SkillDef, mods: Mods): void {
    const ctx = this.ctx;
    const { x, y } = sk.station;
    // out after an elite: it takes the arena, on its home zone's ground
    const elite = s.hunts.hunting ? s.hunts.elite : null;
    const zone = elite ? zoneAt(elite.zone) : s.combat.zone ? zoneById(s.combat.zone) : undefined;
    const prog = () => (elite ? elite.done : s.combat.progress);
    const dt = Math.min(0.1, Math.max(0, this.time - this.arenaAt));
    this.arenaAt = this.time;
    const theme = zone ? themeFor(zone) : null;
    this.drawArenaFloor(ctx, theme ?? "yard", x, y, dt);
    this.drawScars(ctx);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      if (Math.abs(a - Math.PI / 2) < 0.25) continue; // gate facing camp
      this.atlas.draw(ctx, "stake", x + Math.cos(a) * ARENA_R, y + Math.sin(a) * ARENA_R * 0.9, 1.5);
    }
    const { px, py, ex, ey } = this.arenaSpots();
    // an elite fight ignores the zone's terrain
    const st = combatStats(s, mods, elite ? undefined : zone);
    let playerFrac = 1;
    // one exchange of blows: the fighter attacks in the first part, the enemy in the second
    const T = 2;
    const phase = (this.time % T) / T;
    const round = Math.floor(this.time / T);
    let fighting = false;
    let move: FighterMove | null = null;
    let u = 0;
    let lunge = 24;
    const foe = elite ? { name: elite.name, look: elite.look, boss: true } : zone ? currentFoe(s, zone) : null;
    if (zone && foe) {
      const odds = fightOdds(st, foeOf(s, zone));
      const status = elite ? "fighting" : combatStatus(s, mods);
      const p = prog();
      playerFrac = elite ? clamp(s.hunts.hp, 0.05, 1) : clamp(1 - (odds.damage * p) / st.maxHp, 0.05, 1);
      const fightId = elite ? `elite:${elite.name}` : zone.id;
      fighting = status === "fighting";
      // the bars only move when a blow lands, and a kill waits for the fighter's next hit
      const hp = this.hp;
      if (hp.zone !== fightId || !fighting) {
        // left the zone or stopped: no time for a death, just reset
        if (hp.pendingKill || hp.dying > 0) this.finishKill(false);
        hp.zone = fightId;
        hp.enemy = hp.shown = 1 - p;
        hp.player = playerFrac;
        hp.sync = false;
      } else if (hp.sync) {
        // a kill during a death waits its turn, or rapid taps would keep one foe dying forever
        if (hp.pendingKill && hp.dying <= 0) this.startDeath();
        else if (hp.dying <= 0) hp.enemy = 1 - p;
        hp.player = playerFrac;
        hp.sync = false;
      }
      // a foe only goes once its bar is empty and it has fallen
      if (hp.dying > 0) {
        // dust goes up as it hits the ground
        const down = Scene.DEATH_T - 0.26;
        if (hp.dying > down && hp.dying - dt <= down && s.settings.particles && this.dusty()) this.dustRing(ex, ey + 4, 18, 46, 12, 0.9);
        hp.dying -= dt;
        if (hp.dying <= 0) {
          this.finishKill(true);
          hp.enemy = hp.shown = 1 - prog();
        }
      }
      hp.shown += (hp.enemy - hp.shown) * Math.min(1, dt * 12);
      if (Math.abs(hp.enemy - hp.shown) < 0.002) hp.shown = hp.enemy;
      // what a blow just took stays pale for a moment, then drains
      hp.trail = Math.max(hp.shown, hp.trail - dt * 0.9);
      hp.hurt = Math.max(hp.player, hp.hurt - dt * 0.5);
      if (hp.shown > hp.trail - 0.001 || this.enemyPop < 1) hp.trail = hp.shown;
      if (!hp.pendingKill && hp.dying <= 0) {
        hp.name = foe.name;
        hp.look = foe.look;
        hp.boss = foe.boss;
      }
      const name = hp.name ?? foe.name;
      const lookName = hp.look ?? foe.look;
      const look = enemyLook(lookName);
      const boss = hp.boss;
      let size = look.size * 1.1 * (elite ? 1.75 : boss ? 1.5 : 1);
      // the longest elites are held to a size that leaves their breath somewhere to go
      if (elite && this.foe) size = Math.min(size, Math.max(look.size * 1.5, (ex - px + STEP_BACK - 34) / this.foe.front(1)));
      // fighter's swing
      if (fighting && phase < 0.42 && hp.dying <= 0) {
        move = FIGHTER_MOVES[round % FIGHTER_MOVES.length];
        u = phase / 0.42;
      }
      // the enemy's attack
      const v = phase >= 0.5 && phase < 0.92 ? (phase - 0.5) / 0.42 : -1;
      const dying = hp.dying > 0;
      // impacts, fired once as the phase passes them
      const was = this.arenaPhase;
      this.arenaPhase = phase;
      const passed = (at: number) => fighting && was < at && phase >= at;
      if (passed(0.42 * 0.5) && !dying) {
        this.landPlayerHit(s, move, ex + this.foeBack - 16 * size, ey);
        // the engine already counted the kill: this is the blow that finishes it
        if (hp.pendingKill) this.startDeath();
        else hp.enemy = 1 - prog();
      }
      const impactAt = 0.5 + 0.42 * (look.attack === "cast" ? 0.62 : 0.55);
      if (!dying && (passed(impactAt) || (look.attack === "bite" && passed(0.5 + 0.42 * 0.3)))) {
        this.landEnemyHit(s, look, px, py, ex + this.foeBack - this.foeReach, ey);
        hp.player = playerFrac;
      }
      // the last one lies where it fell for a moment, then fades
      if (this.fallen) {
        this.fallen.update(dt, ex + clamp(this.fallen.front(this.fallenSize) + 34 - (ex - px), 0, STEP_BACK), ey, this.fallenSize, attackAct("bite", -1, 0));
        if (this.fallen.gone) this.fallen = null;
        else this.fallen.draw(ctx, this.atlas, this.fallen.fade);
      }
      const frame = enemyFrame(lookName);
      if (this.foe?.frame !== frame || this.foeSize !== size) this.foe = new Puppet(look, frame, Math.random() * 6);
      this.foeSize = size;
      const beast = this.foe;
      // it comes in from the edge of the ring
      const pop = easeOut(this.enemyPop);
      const front = beast.front(size);
      // big ones stand further back, so there's ground between them to cross
      const back = (this.foeBack = clamp(front + 34 - (ex - px), 0, STEP_BACK));
      const gap = ex + back - px;
      const reach = this.foeReach = Math.max(6, gap - 14 - front);
      // near enough for the last third of the blade to bite
      lunge = clamp(gap - front - 32, 8, 46);
      beast.update(dt, ex + back + (1 - pop) * 46, ey, size, attackAct(look.attack, fighting && !dying ? v : -1, reach), boss && !elite && fighting && !dying ? this.bossRear() : 0);
      const { x: elx, y: ely } = beast.mouth();
      if (boss && !dying) this.bossAura(ctx, ex + back, ey, size);
      beast.draw(ctx, this.atlas, Math.min(1, this.enemyPop * 3) * (look.plan === "spirit" ? 0.92 : 1) * beast.fade);
      // spells and breath travel between them
      if (fighting && v >= 0 && !dying) this.drawEnemyEffect(ctx, look, v, elx, ely, px + 4, py);
      const top = ey - 30 * size - 6;
      const d = dying ? 1 - hp.dying / Scene.DEATH_T : 0;
      if (!dying || d < 0.7) {
        ctx.globalAlpha = dying ? 1 - d / 0.7 : 1;
        this.bar(ex, top, boss ? 84 : 56, hp.shown, boss ? "#c23a26" : "#c8464c", hp.trail);
        this.outlined(elite ? `Elite: ${name}` : boss ? `Boss: ${name}` : name, ex, top - 12, elite ? "#ff9a6a" : boss ? "#ffd24a" : "#ffffff", boss ? 13 : 11);
        ctx.globalAlpha = 1;
      }
      if (boss && !elite && fighting && !dying) this.bossSwing(s, px, py, ex + back, ey, size);
      else this.bossWarn = false;
      const msg = status === "outmatched" ? "Too strong! Level up or forge better gear" : status === "resting" ? "Out of food: resting between fights" : "";
      if (status === "tired") {
        this.drawRest(s, x, y);
        if (theme && s.settings.particles) drawWeather(ctx, theme, x, y, ARENA_R, this.time, this.floorMix);
        return;
      }
      if (msg) this.outlined(msg, x, y - ARENA_R + 18, "#ffcf8a", 13);
    } else {
      this.outlined("Resting: press Start fighting in the Combat panel", x, y - 30, "#ffe2b0", 13);
    }
    // the fighter; a dodge is a quick hop out of the way and back
    const hop = Math.sin(Math.min(1, this.dodgeT) * Math.PI) * 24;
    this.dodgeT = Math.min(2, this.dodgeT + dt * 2.5);
    const hero = this.fighter;
    hero.update(dt, px, py - hop, move, u, lunge, this.lunge.player);
    const { x: fx, y: fy } = hero.at;
    // the counter for this ground, if they have it, is what they've put on
    const worn = st.warded && st.hazard ? st.hazard.counter : null;
    const boots = worn?.endsWith("_boots");
    const gear = { ...(boots ? { boot: `boot@${worn}` } : {}), ...(worn === "fur_gloves" ? { hand: "hand@fur_gloves" } : {}) };
    const steel = st.weapon && SWORDS.includes(st.weapon.color) ? `sword@${st.weapon.color}` : "sword";
    hero.draw(ctx, this.atlas, steel, gear, worn && !boots && worn !== "fur_gloves" ? {
      under: WEAR_UNDER.has(worn),
      draw: (wx, wy, k, rot) => {
        this.atlas.draw(ctx, `wear_${worn}`, wx, wy, k, rot);
        this.wearGlow(ctx, worn, wx, wy, k, rot);
      },
    } : undefined);
    this.bar(px, py - 30, 50, zone ? this.hp.player : playerFrac, "#62b45e", zone ? this.hp.hurt : 0);
    if (theme && s.settings.particles) drawWeather(ctx, theme, x, y, ARENA_R, this.time, this.floorMix);
    if (st.hazard) this.hazardMark(s, st.hazard.id, st.hazard.name, st.warded, fx, fy, x, y, dt);
  }

  /**
   * Mandatory rest: the fighter sits on a bedroll at the edge of the ring, sword stuck in the
   * dirt beside them, breathing slowly, with a ring counting down the rest.
   */
  private drawRest(s: GameState, x: number, y: number): void {
    const ctx = this.ctx;
    const bx = x - ARENA_R * 0.5;
    const by = y + ARENA_R * 0.42;
    const t = this.time;
    // bedroll
    ctx.fillStyle = "rgba(20,12,4,0.3)";
    ctx.beginPath();
    ctx.roundRect(bx - 20 + 3, by - 11 + 4, 40, 22, 8);
    ctx.fill();
    ctx.fillStyle = "#3d6fa8";
    ctx.beginPath();
    ctx.roundRect(bx - 20, by - 11, 40, 22, 8);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#1d2a3a";
    ctx.stroke();
    ctx.fillStyle = "#e9dcc0";
    ctx.beginPath();
    ctx.roundRect(bx + 8, by - 8, 10, 16, 4);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.fillRect(bx - 16, by - 9, 22, 3);
    // sword stuck in the dirt
    this.atlas.draw(ctx, "softshadow", bx - 30, by + 2, 0.12);
    this.atlas.draw(ctx, "sword", bx - 30, by - 10, 1.1, Math.PI / 2 + 0.25);
    // the fighter sits up on the roll, breathing slow
    const up = -Math.PI / 2;
    drawBody(ctx, this.atlas, "fighter", bx, by, { face: up, crouch: 0.8, scale: 1.25 * (1 + Math.sin(t * 1.4) * 0.018), lean: Math.sin(t * 1.4) * 0.3, look: Math.sin(t * 0.35) * 0.25, left: beside(bx, by, up, 11, -4), right: beside(bx, by, up, 11, 4) });
    // drifting z's
    for (let i = 0; i < 3; i++) {
      const u = (t * 0.45 + i / 3) % 1;
      ctx.globalAlpha = Math.sin(u * Math.PI);
      this.outlined("z", bx + 10 + u * 16 + Math.sin(u * 6 + i) * 3, by - 18 - u * 30, "#e8f0ff", 10 + u * 6);
    }
    ctx.globalAlpha = 1;
    // rest left, as a ring filling back up
    const { restSeconds } = combatConfig.rest;
    const k = 1 - s.combat.rest / restSeconds;
    ctx.lineCap = "round";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath();
    ctx.arc(bx, by - 2, 30, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#9be06a";
    ctx.beginPath();
    ctx.arc(bx, by - 2, 30, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
    ctx.stroke();
    this.outlined(`Resting ${fmtTime(s.combat.rest)}`, x, y - ARENA_R + 18, "#c8f0a0", 13);
  }

  /** Lantern light, the charm's glint, the talisman's hum: a soft pulse at the piece. */
  private wearGlow(ctx: CanvasRenderingContext2D, id: string, x: number, y: number, sc: number, rot: number): void {
    const g = WEAR_GLOW[id];
    if (!g) return;
    const gx = x + (Math.cos(rot) * g.x - Math.sin(rot) * g.y) * sc;
    const gy = y + (Math.sin(rot) * g.x + Math.cos(rot) * g.y) * sc;
    const pulse = 0.75 + Math.sin(this.time * 3) * 0.15 + Math.sin(this.time * 7.7) * 0.1;
    const r = g.r * sc * (0.9 + pulse * 0.2);
    const grad = ctx.createRadialGradient(gx, gy, 0, gx, gy, r);
    grad.addColorStop(0, `rgba(${g.color},${0.55 * pulse})`);
    grad.addColorStop(1, `rgba(${g.color},0)`);
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(gx, gy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
  }

  private bellowsPump = 0;
  /** the bellows' air as the fire feels it */
  private blast = 0;
  private forgeShown = false;
  private hazardAcc = 0;
  private arenaAt = 0;
  private arenaPhase = 0;
  /** what the HP bars show, which only catches up with the fight when a blow lands */
  private hp: {
    zone: string | null;
    enemy: number;
    /** the bar as drawn, sliding toward enemy */
    shown: number;
    /** both bars as they were before the last blow, draining after it */
    trail: number;
    hurt: number;
    player: number;
    name: string | null;
    look: string | null;
    boss: boolean;
    pendingKill: boolean;
    sync: boolean;
    /** seconds left of the death; the next foe waits for it */
    dying: number;
  } = { zone: null, enemy: 1, shown: 1, trail: 1, hurt: 1, player: 1, name: null, look: null, boss: false, pendingKill: false, sync: false, dying: 0 };
  /** short enough that the next foe is in before it's due to strike; the body lies there a while longer */
  private static readonly DEATH_T = 0.55;

  /** The killing blow: empty the bar and let the foe fall before the next one comes. */
  private startDeath(): void {
    this.hp.pendingKill = false;
    this.hp.enemy = 0;
    this.hp.dying = Scene.DEATH_T;
    this.foe?.die();
    if (this.bossFell) {
      this.bossFall(this.bossFell.s, this.bossFell.name);
      this.bossFell = null;
    }
  }
  /** what the last few rounds did to the ground, oldest first; it slowly settles back */
  private scars: { frame: string; x: number; y: number; rot: number; scale: number; at: number }[] = [];
  private static readonly SCAR_T = 50;
  private static readonly MAX_SCARS = 60;

  private scar(frame: string, x: number, y: number, rot: number, scale = 1, spread = 12): void {
    const off = () => (Math.random() - 0.5) * 2 * spread;
    if (this.scars.length >= Scene.MAX_SCARS) this.scars.shift();
    this.scars.push({ frame, x: x + off(), y: y + off(), rot: rot + (Math.random() - 0.5) * 0.5, scale: scale * (0.85 + Math.random() * 0.3), at: this.time });
  }

  private drawScars(ctx: CanvasRenderingContext2D): void {
    while (this.scars.length && this.time - this.scars[0].at > Scene.SCAR_T) this.scars.shift();
    for (const m of this.scars) {
      const age = (this.time - m.at) / Scene.SCAR_T;
      ctx.globalAlpha = Math.min(1, (1 - age) * 1.6) * this.floorMix;
      this.atlas.draw(ctx, m.frame, m.x, m.y, m.scale, m.rot);
    }
    ctx.globalAlpha = 1;
  }

  private floors = new Map<ArenaTheme, ArenaFloor>();
  private floorCur: ArenaTheme | null = null;
  private floorPrev: ArenaTheme | null = null;
  private floorMix = 1;

  private floorFor(theme: ArenaTheme): ArenaFloor {
    let f = this.floors.get(theme);
    if (!f) {
      f = bakeArenaFloor(theme, ARENA_R);
      this.floors.set(theme, f);
    }
    return f;
  }

  /** The zone's ground under the ring, crossfading when the zone changes. */
  private drawArenaFloor(ctx: CanvasRenderingContext2D, theme: ArenaTheme, x: number, y: number, dt: number): void {
    if (theme !== this.floorCur) {
      this.floorPrev = this.floorCur;
      this.floorCur = theme;
      this.floorMix = 0;
      this.scars = [];
    }
    // the last zone's ground stays until this one's is ready
    if (this.floorFor(theme).ready) this.floorMix = Math.min(1, this.floorMix + dt * 1.5);
    const span = ARENA_R + FLOOR_PAD;
    const layer = (t: ArenaTheme | null, alpha: number) => {
      if (!t || alpha <= 0) return;
      const f = this.floorFor(t);
      if (!f.ready) return;
      ctx.globalAlpha = alpha;
      ctx.drawImage(f.canvas, x - span, y - span, span * 2, span * 2);
      ctx.globalAlpha = 1;
      drawFloorGlow(ctx, f, x, y, this.time, alpha);
    };
    layer(this.floorPrev, 1 - this.floorMix);
    layer(this.floorCur, this.floorMix);
  }

  /** Clears the fallen foe so the next one can step in. */
  private finishKill(fell: boolean): void {
    // after a fall, a kill counted meanwhile stays queued for the next foe
    if (!fell) this.hp.pendingKill = false;
    this.hp.dying = 0;
    if (this.bossFell) {
      this.bossFall(this.bossFell.s, this.bossFell.name);
      this.bossFell = null;
    }
    this.hp.name = null;
    this.hp.look = null;
    this.enemyPop = 0;
    this.fallen = fell ? this.foe : null;
    this.fallenSize = this.foeSize;
    this.foe = null;
  }

  /** Boss big-swing timing: winds up for a while, then lands. Tap during the wind-up to dodge. */
  private static readonly BOSS_T = 6;
  private static readonly BOSS_WARN = [3.7, 5] as const;
  private bossWarn = false;
  private bossRound = -1;
  private dodgedRound = -2;
  private dodgeT = 2;

  /** Called on an arena tap: true if it dodged a boss's big swing (and earns a counter). */
  tryDodge(): boolean {
    if (!this.bossWarn || this.dodgedRound === this.bossRound) return false;
    this.dodgedRound = this.bossRound;
    this.dodgeT = 0;
    const { px, py } = this.arenaSpots();
    this.float("Dodged!", px, py - 50, "#9be3ff", 18, 1.2);
    return true;
  }

  /** How far a boss has reared back for its big swing. */
  private bossRear(): number {
    const [w0, w1] = Scene.BOSS_WARN;
    const t = this.time % Scene.BOSS_T;
    return t >= w0 && t < w1 ? easeOut((t - w0) / (w1 - w0)) : 0;
  }

  private bossAura(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    const pulse = 0.6 + Math.sin(this.time * 3) * 0.2;
    const r = 34 * size;
    const g = ctx.createRadialGradient(x, y + 4, r * 0.3, x, y + 4, r);
    g.addColorStop(0, `rgba(200,40,30,${0.35 * pulse})`);
    g.addColorStop(1, "rgba(200,40,30,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y + 4, r, r * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  /** The boss's telegraphed big swing: a closing ring on the fighter, then the blow. */
  private bossSwing(s: GameState, px: number, py: number, bx: number, by: number, size: number): void {
    const ctx = this.ctx;
    const T = Scene.BOSS_T;
    const round = Math.floor(this.time / T);
    const t = this.time % T;
    const [w0, w1] = Scene.BOSS_WARN;
    this.bossRound = round;
    this.bossWarn = t >= w0 && t < w1;
    const dodged = this.dodgedRound === round;
    if (this.bossWarn && !dodged) {
      const k = (t - w0) / (w1 - w0);
      ctx.strokeStyle = `rgba(255,70,50,${0.5 + k * 0.5})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px, py, lerp(46, 14, k), 0, Math.PI * 2);
      ctx.stroke();
      // the boss rears back
      ctx.strokeStyle = `rgba(255,200,80,${0.4 * k})`;
      ctx.beginPath();
      ctx.arc(bx, by, 30 * size * (1 + k * 0.15), 0, Math.PI * 2);
      ctx.stroke();
      if (Math.floor(this.time * 4) % 2 === 0 || k > 0.6) this.outlined("Tap to dodge!", px, py - 48, "#ff8a6a", 14);
    }
    // the blow lands at the end of the wind-up
    if (this.lastBossT < w1 && t >= w1) {
      this.foe?.lash();
      if (dodged) this.rings.push({ x: px, y: py + 24, life: 0, max: 0.5, color: "rgba(160,220,255,0.7)", radius: 30 });
      else {
        this.fighter.hit();
        this.rings.push({ x: px, y: py, life: 0, max: 0.6, color: "rgba(255,90,60,0.9)", radius: 60 });
        if (s.settings.particles) this.dustRing(px, py, 14, 90, 14);
      }
    }
    this.lastBossT = t;
  }
  private lastBossT = 0;

  /** A boss the engine has beaten; its fall plays on the killing blow. */
  bossDown(s: GameState, name: string): void {
    this.bossFell = { s, name };
  }
  private bossFell: { s: GameState; name: string } | null = null;

  private bossFall(s: GameState, name: string): void {
    const { ex, ey } = this.arenaSpots();
    this.rings.push({ x: ex, y: ey, life: 0, max: 1, color: "#ffd24a", radius: 120 });
    this.rings.push({ x: ex, y: ey, life: -0.2, max: 1, color: "#ffe9c4", radius: 80 });
    if (s.settings.particles) {
      this.dustRing(ex, ey, 20, 80, 16, 1.2);
      this.motes(ex, ey, 40, 70);
    }
    this.float(`${name} falls!`, ex, ey - 60, "#ffd24a", 22, 2.4);
  }

  /** What the spell in the air throws on the ground at night, this frame. */
  private spellLight: { x: number; y: number; r: number; a: number; color: number } | null = null;

  /** Fireballs, frost and shadow bolts, and breath, from the enemy toward the fighter. */
  private drawEnemyEffect(ctx: CanvasRenderingContext2D, look: EnemyLook, v: number, sx: number, sy: number, tx: number, ty: number): void {
    const col = look.magic ?? "#ffd080";
    // added light can't show on snow that's already white, so there it's painted on in a deeper colour
    const snow = this.floorCur === "frost";
    if (!snow) ctx.globalCompositeOperation = "lighter";
    const lit = (x: number, y: number, r: number, a: number) => (this.spellLight = { x, y, r, a, color: parseInt(col.slice(1), 16) });
    if (look.attack === "cast") {
      if (v < 0.4) {
        // gathering power in its hands
        lit(sx, sy, 40 + v * 90, 0.15 + v * 0.65);
        this.orb(ctx, sx, sy, 3 + (v / 0.4) * 7, col, 0.5 + v);
      } else if (v < 0.62) {
        const k = (v - 0.4) / 0.22;
        lit(lerp(sx, tx, k), lerp(sy, ty, k) - Math.sin(k * Math.PI) * 14, 80, 0.42);
        for (let i = 4; i >= 0; i--) {
          const kk = Math.max(0, k - i * 0.05);
          this.orb(ctx, lerp(sx, tx, kk), lerp(sy, ty, kk) - Math.sin(kk * Math.PI) * 14, 8 - i * 1.3, col, 0.9 - i * 0.16);
        }
      }
    } else if (look.attack === "breath" && v > 0.3 && v < 0.78) {
      const k = (v - 0.3) / 0.48;
      const mid = Math.min(1, k * 3) * 0.6;
      lit(lerp(sx, tx, mid), lerp(sy, ty, mid), 95, 0.42 * Math.min(1, (0.78 - v) * 8));
      // a cone of overlapping puffs that billows wider as it travels
      for (let i = 0; i < 20; i++) {
        const t = ((i / 20 + k * 2.2) % 1) * Math.min(1, k * 3);
        const wob = Math.sin(i * 2.3 + this.time * 20) * t * 16;
        this.orb(ctx, lerp(sx, tx, t), lerp(sy, ty, t) + wob, 3.5 + t * 12, col, (1 - t * 0.75) * 0.3 * Math.min(1, (0.78 - v) * 8), false);
      }
    }
    ctx.globalCompositeOperation = "source-over";
  }

  private orb(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, col: string, alpha: number, hot = true): void {
    if (alpha <= 0) return;
    const grd = ctx.createRadialGradient(x, y, 0, x, y, r * 2);
    const c = rgbOf(col);
    const snow = this.floorCur === "frost";
    const [cr, cg, cb] = snow ? [Math.round(c[0] * 0.32), Math.round(c[1] * 0.68), Math.round(c[2] * 0.9)] : c;
    if (hot) grd.addColorStop(0, "rgba(255,255,240,1)");
    grd.addColorStop(hot ? 0.24 : 0, `rgba(${cr},${cg},${cb},0.9)`);
    grd.addColorStop(0.5, `rgba(${cr},${Math.round(cg * 0.8)},${Math.round(cb * 0.8)},0.35)`);
    grd.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(x, y, r * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  /** Snow doesn't throw up brown dust. */
  private dusty = () => this.floorCur !== "frost";

  private landPlayerHit(s: GameState, move: FighterMove | null, x: number, y: number, marks = true): void {
    if (marks) this.foe?.hit(move === "overhead" ? 1.5 : 1);
    // the blade follows through into the ground, and the fighter's back foot digs in
    if (marks) this.scar("mark_slash", x - 6, y + 4, move === "overhead" ? 0 : 1.1, move === "overhead" ? 1.15 : 0.9);
    if (marks && Math.random() < 0.6) this.scar("mark_skid", x - 62, y + 2, 0, 0.8, 9);
    if (!s.settings.particles) return;
    const hard = move === "overhead";
    // steel only strikes sparks off something hard
    const { plan, features } = this.foe?.look ?? {};
    if (plan === "golem" || plan === "crawler" || features?.includes("armor") || features?.includes("shell")) this.sparks(x, y, hard ? 12 : 8, 190, move === "slash" ? -0.7 : move === "backhand" ? 0.7 : 0, 0.75, 10);
    // tufts, chips or scraps of whatever it's made of
    if (this.foe) for (let i = 0; i < (hard ? 9 : 6); i++) this.spawn({ x, y, z: 10, vx: 20 + Math.random() * 90, vy: (Math.random() - 0.5) * 130, vz: 60 + Math.random() * 100, max: 0.8 + Math.random() * 0.5, frame: `${this.foe.frame}.bit`, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 16, scale: 0.6 + Math.random() * 0.5 });
    if (hard && this.dusty()) this.dustRing(x, y + 6, 10, 60, 9, 0.7);
  }

  private landEnemyHit(s: GameState, look: EnemyLook, px: number, py: number, frontX: number, y: number): void {
    this.fighter.hit();
    const far = look.attack === "cast" || look.attack === "breath";
    if (look.attack === "slam") this.scar("mark_pit", frontX, y, 0, 1.2, 6);
    else if (far) this.scar("mark_burn", px + 8, py + 4, 0, 1, 8);
    else {
      this.scar("mark_claw", px + 14, py, 0.2, 0.9);
      if (Math.random() < 0.6) this.scar("mark_skid", frontX - 16, y, 0, look.size, 9);
    }
    if (!s.settings.particles) return;
    if (look.attack === "slam") {
      if (this.dusty()) this.dustRing(frontX, y, 12, 95, 16, 0.95);
    } else if (look.attack === "charge") {
      if (this.dusty()) this.dustRing(px + 12, py + 4, 8, 60, 8, 0.7);
    } else if (look.attack === "cast" || look.attack === "breath") {
      this.rings.push({ x: px, y: py, life: 0, max: 0.4, color: look.magic ?? "#ffd080", radius: 26 });
    }
    if (look.features.includes("armor") || look.plan === "golem") this.sparks(px + 8, py, 7, 150, Math.PI, 0.7);
    // fire spits sparks; colder magic only leaves its wash of light
    else if (far && look.magic?.startsWith("#ff")) this.sparks(px + 6, py, 7, 130, Math.PI, 0.6);
  }

  private bar(cx: number, y: number, w: number, frac: number, color: string, before = 0): void {
    if (this.putOff(() => this.bar(cx, y, w, frac, color, before))) return;
    const ctx = this.ctx;
    const x = cx - w / 2;
    const full = w * clamp(frac, 0, 1);
    ctx.fillStyle = "rgba(14,10,7,0.78)";
    ctx.beginPath();
    ctx.roundRect(x - 1.2, y - 1.2, w + 2.4, 7.4, 2.4);
    ctx.fill();
    if (before > frac) {
      ctx.fillStyle = "#e9dcc0";
      ctx.fillRect(x + full, y, w * (clamp(before, 0, 1) - clamp(frac, 0, 1)), 5);
    }
    ctx.fillStyle = color;
    ctx.fillRect(x, y, full, 5);
    ctx.fillStyle = "rgba(255,255,255,0.2)";
    ctx.fillRect(x, y, full, 1.5);
  }

  /**
   * The ground getting at the fighter: a tag under the ring, and while they're unprotected,
   * the terrain keeps catching them (thorns snag, frost settles, heat shimmers off them).
   */
  private hazardMark(s: GameState, id: string, name: string, warded: boolean, fx: number, fy: number, x: number, y: number, dt: number): void {
    const ty = y + ARENA_R * 0.9 + 14;
    const label = warded ? `${name} · warded` : name;
    this.outlined(label, x, ty, warded ? "#9be39b" : "#ff9a7a", 11);
    // a little shield ahead of the text: whole and green when covered, cracked and red when not
    const ctx = this.ctx;
    const k = 1 / Math.max(0.75, Math.min(1, this.zoom));
    const sx = x - ctx.measureText(label).width / 2 - 9 * k;
    ctx.save();
    ctx.translate(sx, ty);
    ctx.scale(k, k);
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(5.5, -4.5);
    ctx.quadraticCurveTo(5.5, 3, 0, 6.5);
    ctx.quadraticCurveTo(-5.5, 3, -5.5, -4.5);
    ctx.closePath();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(0,0,0,0.55)";
    ctx.stroke();
    ctx.fillStyle = warded ? "#5fbf6a" : "#b8483a";
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = warded ? "#d8ffd0" : "#ffcfb8";
    ctx.stroke();
    ctx.beginPath();
    if (warded) {
      ctx.moveTo(-2.4, 0);
      ctx.lineTo(-0.5, 2);
      ctx.lineTo(2.8, -2);
    } else {
      ctx.moveTo(0.5, -6);
      ctx.lineTo(-1.2, -1.5);
      ctx.lineTo(1.4, 0.8);
      ctx.lineTo(-0.6, 5.5);
    }
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = warded ? "#ffffff" : "#2a0a06";
    ctx.stroke();
    ctx.restore();
    if (warded || !s.settings.particles || this.particles.length > MAX_PARTICLES - 50) return;
    this.hazardAcc += dt;
    if (this.hazardAcc < 0.35) return;
    this.hazardAcc = 0;
    const a = Math.random() * Math.PI * 2;
    const ox = fx + Math.cos(a) * 9;
    const oy = fy + Math.sin(a) * 6;
    if (id === "heat") this.spawn({ x: ox, y: oy, z: 2, vx: 0, vy: 0, vz: 30, g: -20, max: 0.7, frame: "flame", scale: 0.25 });
    else if (id === "cold" || id === "chill" || id === "gloom") this.spawn({ x: ox, y: oy, z: 6, vx: Math.cos(a) * 6, vy: 4, vz: 4, g: 0, max: 1.1, frame: "poof", scale: 0.22 });
    else if (id === "starsick") this.spawn({ x: ox, y: oy, z: 10, vx: 0, vy: 0, vz: 20, g: 0, max: 0.6, frame: "spark", scale: 0.35 });
    else this.spawn({ x: ox, y: oy, z: 3, vx: Math.cos(a) * 20, vy: Math.sin(a) * 20, vz: 40, max: 0.6, frame: "spark", scale: 0.25 });
  }

  /**
   * Miners round the rock, swinging side on: the handle out to their right and the point of the
   * head driven straight into the stone, then hauled back up over the shoulder.
   */
  private minerHelpers(s: GameState, sk: SkillDef, rock: string, rockScale: number, chip: string): void {
    const ctx = this.ctx;
    const pick = toolFrame(s, sk.id, "pick");
    const n = helperCount(s, sk.id);
    const shown = Math.min(n, MAX_VISIBLE_HELPERS);
    const { x: cx, y: cy } = sk.station;
    const last = (this.lastSwing[sk.id] ??= []);
    for (let i = 0; i < shown; i++) {
      const at = Math.PI / 2 + RING_SPOTS[i];
      // the point lands on the rock's real edge, whatever its shape
      const edge = (this.atlas.edge(rock, at) ?? ROCK_R * 0.75) * rockScale;
      const tipX = cx + Math.cos(at) * (edge - 5);
      const tipY = cy + Math.sin(at) * (edge - 5);
      const w = shift(this.time, i, 1.7);
      const t = w.u;
      swingIn(ctx, this.atlas, "miner", "pick", w, { x: tipX, y: tipY }, at + Math.PI, PICK_HEAD, () => this.atlas.draw(ctx, pick, 0, 0, PICK_SCALE));
      const prev = last[i] ?? t;
      if (prev < STRIKE_AT && t >= STRIKE_AT) {
        if (s.settings.particles && this.particles.length < MAX_PARTICLES - 50) {
          for (let c = 0; c < 3; c++) {
            const a = at + (Math.random() - 0.5) * 1.6;
            const v = 40 + Math.random() * 50;
            this.spawn({ x: tipX, y: tipY, z: 4, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 90 + Math.random() * 60, max: 0.8, frame: chip, vr: (Math.random() - 0.5) * 10, scale: 1 });
          }
          this.spawn({ x: tipX, y: tipY, z: 2, vx: Math.cos(at) * 10, vy: Math.sin(at) * 10, vz: 10, g: 0, max: 0.6, frame: "poof", scale: 0.35 });
        }
      }
      last[i] = t;
    }
  }

  /** Apprentices along the long sides of the bench: sawing, planing and hammering, each at their own place. */
  private benchHelpers(s: GameState, sk: SkillDef): void {
    const ctx = this.ctx;
    const shown = Math.min(helperCount(s, sk.id), MAX_VISIBLE_HELPERS);
    const { x: cx, y: cy } = sk.station;
    const last = (this.lastSwing[sk.id] ??= []);
    const hammer = toolFrame(s, sk.id, "hammer");
    const metal = toolColor(s, sk.id, "#8f979e");
    const nap = this.dozing(sk.id);
    const time = naps.get(sk.id)?.work ?? this.time;
    const spots: [number, number, "saw" | "plane" | "hammer"][] = [[-1, 1, "saw"], [1, -1, "plane"], [0, 1, "hammer"], [-1, -1, "hammer"], [1, 1, "plane"], [0, -1, "saw"]];
    for (let i = 0; i < shown; i++) {
      const [col, below, job] = spots[i];
      const face = (-below * Math.PI) / 2;
      const x = cx + col * BENCH_W * 0.3;
      const y = cy + below * (BENCH_H / 2 + (job === "plane" ? 8 : 11));
      const w = napping(shift(time, i, job === "hammer" ? 1.15 : job === "saw" ? 1.05 : 1.9), nap);
      if (job === "saw") sawing(ctx, this.atlas, "apprentice", x, y, face, w, metal);
      else if (job === "plane") planing(ctx, this.atlas, "apprentice", x, y, face, below > 0 ? 1 : -1, w, metal);
      else {
        const mark = beside(x, y, face, 25, 3);
        workpiece(ctx, beside(x, y, face, 23, 0), face + Math.PI / 2 + 0.03);
        strike(ctx, this.atlas, "apprentice", "hammer", w, { x, y, face, at: mark, left: beside(x, y, face, 13.5, -5), tool: () => this.atlas.draw(ctx, hammer, 0, 0, 1) });
        if ((last[i] ?? w.u) < STRIKE_AT && w.u >= STRIKE_AT && !nap.k && s.settings.particles && this.particles.length < MAX_PARTICLES - 50)
          this.spawn({ x: mark.x, y: mark.y, z: 4, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60, vz: 60, max: 0.4, frame: "poof", scale: 0.25 });
      }
      last[i] = w.u;
    }
  }

  /**
   * Smiths at the anvil: tongs in the left hand holding the hot bar on the face, hammer in the
   * right coming down overhead. The third works the bellows; the rest wait their turn.
   */
  private smithHelpers(s: GameState, sk: SkillDef): void {
    const ctx = this.ctx;
    const hammer = toolFrame(s, sk.id, "hammer");
    const n = helperCount(s, sk.id);
    const shown = Math.min(n, 4);
    const { x, y } = sk.station;
    const last = (this.lastSwing[sk.id] ??= []);
    // anvil face, where the work sits
    const wx = x + 40;
    const wy = y - 2;
    const spots: [number, number, number][] = [
      [x + 40, y + 27, -Math.PI / 2],
      [x + 40, y - 31, Math.PI / 2],
      [x - 111, y + 4, 0.05],
      [x + 88, y + 6, Math.PI],
    ];
    // two at one anvil take turns, half a beat apart
    const beat = pace(0, 1.3);
    const nap = this.dozing(sk.id);
    const time = naps.get(sk.id)?.work ?? this.time;
    const awake = 1 - nap.k;
    if (shown > 0 && awake > 0) {
      // nothing to heat: the bar goes with the work
      ctx.globalAlpha = awake;
      hotBar(ctx, wx, wy, shift(time, 0, 1.3));
      ctx.globalAlpha = 0.5 * awake;
      this.glow(ctx, wx, wy, 0.12);
      ctx.globalAlpha = 1;
    }
    for (let i = 0; i < shown; i++) {
      const [bx, by, face] = spots[i];
      const fx = Math.cos(face);
      const fy = Math.sin(face);
      if (i === 2) {
        // bellows: a long squeeze with the weight behind it, a quicker draw back
        const k = (time / 1.9) % 1;
        const pump = awake * (k < 0.6 ? Math.sin((k / 0.6) * Math.PI - Math.PI / 2) : -Math.sin(((k - 0.6) / 0.4) * Math.PI - Math.PI / 2));
        const grip = { x: x - 99 + pump * 2.2, y: by + 2 };
        const body = weight(bx, by, face, pump * 2.4, 0, 4.6, 5);
        const s: Stance = { face, lean: pump * 2.8, crouch: Math.max(0, pump) * 0.6, twist: pump * 0.06, left: { x: grip.x, y: grip.y - 2.4 }, right: { x: grip.x, y: grip.y + 2.4 }, feet: body.feet };
        doze(s, body.x, body.y, nap);
        drawBody(ctx, this.atlas, "smith", body.x, body.y, s);
        this.bellowsPump = Math.max(0, pump);
        continue;
      }
      if (i === 3) {
        // waiting a turn, watching the work
        const idle = standing(bx, by, face, this.time, 3);
        const since = (this.time % 7.3) - 4;
        breather(idle, idle.x, idle.y, { rest: clamp(Math.min(since, 2.6 - since) / 0.5, 0, 1), since, n: Math.floor(this.time / 7.3), nap }, "left");
        drawBody(ctx, this.atlas, "smith", idle.x, idle.y, idle);
        continue;
      }
      const w = napping(shift(time + (i % 2) * beat * 0.5, 0, 1.3), nap);
      const t = w.u;
      const hold = beside(bx, by, face, 10 - w.rest * (i ? 2 : 0), -5);
      // one holds the bar, and rolls it over while the hammers rest
      if ((i === 0 || w.rest < 0.4) && awake > 0) {
        ctx.globalAlpha = awake;
        tongs(ctx, hold, { x: wx + fy * 6, y: wy - fx * 5 - fy * 1.2 });
        ctx.globalAlpha = 1;
      }
      strike(ctx, this.atlas, "smith", "sledge", i ? w : { ...w, rest: nap.k }, { x: bx, y: by, face, at: { x: wx, y: wy }, left: hold, idle: i ? 0 : w.rest, tool: () => this.atlas.draw(ctx, hammer, 0, 0, 1.1) });
      const prev = last[i] ?? t;
      if (prev < STRIKE_AT && t >= STRIKE_AT && !nap.k && s.settings.particles && this.particles.length < MAX_PARTICLES - 50) {
        for (let c = 0; c < 6; c++) {
          const a = Math.random() * Math.PI * 2;
          const v = 60 + Math.random() * 90;
          this.spawn({ x: wx, y: wy, z: 6, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 80 + Math.random() * 80, max: 0.35 + Math.random() * 0.2, frame: "streak", scale: 0.6 + Math.random() * 0.5 });
        }
      }
      last[i] = t;
    }
  }

  /** Names and bars met while drawing the stations, held back to go over the blur. */
  private overlay: (() => void)[] | null = null;

  /** True if this has been put off until the overlay. */
  private putOff(draw: () => void): boolean {
    if (!this.overlay) return false;
    const a = this.ctx.globalAlpha;
    this.overlay.push(() => {
      this.ctx.globalAlpha = a;
      draw();
      this.ctx.globalAlpha = 1;
    });
    return true;
  }

  private outlined(text: string, x: number, y: number, color: string, size: number): void {
    if (this.putOff(() => this.outlined(text, x, y, color, size))) return;
    const ctx = this.ctx;
    const px = Math.round(size / Math.max(0.75, Math.min(1, this.zoom)));
    ctx.font = `700 ${px}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(0,0,0,0.55)";
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  private drawLabels(s: GameState): void {
    // text is slow to lay out, so the labels are kept and only redone when one changes
    const list: { text: string; x: number; y: number; color: string; size: number; alpha: number }[] = [];
    for (const sk of skills) {
      const { x, y, kind } = sk.station;
      const hs = stationHalfSize(kind);
      const ly = y + hs.h + 30;
      if (!skillUnlocked(s, sk.id)) continue;
      let label = sk.name;
      if (kind === "tree") label = `${currentNode(s, sk.id)?.name} tree`;
      else if (kind === "rock") label = `${currentNode(s, sk.id)?.name} rocks`;
      else if (kind === "pond") label = `${currentNode(s, sk.id)?.name} pond`;
      else if (kind === "bench") label = "Workbench";
      else if (kind === "forge") label = "Forge";
      else if (kind === "field") label = `${currentNode(s, sk.id)?.name} field`;
      else if (kind === "meadow") label = `${currentNode(s, sk.id)?.name} meadow`;
      else if (kind === "hearth") label = "Kitchen";
      else if (kind === "cauldron") label = "Brewery";
      else if (kind === "arena") label = s.hunts.hunting ? "Elite hunt" : (s.combat.zone && zoneById(s.combat.zone)?.name) || "Training yard";
      const alpha = s.focus === sk.id ? 1 : 0.85;
      list.push({ text: label, x, y: ly, color: "#ffffff", size: 14, alpha });
      // mastery shows as a gold rank under the name
      const rank = masteryRank(s, sk.id);
      if (rank > 0) list.push({ text: `★ ${rank}`, x, y: ly + 17, color: "#ffd24a", size: 12, alpha });
      // more helpers than there's room to draw
      const crowd = ({ tree: [TREE_R * 0.95, TREE_R * 0.95], rock: [ROCK_R * 0.95, ROCK_R * 0.95], pond: [POND_RX, POND_RY], bench: [BENCH_W * 0.55, BENCH_H * 0.7], forge: [90, 50] } as Partial<Record<typeof kind, number[]>>)[kind];
      const n = helperCount(s, sk.id);
      if (crowd && n > (kind === "forge" ? 4 : MAX_VISIBLE_HELPERS)) list.push({ text: `×${n}`, x: x + crowd[0], y: y + crowd[1], color: "#ffffff", size: 12, alpha: 1 });
    }
    for (const w of WORKS) {
      const p = s.works[w.id];
      if (!p) continue;
      const done = p.stage >= w.stages.length;
      const text = p.stage === 0 ? `${w.name} (planned)` : done ? w.name : `${w.name} (${p.stage}/${w.stages.length})`;
      list.push({ text, x: w.x, y: w.y + (WORK_LABEL_DY[w.id] ?? 50), color: done ? "#ffe2b0" : "#ffffff", size: 13, alpha: 0.85 });
    }
    // text sizes follow the zoom when it's far out
    const key = `${Math.round(Math.min(1, this.zoom) * 40)}|${list.map((l) => l.text + l.alpha).join("|")}`;
    this.layer("labels", BOUNDS.x0, BOUNDS.y0, BOUNDS.x1, BOUNDS.y1, "still", ({ ctx }) => {
      for (const l of list) {
        ctx.globalAlpha = l.alpha;
        this.outlined(l.text, l.x, l.y, l.color, l.size);
      }
      ctx.globalAlpha = 1;
    }, key);
    // the two that pulse are drawn live
    const ctx = this.ctx;
    const arena = skills.find((k) => k.station.kind === "arena");
    if (arena && skillUnlocked(s, arena.id) && s.hunts.elite && !s.hunts.hunting) {
      ctx.globalAlpha = 0.7 + Math.sin(this.time * 3) * 0.3;
      this.outlined(`Elite about: ${s.hunts.elite.name}`, arena.station.x, arena.station.y - ARENA_R - 14, "#ff9a6a", 13);
      ctx.globalAlpha = 1;
    }
    if (s.stats.clicks < 3) {
      const t = skills[0].station;
      ctx.globalAlpha = 0.6 + Math.sin(this.time * 4) * 0.4;
      this.outlined("Tap the tree to chop!", t.x, t.y - TREE_R - 18, "#ffffff", 17);
      ctx.globalAlpha = 1;
    }
  }

  private updateParticles(ctx: CanvasRenderingContext2D, dt: number): void {
    const ps = this.particles;
    let w = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      p.life += dt;
      if (p.life >= p.max) continue;
      p.vz -= p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.vr * dt;
      if (p.z < 0) {
        p.z = 0;
        p.vz = p.vz < -40 ? -p.vz * 0.3 : 0;
        p.vx *= 0.5;
        p.vy *= 0.5;
        p.vr *= 0.5;
      }
      const a = 1 - p.life / p.max;
      // dust thins out from the moment it's up; everything else holds until near the end
      const see = p.grow ? a ** 1.4 * 0.62 : a < 0.3 ? a / 0.3 : 1;
      // sparks lie along their flight
      const rot = p.frame === "streak" ? Math.atan2(p.vy - p.vz * 0.6, p.vx) : p.rot;
      this.atlas.draw(ctx, p.frame, p.x, p.y - p.z * 0.6, p.scale * (1 + p.z * 0.004) * (1 + p.grow * easeOut(1 - a)), rot, see);
      ps[w++] = p;
    }
    ps.length = w;
  }

  private drawRings(ctx: CanvasRenderingContext2D, dt: number): void {
    this.rings = this.rings.filter((r) => (r.life += dt) < r.max);
    for (const r of this.rings) {
      if (r.life < 0) continue;
      const t = r.life / r.max;
      if (r.ripple) {
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = (1 - t) ** 1.5;
        ctx.lineWidth = 0.6 + (1 - t) * 1.1;
        ctx.beginPath();
        ctx.ellipse(r.x, r.y, easeOut(t) * r.radius, easeOut(t) * r.radius * 0.86, 0, 0, Math.PI * 2);
        ctx.stroke();
        continue;
      }
      // light washing out over the ground, brightest at its front
      const R = calm.matches ? r.radius * 0.7 : (0.12 + easeOut(t) * 0.88) * r.radius;
      const [cr, cg, cb] = rgbOf(r.color);
      const tint = (a: number) => `rgba(${cr},${cg},${cb},${a})`;
      const g = ctx.createRadialGradient(r.x, r.y, 0, r.x, r.y, R);
      g.addColorStop(0, tint(0.02));
      g.addColorStop(0.55, tint(0.06));
      g.addColorStop(0.8, tint(0.22));
      g.addColorStop(0.92, tint(0.46));
      g.addColorStop(1, tint(0));
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = Math.sin(Math.min(1, t * 5) * Math.PI * 0.5) * (1 - t) ** 1.4 * 0.75;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(r.x, r.y, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.globalAlpha = 1;
  }

  private drawFloaters(ctx: CanvasRenderingContext2D, dt: number): void {
    this.floaters = this.floaters.filter((f) => (f.life += dt) < f.max);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(20,14,10,0.6)";
    const k = 1 / Math.max(0.75, Math.min(1, this.zoom)); // keep text readable when zoomed out
    for (const f of this.floaters) {
      const t = f.life / f.max;
      f.y += f.vy * dt;
      f.vy *= 1 - dt * 1.5;
      const pop = t < 0.12 ? 0.6 + (t / 0.12) * 0.4 : 1;
      ctx.font = `800 ${Math.round(f.size * pop * k)}px system-ui, sans-serif`;
      ctx.globalAlpha = t > 0.7 ? (1 - t) / 0.3 : 1;
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }
}

/** A pixel that's always painted reads as see-through: the canvas lost its contents. */
function blank(c: HTMLCanvasElement, x: number, y: number): boolean {
  return bakeCtx(c).getImageData(Math.floor(x), Math.floor(y), 1, 1).data[3] === 0;
}
