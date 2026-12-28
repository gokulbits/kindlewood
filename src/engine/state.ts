import type { FarmState } from "./farm";
import { newFarm } from "./farm";
import type { Buff } from "./buffs";
import type { ExpeditionState } from "./expeditions";
import { newExpeditions } from "./expeditions";
import type { DailyState } from "./daily";
import { newDaily } from "./daily";
import { Decimal, D } from "./num";
import type { Notation } from "./num";
import { combatConfig, config, itemById, items, skills } from "./content";
import { newOrders } from "./orders";
import type { OrdersState } from "./orders";
import type { HuntState } from "./hunts";
import { newHunts } from "./hunts";
import type { CommissionState } from "./commissions";
import { newCommissions } from "./commissions";
import type { WorksState } from "./works";
import type { Pin } from "./pins";
import type { RegularsState } from "./regulars";
import { newDog } from "./dog";
import type { DogState } from "./dog";

export interface SkillState {
  level: number;
  xp: number;
}

export interface Settings {
  notation: Notation;
  floatingText: boolean;
  particles: boolean;
}

export interface Stats {
  lifetimeGold: Decimal;
  clicks: number;
  crafts: number;
  playSeconds: number;
  offlineSeconds: number;
  /** fights won, all time (combat.totalKills resets each camp) */
  kills: number;
  relicsFound: number;
  trialsWon: number;
  /** furthest zone index ever opened, -1 before the first; Deepwild tiers key off this */
  bestZone: number;
  /** embers earned across every glade (prestige.embersEarned resets on replant) */
  lifetimeEmbers: Decimal;
  /** seconds already paid out for a clock that later went backwards; taken off the next away time */
  clockDebt: number;
}

export interface CombatState {
  /** zone being fought, or null when resting at camp */
  zone: string | null;
  /** fraction of the current fight done (0..1) */
  progress: number;
  /** kills per zone id; 20 in a zone opens the next one */
  zoneKills: Record<string, number>;
  /** rare drop progress per item: chance accumulates per kill, a whole drop at 1 */
  dropProgress: Record<string, number>;
  totalKills: number;
  /** seconds of fighting left before the fighter has to stop and rest */
  stamina: number;
  /** seconds of rest left; no fighting until it's 0 */
  rest: number;
  /** wins by tapping that can still turn something up, earned by the fighter's own wins; not saved */
  tapFinds?: number;
}

export interface PrestigeState {
  /** embers on hand, spent on research */
  embers: Decimal;
  /** every ember ever earned; this (not what's on hand) drives the ember bonus */
  embersEarned: Decimal;
  /** all-time count; replanting doesn't reset it */
  rekindles: number;
  /** when the current camp was started */
  runStartedAt: number;
  /** gold earned since the last replant; embers are worked out from this */
  cycleGold: Decimal;
}

export interface GroveState {
  /** heartseeds on hand, spent on perks */
  seeds: Decimal;
  /** every heartseed ever earned; drives the seed bonus */
  seedsEarned: Decimal;
  replants: number;
  /** perkId -> level */
  perks: Record<string, number>;
  /** rekindle by itself once waiting embers reach this share of embers earned; 0 = off */
  autoRekindle: number;
}

export interface RelicStat {
  /** relic stat id from relics.json */
  stat: string;
  skill?: string;
  /** rolled value at level 0 */
  value: number;
}

export interface Relic {
  id: number;
  kind: string;
  /** index into the rarity list, 0 common .. 4 legendary */
  rarity: number;
  /** power tier: the zone it dropped in (1 = first zone) */
  tier: number;
  level: number;
  /** kept relics are never fused or auto-salvaged */
  kept: boolean;
  stats: RelicStat[];
}

export interface RelicState {
  owned: Relic[];
  /** relic ids in equipped slots */
  equipped: number[];
  nextId: number;
  dust: number;
  /** drop chance accumulates per kill; a relic at 1 */
  progress: number;
}

export interface TrialRun {
  id: string;
  /** 0-based difficulty, = completions before this run */
  tier: number;
  /** seconds of game time spent so far (offline counts) */
  elapsed: number;
  /** counters when the trial started; the goal is progress past these */
  start: { gold: Decimal; levels: number; crafts: number; kills: number };
}

