// Pinned goals: up to three things the player wants next (a tool or some gear, a building, a great
// work). Skills left on Best or Auto gather and make what a pin needs before anything else, all the
// way down the chain, and pinHoldup says what's keeping it waiting. Pins add no output, only aim.
import type { Decimal } from "./num";
import { fmtInt, fmtTime } from "./num";
import { FUEL, buildingById, handmadeZoneCount, itemById, recipeFor, skillById, skills, zoneAt } from "./content";
import type { NodeDef, SkillDef } from "./content";
import type { GameState } from "./state";
import { autoRate, computeMods, globalMult } from "./modifiers";
import type { Mods } from "./modifiers";
import { gatherRate } from "./income";
import { buildingCost, buildingMaxed, canBuild, events, fuelOnHand, skillUnlocked, unlockedNodes, unlockedRecipes } from "./sim";
import { canRaise, workById, workDone, workGold, workLoad, workRemaining, workStage } from "./works";

export const MAX_PINS = 3;

export interface Pin {
  kind: "item" | "building" | "work";
  id: string;
}

const same = (a: Pin, b: Pin) => a.kind === b.kind && a.id === b.id;
export const isPinned = (s: GameState, p: Pin) => s.pins.some((x) => same(x, p));

export function pinName(p: Pin): string {
  return (p.kind === "item" ? itemById.get(p.id)?.name : p.kind === "building" ? buildingById.get(p.id)?.name : workById.get(p.id)?.name) ?? p.id;
}

/** Why this can't be pinned, or null. Items are the ones you make once and keep: tools, weapons, armour. */
export function pinLocked(s: GameState, p: Pin): string | null {
  if (p.kind === "item") {
    const cat = itemById.get(p.id)?.category;
    if (!recipeFor.has(p.id) || (cat !== "tools" && cat !== "gear")) return "Only tools and gear can be pinned.";
    return s.inventory[p.id]?.gte(1) ? "You have one already." : null;
  }
  if (p.kind === "building") {
    const b = buildingById.get(p.id);
    return !b ? "No such building." : buildingMaxed(s, b) ? "Fully upgraded." : null;
  }
  const w = workById.get(p.id);
  return !w || !s.works[p.id] ? "Not open yet." : workDone(w, s.works[p.id]) ? "Already finished." : null;
}

/** Pin it, or take the pin off. Returns why it couldn't, or null. */
export function togglePin(s: GameState, p: Pin): string | null {
  if (isPinned(s, p)) s.pins = s.pins.filter((x) => !same(x, p));
  else {
    const why = pinLocked(s, p) ?? (s.pins.length >= MAX_PINS ? `You can pin ${MAX_PINS} goals at a time. Take one off first.` : null);
    if (why) return why;
    s.pins.push({ kind: p.kind, id: p.id });
  }
  // helpers turn to it now, not when their current pick runs out
  s.autoHold = {};
  return null;
}

/** Goods a pin still asks for, before counting what's in stock. */
export function pinItems(s: GameState, p: Pin, m?: Mods): Map<string, number> {
  if (p.kind === "item") return new Map([[p.id, 1]]);
  if (p.kind === "building") {
    const b = buildingById.get(p.id);
    return new Map(b && !buildingMaxed(s, b) ? Object.entries(buildingCost(b, s.buildings[p.id] ?? 0).items) : []);
  }
  const w = workById.get(p.id);
  const at = s.works[p.id];
  if (!w || !at) return new Map();
  const mods = m ?? computeMods(s);
  return new Map([...workRemaining(w, at)].map(([id, loads]) => [id, loads * workLoad(mods, id)]));
}

const nodeFor = (s: GameState, item: string): { sk: SkillDef; node: NodeDef | undefined; level: number } | null => {
  for (const sk of skills) {
    const any = sk.nodes?.find((n) => n.item === item);
    const open = unlockedNodes(s, sk).find((n) => n.item === item);
    if (any || open) return { sk, node: open, level: any?.level ?? open!.level };
  }
  return null;
};

