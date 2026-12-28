import { Decimal, D } from "./num";
import { buildingById, buildings, config, research, researchById, upgrades } from "./content";
import type { ResearchDef } from "./content";
import { computeMods } from "./modifiers";
import type { Mods } from "./modifiers";
import { newGame } from "./state";
import type { GameState } from "./state";
import { events } from "./sim";
import { autoRekindleOwned, pendingSeeds, perkTotal } from "./grove";

const P = config.prestige;

/** Rekindle tab shows up once the camp has earned this much, or after the first rekindle. */
export function prestigeRevealed(s: GameState): boolean {
  return s.prestige.rekindles > 0 || s.prestige.embersEarned.gt(0) || s.stats.lifetimeGold.gte(P.revealGold);
}

/** All the embers this much lifetime gold is worth: sqrt(gold / base), boosted by research. */
export function emberTotal(lifetimeGold: Decimal, m: Mods): Decimal {
  if (lifetimeGold.lt(P.emberBaseGold)) return D(0);
  return lifetimeGold.div(P.emberBaseGold).pow(P.emberExponent).mul(1 + m.get("emberGain")).floor();
}

/** Embers a rekindle would grant right now. Only gold from this glade counts. */
export function pendingEmbers(s: GameState, m: Mods = computeMods(s)): Decimal {
  return Decimal.max(0, emberTotal(s.prestige.cycleGold, m).sub(s.prestige.embersEarned));
}

/** Lifetime gold needed for the ember total to reach `total`. */
export function goldForEmbers(total: Decimal, m: Mods): Decimal {
  if (total.lte(0)) return D(0);
  return total.div(1 + m.get("emberGain")).pow(1 / P.emberExponent).mul(P.emberBaseGold);
}

/** Lifetime gold at which one more ember becomes available. */
export function nextEmberAt(s: GameState, m: Mods = computeMods(s)): Decimal {
  return goldForEmbers(Decimal.max(emberTotal(s.prestige.cycleGold, m), s.prestige.embersEarned).add(1), m);
}

/** What one ember adds to the "everything" bonus, as a fraction. */
export function perEmberBonus(m: Mods): number {
  return P.globalPerEmber * (1 + m.get("emberPower"));
}

function startBuildings(s: GameState): void {
  for (const [id, lvl] of Object.entries(s.research)) {
    const def = researchById.get(id);
    if (!def || lvl <= 0) continue;
    for (const e of def.effects)
      if (e.type === "startBuilding" && e.target && buildingById.has(e.target)) s.buildings[e.target] = Math.max(s.buildings[e.target] ?? 0, 1);
  }
}

/** A new camp that keeps everything permanent from `s`. Prestige and research are the caller's call. */
function freshCamp(s: GameState, now: number): GameState {
  const fresh = newGame(now);
  fresh.createdAt = s.createdAt;
  fresh.lastTickAt = s.lastTickAt; // the sim clock carries on
  fresh.settings = s.settings;
  fresh.stats = s.stats;
  fresh.achievements = s.achievements;
  fresh.autoSell = s.autoSell;
  fresh.research = s.research;
  // relics, trial records, the dice and the grove carry over; a trial in progress ends with the camp
  fresh.relics = s.relics;
  fresh.trials = { active: null, completed: s.trials.completed };
  fresh.rng = s.rng;
  // crews already out keep walking, and the day's tasks and streak don't care about rekindling
  fresh.expeditions = s.expeditions;
  fresh.daily = s.daily;
  fresh.buffs = s.buffs;
  fresh.grove = s.grove;
  // the late game's lasting gains: mastery, great works, trophies and seals
  fresh.mastery = s.mastery;
  fresh.found = s.found;
  fresh.works = s.works;
  fresh.hunts = { ...s.hunts, hunting: false, hp: 1 };
  fresh.commissions = s.commissions;
  // friends, the dog and what you were working toward
  fresh.regulars = s.regulars;
  fresh.dog = s.dog;
  fresh.pins = s.pins;
  return fresh;
}

function endTrial(s: GameState, why: string): void {
  if (s.trials.active) events.push({ type: "trial", id: s.trials.active.id, won: false, reason: why });
}

/**
 * Reset the camp for embers. Keeps settings, stats, achievements, auto-sell choices,
 * embers, research, relics, trial records and the grove; everything else starts over.
 * Returns embers gained, or null if none.
 */
