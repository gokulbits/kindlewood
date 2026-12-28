// Moves the arena's creatures: feet that stay where they're put until the body has gone too far
// from them, a spine and tail that lag behind a turn, heads that watch the fighter, and blows with
// a wind-up, a landing and a way back. creatures.ts sculpts the parts it hangs together.
import type { Atlas } from "./atlas";
import type { EnemyAttack, EnemyLook } from "./beasts";
import { drawBody } from "./body";
import type { Pt } from "./body";
import { BUILDS, LIZARD, WYRM, kinOf } from "./creatures";
import type { Build, Kin } from "./creatures";

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (k: number) => k * k * (3 - 2 * k);
const out = (k: number) => 1 - (1 - k) ** 3;
/** how far through a stretch of the attack we are */
const seg = (v: number, a: number, b: number) => clamp((v - a) / (b - a), 0, 1);

/** What a creature is doing this instant. Lengths are world units; it faces -x. */
export interface Act {
  /** toward the fighter is negative */
  dx: number;
  /** off the ground */
  dz: number;
  /** turned to its left or right */
  yaw: number;
  /** 0 to 1, gathered low */
  crouch: number;
  /** body drawn out long (above 0) or bunched up (below) */
  stretch: number;
  /** -1 with the blow wound right up, 0 at rest, 1 as it lands */
  strike: number;
}

const REST: Act = { dx: 0, dz: 0, yaw: 0, crouch: 0, stretch: 0, strike: 0 };

/** Where it is through an attack; v runs 0 to 1 and the blow lands at 0.55 (a spell at 0.62). */
export function attackAct(attack: EnemyAttack, v: number, reach: number): Act {
  const a = { ...REST };
  if (v < 0 || v > 1) return a;
  if (attack === "pounce") {
    if (v < 0.37) {
      // sinks back on its haunches, and holds there a moment
      const k = out(v / 0.37);
      a.dx = 9 * k;
      a.crouch = k;
      a.stretch = -0.12 * k;
      a.strike = -k;
      a.yaw = Math.sin(v * 70) * 0.025 * k;
    } else if (v < 0.55) {
      const k = seg(v, 0.37, 0.55);
      a.dx = mix(9, -reach, k ** 0.85);
      a.dz = Math.sin(k * Math.PI) * 19;
      a.crouch = Math.max(0, 1 - k * 4);
      a.stretch = 0.16 * Math.sin(k * Math.PI);
      a.strike = mix(-1, 1, k);
    } else if (v < 0.66) {
      // lands with its weight on the blow
      const k = seg(v, 0.55, 0.66);
      a.dx = -reach + 2 * k;
      a.crouch = Math.sin(k * Math.PI) * 0.8;
      a.strike = 1 - k * 0.4;
      a.yaw = Math.sin(k * Math.PI) * 0.12;
    } else {
      const k = smooth(seg(v, 0.66, 0.97));
      a.dx = mix(-reach + 2, 0, k);
      a.dz = Math.sin(k * Math.PI) * 6;
      a.strike = 0.6 * (1 - k);
    }
  } else if (attack === "charge") {
    if (v < 0.4) {
      // backs off with its head down, pawing the ground
      const k = out(v / 0.4);
      a.dx = 17 * k;
      a.crouch = 0.6 * k;
      a.strike = -k;
      a.yaw = Math.sin(v * 45) * 0.05 * k;
    } else if (v < 0.55) {
      const k = seg(v, 0.4, 0.55);
      a.dx = mix(17, -reach, k * k * 0.6 + k * 0.4);
      a.crouch = 0.6 * (1 - k);
      a.stretch = 0.09 * k;
      a.strike = mix(-1, 1, k * k);
    } else if (v < 0.68) {
      // the head comes up and round as it hits
      const k = seg(v, 0.55, 0.68);
      a.dx = -reach + 3 * out(k);
      a.stretch = -0.08 * Math.sin(k * Math.PI);
      a.yaw = Math.sin(k * Math.PI) * 0.24;
      a.strike = 1 - k * 0.6;
    } else {
      const k = smooth(seg(v, 0.68, 1));
      a.dx = mix(-reach + 3, 0, k);
      a.strike = 0.4 * (1 - k);
    }
  } else if (attack === "bite") {
    // darts in and snaps twice
    const near = v < 0.24 ? smooth(v / 0.24) : v < 0.64 ? 1 : 1 - smooth(seg(v, 0.64, 1));
    const snap = (at: number) => (v < at ? -Math.max(0, 1 - Math.abs(v - at + 0.08) / 0.07) : Math.max(0, 1 - (v - at) / 0.1));
    a.strike = clamp(snap(0.3) + snap(0.55), -1, 1);
    if (Math.abs(v - 0.3) < 0.03 || Math.abs(v - 0.55) < 0.03) a.strike = 1;
    a.dx = -(reach - 7) * near - Math.max(0, a.strike) * 7 + Math.max(0, -a.strike) * 3;
    a.yaw = Math.sin(v * 26) * 0.1 * near;
    a.crouch = near * 0.4;
  } else if (attack === "slam") {
    if (v < 0.46) {
      const k = smooth(v / 0.46);
      a.dx = -reach * 0.62 * k;
      a.strike = -out(v / 0.46);
      a.stretch = 0.05 * k;
    } else if (v < 0.55) {
      const k = seg(v, 0.46, 0.55);
      a.dx = -reach * mix(0.62, 1, k);
      a.strike = mix(-1, 1, k ** 1.7);
    } else if (v < 0.7) {
      // leans on what it hit before hauling itself up
      const k = seg(v, 0.55, 0.7);
      a.dx = -reach;
      a.crouch = 0.7 * (1 - k * 0.5);
      a.strike = 1;
    } else {
      const k = smooth(seg(v, 0.7, 1));
      a.dx = -reach * (1 - k);
      a.crouch = 0.35 * (1 - k);
      a.strike = 1 - k;
    }
  } else if (attack === "cast") {
    if (v < 0.4) {
      const k = out(v / 0.4);
      a.dx = 6 * k;
      a.strike = -k;
      a.crouch = 0.3 * k;
    } else {
      // throws it, and follows through
      const k = seg(v, 0.4, 0.5);
      const back = smooth(seg(v, 0.62, 1));
      a.dx = mix(6, -7, out(k)) * (1 - back);
      a.strike = mix(-1, 1, k) * (1 - back);
      a.crouch = 0.3 * (1 - k);
    }
  } else {
    // breath: rears back to fill its chest, then sweeps it across
    if (v < 0.3) {
      const k = out(v / 0.3);
      a.dx = 10 * k;
      a.strike = -k;
      a.stretch = -0.06 * k;
    } else {
      const k = seg(v, 0.3, 0.38);
      const back = smooth(seg(v, 0.78, 1));
      a.dx = mix(10, -8, out(k)) * (1 - back);
      a.strike = mix(-1, 1, k) * (1 - back);
      a.crouch = 0.5 * k * (1 - back);
      a.yaw = Math.sin(seg(v, 0.32, 0.78) * Math.PI * 3) * 0.1;
    }
  }
  return a;
}

