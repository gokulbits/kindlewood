// The arena fighter: swordplay in key poses (a wind-up, the blow, a follow-through, back on guard),
// feet that step to keep up with the body, and a trail where the blade has just been.
import type { Atlas } from "./atlas";
import { drawBody } from "./body";
import type { Pt } from "./body";
import { Spring, leg, tread } from "./puppet";
import type { Leg } from "./puppet";

export type FighterMove = "slash" | "backhand" | "thrust" | "overhead" | "spin";
/** The order moves come in, so no two rounds running look the same. */
export const FIGHTER_MOVES: FighterMove[] = ["slash", "backhand", "thrust", "overhead", "slash", "spin", "backhand", "thrust"];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** One instant of a swing. Angles are from the way the fighter faces; the blow lands at u = 0.5. */
interface Pose {
  /** share of the way to the foe */
  go: number;
  /** off the ground */
  up: number;
  /** whole body turned */
  rot: number;
  /** which way the blade points */
  blade: number;
  /** where the sword hand is round the body, and how far out */
  ha: number;
  hr: number;
  /** shoulders against hips */
  twist: number;
  lean: number;
  /** how long the blade looks: short as it comes up toward us */
  len: number;
}

type Ease = "in" | "out" | "both";
const GUARD: Pose = { go: 0, up: 0, rot: 0, blade: -0.3, ha: 0.62, hr: 11.6, twist: 0.06, lean: 0.4, len: 1 };
const at = (u: number, ease: Ease, p: Partial<Pose>): [number, Ease, Pose] => [u, ease, { ...GUARD, ...p }];

/** Key poses by move; each is reached from the one before with its own easing. */
const MOVES: Record<FighterMove, [number, Ease, Pose][]> = {
  slash: [
    at(0, "both", {}),
    at(0.3, "out", { go: -0.18, blade: 2.2, ha: 1.45, hr: 10.6, twist: 0.6, lean: -1.4, len: 0.84 }),
    at(0.38, "both", { go: -0.16, blade: 2.34, ha: 1.5, hr: 10.4, twist: 0.64, lean: -1.5, len: 0.82 }),
    at(0.5, "in", { go: 1, blade: 0.2, ha: 0.42, hr: 13, twist: -0.05, lean: 3.4 }),
    at(0.6, "out", { go: 1.05, blade: -1.7, ha: -0.4, hr: 11.6, twist: -0.6, lean: 2.8 }),
    at(0.7, "both", { go: 0.9, blade: -1.85, ha: -0.45, hr: 11, twist: -0.6, lean: 1.8 }),
    at(1, "both", {}),
  ],
  backhand: [
    at(0, "both", {}),
    at(0.3, "out", { go: -0.14, blade: -2.2, ha: -0.62, hr: 9.6, twist: -0.62, lean: -1, len: 0.86 }),
    at(0.38, "both", { go: -0.12, blade: -2.32, ha: -0.68, hr: 9.4, twist: -0.66, lean: -1.1, len: 0.84 }),
    at(0.5, "in", { go: 1, blade: -0.2, ha: 0.28, hr: 13, twist: -0.02, lean: 3.4 }),
    at(0.6, "out", { go: 1.04, blade: 1.5, ha: 1.05, hr: 12, twist: 0.5, lean: 2.6 }),
    at(0.7, "both", { go: 0.88, blade: 1.62, ha: 1.12, hr: 11.6, twist: 0.5, lean: 1.6 }),
    at(1, "both", {}),
  ],
  thrust: [
    at(0, "both", {}),
    at(0.32, "out", { go: -0.32, blade: 0, ha: 1.4, hr: 8, twist: 0.5, lean: -1.8 }),
    at(0.4, "both", { go: -0.34, blade: 0, ha: 1.44, hr: 7.8, twist: 0.54, lean: -2 }),
    at(0.5, "in", { go: 1.12, blade: -0.03, ha: 0.38, hr: 14, twist: -0.42, lean: 5 }),
    at(0.6, "both", { go: 1.16, blade: -0.03, ha: 0.36, hr: 14, twist: -0.44, lean: 5 }),
    at(0.72, "out", { go: 0.7, blade: 0.05, ha: 0.7, hr: 11, twist: 0.1, lean: 1 }),
    at(1, "both", {}),
  ],
  overhead: [
    at(0, "both", {}),
    at(0.28, "out", { go: 0.05, up: 1, blade: 0.05, ha: 0.2, hr: 5, twist: 0.1, lean: -2, len: 0.3 }),
    at(0.4, "out", { go: 0.62, up: 16, blade: 0, ha: 0.1, hr: 4, twist: 0, lean: -1.6, len: 0.22 }),
    at(0.5, "in", { go: 1.02, up: 0, blade: 0, ha: 0.08, hr: 12.6, twist: 0, lean: 4.6 }),
    at(0.64, "both", { go: 1.02, up: 0, blade: 0.03, ha: 0.1, hr: 12, twist: 0, lean: 4.2 }),
    at(1, "both", {}),
  ],
  spin: [
    at(0, "both", {}),
    at(0.24, "out", { go: -0.1, rot: 0.55, blade: 1.5, ha: 1.3, hr: 11, twist: 0.4, lean: -0.6 }),
    at(0.5, "in", { go: 0.95, rot: -5.9, blade: 0.7, ha: 0.8, hr: 13.4, twist: 0.1, lean: 1.4 }),
    at(0.62, "out", { go: 0.98, rot: -Math.PI * 2 - 0.35, blade: 0.5, ha: 0.75, hr: 13, twist: -0.2, lean: 1.6 }),
    at(1, "both", { rot: -Math.PI * 2 }),
  ],
};
/** When the blade is moving fast enough to leave a trail. */
const FAST: Record<FighterMove, [number, number]> = { slash: [0.4, 0.6], backhand: [0.4, 0.6], thrust: [0.42, 0.51], overhead: [0.42, 0.51], spin: [0.3, 0.6] };