/**
 * Whether the camp can work toward an item at today's levels. After a rekindle a great work asks for
 * bars nobody can smelt yet; planning for those would tie up ore the smith needs to learn on.
 */
export function withinReach(s: GameState, item: string, depth = 0): boolean {
  if (item === FUEL || itemById.get(item)?.category === "rare") return true;
  const r = recipeFor.get(item);
  if (!r) {
    const g = nodeFor(s, item);
    return !!g?.node && skillUnlocked(s, g.sk.id);
  }
  if (depth > 4 || !skillUnlocked(s, r.skill) || !unlockedRecipes(s, r.skill).some((x) => x.id === r.id)) return false;
  return Object.keys(r.inputs).every((k) => s.inventory[k]?.gte(r.inputs[k]) || withinReach(s, k, depth + 1));
}

/** Take off item pins that have been made, and anything that can't be pinned any more. */
export function tickPins(s: GameState): void {
  if (!s.pins.length) return;
  for (const p of s.pins) if (p.kind === "item" && s.inventory[p.id]?.gte(1)) events.push({ type: "pinDone", item: p.id });
  if (s.pins.some((p) => pinLocked(s, p))) s.pins = s.pins.filter((p) => !pinLocked(s, p));
}

// ---------- what's holding it up ----------

interface Snag {
  text: string;
  /** seconds at the helpers' pace; Infinity if waiting alone won't do it */
  secs: number;
  skill?: string;
}

const lower = (sk: SkillDef) => `${sk.workerName.toLowerCase()}s`;

/** The slowest thing between the camp and `short` more of an item, following the chain down. */
function snagFor(s: GameState, m: Mods, item: string, short: number, depth = 0): Snag {
  const name = itemById.get(item)?.name ?? item;
  const n = fmtInt(Math.ceil(short), s.settings.notation);
  const stuck = (text: string, skill?: string): Snag => ({ text, secs: Infinity, skill });
  if (itemById.get(item)?.category === "rare") {
    for (let i = 0; i <= handmadeZoneCount; i++) {
      const z = zoneAt(i);
      if (z?.drops.some((d) => d.item === item)) return stuck(`Needs ${n} ${name}. Your fighter finds it in ${i < handmadeZoneCount ? z.name : "the Deepwild"}.`, "combat");
    }
    return stuck(`Needs ${n} ${name}, from combat.`, "combat");
  }
  const r = recipeFor.get(item);
  const g = r ? null : nodeFor(s, item);
  const sk = r ? skillById.get(r.skill) : g?.sk;
  if (!sk) return stuck(`Needs ${n} ${name}.`);
  if (!skillUnlocked(s, sk.id)) return stuck(`Needs ${name}. Build the ${buildingById.get(sk.requires!.building)?.name} to open ${sk.name}.`);
  const level = r?.level ?? g!.level;
  const lvl = s.skills[sk.id]?.level ?? 1;
  if (lvl < level) return stuck(`Needs ${sk.name} ${level} for ${name}. You're at ${lvl}.`, sk.id);
  const sel = s.selection[sk.id];
  if (sel && sel !== "auto" && sel !== (r?.id ?? g!.node?.id)) {
    const on = r ? itemById.get(unlockedRecipes(s, sk.id).find((x) => x.id === sel)?.output.item ?? "")?.name : unlockedNodes(s, sk).find((x) => x.id === sel)?.name;
    return stuck(`${sk.name} is set to ${on ?? "something else"}. Put it on ${r ? "Auto" : "Best"} to get ${name}.`, sk.id);
  }
  const rate = r ? autoRate(m, sk.id) * globalMult(m) * r.output.qty : gatherRate(s, m, item);
  if (rate <= 0) return stuck(`Needs ${n} ${name}. With no ${lower(sk)} hired, that's down to your tapping.`, sk.id);
  const own: Snag = { text: `Slowest part: ${n} ${name}, about ${fmtTime(short / rate)} with the ${lower(sk)} you have.`, secs: short / rate, skill: sk.id };
  if (!r || depth > 4) return own;
  let worst = own;
  const crafts = Math.ceil(short / r.output.qty - 1e-9);
  for (const [k, q] of Object.entries(r.inputs)) {
    if (k === FUEL) {
      if (fuelOnHand(s).lt(q)) worst = later(worst, stuck(`${sk.name} is out of fuel. Logs and coal both burn.`, sk.id));
      continue;
    }
    const miss = crafts * q - (s.inventory[k]?.toNumber() ?? 0);
    if (miss > 0) worst = later(worst, snagFor(s, m, k, miss, depth + 1));
  }
  return worst;
}
const later = (a: Snag, b: Snag) => (b.secs > a.secs ? b : a);

