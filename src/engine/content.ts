import skillsJson from "../data/skills.json";
import itemsJson from "../data/items.json";
import recipesJson from "../data/recipes.json";
import upgradesJson from "../data/upgrades.json";
import configJson from "../data/config.json";
import zonesJson from "../data/zones.json";
import buildingsJson from "../data/buildings.json";
import researchJson from "../data/research.json";
import relicsJson from "../data/relics.json";
import trialsJson from "../data/trials.json";
import achievementsJson from "../data/achievements.json";
import calendarJson from "../data/calendar.json";
import deepJson from "../data/deep.json";
import groveJson from "../data/grove.json";

// up here because the lookup maps below already need them while the module loads
export const deep = deepJson as unknown as DeepConfig;
const DEEP_ID = /^deep_([a-z_]+?)_(\d+)$/;

// Effect descriptors are shared by upgrades, skill unlocks and (later) research/relics.
export type EffectType =
  | "clickPower"
  | "autoRate"
  | "autoRateMult"
  | "yieldMult"
  | "xpMult"
  | "sellMult"
  | "qualityMult"
  | "offlineCapHours"
  | "helperSlots"
  | "attackMult"
  | "defenseAdd"
  | "maxHpAdd"
  | "regenMult"
  | "healMult"
  | "dropMult"
  // prestige layer 1
  | "globalMult"
  | "emberPower"
  | "emberGain"
  | "startGold"
  | "startBuilding"
  // phase 4
  | "relicFind"
  // prestige layer 2 (grove perks)
  | "startEmbers"
  | "keepRoots"
  | "researchDiscount"
  | "autoRekindle"
  | "relicBag"
  | "relicSlots"
  // homestead
  | "farmPlots"
  | "expeditionSlots";

export interface Effect {
  type: EffectType;
  skill?: string;
  /** for effects aimed at something that isn't a skill, like startBuilding */
  target?: string;
  add: number;
}

export type ItemCategory = "logs" | "ore" | "fish" | "crops" | "herbs" | "planks" | "bars" | "meals" | "potions" | "tools" | "gear" | "goods" | "rare";

export interface ItemDef {
  id: string;
  name: string;
  kind: "resource" | "product" | "rare";
  category: ItemCategory;
  /** combat finds above a zone's usual rare */
  rarity?: "epic" | "legendary";
  value: number;
  color: string;
  /** food: HP restored when eaten in combat */
  heal?: number;
  /** the best owned tool for a skill applies its effects */
  toolFor?: string;
  toolEffects?: Effect[];
  /** the best owned weapon/armor is used in combat */
  equip?: { slot: "weapon" | "armor"; attack?: number; defense?: number; hp?: number };
  /** burns as this many units of "fuel" in recipes */
  fuel?: number;
  /** owning one cancels this terrain hazard */
  ward?: string;
  /** meals and potions: eaten or drunk from Stock for a boost that counts down while you play */
  buff?: { seconds: number; effects: Effect[] };
}

export interface NodeDef {
  id: string;
  name: string;
  level: number;
  item: string;
  xp: number;
  color: string;
  /** extra item that comes up with every action (coal from ore rocks) */
  byproduct?: { item: string; qty: number };
  /** crops: seconds to ripen in a plot, and how many one plot gives */
  grow?: number;
  yield?: number;
}

export interface UnlockDef {
  level: number;
  text: string;
  effects: Effect[];
}

export type StationKind = "tree" | "rock" | "pond" | "bench" | "forge" | "arena" | "field" | "meadow" | "hearth" | "cauldron";

export interface SkillDef {
  id: string;
  name: string;
  kind: "gathering" | "production" | "combat";
  verb: string;
  color: string;
  workerName: string;
  /** skill stays locked until this building exists */
  requires?: { building: string };
  /** where it sits on the camp map (world units) */
  station: { kind: StationKind; x: number; y: number };
  nodes?: NodeDef[];
  unlocks: UnlockDef[];
  synergy: { skill: string; perLevel: number }[];
  /** one line on what the skill is for, shown at the top of its panel */
  hint?: string;
}

export interface RecipeDef {
  id: string;
  skill: string;
  level: number;
  inputs: Record<string, number>;
  output: { item: string; qty: number };
  xp: number;
}

export interface UpgradeDef {
  id: string;
  name: string;
  desc: string;
  baseCost: number;
  costGrowth: number;
  maxLevel?: number;
  requires?: { skill: string; level: number };
  /** owned count can't exceed this skill's helper slots */
  slotSkill?: string;
  effects: Effect[];
}