export interface TrialState {
  active: TrialRun | null;
  /** trialId -> times completed */
  completed: Record<string, number>;
}

export interface GameState {
  createdAt: number;
  lastTickAt: number;
  gold: Decimal;
  skills: Record<string, SkillState>;
  inventory: Record<string, Decimal>;
  upgrades: Record<string, number>;
  /** skillId -> node or recipe id, or "auto" for the best one available */
  selection: Record<string, string>;
  autoSell: Record<string, boolean>;
  settings: Settings;
  stats: Stats;
  /** achievementId -> unix ms when earned */
  achievements: Record<string, number>;
  /** buildingId -> level built */
  buildings: Record<string, number>;
  combat: CombatState;
  /** skill the camera and skills panel are focused on */
  focus: string;
  prestige: PrestigeState;
  /** researchId -> level; survives rekindling */
  research: Record<string, number>;
  relics: RelicState;
  trials: TrialState;
  /** seed for relic rolls; stored so offline catch-up rolls the same relics */
  rng: number;
  grove: GroveState;
  /** visitors waiting on goods */
  orders: OrdersState;
  /** crop plots on the farm */
  farm: FarmState;
  /** meals and potions working right now */
  buffs: Buff[];
  /** crews out on trips */
  expeditions: ExpeditionState;
  /** today's tasks and the login streak */
  daily: DailyState;
  /** skillId -> XP earned past level 99; kept through rekindles and replants */
  mastery: Record<string, number>;
  /** great works and how far each has got; kept through rekindles and replants */
  works: WorksState;
  /** combat finds ever picked up, for collections; kept through every reset */
  found: string[];
  /** elite beasts and the trophies they leave */
  hunts: HuntState;
  /** master commissions, seals and the seal shop */
  commissions: CommissionState;
  /** goals the helpers work toward first; kept through rekindles and replants */
  pins: Pin[];
  /** the neighbours who bring orders, and how well you know them; kept through every reset */
  regulars: RegularsState;
  /** the camp dog; kept through every reset */
  dog: DogState;
  /** the player's local hour while they're playing, null offline; not saved */
  clockHour: number | null;
  /** skillId -> what auto is sticking with and for how many more seconds; not saved */
  autoHold: Record<string, { id: string; left: number }>;
}

export function defaultSettings(): Settings {
  return { notation: "letters", floatingText: true, particles: true };
}

/** Cheap finished goods sell themselves by default; materials, tools, gear and rares are kept. */
export function defaultAutoSell(itemId: string): boolean {
  const c = itemById.get(itemId)?.category;
  return c === "planks" || c === "goods";
}

export function newCombat(): CombatState {
  return { zone: null, progress: 0, zoneKills: {}, dropProgress: {}, totalKills: 0, stamina: combatConfig.rest.fightSeconds, rest: 0 };
}

export function newPrestige(now: number): PrestigeState {
  return { embers: D(0), embersEarned: D(0), rekindles: 0, runStartedAt: now, cycleGold: D(0) };
}

export function newGrove(): GroveState {
  return { seeds: D(0), seedsEarned: D(0), replants: 0, perks: {}, autoRekindle: 0 };
}

export function newRelics(): RelicState {
  return { owned: [], equipped: [], nextId: 1, dust: 0, progress: 0 };
}

