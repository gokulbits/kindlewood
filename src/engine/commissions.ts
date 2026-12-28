// Master commissions: once a crafting skill reaches 60, patrons send big contracts for the camp's
// best work, several items at once, with a day to deliver. They pay in seals, kept through
// rekindling and replanting, which buy master tools and decorations from the seal shop.
import { FUEL, deepNode, itemById, parseDeep, recipeFor, skillById, skills } from "./content";
import type { Effect } from "./content";
import { D } from "./num";
import type { Decimal } from "./num";
import { autoRate, computeMods, globalMult, yieldMult } from "./modifiers";
import type { Mods } from "./modifiers";
import { growSpeed, plotCount } from "./farm";
import { hashInt } from "./rng";
import type { GameState } from "./state";
import { addGold, deepTiersOpen, events, itemPrice, skillUnlocked, unlockedRecipes } from "./sim";

export const COMMISSIONS = {
  needLevel: 60,
  maxOpen: 2,
  /** seconds between new contracts while there's room */
  every: 6 * 3600,
  first: 60,
  /** a day to deliver */
  lasts: 24 * 3600,
  /** each line asks for this many seconds of the camp's helpers working the whole chain for it */
  workSeconds: 15 * 60,
  /** gold on top: market price × this */
  priceMult: 4,
  /** most of one item a line can ask for; saves don't hold more */
  maxQty: 1e15,
};

const CRAFTS = ["joinery", "smithing", "cooking", "brewing"];

const PATRONS = [
  { who: "Lady Merrow of Highcairn", why: "for her daughter's wedding hall" },
  { who: "The Guild of Lamplighters", why: "to light the river road" },
  { who: "Abbot Corwen", why: "for the abbey's winter stores" },
  { who: "Captain Ysra of the Wardens", why: "to see the garrison through the season" },
  { who: "Master Tellan, shipwright", why: "for a ship bound past the Reach" },
  { who: "The Duke's steward", why: "for the duke's midsummer feast" },
  { who: "Old Hesper of the College", why: "for the college's new library" },
  { who: "The Free Traders of Saltmarch", why: "for the spring caravans" },
];

export interface Commission {
  id: number;
  who: string;
  why: string;
  items: { item: string; qty: number }[];
  /** seconds left */
  left: number;
  seals: number;
}

export interface CommissionState {
  open: Commission[];
  nextId: number;
  refill: number;
  /** seals on hand */
  seals: number;
  done: number;
  /** seal shop: id -> level bought */
  bought: Record<string, number>;
}

export const newCommissions = (): CommissionState => ({ open: [], nextId: 1, refill: COMMISSIONS.first, seals: 0, done: 0, bought: {} });

export const commissionsOpen = (s: GameState) => CRAFTS.some((k) => skillUnlocked(s, k) && (s.skills[k]?.level ?? 1) >= COMMISSIONS.needLevel);

function roll(s: GameState, salt: number): number {
  return hashInt((s.commissions.nextId * 40503 + salt * 2654435761 + s.createdAt) >>> 0) / 4294967296;
}

/**
 * How fast the camp's helpers could turn out an item if the whole chain worked on it: the slowest
 * of the crafters and every input behind them, down to the gatherers. 0 if any link is missing,
 * like a rare drop or a node not reached yet.
 */
export function chainRate(s: GameState, m: Mods, item: string, depth = 0): number {
  if (depth > 4) return 0;
  const r = recipeFor.get(item);
  if (r) {
    if (!skillUnlocked(s, r.skill) || (s.skills[r.skill]?.level ?? 1) < r.level) return 0;
    let rate = autoRate(m, r.skill) * globalMult(m) * r.output.qty;
    for (const [inp, q] of Object.entries(r.inputs)) {
      if (inp === FUEL) continue;
      rate = Math.min(rate, (chainRate(s, m, inp, depth + 1) / q) * r.output.qty);
    }
    return rate;
  }
  const d = parseDeep(item);
  for (const sk of skills) {
    const node = d ? (d.skill === sk.id && d.tier <= deepTiersOpen(s, sk.id) ? deepNode(sk.id, d.tier) : undefined) : sk.nodes?.find((n) => n.item === item);
    if (!node) continue;
    if (!skillUnlocked(s, sk.id) || (s.skills[sk.id]?.level ?? 1) < node.level) return 0;
    if (sk.station.kind === "field") return autoRate(m, sk.id) > 0 && node.grow ? (plotCount(m) * (node.yield ?? 6) * yieldMult(m, sk.id) * growSpeed(m)) / node.grow : 0;
    return autoRate(m, sk.id) * yieldMult(m, sk.id) * (node.yield ?? 1);
  }
  return 0;
}

