import { Decimal, D } from "./num";
import {
  FUEL,
  deep,
  deepNode,
  deepRecipe,
  handmadeZoneCount,
  buildings,
  buildingById,
  recipeFor,
  config,
  fuels,
  itemById,
  producerSkill,
  recipesBySkill,
  skillById,
  skills,
  toolsBySkill,
  upgradeById,
  weapons,
  armors,
  wards,
  zoneAt,
} from "./content";
import type { BuildingDef, NodeDef, RecipeDef, SkillDef, UpgradeDef } from "./content";
import { advanceCombat } from "./combat";
import type { GameState, Relic } from "./state";
import { defaultAutoSell } from "./state";
import { orderNeeds, tickOrders } from "./orders";
import { tapFarm, tickFarm } from "./farm";
import { tickBuffs } from "./buffs";
import { tickExpeditions } from "./expeditions";
import { tickTrial } from "./trials";
import { tickHunts } from "./hunts";
import { commissionNeeds, tickCommissions } from "./commissions";
import { discoverWorks, workNeeds } from "./works";
import { isPinned, pinItems, pinName, tickPins, withinReach } from "./pins";
import { addMastery } from "./mastery";
import {
  autoRate,
  bestOwned,
  clickPower,
  craftXpBoost,
  globalMult,
  helperSlots,
  computeMods,
  quality,
  sellMult,
  xpMult,
  yieldMult,
} from "./modifiers";
import type { Mods } from "./modifiers";
import { MAX_LEVEL, levelForXp, xpForLevel } from "./xp";

export type GameEvent =
  | { type: "levelUp"; skill: string; level: number }
  | { type: "unlock"; skill: string; text: string }
  | { type: "sold"; item: string; qty: Decimal; gold: Decimal; auto: boolean; from?: "trader" }
  | { type: "kill"; zone: string; count: number }
  | { type: "boss"; zone: string; name: string }
  | { type: "order"; id: number }
  | { type: "orderLeft"; count: number }
  | { type: "delivered"; id: number; who: string; gold: Decimal }
  | { type: "story"; id: string; step: number }
  | { type: "pinDone"; item: string }
  | { type: "drop"; item: string; qty: number }
  | { type: "built"; building: string; level: number }
  | { type: "rekindled"; embers: Decimal; auto: boolean }
  | { type: "replanted"; seeds: Decimal }
  | { type: "relic"; relic: Relic; source: string; salvaged: number }
  | { type: "trial"; id: string; won: boolean; reason: string }
  | { type: "achievement"; id: string }
  | { type: "expedition"; dest: string }
  | { type: "tired" }
  | { type: "mastery"; skill: string; rank: number }
  | { type: "setComplete"; zone: string; all: boolean }
  | { type: "workOpen"; id: string }
  | { type: "workRaised"; id: string; stage: number }
  | { type: "elite"; name: string }
  | { type: "eliteSlain"; name: string }
  | { type: "eliteFled"; name: string }
  | { type: "huntRetreat"; name: string }
  | { type: "commission"; who: string }
  | { type: "commissionDone"; who: string; seals: number; gold: Decimal }
  | { type: "commissionLapsed"; count: number };

/** Events since the UI last drained them. Bulk catch-up can push many; consumers should coalesce. */
export const events: GameEvent[] = [];

// ---------- lookups ----------

/** Skills behind a building stay locked until it's built. */
export function skillUnlocked(s: GameState, skillId: string): boolean {
  const def = skillById.get(skillId);
  if (!def) return false;
  return !def.requires || (s.buildings[def.requires.building] ?? 0) >= 1;
}

/** Deepwild tiers a skill can work: each needs its level and that Deepwild zone reached once. */
export function deepTiersOpen(s: GameState, skillId: string): number {
  const lvl = s.skills[skillId]?.level ?? 1;
  const reached = s.stats.bestZone - handmadeZoneCount + 1;
  let t = 0;
  while (t < Math.min(reached, deep.maxTier) && deepNodeLevel(t + 1) <= lvl) t++;
  return t;
}
const deepNodeLevel = (t: number) => Math.min(99, deep.levelStart + deep.levelStep * (t - 1));

export function unlockedNodes(s: GameState, skill: SkillDef): NodeDef[] {
  const lvl = s.skills[skill.id]?.level ?? 1;
  const out = (skill.nodes ?? []).filter((n) => n.level <= lvl);
  if (skill.id in deep.gather) {
    const n = deepTiersOpen(s, skill.id);
    for (let t = 1; t <= n; t++) out.push(deepNode(skill.id, t)!);
  }
  return out;
}

/** An item the camp is working toward, and for which building. */
export interface PlanEntry {
  qty: number;
  building: string;
  /** how much of it is for goals the player pinned, which come first */
  pinned?: number;
}

/** Can be crafted or gathered. The rest only drops from fights, so it can't be made to order. */
const makeable = (id: string) => itemById.get(id)?.category !== "rare";
const usesDrops = (r: RecipeDef) => Object.keys(r.inputs).some((k) => k !== FUEL && !makeable(k));