export interface BuildingDef {
  id: string;
  name: string;
  desc: string;
  gold: number;
  items: Record<string, number>;
  goldGrowth: number;
  itemGrowth: number;
  /** asked for on the first build only, like drops a camp stops getting once it moves on */
  firstItems?: Record<string, number>;
  maxLevel: number;
  unlocksSkill?: string;
  effects: Effect[];
}

/** A zone drop. Rares land on a steady count; epic and legendary ones are a roll each fight. */
export interface ZoneDrop {
  item: string;
  chance: number;
  tier?: "epic" | "legendary";
}

export interface ZoneSet {
  name: string;
  effects: Effect[];
}

export interface ZoneDef {
  id: string;
  name: string;
  /** recommended combat level */
  level: number;
  color: string;
  hp: number;
  attack: number;
  xp: number;
  gold: number;
  enemies: string[];
  drops: ZoneDrop[];
  /** a bonus for finding all of this zone's drops */
  set?: ZoneSet;
  /** terrain hazard id, see hazards */
  hazard?: string;
  /** guards the way on: the last fight before the next zone opens */
  boss?: { name: string; enemy: string };
  /** 0-based position in the zone ladder */
  index: number;
}

/** What a zone's ground does to an unprotected fighter. Numbers are fractions: -0.25 is -25%. */
export interface HazardDef {
  id: string;
  name: string;
  desc: string;
  attack?: number;
  defense?: number;
  maxHp?: number;
  regen?: number;
  /** extra damage taken */
  hurt?: number;
  /** food healing */
  food?: number;
  /** item that cancels it */
  counter: string;
}

interface ProceduralZones {
  idPrefix: string;
  name: string;
  level: number;
  levelStep: number;
  color: string;
  hp: number;
  attack: number;
  xp: number;
  gold: number;
  hpGrowth: number;
  attackGrowth: number;
  /** past this many depths, HP and attack grow at the late rates instead */
  easeAfter: number;
  lateHpGrowth: number;
  lateAttackGrowth: number;
  xpGrowth: number;
  goldGrowth: number;
  enemies: string[];
  drops: ZoneDrop[];
  set?: ZoneSet;
  hazard?: string;
}

export const config = configJson;
export const skills = skillsJson as unknown as SkillDef[];
export const items = itemsJson as unknown as ItemDef[];
export const recipes = recipesJson as unknown as RecipeDef[];
export const upgrades = upgradesJson as unknown as UpgradeDef[];
export const buildings = buildingsJson as unknown as BuildingDef[];
export interface ResearchBranch {
  id: string;
  name: string;
  color: string;
  desc: string;
}

export interface ResearchDef {
  id: string;
  branch: string;
  /** 0 root, 1-3 lanes, 4 capstone */
  lane: number;
  depth: number;
  name: string;
  maxLevel: number;
  /** embers for the first level; each level after costs costGrowth times more */
  cost: number;
  costGrowth: number;
  /** applied once per level owned */
  effects: Effect[];
  /** each of these needs at least one level first */
  requires: string[];
}

export const researchBranches = researchJson.branches as ResearchBranch[];
export const research = researchJson.nodes as unknown as ResearchDef[];
export const researchById = new Map(research.map((r) => [r.id, r]));
export const hazards = new Map<string, HazardDef>(
  Object.entries(zonesJson.hazards as Record<string, Omit<HazardDef, "id">>).map(([id, h]) => [id, { id, ...h }]),
);
export const combatConfig = { unlockKills: zonesJson.unlockKills, respawnSeconds: zonesJson.respawnSeconds, boss: zonesJson.boss, rest: zonesJson.rest };
const handmadeZones: ZoneDef[] = (zonesJson.zones as unknown as Omit<ZoneDef, "index">[]).map((z, index) => ({ ...z, index }));
const proc = zonesJson.procedural as unknown as ProceduralZones;

export const skillById = new Map(skills.map((s) => [s.id, s]));

/** A Map that also answers for generated Deepwild ids, so every lookup handles them. */
class WithDeep<V> extends Map<string, V> {
  constructor(entries: [string, V][], private gen: (id: string) => V | undefined) {
    super(entries);
  }
  override get(id: string): V | undefined {
    return super.get(id) ?? this.gen(id);
  }
  override has(id: string): boolean {
    return super.has(id) || this.gen(id) !== undefined;
  }
}

