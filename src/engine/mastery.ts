// Mastery: XP earned past level 99 isn't wasted. It fills mastery ranks for that skill, each one a
// small permanent boost. Ranks survive rekindling and replanting.
import { skillById, skills } from "./content";
import type { Effect } from "./content";
import type { GameState } from "./state";
import { MAX_LEVEL, xpForLevel } from "./xp";

export const MASTERY = {
  /** the first rank costs this share of all the XP it took to reach 99 */
  first: 0.05,
  /** each rank after costs this much more than the last */
  growth: 1.1,
  maxRank: 50,
};

const firstRank = () => xpForLevel(MAX_LEVEL) * MASTERY.first;

/** Mastery XP to go from `rank` to the next one. */
export function rankCost(rank: number): number {
  return firstRank() * Math.pow(MASTERY.growth, rank);
}

export interface MasteryProgress {
  rank: number;
  /** XP into the current rank */
  into: number;
  /** XP the next rank costs; 0 at the cap */
  need: number;
}

export function masteryOf(xp: number): MasteryProgress {
  let rank = 0;
  let left = Math.max(0, xp);
  while (rank < MASTERY.maxRank) {
    const c = rankCost(rank);
    if (left < c) return { rank, into: left, need: c };
    left -= c;
    rank++;
  }
  return { rank, into: 0, need: 0 };
}

export const masteryRank = (s: GameState, skill: string) => masteryOf(s.mastery[skill] ?? 0).rank;

/** What one rank gives, by the kind of skill. */
export function perRank(skill: string): Effect[] {
  const kind = skillById.get(skill)?.kind;
  if (kind === "gathering") return [{ type: "yieldMult", skill, add: 0.08 }];
  if (kind === "production") return [{ type: "qualityMult", skill, add: 0.06 }, { type: "autoRateMult", skill, add: 0.02 }];
  return [{ type: "attackMult", add: 0.06 }, { type: "maxHpAdd", add: 40 }, { type: "regenMult", add: 0.03 }];
}

export function masteryEffects(s: GameState): { effect: Effect; times: number }[] {
  const out: { effect: Effect; times: number }[] = [];
  for (const sk of skills) {
    const r = masteryRank(s, sk.id);
    if (r > 0) for (const e of perRank(sk.id)) out.push({ effect: e, times: r });
  }
  return out;
}

/** XP past the 99 cap goes here. Returns the new rank if it went up. */
export function addMastery(s: GameState, skill: string, xp: number): number | null {
  if (!(xp > 0)) return null;
  const before = masteryRank(s, skill);
  s.mastery[skill] = (s.mastery[skill] ?? 0) + xp;
  const after = masteryRank(s, skill);
  return after > before ? after : null;
}