/** A value pulled back to where it belongs, that overshoots a little on the way. */
export class Spring {
  v = 0;
  speed = 0;
  constructor(
    private stiff: number,
    private damp: number,
  ) {}
  step(dt: number, to = 0): number {
    // in small steps, so a slow frame can't throw it
    for (let left = dt; left > 0; left -= 0.012) {
      const h = Math.min(0.012, left);
      this.speed += ((to - this.v) * this.stiff - this.speed * this.damp) * h;
      this.v += this.speed * h;
    }
    return this.v;
  }
}

export interface Leg {
  /** where the foot likes to be, ahead of and beside the middle of the body */
  home: Pt;
  /** where the leg joins the body */
  root: Pt;
  /** legs in one group lift together */
  group: number;
  /** the foot in the world */
  x: number;
  y: number;
  from: Pt;
  /** seconds into a step, or -1 with the foot down */
  t: number;
  lift: number;
}

export const leg = (hx: number, hy: number, rx: number, ry: number, group: number): Leg => ({ home: { x: hx, y: hy }, root: { x: rx, y: ry }, group, x: 0, y: 0, from: { x: 0, y: 0 }, t: -1, lift: 0 });

interface Going {
  /** where each foot would like to be, in the world */
  want: (l: Leg) => Pt;
  vx: number;
  vy?: number;
  /** size, so big creatures take big steps */
  k: number;
  air: boolean;
  limp?: boolean;
  /** just arrived: feet start where they're wanted */
  fresh?: boolean;
}