const EASE: Record<Ease, (k: number) => number> = { in: (k) => k ** 1.9, out: (k) => 1 - (1 - k) ** 2.4, both: (k) => k * k * (3 - 2 * k) };

export function poseAt(move: FighterMove | null, u: number): Pose {
  if (!move) return GUARD;
  const keys = MOVES[move];
  let i = 1;
  while (i < keys.length - 1 && u > keys[i][0]) i++;
  const [u0, , a] = keys[i - 1];
  const [u1, ease, b] = keys[i];
  const k = EASE[ease](clamp((u - u0) / (u1 - u0), 0, 1));
  const p = { ...a };
  for (const key of Object.keys(p) as (keyof Pose)[]) p[key] = mix(a[key], b[key], k);
  return p;
}

const SCALE = 1.25;
/** Blade from guard to point, along the sword sprite. */
const EDGE = [7, 35] as const;

export class Fighter {
  private legs: Leg[] = [leg(5, -4.8, 0, -3, 0), leg(-4.6, 5.4, 0, 3, 1)];
  private x = 0;
  private y = 0;
  private vx = 0;
  private set = false;
  private time = 0;
  private back = new Spring(150, 15);
  private turn = new Spring(170, 14);
  private flash = 0;
  private pose = GUARD;
  private move: FighterMove | null = null;
  private u = 0;
  private lunge = 0;

  /** A blow lands on them. */
  hit(hard = 1): void {
    this.back.speed -= 130 * hard;
    this.turn.speed += (Math.random() < 0.5 ? -1 : 1) * 4 * hard;
    this.flash = 1;
  }

  /** `u` runs 0 to 1 through a move; `lunge` is how far off the foe is; `tap` is an extra quick jab. */
  update(dt: number, x: number, y: number, move: FighterMove | null, u: number, lunge: number, tap: number): void {
    this.time += dt;
    this.move = move;
    this.u = u;
    this.lunge = lunge;
    this.flash = Math.max(0, this.flash - dt * 6);
    this.turn.step(dt);
    const p = { ...poseAt(move, u) };
    if (tap > 0 && !move) {
      const k = Math.sin(Math.min(1, tap) ** 1.6 * Math.PI);
      p.go += k * 0.45;
      p.blade -= k * 0.9;
      p.twist -= k * 0.4;
      p.lean += k * 2.4;
    } else if (tap > 0) p.go += tap * 0.1;
    const ready = move ? 0 : 1;
    p.blade += Math.sin(this.time * 1.7) * 0.05 * ready;
    p.twist += Math.sin(this.time * 1.7 + 0.6) * 0.03 * ready;
    this.pose = p;
    const nx = x + p.go * lunge + this.back.step(dt);
    // weight shifting from foot to foot between blows
    const ny = y + Math.sin(this.time * 0.9) * 1.1 * ready;
    if (!this.set) this.x = nx;
    this.vx += ((dt > 0 ? (nx - this.x) / dt : 0) - this.vx) * Math.min(1, dt * 18);
    this.x = nx;
    this.y = ny;
    const c = Math.cos(p.rot);
    const n = Math.sin(p.rot);
    tread(this.legs, dt, {
      want: (l) => ({ x: nx + (l.home.x * c - l.home.y * n) * SCALE, y: ny + (l.home.x * n + l.home.y * c) * SCALE }),
      vx: this.vx, k: SCALE, air: p.up > 2, fresh: !this.set,
    });
    this.set = true;
  }

  get at(): Pt {
    return { x: this.x, y: this.y - this.pose.up };
  }