/** The best few recipes a skill can make and keep supplied (tools aside), with how fast. */
function makeable(s: GameState, m: Mods, skill: string) {
  return unlockedRecipes(s, skill)
    .filter((r) => itemById.get(r.output.item)?.category !== "tools")
    .map((r) => ({ r, rate: chainRate(s, m, r.output.item) }))
    .filter((x) => x.rate > 0)
    .sort((a, b) => b.r.level - a.r.level || itemById.get(b.r.output.item)!.value - itemById.get(a.r.output.item)!.value)
    .slice(0, 4);
}

/** Market gold per second from the crafting line worth the most right now, helpers only. */
export function bestCraftWorth(s: GameState, m: Mods): number {
  let best = 0;
  for (const k of CRAFTS)
    if (skillUnlocked(s, k)) for (const x of makeable(s, m, k)) best = Math.max(best, x.rate * itemPrice(s, m, x.r.output.item).toNumber());
  return best;
}

function makeCommission(s: GameState): Commission | null {
  const m = computeMods(s);
  const crafts = CRAFTS.filter((k) => skillUnlocked(s, k) && (s.skills[k]?.level ?? 1) >= 40 && makeable(s, m, k).length);
  if (!crafts.length) return null;
  const count = Math.min(crafts.length, 2 + Math.floor(roll(s, 1) * 2));
  // different skills for each line, starting somewhere random
  const start = Math.floor(roll(s, 2) * crafts.length);
  const items: Commission["items"] = [];
  for (let i = 0; i < count; i++) {
    const list = makeable(s, m, crafts[(start + i) % crafts.length]);
    const { r, rate } = list[Math.floor(roll(s, 3 + i) * list.length)];
    const qty = Math.round(Math.min(COMMISSIONS.maxQty, Math.max(10, rate * COMMISSIONS.workSeconds * (0.8 + roll(s, 9 + i) * 0.4))));
    items.push({ item: r.output.item, qty });
  }
  const p = PATRONS[Math.floor(roll(s, 20) * PATRONS.length)];
  const c: Commission = { id: s.commissions.nextId, who: p.who, why: p.why, items, left: COMMISSIONS.lasts, seals: 2 + items.length + Math.floor(roll(s, 21) * 2) };
  s.commissions.nextId++;
  return c;
}

export function tickCommissions(s: GameState, dt: number): void {
  const c = s.commissions;
  for (const x of c.open) x.left -= dt;
  const before = c.open.length;
  c.open = c.open.filter((x) => x.left > 0);
  if (c.open.length < before) events.push({ type: "commissionLapsed", count: before - c.open.length });
  if (!commissionsOpen(s) || c.open.length >= COMMISSIONS.maxOpen) return;
  c.refill -= dt;
  while (c.refill <= 0 && c.open.length < COMMISSIONS.maxOpen) {
    c.refill += COMMISSIONS.every;
    const next = makeCommission(s);
    if (!next) break;
    c.open.push(next);
    events.push({ type: "commission", who: next.who });
  }
}

export function commissionGold(s: GameState, c: Commission): Decimal {
  const m = computeMods(s);
  let g = D(0);
  for (const x of c.items) g = g.add(itemPrice(s, m, x.item).mul(x.qty * COMMISSIONS.priceMult));
  return g;
}

export const canFulfil = (s: GameState, c: Commission) => c.items.every((x) => s.inventory[x.item]?.gte(x.qty));

export function fulfil(s: GameState, id: number): boolean {
  const c = s.commissions.open.find((x) => x.id === id);
  if (!c || !canFulfil(s, c)) return false;
  const gold = commissionGold(s, c);
  for (const x of c.items) s.inventory[x.item] = s.inventory[x.item].sub(x.qty);
  addGold(s, gold);
  s.commissions.seals += c.seals;
  s.commissions.done++;
  // the next patron keeps their own pace, so a full stockroom can't farm seals
  s.commissions.open = s.commissions.open.filter((x) => x.id !== id);
  events.push({ type: "commissionDone", who: c.who, seals: c.seals, gold });
  return true;
}

export function declineCommission(s: GameState, id: number): void {
  s.commissions.open = s.commissions.open.filter((x) => x.id !== id);
  s.commissions.refill = Math.min(s.commissions.refill, 2 * 3600);
}