/**
 * What the next unbuilt skill building still needs, including the chain behind it
 * (a sword needs bars, bars need ore). Auto modes make these first and auto-sell keeps them.
 */
export function buildPlan(s: GameState): Map<string, PlanEntry> {
  const plan = new Map<string, PlanEntry>();
  const have = (id: string) => s.inventory[id]?.toNumber() ?? 0;
  const want = (item: string, qty: number, building: string, depth: number) => {
    const cur = plan.get(item);
    plan.set(item, { qty: (cur?.qty ?? 0) + qty, building: cur?.building ?? building, pinned: cur?.pinned });
    const r = recipeFor.get(item);
    if (!r || depth > 3) return;
    // whole crafts: asking for 0.02 ore when a bar takes 2 left the smith waiting forever
    const craftsFor = (total: number) => Math.max(0, Math.ceil((total - have(item)) / r.output.qty - 1e-9));
    // only what this adds: stock an earlier want has claimed can't cover this one too, or an order
    // for planks a building was holding never got any logs
    const crafts = craftsFor((cur?.qty ?? 0) + qty) - craftsFor(cur?.qty ?? 0);
    if (crafts <= 0) return;
    for (const [inp, q] of Object.entries(r.inputs)) if (inp !== FUEL) want(inp, crafts * q, building, depth + 1);
  };
  // what the player pinned, as far as today's levels can take it
  const pinned = (kind: "item" | "building", id: string) => isPinned(s, { kind, id });
  if (s.pins.length) {
    for (const p of s.pins) for (const [id, q] of pinItems(s, p)) if (withinReach(s, id)) want(id, q, pinName(p), 0);
    for (const e of plan.values()) e.pinned = e.qty;
  }
  // one building at a time, in order, so auto modes don't pull in four directions
  const next = buildings.find((b) => b.maxLevel === 1 && !((s.buildings[b.id] ?? 0) > 0));
  if (next && pinned("building", next.id)) {
    // already asked for above
  } else if (next) for (const [id, q] of Object.entries(next.items)) want(id, q, next.name, 0);
  // after that, the cheapest upgrade there's already gold for. Its goods are early-tier ones that
  // auto stops making once better tiers open, so without this the upgrades stall for days
  else {
    // drops can't be made to order, so an upgrade short on one would hold the slot forever
    let up: { name: string; gold: Decimal; items: Record<string, number> } | null = null;
    for (const b of buildings) {
      if (b.maxLevel === 1 || buildingMaxed(s, b) || pinned("building", b.id)) continue;
      const c = buildingCost(b, s.buildings[b.id] ?? 0);
      if (!Object.entries(c.items).every(([id, q]) => have(id) >= q || makeable(id))) continue;
      if (s.gold.gte(c.gold) && (!up || c.gold.lt(up.gold))) up = { name: b.name, ...c };
    }
    if (up) for (const [id, q] of Object.entries(up.items)) want(id, q, up.name, 0);
  }
  // counter gear for the zones the fighter has reached, once its recipe is open
  const forCounters = new Map<string, number>();
  for (let i = 0; i <= Math.min(s.stats.bestZone + 1, handmadeZoneCount); i++) {
    const it = wards.find((w) => w.ward === zoneAt(i)?.hazard);
    const r = it && recipeFor.get(it.id);
    if (!it || !r || have(it.id) >= 1 || pinned("item", it.id)) continue;
    for (const [k, q] of Object.entries(r.inputs)) forCounters.set(k, (forCounters.get(k) ?? 0) + q);
    if ((s.skills[r.skill]?.level ?? 1) < r.level) continue;
    want(it.id, 1, it.name, 0);
  }
  // then one better weapon and one better set of armour, if the drops for it are in hand
  if (skillUnlocked(s, "combat"))
    for (const list of [weapons, armors]) {
      const owned = bestOwned(s, list);
      for (let i = list.length - 1; i >= 0 && list[i] !== owned; i--) {
        const r = recipeFor.get(list[i].id);
        if (!r || !skillUnlocked(s, r.skill) || (s.skills[r.skill]?.level ?? 1) < r.level) continue;
        if (!Object.entries(r.inputs).every(([k, q]) => k === FUEL || makeable(k) || have(k) - (forCounters.get(k) ?? 0) >= q)) continue;
        if (!pinned("item", list[i].id)) want(list[i].id, 1, list[i].name, 0);
        break;
      }
    }
  // then whatever visitors are waiting on
  for (const o of s.orders.open) want(o.item, o.qty, `${o.who}'s order`, 0);
  // and the patrons' commissions
  for (const c of s.commissions.open) for (const x of c.items) want(x.item, x.qty, `${c.who}'s commission`, 0);
  return plan;
}

function planWants(s: GameState, plan: Map<string, PlanEntry>, item: string): boolean {
  const p = plan.get(item);
  return !!p && (s.inventory[item]?.toNumber() ?? 0) < p.qty;
}