/** Keep feet where they are until the body has left them behind, then step, one group at a time. */
export function tread(legs: Leg[], dt: number, o: Going): void {
  const vy = o.vy ?? 0;
  const speed = Math.hypot(o.vx, vy) / o.k;
  // hurrying legs take quicker steps
  const secs = clamp(0.2 - speed * 0.0009, 0.075, 0.2);
  const loose = 3.4 + speed * 0.02;
  for (const l of legs) {
    const want = o.want(l);
    if (o.fresh) {
      l.x = want.x;
      l.y = want.y;
      continue;
    }
    if (o.air || o.limp) {
      // nothing to stand on: feet go with the body
      const f = 1 - Math.exp(-dt * (o.air ? 26 : 11));
      l.x += (want.x - l.x) * f;
      l.y += (want.y - l.y) * f;
      l.t = -1;
      l.lift = 0;
      continue;
    }
    if (l.t >= 0) {
      l.t += dt;
      const u = Math.min(1, l.t / secs);
      // put down a little ahead of where it's needed
      const lead = secs * 0.45;
      l.x = mix(l.from.x, want.x + o.vx * lead, smooth(u));
      l.y = mix(l.from.y, want.y + vy * lead, smooth(u));
      l.lift = Math.sin(u * Math.PI);
      if (u >= 1) l.t = -1;
      continue;
    }
    l.lift = 0;
    const off = Math.hypot(want.x - l.x, want.y - l.y) / o.k;
    const busy = legs.some((q) => q.group !== l.group && q.t >= 0);
    if ((off > loose && !busy) || off > 12) {
      l.t = 0;
      l.from = { x: l.x, y: l.y };
    }
  }
}

/** Legs of these sculpts run this long from joint to joint. */
const LEG = 10.5;
const THIGH = 12;
const SHIN = 14.5;

export class Puppet {
  private legs: Leg[] = [];
  private kin: Kin = "wolf";
  private build: Build = BUILDS.wolf;
  private set = false;
  private x = 0;
  private y = 0;
  private vx = 0;
  private time = 0;
  private act: Act = REST;
  private k = 1;
  private kick = new Spring(130, 15);
  private whip = new Spring(170, 13);
  private tail = new Spring(60, 7);
  private flash = 0;
  private rear = 0;
  /** seconds since it was killed, or -1 */
  private dead = -1;
  private side = 1;

  constructor(
    readonly look: EnemyLook,
    readonly frame: string,
    /** draws it out of step with others of its kind */
    private seed = 0,
  ) {
    const legs: [number, number, number, number, number][] = [];
    if (look.plan === "beast") {
      this.kin = kinOf(look);
      const B = (this.build = BUILDS[this.kin]);
      for (const s of [-1, 1]) {
        legs.push([B.L * 0.6 + 6, s * (B.W * 0.66 + 2.6), B.L * 0.58, s * B.W * 0.5, s < 0 ? 0 : 1]);
        legs.push([-B.L * 0.62 + 1, s * (B.W * 0.72 + 3), -B.L * 0.62, s * B.W * 0.5, s < 0 ? 1 : 0]);
      }
    } else if (look.plan === "lizard" || look.plan === "wyrm") {
      const B = (this.build = look.plan === "wyrm" ? WYRM : LIZARD);
      for (const s of [-1, 1]) {
        legs.push([B.L * 0.5 + 6, s * (B.W + 7), B.L * 0.5, s * B.W * 0.6, s < 0 ? 0 : 1]);
        legs.push([-B.L * 0.6 + 2, s * (B.W + 7), -B.L * 0.6, s * B.W * 0.5, s < 0 ? 1 : 0]);
      }
    } else if (look.plan === "crawler") {
      for (const s of [-1, 1])
        for (let i = 0; i < 3; i++) legs.push([12 - i * 13.5, s * (20 - Math.abs(i - 1) * 1.5), 6 - i * 5, s * 7, (i + (s < 0 ? 0 : 1)) % 2]);
    } else if (look.plan === "golem") for (const s of [-1, 1]) legs.push([-3 + s * 1.4, s * 8.6, 0, s * 6, s < 0 ? 0 : 1]);
    else if (look.plan === "humanoid") for (const s of [-1, 1]) legs.push([1 + s * 3, s * 4.8, 0, s * 4, s < 0 ? 0 : 1]);
    this.legs = legs.map((l) => leg(...l));
  }

  /** How far ahead of its middle it can touch, in world units. */
  front(k: number): number {
    const p = this.look.plan;
    return k * (p === "beast" ? this.build.L + 11 : p === "lizard" || p === "wyrm" ? this.build.L + 15 : p === "crawler" ? 19 : p === "golem" ? 24 : p === "humanoid" ? (this.look.features.includes("armor") ? 40 : 19) : 20);
  }

  /** Where its breath, or whatever it throws, comes from. */
  mouth(): Pt {
    const p = this.look.plan;
    const q = this.at(p === "wyrm" || p === "lizard" ? this.build.L + 14 : p === "spirit" ? 19 : 15, this.act.yaw * 8);
    return { x: q.x, y: q.y - this.act.dz };
  }

  /** Fallen and faded: nothing left to draw. */
  get gone(): boolean {
    return this.dead > 1.3;
  }

  /** How much of it is left to see after it falls. */
  get fade(): number {
    return this.dead < 0.6 ? 1 : 1 - smooth(clamp((this.dead - 0.6) / 0.7, 0, 1));
  }

