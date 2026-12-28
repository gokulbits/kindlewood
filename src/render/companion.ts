// Moves the camp dog (dog.ts sculpts it): trots along the trails with its feet planted, sits by
// whatever's waiting for you, noses about when nothing is, and curls up by the fire at night.
import type { Atlas } from "./atlas";
import type { Pt } from "./body";
import { turnTo } from "./body";
import { DOG_L, DOG_W } from "./dog";
import { clamp, mix, smooth } from "./poses";
import { Spring, leg, tread } from "./puppet";

export type Pose = "stand" | "sit" | "curl";

export interface Place extends Pt {
  /** which way it faces once it's there */
  face: number;
  pose: Pose;
  /** changes when it has somewhere else to be */
  key: string;
}

const TROT = 92;
const AMBLE = 44;
/** Seconds to go from one pose to another. */
const SETTLE = 0.42;

export class Dog {
  x = 0;
  y = 0;
  private face = 0;
  private speed = 0;
  private place: Place | null = null;
  private way: Pt[] = [];
  private time = 0;
  private pose: Pose = "stand";
  /** how far into the pose it is, 0 to 1 */
  private into = 1;
  /** seconds left of being made a fuss of */
  private joy = 0;
  private hop = 0;
  private sway = new Spring(70, 9);
  private legs = [-1, 1].flatMap((s) => [leg(DOG_L * 0.56 + 1.2, s * (DOG_W * 0.72 + 1.5), DOG_L * 0.5, s * DOG_W * 0.42, s < 0 ? 0 : 1), leg(-DOG_L * 0.6 - 0.6, s * (DOG_W * 0.76 + 1.5), -DOG_L * 0.56, s * DOG_W * 0.42, s < 0 ? 1 : 0)]);
  private fresh = true;

  /** Send it somewhere. The first time, it's simply there. */
  go(to: Place, route: (from: Pt, to: Pt) => Pt[]): void {
    if (this.place?.key === to.key) return;
    if (!this.place) {
      Object.assign(this, { x: to.x, y: to.y, face: to.face, pose: to.pose, way: [] });
    } else this.way = route(this, to);
    this.place = to;
  }

  /** Where it's going, or sitting. */
  get at(): string {
    return this.place?.key ?? "";
  }

  get there(): boolean {
    return !this.way.length;
  }

  pet(): void {
    this.joy = 2.2;
    this.hop = 1;
  }

  update(dt: number, watch: Pt | null): void {
    const { place } = this;
    if (!place) return;
    this.time += dt;
    this.joy = Math.max(0, this.joy - dt);
    this.hop = Math.max(0, this.hop - dt * 2.6);
    const up = this.way.length ? "stand" : place.pose;
    // gets up before it goes anywhere, and arrives before it sits
    if (this.pose !== up) {
      this.into -= dt / SETTLE;
      if (this.into <= 0) {
        this.pose = up;
        this.into = 0;
      }
    } else this.into = Math.min(1, this.into + dt / SETTLE);

    const from = { x: this.x, y: this.y };
    const was = this.face;
    if (this.way.length && this.pose === "stand") {
      let left = 0;
      let a: Pt = this;
      for (const p of this.way) {
        left += Math.hypot(p.x - a.x, p.y - a.y);
        a = p;
      }
      // a long way off it trots; close by it ambles, and slows to stop
      const want = Math.min(left > 130 ? TROT : AMBLE, 14 + left * 2.4);
      this.speed += (want - this.speed) * Math.min(1, dt * 4);
      while (this.way.length > 1 && Math.hypot(this.way[0].x - this.x, this.way[0].y - this.y) < 15) this.way.shift();
      const next = this.way[0];
      const d = Math.hypot(next.x - this.x, next.y - this.y);
      const step = this.speed * dt;
      if (this.way.length === 1 && d <= Math.max(1, step)) {
        this.x = next.x;
        this.y = next.y;
        this.way = [];
      } else {
        const head = Math.atan2(next.y - this.y, next.x - this.x);
        const off = Math.abs(turnTo(this.face, head, 1) - this.face);
        this.face = turnTo(this.face, head, Math.min(1, dt * 7));
        // goes where it's facing, and nearly stops to turn right round; close to, it steps across
        const k = clamp(1.25 - off * 0.8, 0.12, 1);
        const by = d < 22 ? head : this.face;
        this.x += Math.cos(by) * step * k;
        this.y += Math.sin(by) * step * k;
      }
    } else {
      this.speed *= Math.exp(-dt * 8);
      this.face = turnTo(this.face, place.face, Math.min(1, dt * 4));
    }
    const turned = dt > 0 ? (this.face - was) / dt : 0;
    this.sway.step(dt, clamp(-turned * 0.14, -0.7, 0.7));
    const vx = dt > 0 ? (this.x - from.x) / dt : 0;
    const vy = dt > 0 ? (this.y - from.y) / dt : 0;
    tread(this.legs, dt, { want: (l) => this.spot(l.home.x, l.home.y), vx, vy, k: 0.8, air: this.hop > 0.05, fresh: this.fresh });
    this.fresh = false;
    // looks at whoever's nearest, now and then
    const seen = watch ? Math.atan2(watch.y - this.y, watch.x - this.x) : this.face;
    const near = clamp(turnTo(this.face, seen, 1) - this.face, -1.1, 1.1);
    const glance = smooth(clamp(Math.sin(this.time * 0.43) * 2.4, 0, 1));
    const about = Math.sin(this.time * 0.7) * 0.22 + Math.sin(this.time * 0.31 + 2) * 0.3;
    const to = this.speed > 12 ? clamp(turned * 0.2, -0.5, 0.5) : this.pose === "curl" ? 0 : this.joy > 0 ? near : mix(about, near, glance);
    this.look += (to - this.look) * Math.min(1, dt * 5);
  }
  private look = 0;