/** The same, for the share of it that's for a pinned goal. */
function pinWants(s: GameState, plan: Map<string, PlanEntry>, item: string): boolean {
  const n = plan.get(item)?.pinned;
  return !!n && (s.inventory[item]?.toNumber() ?? 0) < n;
}

/** Selected node, or for "auto" the pick being held (see holdAuto), else the fresh pick. */
export function currentNode(s: GameState, skillId: string, plan?: Map<string, PlanEntry>): NodeDef | undefined {
  const def = skillById.get(skillId);
  if (!def?.nodes?.length) return undefined;
  const open = unlockedNodes(s, def);
  const sel = s.selection[skillId];
  if (sel && sel !== "auto") return open.find((n) => n.id === sel) ?? open[open.length - 1];
  const held = s.autoHold[skillId];
  if (held?.left > 0) {
    const n = open.find((x) => x.id === held.id);
    if (n) return n;
  }
  return autoNode(s, open, plan);
}

/** What auto would pick right now: whatever a pending building needs, else the best one unlocked. */
function autoNode(s: GameState, open: NodeDef[], plan?: Map<string, PlanEntry>): NodeDef | undefined {
  if (!open.length) return undefined;
  const p = plan ?? buildPlan(s);
  for (const wants of [pinWants, planWants]) for (let i = open.length - 1; i >= 0; i--) if (wants(s, p, open[i].item)) return open[i];
  // don't starve the crafters: silver ore is no good to a smith who can't smelt it yet,
  // so top up the best ore they can use before going back to the best node
  // a kitchen wants wheat and carrots long after better crops open, so check every one in use
  // coal comes up with every ore anyway, so only dig for it alone when asked to
  const best = [...open].reverse().find((n) => !open.some((o) => o.byproduct?.item === n.item)) ?? open[open.length - 1];
  const used = craftInputs(s, p);
  // crops already in the ground count too. The kitchen empties its crop just before each harvest, so
  // by stock alone the farm replanted that one forever and the brewery never got its own
  const growing = (n: NodeDef) => (n.grow ? s.farm.plots.filter((x) => x.crop === n.id).length * (n.yield ?? 6) : 0);
  const stock = (n: NodeDef) => (s.inventory[n.item]?.toNumber() ?? 0) + growing(n);
  let low: NodeDef | undefined;
  for (let i = open.length - 1; i >= 0; i--) {
    const n = open[i];
    if (!used.has(n.item) || stock(n) >= STARVED) continue;
    if (!low || stock(n) < stock(low)) low = n;
  }
  return low ?? best;
}

const STARVED = 20;
const FILLER_BATCH = 5;

/**
 * Inputs for the recipe each crafter was told to make, or on auto the best one the camp can keep fed.
 * Old recipes nobody makes any more don't count, or the forge burning cheap logs as fuel kept
 * pulling woodcutters back to oak and birch. Nor does whatever scrap auto is busy with: when mining
 * opened an ore the smith couldn't smelt yet, topping up the scraps left them on copper for weeks.
 */
function craftInputs(s: GameState, plan: Map<string, PlanEntry>): Set<string> {
  const out = new Set<string>();
  const gathered = new Set<string>();
  for (const sk of skills) if (sk.kind === "gathering" && skillUnlocked(s, sk.id)) for (const n of unlockedNodes(s, sk)) gathered.add(n.item);
  // every input can be gathered, or made from things that can; rare drops can't be made to order
  const feedable = (r: RecipeDef, depth = 0): boolean =>
    Object.keys(r.inputs).every((k) => {
      if (k === FUEL || gathered.has(k)) return true;
      const sub = recipeFor.get(k);
      return !!sub && depth < 3 && skillUnlocked(s, sub.skill) && (s.skills[sub.skill]?.level ?? 1) >= sub.level && feedable(sub, depth + 1);
    });
  for (const sk of skills) {
    if (sk.kind !== "production" || !skillUnlocked(s, sk.id)) continue;
    let r: RecipeDef | undefined;
    if (s.selection[sk.id] === "auto") {
      for (const x of unlockedRecipes(s, sk.id)) if ((!r || x.level >= r.level) && !itemById.get(x.output.item)?.ward && feedable(x)) r = x;
    }
    r ??= currentRecipe(s, sk.id, plan);
    if (r) add(r, 0);
  }
  return out;
  // follow the chain down, so mail that needs bars still asks for the ore behind them
  function add(r: RecipeDef, depth: number): void {
    for (const k of Object.keys(r.inputs)) {
      if (out.has(k)) continue;
      out.add(k);
      const sub = recipeFor.get(k);
      if (sub && depth < 3 && (s.skills[sub.skill]?.level ?? 1) >= sub.level) add(sub, depth + 1);
    }
  }
}

export function unlockedRecipes(s: GameState, skillId: string): RecipeDef[] {
  const lvl = s.skills[skillId]?.level ?? 1;
  const out = (recipesBySkill.get(skillId) ?? []).filter((r) => r.level <= lvl);
  const c = deep.craft[skillId];
  if (c) {
    // a Deepwild recipe opens with the matching gathering tier
    const n = Math.min(deepTiersOpen(s, c.from), 1000);
    for (let t = 1; t <= n; t++) {
      const r = deepRecipe(skillId, t)!;
      if (r.level <= lvl) out.push(r);
    }
  }
  return out;
}

