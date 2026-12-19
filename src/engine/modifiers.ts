import { buildingById, config, researchById, skillById, skills, toolsBySkill, upgradeById } from "./content";
import type { ItemDef } from "./content";
import type { Effect, EffectType, TrialRule } from "./content";
import type { GameState } from "./state";
import { equippedRelics, relicEffects } from "./relics";
import { activeRules, trophyEffects } from "./trials";
import { DAYTIME, dayPart } from "./daytime";
import { achievementMult, boonFor, seasonFor } from "./achievements";
import { perkEffects, seedMult } from "./grove";
import { buffEffects } from "./buffs";
import { masteryEffects } from "./mastery";
import { collectionEffects } from "./collections";
import { worksEffects } from "./works";
import { sealEffects } from "./commissions";

export class Mods {
  private m = new Map<string, number>();
  /** multiplier from embers earned (1 = none) */
  ember = 1;
  /** multiplier from heartseeds earned (1 = none) */
  seed = 1;
  /** handicaps from the trial being run */
  flags = new Set<TrialRule>();
  /** skill levels when these were worked out, for the XP pace */
  levels: Record<string, number> = {};

  add(e: Effect, times = 1): void {
    const key = `${e.type}:${e.skill ?? "*"}`;
    this.m.set(key, (this.m.get(key) ?? 0) + e.add * times);
  }

  get(type: EffectType, skill?: string): number {
    let v = this.m.get(`${type}:*`) ?? 0;
    if (skill) v += this.m.get(`${type}:${skill}`) ?? 0;
    return v;
  }
}

export function computeMods(s: GameState): Mods {
  const mods = new Mods();
  for (const [id, sk] of Object.entries(s.skills)) mods.levels[id] = sk.level;
  for (const [id, lvl] of Object.entries(s.upgrades)) {
    const def = upgradeById.get(id);
    if (!def || lvl <= 0) continue;
    for (const e of def.effects) mods.add(e, lvl);
  }
  for (const [id, lvl] of Object.entries(s.buildings)) {
    const def = buildingById.get(id);
    if (!def || lvl <= 0) continue;
    for (const e of def.effects) mods.add(e, lvl);
  }
  for (const [skill, list] of toolsBySkill) {
    const tool = bestOwned(s, list);
    if (tool) for (const e of tool.toolEffects ?? []) mods.add({ ...e, skill: e.skill ?? skill });
  }
  for (const sk of skills) {
    const lvl = s.skills[sk.id]?.level ?? 1;
    for (const u of sk.unlocks) if (lvl >= u.level) for (const e of u.effects) mods.add(e);
  }
  for (const [id, lvl] of Object.entries(s.research)) {
    const def = researchById.get(id);
    if (!def || lvl <= 0) continue;
    for (const e of def.effects) mods.add(e, lvl);
  }
  for (const r of equippedRelics(s)) for (const e of relicEffects(r)) mods.add(e);
  for (const t of trophyEffects(s)) mods.add(t.effect, t.times);
  for (const t of collectionEffects(s)) mods.add(t.effect, t.times);
  for (const p of perkEffects(s)) mods.add(p.effect, p.times);
  for (const e of buffEffects(s)) mods.add(e);
  for (const x of masteryEffects(s)) mods.add(x.effect, x.times);
  for (const e of worksEffects(s)) mods.add(e);
  for (const x of sealEffects(s)) mods.add(x.effect, x.times);
  mods.seed = seedMult(s);
  mods.add({ type: "globalMult", add: achievementMult(s) });
  // the day's boon and the week's season follow the sim clock, so offline time uses them too
  for (const e of boonFor(s.lastTickAt).effects) mods.add(e);
  for (const e of seasonFor(s.lastTickAt).effects) mods.add(e);
  // time of day only counts while someone's playing
  if (s.clockHour !== null && s.clockHour !== undefined) for (const e of DAYTIME[dayPart(s.clockHour)].effects) mods.add(e);
  mods.flags = activeRules(s);
  // every ember ever earned boosts everything; research makes each one stronger
  const earned = s.prestige.embersEarned.toNumber();
  const p = config.prestige;
  mods.ember = 1 + earned * p.globalPerEmber * (1 + mods.get("emberPower"));
  // XP grows with doublings, not embers: a linear XP bonus made levels meaningless
  mods.add({ type: "xpMult", add: Math.log2(1 + earned) * p.xpPerEmberDoubling });
  return mods;
}

/** Highest entry in a weakest-first list that the player has at least one of. */
export function bestOwned(s: GameState, list: ItemDef[]): ItemDef | undefined {
  for (let i = list.length - 1; i >= 0; i--) if (s.inventory[list[i].id]?.gte(1)) return list[i];
  return undefined;
}

export const clickPower = (m: Mods, skill: string) => 1 + m.get("clickPower", skill);
export const autoRate = (m: Mods, skill: string) =>
  m.flags.has("noHelpers") ? 0 : m.get("autoRate", skill) * Math.max(0, 1 + m.get("autoRateMult", skill));
/** Ember bonus times research "everything" boosts. Scales yields, crafting speed and combat. */
export const globalMult = (m: Mods) => m.ember * m.seed * (1 + m.get("globalMult"));
export const yieldMult = (m: Mods, skill: string) =>
  Math.max(0.1, 1 + m.get("yieldMult", skill)) * globalMult(m) * (m.flags.has("halfYield") ? 0.5 : 1);
/**
 * Per-skill XP pace from config, so skills that earn fast still take about as long to reach 99.
 * It eases in with level: barely felt early on, the full value by 99.
 */
export const xpPace = (skill: string, level: number) =>
  Math.pow((config.xpPace as Record<string, number | undefined>)[skill] ?? 1, Math.pow(Math.min(level, 99) / 99, 2));
export const xpMult = (m: Mods, skill: string) => Math.max(0.1, 1 + m.get("xpMult", skill)) * xpPace(skill, m.levels[skill] ?? 1);
// embers make crafts faster, not each craft worth more, or crafting races past gathering in a run
export const craftXpBoost = (m: Mods) => 1 / globalMult(m);
export const sellMult = (m: Mods) => Math.max(0.1, 1 + m.get("sellMult"));
export const helperSlots = (m: Mods, skill: string) => Math.floor(m.get("helperSlots", skill));
export const offlineCapHours = (m: Mods) => config.offline.baseCapHours + m.get("offlineCapHours");

/** Crafted goods are worth more as the related skills level up. */
export function quality(s: GameState, m: Mods, skill: string): number {
  const def = skillById.get(skill);
  let q = Math.max(0.1, 1 + m.get("qualityMult", skill));
  for (const syn of def?.synergy ?? []) q += syn.perLevel * ((s.skills[syn.skill]?.level ?? 1) - 1);
  return q;
}