export const itemById: Map<string, ItemDef> = new WithDeep(items.map((i) => [i.id, i]), (id) => {
  const d = parseDeep(id);
  return d ? deepItem(d.skill, d.tier) : undefined;
});
export const recipeById: Map<string, RecipeDef> = new WithDeep(recipes.map((r) => [r.id, r]), (id) => {
  const d = parseDeep(id);
  return d && d.skill in deep.craft ? deepRecipe(d.skill, d.tier) : undefined;
});
export const upgradeById = new Map(upgrades.map((u) => [u.id, u]));
export const buildingById = new Map(buildings.map((b) => [b.id, b]));

/** Tools per skill, weakest first (by value). */
export const toolsBySkill = new Map<string, ItemDef[]>();
for (const it of items) {
  if (!it.toolFor) continue;
  const list = toolsBySkill.get(it.toolFor) ?? [];
  list.push(it);
  toolsBySkill.set(it.toolFor, list);
}
for (const list of toolsBySkill.values()) list.sort((a, b) => a.value - b.value);
export const weapons = items.filter((i) => i.equip?.slot === "weapon").sort((a, b) => (a.equip!.attack ?? 0) - (b.equip!.attack ?? 0));
export const armors = items.filter((i) => i.equip?.slot === "armor").sort((a, b) => (a.equip!.defense ?? 0) - (b.equip!.defense ?? 0));
/** Recipe input key meaning "any fuel item"; cheapest per unit of fuel burns first. */
export const FUEL = "fuel";
// coal burns before logs so the forge doesn't eat the workbench's wood
export const fuels = items
  .filter((i) => i.fuel)
  .sort((a, b) => Number(a.category === "logs") - Number(b.category === "logs") || a.value / a.fuel! - b.value / b.fuel!);
/** Terrain counter gear. */
export const wards = items.filter((i) => i.ward);

/**
 * Zone ladder: hand-made zones first, then endless procedural "Deepwild N" zones
 * scaled from the config, so there's no content wall.
 */
export function zoneAt(index: number): ZoneDef | undefined {
  if (!Number.isInteger(index) || index < 0) return undefined;
  if (index < handmadeZones.length) return handmadeZones[index];
  const d = index - handmadeZones.length; // depth 0 = Deepwild 1
  // gear ends at aether, so the climb eases off there or the fighter would stop for good
  const late = Math.max(0, d - proc.easeAfter);
  const early = d - late;
  return {
    id: `${proc.idPrefix}_${d + 1}`,
    name: `${proc.name} ${d + 1}`,
    level: proc.level + d * proc.levelStep,
    color: proc.color,
    hp: Math.round(proc.hp * Math.pow(proc.hpGrowth, early) * Math.pow(proc.lateHpGrowth, late)),
    attack: Math.round(proc.attack * Math.pow(proc.attackGrowth, early) * Math.pow(proc.lateAttackGrowth, late) * 10) / 10,
    xp: Math.round(proc.xp * Math.pow(proc.xpGrowth, d)),
    gold: Math.round(proc.gold * Math.pow(proc.goldGrowth, d)),
    enemies: proc.enemies,
    drops: proc.drops,
    set: proc.set,
    hazard: proc.hazard,
    boss: { name: `Elder ${proc.enemies[d % proc.enemies.length]}`, enemy: proc.enemies[d % proc.enemies.length] },
    index,
  };
}

/** Zone by id, including procedural ids like "deepwild_12". */
export function zoneById(id: string): ZoneDef | undefined {
  const i = handmadeZones.findIndex((z) => z.id === id);
  if (i >= 0) return handmadeZones[i];
  const m = new RegExp(`^${proc.idPrefix}_(\\d+)$`).exec(id);
  if (!m) return undefined;
  const n = Number(m[1]);
  return n >= 1 && n <= 100000 ? zoneAt(handmadeZones.length + n - 1) : undefined;
}

export const handmadeZoneCount = handmadeZones.length;

export const recipesBySkill = new Map<string, RecipeDef[]>();
for (const r of recipes) {
  const list = recipesBySkill.get(r.skill) ?? [];
  list.push(r);
  recipesBySkill.set(r.skill, list);
}
for (const list of recipesBySkill.values()) list.sort((a, b) => a.level - b.level);

