// The camp dog, sculpted: a rough-coated mutt with a dark saddle, white socks and one ear that
// won't stay up. It turns every way, so its parts are lit from overhead and face +x.
// companion.ts hangs them together and walks them about.
import { coat, ear, eye, flat, girth, mixed, times, tube } from "./creatures";
import type { Part, Ring } from "./creatures";
import { rnd } from "./paint";
import { clamp, cloth, noise, plain } from "./relief";
import type { Rgb } from "./relief";

/** Pixels per unit: it's small, and people look at it closely. */
export const DOG_RES = 5;

const TAN: Rgb = [0.5, 0.31, 0.16];
const DARK: Rgb = [0.16, 0.105, 0.075];
const WHITE: Rgb = [0.7, 0.65, 0.57];
const under = (c: Rgb) => flat(times(c, 0.5));

/** Half the body's length and width. */
export const DOG_L = 11;
export const DOG_W = 4.7;

/** Saddle over the back, tan down the sides, white round the neck. `u` runs -1 at the tail to 1. */
function fur(u: number, v: number, x: number, y: number): Rgb {
  const edge = (noise(x * 0.42 + 5, y * 0.42) - 0.5) * 0.7;
  const saddle = clamp((0.72 - Math.abs(v) + edge) * 3, 0, 1) * clamp((0.55 - u + edge) * 5, 0, 1) * clamp((u + 0.98) * 6, 0, 1);
  const ruff = clamp((u - 0.68 + edge * 0.35) * 6, 0, 1);
  return mixed(mixed(times(TAN, 1.08 - Math.abs(v) * 0.2), DARK, saddle * 0.9), WHITE, ruff);
}

const body: Part = {
  id: "body", w: 34, h: 22, ax: 17, ay: 11, turns: true,
  sculpt: (t) => {
    const r = rnd(41);
    const at = (u: number) => 17 + u * DOG_L;
    const W = DOG_W;
    const rings: Ring[] = [[at(-1.06), W * 0.2, 3], [at(-0.9), W * 0.62, 5.4], [at(-0.55), W * 0.96, 7.6], [at(-0.1), W * 0.78, 7.2], [at(0.42), W, 8.4], [at(0.78), W * 0.76, 7.8], [at(1.1), W * 0.5, 6.4]];
    tube(t, 11, rings, under(TAN));
    for (const s of [-1, 1]) {
      t.ball(at(-0.58), 11 + s * W * 0.52, 3.1, 2.3, 4.4, 3.8, under(TAN));
      t.ball(at(0.5), 11 + s * W * 0.5, 2.5, 2.1, 4.4, 4.4, under(TAN), -s * 0.25);
    }
    const tint = (x: number, y: number) => fur((x - 17) / DOG_L, (y - 11) / W, x, y);
    coat(t, r, 2900, [2, 2, 32, 20], { len: 1.35, cy: 11, tint, flare: 0.13, lift: 0.5 });
  },
};

/** Sat back on its haunches: seen from above the back is short and the hindquarters spread. */
const sat: Part = {
  id: "sat", w: 30, h: 24, ax: 15, ay: 12, turns: true,
  sculpt: (t) => {
    const r = rnd(43);
    const cy = 12;
    const rings: Ring[] = [[6.4, 1.6, 3], [7.8, 4.6, 5], [10.6, 5.7, 6.6], [14, 4.8, 8.6], [17.6, 4.3, 11], [20.4, 3.7, 11.6], [23, 2, 9.4]];
    tube(t, cy, rings, under(TAN));
    for (const s of [-1, 1]) t.ball(12, cy + s * 4.5, 4.4, 2.8, 5, 1.4, under(TAN), s * 0.3);
    const tint = (x: number, y: number) => fur((x - 14.6) / 8.6, (y - cy) / 5.8, x, y);
    coat(t, r, 2900, [2, 2, 28, 22], { len: 1.35, cy, tint, flare: 0.11, lift: 0.5 });
  },
};

