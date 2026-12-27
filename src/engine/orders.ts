// Visitors' orders: someone wants a batch of something the camp makes and pays well over the
// market price for it. Up to MAX_OPEN at a time; a new one turns up every so often.
import type { Decimal } from "./num";
import { itemById, recipeFor } from "./content";
import type { RecipeDef } from "./content";
import type { GameState } from "./state";
import { hashInt } from "./rng";
import { computeMods, craftXpBoost, xpMult } from "./modifiers";
import type { Mods } from "./modifiers";
import { makeRate } from "./income";
import { addGold, addXp, events, itemPrice, skillUnlocked, unlockedRecipes } from "./sim";

export interface Order {
  id: number;
  who: string;
  /** what it's for, one short line */
  why: string;
  item: string;
  qty: number;
  /** seconds of game time left before they give up and leave */
  left: number;
}

export interface OrdersState {
  open: Order[];
  nextId: number;
  /** seconds until the next visitor, while there's room on the board */
  refill: number;
  done: number;
}

export const ORDERS = {
  maxOpen: 3,
  /** the most a save will hold for one order */
  maxQty: 1e15,
  /** seconds between visitors */
  every: 150,
  /** how long an order stays up */
  lasts: 45 * 60,
  /** reward = market price × this */
  priceMult: 3,
  /** XP = what the crafts in it pay by hand × this */
  xpMult: 0.5,
  /** each order asks for about this many seconds of the camp's helpers making it, ingredients and all */
  workSeconds: 120,
  /** asked for from the newest few things each skill can make; older ones pay next to nothing */
  newest: 4,
  /** at most this long until the next visitor once one is served or turned away */
  next: 120,
};

const WHO = [
  "Marra the miller", "Old Tobin", "Sister Wen", "Captain Ilse", "Pell the tinker", "Rowan of the ridge",
  "Hesk the ferryman", "Juniper", "Bram the carter", "Odile", "Fenwick", "Ysolde", "Granny Aldous", "The Reeve",
];

const WHY: Record<string, string[]> = {
  planks: ["for a new roof before the rains", "to mend the mill wheel", "for a footbridge over the brook", "for the barn they're raising"],
  goods: ["for the market at Hollowmere", "as a wedding gift", "to furnish the new inn", "for the harvest fair"],
  bars: ["for the smithy down the valley", "to shoe the post horses", "for a bell for the chapel", "for the miners' new rails"],
};

export function newOrders(): OrdersState {
  return { open: [], nextId: 1, refill: 20, done: 0 };
}

interface Ask {
  r: RecipeDef;
  /** how many a second the helpers can make; 0 if nobody's hired somewhere along the line */
  rate: number;
}

/** Things worth asking for: made goods the camp can make right now (not tools, gear or food). */
function candidates(s: GameState, m: Mods): Ask[] {
  const out: Ask[] = [];
  for (const sk of ["joinery", "smithing"]) {
    if (!skillUnlocked(s, sk)) continue;
    const made = unlockedRecipes(s, sk).filter((r) => {
      const cat = itemById.get(r.output.item)?.category;
      return cat === "planks" || cat === "goods" || cat === "bars";
    });
    for (const r of made.slice(-ORDERS.newest)) out.push({ r, rate: makeRate(s, m, r) });
  }
  // once helpers can make some of it, nobody asks for what they can't
  const steady = out.filter((x) => x.rate > 0);
  return steady.length ? steady : out;
}

function roll(s: GameState, salt: number): number {
  return hashInt((s.orders.nextId * 7919 + salt * 104729 + s.createdAt) >>> 0) / 4294967296;
}

