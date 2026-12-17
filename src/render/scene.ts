import { Atlas, METALS, PICK_TIP_X, PICK_TIP_Y, rnd, shade } from "./atlas";
import { CAULDRON, FIELD, HEARTH, MEADOW, drawBrewers, drawCauldron, drawCooks, drawCrops, drawFarmhands, drawFieldBase, drawHearth, drawHerbalists, drawMeadow } from "./homestead";
import { dockExtension, drawBanners, drawBoat, drawChimney, drawCrucibles, drawDockExtension, drawDummies, drawFishRack, drawMineCart, drawPlankStack, drawToolRack, drawWoodpile, upgradeStage } from "./growth";
import type { Pen } from "./homestead";
import { TIERS } from "./quality";
import { Sprites } from "./sprites";
import { forget, reuploadAll } from "./gpu/textures";
import { RecPath } from "./gpu/recpath";
import type { Layer, Stage } from "./gpu/stage";
import type { Quality } from "./quality";
import { CAMP_EVENTS } from "../engine/camp";
import type { CampEventKind } from "../engine/camp";
import { WEAR_GLOW, WEAR_UNDER } from "./wear";
import { blobPath, grain, mix } from "./paint";
import { enemyFrame, enemyLook } from "./beasts";
import { FLOOR_PAD, bakeArenaFloor, drawFloorGlow, drawWeather, themeFor } from "./arenaFloor";
import type { ArenaFloor, ArenaTheme } from "./arenaFloor";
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
import { currentNode, currentRecipe, skillUnlocked } from "../engine/sim";
import { combatStats, combatStatus, currentFoe, fightOdds, foeOf } from "../engine/combat";
import { bestOwned, computeMods } from "../engine/modifiers";
import type { Mods } from "../engine/modifiers";
import { bakeCtx } from "./bake";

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

type FighterMove = "slash" | "thrust" | "overhead" | "spin";
const FIGHTER_MOVES: FighterMove[] = ["slash", "thrust", "overhead", "slash", "spin", "thrust"];
type Trail = { kind: "arc"; from: number; to: number; alpha: number } | { kind: "line"; to: number; alpha: number };
interface Pose {
  dx: number;
  dz: number;
  rot: number;
  sword: number;
  trail: Trail | null;
  move?: FighterMove;
}
interface EnemyPose {
  dx: number;
  dz: number;
  sx: number;
  sy: number;
  rot: number;
}

const seg = (u: number, a: number, b: number) => clamp((u - a) / (b - a), 0, 1);

/** Where the fighter is through one attack; u runs 0..1 and the blow lands at 0.5. */
function fighterPose(move: FighterMove, u: number): Pose {
  const p: Pose = { dx: 0, dz: 0, rot: 0, sword: 0.2, trail: null, move };
  if (move === "slash") {
    p.dx = u < 0.3 ? -4 * easeOut(u / 0.3) : u < 0.5 ? lerp(-4, 14, seg(u, 0.3, 0.5)) : lerp(14, 0, seg(u, 0.5, 1));
    p.sword = u < 0.3 ? lerp(0.2, -1.9, easeOut(u / 0.3)) : u < 0.55 ? lerp(-1.9, 1.7, seg(u, 0.3, 0.55)) : lerp(1.7, 0.2, seg(u, 0.55, 1));
    if (u > 0.3 && u < 0.7) p.trail = { kind: "arc", from: -1.9, to: Math.min(1.7, p.sword), alpha: 1 - seg(u, 0.55, 0.7) };
  } else if (move === "thrust") {
    p.dx = u < 0.35 ? -8 * easeOut(u / 0.35) : u < 0.5 ? lerp(-8, 28, seg(u, 0.35, 0.5)) : lerp(28, 0, easeOut(seg(u, 0.5, 1)));
    p.sword = u < 0.35 ? lerp(0.2, 0.05, u / 0.35) : 0.05;
    if (u > 0.38 && u < 0.62) p.trail = { kind: "line", to: -26, alpha: 1 - seg(u, 0.5, 0.62) };
  } else if (move === "overhead") {
    const air = seg(u, 0.12, 0.52);
    p.dz = Math.sin(air * Math.PI) * 18;
    p.dx = lerp(0, 20, easeOut(air)) * (u < 0.52 ? 1 : 1 - seg(u, 0.6, 1));
    p.sword = u < 0.35 ? lerp(0.2, -2.7, easeOut(u / 0.35)) : u < 0.52 ? lerp(-2.7, 0.4, seg(u, 0.35, 0.52)) : lerp(0.4, 0.2, seg(u, 0.52, 1));
    if (u > 0.35 && u < 0.62) p.trail = { kind: "arc", from: -2.7, to: Math.min(0.4, p.sword), alpha: 1 - seg(u, 0.52, 0.62) };
  } else {
    const spin = easeOut(seg(u, 0.2, 0.62));
    p.rot = spin * Math.PI * 2;
    p.dx = Math.sin(seg(u, 0.2, 0.8) * Math.PI) * 12;
    p.sword = u > 0.15 && u < 0.7 ? 1.3 : 0.2;
    if (u > 0.25 && u < 0.7) p.trail = { kind: "arc", from: -Math.PI, to: Math.PI, alpha: 0.6 * (1 - seg(u, 0.55, 0.7)) };
  }
  return p;
}

/** Where the enemy is through its attack; v runs 0..1. It faces -x, so toward the fighter is -dx. */
function enemyPose(attack: string, v: number, gap: number): EnemyPose {
  const e: EnemyPose = { dx: 0, dz: 0, sx: 1, sy: 1, rot: 0 };
  const reach = gap - 34;
  if (attack === "pounce") {
    if (v < 0.35) {
      e.dx = 7 * easeOut(v / 0.35);
      e.sx = 1 - 0.12 * (v / 0.35);
      e.sy = 1 + 0.06 * (v / 0.35);
    } else if (v < 0.55) {
      const k = seg(v, 0.35, 0.55);
      e.dx = lerp(7, -reach, k);
      e.dz = Math.sin(k * Math.PI) * 22;
      e.sx = 1.12;
    } else {
      const k = seg(v, 0.55, 1);
      e.dx = lerp(-reach, 0, easeOut(k));
      e.dz = Math.sin(k * Math.PI) * 8;
    }
  } else if (attack === "charge") {
    if (v < 0.38) {
      e.dx = 14 * easeOut(v / 0.38);
      e.rot = Math.sin(v * 60) * 0.05; // pawing the ground
    } else if (v < 0.55) {
      e.dx = lerp(14, -reach + 4, seg(v, 0.38, 0.55) ** 2);
      e.sx = 1.08;
    } else {
      e.dx = lerp(-reach + 4, 0, easeOut(seg(v, 0.55, 1)));
      e.rot = Math.sin(seg(v, 0.55, 0.7) * Math.PI) * 0.15;
    }
  } else if (attack === "bite") {
    const snap = (at: number) => Math.max(0, 1 - Math.abs(v - at) / 0.1);
    e.dx = -reach * 0.75 * Math.max(snap(0.3), snap(0.55));
    e.rot = Math.sin(v * 40) * 0.08 * (v < 0.7 ? 1 : 0);
  } else if (attack === "slam") {
    if (v < 0.45) {
      const k = easeOut(v / 0.45);
      e.dx = -6 * k;
      e.sx = e.sy = 1 + 0.16 * k;
      e.dz = 6 * k;
    } else if (v < 0.55) {
      const k = seg(v, 0.45, 0.55);
      e.dx = lerp(-6, -16, k);
      e.sx = e.sy = lerp(1.16, 0.92, k);
      e.dz = lerp(6, 0, k);
    } else {
      const k = easeOut(seg(v, 0.55, 1));
      e.dx = lerp(-16, 0, k);
      e.sx = e.sy = lerp(0.92, 1, k);
    }
  } else if (attack === "cast") {
    e.dx = v < 0.4 ? 5 * easeOut(v / 0.4) : lerp(5, 0, seg(v, 0.4, 1));
    e.sx = e.sy = v < 0.4 ? 1 + 0.06 * (v / 0.4) : 1;
  } else if (attack === "breath") {
    e.dx = v < 0.3 ? 8 * easeOut(v / 0.3) : v < 0.78 ? lerp(8, -6, seg(v, 0.3, 0.45)) : lerp(-6, 0, seg(v, 0.78, 1));
    e.sx = e.sy = v < 0.3 ? 1 + 0.08 * (v / 0.3) : 1;
  }
  return e;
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
}

export interface Hit {
  skill: string;
}

const MAX_PARTICLES = 900;
const MAX_FLOATERS = 90;
const MAX_VISIBLE_HELPERS = 6;
/** When an overhead blow lands, as a fraction of its cycle. */
const STRIKE_AT = 0.62;
/** Miners' picks: drawn scale, and how far the point sits along and out from the handle. */
const PICK_SCALE = 1.15;
const PICK_X = PICK_TIP_X * 24 * PICK_SCALE;
const PICK_Y = PICK_TIP_Y * 14 * PICK_SCALE;

/**
 * An overhead blow (pick, hammer) seen from above. The tool swings through a vertical arc,
 * so its visible length is cos(angle): it shortens as it goes up, points back over the head
 * at the top, and snaps out to full length as it comes down. Lands at STRIKE_AT.
 */
function overhead(u: number): { reach: number; lean: number } {
  let theta: number;
  let lean: number;
  if (u < 0.45) {
    const k = u / 0.45;
    theta = lerp(0.2, 2.4, k * k * (3 - 2 * k));
    lean = lerp(2, -3, k);
  } else if (u < 0.52) {
    theta = 2.4;
    lean = -3;
  } else if (u < STRIKE_AT) {
    const k = (u - 0.52) / (STRIKE_AT - 0.52);
    theta = lerp(2.4, 0.2, k * k);
    lean = lerp(-3, 3, k * k);
  } else {
    theta = 0.2;
    lean = lerp(3, 2, (u - STRIKE_AT) / (1 - STRIKE_AT));
  }
  return { reach: Math.cos(theta), lean };
}
const RING_SPOTS = [0, -0.7, 0.7, -1.4, 1.4, Math.PI];
// world units that should fit on screen
const VIEW_W = 640;
const VIEW_H = 460;
const CAMPFIRE = { x: 600, y: 440 };
/** seal-shop banners stand in the gaps between the fire's paths (angles in radians) */
const BANNERS = [62, 190, 240].map((d) => (d * Math.PI) / 180);
const STATUE = { x: CAMPFIRE.x + Math.cos((118 * Math.PI) / 180) * 165, y: CAMPFIRE.y + Math.sin((118 * Math.PI) / 180) * 165 };
const BOUNDS = { x0: -200, y0: -320, x1: 1400, y1: 1160 };
const ZOOM_KEY = "kindlewood.zoom";
const MIN_ZOOM = 0.55;
const MAX_ZOOM = 2.2;
/** Area the baked ground covers: the map plus enough margin for the camera's edge views. */
const GROUND = { x0: BOUNDS.x0 - 320, y0: BOUNDS.y0 - 280, x1: BOUNDS.x1 + 320, y1: BOUNDS.y1 + 280 };
/** Ground pixels per world unit; more is sharper up close but costs memory, so phones get less. */
const GROUND_RES = typeof innerWidth === "number" && innerWidth > 820 ? 1.25 : 1;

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