/** Total fuel units on hand across all fuel items. */
export function fuelOnHand(s: GameState): Decimal {
  let t = D(0);
  for (const f of fuels) t = t.add((s.inventory[f.id] ?? D(0)).mul(f.fuel!));
  return t;
}

function burnFuel(s: GameState, units: Decimal): void {
  let need = units;
  for (const f of fuels) {
    if (need.lte(1e-9)) break;
    const have = s.inventory[f.id] ?? D(0);
    if (have.lte(0)) continue;
    const take = Decimal.min(have, need.div(f.fuel!));
    const left = have.sub(take);
    s.inventory[f.id] = left.lt(1e-9) ? D(0) : left;
    need = need.sub(take.mul(f.fuel!));
  }
}

export function maxCraftable(s: GameState, r: RecipeDef): Decimal {
  let max: Decimal | null = null;
  for (const [item, qty] of Object.entries(r.inputs)) {
    const n = (item === FUEL ? fuelOnHand(s) : s.inventory[item] ?? D(0)).div(qty);
    if (max === null || n.lt(max)) max = n;
  }
  return max ?? D(0);
}

/** Selected recipe, or for "auto" the pick being held (while it still has inputs), else the fresh pick. */
export function currentRecipe(s: GameState, skillId: string, plan?: Map<string, PlanEntry>): RecipeDef | undefined {
  const open = unlockedRecipes(s, skillId);
  const sel = s.selection[skillId];
  if (sel && sel !== "auto") return open.find((r) => r.id === sel);
  const held = s.autoHold[skillId];
  if (held?.left > 0) {
    const r = open.find((x) => x.id === held.id);
    if (r && maxCraftable(s, r).gte(1) && gearLeft(s, r, plan) > 0) return r;
  }
  return autoRecipe(s, open, plan);
}

/**
 * How many more of a recipe auto should make. Counter gear and anything made from drops stops at what's
 * needed: holding the pick for 20 s turned every frost shard in camp into nineteen of the same mail.
 */
function gearLeft(s: GameState, r: RecipeDef, plan?: Map<string, PlanEntry>): number {
  const id = r.output.item;
  if (!usesDrops(r) && !itemById.get(id)?.ward) return Infinity;
  return Math.max(1, (plan ?? buildPlan(s)).get(id)?.qty ?? 0) - (s.inventory[id]?.toNumber() ?? 0);
}

function autoRecipe(s: GameState, open: RecipeDef[], plan?: Map<string, PlanEntry>): RecipeDef | undefined {
  // terrain gear the fighter is missing comes first; after one's made, never burn rares on another
  const isWard = (r: RecipeDef) => !!itemById.get(r.output.item)?.ward;
  const owned = (r: RecipeDef) => s.inventory[r.output.item]?.toNumber() ?? 0;
  for (const r of open) if (isWard(r) && owned(r) < 1 && maxCraftable(s, r).gte(Math.min(1, 1 - owned(r)) - 1e-9)) return r;
  open = open.filter((r) => !isWard(r));
  const p = plan ?? buildPlan(s);
  for (const wants of [pinWants, planWants]) for (let i = open.length - 1; i >= 0; i--) if (wants(s, p, open[i].output.item) && maxCraftable(s, open[i]).gte(1)) return open[i];
  // filler never burns rare drops: twenty spare mails in a row left no frost shards for the next sword
  open = open.filter((r) => !usesDrops(r));
  // filler crafting only uses what's left over after the plan, or joinery turned the planks a
  // building was waiting on into crates as fast as they were made
  // wait for a few crafts' worth before moving up, or a smith flips bar, mail, bar, mail as each bar lands
  for (const need of [FILLER_BATCH, 1])
    for (let i = open.length - 1; i >= 0; i--) if (spareCrafts(s, open[i], p) >= need && maxCraftable(s, open[i]).gte(need)) return open[i];
  return undefined;
}

/** Crafts of `r` the stock covers without dipping into anything the plan is holding. */
function spareCrafts(s: GameState, r: RecipeDef, plan: Map<string, PlanEntry>): number {
  let n = Infinity;
  for (const [k, q] of Object.entries(r.inputs)) {
    const keep = plan.get(k)?.qty;
    if (keep) n = Math.min(n, ((s.inventory[k]?.toNumber() ?? 0) - keep) / q);
  }
  return n;
}

/** Which building the auto pick is working toward, if any. */
export function autoGoal(s: GameState, item: string | undefined): string | null {
  if (!item) return null;
  const p = buildPlan(s);
  return planWants(s, p, item) ? p.get(item)!.building : null;
}

export function itemPrice(s: GameState, m: Mods, itemId: string): Decimal {
  const def = itemById.get(itemId);
  if (!def) return D(0);
  let p = def.value * sellMult(m);
  const maker = producerSkill.get(itemId);
  if (maker) p *= quality(s, m, maker);
  return D(p);
}