  /** A blow lands on it. `hard` is about 1 for an ordinary one. */
  hit(hard = 1): void {
    this.kick.speed += 120 * hard;
    this.whip.speed += 4.6 * hard * this.side;
    this.side = -this.side;
    this.flash = 1;
  }

  /** Throws its weight at the fighter, for a boss's big blow. */
  lash(): void {
    this.kick.speed -= 330;
  }

  die(): void {
    if (this.dead < 0) {
      this.dead = 0;
      this.kick.speed += 90;
      this.flash = 1;
    }
  }

  /** `rear` runs 0 to 1 while a boss gathers for its big blow. */
  update(dt: number, x: number, y: number, k: number, act: Act, rear = 0): void {
    this.time += dt;
    if (this.dead >= 0) this.dead += dt;
    this.k = k;
    this.act = act;
    this.rear += (rear - this.rear) * Math.min(1, dt * 14);
    this.flash = Math.max(0, this.flash - dt * 9);
    const nx = x + act.dx + this.kick.step(dt) + this.rear * 7;
    if (!this.set) this.x = nx;
    const vx = dt > 0 ? (nx - this.x) / dt : 0;
    this.vx += (vx - this.vx) * Math.min(1, dt * 18);
    this.x = nx;
    this.y = y;
    this.whip.step(dt);
    this.tail.step(dt, -this.yaw() * 1.6 + Math.sin(this.time * 1.7 + this.seed) * 0.16);
    this.walk(dt);
    this.set = true;
  }

  private yaw(): number {
    const idle = Math.sin(this.time * 0.9 + this.seed) * 0.035;
    return this.act.yaw + this.whip.v + idle + (this.dead > 0 ? smooth(clamp(this.dead / 0.5, 0, 1)) * 0.5 * this.side : 0);
  }

  /** Ahead and aside of the body to where that is in the world. */
  private at(f: number, s: number): Pt {
    const a = this.yaw();
    const c = Math.cos(a);
    const n = Math.sin(a);
    return { x: this.x - (f * c - s * n) * this.k, y: this.y + (f * n + s * c) * this.k };
  }

  private walk(dt: number): void {
    const { act } = this;
    const flat = this.dead >= 0 ? smooth(clamp(this.dead / 0.45, 0, 1)) : 0;
    tread(this.legs, dt, {
      want: (l) => {
        let { x: hx, y: hy } = l.home;
        // front feet reach out with a leap or a swipe, hind feet trail
        if (l.home.x > 0) hx += Math.max(0, act.strike) * 5 - Math.max(0, act.crouch) * 2 + act.stretch * 30;
        else hx += act.crouch * 3 - act.stretch * 34;
        hy *= 1 + act.crouch * 0.1;
        // legs go out from under it as it dies
        return this.at(hx * (1 + flat * 0.22), hy * (1 + flat * 0.55));
      },
      vx: this.vx, k: this.k, air: act.dz > 2, limp: this.dead >= 0, fresh: !this.set,
    });
  }

  /**
   * Draw it. `alpha` fades it in and out. The shade under it stays on the ground while it leaps.
   */
  draw(ctx: CanvasRenderingContext2D, atlas: Atlas, alpha = 1): void {
    const { k, act, look } = this;
    if (alpha <= 0) return;
    const down = this.dead >= 0 ? smooth(clamp(this.dead / 0.5, 0, 1)) : 0;
    const hover = look.plan === "spirit" ? 7 + Math.sin(this.time * 1.8 + this.seed) * 3 : 0;
    const up = (act.dz + hover) * (1 - down);
    const long = look.plan === "golem" || look.plan === "humanoid" ? 0.5 : 0.74;
    ctx.save();
    ctx.translate(this.x + 5 + up * 0.25, this.y + 6 + up * 0.5);
    ctx.scale(1, look.plan === "golem" ? 1 : 0.72);
    atlas.draw(ctx, "softshadow", 0, 0, k * long * (1 - Math.min(0.35, up * 0.012)), 0, alpha * 0.9);
    ctx.restore();
    this.body(ctx, atlas, up, down, alpha);
    if (this.flash > 0.02) {
      // the whole of it catches the light as it's struck
      ctx.globalCompositeOperation = "lighter";
      this.body(ctx, atlas, up, down, alpha * this.flash * 0.55);
      ctx.globalCompositeOperation = "source-over";
    }
  }

  /** Nearer the eye as it rises, flatter as it dies. */
  private body(ctx: CanvasRenderingContext2D, atlas: Atlas, up: number, down: number, alpha: number): void {
    ctx.save();
    ctx.globalAlpha = alpha;
    const g = this.pen(ctx, atlas, alpha, up, 1 + up * 0.007 + this.rear * 0.05 - down * 0.06);
    const p = this.look.plan;
    if (p === "beast") this.beast(g, down);
    else if (p === "lizard" || p === "wyrm") this.reptile(g, down);
    else if (p === "humanoid") this.upright(ctx, atlas, up, down, alpha);
    else if (p === "spirit") this.spirit(g, down);
    else if (p === "golem") this.golem(g, down);
    else this.crawler(g, down);
    ctx.restore();
  }

