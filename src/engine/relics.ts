import { rarities, relicConfig, relicKindById, relicKinds, relicStatById, relicStats, skills } from "./content";
import type { Effect, RelicStatDef, ZoneDef } from "./content";
import type { GameState, Relic, RelicStat } from "./state";
import { pick, pickWeighted, rand } from "./rng";
import { events } from "./sim";
import { perkTotal } from "./grove";

const C = relicConfig;

export const relicsRevealed = (s: GameState) => s.stats.relicsFound > 0 || s.relics.owned.length > 0;

/** Base slots, plus one per so many achievements, plus grove perks. */
export function relicSlots(s: GameState): number {
  return C.baseSlots + Math.floor(Object.keys(s.achievements).length / C.achievementsPerSlot) + perkTotal(s, "relicSlots");
}

/** How many relics the bag holds. */
export const bagSize = (s: GameState) => C.maxOwned + perkTotal(s, "relicBag");

export function relicName(r: Relic): string {
  return `${rarities[r.rarity]?.name ?? "Odd"} ${relicKindById.get(r.kind)?.name ?? r.kind}`;
}

export function statValue(r: Relic, x: RelicStat): number {
  return x.value * (1 + C.levelBonus * r.level);
}

export function relicEffects(r: Relic): Effect[] {
  const out: Effect[] = [];
  for (const x of r.stats) {
    const def = relicStatById.get(x.stat);
    if (def) out.push({ type: def.type, skill: x.skill, add: statValue(r, x) });
  }
  return out;
}

export function equippedRelics(s: GameState): Relic[] {
  const byId = new Map(s.relics.owned.map((r) => [r.id, r]));
  const out: Relic[] = [];
  for (const id of s.relics.equipped) {
    const r = byId.get(id);
    if (r && out.length < relicSlots(s)) out.push(r);
  }
  return out;
}

export const isEquipped = (s: GameState, id: number) => s.relics.equipped.includes(id);

/** Rough strength, for sorting and for picking what to fuse first. */
export const relicScore = (r: Relic) => r.rarity * 1000 + r.tier * 10 + r.level;

// ---------- rolling ----------

function skillPool(def: RelicStatDef): string[] {
  const k = def.skills;
  return skills
    .filter((sk) => k === "all" || (k === "worked" ? sk.kind !== "combat" : sk.kind === k))
    .map((sk) => sk.id);
}

const sig = (n: number) => Number(n.toPrecision(3));

function rollStat(s: GameState, def: RelicStatDef, tier: number, rarity: number, skill?: string): RelicStat {
  const sk = def.skills ? (skill ?? pick(s, skillPool(def))) : undefined;
  const value = def.base * rarities[rarity].mult * (1 + 0.15 * (tier - 1)) * (0.75 + 0.5 * rand(s));
  return sk ? { stat: def.id, skill: sk, value: sig(value) } : { stat: def.id, value: sig(value) };
}

export function rollRelic(s: GameState, tier: number, rarity?: number, kindId?: string): Relic {
  const rar = rarity ?? rarities.indexOf(pickWeighted(s, rarities, (r) => r.weight));
  const kind = (kindId && relicKindById.get(kindId)) || pick(s, relicKinds);
  const stats: RelicStat[] = [rollStat(s, relicStatById.get(kind.primary)!, tier, rar, kind.skill)];
  const count = rarities[rar].stats;
  for (let guard = 0; stats.length < count && guard < 20; guard++) {
    const def = pickWeighted(s, relicStats, (d) => d.weight);
    const x = rollStat(s, def, tier, rar);
    if (!stats.some((y) => y.stat === x.stat && y.skill === x.skill)) stats.push(x);
  }
  return { id: s.relics.nextId++, kind: kind.id, rarity: rar, tier, level: 0, kept: false, stats };
}

/** Stash a new relic (equipping it if a slot is free); a full bag turns it, or a loose one of a lower rarity, into dust. */
export function addRelic(s: GameState, r: Relic, source: string): void {
  s.stats.relicsFound++;
  if (s.relics.owned.length >= bagSize(s)) {
    // a legendary shouldn't go to dust to save a common
    const worst = s.relics.owned.filter((x) => !x.kept && !isEquipped(s, x.id)).sort((a, b) => relicScore(a) - relicScore(b))[0];
    if (worst && worst.rarity < r.rarity) salvageRelic(s, worst.id);
  }
  if (s.relics.owned.length >= bagSize(s)) {
    const dust = salvageValue(r);
    s.relics.dust += dust;
    events.push({ type: "relic", relic: r, source, salvaged: dust });
    return;
  }
  s.relics.owned.push(r);
  if (equippedRelics(s).length < relicSlots(s)) s.relics.equipped.push(r.id);
  events.push({ type: "relic", relic: r, source, salvaged: 0 });
}

