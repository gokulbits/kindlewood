import type { GameState } from "./state";

/** Next float in [0, 1) from the save's own seed (mulberry32), so rolls replay the same offline. */
export function rand(s: GameState): number {
  let t = (s.rng = (s.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function pick<T>(s: GameState, list: T[]): T {
  return list[Math.floor(rand(s) * list.length) % list.length];
}

export function pickWeighted<T>(s: GameState, list: T[], weight: (x: T) => number): T {
  const total = list.reduce((a, x) => a + Math.max(0, weight(x)), 0);
  let r = rand(s) * total;
  for (const x of list) {
    r -= Math.max(0, weight(x));
    if (r < 0) return x;
  }
  return list[list.length - 1];
}

/** Stable integer hash, for date-seeded picks that need no state. */
export function hashInt(n: number): number {
  let h = Math.imul(n ^ 0x5bd1e995, 0x27d4eb2d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x165667b1);
  return (h ^ (h >>> 13)) >>> 0;
}