export function rekindle(s: GameState, now: number, auto = false): Decimal | null {
  const m = computeMods(s);
  const gain = pendingEmbers(s, m);
  if (gain.lt(1)) return null;
  const fresh = freshCamp(s, now);
  endTrial(s, "the camp was rekindled");
  fresh.prestige = {
    embers: s.prestige.embers.add(gain),
    embersEarned: s.prestige.embersEarned.add(gain),
    rekindles: s.prestige.rekindles + 1,
    runStartedAt: now,
    cycleGold: s.prestige.cycleGold,
  };
  fresh.stats.lifetimeEmbers = fresh.stats.lifetimeEmbers.add(gain);
  fresh.gold = fresh.gold.add(m.get("startGold"));
  startBuildings(fresh);
  Object.assign(s, fresh);
  events.push({ type: "rekindled", embers: gain, auto });
  return gain;
}

/** Rekindle if the Tireless Keeper perk is on and enough embers are waiting. */
export function autoRekindle(s: GameState, now: number, m: Mods = computeMods(s)): Decimal | null {
  const share = s.grove.autoRekindle;
  if (!(share > 0) || !autoRekindleOwned(s)) return null;
  // give a fresh camp a minute so it isn't flipped over the moment it starts
  if (now - s.prestige.runStartedAt < 60_000) return null;
  // a trial ends with its camp, so let it finish
  if (s.trials.active) return null;
  const need = Decimal.max(1, s.prestige.embersEarned.mul(share));
  const gain = pendingEmbers(s, m).gte(need) ? rekindle(s, now, true) : null;
  // nobody may be at the screen: with no helpers the new camp would stand idle until they came back
  if (gain) {
    for (const b of buildings) if (b.unlocksSkill) s.buildings[b.id] = 1;
    for (const u of upgrades) if (u.slotSkill) s.upgrades[u.id] = 1;
  }
  return gain;
}

/**
 * Prestige layer 2. Trades embers, research and this glade's gold for heartseeds,
 * then starts a fresh camp. Rekindle count, relics, trials, achievements and the grove stay.
 */
export function replant(s: GameState, now: number): Decimal | null {
  const gain = pendingSeeds(s);
  if (gain.lt(1)) return null;
  const fresh = freshCamp(s, now);
  endTrial(s, "you moved to a new glade");
  const roots: Record<string, number> = {};
  if (perkTotal(s, "keepRoots") > 0) for (const [id, lvl] of Object.entries(s.research)) if (researchById.get(id)?.lane === 0) roots[id] = lvl;
  fresh.research = roots;
  fresh.prestige = {
    embers: D(perkTotal(s, "startEmbers")),
    embersEarned: D(0),
    rekindles: s.prestige.rekindles,
    runStartedAt: now,
    cycleGold: D(0),
  };
  fresh.grove = {
    ...s.grove,
    seeds: s.grove.seeds.add(gain),
    seedsEarned: s.grove.seedsEarned.add(gain),
    replants: s.grove.replants + 1,
  };
  startBuildings(fresh);
  Object.assign(s, fresh);
  events.push({ type: "replanted", seeds: gain });
  return gain;
}

// ---------- research ----------

/** Pass the state to apply the Thrift discount. */
export function researchCost(def: ResearchDef, level: number, s?: GameState): Decimal {
  const off = s ? Math.min(0.9, perkTotal(s, "researchDiscount")) : 0;
  return D(def.cost).mul(Decimal.pow(def.costGrowth, level)).mul(1 - off).ceil();
}

/** Why a node can't be bought regardless of embers, or null. */
export function researchLocked(s: GameState, def: ResearchDef): string | null {
  const lvl = s.research[def.id] ?? 0;
  if (lvl >= def.maxLevel) return "Maxed";
  const missing = def.requires.filter((id) => !(s.research[id] > 0));
  if (missing.length) return `Needs ${missing.map((id) => researchById.get(id)?.name ?? id).join(", ")}`;
  return null;
}

export function buyResearch(s: GameState, id: string): boolean {
  const def = researchById.get(id);
  if (!def || researchLocked(s, def)) return false;
  const lvl = s.research[id] ?? 0;
  const cost = researchCost(def, lvl, s);
  if (s.prestige.embers.lt(cost)) return false;
  s.prestige.embers = s.prestige.embers.sub(cost);
  s.research[id] = lvl + 1;
  startBuildings(s); // a prebuilt building shows up right away too
  return true;
}

/** Nodes the player could buy a level of right now (ignoring cost). */
export function openResearch(s: GameState): ResearchDef[] {
  return research.filter((r) => !researchLocked(s, r));
}