/**
 * Crafts a crafter's helpers may make from the stock as it stands: what's on hand, and on auto only
 * the gear still needed and what the plan can spare.
 */
function craftRoom(s: GameState, r: RecipeDef, plan: Map<string, PlanEntry>): Decimal {
  let n = maxCraftable(s, r);
  if (s.selection[r.skill] !== "auto") return n;
  n = Decimal.min(n, D(Math.max(0, gearLeft(s, r, plan))));
  // auto filler stops at the plan's share, even partway through a tick
  if (!planWants(s, plan, r.output.item)) n = Decimal.min(n, D(Math.max(0, Math.floor(spareCrafts(s, r, plan)))));
  return n;
}

/** Why a crafter's helpers have nothing to do: an ingredient is missing, or auto is keeping it for something. */
export interface Stall {
  why: "short" | "held";
  item: string | null;
}

/**
 * Null while the next tick would make something (or there are no helpers to stall). Ingredients
 * that arrive and are used in the same tick read as missing, so what's drawn also goes by `helperCrafts`.
 */
export function stalled(s: GameState, skillId: string, plan = buildPlan(s)): Stall | null {
  const m = computeMods(s);
  if (!skillUnlocked(s, skillId) || autoRate(m, skillId) * globalMult(m) <= 0) return null;
  const r = currentRecipe(s, skillId, plan);
  if (r && craftRoom(s, r, plan).gt(0)) return null;
  const sel = s.selection[skillId];
  const auto = sel === "auto";
  const pool = r ? [r] : unlockedRecipes(s, skillId).filter((x) => (auto ? !itemById.get(x.output.item)?.ward && !usesDrops(x) : x.id === sel));
  // speak for whichever recipe the stock comes closest to
  let best: RecipeDef | undefined;
  for (const x of pool) if (!best || maxCraftable(s, x).gte(maxCraftable(s, best))) best = x;
  if (!best) return { why: "short", item: null };
  const have = (k: string) => (k === FUEL ? fuelOnHand(s) : s.inventory[k] ?? D(0)).toNumber();
  const inputs = Object.entries(best.inputs);
  if (auto && maxCraftable(s, best).gte(1)) {
    const [kept] = inputs.find(([k, q]) => have(k) - (plan.get(k)?.qty ?? 0) < q) ?? inputs[0];
    return { why: "held", item: kept };
  }
  const [least] = inputs.reduce((a, b) => (have(b[0]) / b[1] < have(a[0]) / a[1] ? b : a));
  return { why: "short", item: least };
}

/** How many ticks each crafter's helpers have made something in. Only for drawing them, so it isn't saved. */
const crafted = new WeakMap<GameState, Record<string, number>>();
export const helperCrafts = (s: GameState, skillId: string): number => crafted.get(s)?.[skillId] ?? 0;

// ---------- mutations ----------

export function addItem(s: GameState, item: string, qty: Decimal | number): void {
  if (s.inventory[item] === undefined && s.autoSell[item] === undefined) s.autoSell[item] = defaultAutoSell(item);
  s.inventory[item] = (s.inventory[item] ?? D(0)).add(qty);
}

export function addGold(s: GameState, amount: Decimal): void {
  s.gold = s.gold.add(amount);
  s.stats.lifetimeGold = s.stats.lifetimeGold.add(amount);
  s.prestige.cycleGold = s.prestige.cycleGold.add(amount);
}

export function addXp(s: GameState, skillId: string, amount: number): void {
  const sk = s.skills[skillId];
  if (!sk || !(amount > 0)) return;
  const before = sk.level;
  s.daily.xp[skillId] = (s.daily.xp[skillId] ?? 0) + amount;
  // past 99 the XP goes into mastery instead
  const cap = Math.min(config.maxXp, xpForLevel(MAX_LEVEL));
  const spill = sk.xp + amount - cap;
  sk.xp = Math.min(cap, sk.xp + amount);
  if (spill > 0) {
    const rank = addMastery(s, skillId, spill);
    if (rank) events.push({ type: "mastery", skill: skillId, rank });
  }
  const after = Math.min(MAX_LEVEL, levelForXp(sk.xp));
  if (after <= before) return;
  sk.level = after;
  events.push({ type: "levelUp", skill: skillId, level: after });
  const def = skillById.get(skillId);
  for (const u of def?.unlocks ?? []) if (u.level > before && u.level <= after) events.push({ type: "unlock", skill: skillId, text: u.text });
  const noun = def?.station.kind === "tree" ? "tree" : def?.station.kind === "field" ? "crop" : def?.station.kind === "meadow" ? "herb" : def?.station.kind === "pond" ? "fish" : "seam";
  for (const n of def?.nodes ?? []) if (n.level > before && n.level <= after) events.push({ type: "unlock", skill: skillId, text: `New ${noun}: ${n.name}` });
  for (const r of recipesBySkill.get(skillId) ?? [])
    if (r.level > before && r.level <= after) events.push({ type: "unlock", skill: skillId, text: `New recipe: ${itemById.get(r.output.item)?.name ?? r.id}` });
}