export interface PinView {
  /** goods, gold and trophies in hand, 0 to 1 */
  share: number;
  parts: { item: string; have: number; need: number }[];
  gold: { have: Decimal; need: Decimal } | null;
  trophies: { have: number; need: number } | null;
  /** everything's here: build it, or hand it over */
  ready: boolean;
  /** what it's waiting for, in plain words */
  holdup: string;
  /** the skill to look at about it */
  skill?: string;
}

export function pinView(s: GameState, p: Pin): PinView {
  const m = computeMods(s);
  const inHand = (id: string) => Math.floor((s.inventory[id]?.toNumber() ?? 0) + 1e-9);
  let parts: PinView["parts"];
  let gold: PinView["gold"] = null;
  let trophies: PinView["trophies"] = null;
  if (p.kind === "item") parts = Object.entries(recipeFor.get(p.id)?.inputs ?? {}).filter(([k]) => k !== FUEL).map(([item, need]) => ({ item, have: Math.min(need, inHand(item)), need }));
  else if (p.kind === "building") {
    parts = [...pinItems(s, p)].map(([item, need]) => ({ item, have: Math.min(need, inHand(item)), need }));
    gold = { have: s.gold, need: buildingCost(buildingById.get(p.id)!, s.buildings[p.id] ?? 0).gold };
  } else {
    const w = workById.get(p.id)!;
    const at = s.works[p.id];
    const st = workStage(w, at);
    parts = Object.entries(st?.items ?? {}).map(([item, loads]) => {
      const load = workLoad(m, item);
      const need = loads * load;
      return { item, have: Math.min(need, (at.given[item] ?? 0) * load + inHand(item)), need };
    });
    if (st) {
      gold = { have: s.gold, need: workGold(m, st) };
      trophies = { have: s.hunts.trophies, need: st.trophies };
    }
  }
  const shares = parts.map((x) => x.have / x.need);
  if (gold) shares.push(gold.need.gt(0) ? Math.min(1, gold.have.div(gold.need).toNumber()) : 1);
  if (trophies) shares.push(Math.min(1, trophies.have / trophies.need));
  const share = shares.length ? shares.reduce((a, b) => a + b, 0) / shares.length : 1;

  let worst: Snag | null = null;
  if (p.kind === "item") worst = snagFor(s, m, p.id, 1);
  else for (const x of parts) if (x.have < x.need) worst = worst ? later(worst, snagFor(s, m, x.item, x.need - x.have)) : snagFor(s, m, x.item, x.need - x.have);
  if (!worst && gold && gold.have.lt(gold.need)) worst = { text: "The goods are ready. Now it needs the gold.", secs: 0 };
  if (!worst && trophies && trophies.have < trophies.need) {
    const n = trophies.need - trophies.have;
    worst = { text: `Needs ${n} more elite troph${n === 1 ? "y" : "ies"} from the hunt.`, secs: 0, skill: "combat" };
  }
  const ready = p.kind !== "item" && !worst;
  return { share, parts, gold, trophies, ready, holdup: worst?.text ?? (p.kind === "work" ? "Everything's here. Hand it over and raise it." : "Everything's here. Ready to build."), skill: worst?.skill };
}

/** A pinned building or great work that can go up right now. */
export const pinReady = (s: GameState): Pin | undefined =>
  s.pins.find((p) => (p.kind === "building" ? canBuild(s, buildingById.get(p.id)!) : p.kind === "work" && !canRaise(s, p.id)));