/** Which production skill makes an item (used for quality pricing). */
export const producerSkill: Map<string, string> = new WithDeep<string>([], (id) => {
  const d = parseDeep(id);
  return d && d.skill in deep.craft ? d.skill : undefined;
});
for (const r of recipes) if (!producerSkill.has(r.output.item)) producerSkill.set(r.output.item, r.skill);
/** The lowest-level recipe that makes each item. */
export const recipeFor: Map<string, RecipeDef> = new WithDeep<RecipeDef>([], (id) => recipeById.get(id));
for (const r of [...recipes].sort((a, b) => a.level - b.level)) if (!recipeFor.has(r.output.item)) recipeFor.set(r.output.item, r);

// ---------- Deepwild resource tiers ----------

interface DeepGather {
  noun: string;
  category: ItemCategory;
  byproduct?: { item: string; qty: number };
  heal?: number;
  healGrowth?: number;
}
interface DeepCraft {
  noun: string;
  category: ItemCategory;
  from: string;
  inputQty: number;
  fuel?: number;
  fuelStep?: number;
  valueMult: number;
}
interface DeepConfig {
  prefixes: string[];
  levelStart: number;
  levelStep: number;
  valueGrowth: number;
  xpGrowth: number;
  maxTier: number;
  gather: Record<string, DeepGather>;
  craft: Record<string, DeepCraft>;
}

/** "deep_mining_3" -> mining tier 3. Ids past the tier cap or for unknown skills are not Deepwild. */
export function parseDeep(id: string): { skill: string; tier: number } | null {
  const m = DEEP_ID.exec(id);
  if (!m) return null;
  const tier = Number(m[2]);
  if (!(m[1] in deep.gather || m[1] in deep.craft) || tier < 1 || tier > deep.maxTier) return null;
  return { skill: m[1], tier };
}

