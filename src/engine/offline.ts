import { Decimal, D } from "./num";
import type { GameState } from "./state";
import { cloneState } from "./state";
import { advanceBulk, events } from "./sim";
import { computeMods, offlineCapHours } from "./modifiers";
import { trialById } from "./content";
import { checkAchievements } from "./achievements";
import { tickExpeditions } from "./expeditions";

export interface OfflineSummary {
  awaySeconds: number;
  /** away time not counted because it had already been given out with the clock ahead */
  owedSeconds: number;
  simulatedSeconds: number;
  capHours: number;
  gold: Decimal;
  items: Record<string, Decimal>;
  xp: Record<string, number>;
  levels: Record<string, { from: number; to: number }>;
  kills: number;
  relics: number;
  /** trial results that happened while away */
  trials: string[];
}

/**
 * Apply time spent away (closed tab or long sleep), capped by the offline limit.
 * Returns a summary of what changed. Clock going backwards counts as zero.
 */
export function applyOffline(s: GameState, now: number): OfflineSummary {
  const awaySeconds = Math.max(0, (now - s.lastTickAt) / 1000);
  // nobody was watching the sky while away
  s.clockHour = null;
  const capHours = offlineCapHours(computeMods(s));
  // time already handed out while the clock was set ahead is paid back first. It comes out of the
  // capped time: off the top of a long absence it cost nothing, and moving the clock farmed days
  const counted = Math.min(awaySeconds, capHours * 3600);
  const owed = Math.min(s.stats.clockDebt, counted);
  s.stats.clockDebt -= owed;
  const simulatedSeconds = counted - owed;
  const before = cloneState(s);
  const eventCount = events.length;

  advanceBulk(s, simulatedSeconds);
  // crews on the road don't need the camp: they keep walking past the offline cap, or a 12-hour
  // trip could never finish in one night
  if (!owed) tickExpeditions(s, awaySeconds - counted);
  s.stats.offlineSeconds += simulatedSeconds;
  s.lastTickAt = now;
  // level-ups from bulk time are reported in the summary, not as individual popups
  const trials: string[] = [];
  for (const e of events.slice(eventCount))
    if (e.type === "trial") trials.push(`Trial ${trialById.get(e.id)?.name}: ${e.won ? "completed!" : e.reason}`);
  events.length = eventCount;
  checkAchievements(s, now);

  const items: Record<string, Decimal> = {};
  for (const [id, v] of Object.entries(s.inventory)) {
    const diff = v.sub(before.inventory[id] ?? D(0));
    if (diff.abs().gte(0.5)) items[id] = diff;
  }
  const xp: Record<string, number> = {};
  const levels: Record<string, { from: number; to: number }> = {};
  for (const [id, sk] of Object.entries(s.skills)) {
    const prev = before.skills[id];
    if (!prev) continue;
    if (sk.xp > prev.xp) xp[id] = sk.xp - prev.xp;
    if (sk.level > prev.level) levels[id] = { from: prev.level, to: sk.level };
  }
  return {
    awaySeconds,
    owedSeconds: owed,
    simulatedSeconds,
    capHours,
    gold: s.stats.lifetimeGold.sub(before.stats.lifetimeGold),
    items,
    xp,
    levels,
    kills: s.combat.totalKills - before.combat.totalKills,
    relics: s.stats.relicsFound - before.stats.relicsFound,
    trials,
  };
}