const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** How dark the camp is (0 day .. ~0.55 deep night), from local time. */
/** Layers that stand up off the ground and so throw a shadow. */
const CASTS = /^(work:|seals$)|:(pile|cart|rack|planks|crucibles|rim|crops|meadow|hearth|cauldron)$/;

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
  /** `site` trees stand on a station's spot and come down once any of those stations is built */
  private decor: { x: number; y: number; frame: string; sc: number; rot: number; site?: string[]; work?: string }[] = [];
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
  private sprites = new Sprites();
  /** layer repaints still allowed this frame, so they spread out instead of landing together */
  private layerBudget = 0;
  private lastSwing: Record<string, number[]> = {};
  private fpsFrames = 0;
  private fpsTime = 0;
  private dark = 0;
  private darkCheckedAt = -1;
  private lunge = { player: 0, enemy: 0 };
  private enemyPop = 1;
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
      if (ctx !== live || (name !== "flame" && name !== "spark") || this.lowFx) return;
      bloom.setTransform(ctx.getTransform());
      bloom.globalAlpha = ctx.globalAlpha;
      this.atlas.paint(bloom, name, x, y, sc * 1.15, rot, a);
    };
    for (let i = 0; i < 4; i++)
      this.shadows.push({ x: BOUNDS.x0 + Math.random() * 1600, y: BOUNDS.y0 + i * 380, s: 1.2 + Math.random() * 0.8, v: 6 + Math.random() * 6 });
    this.bakeGround();
    this.placeDecor();
    this.watch(this.atlas.canvas);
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
    const pine = this.atlas.frames.get("canopy_pine");
    const atlasGone = !pine || blank(this.atlas.canvas, pine.x + pine.w / 2, pine.y + pine.h / 2);
    const groundGone = !!this.ground && blank(this.ground, this.ground.width / 2, this.ground.height / 2);
    const old = { atlas: this.atlas.canvas, ground: this.ground };
    if (atlasGone) {
      const next = new Atlas();
      next.echo = this.atlas.echo;
      this.atlas = next;
      this.watch(next.canvas);
    }
    if (groundGone) this.bakeGround();
    this.gpu.dropLayers();
    this.sprites.clear();
    if (atlasGone) forget(old.atlas);
    if (groundGone && old.ground) forget(old.ground);
    reuploadAll();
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
    this.baseZoom = clamp(Math.min((this.W - this.inset.right) / VIEW_W, (this.H - this.inset.bottom) / VIEW_H), 0.4, 2.2);
    this.zoom = this.baseZoom * this.userZoom;
    this.clampCam(this.cam);
    this.clampCam(this.camTarget);
  }

  setQuality(q: Quality): void {
    if (q === this.quality) return;
    this.quality = q;
    this.lowFx = !TIERS[q].fx;
    this.gpu.dropLayers();
    this.sprites.clear();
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
    const l = this.gpu.layer(id);
    const tier = TIERS[this.quality];
    const every = kind === "still" ? (key === undefined ? 2 : Infinity) : kind === "sway" ? tier.sway : tier.crew;
    const detail = this.gpu.layerDetail();
    // zoomed well past what it was built for: rebuild so curves and text stay crisp
    const soft = detail > l.builtDetail * 1.4;
    const must = !l.built || l.key !== key;
    const due = must || soft || this.time - l.at >= every;
    // only the heavier art waits its turn; crews are small
    const budgeted = kind !== "crew";
    if (must || (due && (!budgeted || this.layerBudget > 0))) {
      if (budgeted && !must) this.layerBudget--;
      l.run.begin();
      const main = this.ctx;
      this.ctx = l.run.ctx as unknown as CanvasRenderingContext2D;
      try {
        this.sprites.scale = Math.min(4, Math.ceil(detail * 2) / 2);
        draw({ ctx: this.ctx, atlas: this.atlas, time: this.time, sprites: this.sprites });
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

  /** Zoom that fits the camp; the player's zoom multiplies this. */
  private baseZoom = 1;
  /** Player zoom, kept between visits (it's a view preference, not part of the save). */
  userZoom = clamp(Number(localStorage.getItem(ZOOM_KEY)) || 1, MIN_ZOOM, MAX_ZOOM);

  /** Zoom by `factor`, keeping the world point under screen (sx, sy) where it is. */
  zoomAt(factor: number, sx = this.W / 2, sy = this.H / 2): void {
    const next = clamp(this.userZoom * factor, MIN_ZOOM, MAX_ZOOM);
    if (next === this.userZoom) return;
    const before = this.toWorld(sx, sy);
    this.userZoom = next;
    this.zoom = this.baseZoom * next;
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
    const hw = this.W / 2 / this.zoom;
    const hh = this.H / 2 / this.zoom;
    // the panel covers the right or bottom edge, so let the map slide that much further to bring those stations into view
    const ex = this.inset.right / this.zoom;
    const ey = this.inset.bottom / this.zoom;
    // zoomed out past the map's size: keep it centred rather than pinned to a corner
    c.x = hw * 2 >= BOUNDS.x1 - BOUNDS.x0 + ex ? (BOUNDS.x0 + BOUNDS.x1 + ex) / 2 : clamp(c.x, BOUNDS.x0 + hw, BOUNDS.x1 - hw + ex);
    c.y = hh * 2 >= BOUNDS.y1 - BOUNDS.y0 + ey ? (BOUNDS.y0 + BOUNDS.y1 + ey) / 2 : clamp(c.y, BOUNDS.y0 + hh, BOUNDS.y1 - hh + ey);
  }

  /** Drag the map by a screen-space delta. */
  pan(dx: number, dy: number): void {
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
      this.burst(at.x, at.y, "spark", 16, 150, 180, 0.8, 1);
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
      const node = currentNode(s, "forestry");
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
        this.rings.push({ x: fx, y: fy, life: 0, max: 1, color: "rgba(220,245,255,0.6)", radius: 26 });
      }
    } else if (ev.kind === "oreGlint") {
      const ore = currentNode(s, "mining")?.item;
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
      ctx.fillStyle = "#3a2616";
      for (const dy of [-17, 17]) ctx.fillRect(x - 18, y + dy - 3, 14, 6);
      ctx.fillStyle = "#7a5230";
      ctx.fillRect(x - 32, y - 14, 58, 28);
      ctx.fillStyle = "#e8dcc0";
      ctx.beginPath();
      ctx.roundRect(x - 30, y - 13, 46, 26, 9);
      ctx.fill();
      ctx.strokeStyle = "rgba(120,90,60,0.5)";
      ctx.lineWidth = 1.5;
      for (const dx of [-18, -6, 6]) {
        ctx.beginPath();
        ctx.moveTo(x + dx, y - 13);
        ctx.lineTo(x + dx, y + 13);
        ctx.stroke();
      }
      ctx.strokeStyle = "#5a3a22";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 26, y - 6);
      ctx.lineTo(x + 44, y - 4);
      ctx.moveTo(x + 26, y + 6);
      ctx.lineTo(x + 44, y + 4);
      ctx.stroke();
      this.atlas.draw(ctx, "trader", x + 14, y + 30, 1, -Math.PI / 2);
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
    add("forestry", "joinery", [{ x: 600, y: 300 }], TREE_R + 20, 90);
    add("mining", "smithing", [{ x: 600, y: 600 }], ROCK_R + 30, 120);
    // round the campfire, not through it
    add("fishing", "combat", [{ x: 720, y: 640 }, { x: 720, y: 300 }], 110, ARENA_R + 16);
    for (const [ri, r] of routes.entries()) {
      const legs: number[] = [];
      let total = 0;
      for (let i = 1; i < r.path.length; i++) {
        const l = Math.hypot(r.path[i].x - r.path[i - 1].x, r.path[i].y - r.path[i - 1].y);
        legs.push(l);
        total += l;
      }
      const count = Math.min(3, 1 + Math.floor(helperCount(s, r.from) / 4));
      const speed = 38;
      const trip = (total * 2) / speed;
      for (let k = 0; k < count; k++) {
        // out loaded, back empty
        const u = ((this.time / trip + k / count + ri * 0.13) % 1) * 2;
        const out = u < 1;
        let d = (out ? u : 2 - u) * total;
        let i = 0;
        while (i < legs.length - 1 && d > legs[i]) d -= legs[i++];
        const p0 = r.path[i];
        const p1 = r.path[i + 1];
        const f = legs[i] ? d / legs[i] : 0;
        let dir = Math.atan2(p1.y - p0.y, p1.x - p0.x);
        if (!out) dir += Math.PI;
        const step = Math.sin(this.time * 9 + k * 2);
        const x = p0.x + (p1.x - p0.x) * f + Math.cos(dir + Math.PI / 2) * step * 1.2;
        const y = p0.y + (p1.y - p0.y) * f + Math.sin(dir + Math.PI / 2) * step * 1.2;
        this.atlas.draw(ctx, "softshadow", x + 3, y + 5, 0.32);
        this.atlas.draw(ctx, "porter", x, y, 0.9, dir + step * 0.06);
        // the load sits on the shoulder, out in front of the head
        if (out && r.item) {
          const lx = x + Math.cos(dir) * 5 + Math.cos(dir + Math.PI / 2) * 3;
          const ly = y + Math.sin(dir) * 5 + Math.sin(dir + Math.PI / 2) * 3;
          const frame = r.from === "fishing" ? `fish_${currentNode(s, "fishing")?.id}` : `chip_${r.item}`;
          this.atlas.draw(ctx, frame, lx, ly, r.from === "fishing" ? 0.8 : 1.9, dir + Math.PI / 2);
        }
      }
    }
  }

  /** Visitors with orders wait by the fire; one with an order you can fill has a "!" over them. */
  private drawVisitors(s: GameState): void {
    const ctx = this.ctx;
    s.orders.open.forEach((o, i) => {
      const { x, y } = Scene.visitorSpot(i);
      const face = Math.atan2(CAMPFIRE.y - y, CAMPFIRE.x - x);
      const bob = Math.sin(this.time * 1.6 + i * 2) * 0.05;
      this.atlas.draw(ctx, "softshadow", x + 3, y + 5, 0.35);
      this.atlas.draw(ctx, `visitor_${"abc"[o.id % 3]}`, x, y, 1, face + bob);
      if (s.inventory[o.item]?.gte(o.qty)) {
        const k = 1 + Math.sin(this.time * 4) * 0.1;
        this.outlined("!", x, y - 22 - Math.abs(Math.sin(this.time * 3)) * 3, "#ffd24a", 16 * k);
      }
    });
  }

  static visitorSpot(i: number): { x: number; y: number } {
    // upper left of the fire, clear of the woodpile and the side panel
    const a = -2.5 + i * 0.5;
    return { x: CAMPFIRE.x + Math.cos(a) * 72, y: CAMPFIRE.y + Math.sin(a) * 52 };
  }

  /** True when a tap lands on one of the waiting visitors. */
  visitorHit(sx: number, sy: number, s: GameState): boolean {
    const p = this.toWorld(sx, sy);
    return s.orders.open.some((_, i) => {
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
    if (s.settings.particles) this.burst(w.x, w.y - 20, "poof", 24, 160, 100, 1.2, 1.6, 0);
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

  /** Path lanterns sit partway along each open path, on its right-hand side. */
  private lanternSpots(s: GameState): { x: number; y: number }[] {
    const out: { x: number; y: number }[] = [];
    for (const sk of skills) {
      if (!skillUnlocked(s, sk.id)) continue;
      const dx = sk.station.x - CAMPFIRE.x;
      const dy = sk.station.y - CAMPFIRE.y;
      const len = Math.hypot(dx, dy);
      const k = Math.min(0.62, 230 / len);
      out.push({ x: CAMPFIRE.x + dx * k - (dy / len) * 34, y: CAMPFIRE.y + dy * k + (dx / len) * 34 });
    }
    return out;
  }

  private drawSealDecor(s: GameState): void {
    const lanterns = sealLevel(s, "lanterns") > 0 ? this.lanternSpots(s) : [];
    const banners = sealLevel(s, "banners") > 0;
    const statue = sealLevel(s, "statue") > 0;
    if (!lanterns.length && !banners && !statue) return;
    const R = 300;
    this.layer("seals", CAMPFIRE.x - R, CAMPFIRE.y - R, CAMPFIRE.x + R, CAMPFIRE.y + R, "sway", ({ ctx, time }) => {
      for (const p of lanterns) drawLantern(ctx, p.x, p.y, time);
      if (banners) BANNERS.forEach((a, i) => drawBanner(ctx, CAMPFIRE.x + Math.cos(a) * 150, CAMPFIRE.y + Math.sin(a) * 150 * 0.9, time, i % 2 ? "#3d6aa8" : "#b8402e"));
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
    g.fillStyle = "#5f9e3c";
    g.fillRect(x0, y0, w, h);
    const patch = ["#4e8a32", "#6fae44", "#7db94c", "#568f36", "#8bbf55", "#4a7f30"];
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
    const dirtBlob = (x: number, y: number, rad: number, col: string, alpha: number) => {
      g.globalAlpha = alpha;
      g.fillStyle = col;
      g.beginPath();
      blobPath(g, x, y, rad, r, 9, 0.35);
      g.fill();
    };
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
    // three passes: a dark worn edge, the dirt, then a dusty middle
    for (const [col, grow, alpha] of [["#6b5331", 1.12, 0.45], ["#a07a4c", 1, 1]] as const) {
      for (const [ax, ay, bx, by] of paths) {
        const len = Math.hypot(bx - ax, by - ay);
        for (let d = 0; d < len; d += 9) {
          const t = d / len;
          const wob = Math.sin(t * 9 + ax * 0.01) * 6;
          dirtBlob(ax + (bx - ax) * t + wob * 0.5, ay + (by - ay) * t + wob * 0.4, (15 + r() * 4) * grow, col, alpha);
        }
      }
      // each clearing is one smooth, slightly lumpy shape per pass, not a pile of circles
      for (const [x, y, rx, ry] of clearings) {
        g.globalAlpha = alpha;
        g.fillStyle = col;
        g.beginPath();
        blobPath(g, x, y, rx * grow, rnd(Math.floor(x + y)), 13, 0.16, ry / rx);
        g.fill();
      }
    }
    // sun-baked middles fade out softly instead of ending in a ring
    for (const [x, y, rx, ry] of clearings) {
      const grd = g.createRadialGradient(x - rx * 0.1, y - ry * 0.1, 0, x, y, rx * 0.8);
      grd.addColorStop(0, "rgba(206,170,118,0.55)");
      grd.addColorStop(1, "rgba(206,170,118,0)");
      g.globalAlpha = 1;
      g.fillStyle = grd;
      g.beginPath();
      g.ellipse(x, y, rx * 0.8, ry * 0.8, 0, 0, Math.PI * 2);
      g.fill();
      // grass creeping over the rim
      g.globalAlpha = 0.85;
      g.strokeStyle = "#5a9638";
      g.lineWidth = 1.2;
      g.lineCap = "round";
      g.beginPath();
      for (let i = 0; i < 260; i++) {
        const a = r() * Math.PI * 2;
        const k = 1.0 + r() * 0.12;
        const ex = x + Math.cos(a) * rx * k;
        const ey = y + Math.sin(a) * ry * k;
        g.moveTo(ex, ey);
        g.lineTo(ex - Math.cos(a) * (3 + r() * 6), ey - Math.sin(a) * (3 + r() * 6) - 1.5);
      }
      g.stroke();
      g.globalAlpha = 1;
    }
    for (const [ax, ay, bx, by] of paths) {
      const len = Math.hypot(bx - ax, by - ay);
      for (let d = 0; d < len; d += 14) {
        const t = d / len;
        dirtBlob(ax + (bx - ax) * t, ay + (by - ay) * t, 6 + r() * 4, "#c39d68", 0.35);
      }
    }
    g.globalAlpha = 1;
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
      g.fillStyle = r() < 0.5 ? "rgba(90,66,40,0.55)" : "rgba(214,190,150,0.6)";
      g.beginPath();
      g.ellipse(x, y, 1.2 + r() * 2.2, 1 + r() * 1.4, r() * 3, 0, Math.PI * 2);
      g.fill();
    }

    // grass tufts: batched by tone so it's a handful of strokes, not thousands
    const tones = ["#3f7228", "#4d8a30", "#7ab548", "#97c95e"];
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
    g.lineWidth = 1.1;
    tones.forEach((t, i) => {
      g.strokeStyle = t;
      g.globalAlpha = 0.7;
      g.stroke(blades[i]);
    });
    g.globalAlpha = 1;
    // grass creeping over the path edges
    for (const [ax, ay, bx, by] of paths) {
      const len = Math.hypot(bx - ax, by - ay);
      const nx = -(by - ay) / len;
      const ny = (bx - ax) / len;
      g.strokeStyle = "#5a9638";
      g.beginPath();
      for (let d = 0; d < len; d += 3) {
        for (const side of [-1, 1]) {
          if (r() < 0.5) continue;
          const t = d / len;
          const ex = ax + (bx - ax) * t + nx * side * (17 + r() * 4);
          const ey = ay + (by - ay) * t + ny * side * (17 + r() * 4);
          if (clearings.some(([cx, cy, rx, ry]) => ((ex - cx) / rx) ** 2 + ((ey - cy) / ry) ** 2 < 1.05)) continue;
          g.moveTo(ex, ey);
          g.lineTo(ex - nx * side * (3 + r() * 5), ey - ny * side * (3 + r() * 5) - 2);
        }
      }
      g.stroke();
    }
    // wildflowers in little clumps
    const petals = ["#f4e27a", "#fbfbf2", "#e98fb4", "#a9c8f0", "#f2a65a"];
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
        g.arc(fx + 0.6, fy + 0.8, 1.9, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = col;
        g.beginPath();
        g.arc(fx, fy, 1.7, 0, Math.PI * 2);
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
    gg.lineWidth = 1.1;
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
        gg.arc(fx + 0.6, fy + 0.8, 1.9, 0, Math.PI * 2);
        gg.fill();
        gg.fillStyle = col;
        gg.beginPath();
        gg.arc(fx, fy, 1.7, 0, Math.PI * 2);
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

  /** Forest filling the map, kept clear of stations and the paths to them. */
  private placeDecor(): void {
    const r = rnd(7);
    const kinds = ["pine", "pine", "birch", "oak", "pine", "maple"];
    const nearPath = (x: number, y: number, st: { x: number; y: number }) => {
      const ax = CAMPFIRE.x;
      const ay = CAMPFIRE.y;
      const t = clamp(((x - ax) * (st.x - ax) + (y - ay) * (st.y - ay)) / ((st.x - ax) ** 2 + (st.y - ay) ** 2), 0, 1);
      return Math.hypot(x - (ax + t * (st.x - ax)), y - (ay + t * (st.y - ay))) < 60;
    };
    for (let y = BOUNDS.y0; y < BOUNDS.y1 + 60; y += 70) {
      for (let x = BOUNDS.x0; x < BOUNDS.x1 + 60; x += 70) {
        const px = x + (r() - 0.5) * 50;
        const py = y + (r() - 0.5) * 50;
        const keep = r() >= 0.25;
        const kind = kinds[Math.floor(r() * kinds.length)];
        const sc = 0.3 + r() * 0.22;
        const rot = r() * Math.PI * 2;
        if (!keep || Math.hypot(px - CAMPFIRE.x, py - CAMPFIRE.y) < 210) continue;
        // a spot a station will need gets trees too, cleared when it's built
        const site = skills.filter((s) => Math.hypot(px - s.station.x, py - s.station.y) < 210 || nearPath(px, py, s.station)).map((s) => s.id);
        // great works get their ground cleared once they open
        // long buildings need a wider clearing than tall ones
        const work = WORKS.find((w) => Math.hypot((px - w.x) / (w.id === "hall" || w.id === "greenhouse" ? 1.6 : 1), py - (w.y - 30)) < WORK_RADIUS + 20)?.id;
        this.decor.push({ x: px, y: py, frame: `canopy_${kind}`, sc, rot, ...(site.length ? { site } : {}), ...(work ? { work } : {}) });
      }
    }
  }

  // ---------- effects ----------

  private spawn(p: Partial<Particle> & { x: number; y: number; frame: string }): void {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push({ z: 0, vx: 0, vy: 0, vz: 0, g: 600, life: 0, max: 1, rot: 0, vr: 0, scale: 1, ...p });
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
        this.rings.push({ x: p.x, y: p.y, life: 0, max: 0.7, color: "rgba(220,245,255,0.9)", radius: 30 });
        this.burst(p.x, p.y, "drop", 10, 90, 220, 0.8, 1.2);
        this.spawn({ x: p.x, y: p.y, z: 2, vx: (st.x - p.x) * 0.6, vy: -20, vz: 260, g: 520, max: 1, frame: `fish_${currentNode(s, skill)?.id}`, vr: 6, scale: 1.4 });
      } else {
        this.burst(p.x, p.y, `chip_${item}`, 8, 160, 220, 1.1, 1.3);
        if (kind === "tree") {
          const node = currentNode(s, skill);
          for (let i = 0; i < 4; i++) {
            const a = Math.random() * Math.PI * 2;
            const d = Math.random() * TREE_R * 0.8;
            this.spawn({ x: st.x + Math.cos(a) * d, y: st.y + Math.sin(a) * d, z: 30, vx: (Math.random() - 0.5) * 40, vy: 10 + Math.random() * 20, g: 25, max: 2.4, frame: `leaf_${node?.id ?? "pine"}`, vr: (Math.random() - 0.5) * 4, scale: 1.4 });
          }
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
    if (s.settings.particles) this.burst(p.x, p.y, "spark", 14, 180, 160, 0.6, 1);
    if (s.settings.floatingText) {
      this.float(text, p.x, p.y - 22, "#ffe2b0", 17);
      this.float(`+${fmt(xp, s.settings.notation)} XP`, p.x, p.y, "#9be58a", 14);
    }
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
    if (counter) {
      const { ex: cx, ey: cy } = this.arenaSpots();
      this.rings.push({ x: cx, y: cy, life: 0, max: 0.6, color: "#9be3ff", radius: 70 });
      this.float("Counter!", cx, cy - 60, "#9be3ff", 18, 1.2);
    }
    // a tap is its own blow, so the bar can catch up straight away
    this.hp.sync = true;
    const { ex, ey } = this.arenaSpots();
    if (s.settings.particles) this.burst(ex, ey, "spark", 8, 140, 120, 0.4, 1);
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
    if (tier) this.rings.push({ x: ex, y: ey, life: -0.2, max: 0.8 * big, color: "#fff", radius: 50 * big });
    if (s.settings.particles) this.burst(ex, ey, "spark", Math.round(20 * big * big), 160 * big, 200, 0.9, 1.2);
    this.float(text, ex, ey - 40, color, Math.round(20 * Math.sqrt(big)), 2 * big);
  }

  sold(s: GameState, gold: Decimal): void {
    const { x, y } = this.toWorld(this.W * 0.5, this.H * 0.2);
    if (s.settings.particles) this.burst(x, y, "coin", 16, 200, 300, 1.2, 1.3);
    if (s.settings.floatingText) this.float(`+${fmt(gold, s.settings.notation)} gold`, x, y, "#ffd24a", 20);
  }

  levelUp(s: GameState, skill: string, label: string, color: string): void {
    const { x, y } = this.station(skill);
    this.rings.push({ x, y, life: 0, max: 0.9, color, radius: 220 });
    this.rings.push({ x, y, life: -0.15, max: 0.9, color: "#fff", radius: 150 });
    if (s.settings.particles)
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const v = 200 + Math.random() * 160;
        this.spawn({ x, y, z: 10, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 120, g: 200, max: 1.1, frame: "spark", scale: 1 + Math.random() });
      }
    this.floaters.push({ text: label, x, y: y - 30, vy: -30, life: 0, max: 2.2, color, size: 26 });
  }

  built(s: GameState, skill: string | undefined, label: string): void {
    const p = skill ? this.station(skill) : CAMPFIRE;
    this.rings.push({ x: p.x, y: p.y, life: 0, max: 1, color: "#ffe2b0", radius: 200 });
    if (s.settings.particles) this.burst(p.x, p.y, "poof", 16, 120, 80, 1, 1.4, 0);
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
        this.spawn({ x, y, z: 10, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 200 + Math.random() * 200, g: 140, max: 1.6 + Math.random(), frame: "spark", scale: 1 + Math.random() * 1.5 });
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
    this.fireDt = dt;
    this.fpsFrames++;
    this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      this.fps = this.fpsFrames / this.fpsTime;
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }
    if (this.time - this.darkCheckedAt > 30 || this.darkCheckedAt < 0) {
      const d = new Date();
      this.dark = darkness(d.getHours() + d.getMinutes() / 60);
      this.darkCheckedAt = this.time;
      // no fade on first load: start the fire already in the right state
      if (this.fireLit < 0) this.fireLit = this.dark > 0 ? 1 : 0;
    }
    for (const k of Object.keys(this.shake)) this.shake[k] = Math.max(0, this.shake[k] - dt * 4);
    this.lunge.player = Math.max(0, this.lunge.player - dt * 4);
    this.lunge.enemy = Math.max(0, this.lunge.enemy - dt * 4);
    this.enemyPop = Math.min(1, this.enemyPop + dt * 2.5);
    this.follow(s, dt);
    this.fireBoost = 1 + Math.min(0.8, Math.log2(1 + s.prestige.embersEarned.toNumber()) * 0.06);

    this.layerBudget = TIERS[this.quality].budget;
    const z = this.zoom;
    this.gpu.beginFrame(dt);
    this.gpu.setCamera(z, this.cam.x, this.cam.y, this.W, this.H);
    this.gpu.bloom = !this.lowFx;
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
    const all = () => true;
    this.layer(
      "ground",
      GROUND.x0,
      GROUND.y0,
      GROUND.x1,
      GROUND.y1,
      "still",
      (p) => {
        if (this.ground) p.ctx.drawImage(this.ground, GROUND.x0, GROUND.y0, GROUND.x1 - GROUND.x0, GROUND.y1 - GROUND.y0);
        this.drawCovers(p.ctx, s, all);
        this.drawGround(p.ctx);
      },
      sites,
    );

    // shadows lie on the ground, under everything that throws them
    this.gpu.shadows = !this.lowFx;
    const sun = this.sun();
    this.gpu.placeShadows(sun.dx, sun.dy, sun.a);

    const mods = computeMods(s);
    for (const sk of skills) {
      const st = sk.station;
      if (!visible(st.x, st.y, 260)) continue;
      // nothing shows for a station until its building is up
      if (skillUnlocked(s, sk.id)) this.drawStation(s, sk, mods);
    }
    this.drawFire(ctx, CAMPFIRE.x, CAMPFIRE.y, false);
    this.drawPorters(s);
    this.drawVisitors(s);

    this.drawWorks(s, visible);
    this.drawSealDecor(s);

    // the forest stands over everything on the ground; trees go as sites and works clear them
    this.layer("decor", GROUND.x0, GROUND.y0, GROUND.x1, GROUND.y1, "still", (p) => this.drawDecor(p.ctx, s, all), sites + Object.keys(s.works).sort().join(","));

    this.drawSmoke(ctx, dt);

    for (const c of this.lowFx ? [] : this.shadows) {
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
    this.gpu.placeGlow();

    if (this.campEvent) this.drawCampEvent(ctx, s, dt);
    this.drawLabels(s);
    this.drawRings(ctx, dt);
    this.drawFloaters(ctx, dt);

    this.gpu.endFrame();
  }

  /** Grass over locked stations, then built ones' dirt back on top where a neighbour's grass overlaps. */
  private drawCovers(ctx: CanvasRenderingContext2D, s: GameState, visible: (x: number, y: number, r: number) => boolean): void {
    const covered = skills.filter((sk) => !skillUnlocked(s, sk.id));
    if (!covered.length) return;
    for (const pass of [false, true]) {
      for (const sk of skills) {
        const c = this.covers.get(sk.id);
        if (!c || covered.includes(sk) === pass || !visible(c.x + c.w / 2, c.y + c.h / 2, Math.max(c.w, c.h) / 2)) continue;
        ctx.drawImage(pass ? c.dirt : c.img, c.x, c.y, c.w, c.h);
      }
    }
  }

  private drawDecor(ctx: CanvasRenderingContext2D, s: GameState, visible: (x: number, y: number, r: number) => boolean): void {
    for (const d of this.decor) {
      if (!visible(d.x, d.y, 100) || d.site?.some((id) => skillUnlocked(s, id)) || (d.work && s.works[d.work])) continue;
      this.atlas.draw(ctx, "softshadow", d.x + 14 * d.sc, d.y + 18 * d.sc, d.sc * 2.15);
      this.atlas.draw(ctx, d.frame, d.x, d.y, d.sc, d.rot);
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
    const d = new Date();
    const f = clamp((d.getHours() + d.getMinutes() / 60 - 6) / 14, 0, 1);
    const long = Math.abs(f - 0.5) * 2;
    return { dx: -10 + 36 * f, dy: 12 + 9 * long, a: 0.36 * (1 - (this.dark / 0.55) * 0.6) };
  }

  /**
   * Night: every light goes into a light map that's multiplied over the camp, so the ground
   * and buildings round a fire are really lit rather than just washed over.
   */
  private nightLights(s: GameState): void {
    const d = this.dark / 0.55;
    const mix = (day: number, night: number) => Math.round(day + (night - day) * d);
    this.gpu.placeLightMap((mix(255, 92) << 16) | (mix(255, 104) << 8) | mix(255, 158));
    const flick = 1 + Math.sin(this.time * 11) * 0.05 + Math.sin(this.time * 17.3) * 0.04;
    // lights sit at a spot on the ground and a height above it; the height sets how long the shadows run
    const L = (x: number, y: number, r: number, color: number, a: number, o: LightOpts = {}) => this.gpu.light(x, y, r, color, a * d, o);
    this.gpu.lightSteps = this.lowFx ? 0 : this.quality >= 2 ? 24 : 16;
    this.placeOccluders(s);
    if (this.fireLit > 0) {
      L(CAMPFIRE.x, CAMPFIRE.y, 330 * this.fireBoost * flick, 0xff9f58, this.fireLit * 0.9, { h: 26, skip: 16 });
      L(CAMPFIRE.x, CAMPFIRE.y, 110 * flick, 0xffc890, this.fireLit * 0.45, { h: 26, skip: 16 });
    }
    for (const sk of skills) {
      if (!skillUnlocked(s, sk.id)) continue;
      const { x, y, kind } = sk.station;
      if (kind === "forge") L(x - 40, y, 210 * flick, 0xff9a50, 1, { h: 30 });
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
    if (sealLevel(s, "lanterns") > 0) for (const p of this.lanternSpots(s)) L(p.x + 8, p.y, 95 * flick, 0xffc878, 0.9, { h: 28, skip: 6 });
    if (sealLevel(s, "statue") > 0) L(STATUE.x + 12, STATUE.y, 80, 0xd8e8ff, 0.7, { h: 62, skip: 18 });
  }

  /** The height map lights trace through: forest, the big tree and rocks, the tent, and the works. */
  private placeOccluders(s: GameState): void {
    const open = skills.filter((sk) => skillUnlocked(s, sk.id)).map((sk) => sk.id);
    const stages = WORKS.map((w) => s.works[w.id]?.stage ?? 0);
    const statue = sealLevel(s, "statue") > 0;
    const key = `${open.join(",")}|${stages.join(",")}|${statue}`;
    const list: Occluder[] = [];
    for (const d of this.decor) {
      if (d.site?.some((id) => open.includes(id)) || (d.work && s.works[d.work])) continue;
      list.push({ x: d.x, y: d.y, rx: 82 * d.sc, ry: 82 * d.sc, z: 64 + 70 * d.sc });
    }
    for (const sk of skills) {
      if (!open.includes(sk.id)) continue;
      const { x, y, kind } = sk.station;
      if (kind === "tree") list.push({ x, y, rx: TREE_R * 0.85, ry: TREE_R * 0.85, z: 130 });
      else if (kind === "rock") list.push({ x, y, rx: ROCK_R * 0.8, ry: ROCK_R * 0.7, z: 46 });
    }
    list.push({ x: CAMPFIRE.x + 68, y: CAMPFIRE.y - 122, rx: 40, ry: 30, z: 40 });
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

  /** Halos on the lamps themselves, so each one reads as lit even inside the campfire's light. */
  private nightGlows(ctx: CanvasRenderingContext2D, s: GameState): void {
    ctx.globalAlpha = 0.7 * Math.min(1, this.dark / 0.55);
    const forge = skills.find((k) => k.station.kind === "forge");
    if (forge && skillUnlocked(s, forge.id)) this.glow(ctx, forge.station.x - 40, forge.station.y, 1.2);
    for (const w of WORKS) {
      const l = workLight(w.id, w.x, w.y, s.works[w.id]?.stage ?? 0);
      if (l) this.glow(ctx, l.x, l.y, l.sc);
    }
    if (sealLevel(s, "lanterns") > 0) for (const p of this.lanternSpots(s)) this.glow(ctx, p.x + 8, p.y - 25, 0.35);
    if (sealLevel(s, "statue") > 0) this.glow(ctx, STATUE.x + 12, STATUE.y - 59, 0.3);
    ctx.globalAlpha = 1;
  }

  private glow(ctx: CanvasRenderingContext2D, x: number, y: number, sc: number): void {
    const flicker = 1 + Math.sin(this.time * 11) * 0.06 + Math.sin(this.time * 17.3) * 0.04;
    ctx.globalCompositeOperation = "lighter";
    this.atlas.draw(ctx, "glow", x, y, sc * flicker);
    ctx.globalCompositeOperation = "source-over";
  }

  private drawFire(ctx: CanvasRenderingContext2D, x: number, y: number, glowOnly: boolean): void {
    const t = this.time;
    if (glowOnly) {
      if (this.fireLit > 0) {
        ctx.globalAlpha = this.fireLit;
        this.glow(ctx, x, y, (1.5 + this.dark) * this.fireBoost);
        ctx.globalAlpha = 1;
      }
      return;
    }
    // the fire's lit from dusk to dawn and fades in and out over a few seconds
    this.fireLit = clamp(this.fireLit + (this.dark > 0 ? 1 : -1) * Math.min(0.05, this.fireDt) * 0.4, 0, 1);
    const lit = this.fireLit;
    if (lit < 1) {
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
      if (t - this.smokeAt >= 1.4) {
        this.smokeAt = t;
        this.smoke.push({ x: x + (Math.random() - 0.5) * 4, y: y - 4, life: 0, thin: true });
        if (this.smoke.length > 14) this.smoke.shift();
      }
      return;
    }
    const boost = this.fireBoost * (0.3 + 0.7 * lit);
    ctx.globalAlpha = 0.3 * lit;
    this.glow(ctx, x, y + 4, 0.6 * boost);
    ctx.globalAlpha = 1;
    // tongues of flame: outer ones first, so the hot middle sits on top
    const lean = Math.sin(t * 0.7) * 0.15 - 0.2;
    for (let i = 6; i >= 0; i--) {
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
      this.smoke.push({ x: x + (Math.random() - 0.5) * 6, y: y - 10, life: 0 });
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

  private drawStation(s: GameState, sk: SkillDef, mods: Mods): void {
    const { x, y } = sk.station;
    const pen = this.pen;
    const id = sk.id;
    switch (sk.station.kind) {
      case "tree": {
        const bark = itemById.get(currentNode(s, id)?.item ?? "")?.color ?? "#7a5230";
        this.layer(`${id}:pile`, x + 122 - 70, y + 66 - 70, x + 122 + 70, y + 66 + 70, "still", (p) => drawWoodpile(p, s, x + 122, y + 66, bark));
        return this.gpu.castLive(() => this.drawTree(s, sk));
      }
      case "rock": {
        const stage = upgradeStage(s, ["sturdy_pick", "miner"]);
        const ore = currentNode(s, id)?.color ?? "#c8794a";
        const metal = tierColor(s, id);
        this.layer(`${id}:cart`, x - 122 - 50, y - 6 - 90, x - 122 + 50, y - 6 + 90, stage >= 2 ? "sway" : "still", (p) => drawMineCart(p, stage, x - 122, y - 6, ore, metal));
        return this.gpu.castLive(() => this.drawRock(s, sk));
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
        return this.gpu.castLive(() => this.drawBench(s, sk));
      }
      case "forge": {
        const metal = toolColor(s, id, "#ff9a40");
        this.layer(`${id}:crucibles`, x - 70 - 25, y + 50 - 25, x - 70 + 70, y + 50 + 25, "sway", (p) => drawCrucibles(p, s, x - 70, y + 50, metal));
        this.gpu.castLive(() => {
          this.drawForge(s, sk);
          drawChimney(pen, s, x - 84, y - 34, this.lowFx);
        });
        return;
      }
      case "arena": {
        this.drawArena(s, sk, mods);
        const stage = upgradeStage(s, ["sparring"]);
        const R = ARENA_R + 80;
        this.layer(`${id}:rim`, x - R, y - R, x + R, y + R, "sway", (p) => {
          drawDummies(p, stage, x, y, ARENA_R);
          drawBanners(p, s, x, y, ARENA_R + 8, "#b0452f");
        });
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
    this.layer(`${sk.id}:hearth`, x - HEARTH.w - 70, y - HEARTH.h - 70, x + HEARTH.w + 70, y + HEARTH.h + 70, "sway", (p) => drawHearth(p, x, y, dish, big, veg));
    const cooks = Math.min(helperCount(s, sk.id), MAX_VISIBLE_HELPERS);
    const knife = toolColor(s, sk.id, "#d0d4d8");
    this.layer(`${sk.id}:crew`, x - HEARTH.w - 80, y - HEARTH.h - 80, x + HEARTH.w + 80, y + HEARTH.h + 80, "crew", (p) => drawCooks(p, x, y, cooks, knife, veg, big));
  }

  private drawBrewery(s: GameState, sk: SkillDef): void {
    const { x, y } = sk.station;
    const r = currentRecipe(s, sk.id);
    const brew = itemById.get(r?.output.item ?? "")?.color ?? "#6fe0a0";
    const jars = 2 + Math.floor((s.skills[sk.id]?.level ?? 1) / 10);
    this.layer(`${sk.id}:cauldron`, x - CAULDRON.w - 70, y - CAULDRON.h - 70, x + CAULDRON.w + 70, y + CAULDRON.h + 70, "sway", (p) => drawCauldron(p, x, y, brew, jars));
    const herb = itemById.get(Object.keys(r?.inputs ?? {})[0] ?? "")?.color ?? "#6dbb4a";
    const brewers = Math.min(helperCount(s, sk.id), MAX_VISIBLE_HELPERS);
    this.layer(`${sk.id}:crew`, x - CAULDRON.w - 80, y - CAULDRON.h - 80, x + CAULDRON.w + 80, y + CAULDRON.h + 80, "crew", (p) => drawBrewers(p, x, y, brewers, "#8a5f38", brew, herb));
  }

  private drawTree(s: GameState, sk: SkillDef): void {
    const ctx = this.ctx;
    const { x, y } = sk.station;
    const node = currentNode(s, sk.id);
    const sh = this.shake[sk.id] ?? 0;
    this.atlas.draw(ctx, "softshadow", x + TREE_R * 0.16, y + TREE_R * 0.2, (TREE_R * 2.3) / 100);
    const sc = (TREE_R * 2) / (200 * 0.92);
    const jitter = Math.sin(sh * 40) * sh * 3;
    const pulse = 1 + sh * 0.05 + Math.sin(this.time * 1.4) * 0.008;
    this.atlas.draw(ctx, `canopy_${node?.id ?? "pine"}`, x + jitter, y, sc * pulse, Math.sin(this.time * 0.9) * 0.03);
    const R = TREE_R + 80;
    this.layer(`${sk.id}:crew`, x - R, y - R, x + R, y + R, "crew", () => this.woodcutters(s, sk, node?.id ?? "pine", `chip_${node?.item}`, sc));
  }

  /**
   * Woodcutters round the tree, each facing the trunk with both hands at the end of the
   * handle. A felling stroke is a flat swing: wound back over the right shoulder (raised, so
   * it looks shorter from above), swept round fast into the trunk, a moment stuck in the
   * wood, then worked free and wound back.
   */
  private woodcutters(s: GameState, sk: SkillDef, nodeId: string, chip: string, canopyScale: number): void {
    const ctx = this.ctx;
    const axe = toolFrame(s, sk.id, "axe");
    const { x: cx, y: cy } = sk.station;
    const n = helperCount(s, sk.id);
    const shown = Math.min(n, MAX_VISIBLE_HELPERS);
    const last = (this.lastSwing[sk.id] ??= []);
    for (let i = 0; i < shown; i++) {
      const at = Math.PI / 2 + RING_SPOTS[i];
      const face = at + Math.PI;
      const fx = Math.cos(face);
      const fy = Math.sin(face);
      // right hand side of someone facing `face`
      const rx = -fy;
      const ry = fx;
      const u = (this.time / 1.4 + i * 0.37) % 1;
      // how far round the axe is: 0 = in the trunk, 1 = cocked behind the shoulder
      let wind: number;
      let raise: number;
      if (u < 0.45) {
        const k = u / 0.45;
        wind = k * k * (3 - 2 * k);
        raise = wind;
      } else if (u < 0.55) {
        wind = 1;
        raise = 1;
      } else if (u < 0.65) {
        const k = (u - 0.55) / 0.1;
        wind = 1 - k * k;
        raise = 1 - k;
      } else {
        // stuck, then a little wiggle to work it loose
        wind = u > 0.85 ? Math.sin((u - 0.85) * 60) * 0.04 : 0;
        raise = 0;
      }
      const lean = 3 - wind * 6; // leans back on the wind-up, into the stroke
      // right at the edge of the crown, so the axe disappears in under the leaves toward the trunk
      const R = (this.atlas.edge(`canopy_${nodeId}`, at) ?? TREE_R * 0.8) * canopyScale + 10;
      const bx = cx + Math.cos(at) * R + fx * lean;
      const by = cy + Math.sin(at) * R + fy * lean;
      // hands travel from the right shoulder (wound up) to out in front (at impact)
      const hx = bx + fx * lerp(6, 0, wind) + rx * lerp(1, 6, wind);
      const hy = by + fy * lerp(6, 0, wind) + ry * lerp(1, 6, wind);
      const rot = face + wind * 2.4;
      this.atlas.draw(ctx, "worker", bx, by, 1, face);
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(rot);
      ctx.scale(1 - raise * 0.45, 1);
      this.atlas.draw(ctx, axe, 0, 0, 1.1);
      ctx.restore();
      const prev = last[i] ?? u;
      if (prev < 0.65 && u >= 0.65 && s.settings.particles && this.particles.length < MAX_PARTICLES - 50) {
        const tipX = hx + fx * 24;
        const tipY = hy + fy * 24;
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
    if (n > shown) this.outlined(`×${n}`, cx + TREE_R * 0.95, cy + TREE_R * 0.95, "#fff", 12);
  }

  private drawRock(s: GameState, sk: SkillDef): void {
    const ctx = this.ctx;
    const { x, y } = sk.station;
    const node = currentNode(s, sk.id);
    const sh = this.shake[sk.id] ?? 0;
    this.atlas.draw(ctx, "softshadow", x + 12, y + 14, (ROCK_R * 2.3) / 100);
    const jitter = Math.sin(sh * 50) * sh * 3;
    this.atlas.draw(ctx, `rock_${node?.id ?? "copper"}`, x + jitter, y, ((ROCK_R * 2) / 180) * 1.1 * (1 + sh * 0.03));
    const R = ROCK_R + 80;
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

  /** A fish seen from above through the water: a bending body, tail and fins, with a shadow below. */
  private drawFish(ctx: CanvasRenderingContext2D, x: number, y: number, f: Fish, color: string): void {
    const len = 22 * f.size;
    const half = 3.6 * f.size;
    const amp = len * (0.05 + Math.min(1, f.speed / 40) * 0.09);
    const N = 7;
    const ch = Math.cos(f.heading);
    const sh = Math.sin(f.heading);
    // spine from head (s = 0) to tail root (s = 1), bending in a travelling wave
    const left: [number, number][] = [];
    const right: [number, number][] = [];
    const spine: [number, number][] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const along = -t * len;
      const side = Math.sin(f.phase - t * 3.2) * amp * t * t;
      const w = half * Math.sin(Math.PI * Math.min(1, 0.18 + t * 0.95)) * (1 - t * 0.55);
      spine.push([along, side]);
      left.push([along, side - w]);
      right.push([along, side + w]);
    }
    const tx = (p: [number, number]) => x + p[0] * ch - p[1] * sh;
    const ty = (p: [number, number]) => y + p[0] * sh + p[1] * ch;
    const [tailX, tailY] = spine[N];
    const [preX, preY] = spine[N - 1];
    const ta = Math.atan2(tailY - preY, tailX - preX);
    const fin = len * 0.32;
    const finTips: [number, number][] = [
      [tailX + Math.cos(ta - 0.55) * fin, tailY + Math.sin(ta - 0.55) * fin],
      [tailX + Math.cos(ta) * fin * 0.6, tailY + Math.sin(ta) * fin * 0.6],
      [tailX + Math.cos(ta + 0.55) * fin, tailY + Math.sin(ta + 0.55) * fin],
    ];
    const outline = (dx: number, dy: number) => {
      ctx.beginPath();
      ctx.moveTo(tx(left[0]) + dx, ty(left[0]) + dy);
      for (const p of left) ctx.lineTo(tx(p) + dx, ty(p) + dy);
      for (const p of finTips) ctx.lineTo(tx(p) + dx, ty(p) + dy);
      for (let i = N; i >= 0; i--) ctx.lineTo(tx(right[i]) + dx, ty(right[i]) + dy);
      ctx.closePath();
    };
    // the deeper it swims, the further its shadow falls and the fainter it gets
    const deep = f.depth;
    ctx.fillStyle = `rgba(10,40,60,${0.28 - deep * 0.12})`;
    outline(3 + (1 - deep) * 5, 4 + (1 - deep) * 6);
    ctx.fill();
    const water = "#2f7fae";
    ctx.globalAlpha = 0.9 - deep * 0.35;
    ctx.fillStyle = mix(color, water, 0.2 + deep * 0.35);
    outline(0, 0);
    ctx.fill();
    // pectoral fins, sculling slowly
    const flap = Math.sin(f.phase * 0.6) * 0.35;
    ctx.fillStyle = mix(shade(color, -0.2), water, 0.35 + deep * 0.3);
    for (const side of [-1, 1]) {
      const p: [number, number] = [-len * 0.26, spine[2][1] + side * half * 0.8];
      ctx.beginPath();
      ctx.ellipse(tx(p), ty(p), half * 0.9, half * 0.38, f.heading + side * (0.9 + flap), 0, Math.PI * 2);
      ctx.fill();
    }
    // darker back along the spine, and a pale glint on the head
    ctx.strokeStyle = mix(shade(color, -0.45), water, 0.2 + deep * 0.3);
    ctx.lineWidth = half * 0.7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(tx(spine[1]), ty(spine[1]));
    for (let i = 2; i < N; i++) ctx.lineTo(tx(spine[i]), ty(spine[i]));
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.arc(tx([-len * 0.08, -half * 0.25]), ty([-len * 0.08, -half * 0.25]), half * 0.35, 0, Math.PI * 2);
    ctx.fill();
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
    // muddy bank, then grass blades leaning over its outer edge
    g.fillStyle = "#7d6a46";
    g.fill(Scene.pondPath(cx, cy, 1.16, 0.015, 3));
    g.fillStyle = "#5d4e33";
    g.fill(Scene.pondPath(cx, cy, 1.07, 0.01, 4));
    g.strokeStyle = "#5a9638";
    g.lineWidth = 1.2;
    g.lineCap = "round";
    g.beginPath();
    for (let i = 0; i < 420; i++) {
      const a = r() * Math.PI * 2;
      const k = Scene.shore(a) * (1.14 + r() * 0.06);
      const ex = cx + Math.cos(a) * POND_RX * k;
      const ey = cy + Math.sin(a) * POND_RY * k;
      g.moveTo(ex, ey);
      g.lineTo(ex - Math.cos(a) * (3 + r() * 6), ey - Math.sin(a) * (3 + r() * 6) - 1.5);
    }
    g.stroke();
    // water: shallow and sandy at the edge, deep blue in the middle
    const water = Scene.pondPath(cx, cy, 1);
    g.save();
    g.clip(water);
    g.save();
    g.translate(cx, cy);
    g.scale(1, POND_RY / POND_RX);
    const grd = g.createRadialGradient(-12, -10, 0, 0, 0, POND_RX * 1.05);
    grd.addColorStop(0, "#1f5878");
    grd.addColorStop(0.55, "#2b759c");
    grd.addColorStop(0.8, "#3f93a8");
    grd.addColorStop(0.93, "#71ab98");
    grd.addColorStop(1, "#8fae82");
    g.fillStyle = grd;
    g.fillRect(-POND_RX * 1.2, -POND_RX * 1.2, POND_RX * 2.4, POND_RX * 2.4);
    g.restore();
    // pebbles and weed seen through the shallows
    for (let i = 0; i < 90; i++) {
      const a = r() * Math.PI * 2;
      const k = Scene.shore(a) * (0.8 + r() * 0.18);
      const px = cx + Math.cos(a) * POND_RX * k;
      const py = cy + Math.sin(a) * POND_RY * k;
      g.fillStyle = r() < 0.5 ? "rgba(70,90,70,0.35)" : "rgba(200,190,150,0.3)";
      g.beginPath();
      g.ellipse(px, py, 1.5 + r() * 2.5, 1 + r() * 1.5, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
    // the bank's shade on the water along the far (top-left) edge
    g.strokeStyle = "rgba(20,40,30,0.35)";
    g.lineWidth = 8;
    g.save();
    g.translate(3, 4);
    g.stroke(Scene.pondPath(cx, cy, 1));
    g.restore();
    g.restore();
    // wet dark line where water meets mud
    g.strokeStyle = "rgba(40,34,22,0.6)";
    g.lineWidth = 2;
    g.stroke(water);
    // shore stones
    for (let i = 0; i < 14; i++) {
      const a = r() * Math.PI * 2;
      if (Math.abs(a - Math.PI * 1.5) < 0.35) continue; // keep the jetty's spot clear
      const k = Scene.shore(a) * (1.02 + r() * 0.08);
      const px = cx + Math.cos(a) * POND_RX * k;
      const py = cy + Math.sin(a) * POND_RY * k;
      const rad = 3 + r() * 5;
      g.fillStyle = "rgba(20,16,10,0.4)";
      g.beginPath();
      blobPath(g, px + 1.5, py + 2, rad, r, 7, 0.25);
      g.fill();
      g.fillStyle = ["#8c867c", "#7a756d", "#9a9386"][Math.floor(r() * 3)];
      g.beginPath();
      blobPath(g, px, py, rad, r, 7, 0.25);
      g.fill();
      g.fillStyle = "rgba(255,248,230,0.3)";
      g.beginPath();
      blobPath(g, px - rad * 0.25, py - rad * 0.3, rad * 0.45, r, 6, 0.3);
      g.fill();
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
    // caustics: light through the ripples, two sheets drifting across each other
    if (!this.lowFx) {
      const img = (this.caustics ??= Scene.makeCaustics());
      ctx.globalCompositeOperation = "lighter";
      for (const [T, vx, vy, a] of [
        [170, 7, 3, 0.2],
        [250, -5, 4, 0.13],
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
    // sky glinting on the surface, drifting slowly
    ctx.fillStyle = "rgba(235,248,255,0.13)";
    for (let i = 0; i < 4; i++) {
      const gx = x - POND_RX * 0.5 + ((t * 3 + i * 70) % (POND_RX * 1.3));
      const gy = y - POND_RY * 0.45 + i * 22;
      ctx.beginPath();
      ctx.ellipse(gx, gy, 26 - i * 3, 2.5, -0.15, 0, Math.PI * 2);
      ctx.fill();
    }
    // rings spreading from where something touched the water
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.lineWidth = 1.2;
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

  /** A lily pad at 0,0 with its shadow, notch turned by `rot`; a flower on some. */
  private static paintLily(ctx: CanvasRenderingContext2D, rad: number, rot: number, flower: boolean): void {
    ctx.fillStyle = "rgba(10,40,40,0.3)";
    ctx.beginPath();
    ctx.moveTo(2, 2.5);
    ctx.arc(2, 2.5, rad, rot + 0.35, rot + Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3f7d3a";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, rad, rot + 0.35, rot + Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#5f9e48";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(-1, -1, rad * 0.75, rot + 0.45, rot + Math.PI * 2 - 0.1);
    ctx.fill();
    if (flower) {
      ctx.fillStyle = "#f6d8e6";
      ctx.beginPath();
      ctx.arc(rad * 0.2, -rad * 0.1, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f2c94c";
      ctx.beginPath();
      ctx.arc(rad * 0.2, -rad * 0.1, 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** One clump of reeds and cattails around 0,0, standing still. */
  private static paintReeds(ctx: CanvasRenderingContext2D, ci: number): void {
    const rr = rnd(30 + ci);
    ctx.lineCap = "round";
    for (let j = 0; j < 14; j++) {
      const ox = (rr() - 0.5) * 22;
      const oy = (rr() - 0.5) * 14;
      const len = 9 + rr() * 9;
      const lean = -0.9 + (rr() - 0.5) * 0.9;
      const tx = ox + Math.cos(lean) * len * 0.5;
      const ty = oy + Math.sin(lean) * len;
      ctx.strokeStyle = "rgba(20,30,10,0.3)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ox + 1.5, oy + 2);
      ctx.lineTo(tx + 3, ty + 4);
      ctx.stroke();
      ctx.strokeStyle = j % 3 ? "#6f9a3c" : "#8db04e";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      if (j % 4 === 0) {
        ctx.fillStyle = "#6b4226";
        ctx.beginPath();
        ctx.ellipse(tx, ty, 1.6, 3.2, lean + Math.PI / 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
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
      const rot = turn + Math.sin(t * 0.6 + i) * 0.08;
      if (p.sprites) {
        // each pad's turn is baked in so its shadow keeps falling the same way; only the nod rotates
        p.sprites.draw(ctx, `lily|${i}`, rad + 6, lx, ly, rot - turn, (g) => Scene.paintLily(g, rad, turn, i % 3 === 0));
        continue;
      }
      ctx.fillStyle = "rgba(10,40,40,0.3)";
      ctx.beginPath();
      ctx.moveTo(lx + 2, ly + 2.5);
      ctx.arc(lx + 2, ly + 2.5, rad, rot + 0.35, rot + Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#3f7d3a";
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.arc(lx, ly, rad, rot + 0.35, rot + Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#5f9e48";
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.arc(lx - 1, ly - 1, rad * 0.75, rot + 0.45, rot + Math.PI * 2 - 0.1);
      ctx.fill();
      if (i % 3 === 0) {
        ctx.fillStyle = "#f6d8e6";
        ctx.beginPath();
        ctx.arc(lx + rad * 0.2, ly - rad * 0.1, 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f2c94c";
        ctx.beginPath();
        ctx.arc(lx + rad * 0.2, ly - rad * 0.1, 1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // reeds and cattails in clumps along the edge, swaying in the breeze
    const clumps = [2.6, 0.5, 3.6, 5.7];
    ctx.lineCap = "round";
    for (let ci = 0; ci < clumps.length; ci++) {
      const a = clumps[ci];
      const k = Scene.shore(a) * 0.98;
      const bx = x + Math.cos(a) * POND_RX * k;
      const by = y + Math.sin(a) * POND_RY * k;
      if (p.sprites) {
        // the whole clump leans together, near enough to each stem bending on its own
        const lean = Math.sin(t * 1.3 + bx * 0.05) * 0.12;
        p.sprites.draw(ctx, `reeds|${ci}`, 34, bx, by, lean, (g) => Scene.paintReeds(g, ci));
        continue;
      }
      const rr = rnd(30 + ci);
      for (let j = 0; j < 14; j++) {
        const ox = bx + (rr() - 0.5) * 22;
        const oy = by + (rr() - 0.5) * 14;
        const sway = Math.sin(t * 1.3 + ox * 0.05) * 2.5;
        const len = 9 + rr() * 9;
        const lean = -0.9 + (rr() - 0.5) * 0.9;
        const tx = ox + Math.cos(lean) * len * 0.5 + sway;
        const ty = oy + Math.sin(lean) * len;
        ctx.strokeStyle = "rgba(20,30,10,0.3)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ox + 1.5, oy + 2);
        ctx.lineTo(tx + 3, ty + 4);
        ctx.stroke();
        ctx.strokeStyle = j % 3 ? "#6f9a3c" : "#8db04e";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        if (j % 4 === 0) {
          ctx.fillStyle = "#6b4226";
          ctx.beginPath();
          ctx.ellipse(tx, ty, 1.6, 3.2, lean + Math.PI / 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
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
    const total = helperCount(s, sk.id);
    this.layer(`${sk.id}:crew`, x - POND_RX - 90, y - POND_RY - 90, x + POND_RX + 90, y + POND_RY + 90, "crew", () => {
      for (let i = 0; i < n; i++) {
        const [ax, ay, face] = spots[i];
        this.angler(s, i, ax, ay, face, currentNode(s, sk.id)?.id);
      }
      if (total > MAX_VISIBLE_HELPERS) this.outlined(`×${total}`, x + POND_RX, y + POND_RY, "#fff", 12);
    });
  }

  /**
   * One angler working a full cycle: cast back over the shoulder and forward, the float lands
   * with a splash, a long wait with the odd twitch, a bite pulls it under, the rod jerks up to
   * set the hook, the line comes in, and now and then a fish comes out with it.
   */
  private angler(s: GameState, i: number, ax: number, ay: number, face: number, fishId: string | undefined): void {
    const ctx = this.ctx;
    const fx = Math.cos(face);
    const fy = Math.sin(face);
    const rx = -fy;
    const ry = fx;
    const period = 9;
    const u = (this.time / period + i * 0.41) % 1;
    const castOut = 52 + (i % 3) * 6;
    // rod: angle off straight ahead, and visible length (raised rods look shorter)
    let rodSide = 0.35;
    let rodReach = 0.85;
    let dist = castOut;
    let under = false;
    if (u < 0.06) {
      // swing back over the shoulder
      const k = u / 0.06;
      rodReach = Math.cos(lerp(0.5, 2.6, k));
      dist = lerp(10, 4, k);
    } else if (u < 0.1) {
      // and whip it forward; the float flies out
      const k = (u - 0.06) / 0.04;
      rodReach = Math.cos(lerp(2.6, 0.5, k));
      dist = lerp(4, castOut, k);
    } else if (u < 0.72) {
      dist = castOut;
    } else if (u < 0.76) {
      under = true;
    } else if (u < 0.8) {
      // strike: rod snaps up
      const k = (u - 0.76) / 0.04;
      rodReach = lerp(0.85, 0.45, k);
      rodSide = lerp(0.35, 0.1, k);
    } else if (u < 0.95) {
      const k = (u - 0.8) / 0.15;
      rodReach = 0.45;
      rodSide = 0.1;
      dist = lerp(castOut, 10, k);
    } else {
      dist = 10;
    }
    const hx = ax + fx * 6 + rx * 3;
    const hy = ay + fy * 6 + ry * 3;
    const rodLen = 30;
    const rodA = face + rodSide;
    const tipX = hx + Math.cos(rodA) * rodLen * rodReach;
    const tipY = hy + Math.sin(rodA) * rodLen * rodReach;
    const bob = u > 0.1 && u < 0.72 ? Math.sin(this.time * 2 + i) * 1.2 + (Math.sin(this.time * 9 + i * 3) > 0.97 ? 1.5 : 0) : 0;
    const fX = ax + fx * dist + rx * 4;
    const fY = ay + fy * dist + ry * 4 + bob;
    // line: slack while waiting, tight while reeling
    const sag = u > 0.1 && u < 0.76 ? 6 : 1;
    ctx.strokeStyle = "rgba(255,255,255,0.65)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.quadraticCurveTo((tipX + fX) / 2, (tipY + fY) / 2 + sag, fX, fY);
    ctx.stroke();
    // float: red and white, half under when it's been taken
    if (dist > 8) {
      ctx.fillStyle = under ? "rgba(232,74,58,0.5)" : "#e84a3a";
      ctx.beginPath();
      ctx.arc(fX, fY, under ? 1.6 : 2.4, 0, Math.PI * 2);
      ctx.fill();
      if (!under) {
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(fX - 0.6, fY - 0.6, 1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    this.atlas.draw(ctx, "angler", ax, ay, 1, face);
    // rod over the angler: dark butt in the hands tapering to the tip
    ctx.lineCap = "round";
    ctx.strokeStyle = "#4a3220";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx + (tipX - hx) * 0.4, hy + (tipY - hy) * 0.4);
    ctx.stroke();
    ctx.strokeStyle = "#8a6a44";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(hx + (tipX - hx) * 0.4, hy + (tipY - hy) * 0.4);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    // the reel shows the rod's metal
    const reel = tierColor(s, "fishing");
    if (reel) {
      ctx.fillStyle = reel;
      ctx.beginPath();
      ctx.arc(hx + (tipX - hx) * 0.12, hy + (tipY - hy) * 0.12, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(20,14,8,0.7)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    // splashes and the catch
    const last = (this.lastSwing[`angler${i}`] ??= [u]);
    const prev = last[0];
    const crossed = (at: number) => prev < at && u >= at;
    if (crossed(0.1) || crossed(0.72)) this.rings.push({ x: fX, y: fY, life: 0, max: 0.8, color: "rgba(220,245,255,0.8)", radius: crossed(0.72) ? 10 : 14 });
    if (crossed(0.95) && fishId && s.settings.particles && Math.random() < 0.6)
      this.spawn({ x: ax + fx * 14, y: ay + fy * 14, z: 4, vx: -fx * 30, vy: -fy * 30, vz: 140, g: 380, max: 0.75, frame: `fish_${fishId}`, vr: 9, scale: 1 });
    last[0] = u;
  }

  private drawBench(s: GameState, sk: SkillDef): void {
    const ctx = this.ctx;
    const { x, y } = sk.station;
    const k = 1 + (this.shake[sk.id] ?? 0) * 0.04;
    // the sprite carries its own shadow and shavings
    this.atlas.draw(ctx, "bench", x, y, k);
    this.layer(`${sk.id}:crew`, x - BENCH_W / 2 - 90, y - BENCH_H / 2 - 90, x + BENCH_W / 2 + 90, y + BENCH_H / 2 + 90, "crew", () => this.lineHelpers(s, sk, BENCH_W, BENCH_H, "apprentice", "hammer"));
  }

  private drawForge(s: GameState, sk: SkillDef): void {
    const ctx = this.ctx;
    const { x, y } = sk.station;
    const k = 1 + (this.shake[sk.id] ?? 0) * 0.05;
    // hearth centre sits at x - 40; the bellows stick out to its left
    this.atlas.draw(ctx, "furnace", x - 50, y, 1);
    const t = this.time;
    // a pump on the bellows makes the coals flare
    const heat = 0.8 + Math.sin(t * 6) * 0.1 + Math.sin(t * 13) * 0.05 + this.bellowsPump * 0.25;
    ctx.globalAlpha = 0.5;
    this.glow(ctx, x - 40, y, 0.42 * heat);
    ctx.globalAlpha = 1;
    // low flames licking up from the coals
    for (let i = 0; i < 4; i++) {
      const ph = i * 1.9;
      const f = 0.5 + 0.5 * Math.abs(Math.sin(t * (7 + i) + ph));
      this.atlas.draw(ctx, "flame", x - 40 + Math.cos(ph) * 7, y + Math.sin(ph) * 5 - 4, 0.45 * f * heat, -0.2 + Math.sin(t * 2 + ph) * 0.15, 0.85);
    }
    this.atlas.draw(ctx, "anvil", x + 44, y, k);
    this.atlas.draw(ctx, "bucket", x + 84, y - 30, 1);
    const recipe = currentRecipe(s, sk.id);
    if (recipe) this.atlas.draw(ctx, `chip_${recipe.output.item}`, x + 38, y - 2, 2.2);
    this.layer(`${sk.id}:crew`, x - 190, y - 140, x + 190, y + 140, "crew", () => this.smithHelpers(s, sk));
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
    this.drawArenaFloor(ctx, theme, x, y, dt);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      if (Math.abs(a - Math.PI / 2) < 0.25) continue; // gate facing camp
      this.atlas.draw(ctx, "stake", x + Math.cos(a) * ARENA_R, y + Math.sin(a) * ARENA_R * 0.9, 1.5);
    }
    const { px, py, ex, ey } = this.arenaSpots();
    // an elite fight ignores the zone's terrain
    const st = combatStats(s, mods, elite ? undefined : zone);
    this.impact.player = Math.max(0, this.impact.player - dt * 3);
    this.impact.enemy = Math.max(0, this.impact.enemy - dt * 3);
    let playerFrac = 1;
    // one exchange of blows: the fighter attacks in the first part, the enemy in the second
    const T = 2;
    const phase = (this.time % T) / T;
    const round = Math.floor(this.time / T);
    let fighting = false;
    let pose: Pose = { dx: 0, dz: 0, rot: 0, sword: 0.2, trail: null };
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
        if (hp.pendingKill || hp.dying > 0) this.finishKill(s, false);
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
        hp.dying -= dt;
        if (hp.dying <= 0) {
          this.finishKill(s, true);
          hp.enemy = hp.shown = 1 - prog();
        }
      }
      hp.shown += (hp.enemy - hp.shown) * Math.min(1, dt * 12);
      if (Math.abs(hp.enemy - hp.shown) < 0.002) hp.shown = hp.enemy;
      if (!hp.pendingKill && hp.dying <= 0) {
        hp.name = foe.name;
        hp.look = foe.look;
        hp.boss = foe.boss;
      }
      const name = hp.name ?? foe.name;
      const lookName = hp.look ?? foe.look;
      const look = enemyLook(lookName);
      const boss = hp.boss;
      const size = look.size * 1.1 * (elite ? 1.75 : boss ? 1.5 : 1);
      const gap = ex - px;
      // fighter's swing
      if (fighting && phase < 0.42 && this.hp.dying <= 0) pose = fighterPose(FIGHTER_MOVES[(round * 7 + 3) % FIGHTER_MOVES.length], phase / 0.42);
      // enemy's attack
      let e: EnemyPose = { dx: 0, dz: 0, sx: 1, sy: 1, rot: 0 };
      const v = phase >= 0.5 && phase < 0.92 ? (phase - 0.5) / 0.42 : -1;
      const dying = hp.dying > 0;
      if (fighting && v >= 0 && !dying) e = enemyPose(look.attack, v, gap);
      // idle life: breathing, and spirits hover
      const breathe = 1 + Math.sin(this.time * 2.2) * 0.025;
      if (look.plan === "spirit") e.dz += 6 + Math.sin(this.time * 1.8) * 4;
      if (look.plan === "wyrm") e.dz += 3 + Math.sin(this.time * 3) * 2;
      // impacts, fired once as the phase passes them
      const was = this.arenaPhase;
      this.arenaPhase = phase;
      const passed = (at: number) => fighting && was < at && phase >= at;
      if (passed(0.42 * 0.5) && !dying) {
        this.landPlayerHit(s, pose.move, ex - 10 * size, ey);
        // the engine already counted the kill: this is the blow that finishes it
        if (hp.pendingKill) this.startDeath();
        else hp.enemy = 1 - prog();
      }
      const impactAt = 0.5 + 0.42 * (look.attack === "cast" ? 0.62 : 0.55);
      if (!dying && (passed(impactAt) || (look.attack === "bite" && passed(0.5 + 0.42 * 0.3)))) {
        this.landEnemyHit(s, look, px, py, ex - 26 * size, ey);
        hp.player = playerFrac;
      }
      const pop = easeOut(this.enemyPop);
      const elx = ex + e.dx + this.impact.enemy * 7 - this.lunge.enemy * 14;
      const ely = ey;
      // shadow stays on the ground while it leaps or hovers
      this.atlas.draw(ctx, "softshadow", elx + 6, ely + 8, size * 0.62 * pop * (1 - Math.min(0.4, e.dz * 0.012)));
      const d = dying ? 1 - hp.dying / Scene.DEATH_T : 0;
      ctx.globalAlpha = (look.plan === "spirit" ? 0.92 : 1) * (dying ? Math.min(1, (1 - d) * 2.2) : 1);
      if (boss && !dying) this.bossAura(ctx, elx, ely, size);
      if (dying) {
        // topples away from the fighter and shrinks a little as it goes
        e.rot = -easeOut(Math.min(1, d * 1.6)) * 1.2;
        e.dz = 0;
      }
      this.drawEnemySprite(ctx, enemyFrame(lookName), elx + d * 10, ely, size * pop * (dying ? 1 - d * 0.25 : breathe * (1 + e.dz * 0.006)), e);
      if (dying && d < 0.25) {
        // white flash on the killing blow
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = (0.25 - d) * 3;
        this.atlas.draw(ctx, "glow", elx, ely, 0.45 * size);
        ctx.globalCompositeOperation = "source-over";
      }
      ctx.globalAlpha = 1;
      if (this.impact.enemy > 0.6) {
        // a pale flash where the blow landed
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = (this.impact.enemy - 0.6) * 2;
        this.atlas.draw(ctx, "glow", elx - 8, ely - e.dz, 0.3 * size);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
      }
      // spells and breath travel between them
      if (fighting && v >= 0 && !dying) this.drawEnemyEffect(ctx, look, v, elx - 22 * size, ely - e.dz, px + 4, py);
      const top = ey - 30 * size - 6;
      if (!dying || d < 0.7) {
        ctx.globalAlpha = dying ? 1 - d / 0.7 : 1;
        this.bar(ex, top, boss ? 84 : 56, hp.shown, boss ? "#d8402a" : "#e0505a");
        this.outlined(elite ? `Elite: ${name}` : boss ? `Boss: ${name}` : name, ex, top - 12, elite ? "#ff9a6a" : boss ? "#ffd24a" : "#ffffff", boss ? 13 : 11);
        ctx.globalAlpha = 1;
      }
      if (boss && !elite && fighting && !dying) this.bossSwing(s, px, py, elx, ely, size);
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
    // the fighter
    const fx = px + pose.dx + this.lunge.player * 16 - this.impact.player * 8;
    // a dodge is a quick hop out of the way and back
    const fy = py - Math.sin(Math.min(1, this.dodgeT) * Math.PI) * 22;
    this.dodgeT = Math.min(2, this.dodgeT + dt * 2.5);
    this.atlas.draw(ctx, "softshadow", fx + 4, fy + 6, 0.4 * (1 - Math.min(0.4, pose.dz * 0.015)));
    if (pose.trail) this.drawTrail(ctx, fx, fy - pose.dz, pose.rot, pose.trail);
    const k = 1 + pose.dz * 0.008;
    const hx = fx + (Math.cos(pose.rot) * 8 - Math.sin(pose.rot) * 6) * k;
    const hy = fy - pose.dz + (Math.sin(pose.rot) * 8 + Math.cos(pose.rot) * 6) * k;
    // the counter for this ground, if they have it, is what they've put on
    const worn = st.warded && st.hazard ? st.hazard.counter : null;
    if (worn && WEAR_UNDER.has(worn)) this.atlas.draw(ctx, `wear_${worn}`, fx, fy - pose.dz, 1.25 * k, pose.rot);
    this.atlas.draw(ctx, "sword", hx, hy, 1.1 * k, pose.rot + pose.sword - this.lunge.player * 0.6);
    this.atlas.draw(ctx, "fighter", fx, fy - pose.dz, 1.25 * k, pose.rot);
    if (worn && !WEAR_UNDER.has(worn)) this.atlas.draw(ctx, `wear_${worn}`, fx, fy - pose.dz, 1.25 * k, pose.rot);
    if (worn) this.wearGlow(ctx, worn, fx, fy - pose.dz, 1.25 * k, pose.rot);
    if (this.impact.player > 0.6) {
      ctx.fillStyle = `rgba(255,70,50,${(this.impact.player - 0.6) * 1.2})`;
      ctx.beginPath();
      ctx.arc(fx, fy, 15, 0, Math.PI * 2);
      ctx.fill();
    }
    this.bar(px, py - 30, 50, zone ? this.hp.player : playerFrac, "#6ad06a");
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
    const breathe = 1 + Math.sin(t * 1.4) * 0.035;
    this.atlas.draw(ctx, "softshadow", bx + 3, by + 5, 0.4);
    this.atlas.draw(ctx, "fighter", bx, by, 1.25 * breathe, -Math.PI / 2 + Math.sin(t * 0.7) * 0.05);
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
  private hazardAcc = 0;
  private arenaAt = 0;
  private arenaPhase = 0;
  /** what the HP bars show, which only catches up with the fight when a blow lands */
  private hp: {
    zone: string | null;
    enemy: number;
    /** the bar as drawn, sliding toward enemy */
    shown: number;
    player: number;
    name: string | null;
    look: string | null;
    boss: boolean;
    pendingKill: boolean;
    sync: boolean;
    /** seconds left of the death; the next foe waits for it */
    dying: number;
  } = { zone: null, enemy: 1, shown: 1, player: 1, name: null, look: null, boss: false, pendingKill: false, sync: false, dying: 0 };
  private static readonly DEATH_T = 0.75;

  /** The killing blow: empty the bar and let the foe fall before the next one comes. */
  private startDeath(): void {
    this.hp.pendingKill = false;
    this.hp.enemy = 0;
    this.hp.dying = Scene.DEATH_T;
    this.impact.enemy = 1;
    if (this.bossFell) {
      this.bossFall(this.bossFell.s, this.bossFell.name);
      this.bossFell = null;
    }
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
  private drawArenaFloor(ctx: CanvasRenderingContext2D, theme: ArenaTheme | null, x: number, y: number, dt: number): void {
    if (theme !== this.floorCur) {
      this.floorPrev = this.floorCur;
      this.floorCur = theme;
      this.floorMix = 0;
    }
    this.floorMix = Math.min(1, this.floorMix + dt * 1.5);
    const span = ARENA_R + FLOOR_PAD;
    const layer = (t: ArenaTheme | null, alpha: number) => {
      if (!t || alpha <= 0) return;
      const f = this.floorFor(t);
      ctx.globalAlpha = alpha;
      ctx.drawImage(f.canvas, x - span, y - span, span * 2, span * 2);
      ctx.globalAlpha = 1;
      drawFloorGlow(ctx, f, x, y, this.time, alpha);
    };
    layer(this.floorPrev, 1 - this.floorMix);
    layer(this.floorCur, this.floorMix);
  }

  /** Clears the fallen foe so the next one can step in. */
  private finishKill(s: GameState, fell: boolean): void {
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
    const { ex, ey } = this.arenaSpots();
    if (fell && s.settings.particles) this.burst(ex, ey, "poof", 10, 70, 60, 0.8, 1.1, 0);
  }
  private impact = { player: 0, enemy: 0 };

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
      if (dodged) this.rings.push({ x: px, y: py + 24, life: 0, max: 0.5, color: "rgba(160,220,255,0.7)", radius: 30 });
      else {
        this.impact.player = 1;
        this.rings.push({ x: px, y: py, life: 0, max: 0.6, color: "rgba(255,90,60,0.9)", radius: 60 });
        if (s.settings.particles) this.burst(px, py, "poof", 10, 90, 60, 0.7, 1, 0);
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
    this.rings.push({ x: ex, y: ey, life: -0.2, max: 1, color: "#fff", radius: 80 });
    if (s.settings.particles) this.burst(ex, ey, "spark", 40, 220, 260, 1.2, 1.4);
    this.float(`${name} falls!`, ex, ey - 60, "#ffd24a", 22, 2.4);
  }

  private drawEnemySprite(ctx: CanvasRenderingContext2D, frame: string, x: number, y: number, scale: number, e: EnemyPose): void {
    // squash and stretch need a non-uniform scale, which the atlas draw doesn't do
    if (e.sx === 1 && e.sy === 1) {
      this.atlas.draw(ctx, frame, x, y, scale, Math.PI + e.rot);
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(e.sx, e.sy);
    this.atlas.draw(ctx, frame, 0, 0, scale, Math.PI + e.rot);
    ctx.restore();
  }

  private drawTrail(ctx: CanvasRenderingContext2D, x: number, y: number, rot: number, t: Trail): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.lineCap = "round";
    if (t.kind === "arc") {
      const grd = ctx.createRadialGradient(0, 0, 10, 0, 0, 34);
      grd.addColorStop(0, "rgba(255,255,255,0)");
      grd.addColorStop(1, `rgba(235,245,255,${0.55 * t.alpha})`);
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 34, Math.min(t.from, t.to), Math.max(t.from, t.to));
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.strokeStyle = `rgba(235,245,255,${0.6 * t.alpha})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(6, 6);
      ctx.lineTo(6 + t.to, 6);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Fireballs, frost and shadow bolts, and breath, from the enemy toward the fighter. */
  private drawEnemyEffect(ctx: CanvasRenderingContext2D, look: EnemyLook, v: number, sx: number, sy: number, tx: number, ty: number): void {
    const col = look.magic ?? "#ffd080";
    ctx.globalCompositeOperation = "lighter";
    if (look.attack === "cast") {
      if (v < 0.4) {
        // gathering power in its hands
        this.orb(ctx, sx, sy, 3 + (v / 0.4) * 7, col, 0.5 + v);
      } else if (v < 0.62) {
        const k = (v - 0.4) / 0.22;
        for (let i = 4; i >= 0; i--) {
          const kk = Math.max(0, k - i * 0.05);
          this.orb(ctx, lerp(sx, tx, kk), lerp(sy, ty, kk) - Math.sin(kk * Math.PI) * 14, 8 - i * 1.3, col, 0.9 - i * 0.16);
        }
      }
    } else if (look.attack === "breath" && v > 0.3 && v < 0.78) {
      const k = (v - 0.3) / 0.48;
      // a cone of overlapping puffs that billows wider as it travels
      for (let i = 0; i < 30; i++) {
        const t = ((i / 30 + k * 2.2) % 1) * Math.min(1, k * 3);
        const wob = Math.sin(i * 2.3 + this.time * 20) * t * 16;
        this.orb(ctx, lerp(sx, tx, t), lerp(sy, ty, t) + wob, 5 + t * 11, col, (1 - t * 0.7) * 0.7 * Math.min(1, (0.78 - v) * 8));
      }
    }
    ctx.globalCompositeOperation = "source-over";
  }

  private orb(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, col: string, alpha: number): void {
    if (alpha <= 0) return;
    const grd = ctx.createRadialGradient(x, y, 0, x, y, r * 2);
    grd.addColorStop(0, "rgba(255,255,240,1)");
    grd.addColorStop(0.3, col);
    grd.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(x, y, r * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  private landPlayerHit(s: GameState, move: FighterMove | undefined, x: number, y: number): void {
    this.impact.enemy = 1;
    if (!s.settings.particles) return;
    this.burst(x, y, "spark", move === "overhead" ? 14 : 8, 150, 120, 0.45, 0.9);
    if (move === "overhead") this.rings.push({ x, y, life: 0, max: 0.45, color: "rgba(255,240,200,0.8)", radius: 34 });
  }

  private landEnemyHit(s: GameState, look: EnemyLook, px: number, py: number, frontX: number, y: number): void {
    this.impact.player = 1;
    if (!s.settings.particles) return;
    if (look.attack === "slam") {
      this.rings.push({ x: frontX, y, life: 0, max: 0.5, color: "rgba(200,170,120,0.8)", radius: 46 });
      this.burst(frontX, y, "poof", 6, 70, 40, 0.6, 0.8, 0);
    } else if (look.attack === "charge") {
      this.burst(px + 10, py, "poof", 5, 60, 40, 0.5, 0.7, 0);
    } else if (look.attack === "cast" || look.attack === "breath") {
      this.rings.push({ x: px, y: py, life: 0, max: 0.4, color: look.magic ?? "#ffd080", radius: 26 });
    }
    this.burst(px + 6, py, "spark", 5, 110, 90, 0.35, 0.7);
  }

  private bar(cx: number, y: number, w: number, frac: number, color: string): void {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(cx - w / 2 - 1, y - 1, w + 2, 7);
    ctx.fillStyle = color;
    ctx.fillRect(cx - w / 2, y, w * clamp(frac, 0, 1), 5);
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
      const face = at + Math.PI;
      const fx = Math.cos(face);
      const fy = Math.sin(face);
      const rx = -fy;
      const ry = fx;
      // the point lands on the rock's real edge, whatever its shape; work back from there
      const edge = (this.atlas.edge(rock, at) ?? ROCK_R * 0.75) * rockScale;
      const tipX = cx + Math.cos(at) * (edge - 5);
      const tipY = cy + Math.sin(at) * (edge - 5);
      const t = (this.time / 1.3 + i * 0.37) % 1;
      const { reach, lean } = overhead(t);
      // 0 at the strike, up to about 2.2 with the pick wound back over the shoulder
      const sweep = Math.acos(clamp(reach, -1, 1)) - 0.2;
      const strike = 3; // overhead's lean at the moment of the blow
      const hx = tipX - rx * PICK_X - fx * (PICK_Y + strike - lean);
      const hy = tipY - ry * PICK_X - fy * (PICK_Y + strike - lean);
      this.atlas.draw(ctx, "miner", hx - fx * 7 - rx * 2, hy - fy * 7 - ry * 2, 1, face);
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(face + Math.PI / 2 + sweep);
      // raised up toward the eye, so it looks shorter from above
      ctx.scale(1 - 0.35 * Math.sin(Math.min(sweep, Math.PI / 2)), 1);
      this.atlas.draw(ctx, pick, 0, 0, PICK_SCALE);
      ctx.restore();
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
    if (n > shown) this.outlined(`×${n}`, cx + ROCK_R * 0.95, cy + ROCK_R * 0.95, "#fff", 12);
  }

  /** Helpers lined up along the long sides of a bench-like station. */
  /** Helpers along the long sides of the bench, hammering with overhead blows. */
  private lineHelpers(s: GameState, sk: SkillDef, w: number, h: number, sprite: string, tool: string): void {
    const ctx = this.ctx;
    const n = helperCount(s, sk.id);
    const shown = Math.min(n, MAX_VISIBLE_HELPERS);
    const { x: cx, y: cy } = sk.station;
    const last = (this.lastSwing[sk.id] ??= []);
    for (let i = 0; i < shown; i++) {
      const below = i % 2 === 0;
      const col = Math.floor(i / 2);
      const face = below ? -Math.PI / 2 : Math.PI / 2;
      const fx = Math.cos(face);
      const fy = Math.sin(face);
      const t = (this.time / 0.9 + i * 0.29) % 1;
      const { reach, lean } = overhead(t);
      const x = cx + (col - 1) * w * 0.3 + fx * lean;
      const y = cy + (below ? 1 : -1) * (h / 2 + 12) + fy * lean;
      const hand = 2 + 4 * Math.max(0, reach);
      const hx = x + fx * hand;
      const hy = y + fy * hand;
      this.atlas.draw(ctx, sprite, x, y, 1, face);
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(face);
      ctx.scale(reach, 1);
      this.atlas.draw(ctx, toolFrame(s, sk.id, tool), 0, 0, 1);
      ctx.restore();
      const prev = last[i] ?? t;
      if (prev < STRIKE_AT && t >= STRIKE_AT && s.settings.particles && this.particles.length < MAX_PARTICLES - 50)
        this.spawn({ x: hx + fx * 17, y: hy + fy * 17, z: 4, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60, vz: 60, max: 0.4, frame: "poof", scale: 0.25 });
      last[i] = t;
    }
    if (n > shown) this.outlined(`×${n}`, cx + w * 0.55, cy + h * 0.7, "#fff", 12);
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
      [x + 44, y + 28, -Math.PI / 2],
      [x + 44, y - 28, Math.PI / 2],
      [x - 116, y + 4, 0],
      [x + 88, y + 6, Math.PI],
    ];
    if (shown > 0) {
      // the bar glows hot while there's someone working it
      ctx.fillStyle = "#ff9a40";
      ctx.fillRect(wx - 8, wy - 2, 16, 4);
      ctx.globalAlpha = 0.5;
      this.glow(ctx, wx, wy, 0.12);
      ctx.globalAlpha = 1;
    }
    for (let i = 0; i < shown; i++) {
      const [bx0, by0, face] = spots[i];
      const fx = Math.cos(face);
      const fy = Math.sin(face);
      const rx = -fy;
      const ry = fx;
      if (i === 2) {
        // bellows: lean in to squeeze, back to fill
        const pump = Math.sin(this.time * 3.2);
        const bx = bx0 + fx * pump * 3;
        const by = by0 + fy * pump * 3;
        this.atlas.draw(ctx, "smith", bx, by, 1, face);
        ctx.strokeStyle = "#5a3a22";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(bx + fx * 6, by + fy * 6);
        ctx.lineTo(bx + fx * 16, by + fy * 6 - pump * 2);
        ctx.stroke();
        this.bellowsPump = Math.max(0, pump);
        continue;
      }
      const t = (this.time / 1.1 + i * 0.5) % 1;
      const { reach, lean } = overhead(t);
      const bx = bx0 + fx * lean * 0.6;
      const by = by0 + fy * lean * 0.6;
      this.atlas.draw(ctx, "smith", bx, by, 1, face);
      // tongs from the left hand to the bar
      const lx = bx + fx * 5 - rx * 5;
      const ly = by + fy * 5 - ry * 5;
      ctx.strokeStyle = "#3a3430";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(wx - rx * 6, wy - ry * 6);
      ctx.moveTo(lx + rx * 1.5, ly + ry * 1.5);
      ctx.lineTo(wx - rx * 4, wy - ry * 4);
      ctx.stroke();
      // hammer in the right hand, aimed at the bar
      const hand = 2 + 4 * Math.max(0, reach);
      const hx = bx + fx * hand + rx * 4;
      const hy = by + fy * hand + ry * 4;
      const aim = Math.atan2(wy - hy, wx - hx);
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(aim);
      ctx.scale(reach, 1);
      this.atlas.draw(ctx, hammer, 0, 0, 1.1);
      ctx.restore();
      const prev = last[i] ?? t;
      if (prev < STRIKE_AT && t >= STRIKE_AT && s.settings.particles && this.particles.length < MAX_PARTICLES - 50) {
        for (let c = 0; c < 6; c++) {
          const a = Math.random() * Math.PI * 2;
          const v = 60 + Math.random() * 90;
          this.spawn({ x: wx, y: wy, z: 6, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 80 + Math.random() * 80, max: 0.35 + Math.random() * 0.2, frame: "spark", scale: 0.3 + Math.random() * 0.2 });
        }
      }
      last[i] = t;
    }
    if (n > shown) this.outlined(`×${n}`, x + 90, y + 50, "#fff", 12);
  }

  /** Text is costly to draw, so below High each label is drawn once into a little image. */

  private outlined(text: string, x: number, y: number, color: string, size: number): void {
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
    const ctx = this.ctx;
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
      ctx.globalAlpha = s.focus === sk.id ? 1 : 0.85;
      this.outlined(label, x, ly, "#ffffff", 14);
      // mastery shows as a gold rank under the name
      const rank = masteryRank(s, sk.id);
      if (rank > 0) this.outlined(`★ ${rank}`, x, ly + 17, "#ffd24a", 12);
      ctx.globalAlpha = 1;
      if (kind === "arena" && s.hunts.elite && !s.hunts.hunting) {
        ctx.globalAlpha = 0.7 + Math.sin(this.time * 3) * 0.3;
        this.outlined(`Elite about: ${s.hunts.elite.name}`, x, y - ARENA_R - 14, "#ff9a6a", 13);
        ctx.globalAlpha = 1;
      }
    }
    for (const w of WORKS) {
      const p = s.works[w.id];
      if (!p) continue;
      const done = p.stage >= w.stages.length;
      ctx.globalAlpha = 0.85;
      this.outlined(p.stage === 0 ? `${w.name} (planned)` : done ? w.name : `${w.name} (${p.stage}/${w.stages.length})`, w.x, w.y + (WORK_LABEL_DY[w.id] ?? 50), done ? "#ffe2b0" : "#ffffff", 13);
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
      this.atlas.draw(ctx, p.frame, p.x, p.y - p.z * 0.6, p.scale * (1 + p.z * 0.004), p.rot, a < 0.3 ? a / 0.3 : 1);
      ps[w++] = p;
    }
    ps.length = w;
  }

  private drawRings(ctx: CanvasRenderingContext2D, dt: number): void {
    this.rings = this.rings.filter((r) => (r.life += dt) < r.max);
    for (const r of this.rings) {
      if (r.life < 0) continue;
      const t = r.life / r.max;
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = 1 - t;
      ctx.lineWidth = 6 * (1 - t) + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, easeOut(t) * r.radius, 0, Math.PI * 2);
      ctx.stroke();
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