export interface GatherResult {
  item: string;
  qty: Decimal;
  xp: number;
  /** a farm tap that only tended the crops (nothing was ripe) */
  tended?: boolean;
}

export function clickGather(s: GameState, skillId: string): GatherResult | null {
  if (!skillUnlocked(s, skillId)) return null;
  const node = currentNode(s, skillId);
  if (!node) return null;
  const m = computeMods(s);
  if (m.flags.has("noClicks")) return null;
  if (skillById.get(skillId)?.station.kind === "field") {
    const r = tapFarm(s, m, node, (i, q) => addItem(s, i, q), (xp) => addXp(s, skillId, xp));
    if (!r) return null;
    s.stats.clicks++;
    return { item: r.item, qty: r.qty, xp: r.xp, tended: r.tended };
  }
  // herbs come up in bunches; for crops `yield` is the harvest, handled above
  const qty = D(clickPower(m, skillId) * yieldMult(m, skillId) * (node.yield ?? 1));
  const xp = node.xp * xpMult(m, skillId);
  addItem(s, node.item, qty);
  if (node.byproduct) addItem(s, node.byproduct.item, qty.mul(node.byproduct.qty));
  addXp(s, skillId, xp);
  s.stats.clicks++;
  return { item: node.item, qty, xp };
}

export interface CraftResult {
  recipe: RecipeDef;
  crafts: number;
  xp: number;
}

export function clickCraft(s: GameState, skillId: string): CraftResult | { error: string } {
  if (!skillUnlocked(s, skillId)) return { error: "Not built yet" };
  // a tap always makes something; leaving stock for the plan is the idle workers' job
  const recipe =
    currentRecipe(s, skillId) ??
    (s.selection[skillId] === "auto"
      ? unlockedRecipes(s, skillId).filter((r) => !itemById.get(r.output.item)?.ward && !usesDrops(r) && maxCraftable(s, r).gte(1)).at(-1)
      : undefined);
  if (!recipe) return { error: "Nothing to craft: gather more materials." };
  const m = computeMods(s);
  if (m.flags.has("noClicks")) return { error: "Trial: no tapping" };
  const can = maxCraftable(s, recipe).floor();
  const n = Math.min(Math.floor(clickPower(m, skillId) * globalMult(m)), can.toNumber());
  if (n < 1) return { error: `Need ${describeInputs(recipe)}` };
  // one craft's XP a tap, like a swing of the axe: a better ladle makes more stew, not more practice.
  // Paying for the whole batch gave cooks hundreds of times their helpers' XP
  const xp = craft(s, recipe, n, xpMult(m, skillId) * craftXpBoost(m), Math.min(1, globalMult(m) / n));
  s.stats.clicks++;
  return { recipe, crafts: n, xp };
}

function craft(s: GameState, r: RecipeDef, n: number | Decimal, xpM: number, xpFactor = 1): number {
  for (const [item, qty] of Object.entries(r.inputs)) {
    if (item === FUEL) {
      burnFuel(s, D(n).mul(qty));
      continue;
    }
    const left = (s.inventory[item] ?? D(0)).sub(D(n).mul(qty));
    s.inventory[item] = left.lt(1e-9) ? D(0) : left;
  }
  addItem(s, r.output.item, D(n).mul(r.output.qty));
  const count = D(n).toNumber();
  s.stats.crafts += count;
  const xp = count * r.xp * xpM * xpFactor;
  addXp(s, r.skill, xp);
  return xp;
}

export function describeInputs(r: RecipeDef): string {
  return Object.entries(r.inputs)
    .map(([item, qty]) => (item === FUEL ? `${qty} fuel` : `${qty} ${itemById.get(item)?.name ?? item}`))
    .join(" + ");
}

export function sellItem(s: GameState, itemId: string, auto = false, mods?: Mods, amount?: Decimal): Decimal {
  const have = s.inventory[itemId];
  if (!have || have.lte(0)) return D(0);
  const qty = amount ? Decimal.min(amount, have) : have;
  const m = mods ?? computeMods(s);
  const gold = itemPrice(s, m, itemId).mul(qty);
  s.inventory[itemId] = have.sub(qty);
  addGold(s, gold);
  if (!auto) events.push({ type: "sold", item: itemId, qty, gold, auto });
  return gold;
}

/**
 * Items an unlocked recipe takes as an ingredient, mapped to the first such recipe's output.
 * Auto-sell leaves these alone, so planks made for crates are still there to make crates.
 */
export function craftingMaterials(s: GameState): Map<string, string> {
  const out = new Map<string, string>();
  for (const sk of skills) {
    if (sk.kind !== "production" || !skillUnlocked(s, sk.id)) continue;
    for (const r of unlockedRecipes(s, sk.id))
      for (const item of Object.keys(r.inputs)) if (item !== FUEL && !out.has(item)) out.set(item, r.output.item);
  }
  return out;
}