  private hand(p: Pose, x: number, y: number): Pt {
    const a = p.rot + p.ha;
    const k = SCALE * 0.82 * (1 + p.up * 0.007);
    return { x: x + Math.cos(a) * p.hr * k, y: y - p.up + Math.sin(a) * p.hr * k };
  }

  /** Where the blade has been in the last instant: brightest at the edge, gone at the tail. */
  private trail(ctx: CanvasRenderingContext2D): void {
    const { move, u } = this;
    if (!move) return;
    const [u0, u1] = FAST[move];
    const fade = 1 - clamp((u - u1) / 0.09, 0, 1);
    if (u <= u0 || fade <= 0) return;
    const N = 12;
    const span = move === "spin" ? 0.15 : 0.1;
    const x0 = this.x - this.pose.go * this.lunge;
    const ends = (uu: number, f: number): Pt => {
      const p = poseAt(move, uu);
      const h = this.hand(p, x0 + p.go * this.lunge, this.y);
      const a = p.rot + p.blade;
      const r = mix(EDGE[0], EDGE[1], f) * p.len;
      return { x: h.x + Math.cos(a) * r, y: h.y + Math.sin(a) * r };
    };
    for (let i = 0; i < N; i++) {
      const a = Math.max(u0, Math.min(u, u1) - (i / N) * span);
      const b = Math.max(u0, Math.min(u, u1) - ((i + 1) / N) * span);
      if (a - b < 1e-4) break;
      const k = (1 - i / N) ** 1.6 * fade;
      for (const [f0, f1, alpha] of [[0.3, 0.62, 0.16], [0.62, 0.9, 0.36], [0.9, 1, 0.6]]) {
        const q = [ends(a, f0), ends(a, f1), ends(b, f1), ends(b, f0)];
        ctx.fillStyle = "#dfe6ea";
        ctx.globalAlpha = alpha * k;
        ctx.beginPath();
        ctx.moveTo(q[0].x, q[0].y);
        for (const p of q.slice(1)) ctx.lineTo(p.x, p.y);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  /** `worn` is drawn under or over the body, turned with the shoulders. */
  draw(ctx: CanvasRenderingContext2D, atlas: Atlas, sword: string, gear: { hand?: string; boot?: string }, worn?: { under: boolean; draw: (x: number, y: number, scale: number, rot: number) => void }): void {
    this.trail(ctx);
    const p = this.pose;
    const k = SCALE * (1 + p.up * 0.007);
    const c = Math.cos(p.rot);
    const n = Math.sin(p.rot);
    const hand = this.hand(p, this.x, this.y);
    const blade = p.rot + p.blade;
    const both = this.move === "overhead";
    const breath = Math.sin(this.time * 2.1);
    const twist = p.twist + this.turn.v;
    const chest = { x: this.x + c * p.lean * k, y: this.y - p.up + n * p.lean * k };
    const [front, rear] = this.legs.map((l) => {
      const dx = (l.x - this.x) / k;
      const dy = (l.y - l.lift * 2 - this.y) / k;
      return { x: dx * c + dy * n, y: -dx * n + dy * c };
    });
    // the free hand keeps the balance: out in front on guard, thrown back as the sword goes forward
    const off = p.rot + twist - 0.95 - Math.max(0, p.go) * 0.75;
    const left = both ? { x: hand.x - Math.cos(blade) * 3.4 * p.len, y: hand.y - Math.sin(blade) * 3.4 * p.len } : { x: chest.x + Math.cos(off) * 11.5 * k * 0.9, y: chest.y + Math.sin(off) * 11.5 * k * 0.9 };
    const body = () =>
      drawBody(ctx, atlas, "fighter", this.x, this.y, {
        face: p.rot, twist, look: -twist * 0.2 + this.turn.v * 0.4, lean: p.lean + breath * 0.12, scale: k * (1 + breath * 0.006), up: p.up,
        crouch: 0.2 + Math.max(0, p.go) * 0.4, right: hand, left, feet: { left: front, right: rear }, gear,
      }, () => {
        ctx.save();
        ctx.translate(hand.x, hand.y);
        ctx.rotate(blade);
        ctx.scale(p.len, 1);
        atlas.draw(ctx, sword, 0, 0, 1.06 * (1 + p.up * 0.007));
        ctx.restore();
      }, p.len < 0.5);
    const wear = () => worn?.draw(chest.x, chest.y, k, p.rot + twist);
    if (worn?.under) wear();
    body();
    if (worn && !worn.under) wear();
    if (this.flash > 0.02) {
      ctx.globalCompositeOperation = "lighter";
      drawBody(ctx, atlas, "fighter", this.x, this.y, { face: p.rot, twist, lean: p.lean, scale: k, up: p.up, right: hand, left, feet: { left: front, right: rear }, gear, alpha: this.flash * 0.36 });
      ctx.globalCompositeOperation = "source-over";
    }
  }
}