/** Curled up on its side: the back a dark crescent, legs tucked in the middle, tail round to the nose. */
const curled: Part = {
  id: "curled", w: 36, h: 32, ax: 18, ay: 16, turns: true,
  sculpt: (t) => {
    const r = rnd(47);
    const [cx, cy] = [18, 16];
    // from the shoulders (0) round over the top to the rump (1), longer than it's wide
    const spot = (k: number, out = 0) => {
      const a = 0.12 - k * 3.45;
      return { x: cx + Math.cos(a) * (7.4 + out), y: cy + Math.sin(a) * (5.6 + out), a };
    };
    const thick = (k: number) => 3.9 + Math.sin(k * Math.PI) * 0.5 + clamp(k - 0.55, 0, 1) * 1.9;
    const near = (x: number, y: number) => {
      const a = Math.atan2((y - cy) / 5.6, (x - cx) / 7.4);
      const k = clamp(((0.12 - a + Math.PI * 2) % (Math.PI * 2)) / 3.45, 0, 1.12);
      return { a, k, out: Math.hypot((x - cx) / 7.4, (y - cy) / 5.6) - 1 };
    };
    t.ball(cx + 0.4, cy + 2, 6.4, 5, 4, 0, under(TAN));
    for (let i = 0; i <= 40; i++) {
      const p = spot(i / 40);
      const w = thick(i / 40);
      t.ball(p.x, p.y, w, w * 0.94, 7.4, 0, under(TAN));
    }
    // the haunch on top, and the hock below it
    t.ball(cx - 4.6, cy + 2.6, 5, 4.2, 5.4, 4, under(TAN), 0.6);
    t.rod(cx - 3.4, cy + 6.4, cx + 3.2, cy + 5.4, 1.3, 2.6, under(TAN), 0.8);
    const tint = (x: number, y: number): Rgb => {
      const { k, out } = near(x, y);
      if (Math.hypot(x - cx + 4.6, (y - cy - 2.6) * 1.15) < 4.4) return times(TAN, 1.16);
      const edge = (noise(x * 0.42 + 5, y * 0.42) - 0.5) * 0.5;
      // the spine runs round the outside, so that's where the saddle is
      const saddle = clamp((out + 0.12 + edge) * 4, 0, 1) * clamp((k - 0.2 + edge * 0.4) * 7, 0, 1);
      return mixed(mixed(times(TAN, out < -0.2 ? 0.8 : 1), DARK, saddle * 0.9), WHITE, clamp((0.16 - k + edge * 0.2) * 9, 0, 1) * (y < cy + 5 ? 1 : 0));
    };
    coat(t, r, 3600, [1, 1, 35, 31], { len: 1.35, cy, tint, lift: 0.5, lie: (x, y) => near(x, y).a - Math.PI / 2 });
    // forepaws folded in the middle
    for (const [x, y, a] of [[cx + 2.6, cy + 1.8, 2.7], [cx + 1.6, cy + 3.8, 3]] as const) {
      t.ball(x, y, 2.5, 1.25, 2, 5, under(WHITE), a);
      for (let i = 0; i < 90; i++) {
        const px = x + (r() - 0.5) * 4.6;
        const py = y + (r() - 0.5) * 2.4;
        if (Math.hypot((px - x) / 2.5, (py - y) / 1.25) < 1) t.leaf(px, py, t.at(px, py) + 0.2, 0.7, 0.2, a + Math.PI, 0, 0, ...times(WHITE, 0.75 + r() * 0.4));
      }
    }
    // the tail, brush laid along the front
    const tail = (k: number) => ({ x: cx - 9.4 + k * 14.5, y: cy + 5.6 + Math.sin(k * 2.7) * 3.6 });
    for (let i = 0; i <= 30; i++) {
      const p = tail(i / 30);
      t.ball(p.x, p.y, 1.7 + Math.sin((i / 30) * Math.PI) * 0.8, 1.7 + Math.sin((i / 30) * Math.PI) * 0.7, 4.4, 4.6, under(i > 21 ? WHITE : DARK));
    }
    for (let i = 0; i < 760; i++) {
      const k = r();
      const p = tail(k);
      const q = tail(k + 0.02);
      const a = Math.atan2(q.y - p.y, q.x - p.x);
      const o = (r() - 0.5) * 4.6;
      const x = p.x - Math.sin(a) * o;
      const y = p.y + Math.cos(a) * o;
      const c = times(mixed(mixed(DARK, TAN, Math.abs(o) * 0.32), WHITE, clamp((k - 0.7) * 8, 0, 1)), 0.75 + r() * 0.5);
      t.leaf(x, y, t.at(x, y) + 0.45, 1.8, 0.28, a + o * 0.12, 0, 0, ...c);
    }
  },
};