const ROMAN = ["", "", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
export function deepTierName(t: number): string {
  const n = deep.prefixes.length;
  const cycle = Math.floor((t - 1) / n) + 1;
  return deep.prefixes[(t - 1) % n] + (cycle > 1 ? ` ${ROMAN[cycle] ?? cycle}` : "");
}

/** Skill level a Deepwild tier needs (it also needs that Deepwild zone reached once). */
export const deepLevel = (t: number) => Math.min(99, deep.levelStart + deep.levelStep * (t - 1));

const lastNode = (skill: string) => {
  const ns = skillById.get(skill)?.nodes ?? [];
  return ns[ns.length - 1];
};
const deepCache = new Map<string, unknown>();
function memo<T>(key: string, make: () => T): T {
  if (!deepCache.has(key)) deepCache.set(key, make());
  return deepCache.get(key) as T;
}

export function deepItem(skill: string, t: number): ItemDef | undefined {
  return memo(`i:${skill}:${t}`, () => {
    const g = deep.gather[skill];
    const c = deep.craft[skill];
    const name = `${deepTierName(t)} ${g?.noun ?? c?.noun}`;
    const color = skillById.get(skill)?.color ?? "#2a8a6a";
    if (g) {
      const base = itemById.get(lastNode(skill)?.item ?? "")?.value ?? 1000;
      const it: ItemDef = { id: `deep_${skill}_${t}`, name, kind: "resource", category: g.category, value: Math.round(base * Math.pow(deep.valueGrowth, t)), color };
      if (g.heal) it.heal = Math.round(g.heal * Math.pow(g.healGrowth ?? 1.3, t));
      return it;
    }
    if (c) {
      const src = deepItem(c.from, t);
      if (!src) return undefined;
      return { id: `deep_${skill}_${t}`, name, kind: "product", category: c.category, value: Math.round(src.value * c.valueMult), color } as ItemDef;
    }
    return undefined;
  });
}

/** Everything a fighter eats, weakest first. Deepwild eels count; no fighter gets past these tiers. */
const EEL_TIERS = 40;
export const foods = [
  ...items,
  ...Object.keys(deep.gather).flatMap((k) => (deep.gather[k].heal ? Array.from({ length: EEL_TIERS }, (_, i) => deepItem(k, i + 1)!) : [])),
]
  .filter((i) => i.heal)
  .sort((a, b) => a.heal! - b.heal!);

export function deepNode(skill: string, t: number): NodeDef | undefined {
  const g = deep.gather[skill];
  const last = lastNode(skill);
  if (!g || !last) return undefined;
  return memo(`n:${skill}:${t}`, () => ({
    id: `deep_${skill}_${t}`,
    name: deepItem(skill, t)!.name,
    level: deepLevel(t),
    item: `deep_${skill}_${t}`,
    xp: Math.round(last.xp * Math.pow(deep.xpGrowth, t)),
    color: skillById.get(skill)!.color,
    byproduct: g.byproduct,
  }));
}

export function deepRecipe(skill: string, t: number): RecipeDef | undefined {
  const c = deep.craft[skill];
  if (!c) return undefined;
  return memo(`r:${skill}:${t}`, () => {
    const topXp = Math.max(...recipes.filter((r) => r.skill === skill).map((r) => r.xp));
    const inputs: Record<string, number> = { [`deep_${c.from}_${t}`]: c.inputQty };
    if (c.fuel) inputs[FUEL] = c.fuel + (c.fuelStep ?? 0) * (t - 1);
    return { id: `deep_${skill}_${t}`, skill, level: deepLevel(t), inputs, output: { item: `deep_${skill}_${t}`, qty: 1 }, xp: Math.round(topXp * 0.5 * Math.pow(deep.xpGrowth, t)) };
  });
}

// ---------- relics, trials, achievements, calendar ----------

export interface RarityDef {
  id: string;
  name: string;
  color: string;
  mult: number;
  weight: number;
  stats: number;
  dust: number;
}
export interface RelicKind {
  id: string;
  name: string;
  color: string;
  /** stat every relic of this kind starts with */
  primary: string;
  skill?: string;
}
export interface RelicStatDef {
  id: string;
  type: EffectType;
  /** which skills a skill-bound stat can roll: gathering, production, worked (both), all */
  skills?: "gathering" | "production" | "worked" | "all";
  base: number;
  weight: number;
  label: string;
  flat?: boolean;
}
export const relicConfig = relicsJson as unknown as {
  dropChance: number;
  tierChance: number;
  maxOwned: number;
  baseSlots: number;
  achievementsPerSlot: number;
  maxLevel: number;
  levelBonus: number;
  upgradeDust: number;
  upgradeGrowth: number;
  fuseCount: number;
  rarities: RarityDef[];
  kinds: RelicKind[];
  stats: RelicStatDef[];
};
export const rarities = relicConfig.rarities;
export const relicKinds = relicConfig.kinds;
export const relicKindById = new Map(relicKinds.map((k) => [k.id, k]));
export const relicStats = relicConfig.stats;
export const relicStatById = new Map(relicStats.map((r) => [r.id, r]));

export type TrialRule = "noHelpers" | "noClicks" | "halfYield" | "noAutoSell" | "noFood" | "noShop";
export type TrialGoal = "gold" | "levels" | "crafts" | "kills";
export interface TrialDef {
  id: string;
  name: string;
  desc: string;
  rule: TrialRule;
  goal: TrialGoal;
  base: number;
  growth: number;
  /** how many times it can be cleared, for goals with a ceiling; no limit if left out */
  tiers?: number;
  minutes: number;
  /** permanent bonus per completion */
  trophy: { type: EffectType; add: number; label: string };
}
export const trialConfig = { unlockRekindles: trialsJson.unlockRekindles };
export const trials = trialsJson.trials as unknown as TrialDef[];
export const trialById = new Map(trials.map((t) => [t.id, t]));

export type AchievementStat =
  | "replants" | "seedsEarned"
  | "lifetimeGold" | "totalLevel" | "maxedSkills" | "clicks" | "crafts" | "kills" | "skillsUnlocked" | "rekindles"
  | "embersEarned" | "researchLevels" | "relicsFound" | "bestRarity" | "relicMaxLevel" | "trialsWon" | "bestZone"
  | "campDays" | "offlineHours" | "playHours" | "hidden";
export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  stat: AchievementStat;
  value: number;
}
export const achievements = achievementsJson.achievements as unknown as AchievementDef[];
export const achievementById = new Map(achievements.map((a) => [a.id, a]));
export const achievementBonus = achievementsJson.bonusPer;

export interface CalendarEntry {
  id: string;
  name: string;
  desc: string;
  effects: Effect[];
}
export const boons = calendarJson.boons as unknown as CalendarEntry[];
export const seasons = calendarJson.seasons as unknown as CalendarEntry[];