/** Called per batch of kills. Chance builds up like the other drops, so offline gives the same relics. */
export function relicDrops(s: GameState, zone: ZoneDef, kills: number, find: number): void {
  const p = s.relics.progress + C.dropChance * (1 + C.tierChance * zone.index) * (1 + find) * kills;
  const n = Math.floor(p);
  // a huge offline batch can't flood the bag; the leftover chance is dropped
  s.relics.progress = n > 0 ? p - n : p;
  for (let i = 0; i < Math.min(n, 20); i++) addRelic(s, rollRelic(s, zone.index + 1), zone.name);
}

// ---------- managing ----------

export function upgradeCost(r: Relic): number {
  return Math.ceil(C.upgradeDust * rarities[r.rarity].mult * Math.pow(C.upgradeGrowth, r.level));
}

/** Half the dust put into a relic's levels, given back when it's salvaged or fused. */
function upgradeRefund(r: Relic): number {
  let spent = 0;
  for (let l = 0; l < r.level; l++) spent += Math.ceil(C.upgradeDust * rarities[r.rarity].mult * Math.pow(C.upgradeGrowth, l));
  return Math.floor(spent / 2);
}

export function salvageValue(r: Relic): number {
  return Math.round(rarities[r.rarity].dust * (1 + 0.1 * (r.tier - 1))) + upgradeRefund(r);
}

const find = (s: GameState, id: number) => s.relics.owned.find((r) => r.id === id);

export function upgradeRelic(s: GameState, id: number): boolean {
  const r = find(s, id);
  if (!r || r.level >= C.maxLevel) return false;
  const cost = upgradeCost(r);
  if (s.relics.dust < cost) return false;
  s.relics.dust -= cost;
  r.level++;
  return true;
}

export function salvageRelic(s: GameState, id: number): number {
  const r = find(s, id);
  if (!r || r.kept) return 0;
  const dust = salvageValue(r);
  s.relics.owned = s.relics.owned.filter((x) => x.id !== id);
  s.relics.equipped = s.relics.equipped.filter((x) => x !== id);
  s.relics.dust += dust;
  return dust;
}

export function toggleEquip(s: GameState, id: number): boolean {
  if (!find(s, id)) return false;
  if (isEquipped(s, id)) {
    s.relics.equipped = s.relics.equipped.filter((x) => x !== id);
    return true;
  }
  if (equippedRelics(s).length >= relicSlots(s)) return false;
  s.relics.equipped.push(id);
  return true;
}

export function toggleKeep(s: GameState, id: number): void {
  const r = find(s, id);
  if (r) r.kept = !r.kept;
}

/** Loose relics of a rarity that fusing may eat, weakest first. */
export function fuseCandidates(s: GameState, rarity: number): Relic[] {
  return s.relics.owned
    .filter((r) => r.rarity === rarity && !r.kept && !isEquipped(s, r.id))
    .sort((a, b) => relicScore(a) - relicScore(b));
}

/** Three of a rarity become one of the next, at the best tier of the three. */
export function fuseRelics(s: GameState, rarity: number): Relic | null {
  if (rarity >= rarities.length - 1) return null;
  const use = fuseCandidates(s, rarity).slice(0, C.fuseCount);
  if (use.length < C.fuseCount) return null;
  const ids = new Set(use.map((r) => r.id));
  s.relics.owned = s.relics.owned.filter((r) => !ids.has(r.id));
  for (const r of use) s.relics.dust += upgradeRefund(r);
  const out = rollRelic(s, Math.max(...use.map((r) => r.tier)), rarity + 1);
  s.relics.owned.push(out);
  if (equippedRelics(s).length < relicSlots(s)) s.relics.equipped.push(out.id);
  return out;
}

export function describeStat(r: Relic, x: RelicStat): string {
  const def = relicStatById.get(x.stat);
  if (!def) return x.stat;
  const v = statValue(r, x);
  const skill = x.skill ? (skills.find((k) => k.id === x.skill)?.name ?? x.skill) : "";
  const label = def.label.replace("{skill}", skill);
  if (def.flat) return def.type === "offlineCapHours" ? `+${v.toFixed(2)}${label}` : `+${v < 10 ? v.toFixed(1) : Math.round(v)} ${label}`;
  return `+${(v * 100).toFixed(v < 0.1 ? 1 : 0)}% ${label}`;
}
