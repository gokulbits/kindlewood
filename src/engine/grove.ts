import { Decimal, D } from "./num";
import { groveConfig, perkById, perks } from "./content";
import type { Effect, EffectType, PerkDef } from "./content";
import type { GameState } from "./state";

const G = groveConfig;

/** Grove effects straight from the save, for code that can't call computeMods (it would loop). */
export function perkTotal(s: GameState, type: EffectType): number {
  let v = 0;
  for (const [id, lvl] of Object.entries(s.grove.perks)) {
    const def = perkById.get(id);
    if (!def || lvl <= 0) continue;
    for (const e of def.effects) if (e.type === type) v += e.add * lvl;
  }
  return v;
}

export function perkEffects(s: GameState): { effect: Effect; times: number }[] {
  const out: { effect: Effect; times: number }[] = [];
  for (const [id, lvl] of Object.entries(s.grove.perks)) {
    const def = perkById.get(id);
    if (def && lvl > 0) for (const e of def.effects) out.push({ effect: e, times: lvl });
  }
  // the seeds themselves
  const n = emberSeeds(s.grove.seedsEarned.toNumber());
  if (n > 0) {
    out.push({ effect: { type: "emberPower", add: G.perSeed.emberPower }, times: n });
    out.push({ effect: { type: "emberGain", add: G.perSeed.emberGain }, times: n });
  }
  return out;
}

/**
 * How many seeds count toward stronger and more plentiful embers. Those bonuses multiply each other
 * and the seed bonus itself, so past a point extra seeds add ever less. Without this each glade
 * earned far more seeds than the last, until replants came every few hours.
 */
export const emberSeeds = (n: number) => (n <= G.emberSoftSeeds ? n : G.emberSoftSeeds * (1 + Math.log(n / G.emberSoftSeeds)));

/** The seed bonus to everything, as a multiplier. */
export const seedMult = (s: GameState) => 1 + s.grove.seedsEarned.toNumber() * G.perSeed.globalMult;

export function groveRevealed(s: GameState): boolean {
  return s.grove.replants > 0 || s.grove.seedsEarned.gt(0) || s.prestige.embersEarned.gte(G.revealEmbers);
}

/** Heartseeds a replant would give right now: (embers earned this glade / base) ^ exponent. */
export function pendingSeeds(s: GameState): Decimal {
  const e = s.prestige.embersEarned;
  if (e.lt(G.seedBaseEmbers)) return D(0);
  return e.div(G.seedBaseEmbers).pow(G.seedExponent).floor();
}

/** Embers earned this glade needed for `n` seeds. */
export function embersForSeeds(n: number): Decimal {
  return D(n).pow(1 / G.seedExponent).mul(G.seedBaseEmbers);
}

export function perkCost(def: PerkDef, level: number): Decimal {
  return D(def.cost).mul(Decimal.pow(def.costGrowth, level)).ceil();
}

export function buyPerk(s: GameState, id: string): boolean {
  const def = perkById.get(id);
  if (!def) return false;
  const lvl = s.grove.perks[id] ?? 0;
  if (lvl >= def.maxLevel) return false;
  const cost = perkCost(def, lvl);
  if (s.grove.seeds.lt(cost)) return false;
  s.grove.seeds = s.grove.seeds.sub(cost);
  s.grove.perks[id] = lvl + 1;
  return true;
}

export const autoRekindleOwned = (s: GameState) => perkTotal(s, "autoRekindle") > 0;

export { perks };
