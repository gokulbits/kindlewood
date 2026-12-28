// Expeditions: send a crew out to a far place for an hour or more. They come back with that
// place's materials, some gold and maybe a relic. Trips run on game time, so offline counts,
// and the haul waits at the trailhead until the player collects it.
import { itemById } from "./content";
import { D, Decimal } from "./num";
import type { Mods } from "./modifiers";
import { computeMods, globalMult } from "./modifiers";
import { campIncome } from "./income";
import { addRelic, rollRelic } from "./relics";
import { hashInt } from "./rng";
import type { GameState } from "./state";
import { addGold, addItem, events, itemPrice, skillUnlocked } from "./sim";

export interface ExpeditionDef {
  id: string;
  name: string;
  desc: string;
  /** furthest zone index the fighter must have opened */
  needZone: number;
  /** per hour away, before bonuses */
  loot: { item: string; qty: number }[];
  /** gold per hour away: this many minutes of what the camp's helpers earn */
  minutes: number;
  /** ...but at least this much, for a camp that's only just starting */
  gold: number;
  /** relics found per hour, on average */
  relic: number;
}

export const EXPEDITIONS: ExpeditionDef[] = [
  { id: "old_road", name: "The Old Road", desc: "An easy walk to the empty waystation. Timber and ore lie about for the taking.", needZone: 0,
    loot: [{ item: "oak_log", qty: 40 }, { item: "iron_ore", qty: 30 }, { item: "potato", qty: 25 }], gold: 400, minutes: 1.5, relic: 0.04 },
  { id: "barrow_fens", name: "Barrow Fens", desc: "Misty marsh past the barrows. Bones, reeds and fat fish.", needZone: 1,
    loot: [{ item: "barrow_bone", qty: 1.5 }, { item: "maple_log", qty: 35 }, { item: "salmon", qty: 30 }, { item: "lavender", qty: 15 }], gold: 600, minutes: 1.8, relic: 0.07 },
  { id: "cinder_pass", name: "Cinder Pass", desc: "A hot climb through old lava. Embers and silver seams.", needZone: 2,
    loot: [{ item: "ember_core", qty: 1.5 }, { item: "silver_ore", qty: 35 }, { item: "emberpepper", qty: 6 }, { item: "emberroot", qty: 6 }], gold: 900, minutes: 2.1, relic: 0.1 },
  { id: "frost_reach", name: "Frost Reach", desc: "Ice fields beyond the pass. Bitter cold, rich pickings.", needZone: 3,
    loot: [{ item: "frost_shard", qty: 1.5 }, { item: "frostpine_log", qty: 12 }, { item: "cobalt_ore", qty: 25 }, { item: "frostcap", qty: 6 }], gold: 1300, minutes: 2.4, relic: 0.12 },
  { id: "fallen_star", name: "The Fallen Star", desc: "Where the star came down. The ground still glitters.", needZone: 4,
    loot: [{ item: "star_dust", qty: 1.5 }, { item: "starwood_log", qty: 8 }, { item: "glimmer_ore", qty: 15 }, { item: "starbloom", qty: 4 }], gold: 1800, minutes: 2.7, relic: 0.15 },
  { id: "hollow_deep", name: "The Hollow Deep", desc: "Down under the spire, where few come back from.", needZone: 5,
    loot: [{ item: "hollow_heart", qty: 1.5 }, { item: "heartwood_log", qty: 4 }, { item: "aether_ore", qty: 4 }, { item: "heartvine", qty: 3 }], gold: 2500, minutes: 3, relic: 0.2 },
];
export const expeditionById = new Map(EXPEDITIONS.map((e) => [e.id, e]));

/** trip lengths in hours, and what each pays as a multiple of one hour (longer is a little better) */
export const TRIPS = [
  { hours: 1, mult: 1 },
  { hours: 4, mult: 4.4 },
  { hours: 12, mult: 14 },
];

export interface Trip {
  dest: string;
  hours: number;
  /** seconds until they're back; 0 = waiting to be collected */
  left: number;
  /** a number to seed the haul with, so offline gives the same loot */
  seed: number;
}