  private spot(f: number, s: number): Pt {
    const c = Math.cos(this.face);
    const n = Math.sin(this.face);
    return { x: this.x + f * c - s * n, y: this.y + f * n + s * c };
  }

  /** `named` dogs wear a neckerchief. */
  draw(ctx: CanvasRenderingContext2D, atlas: Atlas, named: boolean): void {
    if (!this.place) return;
    const { time, pose, face } = this;
    const up = Math.sin(this.hop * Math.PI) * 5;
    // sinks as it settles
    const k = 1 - (1 - smooth(this.into)) * 0.07 + up * 0.012;
    const part = (id: string, f: number, s: number, a = 0, sc = 1, squash = 1) => {
      const p = this.spot(f, s);
      if (squash === 1) return atlas.draw(ctx, `dog.${id}`, p.x, p.y - up, sc, face + a);
      ctx.save();
      ctx.translate(p.x, p.y - up);
      ctx.rotate(face + a);
      ctx.scale(sc, sc * squash);
      atlas.draw(ctx, `dog.${id}`, 0, 0, 1);
      ctx.restore();
    };
    ctx.save();
    ctx.translate(this.x + 2 + up * 0.3, this.y + 3 + up * 0.5);
    ctx.rotate(face);
    ctx.scale(pose === "curl" ? 0.36 : pose === "sit" ? 0.36 : 0.44, pose === "curl" ? 0.34 : 0.24);
    atlas.draw(ctx, "softshadow", 0, 0, 1);
    ctx.restore();

    const happy = this.joy > 0 ? 1 : pose === "sit" ? 0.45 : pose === "curl" ? 0 : clamp(this.speed / 70, 0.12, 0.6);
    const wag = Math.sin(time * (this.joy > 0 ? 21 : 11)) * happy * 0.75 + this.sway.v;
    const breath = 1 + Math.sin(time * (pose === "curl" ? 1.5 : 2.6)) * (pose === "curl" ? 0.018 : 0.01);

    if (pose === "curl") {
      part("curled", 0, 0, 0, k, breath);
      // lifts its head if anyone makes a fuss
      const wake = clamp(this.joy * 1.5, 0, 1);
      if (named) part("scarf", 8.2, 1.4, 1.5, 0.9 * k);
      part(wake > 0.3 ? "head" : "asleep", mix(7.4, 8.4, wake), mix(5.2, 4.4, wake), mix(2.5, 1.1, wake) + Math.sin(time * 1.5) * 0.012, 0.98 * k);
      return;
    }
    if (pose === "sit") {
      part("tail", -7.4, 0, wag * 0.85);
      for (const s of [-1, 1]) {
        part("paw", 0.6, s * 6, s * 0.3);
        part("paw", 8.4, s * 2.5, s * 0.06);
      }
      part("sat", 0, 0, wag * 0.03, k, breath);
      if (named) part("scarf", 5.4, 0, this.look * 0.3, 0.92);
      part("head", 8.2, this.look * 1.2, this.look, 1.04 * k);
      return;
    }
    for (const l of this.legs) {
      const p = { x: l.x, y: l.y - l.lift * 1.6 - up };
      const root = this.spot(l.root.x, l.root.y);
      root.y -= up;
      const len = Math.hypot(p.x - root.x, p.y - root.y);
      if (len > 0.4) {
        ctx.save();
        ctx.translate(root.x, root.y);
        ctx.rotate(Math.atan2(p.y - root.y, p.x - root.x));
        ctx.scale(clamp(len / 8, 0.3, 1.3), 1);
        atlas.draw(ctx, "dog.leg", 0, 0, 1);
        ctx.restore();
      }
      atlas.draw(ctx, "dog.paw", p.x, p.y, 1 + l.lift * 0.06, face);
    }
    const gait = Math.sin(time * 15) * clamp(this.speed / 90, 0, 1);
    part("tail", -DOG_L * 0.95, 0, wag);
    part("body", 0, 0, -wag * 0.05 + gait * 0.025, k, breath);
    if (named) part("scarf", DOG_L * 0.74, 0, this.look * 0.3, 0.92);
    // nose to the ground when it's in no hurry
    part("head", DOG_L * 1.02 + gait * 0.3, this.look * 1.4, this.look + gait * 0.03, k);
  }
}
