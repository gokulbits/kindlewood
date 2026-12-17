import config from "../data/config.json";

export const MAX_LEVEL: number = config.maxLevel;

// Exponential curve: each step grows by ~2^(1/7), so level 92 needs about half the XP of 99.
// `late` stretches the top end: level 99 costs `late` times as much, the early levels barely change.
export function xpTable(scale: number, late = 1): number[] {
  const t = [0, 0];
  let points = 0;
  for (let l = 1; l < MAX_LEVEL; l++) {
    points += Math.floor(l * 1.2 + 320 * Math.pow(2, l / 7));
    const stretch = 1 + (late - 1) * Math.pow((l + 1) / MAX_LEVEL, 2);
    t.push(Math.floor((points / 4.2) * scale * stretch));
  }
  return t;
}
const TABLE = xpTable(config.xpCurveScale, config.xpLateStretch);

/** The same spot on another curve: same level, same share of the way to the next one. */
export function rescaleXp(xp: number, from: number[], to: number[]): number {
  let l = 1;
  while (l < MAX_LEVEL && from[l + 1] <= xp) l++;
  if (l >= MAX_LEVEL) return to[MAX_LEVEL] + (xp - from[MAX_LEVEL]) * (to[MAX_LEVEL] / Math.max(1, from[MAX_LEVEL]));
  const frac = (xp - from[l]) / Math.max(1, from[l + 1] - from[l]);
  return to[l] + frac * (to[l + 1] - to[l]);
}

/** Total XP needed to reach `level` (level 1 = 0). */
export function xpForLevel(level: number): number {
  const l = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level)));
  return TABLE[l];
}

export function levelForXp(xp: number): number {
  let lo = 1;
  let hi = MAX_LEVEL;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (TABLE[mid] <= xp) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** 0..1 progress from the current level to the next. */
export function levelProgress(xp: number): number {
  const lvl = levelForXp(xp);
  if (lvl >= MAX_LEVEL) return 1;
  const a = TABLE[lvl];
  const b = TABLE[lvl + 1];
  return Math.max(0, Math.min(1, (xp - a) / (b - a)));
}