export interface ExpeditionState {
  trips: Trip[];
  sent: number;
}

export const newExpeditions = (): ExpeditionState => ({ trips: [], sent: 0 });

export const expeditionsOpen = (s: GameState) => skillUnlocked(s, "combat");
export const crewSlots = (m: Mods) => 1 + Math.floor(m.get("expeditionSlots"));
export const destOpen = (s: GameState, d: ExpeditionDef) => s.stats.bestZone >= d.needZone;

export function sendExpedition(s: GameState, dest: string, hours: number): string | null {
  const d = expeditionById.get(dest);
  if (!d) return "Unknown place.";
  if (!expeditionsOpen(s)) return "Build the Training Yard first.";
  if (!destOpen(s, d)) return "Your fighter hasn't reached that far yet.";
  if (!TRIPS.some((t) => t.hours === hours)) return "Pick a trip length.";
  if (s.expeditions.trips.length >= crewSlots(computeMods(s))) return "Every crew is already out.";
  s.expeditions.sent++;
  s.expeditions.trips.push({ dest, hours, left: hours * 3600, seed: hashInt(s.expeditions.sent * 7919 + s.createdAt) });
  return null;
}

export function tickExpeditions(s: GameState, dt: number): void {
  for (const t of s.expeditions.trips) {
    if (t.left <= 0) continue;
    t.left = Math.max(0, t.left - dt);
    if (t.left === 0) events.push({ type: "expedition", dest: t.dest });
  }
}

export interface Haul {
  gold: Decimal;
  items: Record<string, Decimal>;
  relics: number;
}

/** Gold an hour away brings in, before the bonus for longer trips. */
export const tripGold = (d: ExpeditionDef, m: Mods, income: number) => Math.max(d.gold * Math.sqrt(globalMult(m)), income * 60 * d.minutes);

/** The goods can be worth up to this many times the gold, or far-off spoils would buy a new glade its first day. */
const GOODS_CAP = 2;

/** What a trip brings back. The luck comes from its seed; the worth, from how the camp is doing when it's collected. */
export function haulOf(s: GameState, t: Trip, m = computeMods(s), income = campIncome(s)): Haul {
  const d = expeditionById.get(t.dest)!;
  const long = TRIPS.find((x) => x.hours === t.hours)?.mult ?? t.hours;
  const mult = long * Math.sqrt(globalMult(m));
  const items: Record<string, Decimal> = {};
  d.loot.forEach((l, i) => {
    // a little give either way so trips don't all look the same
    const wobble = 0.85 + ((hashInt(t.seed + i * 31) % 1000) / 1000) * 0.3;
    items[l.item] = D(Math.max(1, Math.floor(l.qty * mult * wobble)));
  });
  // a long trip can turn up more than one, or twelve short ones would find far more
  const relics = Math.floor(d.relic * t.hours + (hashInt(t.seed ^ 0x5bd1e995) % 10000) / 10000);
  const gold = tripGold(d, m, income) * long;
  let worth = 0;
  for (const [id, q] of Object.entries(items)) worth += itemPrice(s, m, id).mul(q).toNumber();
  const fit = Math.min(1, (gold * GOODS_CAP) / worth);
  if (fit < 1) for (const id of Object.keys(items)) items[id] = D(Math.max(1, Math.floor(items[id].toNumber() * fit)));
  return { gold: D(gold), items, relics };
}

export function collectExpedition(s: GameState, index: number): Haul | null {
  const t = s.expeditions.trips[index];
  if (!t || t.left > 0) return null;
  const d = expeditionById.get(t.dest)!;
  const haul = haulOf(s, t);
  addGold(s, haul.gold);
  for (const [id, q] of Object.entries(haul.items)) if (itemById.has(id)) addItem(s, id, q);
  for (let i = 0; i < haul.relics; i++) addRelic(s, rollRelic(s, d.needZone + 1), d.name);
  s.expeditions.trips.splice(index, 1);
  return haul;
}