export function commissionNeeds(s: GameState): Map<string, number> {
  const need = new Map<string, number>();
  for (const c of s.commissions.open) for (const x of c.items) need.set(x.item, (need.get(x.item) ?? 0) + x.qty);
  return need;
}

// ---------- the seal shop ----------

export interface SealItem {
  id: string;
  name: string;
  kind: "tool" | "decor";
  desc: string;
  /** seals for each level in turn */
  cost: number[];
  /** per level */
  effects: Effect[];
}

const tool = (id: string, name: string, skill: string, desc: string, effects: Effect[]): SealItem => ({ id, name, kind: "tool", desc, cost: [6, 14, 30], effects: effects.map((e) => ({ ...e, skill })) });

export const SEAL_SHOP: SealItem[] = [
  tool("m_axe", "Master's Axe", "forestry", "A balanced axe from the guild's own forge.", [{ type: "yieldMult", add: 0.3 }]),
  tool("m_pick", "Master's Pick", "mining", "Finds the seam on the first swing.", [{ type: "yieldMult", add: 0.3 }]),
  tool("m_rod", "Master's Rod", "fishing", "Whalebone and silver line.", [{ type: "yieldMult", add: 0.3 }]),
  tool("m_hoe", "Master's Hoe", "farming", "Turns the hardest ground.", [{ type: "yieldMult", add: 0.3 }]),
  tool("m_sickle", "Master's Sickle", "herbalism", "Cuts clean so herbs keep their strength.", [{ type: "yieldMult", add: 0.3 }]),
  tool("m_plane", "Master's Plane", "joinery", "Leaves a finish like glass.", [{ type: "qualityMult", add: 0.2 }, { type: "autoRateMult", add: 0.1 }]),
  tool("m_hammer", "Master's Hammer", "smithing", "Rings true on every strike.", [{ type: "qualityMult", add: 0.2 }, { type: "autoRateMult", add: 0.1 }]),
  tool("m_pan", "Master's Pan", "cooking", "Heavy copper, perfectly even heat.", [{ type: "qualityMult", add: 0.2 }, { type: "autoRateMult", add: 0.1 }]),
  tool("m_still", "Master's Still", "brewing", "Copper coils that never boil over.", [{ type: "qualityMult", add: 0.2 }, { type: "autoRateMult", add: 0.1 }]),
  { id: "m_blade", name: "Master's Blade", kind: "tool", desc: "A duelling blade with a warden's mark.", cost: [6, 14, 30], effects: [{ type: "attackMult", add: 0.2 }] },
  { id: "lanterns", name: "Path lanterns", kind: "decor", desc: "Lanterns along every path. Visitors linger and pay more.", cost: [10], effects: [{ type: "sellMult", add: 0.1 }] },
  { id: "banners", name: "Camp banners", kind: "decor", desc: "Banners around the fire. The crews take pride in their work.", cost: [12], effects: [{ type: "xpMult", add: 0.1 }] },
  { id: "statue", name: "Founder's statue", kind: "decor", desc: "A carved figure of the camp's first keeper, by the fire.", cost: [25], effects: [{ type: "globalMult", add: 0.05 }] },
];
export const sealItemById = new Map(SEAL_SHOP.map((x) => [x.id, x]));

export const sealLevel = (s: GameState, id: string) => s.commissions.bought[id] ?? 0;

export function sealCost(s: GameState, it: SealItem): number | null {
  return it.cost[sealLevel(s, it.id)] ?? null;
}

export function buySeal(s: GameState, id: string): boolean {
  const it = sealItemById.get(id);
  if (!it) return false;
  const cost = sealCost(s, it);
  if (cost === null || s.commissions.seals < cost) return false;
  s.commissions.seals -= cost;
  s.commissions.bought[id] = sealLevel(s, id) + 1;
  return true;
}

export function sealEffects(s: GameState): { effect: Effect; times: number }[] {
  const out: { effect: Effect; times: number }[] = [];
  for (const it of SEAL_SHOP) {
    const n = sealLevel(s, it.id);
    if (n > 0) for (const e of it.effects) out.push({ effect: e, times: n });
  }
  return out;
}

/** Skill name for a seal tool, for labels. */
export const sealSkillName = (it: SealItem) => (it.effects[0]?.skill ? skillById.get(it.effects[0].skill)?.name ?? "" : "");