export interface PerkDef {
  id: string;
  name: string;
  desc: string;
  maxLevel: number;
  /** heartseeds for the first level; each level after costs costGrowth times more */
  cost: number;
  costGrowth: number;
  effects: Effect[];
}
export const groveConfig = groveJson as unknown as {
  revealEmbers: number;
  seedBaseEmbers: number;
  seedExponent: number;
  perSeed: { globalMult: number; emberPower: number; emberGain: number };
  /** seeds past this add ever less to embers (see emberSeeds) */
  emberSoftSeeds: number;
  autoRekindleSteps: number[];
  perks: PerkDef[];
};
export const perks = groveConfig.perks;
export const perkById = new Map(perks.map((p) => [p.id, p]));

/** Returns a list of problems in the data files (empty when everything links up). */
export function checkContent(): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  for (const s of skills) {
    if (ids.has(s.id)) errs.push(`duplicate skill ${s.id}`);
    ids.add(s.id);
    for (const n of s.nodes ?? []) if (!itemById.has(n.item)) errs.push(`${s.id}.${n.id}: unknown item ${n.item}`);
    for (const syn of s.synergy) if (!skillById.has(syn.skill)) errs.push(`${s.id}: synergy with unknown skill ${syn.skill}`);
  }
  for (const h of hazards.values()) {
    const c = itemById.get(h.counter);
    if (!c) errs.push(`hazard ${h.id}: unknown counter ${h.counter}`);
    else if (c.ward !== h.id) errs.push(`hazard ${h.id}: ${c.id} doesn't ward it`);
    if (!recipes.some((r) => r.output.item === h.counter)) errs.push(`hazard ${h.id}: no recipe makes ${h.counter}`);
  }
  for (const z of [...handmadeZones, zoneAt(handmadeZones.length)!]) if (z.hazard && !hazards.has(z.hazard)) errs.push(`zone ${z.id}: unknown hazard ${z.hazard}`);
  for (const r of recipes) {
    if (!skillById.has(r.skill)) errs.push(`recipe ${r.id}: unknown skill ${r.skill}`);
    if (!itemById.has(r.output.item)) errs.push(`recipe ${r.id}: unknown output ${r.output.item}`);
    for (const k of Object.keys(r.inputs)) if (k !== FUEL && !itemById.has(k)) errs.push(`recipe ${r.id}: unknown input ${k}`);
  }
  for (const s of skills) if (s.requires && !buildings.some((b) => b.id === s.requires!.building)) errs.push(`${s.id}: unknown building ${s.requires.building}`);
  for (const b of buildings) for (const k of Object.keys({ ...b.items, ...b.firstItems })) if (!itemById.has(k)) errs.push(`building ${b.id}: unknown item ${k}`);
  for (const z of handmadeZones) for (const d of z.drops) if (!itemById.has(d.item)) errs.push(`zone ${z.id}: unknown drop ${d.item}`);
  for (const d of proc.drops) if (!itemById.has(d.item)) errs.push(`procedural zones: unknown drop ${d.item}`);
  for (const u of upgrades) {
    if (u.requires && !skillById.has(u.requires.skill)) errs.push(`upgrade ${u.id}: unknown skill ${u.requires.skill}`);
    if (u.slotSkill && !skillById.has(u.slotSkill)) errs.push(`upgrade ${u.id}: unknown slot skill ${u.slotSkill}`);
  }
  for (const r of research) {
    for (const q of r.requires) if (!researchById.has(q)) errs.push(`research ${r.id}: unknown requirement ${q}`);
    for (const e of r.effects) {
      if (e.skill && !skillById.has(e.skill)) errs.push(`research ${r.id}: unknown skill ${e.skill}`);
      if (e.type === "startBuilding" && !buildingById.has(e.target ?? "")) errs.push(`research ${r.id}: unknown building ${e.target}`);
    }
  }
  for (const k of relicKinds) if (!relicStatById.has(k.primary)) errs.push(`relic ${k.id}: unknown stat ${k.primary}`);
  for (const t of trials) if (!t.trophy) errs.push(`trial ${t.id}: no trophy`);
  for (const sk of [...Object.keys(deep.gather), ...Object.keys(deep.craft)]) if (!skillById.has(sk)) errs.push(`deep: unknown skill ${sk}`);
  for (const c of Object.values(deep.craft)) if (!(c.from in deep.gather)) errs.push(`deep: craft from unknown ${c.from}`);
  for (const p of perks) if (!p.effects.length || p.maxLevel < 1) errs.push(`perk ${p.id}: no effects or no levels`);
  return errs;
}