/** The head. Asleep, the eyes are shut. */
const head = (id: string, awake: boolean): Part => ({
  id, w: 26, h: 20, ax: 9, ay: 10, turns: true,
  sculpt: (t) => {
    const r = rnd(53);
    const cy = 10;
    const x = (v: number) => 9 + v;
    const rings: Ring[] = [[x(-4.6), 2.6, 5], [x(-1.2), 4.1, 7.4], [x(1.8), 4, 7.8], [x(4.4), 2.5, 6.2], [x(7.8), 1.9, 4.8], [x(9.6), 1.5, 4.2], [x(10.4), 0.6, 3]];
    tube(t, cy, rings, under(TAN), 1);
    for (const s of [-1, 1]) t.ball(x(0), cy + s * 3, 2.4, 1.8, 3.4, 3, under(TAN), s * 0.4);
    const tint = (px: number, py: number): Rgb => {
      const u = px - 9;
      const v = Math.abs(py - cy);
      const blaze = clamp((0.75 + clamp(u - 3, 0, 5) * 0.34 - v) * 2.6, 0, 1) * clamp((u + 2.4) * 0.8, 0, 1);
      return mixed(mixed(TAN, DARK, clamp(0.75 - Math.abs(v - 2.6) * 0.45, 0, 1) * clamp((3.4 - u) * 0.6, 0, 1)), WHITE, Math.max(blaze, clamp((-u - 3) * 0.8, 0, 1)));
    };
    coat(t, r, 2100, [x(-6), cy - 7, x(9.4), cy + 7], { len: 0.85, wid: 0.21, cy, flare: 0.13, tint, lift: 0.3 });
    // one up, one over
    ear(t, x(-1), cy - 2.7, 5.4, 2.1, -2.2, 7, flat(times(DARK, 1.15)), flat([0.42, 0.27, 0.22]));
    const flop = flat(times(DARK, 1.3));
    for (let i = 0; i <= 10; i++) {
      const k = i / 10;
      t.ball(x(-1.4 + k * 2.6), cy + 3 + Math.sin(k * 1.9) * 2.6, 1.9 - k * 0.55, 1.6 - k * 0.4, 1.9, 6.6 - k * 2.4, flop, 0.7);
    }
    for (let i = 0; i < 90; i++) {
      const k = r();
      const px = x(-1.6 + k * 3) + (r() - 0.5) * 1.6;
      const py = cy + 3 + Math.sin(k * 1.9) * 2.6 + (r() - 0.5) * 1.8;
      t.leaf(px, py, t.at(px, py) + 0.2, 0.9, 0.2, 0.9, 0, 0, ...times(mixed(DARK, TAN, 0.25), 0.8 + r() * 0.6));
    }
    t.ball(x(9.7), cy, 1, 1.15, 1.6, 3.8, plain("#120d0c", 0.95));
    for (const s of [-1, 1]) {
      const [w] = girth(rings, x(3.1));
      const ey = cy + s * w * 0.68;
      if (awake) eye(t, x(3.1), ey, t.at(x(3.1), ey) + 0.2, 0.75);
      else t.add(x(3.1), ey, 1, 0.3, s * 0.35, () => t.at(x(3.1), ey) + 0.35, plain("#120c08"));
    }
  },
});

const tail: Part = {
  id: "tail", w: 22, h: 12, ax: 18.4, ay: 6, turns: true,
  sculpt: (t) => {
    const r = rnd(59);
    tube(t, 6, [[2.6, 0.5, 2], [5, 1.8, 4], [10, 2.3, 5], [15, 1.7, 5], [18.8, 1.4, 5]], under(DARK));
    coat(t, r, 1200, [0, 0, 20, 12], { len: 1.9, cy: 6, flare: 0.2, lift: 0.5, tint: (x, y) => mixed(mixed(DARK, TAN, Math.abs(y - 6) * 0.3), WHITE, clamp((6.6 - x) * 0.9, 0, 1)) });
  },
};

const leg: Part = {
  id: "leg", w: 12, h: 8, ax: 2.4, ay: 4, turns: true,
  sculpt: (t) => {
    tube(t, 4, [[0.8, 1.2, 3.4], [2.8, 1.9, 4.4], [6.4, 1.35, 3.2], [11, 1.1, 2.6]], under(TAN));
    coat(t, rnd(61), 420, [0, 0, 12, 8], { len: 0.8, wid: 0.21, cy: 4, lift: 0.3, tint: (x) => mixed(TAN, WHITE, clamp((x - 6.4) * 0.8, 0, 1)) });
  },
};

const paw: Part = {
  id: "paw", w: 9, h: 8, ax: 3.4, ay: 4, turns: true,
  sculpt: (t) => {
    t.ball(3.8, 4, 2.1, 1.6, 2.6, 0.2, under(WHITE));
    for (const s of [-1.15, 0, 1.15]) t.ball(5.6 - Math.abs(s) * 0.35, 4 + s * 0.85, 1.05, 0.7, 1.9, 0.3, under(WHITE));
    coat(t, rnd(67), 260, [0, 0, 7, 8], { len: 0.6, wid: 0.2, cy: 4, lift: 0.2, tint: () => WHITE });
  },
};

/** A neckerchief, tied on once it has a name: knotted at the throat, the point down its back. */
const scarf: Part = {
  id: "scarf", w: 16, h: 16, ax: 10, ay: 8, turns: true,
  sculpt: (t) => {
    const red = cloth("#b03a2c", 0.8, 7);
    t.add(6.6, 8, 4.2, 5.2, 0, (u, v) => {
      const k = (u + 4.2) / 8.4;
      const half = 0.5 + k * 4.7;
      return Math.abs(v) > half ? NaN : 8 + Math.sqrt(1 - (v / half) ** 2) * 1.6 + Math.sin(v * 1.6) * 0.25;
    }, red);
    t.add(10.6, 8, 1.3, 5.3, 0, (u, v) => {
      const d = (u / 1.3) ** 2 + (v / 5.3) ** 2;
      return d > 1 ? NaN : 9 + Math.sqrt(1 - d) * 1.8;
    }, red);
  },
};

export const DOG_PARTS: Part[] = [body, sat, curled, head("head", true), head("asleep", false), tail, leg, paw, scarf];