  /** Ways to place a part, measured ahead of and beside the middle of the body. */
  private pen(ctx: CanvasRenderingContext2D, atlas: Atlas, alpha: number, up: number, big: number) {
    const k = this.k * big;
    const yaw = this.yaw();
    const c = Math.cos(yaw);
    const n = Math.sin(yaw);
    const cx = this.x;
    const cy = this.y - up;
    const name = this.frame;
    const spot = (f: number, s: number): Pt => ({ x: cx - (f * c - s * n) * k, y: cy + (f * n + s * c) * k });
    return {
      k,
      yaw,
      spot,
      /** a part that faces the fighter */
      part: (id: string, f: number, s: number, a = 0, sx = 1, sy = 1) => {
        const p = spot(f, s);
        if (sx === 1 && sy === 1) return atlas.draw(ctx, `${name}.${id}`, p.x, p.y, k, -yaw - a, alpha);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(-yaw - a);
        ctx.scale(sx, sy);
        atlas.draw(ctx, `${name}.${id}`, 0, 0, k, 0, alpha);
        ctx.restore();
      },
      /** one that turns any way, `a` from straight ahead */
      turned: (id: string, f: number, s: number, a = 0, sc = 1) => {
        const p = spot(f, s);
        atlas.draw(ctx, `${name}.${id}`, p.x, p.y, k * sc, Math.PI - yaw - a, alpha);
      },
      /** a limb between two points in the world */
      limb: (id: string, a: Pt, b: Pt, natural: number, fat = 1) => {
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 0.5) return;
        ctx.save();
        ctx.translate(a.x, a.y);
        ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
        ctx.scale(len / natural, k * fat);
        atlas.draw(ctx, `${name}.${id}`, 0, 0, 1, 0, alpha);
        ctx.restore();
      },
      /** a jaw on side `s`, open by `a` */
      fang: (p: Pt, s: number, a: number) => {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.PI - yaw - s * a);
        ctx.scale(k, -k * s);
        atlas.draw(ctx, `${name}.fang`, 0, 0, 1, 0, alpha);
        ctx.restore();
      },
      /** a foot, in the world, pointing `a` from straight ahead */
      foot: (id: string, p: Pt, a: number, sc = 1) => atlas.draw(ctx, `${name}.${id}`, p.x, p.y, k * sc, Math.PI - yaw - a, alpha),
      /** a long part bent sideways along its length; `off` is how far at each distance ahead */
      bent: (id: string, f: number, s: number, a: number, off: (q: number) => number, slices: number, sx = 1, sy = 1) => {
        const fr = atlas.frame(`${name}.${id}`);
        if (!fr) return;
        const res = fr.res ?? 2;
        const p = spot(f, s);
        const wide = Math.ceil(fr.w / slices);
        for (let i = 0; i < fr.w; i += wide) {
          const w = Math.min(wide, fr.w - i);
          const x0 = (i - fr.ax) / res;
          const x1 = (i + w - fr.ax) / res;
          const o0 = off(-x0);
          const o1 = off(-x1);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(-yaw - a);
          ctx.scale(k * sx, k * sy);
          ctx.transform(1, (o1 - o0) / (x1 - x0), 0, 1, x0, o0);
          ctx.drawImage(atlas.canvas, fr.x + i, fr.y, w, fr.h, 0, -fr.ay / res, x1 - x0, fr.h / res);
          ctx.restore();
        }
      },
    };
  }

  /** Where a foot is drawn: up off the ground mid-step, and along with a leaping body. */
  private footAt(l: Leg, up: number): Pt {
    return { x: l.x, y: l.y - l.lift * 2.2 * this.k - up };
  }

  private beast(g: Pen, down: number): void {
    const { L } = this.build;
    const { act, time } = this;
    const big = Math.min(1.3, Math.max(0.8, this.build.leg));
    const up = this.act.dz * (1 - down);
    const long = 1 + act.stretch;
    const wide = 1 - act.stretch * 0.35 + act.crouch * 0.04 + down * 0.07;
    const breath = 1 + Math.sin(time * (2.4 - this.look.size * 0.5)) * 0.014;
    // the back bends into a turn, and sways from foot to foot on the move
    const gait = Math.sin(time * 13) * clamp(Math.abs(this.vx) / 160, 0, 1) * (up > 2 ? 0 : 1);
    const bow = clamp(this.whip.v * 9 + act.yaw * 7 + this.tail.v * 1.2, -4, 4) + gait * 1.1 + down * 3 * this.side;
    const curve = (q: number) => bow * ((q / L) ** 2 - 0.3);
    for (const l of this.legs) {
      const p = this.footAt(l, up);
      const root = g.spot(l.root.x * long, l.root.y * wide + curve(l.root.x));
      g.limb("leg", root, p, LEG);
      g.foot("paw", p, l.home.x > 0 ? -down * 0.6 * Math.sign(l.home.y) : 0, 0.9 * (1 + l.lift * 0.05) * big ** 0.15);
    }
    const f = this.look.features;
    const lash = this.tail.v;
    const thick = f.includes("bushyTail");
    const drag = act.dz > 2 ? 0.2 : 1;
    g.bent("tail", -L * 0.97 * long, curve(-L), lash * 0.8 * drag, (q) => {
      const u = -q / 26;
      return (Math.sin(time * 2.1 - u * 3.4 + this.seed) * (thick ? 1.6 : 3) + lash * 9) * u * u;
    }, thick || f.includes("thinTail") ? 7 : 2);
    g.bent("body", 0, 0, 0, curve, 6, long * breath, wide * breath);
    // head low before the blow, thrown forward into it
    const jab = act.strike > 0 ? act.strike * 3.6 : act.strike * 3 - act.crouch;
    const watch = Math.sin(time * 0.8 + this.seed) * 0.13 * (1 - Math.abs(act.strike)) - act.yaw * 0.5 - this.whip.v * 0.9;
    const neck = L * 0.97 * long + jab - down * 1.5;
    g.part("head", neck, curve(L) + watch * 4, watch + (this.kin === "bull" || this.kin === "stag" || this.kin === "boar" ? Math.max(0, act.strike) * act.yaw * 1.6 : 0) + down * 0.45 * this.side, 1 - Math.max(0, act.crouch) * 0.04, 1);
  }

  private reptile(g: Pen, down: number): void {
    const wyrm = this.look.plan === "wyrm";
    const { L } = this.build;
    const { act, time } = this;
    const up = act.dz * (1 - down);
    const go = clamp(Math.abs(this.vx) / 120, 0, 1);
    const wave = Math.sin(time * 11) * go * 2.4 + Math.sin(time * 1.3 + this.seed) * 0.5 + this.whip.v * 8 + down * 3 * this.side;
    const curve = (q: number) => wave * Math.sin((q / L) * 1.5);
    g.bent("tail", -L * 0.98, curve(-L), this.tail.v * 0.9, (q) => {
      const u = -q / 36;
      return (Math.sin(time * (1.6 + go * 9) - u * 4 + this.seed) * (4 + go * 4) + this.tail.v * 16) * u * u;
    }, 9);
    for (const l of this.legs) {
      const p = this.footAt(l, up);
      const s = Math.sign(l.home.y);
      g.limb("leg", g.spot(l.root.x, l.root.y + curve(l.root.x)), p, LEG + 2, 0.95);
      g.foot("paw", p, s * (l.home.x > 0 ? 0.35 : 0.9));
    }
    const breath = 1 + Math.sin(time * 1.7) * 0.016 + (act.strike < 0 ? -act.strike * 0.07 : 0);
    if (wyrm) {
      // half folded at rest, thrown wide to fill its chest
      const open = clamp(0.66 + Math.sin(time * 1.5 + this.seed) * 0.05 + Math.max(0, -act.strike) * 0.34 + Math.max(0, act.strike) * 0.16 + Math.abs(this.whip.v) * 0.5 + this.rear * 0.3, 0.5, 1.08) * (1 - down * 0.25);
      const beat = 1 + Math.sin(time * 17) * 0.04 * Math.max(0, act.strike);
      g.part("wingl", 5, -5.4 + curve(5), (1 - open) * 0.95, beat, open);
      g.part("wingr", 5, 5.4 + curve(5), -(1 - open) * 0.95, beat, open);
    }
    g.bent("body", 0, 0, 0, curve, 7, 1 + act.stretch, breath);
    const jab = act.strike > 0 ? act.strike * 4.5 : act.strike * 5;
    const watch = Math.sin(time * 0.7 + this.seed) * 0.16 * (1 - Math.abs(act.strike)) - this.whip.v + (this.look.attack === "breath" ? act.yaw * 1.8 : 0);
    const shake = act.strike > 0.8 && wyrm ? Math.sin(time * 60) * 0.025 : 0;
    g.part("head", L * 0.98 + jab, curve(L) + watch * 5, watch + shake + down * 0.5 * this.side, 1 - Math.max(0, -act.strike) * 0.1, 1);
  }

  private upright(ctx: CanvasRenderingContext2D, atlas: Atlas, up: number, down: number, alpha: number): void {
    const { act, time, frame, k } = this;
    const mail = this.look.features.includes("armor");
    const face = Math.PI - this.yaw();
    const x = this.x;
    const y = this.y;
    const at = (f: number, s: number): Pt => this.at(f, s);
    const rise = (p: Pt): Pt => ({ x: p.x, y: p.y - up });
    const wind = Math.max(0, -act.strike);
    const hit = Math.max(0, act.strike);
    const sway = Math.sin(time * 1.5 + this.seed);
    const c = Math.cos(face);
    const n = Math.sin(face);
    const feet = this.legs.map((l) => {
      // back into the body's own terms, which is how it wants them
      const dx = (l.x - x) / k;
      const dy = (l.y - y) / k;
      return { x: dx * c + dy * n, y: -dx * n + dy * c };
    });
    // the body's own left is on the far side now it faces us the other way
    const [far, near] = feet;
    let left: Pt;
    let right: Pt;
    let tool: (() => void) | undefined;
    let twist = sway * 0.05;
    let lean = hit * 4 - wind * 2 + act.crouch * 1.5;
    if (this.look.attack === "cast") {
      // draws the fire together between its hands, then throws it
      const r = 11 + hit * 5 - wind * 3;
      const gap = mix(8, 3.2, Math.max(wind, hit));
      left = at(r, gap);
      right = at(r, -gap);
      lean -= wind;
    } else if (mail) {
      // two hands on the hilt: over the head, then down. The blade looks short as it comes up at us
      const lift = wind * 1.35;
      const a = mix(-0.55, 0, Math.max(wind, hit)) + sway * 0.03;
      const r = 11.5 + hit * 4 - wind * 5;
      const hx = at(r, -1.5 + 4 * (1 - Math.max(wind, hit)));
      const aim = face - a;
      const len = mix(1, 0.34, Math.sin(lift));
      right = rise(hx);
      left = rise({ x: hx.x + Math.cos(aim) * 3.6 * k * len, y: hx.y + Math.sin(aim) * 3.6 * k * len });
      tool = () => {
        ctx.save();
        ctx.translate(right.x, right.y);
        ctx.rotate(aim);
        ctx.scale(len, 1 + wind * 0.12);
        atlas.draw(ctx, `${frame}.blade`, 0, 0, k * 0.92, 0, alpha);
        ctx.restore();
      };
    } else {
      // arms hang long and low; one goes back over the shoulder and comes down like a flail
      const arm = this.side;
      const swing = (s: number) => {
        const lead = s === arm ? 1 : 0.45;
        return at(9 + hit * 7 * lead - wind * 8 * lead + sway * 0.6 * s, s * (11 - hit * 6 * lead + wind * 3 * lead));
      };
      left = swing(1);
      right = swing(-1);
      twist += (wind * 0.5 - hit * 0.45) * arm;
    }
    if (down > 0) {
      left = at(mix(8, 13, down), 13);
      right = at(mix(8, 5, down), -14);
    }
    if (!mail) {
      left = rise(left);
      right = rise(right);
    }
    if (this.look.features.includes("wings")) {
      const g = this.pen(ctx, atlas, alpha, up, 1);
      const open = clamp(0.62 + Math.sin(time * 9) * 0.1 + wind * 0.4 + hit * 0.2, 0.4, 1.08) * (1 - down * 0.4);
      g.part("wingl", -2, -4, (1 - open) * 0.9, 1, open);
      g.part("wingr", -2, 4, -(1 - open) * 0.9, 1, open);
    }
    drawBody(ctx, atlas, frame, x, y, {
      face, twist, lean, up, left, right,
      look: Math.sin(time * 0.7 + this.seed) * 0.2 * (1 - wind - hit) - this.whip.v,
      scale: k * (1 + sway * 0.008 + wind * 0.03),
      crouch: clamp(act.crouch + down * 1.5, 0, 2),
      feet: { left: near, right: far },
      alpha,
    }, tool, mail && wind > 0.6);
  }

  private spirit(g: Pen, down: number): void {
    const { act, time } = this;
    const s = this.seed;
    const trail = clamp(-this.vx / 90, -0.6, 1);
    const shrink = 1 - down * 0.35;
    // the cloth streams behind it and never hangs still
    g.bent("body", 2, 0, this.tail.v * 0.5, (q) => {
      const u = -q / 36;
      return u <= 0 ? 0 : (Math.sin(time * 2.6 - u * 5 + s) * 4.6 + Math.sin(time * 4.3 - u * 9 + s * 2) * 1.7 + this.tail.v * 9) * u ** 1.4;
    }, 10, (1 + trail * 0.12 + act.strike * 0.05 + Math.sin(time * 1.9 + s) * 0.03) * (1 + down * 0.3), (1 - trail * 0.1 - act.strike * 0.08) * shrink);
    const wind = Math.max(0, -act.strike);
    const hit = Math.max(0, act.strike);
    for (const side of [-1, 1]) {
      const float = Math.sin(time * 1.7 + side + s) * 1.2;
      g.part("arm", 1.5 - wind * 2 + hit * 3, side * (9 - hit * 2.4), -side * (0.2 + wind * 0.55 - hit * 0.2) + float * 0.05 + side * down * 0.9, 1 - wind * 0.15 + hit * 0.18, 1);
    }
    g.part("head", 3 + hit * 2.4 - wind * 2, -this.whip.v * 5, Math.sin(time * 0.9 + s) * 0.14 * (1 - hit - wind) - this.whip.v, 1, 1);
  }

  private golem(g: Pen, down: number): void {
    const { act, time } = this;
    const wind = Math.max(0, -act.strike);
    const hit = Math.max(0, act.strike);
    const heavy = Math.sin(time * 1.2 + this.seed) * 0.5;
    const apart = down * 5;
    for (const l of this.legs) g.foot("foot", this.footAt(l, 0), 0, 1);
    const fists = [-1, 1].map((s) => {
      // knuckles on the ground at rest; both go up over its head, and come down together
      const swing = Math.sin(time * 1.2 + this.seed + s) * 0.8 - (this.vx / 60) * s * 0.6;
      return { s, f: 12 + swing + hit * 10 - wind * 9 + apart, a: s * (15.5 - hit * 7 - wind * 5 + apart), up: 1 + wind * 0.24 };
    });
    const links = () => {
      for (const p of fists) {
        const f = mix(1, p.f, 0.55);
        const a = mix(p.s * 13.4, p.a, 0.5);
        g.turned("link", f, a, p.s * 0.6, 1 + wind * 0.08);
      }
    };
    const hands = () => {
      for (const p of fists) g.turned("fist", p.f, p.a, -p.s * 0.12, p.up);
    };
    if (wind <= 0.3) {
      links();
      hands();
    }
    g.turned("body", heavy * 0.3 + hit * 2.4 - wind * 1.6 - apart * 0.4, 0, down * 0.3, 1 + heavy * 0.008);
    for (const s of [-1, 1]) g.turned("shoulder", 1 + hit * 3 - wind * 2.4 - apart * 0.5, s * (13.4 + heavy * 0.2 + apart * 0.9), s * (0.2 - hit * 0.4 + down), 1 + wind * 0.07);
    const look = Math.sin(time * 0.6 + this.seed) * 0.16 * (1 - hit - wind) - this.whip.v * 0.7;
    g.turned("head", 9 + hit * 3.4 - wind * 2 + apart * 1.3, look * 3 + apart * 0.4, look + down * 0.8, 1);
    if (wind > 0.3) {
      links();
      hands();
    }
  }

  private crawler(g: Pen, down: number): void {
    const { act, time } = this;
    const up = act.dz;
    const go = clamp(Math.abs(this.vx) / 120, 0, 1);
    const bob = Math.sin(time * 24) * go * 0.5;
    for (const l of this.legs) {
      const p = this.footAt(l, up);
      const root = g.spot(l.root.x, l.root.y);
      const s = Math.sign(l.home.y);
      // the knee stands up and out, so from above the leg folds toward the middle one
      const dx = p.x - root.x;
      const dy = p.y - root.y;
      const d = Math.hypot(dx, dy) || 1;
      const bow = (l.home.x > 0 ? 1 : -1) * s * (3.4 - down * 6) * g.k;
      const knee = { x: root.x + dx * 0.5 + (dy / d) * bow, y: root.y + dy * 0.5 - (dx / d) * bow - 2 * g.k * (1 - down) };
      g.limb("shin", knee, p, SHIN);
      g.limb("thigh", root, knee, THIGH);
    }
    const pump = 1 + Math.sin(time * 2.6) * 0.025;
    g.part("tail", -4, bob * 0.5, this.tail.v * 0.45 + Math.sin(time * 2 + this.seed) * 0.05, pump, pump);
    const gape = act.strike < 0 ? 0.35 - act.strike * 0.75 : act.strike > 0 ? 0.35 - act.strike * 0.5 : 0.3 + Math.max(0, Math.sin(time * 3.1)) ** 6 * 0.3;
    const jab = act.strike * 2.4;
    for (const s of [-1, 1]) {
      const p = g.spot(16 + jab, s * 2.8);
      g.fang(p, s, gape);
    }
    g.part("body", jab, bob, Math.sin(time * 1.1 + this.seed) * 0.03 + down * 0.2 * this.side);
  }
}

type Pen = ReturnType<Puppet["pen"]>;