export function newGame(now: number = Date.now()): GameState {
  const s: GameState = {
    createdAt: now,
    lastTickAt: now,
    gold: D(config.startingGold),
    skills: {},
    inventory: {},
    upgrades: {},
    selection: {},
    autoSell: {},
    settings: defaultSettings(),
    stats: { lifetimeGold: D(0), clicks: 0, crafts: 0, playSeconds: 0, offlineSeconds: 0, kills: 0, relicsFound: 0, trialsWon: 0, bestZone: -1, lifetimeEmbers: D(0), clockDebt: 0 },
    achievements: {},
    buildings: {},
    combat: newCombat(),
    focus: skills[0].id,
    prestige: newPrestige(now),
    research: {},
    relics: newRelics(),
    trials: { active: null, completed: {} },
    rng: (now ^ 0x9e3779b9) >>> 0,
    grove: newGrove(),
    orders: newOrders(),
    farm: newFarm(),
    buffs: [],
    expeditions: newExpeditions(),
    daily: newDaily(),
    mastery: {},
    works: {},
    found: [],
    hunts: newHunts(),
    commissions: newCommissions(),
    pins: [],
    regulars: {},
    dog: newDog(),
    clockHour: null,
    autoHold: {},
  };
  for (const sk of skills) {
    s.skills[sk.id] = { level: 1, xp: 0 };
    s.selection[sk.id] = "auto";
  }
  for (const it of items) s.autoSell[it.id] = defaultAutoSell(it.id);
  return s;
}

/** Deep copy (Decimals are cloned so snapshots don't alias). */
export function cloneState(s: GameState): GameState {
  const inv: Record<string, Decimal> = {};
  for (const [k, v] of Object.entries(s.inventory)) inv[k] = new Decimal(v);
  const sk: Record<string, SkillState> = {};
  for (const [k, v] of Object.entries(s.skills)) sk[k] = { ...v };
  return {
    ...s,
    gold: new Decimal(s.gold),
    skills: sk,
    inventory: inv,
    upgrades: { ...s.upgrades },
    selection: { ...s.selection },
    autoSell: { ...s.autoSell },
    settings: { ...s.settings },
    stats: { ...s.stats, lifetimeGold: new Decimal(s.stats.lifetimeGold), lifetimeEmbers: new Decimal(s.stats.lifetimeEmbers) },
    achievements: { ...s.achievements },
    buildings: { ...s.buildings },
    combat: { ...s.combat, zoneKills: { ...s.combat.zoneKills }, dropProgress: { ...s.combat.dropProgress } },
    prestige: {
      ...s.prestige,
      embers: new Decimal(s.prestige.embers),
      embersEarned: new Decimal(s.prestige.embersEarned),
      cycleGold: new Decimal(s.prestige.cycleGold),
    },
    autoHold: Object.fromEntries(Object.entries(s.autoHold).map(([k, v]) => [k, { ...v }])),
    grove: { ...s.grove, seeds: new Decimal(s.grove.seeds), seedsEarned: new Decimal(s.grove.seedsEarned), perks: { ...s.grove.perks } },
    research: { ...s.research },
    relics: {
      ...s.relics,
      owned: s.relics.owned.map((r) => ({ ...r, stats: r.stats.map((x) => ({ ...x })) })),
      equipped: [...s.relics.equipped],
    },
    trials: {
      active: s.trials.active ? { ...s.trials.active, start: { ...s.trials.active.start, gold: new Decimal(s.trials.active.start.gold) } } : null,
      completed: { ...s.trials.completed },
    },
    farm: { plots: s.farm.plots.map((p) => ({ ...p })) },
    buffs: s.buffs.map((b) => ({ ...b })),
    expeditions: { ...s.expeditions, trips: s.expeditions.trips.map((t) => ({ ...t })) },
    daily: { ...s.daily, tasks: s.daily.tasks.map((t) => ({ ...t })), xp: { ...s.daily.xp } },
    mastery: { ...s.mastery },
    found: [...s.found],
    pins: s.pins.map((p) => ({ ...p })),
    regulars: Object.fromEntries(Object.entries(s.regulars).map(([k, v]) => [k, { ...v }])),
    dog: { ...s.dog },
    works: Object.fromEntries(Object.entries(s.works).map(([k, v]) => [k, { stage: v.stage, given: { ...v.given } }])),
    hunts: { ...s.hunts, elite: s.hunts.elite ? { ...s.hunts.elite } : null },
    orders: { ...s.orders, open: s.orders.open.map((o) => ({ ...o })) },
    commissions: {
      ...s.commissions,
      open: s.commissions.open.map((c) => ({ ...c, items: c.items.map((x) => ({ ...x })) })),
      bought: { ...s.commissions.bought },
    },
  };
}
