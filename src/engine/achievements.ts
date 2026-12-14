import { achievementBonus, achievements, boons, research, seasons, skills } from "./content";
import type { AchievementStat, CalendarEntry } from "./content";
import type { GameState } from "./state";
import { hashInt } from "./rng";
import { events, skillUnlocked } from "./sim";
import { totalLevel } from "./trials";

// ---------- achievements ----------

export function achievementValue(s: GameState, stat: AchievementStat, now: number): number {
  switch (stat) {
    case "lifetimeGold":
      return s.stats.lifetimeGold.toNumber();
    case "totalLevel":
      return totalLevel(s);
    case "maxedSkills":
      return skills.filter((sk) => (s.skills[sk.id]?.level ?? 1) >= 99).length;
    case "clicks":
      return s.stats.clicks;
    case "crafts":
      return s.stats.crafts;
    case "kills":
      return s.stats.kills;
    case "skillsUnlocked":
      return skills.filter((sk) => skillUnlocked(s, sk.id)).length;
    case "rekindles":
      return s.prestige.rekindles;
    case "embersEarned":
      return s.stats.lifetimeEmbers.toNumber();
    case "replants":
      return s.grove.replants;
    case "seedsEarned":
      return s.grove.seedsEarned.toNumber();
    case "researchLevels":
      return research.reduce((a, r) => a + (s.research[r.id] ?? 0), 0);
    case "relicsFound":
      return s.stats.relicsFound;
    case "bestRarity":
      return Math.max(-1, ...s.relics.owned.map((r) => r.rarity));
    case "relicMaxLevel":
      return Math.max(0, ...s.relics.owned.map((r) => r.level));
    case "trialsWon":
      return s.stats.trialsWon;
    case "bestZone":
      return s.stats.bestZone + 1;
    case "campDays":
      return (now - s.createdAt) / 86_400_000;
    case "offlineHours":
      return s.stats.offlineSeconds / 3600;
    case "playHours":
      return s.stats.playSeconds / 3600;
    default:
      return -Infinity;
  }
}

/** Grant anything newly reached. Returns the ids earned. */
export function checkAchievements(s: GameState, now: number): string[] {
  const got: string[] = [];
  for (const a of achievements) {
    if (a.id in s.achievements || a.stat === "hidden") continue;
    if (achievementValue(s, a.stat, now) >= a.value) {
      s.achievements[a.id] = now;
      got.push(a.id);
      events.push({ type: "achievement", id: a.id });
    }
  }
  return got;
}

/** Each achievement adds a little to everything. */
export const achievementMult = (s: GameState) => Object.keys(s.achievements).length * achievementBonus;

// ---------- daily boon and weekly season ----------

const DAY = 86_400_000;
export const dayIndex = (t: number) => Math.floor(t / DAY);
// day 0 (1 Jan 1970) was a Thursday; +3 makes weeks turn over on Monday
export const weekIndex = (t: number) => Math.floor((dayIndex(t) + 3) / 7);

export const boonFor = (t: number): CalendarEntry => boons[hashInt(dayIndex(t)) % boons.length];
export const seasonFor = (t: number): CalendarEntry => seasons[hashInt(weekIndex(t) + 7919) % seasons.length];

export const nextDayAt = (t: number) => (dayIndex(t) + 1) * DAY;
export const nextWeekAt = (t: number) => ((weekIndex(t) + 1) * 7 - 3) * DAY;