/** Tools and gear currently in use (one of each is kept when selling everything). */
export function itemsInUse(s: GameState): Set<string> {
  const used = new Set<string>();
  for (const list of [...toolsBySkill.values(), weapons, armors]) {
    const b = bestOwned(s, list);
    if (b) used.add(b.id);
  }
  // terrain gear only needs one of each
  for (const it of wards) if (s.inventory[it.id]?.gt(0)) used.add(it.id);
  return used;
}

export function sellAll(s: GameState): Decimal {
  const m = computeMods(s);
  const keep = itemsInUse(s);
  let total = D(0);
  for (const id of Object.keys(s.inventory)) {
    // epic and legendary finds only go when sold on purpose
    if (itemById.get(id)?.rarity) continue;
    const have = s.inventory[id];
    const qty = keep.has(id) ? have.sub(1) : have;
    if (qty.gt(0)) total = total.add(sellItem(s, id, false, m, qty));
  }
  return total;
}

// ---------- upgrades ----------

export function upgradeCost(def: UpgradeDef, owned: number, count = 1): Decimal {
  return Decimal.sumGeometricSeries(count, def.baseCost, def.costGrowth, owned);
}

/** Most of this upgrade the player may own right now (helper slots, max level). */
export function upgradeCap(s: GameState, def: UpgradeDef): number {
  let cap = def.maxLevel ?? Infinity;
  if (def.slotSkill) cap = Math.min(cap, helperSlots(computeMods(s), def.slotSkill));
  return cap;
}

function nextSlotLevel(s: GameState, skillId: string): number | null {
  const lvl = s.skills[skillId]?.level ?? 1;
  const def = skillById.get(skillId);
  const u = def?.unlocks.find((x) => x.level > lvl && x.effects.some((e) => e.type === "helperSlots"));
  return u ? u.level : null;
}

export function maxAffordable(s: GameState, def: UpgradeDef): number {
  const owned = s.upgrades[def.id] ?? 0;
  const n = Decimal.affordGeometricSeries(s.gold, def.baseCost, def.costGrowth, owned).toNumber();
  return Math.max(0, Math.floor(Math.min(n, upgradeCap(s, def) - owned)));
}

/** Why the upgrade can't be bought regardless of gold, or null. */
export function upgradeLocked(s: GameState, def: UpgradeDef): string | null {
  if (computeMods(s).flags.has("noShop")) return "Trial: no shopping";
  for (const sk of [def.requires?.skill, def.slotSkill]) {
    if (sk && !skillUnlocked(s, sk)) {
      const b = skillById.get(sk)?.requires?.building;
      return `Needs ${buildingById.get(b ?? "")?.name ?? "a building"}`;
    }
  }
  if (def.requires && (s.skills[def.requires.skill]?.level ?? 1) < def.requires.level)
    return `Needs ${skillById.get(def.requires.skill)?.name ?? def.requires.skill} ${def.requires.level}`;
  const owned = s.upgrades[def.id] ?? 0;
  if (def.slotSkill && owned >= upgradeCap(s, def)) {
    const next = nextSlotLevel(s, def.slotSkill);
    const name = skillById.get(def.slotSkill)?.name ?? def.slotSkill;
    return next ? `All slots filled. Next slot at ${name} ${next}` : "All slots filled";
  }
  if (def.maxLevel !== undefined && owned >= def.maxLevel) return "Maxed";
  return null;
}

export function buyUpgrade(s: GameState, id: string, count: number): boolean {
  const def = upgradeById.get(id);
  if (!def || count < 1 || upgradeLocked(s, def)) return false;
  const owned = s.upgrades[id] ?? 0;
  if (owned + count > upgradeCap(s, def)) return false;
  const cost = upgradeCost(def, owned, count);
  if (s.gold.lt(cost)) return false;
  s.gold = s.gold.sub(cost);
  s.upgrades[id] = owned + count;
  return true;
}

// ---------- buildings ----------

export function buildingCost(def: BuildingDef, level: number): { gold: Decimal; items: Record<string, number> } {
  const items: Record<string, number> = {};
  for (const [id, qty] of Object.entries(def.items)) items[id] = Math.ceil(qty * Math.pow(def.itemGrowth, level));
  if (level === 0) Object.assign(items, def.firstItems);
  return { gold: D(def.gold).mul(Decimal.pow(def.goldGrowth, level)), items };
}

export function buildingMaxed(s: GameState, def: BuildingDef): boolean {
  return (s.buildings[def.id] ?? 0) >= def.maxLevel;
}

export function canBuild(s: GameState, def: BuildingDef): boolean {
  if (buildingMaxed(s, def) || computeMods(s).flags.has("noShop")) return false;
  const cost = buildingCost(def, s.buildings[def.id] ?? 0);
  if (s.gold.lt(cost.gold)) return false;
  return Object.entries(cost.items).every(([id, q]) => (s.inventory[id] ?? D(0)).gte(q));
}

