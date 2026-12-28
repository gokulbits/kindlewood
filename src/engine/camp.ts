// Little things that happen round the camp while you're watching: a tree comes down, a big fish
// shows in the pond, ore glints in the rocks at night, a trader's cart pulls in. Each lasts a
// short while and pays out when tapped. They only happen in active play, never offline.
import { D } from "./num";
import type { Decimal } from "./num";
import { itemById, recipeFor, skillById } from "./content";
import type { NodeDef } from "./content";
import type { GameState } from "./state";
import { autoRate, clickPower, computeMods, globalMult, xpMult, yieldMult } from "./modifiers";
import type { Mods } from "./modifiers";
import { addGold, addXp, buildPlan, currentNode, events, itemPrice, skillUnlocked, unlockedNodes } from "./sim";
import { isNight } from "./daytime";

export type CampEventKind = "fallenTree" | "bigFish" | "oreGlint" | "trader";

export const CAMP_EVENTS = {
  /** seconds an event waits to be tapped */
  lasts: 40,
  /** seconds of active play between events */
  minGap: 180,
  maxGap: 420,
  /** watched play before the first event */
  first: 90,
  /** the cart comes this far apart at the closest */
  traderGap: 900,
  /** ...and no sooner than this after the page opens, so reloading doesn't bring it round */
  traderFirst: 450,
  /** a windfall is worth this many taps on the station plus this many seconds of helpers */
  taps: 30,
  helperSeconds: 60,
  /** the trader pays this times market price */
  traderMult: 3,
  /** ...for at least this many of an item, or this many taps' worth plus the same helper time if that's more */
  traderQty: 25,
  traderTaps: 10,
};

const SKILL: Record<Exclude<CampEventKind, "trader">, string> = { fallenTree: "forestry", bigFish: "fishing", oreGlint: "mining" };

/** Which events could happen right now. */
export function possibleEvents(s: GameState, hour: number): CampEventKind[] {
  const out: CampEventKind[] = [];
  if (skillUnlocked(s, "forestry")) out.push("fallenTree");
  if (skillUnlocked(s, "fishing")) out.push("bigFish");
  // ore only catches the light after dark, by lantern and starlight
  if (skillUnlocked(s, "mining") && isNight(hour)) out.push("oreGlint");
  if (traderOffer(s)) out.push("trader");
  return out;
}

/** Seconds of watched play until the next event, and until the trader may come again. Not saved. */
export interface EventClock {
  next: number;
  trader: number;
}

export const newEventClock = (): EventClock => ({ next: CAMP_EVENTS.first, trader: CAMP_EVENTS.traderFirst });

/**
 * Move the clock on and say what turns up, if anything. A trader drawn too soon leaves the turn empty
 * rather than handing it to a windfall. `random` is passed in, so the engine stays deterministic.
 */
export function tickEventClock(c: EventClock, dt: number, possible: () => CampEventKind[], random: () => number): CampEventKind | null {
  c.next -= dt;
  c.trader -= dt;
  if (c.next > 0) return null;
  c.next = CAMP_EVENTS.minGap + random() * (CAMP_EVENTS.maxGap - CAMP_EVENTS.minGap);
  const kinds = possible();
  if (!kinds.length) return null;
  const kind = kinds[Math.floor(random() * kinds.length)];
  if (kind !== "trader") return kind;
  if (c.trader > 0) {
    // wait out the cart's stay as well, or the windfalls would come round a little sooner
    c.next += CAMP_EVENTS.lasts;
    return null;
  }
  c.trader = CAMP_EVENTS.traderGap;
  return kind;
}

/**
 * What a windfall is made of: the player's own pick, or on auto the dearest thing the station can work.
 * Auto may be topping up on pine for a building just then, and a fallen pine is worth next to nothing.
 */
export function windfallNode(s: GameState, kind: Exclude<CampEventKind, "trader">): NodeDef | undefined {
  const skill = SKILL[kind];
  if (s.selection[skill] !== "auto") return currentNode(s, skill);
  const value = (n: NodeDef) => itemById.get(n.item)?.value ?? 0;
  let best: NodeDef | undefined;
  for (const n of unlockedNodes(s, skillById.get(skill)!)) if (!best || value(n) > value(best)) best = n;
  return best;
}

/** What a windfall from a gathering station is worth. */
export function windfall(s: GameState, kind: Exclude<CampEventKind, "trader">): { item: string; qty: Decimal; xp: number } | null {
  const skill = SKILL[kind];
  if (!skillUnlocked(s, skill)) return null;
  const node = windfallNode(s, kind);
  if (!node) return null;
  const m = computeMods(s);
  const per = yieldMult(m, skill);
  const qty = D(per * (clickPower(m, skill) * CAMP_EVENTS.taps + autoRate(m, skill) * CAMP_EVENTS.helperSeconds));
  // the night glint is a seam: twice the ore
  return { item: node.item, qty: kind === "oreGlint" ? qty.mul(2) : qty, xp: node.xp * xpMult(m, skill) * CAMP_EVENTS.taps * 0.5 };
}

export function claimWindfall(s: GameState, kind: Exclude<CampEventKind, "trader">): { item: string; qty: Decimal } | null {
  const w = windfall(s, kind);
  if (!w) return null;
  s.inventory[w.item] = (s.inventory[w.item] ?? D(0)).add(w.qty);
  const node = windfallNode(s, kind);
  if (node?.byproduct) s.inventory[node.byproduct.item] = (s.inventory[node.byproduct.item] ?? D(0)).add(w.qty.mul(node.byproduct.qty));
  addXp(s, SKILL[kind], w.xp);
  return { item: w.item, qty: w.qty };
}

/** The most of an item the trader has room for: it grows with the camp, or a day in they'd pay pocket change. */
function traderRoom(m: Mods, item: string): number {
  const r = recipeFor.get(item);
  if (!r) return CAMP_EVENTS.traderQty;
  const crafts = clickPower(m, r.skill) * CAMP_EVENTS.traderTaps + autoRate(m, r.skill) * CAMP_EVENTS.helperSeconds;
  return Math.max(CAMP_EVENTS.traderQty, crafts * globalMult(m) * r.output.qty);
}

/** The trader wants the most valuable made thing you've got a fair stack of and nobody's waiting on. */
export function traderOffer(s: GameState): { item: string; qty: Decimal; gold: Decimal } | null {
  const m = computeMods(s);
  const plan = buildPlan(s);
  let best: { item: string; qty: Decimal; value: Decimal } | null = null;
  for (const [id, have] of Object.entries(s.inventory)) {
    const def = itemById.get(id);
    if (!def || def.kind !== "product" || def.category === "tools" || def.category === "gear") continue;
    const spare = have.sub(plan.get(id)?.qty ?? 0);
    if (spare.lt(3)) continue;
    const qty = Decimal_min(spare, D(traderRoom(m, id))).floor();
    const value = itemPrice(s, m, id).mul(qty);
    if (!best || value.gt(best.value)) best = { item: id, qty, value };
  }
  return best ? { item: best.item, qty: best.qty, gold: best.value.mul(CAMP_EVENTS.traderMult) } : null;
}

export function acceptTrader(s: GameState): Decimal | null {
  const o = traderOffer(s);
  if (!o) return null;
  s.inventory[o.item] = s.inventory[o.item].sub(o.qty);
  addGold(s, o.gold);
  events.push({ type: "sold", item: o.item, qty: o.qty, gold: o.gold, auto: false, from: "trader" });
  return o.gold;
}

function Decimal_min(a: Decimal, b: Decimal): Decimal {
  return a.lt(b) ? a : b;
}