function makeOrder(s: GameState): Order | null {
  const list = candidates(s, computeMods(s));
  if (!list.length) return null;
  const taken = new Set(s.orders.open.map((o) => o.item));
  // lean toward the newest things the camp can make
  const fresh = list.filter(({ r }) => !taken.has(r.output.item));
  const pool = fresh.length ? fresh : list;
  const k = Math.floor(Math.pow(roll(s, 1), 0.6) * pool.length);
  const { r, rate } = [...pool].sort((a, b) => a.r.level - b.r.level)[Math.min(pool.length - 1, k)];
  const item = itemById.get(r.output.item)!;
  // as much as the helpers can make in a minute or two, so orders grow with the camp; with no
  // helpers, cheap things by the stack and dear things a few at a time
  const byHand = item.category === "goods" ? 2 + roll(s, 2) * 6 : 8 + roll(s, 2) * 22;
  const base = rate > 0 ? rate * ORDERS.workSeconds * (0.7 + roll(s, 2) * 0.6) : byHand;
  const qty = Math.min(ORDERS.maxQty, Math.max(1, Math.round(base)));
  const whys = WHY[item.category] ?? WHY.goods;
  const o: Order = {
    id: s.orders.nextId,
    who: WHO[Math.floor(roll(s, 3) * WHO.length)],
    why: whys[Math.floor(roll(s, 4) * whys.length)],
    item: item.id,
    qty,
    left: ORDERS.lasts,
  };
  s.orders.nextId++;
  return o;
}

/** Visitors arrive and lose patience in game time, so offline counts too. */
export function tickOrders(s: GameState, dt: number): void {
  const o = s.orders;
  for (const ord of o.open) ord.left -= dt;
  const before = o.open.length;
  o.open = o.open.filter((x) => x.left > 0);
  if (o.open.length < before) events.push({ type: "orderLeft", count: before - o.open.length });
  if (o.open.length >= ORDERS.maxOpen) return;
  o.refill -= dt;
  while (o.refill <= 0 && o.open.length < ORDERS.maxOpen) {
    const next = makeOrder(s);
    o.refill += ORDERS.every;
    if (!next) break;
    o.open.push(next);
    events.push({ type: "order", id: next.id });
  }
  if (o.open.length >= ORDERS.maxOpen) o.refill = Math.max(o.refill, 0);
}

export function orderReward(s: GameState, ord: Order): { gold: Decimal; xp: number; skill: string | null } {
  const m = computeMods(s);
  const gold = itemPrice(s, m, ord.item).mul(ord.qty * ORDERS.priceMult);
  const r = recipeFor.get(ord.item);
  const xp = r ? (r.xp * ord.qty * ORDERS.xpMult * xpMult(m, r.skill) * craftXpBoost(m)) / r.output.qty : 0;
  return { gold, xp, skill: r?.skill ?? null };
}

export function canDeliver(s: GameState, ord: Order): boolean {
  return !!s.inventory[ord.item]?.gte(ord.qty);
}

export function deliverOrder(s: GameState, id: number): boolean {
  const ord = s.orders.open.find((o) => o.id === id);
  if (!ord || !canDeliver(s, ord)) return false;
  const { gold, xp, skill } = orderReward(s, ord);
  s.inventory[ord.item] = s.inventory[ord.item].sub(ord.qty);
  addGold(s, gold);
  if (skill && xp > 0) addXp(s, skill, xp);
  s.orders.open = s.orders.open.filter((o) => o.id !== id);
  s.orders.done++;
  // someone else soon takes their place
  s.orders.refill = Math.min(s.orders.refill, ORDERS.next);
  events.push({ type: "delivered", who: ord.who, gold });
  return true;
}

/** Turn a visitor away; the next one comes as soon as if they'd been served, no sooner. */
export function declineOrder(s: GameState, id: number): void {
  s.orders.open = s.orders.open.filter((o) => o.id !== id);
  s.orders.refill = Math.min(s.orders.refill, ORDERS.next);
}

/** How much of each item the open orders are waiting on. */
export function orderNeeds(s: GameState): Map<string, number> {
  const need = new Map<string, number>();
  for (const o of s.orders.open) need.set(o.item, (need.get(o.item) ?? 0) + o.qty);
  return need;
}

export const deliverable = (s: GameState) => s.orders.open.filter((o) => canDeliver(s, o)).length;