export function build(s: GameState, id: string): boolean {
  const def = buildingById.get(id);
  if (!def || !canBuild(s, def)) return false;
  const level = s.buildings[id] ?? 0;
  const cost = buildingCost(def, level);
  s.gold = s.gold.sub(cost.gold);
  for (const [item, q] of Object.entries(cost.items)) s.inventory[item] = s.inventory[item].sub(q);
  s.buildings[id] = level + 1;
  s.pins = s.pins.filter((p) => p.kind !== "building" || p.id !== id);
  events.push({ type: "built", building: id, level: level + 1 });
  return true;
}

// ---------- time ----------

/**
 * Auto picks are re-checked every tick, and a few rules (building plans, topping up a crafter)
 * flip back and forth around a threshold. Hold each pick for a while so the camp doesn't flicker.
 */
function holdAuto(s: GameState, dt: number, plan: Map<string, PlanEntry>): void {
  for (const sk of skills) {
    if (s.selection[sk.id] !== "auto") {
      delete s.autoHold[sk.id];
      continue;
    }
    const cur = sk.kind === "gathering" ? currentNode(s, sk.id, plan)?.id : sk.kind === "production" ? currentRecipe(s, sk.id, plan)?.id : undefined;
    const h = s.autoHold[sk.id];
    if (!cur) delete s.autoHold[sk.id];
    else if (!h || h.id !== cur) s.autoHold[sk.id] = { id: cur, left: config.autoHoldSeconds };
    else h.left = Math.max(0, h.left - dt);
  }
}

/**
 * Advance the world by `dt` seconds. Pure function of state + dt (no randomness, no clock),
 * so live ticks and offline catch-up give the same result.
 */
export function advance(s: GameState, dt: number): void {
  if (!(dt > 0)) return;
  let m = computeMods(s);
  const factor = config.autoActionXpFactor;
  const plan = buildPlan(s);
  holdAuto(s, dt, plan);

  for (const sk of skills) {
    if (sk.kind !== "gathering" || !skillUnlocked(s, sk.id)) continue;
    if (sk.station.kind === "field") {
      tickFarm(s, m, dt, currentNode(s, sk.id, plan), factor, (i, q) => addItem(s, i, q), (xp) => addXp(s, sk.id, xp));
      continue;
    }
    const rate = autoRate(m, sk.id);
    if (rate <= 0) continue;
    const node = currentNode(s, sk.id, plan);
    if (!node) continue;
    const actions = rate * dt;
    const got = D(actions * yieldMult(m, sk.id) * (node.yield ?? 1));
    addItem(s, node.item, got);
    if (node.byproduct) addItem(s, node.byproduct.item, got.mul(node.byproduct.qty));
    addXp(s, sk.id, actions * node.xp * xpMult(m, sk.id) * factor);
  }
  m = computeMods(s);

  for (const sk of skills) {
    if (sk.kind !== "production" || !skillUnlocked(s, sk.id)) continue;
    const rate = autoRate(m, sk.id) * globalMult(m);
    if (rate <= 0) continue;
    const r = currentRecipe(s, sk.id, plan);
    if (!r) continue;
    const n = Decimal.min(D(rate * dt), craftRoom(s, r, plan));
    if (n.lte(0)) continue;
    craft(s, r, n, xpMult(m, sk.id) * craftXpBoost(m), factor);
    const made = crafted.get(s) ?? {};
    made[sk.id] = (made[sk.id] ?? 0) + 1;
    crafted.set(s, made);
  }
  m = computeMods(s);

  advanceCombat(s, dt, m);
  tickHunts(s, dt, m);
  tickTrial(s, dt);
  tickOrders(s, dt);
  tickCommissions(s, dt);
  discoverWorks(s);
  tickPins(s);
  tickBuffs(s, dt);
  tickExpeditions(s, dt);

  if (m.flags.has("noAutoSell")) return;
  // auto-sell never sells the tool or gear you're actually using
  const keep = itemsInUse(s);
  const needs = orderNeeds(s);
  for (const extra of [commissionNeeds(s), workNeeds(s)]) for (const [k, v] of extra) needs.set(k, (needs.get(k) ?? 0) + v);
  const mats = craftingMaterials(s);
  for (const [id, on] of Object.entries(s.autoSell)) {
    if (!on) continue;
    const have = s.inventory[id];
    if (!have) continue;
    // never sell what one of your own recipes is waiting on
    if (mats.has(id)) continue;
    // ...or what a pending building or a visitor's order needs
    const reserve = Math.max(keep.has(id) ? 1 : 0, plan.get(id)?.qty ?? 0, needs.get(id) ?? 0);
    if (have.gt(reserve)) sellItem(s, id, true, m, reserve > 0 ? have.sub(reserve) : undefined);
  }
}

/** Run a long stretch in chunks so level-ups and unlocks kick in along the way. */
export function advanceBulk(s: GameState, seconds: number): void {
  if (!(seconds > 0)) return;
  const chunk = Math.min(20, Math.max(0.1, seconds / 1500));
  let left = seconds;
  while (left > 1e-9) {
    const dt = Math.min(chunk, left);
    advance(s, dt);
    left -= dt;
  }
}
