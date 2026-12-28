import { D, Decimal } from "./num";
import { skills, trialById, trialConfig } from "./content";
import type { Effect, TrialDef, TrialRule } from "./content";
import type { GameState, TrialRun } from "./state";
import { addRelic, rollRelic } from "./relics";
import { events } from "./sim";

export const trialsUnlocked = (s: GameState) => s.prestige.rekindles >= trialConfig.unlockRekindles;

export const totalLevel = (s: GameState) => skills.reduce((a, sk) => a + (s.skills[sk.id]?.level ?? 1), 0);

export function trialGoal(def: TrialDef, tier: number): Decimal {
  const g = D(def.base).mul(Decimal.pow(def.growth, tier));
  return def.goal === "gold" ? g.ceil() : g.round();
}

export function trialProgress(s: GameState, run: TrialRun): Decimal {
  const def = trialById.get(run.id);
  switch (def?.goal) {
    case "gold":
      return s.stats.lifetimeGold.sub(run.start.gold);
    case "levels":
      return D(totalLevel(s) - run.start.levels);
    case "crafts":
      return D(Math.floor(s.stats.crafts - run.start.crafts));
    case "kills":
      return D(Math.floor(s.stats.kills - run.start.kills));
    default:
      return D(0);
  }
}

export function activeRules(s: GameState): Set<TrialRule> {
  const def = s.trials.active ? trialById.get(s.trials.active.id) : undefined;
  return new Set(def ? [def.rule] : []);
}

/** Permanent bonuses from every trial completion. */
export function trophyEffects(s: GameState): { effect: Effect; times: number }[] {
  const out: { effect: Effect; times: number }[] = [];
  for (const [id, n] of Object.entries(s.trials.completed)) {
    const def = trialById.get(id);
    if (def && n > 0) out.push({ effect: { type: def.trophy.type, add: def.trophy.add }, times: n });
  }
  return out;
}

/** True once every tier is cleared, for the trials that have a last one. */
export const trialMastered = (s: GameState, def: TrialDef) => (s.trials.completed[def.id] ?? 0) >= (def.tiers ?? Infinity);

export function startTrial(s: GameState, id: string): boolean {
  const def = trialById.get(id);
  if (!def || s.trials.active || !trialsUnlocked(s) || trialMastered(s, def)) return false;
  s.trials.active = {
    id,
    tier: s.trials.completed[id] ?? 0,
    elapsed: 0,
    start: { gold: new Decimal(s.stats.lifetimeGold), levels: totalLevel(s), crafts: s.stats.crafts, kills: s.stats.kills },
  };
  return true;
}

export function abandonTrial(s: GameState): void {
  const run = s.trials.active;
  if (!run) return;
  s.trials.active = null;
  events.push({ type: "trial", id: run.id, won: false, reason: "abandoned" });
}

/** Better reward relics as a trial gets harder: uncommon, then rare, epic, legendary. */
export const rewardRarity = (tier: number) => Math.min(4, 1 + Math.floor(tier / 2));

export function tickTrial(s: GameState, dt: number): void {
  const run = s.trials.active;
  if (!run) return;
  const def = trialById.get(run.id);
  if (!def) {
    s.trials.active = null;
    return;
  }
  run.elapsed += dt;
  if (trialProgress(s, run).gte(trialGoal(def, run.tier))) {
    s.trials.active = null;
    s.trials.completed[def.id] = run.tier + 1;
    s.stats.trialsWon++;
    events.push({ type: "trial", id: def.id, won: true, reason: "" });
    addRelic(s, rollRelic(s, Math.max(1, s.stats.bestZone + 1), rewardRarity(run.tier)), def.name);
  } else if (run.elapsed >= def.minutes * 60) {
    s.trials.active = null;
    events.push({ type: "trial", id: def.id, won: false, reason: "time ran out" });
  }
}
